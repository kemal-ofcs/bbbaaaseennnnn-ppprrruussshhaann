# Tahap 2 — Keamanan Fase 2: Perimeter Server Open Source (Docker WAF/CrowdSec & Windows Standalone)

Induk: [../prd-upgrade-keamanan.md](../prd-upgrade-keamanan.md) (Keputusan K-6, K-8).
Bergantung pada: [tahap-1.md](tahap-1.md) (format log JSON `SECURITY_CANARY`, `SECURITY_BRUTEFORCE`, `SECURITY_2FA_FAIL`).
Sumber referensi teruji: `c:\dev\sekolah\deploy\*`, `c:\dev\sekolah\scripts\{build-images.ts,build-paket.ts,deploy-security.test.ts}` (termasuk perbaikan jalur Windows & Linux commit `c190119`).
Target skema: tetap **`v51` (111 tabel)**.

> **Perbedaan kunci dari `sekolah`:** `absensi-perusahaan` **TIDAK** memiliki layanan `web-public` (situs publik) maupun `GOWA` (WhatsApp). Seluruh berkas `deploy/`, `Caddyfile`, `docker-compose.yml`, wizard `siapkan-server.sh`, `Siapkan.cmd`, dan `deploy-security.test.ts` disesuaikan bersih khusus layanan perusahaan (`database`, `web`, `proxy`, plus opsional `crowdsec`, dan slot siap-pakai `sync` untuk Tahap 3).

---

## 1. Tujuan

1. Jalur **Docker (Linux / Windows WSL 2):** menghadirkan Caddy custom (`xcaddy`) dengan **Coraza WAF + OWASP Core Rule Set (CRS)** aktif bawaan 100% offline, URL umpan (*decoy paths*), serta **CrowdSec** sebagai profile opsional `--profile keamanan`.
2. Jalur **Windows Standalone (`Mulai.cmd`):** melengkapi `caddy.exe` dengan **WAF ringan bawaan Caddy** (`deploy/windows/snippets/site-waf-windows.caddy`) **tanpa** menyematkan `coraza-coreruleset` (mencegah false positive Windows Defender — pelajaran teruji dari `sekolah`), plus wizard otomatis **`Pasang-Prasyarat-Windows.cmd`** dan **`Siapkan.cmd`**.
3. Menyediakan wizard **`deploy/siapkan-server.sh`** (Linux/WSL 2), panduan lengkap **`deploy/KEAMANAN-SERVER.md`**, dan suite uji otomatis **`scripts/deploy-security.test.ts`**.

---

## 2. Arsitektur Perimeter `deploy/`

```text
Internet / LAN Perusahaan
        │ (hanya port 80 & 443 — atau port kustom Caddy Windows Standalone)
        ▼
┌──────────────────────────────────────────────────────────────────────┐
│  Docker: perusahaan-proxy (Custom Caddy via xcaddy, 100% offline)    │
│   1. URL Umpan (/.env, /phpmyadmin, /.git, /backup.sql, /wp-login)   │
│   2. Coraza WAF + OWASP CRS (Paranoia Level 1, aktif bawaan)         │
│   3. CrowdSec Caddy Bouncer (aktif bila KOS_CROWDSEC_API_KEY diisi)  │
│   4. JSON Access Log → ./data/caddy/logs/access.log                  │
│                                                                      │
│  Windows Standalone: caddy.exe + site-waf-windows.caddy              │
│   (blokir pola serangan & URL umpan tanpa coraza-coreruleset)        │
└──────────────┬───────────────────────────────────────┬───────────────┘
               │                                       │
     (Docker --profile keamanan)                       ▼
┌─────────────────────────────────┐      ┌─────────────────────────────┐
│  perusahaan-crowdsec            │      │  perusahaan-web (Next.js)   │
│  - Parse Caddy JSON access log  │      │  (tulis ./data/logs/        │
│  - Parse security.jsonl (T1)    │      │   security.jsonl)           │
│  - Ban IP otomatis lokal/online │      └──────────────┬──────────────┘
└─────────────────────────────────┘                     │ (internal)
                                                        ▼
                                         ┌─────────────────────────────┐
                                         │  perusahaan-database (sqld) │
                                         │  Port 8080 TERTUTUP TOTAL   │
                                         └─────────────────────────────┘
```

---

## 3. Komponen yang Dibangun / Diperbarui

### 3.1 Image Caddy Custom & Coraza WAF (`deploy/proxy/`)
- `deploy/proxy/Dockerfile`: multi-stage `caddy:2.x-builder-alpine` (versi terkunci) mengompilasi `coraza-caddy/v2` + `caddy-crowdsec-bouncer/http` dan membundel OWASP CRS versi terkunci ke `/etc/caddy/coraza/crs/` (jalan 100% offline di `.tar`).
- `deploy/proxy/entrypoint.sh`: memuat konfigurasi WAF & bouncer kondisional tanpa mematikan proxy bila CrowdSec tidak diaktifkan.
- `deploy/proxy/coraza/coraza.conf` & `crs-exclusions.conf`:
  - `SecRuleEngine On` (override diagnostik lewat `KOS_WAF_MODE=DetectionOnly`), `SecRequestBodyLimit 12582912` (12 MB), `SecResponseBodyAccess Off`.
  - Pengecualian false positive teruji untuk upload foto absensi/driver, berkas `.xlsx`/`.pdf`/`.sppgbak`, dan konten Bahasa Indonesia pada Paranoia Level 1.
