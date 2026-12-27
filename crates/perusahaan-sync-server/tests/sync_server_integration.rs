use std::sync::Arc;

use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use http_body_util::BodyExt;
use perusahaan_core::turso::{BootstrapSuperadminDraft, DatabaseProvider, TursoClient};
use perusahaan_sync_server::{
    auth::{now_epoch_secs, sha256_hex},
    build_router, build_router_with_readiness,
    config::ServerConfig,
    handlers::SchemaReadiness,
};
use serde_json::{json, Value};
use tempfile::TempDir;
use tower::ServiceExt;
use url::Url;

const INTERNAL_SECRET: &str = "rahasia-internal-uji-32-karakter";
const TOKEN_SECRET: &[u8] = b"kunci-token-uji-minimal-32-byte!";

async fn setup_app(dir: &TempDir) -> (axum::Router, Arc<TursoClient>) {
    let _ = rustls::crypto::ring::default_provider().install_default();
    let db_path = dir.path().join("hub.db");
    let log_path = dir.path().join("security.jsonl");
    let http = ServerConfig::build_http_client().expect("http client");
    let turso = TursoClient::local_file(
        Url::parse("https://local-file.sppg.invalid").unwrap(),
        &db_path,
        http.clone(),
    );
    turso.ensure_schema().await.expect("ensure_schema");

    let _ = turso
        .bootstrap_superadmin(BootstrapSuperadminDraft {
            kode_operator: "SPD001".into(),
            nama_operator: "Superadmin Uji".into(),
            username: "superadmin".into(),
            email: "superadmin@perusahaan.local".into(),
            no_hp: "081234567890".into(),
            password: "SangatRahasia!123".into(),
        })
        .await
        .expect("bootstrap superadmin");

    let cfg = ServerConfig {
        bind_addr: "127.0.0.1:0".to_owned(),
        database_provider: DatabaseProvider::LocalFile,
        database_url: db_path.to_string_lossy().into_owned(),
        database_auth_token: String::new(),
        allow_insecure_database: true,
        internal_secret: INTERNAL_SECRET.to_owned(),
        token_secret: TOKEN_SECRET.to_vec(),
        security_log_file: Some(log_path),
        license_enforced: false,
        tls_mode: "public_ca".to_owned(),
        tls_pins: vec![],
        pin_signing_key_hex: None,
    };

    let turso = Arc::new(turso);
    (build_router(cfg, Arc::clone(&turso), http), turso)
}

async fn post_json(
    app: &axum::Router,
    uri: &str,
    body: Value,
    headers: &[(&str, &str)],
) -> (StatusCode, Value) {
    let mut builder = Request::builder()
        .method("POST")
        .uri(uri)
        .header("content-type", "application/json");
    for (k, v) in headers {
        builder = builder.header(*k, *v);
    }
    let req = builder
        .body(Body::from(serde_json::to_vec(&body).unwrap()))
        .unwrap();
    let resp = app.clone().oneshot(req).await.unwrap();
    let status = resp.status();
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    let json = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    (status, json)
}

async fn seed_approved_device(turso: &TursoClient, kode: &str, secret: &str) {
    let secret_hash = sha256_hex(secret);
    turso
        .query_one(
            "INSERT INTO perangkat_terdaftar (kode_perangkat, nama, platform, terakhir_terlihat, status_persetujuan, device_secret_hash, created_at)
             VALUES (?, 'PC Uji', 'windows', datetime('now', '+7 hours'), 'disetujui', ?, datetime('now', '+7 hours'));",
            vec![json!(kode), json!(secret_hash)],
        )
        .await
        .expect("seed device");
}

async fn seed_role_with_perms(turso: &TursoClient, role_key: &str, nama_role: &str, perms: &[&str]) -> i64 {
    turso
        .query_one(
            "INSERT INTO app_role (role_key, nama_role, is_system, is_superadmin, status, created_at, updated_at)
             VALUES (?, ?, 0, 0, 'Aktif', datetime('now'), datetime('now'));",
            vec![json!(role_key), json!(nama_role)],
        )
        .await
        .expect("seed role");
    let role_id: i64 = turso
        .query_one(
            "SELECT id FROM app_role WHERE role_key = ? LIMIT 1;",
            vec![json!(role_key)],
        )
        .await
        .expect("query role")
        .to_objects()
        .into_iter()
        .next()
        .and_then(|r| {
            r.get("id")
                .and_then(|v| v.as_i64().or_else(|| v.as_str()?.parse().ok()))
        })
        .expect("role id");
    for perm in perms {
        turso
            .query_one(
                "INSERT OR IGNORE INTO app_permission (permission_key, nama, grup, is_active, sort_order)
                 VALUES (?, ?, 'Uji', 1, 0);",
                vec![json!(perm), json!(perm)],
            )
            .await
            .expect("seed app_permission");
        turso
            .query_one(
                "INSERT OR REPLACE INTO role_permission (role_id, permission_key, is_allowed, updated_at)
                 VALUES (?, ?, 1, datetime('now'));",
                vec![json!(role_id), json!(perm)],
            )
            .await
            .expect("seed role_permission");
    }
    role_id
}

