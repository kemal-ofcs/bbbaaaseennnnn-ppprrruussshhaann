# PRD: port audit keamanan dari Manajemen Sekolah

Sumber: `C:\dev\sekolah\prd-audit-keamanan.md` dan register `prd-audit-keamanan/temuan.md`
(Fase 0–8, di-commit 2026-11-30). Dokumen ini memetakan setiap temuan bertanda "relevan perusahaan"
ke kode repo ini, lalu membaginya ke fase port. Satu fase = audit ulang di repo ini → laporan →
keputusan → perbaikan TS ↔ Rust + sinkron Mobile → `jalankan-antislop` → `jalankan-check`.

Prinsip: kode sekolah adalah acuan perilaku, bukan untuk disalin buta. Nama tabel, izin, modul,
dan nomor sentinel di repo ini berbeda (sentinel cloud aktif saat dipetakan: `-2044`).

## 1. Peta temuan (dipetakan 2026-11-30, dari grep, belum audit penuh)

| # | Sekolah | Bukti di repo ini | Status awal | Fase |
|---|---|---|---|---|
| T-05 | Gate `audit:command-guard`, `audit:route-auth` | `package.json` hanya punya `audit:schema/contract/docs/kontras` | Berlaku | P0 |
| T-07 | `desktop_save_file` tanpa batas ekstensi/ukuran | ada `require_permission("holidays.view")`, batas ekstensi/ukuran belum terlihat | Diperiksa | P0 |
| T-09 | `mobile_share_file`, `mobile_save_file_to_device` tanpa sesi | `require_session` tidak terlihat di Mobile | Berlaku | P0 |
| T-10 | Command tanpa sesi | `desktop_open_external_url` tanpa penjaga | Berlaku | P0 |
| T-04 | Append-only hanya dijaga kode | tidak ada `RAISE(ABORT` di `turso.rs`/`db-schema.ts` | Berlaku | P1 |
| T-18 | Token database bersama tanpa cabut per perangkat | `deploy/buat-token-database.mjs`: `a: "rw"` tanpa `exp`, tidak ada `perangkat_terdaftar` | Berlaku | P1 |
| T-19 | Cadangan `local_file` tanpa frasa sandi | `portability.rs:216` `passphrase: Option<&str>` | Diperiksa | P1 |
| T-20 | CSP Mobile `https:* http:*` | `mobile/src-tauri/tauri.conf.json` `connect-src … https:* http:*` | Berlaku | P1 |
| T-21 | Tidak ada jejak "siapa mengubah apa" di cloud | tidak ada `jejak_mutasi` | Berlaku | P1 |
| T-23 | Fallback teks polos, iterasi minimum 1.000 | `turso.rs:12121` `iterations < 1_000`, `:12144` "Fallback legacy plaintext"; TS sudah 100.000 | Berlaku (Rust) | P2 |
| T-24 | Peninjau reset mengambil alih akun berizin lebih tinggi | `password-reset.ts:456` hanya cek `password_reset.approve` | Berlaku | P2 |
| T-25 | Rate limit login hanya per IP, sukses mereset | `login-rate-limit.ts`: 5/5 menit, `clearLoginFailures` | Berlaku | P2 |
| T-26 | Kode TOTP bisa dipakai ulang | tidak ada `totp_last_step` | Berlaku | P2 |
| T-27 | Cache login offline akun nonaktif | `commands.rs:637` sudah menolak personil nonaktif | Diperiksa (mungkin sudah) | P2 |
| T-30 | Route audit absensi menulis alfa dengan izin lihat | `api/attendance-audit/route.ts:21` `attendance_audit.view` | Berlaku | P3 |
| T-31 | Kelola role/operator Desktop tanpa wajib Superadmin | `desktop_save_operator`/`desktop_save_role` tidak terlihat penjaganya; `set_role_permissions` hanya `roles.manage` | Berlaku | P3 |
| T-11 | Beda izin command ↔ route | belum ada inventaris | Berlaku | P3 |
| T-02 | Jam scan dari jam OS | `scanner.rs:547` menyalin `timestamp_scan` apa adanya | Berlaku | P4 |
| T-08/16 | Token QR tetap; fitur "Ganti token kartu" | tidak ada fitur ganti token | Berlaku | P4 |
| T-33 | Kasbon diputus peminjam/pencatatnya sendiri | `loan.rs:797` `decide_loan` | Diperiksa | P5 |
| T-39 | Pembatalan oleh pencatatnya sendiri | `cicilan::cancel_payment`, `inventory::cancel_mutation`/`cancel_service`, `accounting::reverse_journal`, plus modul khas perusahaan (driver, transfer, hr_keluar) | Diperiksa | P5 |
| T-50 | Admin bawaan memegang `database_backup.export` | `desktop_export_database` hanya `require_permission`; izin tidak di `SUPERADMIN_ONLY` | Berlaku | P6 |
| T-51 | Restore memasang trigger/view dari cadangan | `portability.rs` `inspect_candidate` tanpa pembersihan | Berlaku | P6 |
| T-44 | CSV tidak menetralkan formula | `lib/client/excel-export.ts` `exportToCsv` | Berlaku | P6 |
| T-46 | Galat tak terduga diteruskan sebagai 400 | `api-response.ts` tanpa cabang `TypeError`/500 | Berlaku | P6 |
| T-12/15 | rusqlite 0.40.2 (RUSTSEC-2026-0459), cookie, url | `Cargo.toml:28` `rusqlite 0.40.2` | Berlaku | P6 |

