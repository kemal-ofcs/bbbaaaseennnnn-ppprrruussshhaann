# Hasil Verifikasi Tahap 0 — `upgrade/arsitektur-keamanan`

Tanggal: 2026-12-27
Baseline: `111d136`
Skema DB: Tetap terkunci di **`v50`** (`REQUIRED_TABLE_COUNT = 109`, 68 `SNAPSHOT_TABLES`, tanpa migrasi DDL).

## Ringkasan Upgrade & Perubahan
- Stack TS/Bun/Next/React/Tauri/Rust diselaraskan (Next 16.4.6, React 19.3.1, Bun 1.5.0, Tauri 2.12.5, `rusqlite 0.44.0`, `reqwest 0.13.4` dengan `rustls-no-provider` + `ring` + `webpki-roots 0.26`).
- `exceljs` (+ `exceljs.d.ts`) dihapus penuh dari kedua workspace; `jspdf@4.2.1` + `jspdf-autotable@5.0.7` + `patches/jspdf@4.2.1.patch` dipasang.
- Profil build Cargo cepat (`[profile.release]` + `[profile.release-dist]` + `brotli opt-level = 3`) & `scripts/build-tauri-dist.ts` dipasang.
- **15 audit gate aktif** (14 gate baru/diselaraskan + `audit:docs`) + `inventaris:keamanan`, **nol whitelist**:
  - `audit:schema` — PASS
  - `audit:contract` — PASS (`web-desktop: 316`, `mobile: 322` command)
  - `audit:docs` — PASS
  - `audit:sql` — PASS (1.760 query diperiksa; bug mati `role_permission_audit` di `turso.rs` dihapus)
  - `audit:ui-guard` — PASS (32/32 halaman mutasi terjaga `isSubmittingRef`)
  - `audit:a11y` — PASS (0 kontrol tanpa label)
  - `audit:kontras` — PASS
  - `audit:page-guard` — PASS (`mobile/audit-absensi` & `mobile/operational` diberi redirect `/dashboard`; 4 kartu admin di `mobile/settings` diekstrak ke `mobile/src/components/settings/`)
  - `audit:dialog` — PASS (4 overlay dikonversi ke `<Modal>`, 2 overlay kamera diberi `role="dialog" aria-modal="true"`)
  - `audit:route-guard` — PASS (162/162 endpoint)
  - `audit:confirm` — PASS (0 dialog sistem `confirm()`/`alert()`/`prompt()`)
  - `audit:silent-catch` — PASS (0 kegagalan didiamkan tanpa alasan)
  - `audit:list-bound` — PASS (22 `SNAPSHOT_SOURCES` & query terkait diberi anotasi jujur atau `LIMIT`/`OFFSET`)
  - `audit:command-guard` — PASS
  - `audit:route-auth` — PASS

## Verifikasi Build & Test
- `bun run sync:mobile` — EXIT 0
- `bunx biome format --write .` — EXIT 0 (1.246 berkas)
- `bunx tsc --noEmit -p tsconfig.json` — EXIT 0
- `bun run inventaris:keamanan` — EXIT 0
- `web-desktop` Bun tests & parity (`hr-pengajuan`, `pajak`, `telegram`, `driver`, `xlsx`, `excel-export`, `berkas-transfer`, `download`) — PASS
- `cargo test --manifest-path web-desktop/src-tauri/Cargo.toml --lib` — **499 passed; 0 failed** (perbaikan 1 baris argumen `directive` hilang di `desktop/license.rs:1555`)
- `cargo test --manifest-path mobile/src-tauri/Cargo.toml --lib -- mobile::config:: mobile::device_location:: mobile::secrets:: mobile::share:: mobile::storage::` — **24 passed; 0 failed**

## Invarian Terjaga
- 0 referensi `exceljs` di `package.json`, `web-desktop/src`, `mobile/src`.
- 0 kebocoran `id.sekolah` / `web-public` / `gowa` di `scripts/`.
- `isMinifyEnabled = false` tetap aktif di `mobile/src-tauri/gen/android/app/build.gradle.kts`.
- Identitas perusahaan (`id.absensi.perusahaan*`, versi `0.1.0`, modul `drv_*`, `device_location.rs`, `AndroidNativeBridge.kt`, `backup-sesi.ts`) tetap utuh.
