# 20. Pola serangan per stack (checklist audit keamanan)

Dibuka oleh skill `audit-lalu-perbaiki` untuk setiap audit keamanan, "cari celah", atau "apakah
aman dari hacker". Peta temuan dan status port ada di `prd-audit-keamanan.md` (nomor T-xx sama
dengan register repo Manajemen Sekolah); yang sudah diterima di sana tidak ditawarkan ulang, cukup
disebut nomornya. Temuan baru diberi nomor T-berikutnya.

Cara pakai: untuk area yang diaudit, ambil baris yang relevan. **Di mana** = tempat yang di-Grep
dulu; **Celah** = yang dicari; **Invarian** = yang harus tetap benar (melanggarnya = temuan). Baris
bertanda "periksa" belum pernah diaudit di repo ini. Setiap kelas dicatat di laporan, termasuk yang
bersih.

Uji aktif (curl, skrip, emulator) HANYA ke `localhost`/emulator dengan data seed, dan hanya untuk
dugaan Tinggi/Kritis. Tidak pernah ke server produksi atau milik orang lain.

## 1. Database & penyimpanan

| Kelas | Di mana | Celah | Invarian |
|---|---|---|---|
| SQL injection TS | `src/lib/services/**`, `src/app/api/**` | `${…}` berisi input di string SQL | Nilai lewat `args`; yang dirangkai hanya konstanta, daftar `?`, atau angka terjepit |
| SQL injection Rust | `format!(` + `WHERE/LIKE/SET/VALUES` di `src-tauri/src/desktop/*.rs` | Nilai dari `text(filter, …)` ditempel, walau di-escape `''` | `params![…]`/`rows_as_json_dengan`; escape `''` hanya sisa lama (T-59) |
| Port & kredensial DB | `deploy/docker-compose.yml`, `Caddyfile`, `.env.example` | Port 8080 terbuka, `sqld` tanpa `SQLD_AUTH_JWT_KEY`, token lewat HTTP polos | Port tertutup; Desktop/Mobile lewat HTTPS proxy atau VPN (T-60) |
| Secret di bundle/git | `NEXT_PUBLIC_*`, `git ls-files`, `public/` | Token Turso/Telegram di klien atau ter-commit | Config dibaca tulis-saja; secret tidak pernah dikirim ke UI (periksa) |
| Hak akses DB berlebih | `turso.rs`, `buat-token-database.mjs` | Token penuh di setiap perangkat | Diterima T-01 (mitigasi: trigger append-only, `jejak_mutasi`, `perangkat_terdaftar`) |
| Cadangan | `portability.rs`, `deploy/cadangkan.sh`, `Cadangkan.cmd` | Ekspor tanpa frasa sandi, restore oleh non-Superadmin, trigger/view dari berkas | Frasa sandi wajib (T-19), ekspor + restore Superadmin (T-50, T-55), pembersihan objek skema (T-51), jadwal harian + salinan luar server (T-61) |

## 2. Autentikasi, sesi, hak akses

| Kelas | Di mana | Celah | Invarian |
|---|---|---|---|
| Route/command tanpa penjaga | `src/app/api/**/route.ts`, `#[tauri::command]` | Handler tanpa `requireWebPermission`/`require_permission` | `audit:route-auth`, `audit:command-guard` (T-05); pra-login hanya dengan `aksesPublik("alasan")`/`akses_publik("alasan")` |
| IDOR | Route/command yang menerima `id_*` (slip gaji, profil HRIS, kasbon) | Data karyawan lain lewat ganti id | "Diri sendiri" dan cakupan cabang/divisi dari SESI, tidak dari payload (periksa per modul) |
| Naik hak akses | `role-admin.ts`, `turso.rs::set_role_permissions`, `catalog.ts` | Admin memberi dirinya izin Superadmin, restore hub buatan | `SUPERADMIN_ONLY_PERMISSIONS` kembar TS ↔ Rust; command operator/role `wajib_superadmin` (T-31) |
| Pemisahan tugas | Gerbang batal/setujui (kasbon, cicilan, inventaris, jurnal, transfer, driver, keluar) | Pelaku menyetujui atau membatalkan catatannya sendiri | Pemutus/pembatal dibandingkan dengan pencatat dan pemohon (T-33, T-39); peninjau reset tidak boleh target berizin lebih (T-24) |
| Brute force | `login-rate-limit.ts` | Batas hanya per IP; login sukses mereset kuota orang lain | Kunci IP, IP+akun, dan akun lintas IP (T-25); IP dari entri XFF paling kanan |
| Hash password | `auth/password.ts`, `turso.rs` verifikasi | Teks polos, iterasi rendah | Minimum 100.000 iterasi, tanpa fallback teks polos (T-23) |
| Sesi | `session-store.ts`, `web-session.ts` | Sesi hidup setelah ganti/reset password atau karyawan keluar | Token di-hash; cookie `httpOnly`+`sameSite`+`secure`; dicabut saat ganti/reset password dan pegawai keluar (periksa) |
| 2FA / TOTP | `security/totp.ts`, `turso.rs` | Kode dipakai ulang, gagal 2FA jatuh ke offline | `totp_last_step` + klaim atomik (T-26) |
| Offline login | `commands.rs` login, `secrets.rs` | Akun nonaktif tetap masuk offline | Cache offline dilupakan saat cloud memastikan nonaktif (T-27) |

