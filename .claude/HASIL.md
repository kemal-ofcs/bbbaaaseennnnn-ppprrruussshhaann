# Laporan Verifikasi — Tahap 1 (Canary Silent Trap, Telegram Keamanan & Hardening Build Anti-RE)

Tanggal: 2026-12-27
Branch: `upgrade/arsitektur-keamanan`
Basis: [prd-upgrade-keamanan.md](../prd-upgrade-keamanan.md) & [tahap-1.md](../prd-upgrade-keamanan/tahap-1.md)

## Ringkasan Perubahan
- **Skema cloud-only `v50` → `v51` (111 tabel; `SNAPSHOT_TABLES` tetap 68):**
  - Tabel baru khusus cloud: `app_security_canary` dan `keamanan_log_kejadian` (+ 2 indeks `idx_keamanan_log_created_at`, `idx_keamanan_log_jenis_waktu`).
  - `CURRENT_SCHEMA_VERSION = 51`, `REQUIRED_TABLE_COUNT = 111`, `CLIENT_SCHEMA_VERSION = 51`, sentinel Rust `-2048`.
  - Dikecualikan dari promosi (`PROMOTION_EXCLUDED_TABLES`) dan terdaftar di `expectedCloudOnlyTables` (`scripts/audit-sync-contract.ts`).
- **Alert Telegram bidang `keamanan` (6 kejadian inti + pengiriman instan + cooldown 15 menit):**
  - `keamanan_canary`, `keamanan_brute_force`, `keamanan_login_superadmin`, `keamanan_ubah_akses`, `keamanan_perangkat`, `keamanan_db_lisensi`.
  - `kirimPesanInstanKeamanan` (TS) dan `antrekan_dan_kirim_instan_keamanan` (Rust dengan `build_instant_http_client()` `webpki_roots` + `ring`, timeout 3 detik, anti bocoran token via `samarkan_token`).
  - Polling `keamanan_perangkat` hanya memakai kolom `perangkat_terdaftar` yang sudah ada (tanpa `status_persetujuan` Tahap 3).
- **Akun Canary (*Silent Trap*) & Panel Superadmin:**
  - Aturan murni kembar TS ↔ Rust: `keamanan-canary.ts`, `keamanan-canary.vektor.json`, `keamanan-canary.test.ts`, `keamanan_canary.rs`.
  - Rate limit (`refundLoginAttempt`, `applyCanaryLockoutPenalty` 60 menit, `recordTotpFailure`, `clearTotpFailures`), `verifyDummyPassword`, `assertNotCanaryUsername` (di `operator-admin.ts` non-`server-only`), dan log JSON terstruktur 1 baris (`SECURITY_CANARY`, `SECURITY_BRUTEFORCE`, `SECURITY_2FA_FAIL`).
  - 4 command Tauri (`desktop_get_keamanan_panel`, `desktop_add_canary_account`, `desktop_toggle_canary_account`, `desktop_delete_canary_account`) terdaftar di `lib.rs`, `build.rs`, dan `capabilities/default.json` pada kedua workspace.
  - UI `PengamananCanaryCard.tsx` (pakai pill `BadgeStatus` bersama agar kompatibel Web/Desktop/Mobile, `text-on-accent` pada tombol berwarna) terpasang di `settings/page.tsx` kedua workspace.
- **Hardening Build Anti-RE:**
  - `obfstr = "0.4"` di `web-desktop/src-tauri/Cargo.toml` dan `mobile/src-tauri/Cargo.toml`, membungkus `PRODUCT_PUBLIC_KEY_HEX` (`kos-absensi-perusahaan`), `"LIS1"`, `"LDIR1"`, `OS_VAULT_SERVICE` (`id.absensi.perusahaan.turso-vault`), serta label/magic vault.
  - `productionBrowserSourceMaps: false` di kedua `next.config.ts`; gagal-build bila ditemukan `*.map` di kedua `build-target.ts`, `scripts/build-images.ts`, dan `scripts/build-paket.ts`.
  - `sanitize_webview2_debug_args()` di `web-desktop/src-tauri/src/lib.rs` dan `ReleaseHardeningGuard.tsx` di kedua `layout.tsx`.

## Hasil Verifikasi
| Pemeriksaan | Status | Catatan |
| :--- | :--- | :--- |
| `bun run sync:mobile` | LULUS | Seluruh komponen & modul Rust tersinkronisasi |
| `bunx biome format --write .` & `biome check` | LULUS | `web-desktop` (706 berkas) & `mobile` (524 berkas) bersih |
| 15 Audit Gate (`audit:schema` .. `audit:route-auth`) | LULUS | Skema 111 tabel, 752 kolom / 68 snapshot, 646 command (0 pelanggaran), 205 handler (0 pelanggaran) |
| `audit:kontras` & `audit:a11y` (pasca perbaikan `BadgeStatus`) | LULUS | 0 teks putih di atas latar berwarna, 0 kontrol tanpa label |
| `tsc --noEmit` (`web-desktop` & `mobile`) | LULUS | 0 error |
| `bun test` (`web-desktop` & `mobile`) | LULUS | Termasuk `keamanan-canary.test.ts`, `keamanan.test.ts` (20 sentuhan = 1 pesan Telegram), `telegram.test.ts`, `services/telegram.test.ts`, `rbac-migration.test.ts`, `schema-consistency.test.ts`, `operator-admin.test.ts` |
| `cargo test --manifest-path web-desktop/src-tauri/Cargo.toml --lib` | LULUS | **500 passed; 0 failed** (termasuk `keamanan_canary`, `telegram`, `license`, `secrets`, `turso`) |
| `cargo test --manifest-path mobile/src-tauri/Cargo.toml --lib` (terarah) | LULUS | **49 passed; 0 failed** (`config`, `device_location`, `keamanan_canary`, `secrets`, `share`, `storage`, `telegram`) |
| Zero leakage (`git diff` baris baru) | LULUS | `DIFF_ADDED_ZERO_LEAKAGE_OK` |
| `isMinifyEnabled = false` Android | LULUS | Utuh pada kedua build type |

## Catatan Non-Fatal (Pre-existing)
- Warning `field dipakai_cloud_sql is never read` pada `hris.rs:214` (sudah ada sebelum Tahap 1).
- Warning `profile package spec cbc in profile dev did not match any packages` pada `mobile/src-tauri/Cargo.toml` (sudah ada sebelum Tahap 1).
- Warning `LNK4099` `libsodium.pdb` saat linking debug Desktop (pre-existing).
