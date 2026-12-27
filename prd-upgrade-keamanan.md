# PRD — Upgrade Arsitektur, Stack, Audit Gate & Penguatan Keamanan 3-Tier (Absensi Perusahaan)

Disusun: 2026-12-27 | Branch kerja: `upgrade/arsitektur-keamanan` (berangkat dari baseline commit `111d136`)
Referensi arsitektur teruji: `c:\dev\sekolah` (hanya lapisan stack, audit gate, keamanan Fase 1–4, 3-tier Rust Sync Server, dan SQLCipher — **tanpa** modul sekolah, **tanpa** `web-public`, dan **tanpa** GOWA/WA).

Dokumen ini adalah cetak biru terkunci hasil sesi `/grill-me`. Satu sesi pengerjaan cukup membaca berkas induk ini + satu berkas `prd-upgrade-keamanan/tahap-N.md` yang sedang dikerjakan.

---

## 1. Latar Belakang & Tujuan

Proyek **Absensi Perusahaan** (`C:\dev\absensi-perusahaan`) saat ini berada pada:
- Skema database **v50 (109 tabel; 68 `SNAPSHOT_TABLES`)**, arsitektur sinkronisasi masih **2-tier** (perangkat Desktop/Mobile menyimpan token database langsung ke `sqld`/Turso).
- Stack frontend & Rust tertinggal dari baseline stabil `sekolah` (Next.js `16.3.0`, React `19.2.8`, Tauri `2.11.3`, `rusqlite 0.41` tanpa enkripsi, Rust `1.77.2`, sisa dependensi mati `exceljs 4.4.0`).
- Gerbang kualitas root baru memuat **6 audit** (belum memiliki 8 audit gate keamanan/SQL/UI/a11y/guard tambahan).
- Belum memiliki 4 lapisan keamanan lanjutan: deteksi intrusi (*Canary Silent Trap* + Telegram `keamanan`), perimeter server (*Coraza WAF* + *CrowdSec* + wizard hardening), arsitektur 3-tier (*Rust Sync Server* + `KOSP2` + TLS Pinning + Android Anti-Tamper), dan enkripsi SQLite lokal (*SQLCipher* pure-Rust + OS Keychain / Android Keystore).

**Tujuan utama (Tahap 0 → Tahap 4):**
1. Menyejajarkan stack dependensi, profil build Rust, zero-dep spreadsheet (`xlsx.ts` + `jspdf`), dan **14 audit gate** dengan proyek `sekolah` tanpa melonggarkan satu pun gerbang.
2. Menutup total celah 2-tier (nol token DB di perangkat klien), pencabutan perangkat otoritatif di server, enkripsi SQLite lokal (`SQLCipher`), dan perlindungan anti-RE / anti-tamper Android tanpa merusak janji **offline-first** maupun fitur khusus perusahaan (`driver`/`perjalanan`, deteksi Fake GPS JNI `device_location.rs`, `AndroidNativeBridge.kt`, `backup-sesi.ts`, cek lisensi online `desktop_check_license_online`).
3. Menjaga migrasi **100% backward-compatible (zero-data-loss)** dari database pelanggan v50 → v51 → v52 dan dari SQLite polos → SQLCipher.

---

## 2. Keputusan Pemilik (Dikunci 2026-12-27 via `/grill-me`)

Seluruh keputusan berikut bersifat final dan berlaku lintas Tahap 0–4:

