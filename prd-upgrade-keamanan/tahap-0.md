# Tahap 0 — Upgrade Stack, Penghapusan `exceljs`, Optimasi Build & 14 Audit Gate

Induk: [../prd-upgrade-keamanan.md](../prd-upgrade-keamanan.md) (Keputusan K-1, K-3, K-4, K-5, K-12).
Sumber referensi pembanding: `c:\dev\sekolah` (`package.json`, `web-desktop/package.json`, `mobile/package.json`, `web-desktop/src-tauri/Cargo.toml`, `mobile/src-tauri/Cargo.toml`, `scripts/audit-*.ts`, `scripts/lib/*.ts`, `scripts/build-tauri-dist.ts`).
Target skema: tetap **`v50` (109 tabel)** — belum ada perubahan skema database pada tahap ini.

---

## 1. Tujuan

Membangun landasan dependensi, toolchain, profil build, dan **14 gerbang kualitas otomatis** yang identik dengan `sekolah` sebelum menyentuh arsitektur keamanan Fase 1–4. Seluruh temuan dari 8 audit gate baru dibersihkan tuntas di tahap ini tanpa mengubah tampilan visual utama.

---

## 2. Bagian A — Upgrade Stack & Dependensi (TS + Bun + Rust + Tauri)

### 2.1 Root `package.json` & Tooling
- Tambahkan `devDependencies` standar root:
  - `@biomejs/biome`: `2.4.2`
  - `@types/bun`: `^1.4.4`
  - `@types/node`: `^26.6.5`
  - Pertahankan `marked` jika masih dipakai `scripts/generate_doc_pdf.js` (cek dulu sebelum dihapus).
- Pastikan `tsconfig.json` root mengetik folder `scripts/` dengan bersih.

### 2.2 `web-desktop/package.json` & `mobile/package.json`
Selaraskan versi dependensi dengan baseline stabil `sekolah`:
- `packageManager`: `bun@1.5.0`
- `next`: `16.3.0` → **`16.4.6`**
- `react` & `react-dom`: `19.2.8` → **`19.3.1`** (`@types/react`, `@types/react-dom`: `^19.3.0`)
- `@tauri-apps/api` & `@tauri-apps/cli`: `^2.2.0`/`^2.3.0` → **`^2.12.4`**
- `@libsql/client`: `0.17.4` → **`0.18.0`**
- `zod`: `4.3.6` → **`4.6.7`**
- `zustand` (web-desktop): `5.0.9` → **`5.0.16`**
- `motion` (web-desktop): `12.34.2` → **`14.6.0`**
- `three` & `@types/three` (web-desktop): `0.182.0` → **`0.186.1`** / **`0.186.0`**
- `@react-three/fiber` (web-desktop): `9.3.0` → **`9.8.2`**
- `@zxing/browser`: `0.2.0` → **`0.2.1`**
- `tailwind-merge` (web-desktop): `3.4.1` → **`3.7.0`**
- `postcss`: `^8.5.26` → **`^8.5.31`**
- `undici`: tambah/update ke **`^8.12.2`** di `web-desktop` & `mobile`
- `@types/bun`: `1.3.14` → **`1.4.4`**, `@types/node`: `^20` → **`22.20.5`**, `@types/qrcode`: `1.5.5` → **`1.5.6`**
- `overrides`: selaraskan keamanan transitif (`nanoid: ^3.3.18`, `source-map-js: ^1.2.2`, `ws: ^8.23.0`).
- **Playwright E2E (`@playwright/test`):** sengaja **TIDAK** dipasang dulu (sesuai K-2).

### 2.3 Hapus `exceljs` + Pasang `jspdf` (K-4)
- Hapus `exceljs` dari `web-desktop/package.json` dan `mobile/package.json` (verifikasi ulang nol import di `src/`).
- Hapus `web-desktop/src/types/exceljs.d.ts` dan `mobile/src/types/exceljs.d.ts`, serta bersihkan rujukan usang `ExcelJS` di `web-desktop/AGENTS.md`.
- Tambahkan `jspdf`: `4.2.1` + `jspdf-autotable`: `5.0.7` beserta `patches/jspdf@4.2.1.patch` (salin dari `sekolah` ke `web-desktop/patches/` & `mobile/patches/` dan daftarkan di `patchedDependencies`).
- Pastikan `src/lib/client/xlsx.ts`, `excel-export.ts`, `employee-workbook.ts`, dan `berkas-transfer.ts` lulus seluruh unit test tanpa regresi.