## 3. Sisi klien & input

| Kelas | Di mana | Celah | Invarian |
|---|---|---|---|
| XSS | `innerHTML`, `dangerouslySetInnerHTML`, `insertAdjacentHTML` | Nama/keterangan masuk HTML tanpa escape | Template cetak memakai fungsi escape (periksa setiap template baru) |
| CSRF | `assertSameOriginMutation` | Mutasi tanpa cek Origin | Tanpa header `Origin` = tolak; cookie `sameSite` |
| Upload | Foto absensi, laporan perjalanan, berkas HRIS | SVG/HTML berbaju gambar, ukuran tanpa batas | MIME persis CHECK cloud, batas ukuran, divalidasi Rust sebelum tulis lokal |
| Injeksi formula | `excel-export.ts`, `xlsx.ts` | Sel `=`, `+`, `-`, `@` dijalankan Excel | `netralkanFormula` di CSV (T-44); berkas transfer bank sengaja tidak diubah |
| Path traversal | `desktop_save_file`, command bertipe `path`/`file_name` | `../`, ekstensi `.exe` | Sesi wajib, 14 ekstensi, 50 MB (T-07) |

## 4. API, logika bisnis, infrastruktur

| Kelas | Di mana | Celah | Invarian |
|---|---|---|---|
| Mass assignment | Zod di route, `draft: Value` di Rust | Field `is_superadmin`, `status`, nominal ikut tersimpan | Zod `.strict()`; Rust membaca field satu per satu |
| Race condition | Pembayaran cicilan, kasbon, stok, nomor dokumen | Dua permintaan serentak menggandakan uang/stok | Transaksi tulis; saldo dan stok selalu diturunkan, tidak disimpan |
| Uang | `payroll/`, berkas transfer | `f64`/`from_f64_retain`, pembulatan beda Web vs Rust | `rust_decimal`; tarif per `effective_date`, run gaji membekukan tarif |
| Rekening | `hr_profil`, `app_bank_rekening`, Berkas Transfer | Rekening diganti diam-diam sebelum gaji ditransfer | Di `JEJAK_LUAR_SNAPSHOT`; tanda rekening baru berubah di Berkas Transfer |
| Jam perangkat | `scanner.rs`, `time_policy.rs` | Jam OS dimundurkan sebelum scan | Jam acuan dari sync, tolak selisih > 5 menit (T-02) |
| Lokasi palsu | `mobile_location_is_mock`, scan Mobile, laporan perjalanan | Fake GPS | Scan Mobile dengan lokasi palsu ditolak (keputusan P4 C1) |
| DoS | Pembaca body, daftar data | Body raksasa, `limit` tanpa batas | Body dibatasi; daftar dijepit (periksa route baru) |
| Bocoran galat | `toApiErrorResponse`, `console.error` | Stack trace, path, SQL ke klien | Galat tak terduga dibalas 500 umum (T-46) |
| Header/TLS | `next.config.ts`, `Caddyfile` | Tanpa `X-Frame-Options`/`nosniff`/HSTS | HSTS lewat `KOS_HSTS` hanya untuk sertifikat resmi (T-56); header Next (periksa) |
| Lisensi | `license/install`, gerbang lisensi | Lisensi diganti tanpa login | Tanda tangan Ed25519; mengganti lisensi aktif menuntut Superadmin (periksa) |

## 5. Khusus stack ini

| Kelas | Di mana | Celah | Invarian |
|---|---|---|---|
| Static export | `src/app/api/**` | `GET` handler tidak ikut export | Hanya `POST`/`PUT`/`PATCH`/`DELETE` |
| Tauri IPC | `capabilities/*.json`, `build.rs`, `tauri.conf.json` | Command tanpa sesi bisa dipanggil skrip WebView | Gate command; CSP Desktop ketat, emulator hanya di `devCsp` Mobile (T-20, T-58) |
| Tauri buka URL | `desktop_open_external_url` | Skema `file:`/`ms-msdt:` | Sesi wajib dan skema dibatasi (T-10) |
| Vault perangkat | `secrets.rs` | Token database terbaca dari folder profil | AES-256-GCM + kunci di keychain OS; Android = sandbox (T-22) |
| Sync | `sync.rs`, handler push `turso.rs` | Outbox memalsukan baris, UPDATE tabel append-only | `APPEND_ONLY_TABLES` + trigger cloud ber-`WHEN` (T-04); `jejak_mutasi` (T-21) |
| Android | `AndroidManifest.xml`, `/storage/emulated` | `allowBackup`, cleartext, berkas di penyimpanan bersama | Berkas lewat SAF; tidak ada path `/storage/emulated` |
| Rust umum | `&s[a..b]` pada string | Panik di tengah karakter multibyte | Pakai `chars()`/`split` |

## 6. Dependensi & rantai pasok

- `bun audit` di `web-desktop` dan `mobile`; `cargo audit` di kedua `src-tauri`. Yang tertahan
  dan alasannya ada di `prd-audit-keamanan.md` (T-13, T-14, T-57: jalur stronghold).
- Image Docker dikunci versinya; skill/plugin pihak ketiga dibaca isinya sebelum dipasang dan tidak
  menjalankan server/skrip tanpa persetujuan pemilik.