Tidak berlaku (modulnya tidak ada di repo ini): T-06 (command debug tidak ada), T-17/T-29 (wali),
T-32/T-34/T-36 (presensi kelas, honor JP, nilai), T-40 (kunci nilai), T-41/T-42/T-43 (PMB),
T-45 (tidak ada gateway WA kustom; Telegram memakai host tetap), T-48 (`web-public`).
Diterima di sekolah dan diterima sama di sini kecuali pemilik memutuskan lain: T-01 (mitigasi
berlapis), T-03, T-13, T-14, T-22, T-28, T-35, T-37, T-38, T-47, T-49.

## 2. Fase port

| Fase | Isi | Wajib diperiksa tambahan khas perusahaan |
|---|---|---|
| P0 | Gate command/route + penjaga sesi | Command driver, trips, license, telegram |
| P1 | Trigger append-only cloud, `perangkat_terdaftar`, frasa sandi cadangan, CSP Mobile, `jejak_mutasi` | Tabel buku perusahaan (akuntansi, transfer, upah driver) masuk daftar append-only dan jejak |
| P2 | Auth: password, reset, rate limit, TOTP, cache offline | — |
| P3 | RBAC: route alfa, Superadmin di role/operator, inventaris beda izin | Izin HRIS rahasia, license |
| P4 | Jam acuan scan + ganti token kartu | Absensi driver/perjalanan |
| P5 | Pemisahan tugas | Rekap upah driver, berkas transfer bank, pesangon `hr_keluar`, pembalik jurnal |
| P6 | I/O + dependensi + cadangan | — |

## 3. Prasyarat

- Working tree repo ini punya ±100 berkas belum di-commit (fitur gaji massal: `payroll/*`,
  `turso.rs`, `storage.rs`, `sync.rs`, `db-migrations.ts`, `rbac-migration.test.ts`). Port menyentuh
  berkas yang sama, jadi pekerjaan itu di-commit dulu (setelah check lulus) supaya diff tiap fase
  terpisah.
- Gaya teks UI: "kamu" (bukan "Anda").

## 4. Status

Peta dibuat 2026-11-30.

**P0 ditulis 2026-11-30** (keputusan A, B, C sesuai rekomendasi; belum di-commit):
- A: `scripts/lib/titik-masuk.ts`, `audit:command-guard`, `audit:route-auth` (diport dari sekolah
  tanpa bagian `web-public`/wali/gateway), masuk `check:quick` dan `check`. Penanda
  `akses_publik("alasan")` di 20 command pra-login (Desktop + salinan Mobile) dan
  `aksesPublik("alasan")` di 10 handler. Hasil: 628 command (588 dijaga, 40 publik), 198 handler
  (188 dijaga, 10 publik), nol pelanggaran.
- B: `desktop_save_file` wajib sesi; `periksa_berkas_simpan` membatasi 14 ekstensi dan 50 MB
  (+ tes Rust `tests_simpan_berkas`).
- C: `mobile_share_file` dan `mobile_save_file_to_device` wajib sesi (`require_session` kini
  `pub(crate)`).