### 2.4 Upgrade Rust & Tauri (`web-desktop/src-tauri/Cargo.toml` & `mobile/src-tauri/Cargo.toml`)
- `rust-version = "1.89.0"` (naik dari `1.77.2`).
- `tauri = "2.12.5"`, `tauri-build = "2.7.4"`.
- `rusqlite`: naikkan ke `0.44.0` (pada Tahap 0 tetap `features = ["bundled"]` dulu; fitur `bundled-sqlcipher` + `aes`/`cbc` diaktifkan di Tahap 4 agar risiko terisolasi!).
- `reqwest`: selaraskan fitur TLS aman (`default-features = false, features = ["json", "rustls-no-provider", "gzip", "brotli", "deflate"]`) + `rustls` (`ring`, `std`, `tls12`) + `webpki-roots = "0.26"` di Desktop **dan** Mobile (sehingga tidak pernah menarik `aws-lc-rs`/`aws-lc-sys` dan menolak User CA sejak Tahap 0).
- `dev-dependencies`: tambahkan `reqwest = { version = "0.13.4", default-features = false, features = ["rustls"] }` bila unit test memanggil `reqwest::Client::new()` langsung.
- Linux keyring support di Desktop: `[target.'cfg(target_os = "linux")'.dependencies]` `keyring = { version = "3.6", features = ["sync-secret-service", "crypto-rust"] }`, plus `libc = "0.2"` untuk target linux/android.
- **Pertahankan wajib di Mobile:** `jni = "0.21.1"` (dipakai `device_location.rs` untuk deteksi Fake GPS driver) dan `tauri-plugin-android-fs = "29.0.0"`.
- Tambahkan `tauri-plugin-opener = "2.5"` di Mobile bila dibutuhkan sebagai fallback pembuka tautan eksternal.
- **Optimasi Profil Build Cargo** (Desktop & Mobile):
  - `[profile.dev.package.{pbkdf2,sha2,argon2,scrypt,aes,cbc}]` `opt-level = 3`.
  - `[profile.release]`: `opt-level = "s"`, `lto = "off"`, `codegen-units = 64`, `incremental = true`, `panic = "abort"`, `strip = "symbols"` (Mobile: `strip = true`), plus `[profile.release.package.brotli]` `opt-level = 3` agar kompresi proc-macro `out/` tidak memakan belasan menit.
  - Siapkan `[profile.release-dist]` (`lto = "fat"`, `codegen-units = 1`, `incremental = false`, `strip = true`, `debug = 0`, `panic = "abort"`, `brotli opt-level = 3`) + `scripts/build-tauri-dist.ts` (penghitungan `RUSTFLAGS` remap-path aktif penuh di Tahap 1).
  - Tambahkan skrip `tauri:build:dist` (Desktop) dan `tauri:android:build:dist:arm64` + `tauri:android:build:arm64:uji` (Mobile).
- **Periksa breaking changes Next.js 16.4.6 / React 19.3.1 / Zod 4.6.7 / Motion 14.6.0 / Tauri 2.12.5:** perbaiki error `tsc --noEmit`, `biome check .`, atau `cargo test` yang muncul akibat kenaikan versi.

---

## 3. Bagian B — Penyelarasan & Pemasangan 14 Audit Gate (K-5)

Pindahkan/salin skrip audit dari `c:\dev\sekolah\scripts\` ke `C:\dev\absensi-perusahaan\scripts\` dan sesuaikan agar **tidak** mengharapkan direktori `web-public/` (karena `absensi-perusahaan` hanya memiliki `web-desktop/` dan `mobile/`):

| # | Script Root (`package.json`) | Status | Fungsi |
| :--- | :--- | :--- | :--- |
| 1 | `audit:schema` (`scripts/schema-audit.ts`) | Sudah ada — selaraskan | Paritas DDL 4 lapisan di SQLite nyata |
| 2 | `audit:contract` (`scripts/audit-sync-contract.ts`) | Pindahkan dari `.agents/...` ke `scripts/` + selaraskan | Paritas `SNAPSHOT_TABLES`, `SNAPSHOT_SOURCES`, `CANONICAL_SYNC_ROUTES`, command Tauri, & permission |
| 3 | `audit:kontras` (`scripts/audit-kontras.ts`) | Sudah ada — selaraskan | Rasio kontras warna light/dark |
| 4 | `audit:command-guard` (`scripts/audit-command-guard.ts`) | Sudah ada — selaraskan | Semua `#[tauri::command]` wajib cek izin/sesi |
| 5 | `audit:route-auth` (`scripts/audit-route-auth.ts`) | Sudah ada — selaraskan | Semua API route privat wajib cek otorisasi |
| 6 | `audit:sql` (`scripts/audit-sql.ts`) | **BARU** | Cegah interpolasi SQL mentah, `date('now')` non-WIB, dan antipola SQLite |
| 7 | `audit:ui-guard` (`scripts/audit-ui-guard.ts`) | **BARU** | Cegah `invoke()`/`fetch("/api/...")` langsung di UI (wajib via `gateways/*`) |
| 8 | `audit:page-guard` (`scripts/audit-page-guard.ts`) | **BARU** | Halaman privat Web/Desktop wajib `canAccessArea` → `/forbidden`, Mobile wajib `useEffect` → `router.replace` |
| 9 | `audit:a11y` (`scripts/audit-a11y.ts`) | **BARU** | Aturan aksesibilitas wajib (label, tombol, semantik) |
| 10 | `audit:dialog` (`scripts/audit-dialog.ts`) | **BARU** | Overlay layar penuh (`fixed inset-0`) wajib `<Modal>` atau `<dialog>` native |
| 11 | `audit:route-guard` (`scripts/audit-route-guard.ts`) | **BARU** | Larangan handler `GET` di `src/app/api/**/route.ts` & penjagaan route |
| 12 | `audit:confirm` (`scripts/audit-confirm.ts`) | **BARU** | Kepatuhan konfirmasi simpan (`KonfirmasiSimpan.tsx`, `data-tanpa-konfirmasi` / `data-konfirmasi`) |
| 13 | `audit:silent-catch` (`scripts/audit-silent-catch.ts`) | **BARU** | Larangan `catch {}` kosong yang menelan error diam-diam |
| 14 | `audit:list-bound` (`scripts/audit-list-bound.ts`) | **BARU** | Semua query list wajib memiliki `LIMIT` / batas halaman agar bebas OOM |
| + | `inventaris:keamanan` (`scripts/inventaris-keamanan.ts`) | **BARU (bantu)** | Inventaris otomatis seluruh endpoint, command, dan titik masuk keamanan |