| ID | Domain | Keputusan Final |
| :--- | :--- | :--- |
| **K-1** | Strategi Upgrade | **Porting terarah (*in-place*)** di `C:\dev\absensi-perusahaan` pada branch `upgrade/arsitektur-keamanan` (bukan clone dari `sekolah`), menjaga 100% keutuhan modul perusahaan (`drv_*`, `device_location.rs`, `AndroidNativeBridge.kt`, `backup-sesi.ts`, cek lisensi online) dan kontinuitas migrasi DB v50 → v51+. |
| **K-2** | Cakupan Tahap | Eksekusi **Tahap 0 sampai Tahap 4** (Stack + 14 Audit Gate + Keamanan Fase 1–4 + 3-Tier + SQLCipher). Fitur bisnis horizontal opsional (Dasbor Eksekutif, Rapel/Slip Email, HRIS tambahan, WA) ditunda ke Tahap 5 terpisah setelah peninjauan visual. Playwright E2E tidak dipasang dulu. |
| **K-3** | Identitas & Penamaan | Pertahankan `identifier` (`id.absensi.perusahaan` & `id.absensi.perusahaan.mobile`), layanan keyring (`id.absensi.perusahaan.*`), serta nama crate/paket eksisting (`absensi_sppg_*`) agar nol risiko regresi instalasi lama. Crate 3-tier baru dinamai **`crates/perusahaan-core`** dan **`crates/perusahaan-sync-server`**. Naikkan versi rilis ke **`1.0.0`** saat seluruh tahap selesai. |
| **K-4** | Spreadsheet & PDF | Hapus `exceljs` (+ `exceljs.d.ts`), gunakan `src/lib/client/xlsx.ts` + `excel-export.ts` zero-dep yang sudah ada, dan tambahkan `jspdf 4.2.1` + `jspdf-autotable 5.0.7` (beserta patch `jspdf@4.2.1.patch` dari `sekolah`). |
| **K-5** | 8 Audit Gate Baru | Pasang **semua 8 audit gate tambahan sekaligus di Tahap 0** (`audit:sql`, `audit:list-bound`, `audit:route-guard`, `audit:page-guard`, `audit:silent-catch`, `audit:ui-guard`, `audit:a11y`, `audit:dialog`, `audit:confirm`, plus `inventaris:keamanan`) dan perbaiki seluruh pelanggaran langsung tanpa whitelist, tanpa mengubah tampilan visual utama. |
| **K-6** | Target Hosting & Deploy | Upgrade penuh **kedua jalur** (tanpa `web-public` & tanpa GOWA): (1) **Docker Linux/WSL2** — Caddy custom + Coraza WAF OWASP CRS (100% offline) + CrowdSec `--profile keamanan` + `siapkan-server.sh`; (2) **Paket Windows Standalone** — `Mulai.cmd` + WAF ringan Caddy (`site-waf-windows.caddy`, **dilarang** menyematkan `coraza-coreruleset` demi mencegah false positive Windows Defender) + wizard `Siapkan.cmd` & `Pasang-Prasyarat-Windows.cmd`. Keduanya menyertakan `perusahaan-sync-server` + dukungan opsional Turso Cloud di belakang server. |
| **K-7** | Nasib Mode 2-Tier | Setelah 3-tier stabil (Tahap 3B), langsung **pensiunkan mode 2-tier** (`turso`/`self_hosted` langsung dari perangkat) di build rilis Desktop & Mobile. Build rilis hanya mendukung **`server_aplikasi`** (3-tier via pairing `KOSP2`) dan **`local_file`**. Mode 2-tier hanya aktif di debug atau feature Cargo `legacy-direct-db`. |
| **K-8** | Canary & Telegram `keamanan` | **Silent Trap** (maks 5 username Canary, dummy hash anti-timing, lockout IP maksimal, log JSON terstruktur `SECURITY_CANARY` / `SECURITY_BRUTEFORCE` / `SECURITY_2FA_FAIL`, respons `401` identik) + alert Telegram bidang `keamanan` (**6 kejadian inti** + cooldown 15 menit anti-flood, bebas bocoran rahasia). |
| **K-9** | Anti-Tamper Android & Driver | **Hybrid Ketat kontekstual perusahaan:** blokir keras **APK Repackaging** (verifikasi SHA-256 keystore rilis) dan **Frida/Debugger aktif**; pada **HP Root**, kirim alert Telegram `keamanan` + blokir otomatis modul sensitif (`payroll.*`, `accounting.*`, `loan.*`, `installment.*`, `trip.tariff`, `trip.pay`, `database_backup.*`, `roles.*`, `operators.*`, `settings.*`), sementara scanner absensi & laporan perjalanan driver (`trip.report` + deteksi Fake GPS JNI `device_location.rs`) tetap berjalan normal. Sediakan sakelar Superadmin (`keamanan_blokir_root = 1`) bila perusahaan ingin memblokir total HP Root. |
| **K-10** | Anti-MITM & Lisensi Native | Tolak User CA (`network_security_config.xml` + `webpki-roots`/`ring`) + **TLS Pinning TOFU** via `KOSP2` dengan rotasi pin bertanda tangan Ed25519. Gerbang lisensi Web disatukan ke binary native Rust (`POST /_internal/license/check`), dengan tetap mempertahankan cek lisensi online (`desktop_check_license_online` / `KOS_LICENSE_SERVER_URL`). |
| **K-11** | Enkripsi SQLite Lokal | **SQLCipher penuh pure-Rust (`RustCrypto`)** pada `rusqlite 0.44` (`bundled-sqlcipher`, bebas OpenSSL/Perl/NASM): Desktop via OS Keychain (`id.absensi.perusahaan.sqlcipher`), Mobile via **Android Keystore** (`KeystoreBridge.kt` + JNI, digabung rapi bersama `AndroidNativeBridge.kt` & `SecurityBridge.kt` di `patch-android-release.ts`), dengan auto-migrasi zero-data-loss SQLite polos → terenkripsi dan UI pemulihan `DbKeyRecoveryPanel.tsx`. |
| **K-12** | Disiplin Eksekusi & Verifikasi | Dikerjakan bertahap **1 tahap per sesi/checkpoint** dengan `bun run check` (lint + typecheck + test TS + cargo test + seluruh 14 audit gate) hijau sebelum pindah tahap. Di akhir Tahap 4 dilakukan uji build rilis Desktop Windows + Android ARM64 APK. |