- `deploy/proxy/snippets/global-waf.caddy` & `site-waf.caddy`: matcher URL umpan (`/.env*`, `/.git*`, `/phpmyadmin*`, `/pma*`, `/wp-login.php`, `/wp-admin*`, `/xmlrpc.php`, `/backup.sql*`, `/dump.sql*`, `/database.sql*`, `/actuator*`, `/vendor/phpunit*`, `/cgi-bin/*`) membalas `404` polos + menulis tag log untuk CrowdSec.

### 3.2 Integrasi CrowdSec (`deploy/crowdsec/` & `deploy/docker-compose.yml`)
- Tambah layanan `crowdsec` (`container_name: perusahaan-crowdsec`, `profiles: ["keamanan"]`, image versi terkunci) pada `deploy/docker-compose.yml`.
- Pasang konfigurasi offline lengkap:
  - `deploy/crowdsec/acquis.yaml`, `profiles.yaml`, `start.sh`, `notifications/http.yaml`
  - Parser: `parsers/s01-parse/kos-caddy-logs.yaml`, `kos-security-logs.yaml`
  - Skenario custom:
    1. `scenarios/kos-canary-trap.yaml` (1x `SECURITY_CANARY` → ban 24 jam)
    2. `scenarios/kos-decoy-path.yaml` (2x URL umpan dalam 5 menit → ban 12 jam)
    3. `scenarios/kos-login-bruteforce.yaml` (lonjakan `SECURITY_BRUTEFORCE` / `429` → ban 4 jam)
- Pastikan `services/keamanan.ts` juga menulis baris JSON keamanan ke jalur `./data/logs/security.jsonl` (jika `KOS_SECURITY_LOG_FILE` disetel oleh Docker/Windows) dengan rotasi aman agar CrowdSec dapat membacanya langsung.
- Menjalankan `docker compose up -d` tanpa `--profile keamanan` tetap berjalan mulus dengan Caddy + Coraza WAF aktif.

### 3.3 Jalur Windows Standalone (`deploy/windows/`) & Wizard Otomatis
- `deploy/windows/snippets/site-waf-windows.caddy`: aturan WAF ringan native Caddy (blokir URL umpan, path traversal, SQLi/XSS umum, batas ukuran body) — **TIDAK** menyematkan berkas `coraza-coreruleset` (invarian anti-false-positive Windows Defender).
- Perbarui `deploy/windows/mulai.mjs` dan `deploy/windows/.env.example`: memuat snippet WAF ringan, menyetel log keamanan, dan memastikan `127.0.0.1` binding internal.
- Tambah wizard konfigurasi & prasyarat (disesuaikan khusus Absensi Perusahaan, tanpa referensi sekolah/situs publik):
  - `deploy/Pasang-Prasyarat-Windows.cmd` & `deploy/pasang-prasyarat-windows.ps1`
  - `deploy/windows/Siapkan.cmd` & `deploy/windows/siapkan.mjs`
  - `deploy/siapkan-server.sh` (Linux / WSL 2)
- Perbarui `scripts/build-images.ts` (ikut mem-build & menyimpan image proxy custom ke paket `.tar` offline, cek 0 `.map`) dan `scripts/build-paket.ts` (ikut mengemas `site-waf-windows.caddy`, `Siapkan.cmd`, `siapkan.mjs`, `Pasang-Prasyarat-Windows.cmd`, `KEAMANAN-SERVER.md`, cek 0 `.map`, dan pastikan 0 berkas `coraza-coreruleset` masuk zip Windows).

### 3.4 Dokumentasi & Tes Otomatis Deploy
- Tulis `deploy/KEAMANAN-SERVER.md` khusus **Absensi Perusahaan** (matriks pengamanan Windows Standalone vs Windows+WSL2 vs Linux Native, Windows Firewall, matikan RDP, BitLocker, `ufw` + `DOCKER-USER`, SSH `ed25519`, VPN Tailscale/WireGuard, backup 3-2-1).
- Perbarui `deploy/README.md` & `deploy/windows/README.md`.
- Porting & sesuaikan `scripts/deploy-security.test.ts` (menguji kontrak `Caddyfile`, `docker-compose.yml`, `coraza.conf`, skenario CrowdSec, larangan `coraza-coreruleset` di paket Windows, port `8080` tertutup, nol kebocoran kata `sekolah`/`web-public`/`gowa`).

---

## 4. Kriteria Penerimaan & Gerbang Uji Tahap 2

1. `bun test scripts/deploy-security.test.ts` lulus 100%.
2. Validasi `docker compose -f deploy/docker-compose.yml config` (baik tanpa profile maupun `--profile keamanan`) dan validasi sintaks `Caddyfile` bersih.
3. Paket Windows (`scripts/build-paket.ts`) tidak mengandung berkas `coraza-coreruleset` apa pun dan memuat `site-waf-windows.caddy` + wizard `Siapkan.cmd`.
4. Nol false positive pada alur normal Web (login, scanner, foto absensi/driver, laporan perjalanan, ekspor `.xlsx`/PDF, impor Excel, backup `.sppgbak`).
5. `bunx biome format --write .`, `bun run sync:mobile`, dan `bun run check` hijau, lalu commit checkpoint Tahap 2.