*(Catatan: salin juga helper `scripts/lib/{cloud-schema.ts,rust-literals.ts,snapshot-tables.ts,titik-masuk.ts}` yang dipakai skrip audit di atas, serta rangkai ke-14 audit ke `check:quick` dan `check` di root `package.json`.)*

### Penanganan Pelanggaran Kode Lama (Zero Whitelist)
- Jalankan masing-masing dari 8 audit gate baru satu per satu dan catat seluruh pelanggaran di `web-desktop/` dan `mobile/`.
- Perbaiki langsung sumber pelanggarannya (mis. tambah `LIMIT`, ganti `catch {}` menjadi penanganan error/log terukur, pindahkan overlay ke `<Modal>`, lengkapi guard halaman, pindahkan pemanggilan API langsung ke `gateways/*`) **tanpa** menambah daftar pengecualian di `scripts/audit-*.ts` dan **tanpa** mengubah desain visual utama halaman.
- Jika `audit:confirm` memerlukan `KonfirmasiSimpan.tsx` yang belum ada di `absensi-perusahaan`, porting komponen `KonfirmasiSimpan.tsx` + pasangkan atribut `data-tanpa-konfirmasi` pada form cari/filter sesuai standar `sekolah`.

---

## 4. Kriteria Penerimaan & Gerbang Uji Tahap 0

1. `bun install` sukses di root, `web-desktop/`, dan `mobile/` tanpa konflik dependensi; `exceljs` tidak lagi ada di `package.json`, `bun.lock`, maupun `src/`.
2. Seluruh **14 audit gate** (`audit:schema` s.d. `audit:route-auth`) hijau **100% tanpa whitelist**.
3. `bunx biome format --write .`, `bun run sync:mobile`, `web-desktop` (`lint` + `typecheck` + `test` + `test:rust`), dan `mobile` (`lint` + `typecheck` + `test` + `test:rust`) semuanya lulus lewat `bun run check`.
4. Uji regresi khusus perusahaan tetap hijau: `driver.test.ts`, `driver-absensi.test.ts`, `backup-sesi.test.ts`, `license.test.ts`, serta `cargo test --lib` untuk `driver`, `device_location`, `license`, `scanner`.
5. Commit checkpoint rapi di branch `upgrade/arsitektur-keamanan`.

---

## 5. Urutan Pengerjaan

| Langkah | Isi | Gerbang Terarah |
| :--- | :--- | :--- |
| 0.1 | Update `package.json` root, `web-desktop`, `mobile` + hapus `exceljs` + pasang `jspdf` & patch + `bun install` | `bun run typecheck` kedua workspace |
| 0.2 | Update `Cargo.toml` Desktop & Mobile (`tauri 2.12.5`, `rusqlite 0.44`, `reqwest rustls-no-provider`, profil build) + `scripts/build-tauri-dist.ts` | `cargo test --lib` Desktop & Mobile |
| 0.3 | Salin & sesuaikan 8 audit gate baru + `scripts/lib/*` (tanpa asumsi `web-public/`) dan daftarkan di root `package.json` | Jalankan tiap audit gate baru, inventarisasi temuan |
| 0.4 | Perbaiki seluruh pelanggaran audit gate baru di `web-desktop/` & `mobile/` tanpa whitelist dan tanpa merusak visual | Seluruh 14 audit gate hijau |
| 0.5 | `bunx biome format --write .`, `bun run sync:mobile`, `bun run check` penuh + commit checkpoint Tahap 0 | `.claude/HASIL.md` hijau |
