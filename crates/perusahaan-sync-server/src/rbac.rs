use serde_json::Value;

pub const ROOT_SENSITIVE_PREFIXES: &[&str] = &[
    "payroll.",
    "accounting.",
    "loan.",
    "installment.",
    "trip.tariff",
    "trip.pay",
    "database_backup.",
    "roles.",
    "operators.",
    "settings.",
];

pub const SUPERADMIN_ONLY_SETTINGS: &[&str] = &[
    "app_license",
    "app_license_directive",
    "web_instance_id",
    "keamanan_blokir_root",
];

pub fn is_root_blocked_permission(permission: &str) -> bool {
    ROOT_SENSITIVE_PREFIXES
        .iter()
        .any(|prefix| permission.starts_with(prefix))
}

/// Daftar izin (salah satu cukup) yang wajib dimiliki operator untuk mendorong
/// event `(domain, operation)` pada `POST /_sync/push`.
///
/// Seluruh nama izin mengacu langsung pada `web-desktop/src/lib/rbac/catalog.ts`.
pub fn required_permissions_for_sync_route(
    domain: &str,
    operation: &str,
) -> Option<&'static [&'static str]> {
    let perms: &'static [&'static str] = match (domain, operation) {
        // Pembukuan & keuangan
        ("accounting-account", "save") => &["accounting.manage"],
        ("accounting-close", "create" | "decide" | "reopen") => &["accounting.close"],
        ("accounting-journal", "post") => &["accounting.manage", "accounting.reverse"],

        // Kasbon karyawan
        ("loan", "save")
        | ("loan-deferral", "delete" | "save")
        | ("loan-mutation", "create") => &["loan.manage", "loan.approve"],

        // Cicilan pembelian
        ("installment", "activate" | "reapprove" | "close")
        | ("installment-payment", "create")
        | ("installment-payment-cancel", "create") => &["installment.cancel", "accounting.manage"],

        // Absensi & scanner
        ("attendance", "scan") => &["scanner.use", "operational.edit"],
        ("attendance", "create" | "update") => &["operational.edit", "history.edit"],
        ("attendance", "delete") | ("log-scan", "delete") => {
            &["history.delete", "operational.delete"]
        }
        ("backup", "cancel" | "create" | "delete") => &["backups.manage"],
        ("correction", "create" | "delete") => &["corrections.manage"],
        ("offline-import", "delete" | "row") => &["operational.edit", "employees.manage"],

        // Personil, kartu, wajah, shift, hari libur
        ("employee", "create" | "status" | "token" | "update")
        | ("id-card", "update")
        | ("id-card-template", "save")
        | ("personnel-photo", "delete" | "save") => &["employees.manage"],
        ("face-template", "delete" | "save") => &["face_template.manage"],
        ("holiday", "create" | "delete" | "update")
        | ("holiday-whitelist", "create" | "delete" | "update") => &["holidays.manage"],
        ("shift", "create" | "delete" | "update") => &["shifts.manage"],

        // Profil perusahaan & pengaturan
        ("company-profile", "update") => &["branding.manage", "settings.manage"],
        ("setting", "update" | "upsert") => &["settings.manage", "branding.manage"],

        // Inventaris
        ("inventory-item", "save") => &["inventory.manage", "inventory.item.delete"],
        ("inventory-column", "save") => &["inventory.manage", "inventory.column.delete"],
        ("inventory-unit", "save") => &["inventory.manage"],
        ("inventory-mutation", "create")
        | ("inventory-service", "save" | "close" | "cancel")
        | ("inventory-request", "save" | "approve" | "reject" | "cancel" | "close")
        | ("inventory-receipt", "create")
        | ("inventory-receipt-photo", "save") => {
            &["inventory.record", "inventory.manage", "inventory.adjust"]
        }

        // Perjalanan driver & armada
        ("vehicle-type", "save")
        | ("trip-destination", "save")
        | ("vehicle", "save")
        | ("trip-place", "save") => &["fleet.manage"],
        ("trip", "save") => &["trip.manage", "trip.cancel", "trip.tariff"],
        ("trip-report", "create") | ("trip-report-photo", "save") => {
            &["trip.report", "trip.manage"]
        }
        ("trip-payment", "create") => &["trip.pay"],

        // HRIS / Kepegawaian
        ("hr-branch", "save" | "delete")
        | ("hr-division", "save" | "delete")
        | ("hr-position", "save" | "delete") => &["hr.org.manage"],
        ("hr-contract", "create") => &["hr.contract.manage"],
        ("hr-request-type", "save" | "delete") => &["hr.org.manage", "hr.request.decide"],
        ("hr-request", "save") => &["hr.request.submit", "hr.request.urgent", "hr.request.decide"],
        ("hr-request-decision", "create") => {
            &["hr.request.decide", "hr.request.urgent", "reimburse.decide"]
        }
        ("hr-leave-adjustment", "create") => &["hr.leave.adjust"],
        ("hr-reimburse-payment", "create") => &["reimburse.decide"],
        ("hr-performance-template", "save") => &["hr.performance.config"],
        ("hr-performance", "save") => &["hr.performance.assess", "hr.performance.finalize"],
        ("hr-performance-decision", "create") => &["hr.performance.finalize"],

        // Penggajian (Payroll)
        (
            "payroll",
            "bpjs-rule" | "overtime-rule" | "payroll-component" | "salary-config" | "tax-rule",
        ) => &["payroll.config.manage"],
        ("payroll", "create-run" | "delete") => &["payroll.run.create"],
        ("payroll", "transition-status") => &[
            "payroll.run.review",
            "payroll.run.approve",
            "payroll.run.disburse",
        ],
        ("payroll-rapel", "save" | "cancel") => &["payroll.rapel.manage"],

        _ => return None,
    };
    Some(perms)
}