---

## 3. Peta Arsitektur Target (Pasca Tahap 4)

```text
[Browser Admin Web]                  [Desktop (.exe) / Mobile (.apk)]
                                     ├─ SQLite Terenkripsi (SQLCipher pure-Rust + Keychain/Keystore)
                                     ├─ Outbox Offline-First (100% utuh, termasuk drv_* & backup-sesi)
                                     ├─ Anti-Repackaging, Anti-Frida, Root Hybrid + Fake GPS JNI
                                     ├─ AndroidNativeBridge (Share/Save/OpenExternal) + Tolak User CA + Pin TOFU
                                     └─ NOL Token Database! Hanya Device Secret & Token Sesi Rotasi
              │                                       │
              │ HTTPS                                 │ HTTPS (/_sync/*)
              ▼                                       ▼
┌────────────────────────────────────────────────────────────────────────┐
│  Docker: Caddy Custom + Coraza WAF (OWASP CRS offline) + CrowdSec opt. │
│  Windows Standalone: Caddy + WAF Ringan (site-waf-windows.caddy)       │
└──────────────────────────┬──────────────────────────┬──────────────────┘
                           │                          │
                           ▼                          ▼
             [Next.js Web (web-desktop)]   [perusahaan-sync-server (axum)]
             (UI + proxy auth/API)         ├─ Validasi Sesi, Device, RBAC, Lisensi Ed25519
                           │               ├─ Mesin Push/Pull + Least-Privilege 68 Tabel
                           └───────┬───────┘  (crates/perusahaan-core — 1 Sumber Kebenaran Rust)
                                   │ Jaringan internal (port 8080 tertutup total)
                                   ▼
                     [Database: sqld Lokal / Turso Cloud]
                                   │
                                   ▼
                 [Telegram Bot (bidang `keamanan`, satu arah)]
```

---

## 4. Peta Tahap, Skema & Ketergantungan

