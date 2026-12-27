# Tahap 3 — Arsitektur 3-Tier (`perusahaan-sync-server`), Pairing `KOSP2`, TLS Pinning, Anti-Tamper Android & Least-Privilege 68 Tabel

Induk: [../prd-upgrade-keamanan.md](../prd-upgrade-keamanan.md) (Keputusan K-3, K-6, K-7, K-9, K-10).
Bergantung pada: [tahap-1.md](tahap-1.md) dan [tahap-2.md](tahap-2.md) hijau.
Sumber referensi teruji: `c:\dev\sekolah` (`Cargo.toml`, `crates/sekolah-core`, `crates/sekolah-sync-server`, `pairing.rs`, `tls_pinning.rs`, `sync_client.rs`, `anti_tamper.rs`, `sync.rs::SNAPSHOT_TABLE_SCOPE`, `useSafeLogout.ts`, `mobile/scripts/patch-android-release.ts`).
Target skema: naik bersih **`v51` → `v52`** (+2 tabel cloud-only & 1 kolom = **113 tabel**; `SNAPSHOT_TABLES` tetap **68 tabel**).

Tahap ini dipecah menjadi **Sub-Tahap 3A** (transport 3-tier + keamanan perangkat/lisensi) dan **Sub-Tahap 3B** (penyaringan snapshot least-privilege 68 tabel + pensiunkan 2-tier di build rilis).

---

## 1. Tujuan & Batas Keras

1. **Nol token database di perangkat Desktop/Mobile:** seluruh autentikasi sesi, status `perangkat_terdaftar`, RBAC per route, dan lisensi Ed25519 ditegakkan secara otoritatif oleh binary native Rust **`perusahaan-sync-server`**.
2. **Satu sumber kebenaran di Rust (`crates/perusahaan-core`):** tidak ada duplikasi domain bisnis ke TypeScript HTTP sync.
3. **100% Offline-First tetap utuh:** SQLite lokal (`storage.rs`) dan `desktop_sync_outbox` tetap bekerja penuh saat jaringan putus — termasuk absensi QR/wajah, `backup-sesi.ts`, dan laporan perjalanan driver (`drv_*`).
4. **Koeksistensi penuh fitur native Android perusahaan:** `SecurityBridge.kt` & `network_security_config.xml` berjalan berdampingan dengan `AndroidNativeBridge.kt` (Share/Save/OpenExternal) dan `device_location.rs` (`jni` deteksi Fake GPS driver) tanpa saling menimpa.

---

## 2. Sub-Tahap 3A — Workspace Rust 3-Tier, `KOSP2`, TLS Pinning & Anti-Tamper Android

### 2.1 Higiene `.gitignore` & Root Cargo Workspace
- **WAJIB sebelum build pertama:** pastikan `/target/` sudah tercantum di `.gitignore` root agar artefak kompilasi workspace tidak mengotori `git status` atau `.git/objects/`.
- Tambah root `Cargo.toml` workspace:
  - `members = ["crates/perusahaan-core", "crates/perusahaan-sync-server"]`
  - `exclude = ["web-desktop/src-tauri", "mobile/src-tauri"]`
  - Profil `[profile.dev.package.{argon2,pbkdf2,sha2}]` `opt-level = 3`, `[profile.release]`, dan `[profile.release-dist]`.