**P1a ditulis 2026-11-30** (keputusan A, B, C, E, F sesuai rekomendasi; D = P1b; belum di-commit):
- A: `sync::APPEND_ONLY_TABLES` (18 tabel buku, semuanya ditulis cloud dengan `ON CONFLICT DO
  NOTHING`, tidak pernah UPDATE/DELETE) + `trigger_append_only` ber-`WHEN` di `ensure_sync_pulse`.
  Cloud saja, tidak di SQLite lokal (alasan sama dengan sekolah: pemegang berkas bisa `DROP
  TRIGGER`, tarikan upsert bisa macet).
- B: `jejak_mutasi` (dibuat di kedua jalur provisioning, `REQUIRED_TABLE_COUNT` 108, masuk rencana
  promosi dan daftar khusus cloud `audit:contract`) + `trigger_jejak` untuk 17 tabel snapshot
  (`TABEL_JEJAK_MUTASI`) dan `master_operator`/`app_role` (kolom rahasia hanya memicu). `hr_kontrak`
  tidak perlu jejak karena sudah append-only.
- C: `hr_profil` (hanya `bank`, `no_rekening`, `nama_rekening`, `keuangan_diubah_oleh`) dan
  `app_bank_rekening` di `JEJAK_LUAR_SNAPSHOT`. Penanda rekening baru berubah di Berkas Transfer → P5.
- E: `frasa_ekspor` (minimal 8 karakter) di `portability::export_database` + kedua
  `DatabaseBackupCard`.
- F: `https:* http:*` dihapus dari CSP Mobile (belum diuji di emulator).
- Sentinel cloud `-2045`; daftar tes `DELETE FROM schema_migration` ikut. Tes Rust
  `penjaga_append_only_dan_jejak_mutasi`, `frasa_ekspor_wajib_minimal_delapan_karakter`.

**P1b ditulis 2026-11-30** (keputusan D; belum di-commit), diport dari sekolah v76:
- Tabel cloud-only `perangkat_terdaftar` (DDL kembar `turso.rs` ↔ `db-migrations.ts`), skema v49
  (`CLIENT_SCHEMA_VERSION`, `CURRENT_SCHEMA_VERSION`, `REQUIRED_TABLE_COUNT` 109), sentinel `-2046`,
  dikecualikan dari promosi (Mode Database Lokal tidak melapor).
- `desktop/perangkat.rs` (ikut `sync-rust-modules.ts`): `tegakkan` di akhir `sync::synchronize`,
  paling sering 5 menit sekali, berkunci `license::current_device_code`; perangkat yang dicabut
  membuang sesi dan vault token (`lupakan_database`, juga dipakai `desktop_clear_turso_config`).
  Kegagalan jaringan tidak pernah menghapus token.
- Command `desktop_list_devices`/`desktop_revoke_device`/`desktop_restore_device` (Superadmin,
  perangkat yang sedang dipakai tidak bisa mencabut dirinya) dan `POST /api/settings/devices(/query)`.
  SQL daftar/cabut/pulihkan kembar di `validations/perangkat.ts`, diperiksa harfiah oleh
  `perangkat.test.ts`.
- `PerangkatTerdaftarCard` (identik di kedua shell, `filesToCopy`): tab Data di Pengaturan
  Web/Desktop, Pengaturan Mobile; langkah cabut di `deploy/README.md`.

**P2 ditulis 2026-11-30** (keputusan A–E sesuai rekomendasi; belum di-commit):
- A (T-24, Tinggi di sini karena tidak ada pemeriksaan sama sekali): `resetApprovalRejection` /
  `reset_approval_rejection` + `RESET_TARGET_IZIN_LEBIH_SQL` kembar (vektor + tes harfiah). Ditolak:
  menyetujui pengajuan sendiri, target Superadmin oleh non-Superadmin, target berizin lebih.
- B (T-23): jalur teks polos dihapus TS + Rust, minimum iterasi 100.000 di keduanya.
- C (T-25): `login-rate-limit.ts` tiga kunci (IP 10/5 mnt, IP+akun 5/5 mnt, akun lintas IP 20/15
  mnt blokir 15 mnt); sukses hanya mengurangi satu jatah IP.
