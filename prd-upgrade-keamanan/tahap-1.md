# Tahap 1 — Keamanan Fase 1: Canary Silent Trap, Alert Telegram Keamanan & Hardening Build Anti-RE

Induk: [../prd-upgrade-keamanan.md](../prd-upgrade-keamanan.md) (Keputusan K-3, K-8, K-10).
Bergantung pada: [tahap-0.md](tahap-0.md) hijau.
Sumber referensi teruji: `c:\dev\sekolah` (commit `a3d73a7`, `keamanan_canary.rs`, `services/keamanan.ts`, `validations/keamanan-canary.ts`, `PengamananCanaryCard.tsx`, `ReleaseHardeningGuard.tsx`, `scripts/build-tauri-dist.ts`).
Target skema: naik bersih **`v50` → `v51`** (+2 tabel cloud-only = **111 tabel**; `SNAPSHOT_TABLES` tetap **68 tabel**).

---

## 1. Tujuan

1. Menambahkan **alarm real-time satu arah ke Telegram Superadmin** (bidang baru `keamanan`) untuk **6 kejadian keamanan inti**, dengan pengiriman instan non-blocking + antrean fallback dan cooldown anti-flood 15 menit.
2. Menambahkan **Akun Canary (*Silent Trap*)** yang dikelola Superadmin (maks 5 akun jebakan) untuk mendeteksi upaya intrusi login/lupa password lebih dini dan menerbitkan log JSON terstruktur bagi CrowdSec di Tahap 2.
3. Memperkeras hasil build distribusi **Desktop (`.exe`), Mobile (`.apk`), dan Web (`.next/standalone`)** dari *reverse engineering* dangkal (`release-dist`, `obfstr!`, `--remap-path-prefix`, 0 berkas `.map`, blokir debug WebView2 & DevTools di build rilis).

---

## 2. Bagian A — Migrasi Skema Cloud-Only (`v50` → `v51`)

Kedua tabel berikut **KHUSUS CLOUD** — dibuat identik di `web-desktop/src-tauri/src/desktop/turso.rs` dan `web-desktop/src/lib/db-schema.ts` + `db-migrations.ts`, **TIDAK** masuk `SNAPSHOT_TABLES` / `storage.rs` agar daftar Canary & log intrusi tidak pernah bocor ke SQLite lokal perangkat biasa:

1. **`app_security_canary`**:
   - `username_norm TEXT PRIMARY KEY` (lowercase + trimmed)
   - `catatan TEXT NOT NULL DEFAULT ''` (maks 120 karakter)
   - `aktif INTEGER NOT NULL DEFAULT 1`
   - `dibuat_oleh TEXT NOT NULL`
   - `created_at TEXT NOT NULL DEFAULT (datetime('now'))`
2. **`keamanan_log_kejadian`** (append-only — tanpa endpoint/command DELETE):
   - `id_kejadian TEXT PRIMARY KEY`
   - `jenis TEXT NOT NULL` (6 kode kejadian inti + `root_terdeteksi` / `keamanan_tamper` untuk Tahap 3)
   - `tingkat TEXT NOT NULL` (`'kritis' | 'tinggi' | 'info'`)
   - `username_target TEXT NOT NULL DEFAULT ''`
   - `pelaku TEXT NOT NULL DEFAULT ''`
   - `ip_klien TEXT NOT NULL DEFAULT ''`
   - `perangkat TEXT NOT NULL DEFAULT ''`
   - `jalur TEXT NOT NULL DEFAULT ''` (`'web_login' | 'web_reset' | 'desktop_login' | 'mobile_login' | 'admin' | 'sync'`)
   - `ringkasan TEXT NOT NULL DEFAULT ''` (maks 300 karakter)
   - `created_at TEXT NOT NULL DEFAULT (datetime('now'))`
   - Index: `idx_keamanan_log_created_at (created_at DESC)` dan `idx_keamanan_log_jenis_waktu (jenis, created_at DESC)`.

**Pasangan wajib saat menaikkan skema (`v50` → `v51`):**
- `CURRENT_SCHEMA_VERSION = 51`, `REQUIRED_TABLE_COUNT = 111` (`web-desktop/src/lib/db-schema.ts`)
- `CLIENT_SCHEMA_VERSION = 51` (`web-desktop/src-tauri/src/desktop/sync.rs`)
- Perbarui daftar versi di `web-desktop/src/lib/rbac/rbac-migration.test.ts` dan daftar tabel di `web-desktop/src/lib/server/operational/schema-consistency.test.ts`.
- Jalankan `bun run sync:mobile` dan verifikasi `bun run audit:schema` + `bun run audit:contract`.