| Tahap | Dokumen | Cakupan Utama | Versi Skema | Risiko |
| :--- | :--- | :--- | :--- | :--- |
| **0** | [tahap-0.md](prd-upgrade-keamanan/tahap-0.md) | Upgrade stack TS/Rust/Tauri, hapus `exceljs` + pasang `jspdf`, profil build Cargo cepat & `release-dist`, pasang **8 audit gate baru** (total 14) + perbaiki seluruh pelanggaran tanpa whitelist | `v50` (tetap, 109 tabel) | Rendah–Sedang |
| **1** | [tahap-1.md](prd-upgrade-keamanan/tahap-1.md) | Canary *Silent Trap* + Alert Telegram `keamanan` (6 kejadian + cooldown) + Build Hardening Anti-RE (`obfstr!`, remap path, nol `.map`, kunci debug WebView2, `ReleaseHardeningGuard`) | **`v51`** (+2 tabel cloud-only = 111 tabel) | Rendah |
| **2** | [tahap-2.md](prd-upgrade-keamanan/tahap-2.md) | Hardening `deploy/` Docker (Caddy + Coraza WAF OWASP CRS offline + CrowdSec `--profile keamanan` + `siapkan-server.sh`) & Windows Standalone (WAF ringan Caddy + `Siapkan.cmd` + `Pasang-Prasyarat-Windows.cmd`) + `deploy-security.test.ts` + `KEAMANAN-SERVER.md` | `v51` (tetap) | Rendah–Sedang |
| **3A** | [tahap-3.md](prd-upgrade-keamanan/tahap-3.md) | Root Cargo workspace (`crates/perusahaan-core` + `crates/perusahaan-sync-server`), pairing `KOSP2` + TLS Pinning TOFU, migrasi pipa push/pull/cloud-only Desktop & Mobile, penyatuan gerbang lisensi native Rust, Android Anti-Repackaging + Frida/Root Hybrid (selaras `AndroidNativeBridge.kt` & `device_location.rs`) | **`v52`** (+2 tabel cloud-only & 1 kolom = 113 tabel) | Tinggi |
| **3B** | [tahap-3.md](prd-upgrade-keamanan/tahap-3.md) | Penyaringan snapshot least-privilege `SNAPSHOT_TABLE_SCOPE` untuk seluruh **68 `SNAPSHOT_TABLES`** (termasuk pemisahan 10 tabel `drv_*`), pembersihan tabel lokal lintas akun (PC bersama), dan pensiunkan mode 2-tier di build rilis | `v52` (tetap) | Sedang–Tinggi |
| **4** | [tahap-4.md](prd-upgrade-keamanan/tahap-4.md) | Enkripsi SQLite lokal **SQLCipher pure-Rust (`RustCrypto`)** di Desktop (OS Keychain `id.absensi.perusahaan.sqlcipher`) & Mobile (`KeystoreBridge.kt` Android Keystore), auto-migrasi zero-data-loss, `DbKeyRecoveryPanel.tsx`, bump versi `1.0.0`, uji build rilis Desktop Windows + APK Android ARM64 | `v52` (tetap) | Tinggi |

---

## 5. Invarian Keras (Dilarang Dilanggar di Semua Tahap)

1. **Sumber kebenaran tunggal:** `web-desktop/` adalah sumber kebenaran kode bersama; salinan Mobile selalu dihasilkan `bun run sync:mobile` (kecuali berkas non-sync yang dicerminkan manual).
2. **Paritas 4 lapisan skema** untuk setiap tabel tersinkron (`storage.rs`, `turso.rs`, `sync.rs`, `db-schema.ts` + `db-migrations.ts`). Tabel cloud-only baru (`v51`, `v52`) wajib dibuat identik di `turso.rs` dan `db-schema.ts`/`db-migrations.ts`, menaikkan pasangan `CURRENT_SCHEMA_VERSION` + `REQUIRED_TABLE_COUNT` + `CLIENT_SCHEMA_VERSION`, memperbarui tes migrasi/konsistensi, tanpa masuk `SNAPSHOT_TABLES`.
3. **Aturan murni kembar TS ↔ Rust** diuji memakai berkas vektor JSON bersama (`*.vektor.json`).
4. **Dilarang menghidupkan kembali HTTP sync di TypeScript:** seluruh 3-tier menggunakan satu sumber kebenaran di Rust (`crates/perusahaan-core`).
5. **Gateway & Static Export:** UI selalu lewat `src/lib/gateways/*`; nol handler `GET` di `src/app/api/**/route.ts`.
6. **Zero Leakage & Aset Perusahaan Utuh:** tidak boleh ada string `sekolah`/`id.sekolah.manajemen`/`web-public`/`GOWA` bocor ke repo ini; seluruh modul perusahaan (`drv_*`, `device_location.rs`, `AndroidNativeBridge.kt`, `backup-sesi.ts`, `desktop_check_license_online`) wajib tetap lulus 100% tesnya.
7. **Audit gate tanpa whitelist:** seluruh 14 audit gate wajib hijau murni tanpa daftar pengecualian tambahan.
8. **Gerbang akhir tiap tahap:** `bunx biome format --write .` → `bunx biome check --write <berkas-diubah>` → `bun run sync:mobile` → `bun run check` hijau sebelum commit checkpoint tahap dan lanjut ke tahap berikutnya.