- D (T-26): `master_operator.totp_last_step` (v50, sentinel `-2047`) + `TOTP_KLAIM_LANGKAH_SQL`
  kembar, `matchTotpStep` / `match_totp_step`.
- E (T-27): `secrets::offline_operator_id` / `lupakan_offline_operator` di KEDUA `secrets.rs`;
  dipanggil di lengan `LOGIN_REJECTED` (lewat `reload_operator`) dan di `enforce_rbac_revision`.
- Koreksi catatan P0: `desktop_password_recovery_with_code` sudah dicatat percobaan gagalnya
  (`reject_login`) dan route Web-nya ber-rate limit. Cari akun lupa password tanpa batas hanya
  menampilkan email/HP tersamar, diterima seperti di sekolah.

**P3 ditulis 2026-11-30** (keputusan A–D sesuai rekomendasi; belum di-commit). Paritas izin
command ↔ route: 122 sama, 17 konstanta (sama setelah dicek), 9 beda, 5 di antaranya route 2FA
multi-aksi yang wajar.
- A (T-31): `wajib_superadmin` di 8 command operator/role; Rust `SUPERADMIN_ONLY_PERMISSIONS`
  + penyaring di `set_role_permissions`; tes paritas daftar di `rbac-migration.test.ts`.
- B (T-30): `/api/attendance-audit` menuntut `alfa.trigger` (tombol UI sudah dijaga izin itu).
- C: `desktop_delete_backup` menuntut `backups.manage` + `operational.delete`, sama dengan Web.
- D (T-11): daftar role Desktop dengan `roles.view` diterima (hanya nama role).

**P4 ditulis 2026-11-30** (keputusan A, B, C1 sesuai rekomendasi; belum di-commit):
- A (T-02): jam acuan di `scanner.rs` (ikut sinkron ke Mobile). `sync::synchronize` yang berhasil
  menarik memanggil `scanner::catat_jam_acuan(database_unix_seconds)`; perkiraan = jam database +
  `Instant`. Selisih > 300 detik ditolak (juga offline selama aplikasi terbuka); tanpa acuan scan
  diterima dengan `CATATAN_JAM_BELUM_TERVERIFIKASI` di `catatan_sistem`. Mode Database Lokal tidak
  terlindungi. Tes `jam_perangkat_dibandingkan_dengan_jam_acuan`.
- B (T-08/T-16): "Ganti token kartu" di modal QR Karyawan (Web/Desktop, `employees.manage`):
  `desktop_rotate_employee_token` → `operational::rotate_employee_token` (event `employee/token`),
  `PUT /api/employees` aksi `rotate-token` → `gantiTokenKartu` (log perubahan tanpa token).
- C1 (T-03, khas perusahaan): gateway scanner Mobile memanggil `periksaLokasiPalsu` sebelum kirim;
  `lokasiPalsu: true` membuat geofence menolak scan ("Lokasi palsu terdeteksi").
  `mobile_location_is_mock` kini menerima `trip.report` atau `scanner.use`. Batas: tanda dari
  WebView, tidak menangkap aplikasi yang dibongkar (setingkat T-01).

**P5 ditulis 2026-11-30** (keputusan A–D sesuai rekomendasi; belum di-commit). Sudah aman sebelumnya:
kontrol empat mata run gaji, `validate_pemutus` pengajuan pembelian, penjaga diri sendiri HRIS.
- A (T-33): `pemutus_kasbon_ditolak` / `pemutusKasbonDitolak` kembar (vektor sama) di
  `desktop_loan_decide` dan `/api/loans/decide`; peminjam dibaca lewat `karyawanAktor` di Web.
- B (T-39): modul baru `pemisahan_tugas.rs` (ikut sinkron) ↔ `validations/pemisahan-tugas.ts` +
  `services/pemisahan-tugas.ts`. `PENCATAT_*_SQL` kembar untuk bayar cicilan, mutasi inventaris,
  bayar upah driver, bayar reimburse; penjaga di 4 command dan 4 route. Superadmin dikecualikan.
- C: tanda peringatan `rekening_baru_diubah` di berkas transfer: kolom baru `BARIS_TRANSFER_SQL`
  membaca `jejak_mutasi` `hr_profil` 30 hari terakhir (bank/nomor/nama berbeda dari sekarang, jadi
  ganti-lalu-kembalikan tetap tertangkap). Tidak menolak baris.