- **`crates/perusahaan-core`:** pustaka murni tanpa `tauri` (gunakan feature gate `#[cfg(feature = "tauri-runtime")]` hanya pada kode yang mengimpor `tauri::*` di `web-desktop/src-tauri/src/desktop/*` dan `mobile/src-tauri/src/mobile/*`). Re-export modul inti yang dibutuhkan sync server: `anti_tamper`, `keamanan_canary`, `license`, `models`, `pairing`, `perangkat`, `sql_backend`, `sync`, `sync_client`, `telegram`, `tls_pinning`, `turso`, serta modul domain yang dipakai handler push/cloud-only (termasuk `driver`, `hris`, `payroll`, `accounting`, `inventory`, `loan`, `cicilan`, `transfer`, `tutup_buku`).
- **`crates/perusahaan-sync-server`:** server HTTP ringan berbasis `axum` + `tokio` (port internal `8090`, tidak dibuka ke host):
  - `src/{main.rs,lib.rs,config.rs,auth.rs,rbac.rs,handlers.rs}` + `tests/sync_server_integration.rs`.
  - Terhubung ke `sqld` lokal (`http://database:8080` internal Docker atau lokal Windows) maupun Turso Cloud (`KOS_DATABASE_PROVIDER=turso`) hanya dari sisi server.
  - **DILARANG** mengekspos endpoint SQL mentah ke klien.

### 2.2 Migrasi Skema Cloud-Only (`v51` → `v52`)
Dibuat identik di `turso.rs` dan `db-schema.ts` + `db-migrations.ts` (tidak masuk `SNAPSHOT_TABLES`):
1. Tambah kolom `device_secret_hash TEXT NOT NULL DEFAULT ''` pada `perangkat_terdaftar` (`ensure_column` di Rust + `ALTER TABLE` di TS).
2. Tabel baru **`sync_device_session`** (cloud-only): menyimpan hash `refresh_token`, `kode_perangkat`, `operator_id`, `created_at`, `expires_at`, `revoked_at`.
3. Tabel baru **`pairing_enrollment_token`** (cloud-only): menyimpan hash `enrollment_token` sekali pakai, `expires_at`, `used_at`, `created_by`.
4. Pasangan konstanta wajib: `CURRENT_SCHEMA_VERSION = 52`, `REQUIRED_TABLE_COUNT = 113`, `CLIENT_SCHEMA_VERSION = 52` + update `rbac-migration.test.ts` & `schema-consistency.test.ts` + `bun run sync:mobile`.

### 2.3 Kontrak Endpoint `perusahaan-sync-server` (`/_sync/*` & `/_internal/*`)
Caddy meneruskan `handle /_sync/*` langsung pada domain `KOS_SITE_ADDRESS` ke `sync:8090` (tidak lagi memerlukan domain ketiga `KOS_DATABASE_ADDRESS`):
- `POST /_sync/pair/redeem` — tukar `enrollment_token` sekali pakai (`KOSP2`) → daftarkan perangkat (`menunggu`), terbitkan `device_secret` 256-bit, kirim alert Telegram `keamanan_perangkat`.
- `POST /_sync/pair/status` — cek status persetujuan perangkat.
- `POST /_sync/auth/login` — cek Canary, rate limit, password, TOTP 2FA, lisensi aktif, status perangkat `disetujui`, serta status `root_terdeteksi` / `keamanan_blokir_root`; terbitkan `access_token` (15 menit) + `refresh_token` rotasi (30 hari).
- `POST /_sync/auth/refresh` — perbarui `access_token` senyap setelah perangkat offline; langsung `401 DEVICE_REVOKED` bila perangkat dicabut atau operator nonaktif.
- `POST /_sync/auth/logout` — cabut sesi di `sync_device_session`.
- `POST /_sync/push` — validasi sesi, perangkat, lisensi non-read-only, dan `require_permission` per route di `CANONICAL_SYNC_ROUTES` sebelum menjalankan `apply_event_to_turso` (termasuk route `drv_*` / driver).
- `POST /_sync/pull` — kembalikan `pulse`, `appendCursors`, `appendTruncated`, `windows`, `tombstoneCursor`, `tombstones`, `partialKeys`, jam server acuan (`time_policy`), dan rotasi pin TLS bertanda tangan Ed25519; saring kunci rahasia `setting_gex_system` (`is_excluded_from_pull_setting`).
- `POST /_sync/cloud/{aksi}` — operasi cloud-only (HRIS rahasia `PESAN_LURING`, Telegram, kelola perangkat/Canary, ekspor/restore Superadmin) dengan validasi RBAC penuh di server.
- `POST /_internal/license/check` — hanya jaringan internal (`127.0.0.1` / Docker internal + secret header internal): menyatukan gerbang lisensi Next.js Web ke binary native Rust (`perusahaan-sync-server`), sambil **tetap mempertahankan** alur cek lisensi online (`desktop_check_license_online` / `/api/license/check-online` / `KOS_LICENSE_SERVER_URL`).