---

## 3. Bagian B — Alert Keamanan Telegram (Bidang `keamanan`, 6 Kejadian Inti)

Perluas `TELEGRAM_BIDANG`, `TELEGRAM_KEJADIAN`, `BIDANG_KEJADIAN`, `LABEL_BIDANG`, `LABEL_KEJADIAN` secara kembar di:
- `web-desktop/src/lib/validations/telegram.ts`
- `web-desktop/src-tauri/src/desktop/telegram.rs`
- `web-desktop/src/lib/validations/telegram.vektor.json`

Bidang baru: `"keamanan"` (`"Keamanan"`, grup/chat pribadi Superadmin).

| Kode Kejadian | Pemicu | Jendela Cooldown |
| :--- | :--- | :--- |
| `keamanan_canary` | Percobaan login / lupa password ke username Canary | 15 menit per `(ip, username)` |
| `keamanan_brute_force` | Lockout `auth_login_rate_limit` terpicu atau gagal 2FA (TOTP) >= 3x beruntun | 15 menit per `(ip, username/akun)` |
| `keamanan_login_superadmin` | Login sukses akun Superadmin dari IP baru (Web) atau perangkat baru (Desktop/Mobile) | 15 menit per `(username, ip/perangkat)` |
| `keamanan_ubah_akses` | Tambah/ubah/nonaktifkan `master_operator`, ubah izin `app_role` / `role_permission_audit` | 1 pesan per kejadian (ID deterministik) |
| `keamanan_perangkat` | Pengajuan perangkat baru (`status_persetujuan = 'menunggu'`) atau pencabutan (`dicabut_pada`) | 1 pesan per status perangkat |
| `keamanan_db_lisensi` | Ekspor/restore `.sppgbak`, promosi database, atau ganti/pasang lisensi aktif | 1 pesan per aksi |

**Invarian pengiriman & keamanan pesan:**
- Untuk 4 kejadian mendesak (`keamanan_canary`, `keamanan_brute_force`, `keamanan_login_superadmin`, `keamanan_db_lisensi`): tulis baris ke `notifikasi_telegram` memakai `INSERT OR IGNORE` (ID deterministik slot 15 menit `sec-<jenis>:<hash8>:<slot15m>`), lalu coba kirim segera *best-effort* (timeout 3 detik). Jika gagal/offline, pesan tetap aman di antrean untuk `AutoTelegramRunner`.
- **Anti bocoran rahasia:** pesan Telegram dan log galat **TIDAK PERNAH** memuat password yang diketik, kode TOTP, token bot/sesi/DB, hash password, atau data pribadi karyawan. Selalu gunakan `samarkanToken` / `samarkan_token`.
- Kegagalan Telegram **tidak pernah** mengubah respons HTTP/IPC atau menimbulkan perbedaan durasi ke pemanggil.

---

## 4. Bagian C — Akun Canary (*Silent Trap*) & Panel Superadmin

### 4.1 Aturan Murni Kembar TS ↔ Rust
- `web-desktop/src/lib/validations/keamanan-canary.ts` & `keamanan-canary.test.ts`
- `web-desktop/src/lib/validations/keamanan-canary.vektor.json`
- `web-desktop/src-tauri/src/desktop/keamanan_canary.rs`
- `web-desktop/src/lib/services/keamanan.ts` & `keamanan.test.ts` (letakkan helper DB non-`server-only` terpisah bila diimpor modul bersama seperti `operator-admin.ts` agar tes Bun tidak terkena `server-only`)
- `web-desktop/src/lib/auth/login-rate-limit.ts`

Invarian validasi:
- Maksimal **5 username Canary** aktif per perusahaan; format `3–64` karakter `[a-z0-9._-]`, dinormalisasi `trim().toLowerCase()`.
- Anti salah kunci akun asli: menolak menambah username Canary yang sudah ada di `master_operator`, dan menolak membuat/mengubah `master_operator` ke username yang sedang terdaftar di `app_security_canary`.
- Akses baca/tulis khusus Superadmin (`requireSuperadmin` / `wajib_superadmin`).

### 4.2 Perilaku Saat Disentuh (*Silent Trap*)
Titik kait: `api/auth/login/route.ts`, `api/password-reset/route.ts`, serta jalur login online / lupa password di `commands.rs` / `turso.rs`:
1. Jalankan 1x dummy hash verification (anti timing side-channel).
2. Terapkan penalti lockout maksimal di `auth_login_rate_limit` untuk IP klien (60 menit).
3. Cetak log JSON terstruktur 1 baris ke stdout/stderr + berkas log keamanan (`SECURITY_CANARY`, juga `SECURITY_BRUTEFORCE` saat lockout & `SECURITY_2FA_FAIL` saat 2FA gagal berulang) untuk dibaca CrowdSec di Tahap 2.
4. Catat ke `keamanan_log_kejadian` (`tingkat = 'kritis'`) dan picu alert instan Telegram `keamanan`.
5. Kembalikan respons generik `401` (`"Username atau password tidak sesuai."`) identik byte-per-byte dengan akun biasa.