#[tokio::test]
async fn pairing_redeem_sekali_pakai_dan_approve() {
    let dir = TempDir::new().unwrap();
    let (app, turso) = setup_app(&dir).await;
    seed_approved_device(&turso, "D-ADMIN", "sec-admin").await;

    let (_, login) = post_json(
        &app,
        "/_sync/auth/login",
        json!({
            "kodePerangkat": "D-ADMIN",
            "deviceSecret": "sec-admin",
            "username": "superadmin",
            "password": "SangatRahasia!123",
        }),
        &[],
    )
    .await;
    let admin_token = login["accessToken"].as_str().unwrap();
    let bearer = format!("Bearer {admin_token}");

    let (st, enroll) = post_json(
        &app,
        "/_sync/cloud/pair/create-enrollment",
        json!({ "durasiMenit": 15 }),
        &[("authorization", &bearer), ("x-device-secret", "sec-admin")],
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let enroll_token = enroll["enrollmentToken"].as_str().unwrap();

    let (st, redeemed) = post_json(
        &app,
        "/_sync/pair/redeem",
        json!({
            "enrollmentToken": enroll_token,
            "kodePerangkat": "D-NEW",
            "nama": "Laptop Baru",
            "platform": "windows",
        }),
        &[],
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(redeemed["status"], "menunggu");
    let dev_secret = redeemed["deviceSecret"].as_str().unwrap();

    let (st_dup, _) = post_json(
        &app,
        "/_sync/pair/redeem",
        json!({
            "enrollmentToken": enroll_token,
            "kodePerangkat": "D-OTHER",
            "nama": "Penyusup",
            "platform": "windows",
        }),
        &[],
    )
    .await;
    assert_eq!(st_dup, StatusCode::UNAUTHORIZED);

    let (st, status_res) = post_json(
        &app,
        "/_sync/pair/status",
        json!({ "kodePerangkat": "D-NEW", "deviceSecret": dev_secret }),
        &[],
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(status_res["status"], "menunggu");

    let (st, _) = post_json(
        &app,
        "/_sync/cloud/devices/approve",
        json!({ "kodePerangkat": "D-NEW" }),
        &[("authorization", &bearer), ("x-device-secret", "sec-admin")],
    )
    .await;
    assert_eq!(st, StatusCode::OK);

    let (st, status_after) = post_json(
        &app,
        "/_sync/pair/status",
        json!({ "kodePerangkat": "D-NEW", "deviceSecret": dev_secret }),
        &[],
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(status_after["status"], "disetujui");
}

#[tokio::test]
async fn canary_login_ditolak_generik_dan_tercatat_jsonl() {
    let dir = TempDir::new().unwrap();
    let (app, turso) = setup_app(&dir).await;
    seed_approved_device(&turso, "D-DEV1", "sec-dev1").await;

    turso
        .query_one(
            "INSERT INTO app_security_canary (username_norm, catatan, aktif, dibuat_oleh, created_at)
             VALUES ('admin_jebakan', 'uji', 1, 'superadmin', datetime('now'));",
            vec![],
        )
        .await
        .unwrap();

    let (st, body) = post_json(
        &app,
        "/_sync/auth/login",
        json!({
            "kodePerangkat": "D-DEV1",
            "deviceSecret": "sec-dev1",
            "username": "Admin_Jebakan",
            "password": "apa saja",
        }),
        &[("x-forwarded-for", "203.0.113.55")],
    )
    .await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);
    assert_eq!(body["code"], "LOGIN_REJECTED");

    let log_text = std::fs::read_to_string(dir.path().join("security.jsonl")).unwrap();
    assert!(log_text.contains("SECURITY_CANARY"));
    assert!(log_text.contains("203.0.113.55"));

    let rows = turso
        .query_one(
            "SELECT jenis FROM keamanan_log_kejadian WHERE jenis = 'keamanan_canary';",
            vec![],
        )
        .await
        .unwrap()
        .to_objects();
    assert_eq!(rows.len(), 1);
}

#[tokio::test]
async fn refresh_rotasi_token_dan_pencabutan_perangkat() {
    let dir = TempDir::new().unwrap();
    let (app, turso) = setup_app(&dir).await;
    seed_approved_device(&turso, "D-ADMIN", "sec-admin").await;
    seed_approved_device(&turso, "D-TARGET", "sec-target").await;

    let (_, admin_login) = post_json(
        &app,
        "/_sync/auth/login",
        json!({
            "kodePerangkat": "D-ADMIN",
            "deviceSecret": "sec-admin",
            "username": "superadmin",
            "password": "SangatRahasia!123",
        }),
        &[],
    )
    .await;
    let admin_bearer = format!("Bearer {}", admin_login["accessToken"].as_str().unwrap());

    let (st, target_login) = post_json(
        &app,
        "/_sync/auth/login",
        json!({
            "kodePerangkat": "D-TARGET",
            "deviceSecret": "sec-target",
            "username": "superadmin",
            "password": "SangatRahasia!123",
        }),
        &[],
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let old_refresh = target_login["refreshToken"].as_str().unwrap();

    let (st, refreshed) = post_json(
        &app,
        "/_sync/auth/refresh",
        json!({
            "kodePerangkat": "D-TARGET",
            "deviceSecret": "sec-target",
            "refreshToken": old_refresh,
        }),
        &[],
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let new_refresh = refreshed["refreshToken"].as_str().unwrap();
    assert_ne!(new_refresh, old_refresh);
    let new_bearer = format!("Bearer {}", refreshed["accessToken"].as_str().unwrap());

    let (st_old, _) = post_json(
        &app,
        "/_sync/auth/refresh",
        json!({
            "kodePerangkat": "D-TARGET",
            "deviceSecret": "sec-target",
            "refreshToken": old_refresh,
        }),
        &[],
    )
    .await;
    assert_eq!(st_old, StatusCode::UNAUTHORIZED);

    let (st_rev, _) = post_json(
        &app,
        "/_sync/cloud/devices/revoke",
        json!({ "kodePerangkat": "D-TARGET", "alasan": "Perangkat hilang di lapangan" }),
        &[("authorization", &admin_bearer), ("x-device-secret", "sec-admin")],
    )
    .await;
    assert_eq!(st_rev, StatusCode::OK);

    let (st_r, body_r) = post_json(
        &app,
        "/_sync/auth/refresh",
        json!({
            "kodePerangkat": "D-TARGET",
            "deviceSecret": "sec-target",
            "refreshToken": new_refresh,
        }),
        &[],
    )
    .await;
    assert_eq!(st_r, StatusCode::UNAUTHORIZED);
    assert_eq!(body_r["code"], "DEVICE_REVOKED");

    let (st_p, body_p) = post_json(
        &app,
        "/_sync/push",
        json!({ "events": [] }),
        &[("authorization", &new_bearer), ("x-device-secret", "sec-target")],
    )
    .await;
    assert_eq!(st_p, StatusCode::UNAUTHORIZED);
    assert_eq!(body_p["code"], "DEVICE_REVOKED");
}

#[tokio::test]
async fn push_rbac_dan_kebijakan_root_hybrid() {
    let dir = TempDir::new().unwrap();
    let (app, turso) = setup_app(&dir).await;
    seed_approved_device(&turso, "D-ADMIN", "sec-admin").await;
    seed_approved_device(&turso, "D-SCAN", "sec-scan").await;
    seed_approved_device(&turso, "D-DRV", "sec-drv").await;

    let (_, admin_login) = post_json(
        &app,
        "/_sync/auth/login",
        json!({
            "kodePerangkat": "D-ADMIN",
            "deviceSecret": "sec-admin",
            "username": "superadmin",
            "password": "SangatRahasia!123",
        }),
        &[],
    )
    .await;
    let admin_bearer = format!("Bearer {}", admin_login["accessToken"].as_str().unwrap());

    let scanner_role_id = seed_role_with_perms(
        &turso,
        "scanner_uji",
        "Scanner Uji",
        &["home.view", "scanner.use"],
    )
    .await;
    let driver_role_id = seed_role_with_perms(
        &turso,
        "driver_uji",
        "Driver Uji",
        &["home.view", "trip.report"],
    )
    .await;

    turso
        .create_operator(&json!({
            "kode_operator": "SCN01",
            "nama_operator": "Petugas Scanner",
            "username": "scanner1",
            "email": "scanner1@perusahaan.local",
            "no_hp": "081234567891",
            "password": "ScannerPassword!123",
            "role_id": scanner_role_id,
            "status": "Aktif",
        }))
        .await
        .expect("create scanner operator");
    turso
        .create_operator(&json!({
            "kode_operator": "DRV01",
            "nama_operator": "Driver Uji",
            "username": "driver1",
            "email": "driver1@perusahaan.local",
            "no_hp": "081234567892",
            "password": "DriverPassword!123",
            "role_id": driver_role_id,
            "status": "Aktif",
        }))
        .await
        .expect("create driver operator");

    // 1. Scanner non-root mendorong payroll -> ditolak FORBIDDEN oleh RBAC
    let (st_nr, scan_nr_login) = post_json(
        &app,
        "/_sync/auth/login",
        json!({
            "kodePerangkat": "D-SCAN",
            "deviceSecret": "sec-scan",
            "username": "scanner1",
            "password": "ScannerPassword!123",
            "rootTerdeteksi": false,
        }),
        &[],
    )
    .await;
    assert_eq!(st_nr, StatusCode::OK);
    let scan_nr_bearer = format!("Bearer {}", scan_nr_login["accessToken"].as_str().unwrap());
    let (st_rbac, body_rbac) = post_json(
        &app,
        "/_sync/push",
        json!({
            "events": [{
                "event_id": "ev-payroll-rbac",
                "client_id": "c-1",
                "domain": "payroll",
                "operation": "create-run",
                "entity_key": "run-1",
                "payload": {},
            }]
        }),
        &[("authorization", &scan_nr_bearer), ("x-device-secret", "sec-scan")],
    )
    .await;
    assert_eq!(st_rbac, StatusCode::FORBIDDEN);
    assert_eq!(body_rbac["code"], "FORBIDDEN");

    // 2. Scanner terdeteksi root -> attendance/scan lolos gate root hybrid, payroll ditolak ROOT_RESTRICTED
    let (st, scan_login) = post_json(
        &app,
        "/_sync/auth/login",
        json!({
            "kodePerangkat": "D-SCAN",
            "deviceSecret": "sec-scan",
            "username": "scanner1",
            "password": "ScannerPassword!123",
            "rootTerdeteksi": true,
        }),
        &[],
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let scan_bearer = format!("Bearer {}", scan_login["accessToken"].as_str().unwrap());

    let (st_scan, body_scan) = post_json(
        &app,
        "/_sync/push",
        json!({
            "events": [{
                "eventId": format!("evt-{}", "1".repeat(64)),
                "clientId": format!("desktop-{}", "2".repeat(64)),
                "domain": "attendance",
                "operation": "scan",
                "entityKey": "scan-1",
                "payload": {},
            }]
        }),
        &[("authorization", &scan_bearer), ("x-device-secret", "sec-scan")],
    )
    .await;
    assert_ne!(st_scan, StatusCode::FORBIDDEN, "scanner di root harus lolos gate: {body_scan}");
    assert_ne!(body_scan["code"], "ROOT_RESTRICTED");

    for (domain, operation) in [
        ("payroll", "create-run"),
        ("loan", "save"),
        ("installment", "activate"),
        ("trip-payment", "create"),
    ] {
        let (st_pay, body_pay) = post_json(
            &app,
            "/_sync/push",
            json!({
                "events": [{
                    "event_id": format!("ev-{domain}"),
                    "client_id": "c-1",
                    "domain": domain,
                    "operation": operation,
                    "entity_key": "ent-1",
                    "payload": {},
                }]
            }),
            &[("authorization", &scan_bearer), ("x-device-secret", "sec-scan")],
        )
        .await;
        assert_eq!(st_pay, StatusCode::FORBIDDEN, "{domain}/{operation} wajib diblokir di root");
        assert_eq!(body_pay["code"], "ROOT_RESTRICTED", "{domain}/{operation} kode salah: {body_pay}");
    }

    // 3. Driver terdeteksi root -> trip-report/create lolos gate root hybrid
    let (st_drv_log, drv_login) = post_json(
        &app,
        "/_sync/auth/login",
        json!({
            "kodePerangkat": "D-DRV",
            "deviceSecret": "sec-drv",
            "username": "driver1",
            "password": "DriverPassword!123",
            "rootTerdeteksi": true,
        }),
        &[],
    )
    .await;
    assert_eq!(st_drv_log, StatusCode::OK);
    let drv_bearer = format!("Bearer {}", drv_login["accessToken"].as_str().unwrap());

    let (st_drv_rep, body_drv_rep) = post_json(
        &app,
        "/_sync/push",
        json!({
            "events": [{
                "eventId": format!("evt-{}", "3".repeat(64)),
                "clientId": format!("desktop-{}", "4".repeat(64)),
                "domain": "trip-report",
                "operation": "create",
                "entityKey": "rep-1",
                "payload": {},
            }]
        }),
        &[("authorization", &drv_bearer), ("x-device-secret", "sec-drv")],
    )
    .await;
    assert_ne!(st_drv_rep, StatusCode::FORBIDDEN, "driver report di root harus lolos gate: {body_drv_rep}");
    assert_ne!(body_drv_rep["code"], "ROOT_RESTRICTED");

    // 4. Aktifkan blokir total perangkat root
    let (st_pol, _) = post_json(
        &app,
        "/_sync/cloud/keamanan/root-policy-save",
        json!({ "blokirRoot": true }),
        &[("authorization", &admin_bearer), ("x-device-secret", "sec-admin")],
    )
    .await;
    assert_eq!(st_pol, StatusCode::OK);

    let (st_blk, body_blk) = post_json(
        &app,
        "/_sync/auth/login",
        json!({
            "kodePerangkat": "D-SCAN",
            "deviceSecret": "sec-scan",
            "username": "scanner1",
            "password": "ScannerPassword!123",
            "rootTerdeteksi": true,
        }),
        &[],
    )
    .await;
    assert_eq!(st_blk, StatusCode::FORBIDDEN);
    assert_eq!(body_blk["code"], "DEVICE_ROOT_BLOCKED");

    // Endpoint SQL mentah tidak pernah ada
    let (st_sql, _) = post_json(&app, "/v2/pipeline", json!({}), &[]).await;
    assert_eq!(st_sql, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn internal_license_check_dan_tanpa_secret() {
    let dir = TempDir::new().unwrap();
    let (app, _turso) = setup_app(&dir).await;

    let (st_unauth, _) = post_json(
        &app,
        "/_internal/license/check",
        json!({ "host": "admin.perusahaan.local", "createInstance": true }),
        &[],
    )
    .await;
    assert_eq!(st_unauth, StatusCode::UNAUTHORIZED);

    let (st_ok, body) = post_json(
        &app,
        "/_internal/license/check",
        json!({ "host": "admin.perusahaan.local", "createInstance": true }),
        &[("x-kos-internal-secret", INTERNAL_SECRET)],
    )
    .await;
    assert_eq!(st_ok, StatusCode::OK);
    assert_eq!(body["evaluation"]["state"], "missing");
    assert!(body["context"]["instanceCode"]
        .as_str()
        .is_some_and(|s| s.starts_with("S-")));
    assert!(now_epoch_secs() > 0);
}

#[tokio::test]
async fn e2e_kosp2_pairing_status_lisensi_pull_dan_revoke() {
    let dir = TempDir::new().unwrap();
    let (app, turso) = setup_app(&dir).await;

    turso
        .query_one(
            "INSERT INTO setting_gex_system (key, value) VALUES ('app_license', 'LIS1.dummy.sig') ON CONFLICT(key) DO UPDATE SET value = excluded.value;",
            vec![],
        )
        .await
        .expect("seed lisensi");

    let (st_unauth, _) = post_json(
        &app,
        "/_internal/pair/generate",
        json!({ "serverUrl": "https://absensi.perusahaan.local", "durasiMenit": 15 }),
        &[],
    )
    .await;
    assert_eq!(st_unauth, StatusCode::UNAUTHORIZED);

    let pin_tls = format!("spki:{}", "a".repeat(64));
    let (st_gen, body_gen) = post_json(
        &app,
        "/_internal/pair/generate",
        json!({
            "serverUrl": "https://absensi.perusahaan.local",
            "dibuatOleh": "superadmin",
            "durasiMenit": 15,
            "tlsMode": "internal_ca",
            "tlsPins": [pin_tls.clone()],
        }),
        &[("x-kos-internal-secret", INTERNAL_SECRET)],
    )
    .await;
    assert_eq!(st_gen, StatusCode::OK);
    let kode = body_gen["pairing"]["kodeTerenkripsi"].as_str().expect("kode");
    let pin = body_gen["pairing"]["pin"].as_str().expect("pin");
    assert!(kode.starts_with("KOSP2."));

    let creds = perusahaan_core::pairing::decrypt_kosp2_package(kode, pin).expect("decrypt kosp2");
    assert_eq!(creds.server_url, "https://absensi.perusahaan.local");
    assert_eq!(creds.tls_mode, "internal_ca");
    assert_eq!(creds.tls_pins, vec![pin_tls]);

    let (st_red, body_red) = post_json(
        &app,
        "/_sync/pair/redeem",
        json!({
            "enrollmentToken": creds.enrollment_token.as_str(),
            "kodePerangkat": "D-KOSP2",
            "nama": "Laptop Operasional",
            "platform": "windows",
        }),
        &[],
    )
    .await;
    assert_eq!(st_red, StatusCode::OK);
    assert_eq!(body_red["status"], "menunggu");
    let device_secret = body_red["deviceSecret"].as_str().expect("secret").to_owned();

    let (st_reuse, _) = post_json(
        &app,
        "/_sync/pair/redeem",
        json!({
            "enrollmentToken": creds.enrollment_token.as_str(),
            "kodePerangkat": "D-LAIN",
            "nama": "Perangkat Asing",
            "platform": "android",
        }),
        &[],
    )
    .await;
    assert_eq!(st_reuse, StatusCode::UNAUTHORIZED);

    seed_approved_device(&turso, "D-ADMIN", "sec-admin").await;
    let (_, login_admin) = post_json(
        &app,
        "/_sync/auth/login",
        json!({
            "kodePerangkat": "D-ADMIN",
            "deviceSecret": "sec-admin",
            "username": "superadmin",
            "password": "SangatRahasia!123",
        }),
        &[],
    )
    .await;
    let admin_bearer = format!("Bearer {}", login_admin["accessToken"].as_str().unwrap());

    let (st_app, _) = post_json(
        &app,
        "/_sync/cloud/devices/approve",
        json!({ "kodePerangkat": "D-KOSP2" }),
        &[("authorization", &admin_bearer), ("x-device-secret", "sec-admin")],
    )
    .await;
    assert_eq!(st_app, StatusCode::OK);

    let (st_stat, body_stat) = post_json(
        &app,
        "/_sync/pair/status",
        json!({ "kodePerangkat": "D-KOSP2", "deviceSecret": device_secret }),
        &[],
    )
    .await;
    assert_eq!(st_stat, StatusCode::OK);
    assert_eq!(body_stat["status"], "disetujui");
    assert_eq!(body_stat["licenseText"], "LIS1.dummy.sig");

    let (st_log, body_log) = post_json(
        &app,
        "/_sync/auth/login",
        json!({
            "kodePerangkat": "D-KOSP2",
            "deviceSecret": device_secret,
            "username": "superadmin",
            "password": "SangatRahasia!123",
        }),
        &[],
    )
    .await;
    assert_eq!(st_log, StatusCode::OK);
    let dev_bearer = format!("Bearer {}", body_log["accessToken"].as_str().unwrap());
    let dev_refresh = body_log["refreshToken"].as_str().unwrap().to_owned();

    let (st_pull, body_pull) = post_json(
        &app,
        "/_sync/pull",
        json!({ "lastRevision": 0, "tableRevisions": {} }),
        &[("authorization", &dev_bearer), ("x-device-secret", &device_secret)],
    )
    .await;
    assert_eq!(st_pull, StatusCode::OK);
    assert!(body_pull["serverTimeEpoch"].as_i64().unwrap_or(0) > 0);

    let valid_event_id = format!("evt-{}", "a".repeat(64));
    let valid_client_id = format!("desktop-{}", "b".repeat(64));
    let (st_push, body_push) = post_json(
        &app,
        "/_sync/push",
        json!({
            "events": [{
                "eventId": valid_event_id,
                "clientId": valid_client_id,
                "domain": "setting",
                "operation": "update",
                "entityKey": "app_display_name",
                "payload": { "key": "app_display_name", "value": "PT Nusantara Uji" }
            }]
        }),
        &[("authorization", &dev_bearer), ("x-device-secret", &device_secret)],
    )
    .await;
    assert_eq!(st_push, StatusCode::OK, "push gagal: {body_push}");
    let saved_name = turso
        .query_one(
            "SELECT value FROM setting_gex_system WHERE key = 'app_display_name' LIMIT 1;",
            vec![],
        )
        .await
        .expect("query setting")
        .to_objects()
        .into_iter()
        .next()
        .and_then(|r| r.get("value").and_then(Value::as_str).map(str::to_owned));
    assert_eq!(saved_name.as_deref(), Some("PT Nusantara Uji"));

    let signing_seed_hex = "07".repeat(32);
    let new_pin = format!("spki:{}", "b".repeat(64));
    let bundle = perusahaan_sync_server::auth::sign_tls_pins_bundle(
        &[new_pin.clone()],
        Some(&signing_seed_hex),
    )
    .expect("sign pin bundle");
    let verified = perusahaan_core::tls_pinning::verify_signed_tls_pins_bundle(&bundle, None, 0)
        .expect("verify signed pin bundle");
    assert_eq!(verified.0, vec![new_pin]);

    let (st_rev, _) = post_json(
        &app,
        "/_sync/cloud/devices/revoke",
        json!({ "kodePerangkat": "D-KOSP2", "alasan": "Uji cabut E2E" }),
        &[("authorization", &admin_bearer), ("x-device-secret", "sec-admin")],
    )
    .await;
    assert_eq!(st_rev, StatusCode::OK);

    let (st_ref, body_ref) = post_json(
        &app,
        "/_sync/auth/refresh",
        json!({
            "kodePerangkat": "D-KOSP2",
            "deviceSecret": device_secret,
            "refreshToken": dev_refresh,
        }),
        &[],
    )
    .await;
    assert_eq!(st_ref, StatusCode::UNAUTHORIZED);
    assert_eq!(body_ref["code"], "DEVICE_REVOKED");
}

#[tokio::test]
async fn pair_create_enrollment_verifikasi_password_superadmin() {
    let dir = TempDir::new().unwrap();
    let (app, turso) = setup_app(&dir).await;
    seed_approved_device(&turso, "D-PAIR", "sec-pair").await;

    let (st_login, login) = post_json(
        &app,
        "/_sync/auth/login",
        json!({
            "kodePerangkat": "D-PAIR",
            "deviceSecret": "sec-pair",
            "username": "superadmin",
            "password": "SangatRahasia!123",
        }),
        &[],
    )
    .await;
    assert_eq!(st_login, StatusCode::OK, "login gagal: {login}");
    let bearer = format!("Bearer {}", login["accessToken"].as_str().unwrap());

    let (st_wrong, wrong_body) = post_json(
        &app,
        "/_sync/cloud/pair/create-enrollment",
        json!({ "password": "PasswordSalah!999", "durasiMenit": 15 }),
        &[("authorization", &bearer), ("x-device-secret", "sec-pair")],
    )
    .await;
    assert_eq!(st_wrong, StatusCode::UNAUTHORIZED, "harus 401: {wrong_body}");

    let (st_ok, ok_body) = post_json(
        &app,
        "/_sync/cloud/pair/create-enrollment",
        json!({ "password": "SangatRahasia!123", "durasiMenit": 15 }),
        &[("authorization", &bearer), ("x-device-secret", "sec-pair")],
    )
    .await;
    assert_eq!(st_ok, StatusCode::OK, "harus 200: {ok_body}");
    assert!(ok_body["enrollmentToken"]
        .as_str()
        .is_some_and(|t| t.len() >= 32));
}

#[tokio::test]
async fn readiness_pending_menjawab_503_db_migrating_dan_health_200() {
    let dir = TempDir::new().unwrap();
    let _ = rustls::crypto::ring::default_provider().install_default();
    let db_path = dir.path().join("pending.db");
    let http = ServerConfig::build_http_client().expect("http client");
    let turso = Arc::new(TursoClient::local_file(
        Url::parse("https://local-file.sppg.invalid").unwrap(),
        &db_path,
        http.clone(),
    ));
    let cfg = ServerConfig {
        bind_addr: "127.0.0.1:0".to_owned(),
        database_provider: DatabaseProvider::LocalFile,
        database_url: db_path.to_string_lossy().into_owned(),
        database_auth_token: String::new(),
        allow_insecure_database: true,
        internal_secret: INTERNAL_SECRET.to_owned(),
        token_secret: TOKEN_SECRET.to_vec(),
        security_log_file: None,
        license_enforced: false,
        tls_mode: "public_ca".to_owned(),
        tls_pins: vec![],
        pin_signing_key_hex: None,
    };
    let readiness = SchemaReadiness::pending();
    let app = build_router_with_readiness(cfg, turso, http, readiness.clone());

    let health_req = Request::builder()
        .method("GET")
        .uri("/health")
        .body(Body::empty())
        .unwrap();
    let health_resp = app.clone().oneshot(health_req).await.unwrap();
    assert_eq!(health_resp.status(), StatusCode::OK);
    let health_json: Value = serde_json::from_slice(
        &health_resp.into_body().collect().await.unwrap().to_bytes(),
    )
    .unwrap();
    assert_eq!(health_json["schemaReady"], false);

    let (st_503, body_503) = post_json(
        &app,
        "/_internal/license/check",
        json!({ "host": "admin.perusahaan.local", "createInstance": false }),
        &[("x-kos-internal-secret", INTERNAL_SECRET)],
    )
    .await;
    assert_eq!(st_503, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body_503["code"], "DB_MIGRATING");

    readiness.mark_ready();
    let health_req2 = Request::builder()
        .method("GET")
        .uri("/health")
        .body(Body::empty())
        .unwrap();
    let health_resp2 = app.clone().oneshot(health_req2).await.unwrap();
    let health_json2: Value = serde_json::from_slice(
        &health_resp2.into_body().collect().await.unwrap().to_bytes(),
    )
    .unwrap();
    assert_eq!(health_json2["schemaReady"], true);
}

#[tokio::test]
async fn e2e_role_scoped_pull_dan_pc_bersama() {
    let dir = TempDir::new().expect("tempdir");
    let (app, turso) = setup_app(&dir).await;

    // Seed data lintas domain & setting sensitif vs operasional.
    turso
        .query_one(
            "INSERT INTO keu_akun (id_akun, kode, nama, kelompok, saldo_normal, is_aktif)
             VALUES ('akun-1', '1-1101', 'Kas Perusahaan', 'Aset', 'Debit', 1);",
            vec![],
        )
        .await
        .expect("seed keu_akun");
    // Seed karyawan induk untuk FK `salary_configs.id_karyawan -> master_data(id_unik)`.
    turso
        .query_one(
            "INSERT OR IGNORE INTO tbl_shift (id_shift, kode_shift, nama_shift, jam_masuk, jam_pulang, awal_absen_menit, batas_masuk_menit, toleransi_masuk_menit, jam_kerja_normal_menit, istirahat_menit, batas_pulang_menit, offset_istirahat_mulai, offset_generate_alfa, buffer_shift_malam_menit)
             VALUES (1, 'SHF-UJI', 'Shift Uji', '08:00', '17:00', 60, 60, 15, 480, 60, 120, 240, 120, 120);",
            vec![],
        )
        .await
        .expect("seed tbl_shift");
    turso
        .query_one(
            "INSERT INTO master_data (id_unik, kode_karyawan, nama, divisi, id_shift, status_aktif, token_absensi, qr_code, created_at)
             VALUES ('emp-1', 'KRY-001', 'Karyawan Uji', 'Operasional', 1, 'Aktif', 'tok-emp-1', 'emp-1|tok-emp-1', datetime('now'));",
            vec![],
        )
        .await
        .expect("seed master_data");
    turso
        .query_one(
            "INSERT INTO salary_configs (id, id_karyawan, rate_per_hour, ptkp_status, effective_date, created_by, created_at, salary_type, daily_rate)
             VALUES ('sal-1', 'emp-1', 25000, 'TK/0', '2026-01-01', 'superadmin', datetime('now'), 'HOURLY', 0);",
            vec![],
        )
        .await
        .expect("seed salary_configs");
    turso
        .query_one(
            "INSERT INTO inventory_unit (id_unit, id_barang, kode_unit, created_at, updated_at)
             VALUES ('unit-1', 'brg-1', 'U-001', datetime('now'), datetime('now'));",
            vec![],
        )
        .await
        .expect("seed inventory_unit");
    turso
        .query_one(
            "INSERT INTO drv_jenis_kendaraan (id_jenis, nama, tarif, status_aktif)
             VALUES ('jns-1', 'Mobil Box', 150000, 1);",
            vec![],
        )
        .await
        .expect("seed drv_jenis_kendaraan");
    turso
        .query_one(
            "INSERT INTO drv_upah_bayar (id_bayar, jenis, id_karyawan, tanggal, total, dicatat_oleh)
             VALUES ('byr-1', 'Bayar', 'emp-1', '2026-01-15', 150000, 'superadmin');",
            vec![],
        )
        .await
        .expect("seed drv_upah_bayar");
    turso
        .query_one(
            "INSERT INTO hr_cabang (id_cabang, nama, is_aktif)
             VALUES ('cbg-1', 'Cabang Pusat', 1);",
            vec![],
        )
        .await
        .expect("seed hr_cabang");
    turso
        .query_one(
            "INSERT INTO setting_gex_system (key, value) VALUES ('web_instance_id', 'inst-rahasia-123')
             ON CONFLICT(key) DO UPDATE SET value = excluded.value;",
            vec![],
        )
        .await
        .expect("seed web_instance_id");
    turso
        .query_one(
            "INSERT INTO setting_gex_system (key, value) VALUES ('anti_double_scan_seconds', '45')
             ON CONFLICT(key) DO UPDATE SET value = excluded.value;",
            vec![],
        )
        .await
        .expect("seed anti_double_scan_seconds");

    let scanner_role_id = seed_role_with_perms(
        &turso,
        "scanner_scope",
        "Scanner Scope",
        &["home.view", "scanner.use", "sync.view"],
    )
    .await;
    let driver_role_id = seed_role_with_perms(
        &turso,
        "driver_scope",
        "Driver Scope",
        &["trip.report", "sync.view"],
    )
    .await;
    let keuangan_role_id = seed_role_with_perms(
        &turso,
        "keuangan_scope",
        "Keuangan Scope",
        &["accounting.view", "loan.view", "sync.view"],
    )
    .await;
    let upah_driver_role_id = seed_role_with_perms(
        &turso,
        "upah_driver_scope",
        "Upah Driver Scope",
        &["trip.pay", "sync.view"],
    )
    .await;

    for (kode, nama, username, email, hp, role_id) in [
        ("OPRS01", "Petugas Scanner", "scanner_scope", "scanner@perusahaan.local", "081200000011", scanner_role_id),
        ("OPRD01", "Driver Lapangan", "driver_scope", "driver@perusahaan.local", "081200000012", driver_role_id),
        ("OPRK01", "Staf Keuangan", "keuangan_scope", "keuangan@perusahaan.local", "081200000013", keuangan_role_id),
        ("OPRU01", "Admin Upah Driver", "upah_driver_scope", "upah@perusahaan.local", "081200000014", upah_driver_role_id),
    ] {
        turso
            .create_operator(&json!({
                "kode_operator": kode,
                "nama_operator": nama,
                "username": username,
                "email": email,
                "no_hp": hp,
                "password": "RahasiaUji!123",
                "role_id": role_id,
                "status": "Aktif",
            }))
            .await
            .expect("create operator");
    }

    seed_approved_device(&turso, "D-PC1", "sec-pc1").await;

    async fn login_and_pull(
        app: &axum::Router,
        username: &str,
    ) -> (StatusCode, Value) {
        let (st, login_body) = post_json(
            app,
            "/_sync/auth/login",
            json!({
                "kodePerangkat": "D-PC1",
                "deviceSecret": "sec-pc1",
                "username": username,
                "password": "RahasiaUji!123",
            }),
            &[],
        )
        .await;
        assert_eq!(st, StatusCode::OK, "login {username} gagal: {login_body}");
        let bearer = format!("Bearer {}", login_body["accessToken"].as_str().unwrap());
        post_json(
            app,
            "/_sync/pull",
            json!({ "lastRevision": 0, "tombstoneCursor": 0 }),
            &[("authorization", &bearer), ("x-device-secret", "sec-pc1")],
        )
        .await
    }

    // 1. Scanner: nol payroll, keuangan, inventaris, driver, HR, dan setting sensitif.
    let (st_s, pull_s) = login_and_pull(&app, "scanner_scope").await;
    assert_eq!(st_s, StatusCode::OK, "scanner pull gagal: {pull_s}");
    let snap_s = pull_s["snapshot"].as_object().expect("snapshot scanner");
    for forbidden in [
        "accountingAccounts",
        "salaryConfigs",
        "payrollRuns",
        "inventoryUnits",
        "vehicleTypes",
        "tripPayments",
        "hrBranches",
    ] {
        assert!(!snap_s.contains_key(forbidden), "scanner tidak boleh terima {forbidden}");
    }
    if let Some(pulse_s) = pull_s["pulse"].as_object() {
        for forbidden_table in ["keu_akun", "salary_configs", "drv_jenis_kendaraan", "drv_upah_bayar", "hr_cabang"] {
            assert!(!pulse_s.contains_key(forbidden_table), "pulse scanner bocor {forbidden_table}");
        }
    }
    let settings_s = snap_s["settings"].as_array().expect("settings scanner");
    assert!(!settings_s.iter().any(|r| r["key"].as_str() == Some("web_instance_id")));
    assert!(settings_s.iter().any(|r| r["key"].as_str() == Some("anti_double_scan_seconds")));

    // 2. Driver (`trip.report`): dapat drv_jenis_kendaraan, tapi TIDAK drv_upah_bayar / keuangan / payroll / HR / inventaris.
    let (st_d, pull_d) = login_and_pull(&app, "driver_scope").await;
    assert_eq!(st_d, StatusCode::OK, "driver pull gagal: {pull_d}");
    let snap_d = pull_d["snapshot"].as_object().expect("snapshot driver");
    assert_eq!(snap_d["vehicleTypes"].as_array().map(|a| a.len()), Some(1));
    for forbidden in [
        "tripPayments",
        "tripPaymentLines",
        "accountingAccounts",
        "salaryConfigs",
        "hrBranches",
        "inventoryUnits",
    ] {
        assert!(!snap_d.contains_key(forbidden), "driver tidak boleh terima {forbidden}");
    }

    // 3. Upah Driver (`trip.pay`): dapat drv_jenis_kendaraan & drv_upah_bayar, tetap tanpa keuangan/payroll.
    let (st_u, pull_u) = login_and_pull(&app, "upah_driver_scope").await;
    assert_eq!(st_u, StatusCode::OK, "upah driver pull gagal: {pull_u}");
    let snap_u = pull_u["snapshot"].as_object().expect("snapshot upah driver");
    assert_eq!(snap_u["vehicleTypes"].as_array().map(|a| a.len()), Some(1));
    assert_eq!(snap_u["tripPayments"].as_array().map(|a| a.len()), Some(1));
    assert!(!snap_u.contains_key("accountingAccounts"));
    assert!(!snap_u.contains_key("salaryConfigs"));

    // 4. Keuangan: dapat keu_akun, tetap tanpa payroll/driver/HR/inventaris.
    let (st_k, pull_k) = login_and_pull(&app, "keuangan_scope").await;
    assert_eq!(st_k, StatusCode::OK, "keuangan pull gagal: {pull_k}");
    let snap_k = pull_k["snapshot"].as_object().expect("snapshot keuangan");
    assert!(snap_k["accountingAccounts"]
        .as_array()
        .is_some_and(|a| a.iter().any(|row| row["id_akun"].as_str() == Some("akun-1"))));
    for forbidden in ["salaryConfigs", "vehicleTypes", "hrBranches", "inventoryUnits"] {
        assert!(!snap_k.contains_key(forbidden), "keuangan tidak boleh terima {forbidden}");
    }

    // 5. Siklus PC Bersama pada SQLite lokal nyata.
    let local_dir = TempDir::new().expect("local dir");
    perusahaan_core::desktop::storage::initialize(local_dir.path()).expect("init local db");
    let local_state = perusahaan_core::desktop::config::DesktopState {
        server_origin: std::sync::RwLock::new("http://localhost:3000".to_owned()),
        offline_max_age_hours: 24,
        data_dir: local_dir.path().to_path_buf(),
        http: ServerConfig::build_http_client().expect("http"),
        turso_config: std::sync::RwLock::new(None),
        session: std::sync::Mutex::new(None),
        vault_lock: std::sync::Mutex::new(()),
    };
    let wrapped_k = json!({ "snapshot": pull_k["snapshot"] });
    perusahaan_core::sync::apply_snapshot_with_pulse(&local_state, &wrapped_k, None)
        .expect("apply keuangan snapshot");
    {
        let conn = perusahaan_core::desktop::storage::database(local_dir.path()).expect("db");
        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM keu_akun WHERE id_akun = 'akun-1';",
                [],
                |r| r.get(0),
            )
            .expect("count keu_akun awal");
        assert_eq!(count, 1);

        // Ganti akun ke Scanner -> purge lokal harus mengosongkan keu_akun & revision cache-nya.
        let scanner_allowed = perusahaan_core::sync::allowed_snapshot_tables_for_permissions(
            &["home.view".into(), "scanner.use".into(), "sync.view".into()],
            false,
        );
        let purged = perusahaan_core::sync::purge_disallowed_local_tables(&conn, &scanner_allowed)
            .expect("purge saat ganti ke scanner");
        assert!(purged >= 11);
        let count_after: i64 = conn
            .query_row("SELECT COUNT(*) FROM keu_akun;", [], |r| r.get(0))
            .expect("count keu_akun setelah purge");
        assert_eq!(count_after, 0);
        let rev_after: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM desktop_entity_revision WHERE domain = 'accounting-account';",
                [],
                |r| r.get(0),
            )
            .expect("rev cache setelah purge");
        assert_eq!(rev_after, 0);
    }

    // Keuangan login kembali -> pull ulang & apply snapshot mengisi kembali keu_akun.
    let (st_k2, pull_k2) = login_and_pull(&app, "keuangan_scope").await;
    assert_eq!(st_k2, StatusCode::OK);
    let wrapped_k2 = json!({ "snapshot": pull_k2["snapshot"] });
    perusahaan_core::sync::apply_snapshot_with_pulse(&local_state, &wrapped_k2, None)
        .expect("re-apply keuangan snapshot");
    let conn = perusahaan_core::desktop::storage::database(local_dir.path()).expect("db2");
    let count_restored: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM keu_akun WHERE id_akun = 'akun-1';",
            [],
            |r| r.get(0),
        )
        .expect("count keu_akun restored");
    assert_eq!(count_restored, 1);
}
