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

Peta dibuat 2026-11-30; belum ada fase yang dikerjakan.
