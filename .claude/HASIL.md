# Hasil Verifikasi Tahap 3A — `upgrade/arsitektur-keamanan`

Tanggal: 2026-12-27

## Status: LULUS PENUH

### 1. Audit Integritas (15 Gate)
- `audit:schema`: LULUS — 113 tabel wajib, 752 kolom pada 68 tabel snapshot identik di 4 layer (`turso.rs`, `storage.rs`, `db-schema.ts`, Mobile), 102 tabel dipromosikan, 14 dikecualikan (`pairing_enrollment_token`, `sync_device_session` ditambahkan).
- `audit:contract`: LULUS — 94 route kanonik, 68 tabel snapshot, 329 command Desktop & 335 command Mobile terdaftar & terdefinisi (termasuk 9 command 3-tier + ACL `capabilities/default.json` kedua workspace).
- `audit-docs`: LULUS — 5 dokumen provider diperbarui untuk mencakup 4 provider (`turso`, `self_hosted`, `local_file`, `server_aplikasi` / alias Rust `AppServer` / `app_server`).
- `audit-sql`, `audit-ui-guard`, `audit-a11y`, `audit-kontras`, `audit-page-guard`, `audit-dialog`, `audit-route-guard`, `audit-confirm`, `audit-silent-catch`, `audit-list-bound`: LULUS (0 pelanggaran).
- `audit-command-guard`: LULUS — 664 command (614 dijaga, 50 publik bertanda, 0 melanggar).
- `audit-route-auth`: LULUS — 207 handler (196 dijaga, 11 publik bertanda, 0 melanggar).

### 2. Lint, Typecheck & Pengujian Frontend/Deploy
- `biome check .` (712 berkas): 0 error.
- `tsc --noEmit` (`web-desktop` & `mobile`): LULUS.
- `bun run test` (`web-desktop`) & `mobile check:quick`: LULUS (termasuk `license-internal.test.ts`, `api/settings/devices/pairing/route.test.ts`, `validations/perangkat.test.ts`, `rbac-migration.test.ts` v52).
- `bun test scripts/deploy-security.test.ts`: 9/9 LULUS.
- `bun run sync:mobile`: LULUS.
- `bun mobile/scripts/patch-android-release.ts`: LULUS (`id.absensi.perusahaan.mobile`, kunci RILIS, `<queries>`, `allowBackup="false"`, `network_security_config.xml` tolak User CA & cleartext, `SecurityBridge.kt`, guard `BuildConfig.DEBUG`).

### 3. Pengujian Rust (4 Target)
- `perusahaan-core` (`cargo test --manifest-path Cargo.toml -p perusahaan-core --lib`): **493 passed; 0 failed** (476 non-sentinel + 17/17 `sentinel_`; `ctor = "0.2"` dipasang di `[dev-dependencies]` untuk inisialisasi provider `ring`).
- `perusahaan-sync-server` (`cargo test --manifest-path Cargo.toml -p perusahaan-sync-server`): **3 passed (unit) + 8 passed (integration); 0 failed** (`sync_server_integration.rs`).
- Desktop (`web-desktop`: `bun run test:rust`): **512 passed; 0 failed**.
- Mobile (`mobile`: `bun run test:rust`): **24 passed; 0 failed**.

### 4. Kebersihan & Kepatuhan Invarian
- Zero leakage (`sekolah`, `manajemen-sekolah`, `id.sekolah.manajemen`, `web-public`, `gowa`, `dapodik`, `sppg_wali`, `pmb/daftar`, `KOS_PUBLIC_ADDRESS`, `KOS_PUBLIC_IMAGE`, `KOS_PORT_SITUS`, `namaSekolah`): `ZERO_LEAKAGE=OK` (0 temuan pada `git diff` maupun file baru).
- Akhiran baris `deploy/siapkan-server.sh`: `SIAPKAN_SERVER_HAS_CR=False` (LF murni).
- Mode 2-tier tetap diizinkan sementara (`legacy_direct_db_allowed() -> true`) dan `allowed_snapshot_tables_for_permissions` tetap stub 68 tabel sesuai batas Tahap 3A (belum masuk Tahap 3B/4).
- Belum di-commit; menunggu instruksi pengguna.