pub fn check_sync_event_permission(
    is_superadmin: bool,
    permissions: &[String],
    root_terdeteksi: bool,
    domain: &str,
    operation: &str,
    entity_key: &str,
    payload: &Value,
) -> Result<(), (&'static str, String)> {
    let Some((canon_domain, canon_op)) =
        perusahaan_core::turso::canonical_sync_route(domain, operation)
    else {
        return Err((
            "FORBIDDEN",
            format!("Rute sinkronisasi {domain}/{operation} tidak dikenal."),
        ));
    };

    if canon_domain == "setting" {
        let key = payload
            .get("key")
            .and_then(Value::as_str)
            .unwrap_or(entity_key)
            .trim();
        if perusahaan_core::sync::DEVICE_LOCAL_SETTING_KEYS.contains(&key) {
            return Err((
                "FORBIDDEN",
                format!(
                    "Pengaturan '{key}' bersifat lokal per perangkat dan tidak boleh disinkronkan."
                ),
            ));
        }
        if SUPERADMIN_ONLY_SETTINGS.contains(&key) && !is_superadmin {
            return Err((
                "FORBIDDEN",
                format!("Hanya Superadmin yang dapat mengubah pengaturan '{key}'."),
            ));
        }
    }

    let Some(allowed_any) = required_permissions_for_sync_route(canon_domain, canon_op) else {
        return Err((
            "FORBIDDEN",
            format!("Rute sinkronisasi {canon_domain}/{canon_op} belum memiliki aturan izin."),
        ));
    };

    if root_terdeteksi && allowed_any.iter().any(|p| is_root_blocked_permission(p)) {
        return Err((
            "ROOT_RESTRICTED",
            "Perangkat terdeteksi root: modul sensitif (keuangan/payroll/kasbon/cicilan/upah/admin) diblokir."
                .to_owned(),
        ));
    }

    if is_superadmin {
        return Ok(());
    }

    if allowed_any
        .iter()
        .any(|needed| permissions.iter().any(|held| held == needed))
    {
        Ok(())
    } else {
        Err((
            "FORBIDDEN",
            format!("Anda tidak memiliki izin untuk sinkronisasi {canon_domain}/{canon_op}."),
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semua_canonical_sync_routes_terpetakan_ke_izin() {
        assert_eq!(perusahaan_core::sync::CANONICAL_SYNC_ROUTES.len(), 96);
        for &(domain, operation) in perusahaan_core::sync::CANONICAL_SYNC_ROUTES {
            assert!(
                required_permissions_for_sync_route(domain, operation).is_some(),
                "Rute kanonik {domain}/{operation} belum dipetakan di rbac.rs"
            );
        }
    }

    #[test]
    fn scanner_ditolak_payroll_dan_diizinkan_scan() {
        let perms = vec!["scanner.use".to_owned(), "home.view".to_owned()];
        assert!(check_sync_event_permission(
            false,
            &perms,
            false,
            "attendance",
            "scan",
            "sesi-1",
            &Value::Object(Default::default()),
        )
        .is_ok());
        let err = check_sync_event_permission(
            false,
            &perms,
            false,
            "payroll",
            "create-run",
            "run-1",
            &Value::Object(Default::default()),
        )
        .expect_err("scanner tidak boleh payroll");
        assert_eq!(err.0, "FORBIDDEN");
    }

    #[test]
    fn root_hybrid_blokir_sensitif_tapi_izinkan_scan_dan_driver_report() {
        for (domain, op) in [
            ("payroll", "create-run"),
            ("payroll-rapel", "save"),
            ("loan", "save"),
            ("installment", "activate"),
            ("trip-payment", "create"),
            ("trip", "save"),
            ("accounting-journal", "post"),
        ] {
            let err = check_sync_event_permission(
                true,
                &[],
                true,
                domain,
                op,
                "ent-1",
                &Value::Object(Default::default()),
            )
            .expect_err(&format!("root wajib blokir {domain}/{op}"));
            assert_eq!(err.0, "ROOT_RESTRICTED");
        }

        assert!(check_sync_event_permission(
            false,
            &["scanner.use".to_owned()],
            true,
            "attendance",
            "scan",
            "sesi-1",
            &Value::Object(Default::default()),
        )
        .is_ok());

        assert!(check_sync_event_permission(
            false,
            &["trip.report".to_owned()],
            true,
            "trip-report",
            "create",
            "lap-1",
            &Value::Object(Default::default()),
        )
        .is_ok());
    }
}