### 2.4 Pairing `KOSP2`, TLS Pinning TOFU & Klien `server_aplikasi`
- Porting `pairing.rs` (`KOSP2.` dengan Argon2id + AES-256-GCM, PIN 8 karakter, AAD `KOSP2\x02`, payload `v: 2`, URL server, `enrollment_token` sekali pakai, mode `public_ca` / `internal_ca`, pin SHA-256 SPKI/CA, expiry) — **nol token DB**.
- Porting `tls_pinning.rs` (mode `public_ca` via `webpki-roots` + pin opsional; mode `internal_ca` fail-closed tanpa `danger_accept_invalid_certs`; verifikasi constant-time; rotasi pin bertanda tangan Ed25519).
- Porting `sync_client.rs` & varian eksplisit `DatabaseProvider::AppServer` (`"server_aplikasi"`) pada `TursoConfig.provider`.
- Tambah layanan `sync` di `deploy/docker-compose.yml` (`deploy/sync/Dockerfile`, `container_name: perusahaan-sync`), integrasi binary `perusahaan-sync-server.exe` di `deploy/windows/mulai.mjs` + `scripts/build-paket.ts` + `scripts/build-images.ts`, serta perbarui `deploy/Caddyfile` dan `scripts/deploy-security.test.ts`.
- Saat Rust mengosongkan sesi (mis. perangkat dicabut `401 DEVICE_REVOKED` atau migrasi 2-tier → 3-tier), UI wajib memanggil `logout()` dari `useAuth()` (`useSafeLogout.ts`) agar memori `desktop-session-store` ikut bersih.

### 2.5 Android Anti-Repackaging, Tolak User CA & Deteksi Frida/Root Hybrid (K-9)
Porting `anti_tamper.rs` dan perluas `mobile/scripts/patch-android-release.ts`:
1. **`res/xml/network_security_config.xml`:** hanya memercayai `<certificates src="system" />` (menolak `<certificates src="user" />`), `cleartextTrafficPermitted="false"` di build rilis, diverifikasi gagal-build bila hilang.
2. **`SecurityBridge.kt` (disuntik & diverifikasi oleh `patch-android-release.ts`):**
   - **WAJIB koeksisten** dengan `AndroidNativeBridge.kt` (jangan hapus injeksi `window.AndroidBridge` di `MainActivity.kt`!) dan `device_location.rs` (`jni` Fake GPS driver).
   - Membaca sertifikat penandatangan APK (`GET_SIGNING_CERTIFICATES`) dan `Debug.isDebuggerConnected()`.
3. **Blokir Keras (build rilis Android):**
   - **APK Repackaging:** bandingkan SHA-256 sertifikat (constant-time) terhadap `KOS_ANDROID_RELEASE_SIGNING_SHA256` yang dibungkus `obfstr!`.
   - **Frida / Debugger Aktif:** cek `/proc/self/status` (`TracerPid != 0`), `/proc/self/maps` (`frida-agent`, `frida-gadget`, `gum-js-loop`, `libfrida`, `re.frida.server`), dan `Debug.isDebuggerConnected()`.