- D: pembalik jurnal manual, batal servis, batal penyesuaian cuti diterima tanpa perubahan.

**P6 ditulis 2026-11-30** (keputusan A–F sesuai rekomendasi; belum di-commit):
- A (T-51): `portability::bersihkan_objek_skema` membuang trigger, view, dan sentinel negatif berkas
  cadangan sebelum dipasang; `turso::lupakan_skema_terverifikasi` mengosongkan cache sehingga
  `ensure_schema` memasang ulang yang asli (termasuk trigger P1). Tes
  `trigger_dan_view_cadangan_dibuang_sebelum_dipasang`.
- B (T-44): `netralkanFormula` di `exportToCsv` + 12 vektor; berkas transfer bank tidak diubah.
- C (T-46): `toApiErrorResponse` membalas `TypeError`/`RangeError`/`ReferenceError`/`SyntaxError`
  dan galat sistem Node (`code` `E…`) dengan 500 umum + log. Ditambah atas permintaan pemilik:
  galat database mentah (`SQLITE_`, `no such table/column`, `constraint failed`, `LibsqlError`)
  juga dibalas 500 umum supaya nama tabel/kolom tidak bocor; `UNIQUE` tetap 409 seperti
  sebelumnya. Tes di `api-response.test.ts`.
- D (T-50): `database_backup.export` masuk `SUPERADMIN_ONLY_PERMISSIONS` TS + Rust;
  `desktop_export_database` dan `mobile_export_database_to_device` menolak non-Superadmin.
- E (T-12/T-15 dll.): rusqlite 0.41.1 / libsqlite3-sys 0.39.1, cookie 0.18.3, url 2.5.9, rustls
  0.23.46, rustls-webpki 0.103.17, quinn-proto 0.11.19, quinn-udp 0.5.16, h2 0.4.21 (Desktop),
  webpki-roots/webpki-root-certs 1.0.12. `column_names()` sudah lewat `.into_iter()`, tidak perlu
  diubah.
- F: crypto-bigint dan curve25519-dalek (lewat stronghold), `zip` (build), `rkyv` 0.7 (lockfile,
  tidak terkompilasi) diterima; ditinjau ulang saat stronghold rilis baru.

Semua fase port P0–P6 sudah ditulis. Sisa: `jalankan-antislop` + `jalankan-check` pemilik, compile
dan tes Rust Mobile, uji UI/emulator (daftar perangkat, ganti token kartu, Fake GPS, jam acuan,
penolakan pembatalan, tanda rekening di Berkas Transfer).

**Audit lanjutan sekolah (T-52..T-61) diport 2026-11-30** (pemilik menyetujui semua; belum di-commit):
- Tidak berlaku: T-52, T-53, T-54 (portal wali/PMB tidak ada di repo ini). T-57 diterima bersama T-13.
- T-55: `database_backup.restore` masuk `SUPERADMIN_ONLY` (TS + Rust); `desktop_import_database` dan
  `desktop_import_database_bytes` menolak non-Superadmin (`tolak_pemulihan_bukan_superadmin`, tes
  `pemulihan_superadmin_tests`).
- T-58: alamat emulator (`10.0.2.2`, `localhost`, `127.0.0.1`) pindah dari `csp` ke `devCsp` Mobile;
  belum diuji di emulator.
- T-59: `rows_as_json_dengan` + placeholder untuk riwayat scan dan harian di `dashboard_data`
  (tes `rows_as_json_dengan_tests`); pemanggil lain di berkas itu masih memakai escape `''`.
- T-56: `{$KOS_HSTS}` di Caddyfile; otomatis di paket Windows bila `KOS_TLS` berisi email, manual
  lewat `.env` di Docker.
- T-60: blok database HTTPS di Caddyfile (port 8080 tetap tertutup) + tabel jalur A/B/C di
  `deploy/README.md`.
- T-61: `deploy/cadangkan.sh` (cron, masuk `build-images.ts`) dan `deploy/windows/Cadangkan.cmd`
  (dijadwalkan `Pasang-otomatis.cmd` 02.00, dicopot `Copot-otomatis.cmd`), 14 salinan, panduan
  salinan luar server dan uji pemulihan.
- Ikut diport: `NolDepanAngka` (input angka tampil "0300"), di kedua shell + `filesToCopy`.