### 4.3 Gateway, Command Tauri & UI Pengaturan Superadmin
- Gateway: `web-desktop/src/lib/gateways/keamanan.ts`
- API Web (POST saja, tanpa GET): `api/settings/keamanan/query/route.ts`, `api/settings/keamanan/canary/route.ts`
- Command Tauri (daftar lengkap di 3 tempat per workspace: `lib.rs`, `build.rs`, `capabilities/default.json`):
  - `desktop_get_keamanan_panel`
  - `desktop_add_canary_account`
  - `desktop_toggle_canary_account`
  - `desktop_delete_canary_account`
- UI Pengaturan (Web/Desktop + Mobile):
  - Perluas `NotifikasiTelegramCard.tsx` dengan kolom chat ID grup **Keamanan** + 6 sakelar kejadian.
  - Tambah `PengamananCanaryCard.tsx` (khusus Superadmin): kelola maks 5 username Canary + tabel **20 Kejadian Keamanan Terakhir** (`LIMIT 20`, read-only).

---

## 5. Bagian D — Hardening Build Anti-RE Dasar

1. **Obfuscation Compile-Time (`obfstr = "0.4"`):**
   - Pasang di `web-desktop/src-tauri/Cargo.toml` dan `mobile/src-tauri/Cargo.toml`.
   - Bungkus konstanta sensitif (`PRODUCT_PUBLIC_KEY_HEX` & prefix/issuer di `license.rs`, label KDF/vault & `OS_VAULT_SERVICE = "id.absensi.perusahaan.turso-vault"` di `secrets.rs`, magic header di `pairing.rs`). Pakai `obfstr!(...)` inline agar bebas error borrow `E0716`.
2. **Remap Path & Profil `release-dist` (`scripts/build-tauri-dist.ts`):**
   - Pastikan build distribusi menyetel `RUSTFLAGS="--remap-path-prefix=<repo_root>=/src --remap-path-prefix=<cargo_home>=/cargo"` sehingga path lokal mesin build (`C:\dev\absensi-perusahaan`, nama user OS) tidak bocor ke binary `.exe` / `.so`.
3. **Nol Source Map (`.map`):**
   - Setel eksplisit `productionBrowserSourceMaps: false` di `web-desktop/next.config.ts` dan `mobile/next.config.ts`.
   - Tambah pemeriksaan gagalkan build di `scripts/build-images.ts` dan `scripts/build-paket.ts` bila ditemukan berkas `*.map` di `.next/standalone` atau `out/`.
4. **Kunci Debug WebView2 & DevTools di Build Rilis:**
   - Di `web-desktop/src-tauri/src/lib.rs` (`#[cfg(not(debug_assertions))]`): bersihkan/tolak `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` terkait `--remote-debugging-port` sebelum membuat window.
   - Tambahkan `ReleaseHardeningGuard.tsx` di layout Web/Desktop & Mobile: nonaktifkan menu konteks Inspect dan shortcut DevTools (`F12`, `Ctrl+Shift+I`, `Ctrl+Shift+J`) khusus saat runtime Tauri rilis.

---

## 6. Kriteria Penerimaan & Gerbang Uji Tahap 1

1. Vektor kembar TS ↔ Rust lulus 100%: `telegram.test.ts`, `keamanan-canary.test.ts`, `keamanan.test.ts`, `cargo test --lib telegram`, `cargo test --lib keamanan_canary`.
2. Uji fungsional Canary: login username Canary mengembalikan `401` identik, langsung lockout IP, mencatat `keamanan_log_kejadian`, mencetak JSON `SECURITY_CANARY` bebas password, non-Superadmin ditolak `403`, dan 20 percobaan beruntun dalam 5 menit hanya menghasilkan **1 pesan Telegram**.
3. Uji Anti-RE: 0 berkas `.map` di output build, dan verifikasi biner segar `release-dist` tidak memuat string path lokal maupun `PRODUCT_PUBLIC_KEY_HEX` mentah.
4. `bunx biome format --write .`, `bunx biome check --write <berkas-diubah>`, `bun run sync:mobile`, dan `bun run check` penuh hijau, lalu commit checkpoint Tahap 1.