4. **Kebijakan Root Hybrid Perusahaan (K-9):**
   - Deteksi indikator root (`su`, Magisk, `test-keys`) → laporkan `root_terdeteksi = true` ke server → catat `keamanan_log_kejadian` + alert Telegram `keamanan`.
   - **`ROOT_SENSITIVE_PREFIXES` khusus perusahaan** (diblokir di klien & server pada HP Root secara bawaan):
     - `payroll.`
     - `accounting.`
     - `loan.`
     - `installment.`
     - `trip.tariff`
     - `trip.pay`
     - `database_backup.`
     - `roles.`
     - `operators.`
     - `settings.`
   - Operasional lapangan (`scanner.use`, `home.view`, `trip.report` + deteksi Fake GPS `device_location.rs`) tetap berjalan normal dengan banner peringatan, kecuali Superadmin menyalakan sakelar cloud `keamanan_blokir_root = 1` untuk blokir total HP Root.

---

## 3. Sub-Tahap 3B — Penyaringan Snapshot Least-Privilege (68 Tabel) & Pensiunkan 2-Tier

### 3.1 Peta Cakupan Lengkap `SNAPSHOT_TABLE_SCOPE` (Seluruh 68 `SNAPSHOT_TABLES`)
Setiap satu dari 68 tabel di `SNAPSHOT_TABLES` wajib dipetakan secara eksplisit dan diuji exhaustively oleh unit test (`snapshot_table_scope_covers_all_snapshot_tables_exhaustively`):

| Kelompok Cakupan | Syarat Izin Efektif | Tabel yang Disinkronkan (Total = 68) |
| :--- | :--- | :--- |
| **Inti Perusahaan (4)** | Semua operator aktif | `company_profile`, `tbl_shift`, `tbl_hari_libur`, `setting_gex_system` (whitelist kunci operasional saja) |
| **Direktori Personil (1)** | Operator dengan izin absensi, driver, inventaris, keuangan, payroll, atau HRIS | `master_data` |
| **Absensi & Scanner (9)** | `home.view` / `scanner.use` / `employees.*` / `corrections.*` / `backups.*` / `attendance_audit.view` / `history.*` / `operational.*` / `face_template.*` | `id_card`, `id_card_template`, `hari_libur_whitelist`, `backup_karyawan`, `koreksi_admin`, `import_offline`, `absensi_harian`, `log_scan`, `personil_wajah` |
| **Perjalanan & Armada Driver (8)** | `trip.report` / `trip.view` / `trip.manage` / `trip.cancel` / `fleet.manage` | `drv_jenis_kendaraan`, `drv_kategori_tujuan`, `drv_kendaraan`, `drv_lokasi`, `drv_perjalanan`, `drv_muatan`, `drv_laporan`, `drv_laporan_muatan` |
| **Upah Surat Jalan (2)** | `trip.tariff` / `trip.pay` / `trip.view` / `trip.manage` *(tidak ditarik oleh HP Driver yang hanya memegang `trip.report`)* | `drv_upah_bayar`, `drv_upah_bayar_baris` |
| **Inventaris (8)** | `inventory.*` | `inventory_unit`, `inventory_kolom`, `inventory_barang`, `inventory_mutasi`, `inventory_servis`, `inventory_pengajuan`, `inventory_pengajuan_baris`, `inventory_penerimaan` |
| **Keuangan, Cicilan & Kasbon (11)** | `accounting.*` / `installment.*` / `loan.*` | `keu_akun`, `keu_jurnal`, `keu_jurnal_baris`, `keu_tutup_buku`, `keu_cicilan`, `keu_cicilan_jadwal`, `keu_cicilan_bayar`, `keu_cicilan_bayar_batal`, `keu_pinjaman`, `keu_pinjaman_mutasi`, `keu_pinjaman_tunda` |
| **Penggajian (8)** | `payroll.*` | `salary_configs`, `overtime_tier_rules`, `payroll_components`, `tax_rules`, `bpjs_rules`, `payroll_runs`, `payroll_items`, `payroll_audit_logs` |
| **HRIS / Kepegawaian (17)** | `hr.*` | `hr_cabang`, `hr_divisi`, `hr_divisi_nama`, `hr_jabatan`, `hr_kontrak`, `hr_jenis_pengajuan`, `hr_pengajuan`, `hr_pengajuan_keputusan`, `hr_cuti_penyesuaian`, `hr_reimburse_bayar`, `hr_reimburse_bayar_baris`, `hr_kinerja_template`, `hr_kinerja_aspek`, `hr_kinerja_jabatan`, `hr_kinerja_penilaian`, `hr_kinerja_nilai`, `hr_kinerja_keputusan` |

*Aturan PC bersama & ganti akun (`purge_disallowed_local_tables` + `useSafeLogout.ts`):*
- Sebelum logout, jika `desktop_sync_outbox` masih memiliki baris `pending`, beri peringatan agar sinkronisasi dulu.
- Saat akun dengan izin lebih sempit login di PC yang sama, klien otomatis mengosongkan tabel lokal di luar cakupannya (hanya bila tidak ada pending outbox pada domain tersebut) dan mereset cursor tabel-tabel itu.
- Saat akun dengan izin lebih luas login, pull otomatis menarik tabel tambahan yang cursor-nya `0`.

### 3.2 Pensiunkan Mode 2-Tier di Build Rilis (K-7)
- Build rilis Desktop & Mobile hanya menampilkan: **(1) Hubungkan ke Server Perusahaan (`KOSP2` 3-tier)** dan **(2) Mode Database Lokal (`local_file`)**.
- Opsi 2-tier langsung (`turso` / `self_hosted`) dikunci di belakang `#[cfg(any(debug_assertions, feature = "legacy-direct-db"))]`.
- Perangkat lama ber-vault 2-tier otomatis diarahkan ke alur migrasi bersih: dorong outbox tertunda → pairing `KOSP2` 1x → hapus token DB lama permanen → `logout()` bersihkan `desktop-session-store`.

---

## 4. Kriteria Penerimaan & Gerbang Uji Tahap 3

1. **Nol Token DB di Klien:** pemeriksaan vault & trafik mode `server_aplikasi` membuktikan tidak ada `KOS_DATABASE_AUTH_TOKEN` maupun URL `sqld` mentah di Desktop/Mobile.
2. **Offline-First 100% Utuh:** scan QR + `backup-sesi`, laporan perjalanan driver, kasbon, dan mutasi inventaris saat offline → online terdorong sukses via `POST /_sync/push` tanpa konflik/duplikasi.
3. **Penegakan Server:** `POST /_sync/push` mutasi payroll dari token tanpa izin ditolak `403`; pencabutan perangkat saat offline langsung memicu `401 DEVICE_REVOKED` + pembersihan lokal saat online; tes integrasi `cargo test --manifest-path crates/perusahaan-sync-server/Cargo.toml` lulus 100%.
4. **Matriks Least-Privilege 68 Tabel:**
   - Akun Scanner (`home.view`, `scanner.use`) memiliki `0` baris di `payroll_*`, `keu_*`, `drv_*`, `hr_*`, `inventory_*`.
   - Akun Driver (`trip.report`) hanya menarik `drv_*` operasional + inti + `master_data`, memiliki `0` baris di `drv_upah_bayar*`, `payroll_*`, `keu_*`, `hr_*`.
5. **Android Coexistence & Anti-Tamper:** `patch-android-release.ts` lolos verifikasi `AndroidNativeBridge.kt` + `SecurityBridge.kt` + `network_security_config.xml`; unit test `anti_tamper` (termasuk `loan.`, `installment.`, `trip.tariff`, `trip.pay` terblokir di HP Root sedangkan `trip.report` tetap lolos) dan `device_location` hijau.
6. `bunx biome format --write .`, `bun run sync:mobile`, `cargo test` workspace + Desktop + Mobile, dan `bun run check` penuh hijau, lalu commit checkpoint Tahap 3.
