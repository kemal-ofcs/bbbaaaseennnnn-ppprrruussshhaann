---
name: audit-lalu-perbaiki
description: >-
  Audit berbasis bukti atas satu area Absensi Perusahaan (keamanan pre-launch, sinkronisasi/outbox,
  atau satu fitur) di Web, Desktop, dan Mobile: temuan bernomor dengan severity, file:baris, dampak
  nyata, dan fix; minta keputusan per huruf, BERHENTI, lalu kerjakan HANYA yang disetujui dengan
  paritas TS+Rust, sinkronisasi Mobile, dan tes. Pakai untuk "audit…", "audit mendalam", "cek apakah
  X sudah benar/aman", "cari bug/celah keamanan", "apakah aman dari hacker", "cek serangan
  siber/checklist serangan", "pentest", "bug hunting", "audit sinkronisasi/outbox", "audit keamanan
  command Tauri", "tutup celah keamanan", atau balasan keputusan per huruf atas daftar temuan. Bukan
  untuk satu bug yang gejalanya jelas (`debug-akar-masalah`), fitur baru (`sppg-fullstack`), tema
  saja, error skema tunggal (`resolve-sync-schema-mismatch`), review diff/PR, atau commit.
---

# Audit lalu Perbaiki

Aturan proyek ada di `CLAUDE.md`, `web-desktop/AGENTS.md`, dan
`.agents/skills/absensi-sppg-rules/references/`; bila bertentangan, `CLAUDE.md` menang. Ingat:
aturan bisnis dieja kembar TS ↔ Rust, `web-desktop` kanonik, UI hanya lewat gateway. Mobile yang
TIDAK disalin skrip: `src/app/**`, `src/components/**` (kecuali `filesToCopy`), dan `lib.rs`,
`build.rs`, `capabilities/`, `config.rs`, `secrets.rs`, `storage.rs`, `share.rs`, `payroll.rs`.
Repo ini tidak punya portal publik (`web-public`) atau portal wali.

## A. Batasi cakupan

1. Satu kalimat: area, build, jenis audit (keamanan/fungsional). Cek `MEMORY.md`.
2. Bila user meminta "jangan ubah sebelum approve", Fase B–C hanya membaca; kueri hanya `SELECT`.
3. Jangan bertanya kecuali cakupan benar-benar tidak bisa ditebak; sebut tafsiran di kalimat pertama.

## B. Petakan dan buktikan

4. Gerbang murah dulu, hasilnya diarahkan ke berkas: `bun run audit:schema`, `bun run
   audit:contract`, `tsc --noEmit` per workspace (`node_modules/.bin/tsc`, bukan `npx tsc`), dan
   `bun .claude/skills/audit-lalu-perbaiki/scripts/drift.ts` (salinan Rust Mobile identik?).
5. Skrip kandidat (bukan vonis, buka setiap hit): `scripts/command-guards.ts` (command tanpa
   `require_permission`) dan `scripts/ipc-args.ts` (argumen `invokeDesktop` wajib camelCase).
6. Inventaris titik masuk di semua build (halaman, komponen, gateway, route, service, command +
   modul Rust) lewat Grep nama fungsi/field, termasuk `mobile/src/app` dan `mobile/src/components`.
   Telusuri tiap alur dari tombol sampai tulis database: validasi, keunikan, nasib data lama, pesan
   galat.
7. Keamanan, periksa dan catat setiap kategori (termasuk yang bersih). Buka
   `.agents/skills/absensi-sppg-rules/references/20-pola-serangan.md` dulu: tabel kelas serangan per stack (di mana di-Grep, celah,
   invarian) dan peta temuan `prd-audit-keamanan.md`; keputusan yang sudah diterima di sana tidak
   ditawarkan ulang, temuan baru diberi nomor T-berikutnya. Uji aktif hanya ke `localhost`/emulator.
8. Checklist khas repo ini:

   | Area | Yang dicari | Petunjuk |
   |:--|:--|:--|
   | Guard command | Mutasi global berizin terlalu sempit (mis. `sync.view` untuk operasi yang menimpa cloud) | baca body yang memanggil `force_*`, `enqueue` massal |
   | Outbox | `sync::enqueue(..., None)` pada jalur yang bisa memakai data basi; error enqueue ditelan | `grep -n "let _ = sync::enqueue"` |
   | Android storage | Path `/storage/emulated/0/...` apa pun | `grep -rn "/storage/emulated"` |
   | Uang | `Decimal::from_f64_retain`, float untuk nominal (Web dan Rust membulatkan beda) | `grep -rn "from_f64_retain\|f64"` di `payroll/` |
   | Panic Rust | `&s[a..b]` pada string, `len() - n` pada `usize` | regex `&[a-z_.]+\[[^\]]*\.\.` |
   | Tanggal | `toISOString().slice(0, 10)` dari "sekarang" (UTC, salah 00:00–07:00 WIB) | `grep -rn "toISOString()"` |
   | Guard halaman | Halaman privat tanpa `canAccessArea`; Mobile pakai `router.replace` | loop semua `page.tsx` |
   | Kamera | `ref = controls` tanpa cek sudah di-stop/di-unmount | `startCamera` di scanner Web dan `ScannerView.tsx` Mobile |
   | Race UI | `load()` async menulis state tanpa nomor urut saat tab/filter berubah | `useCallback(async` + `set*` |
   | Zod vs CHECK | Skema `sync-schema.ts` lebih longgar dari CHECK cloud di `turso.rs` | bandingkan `CHECK *(` dengan `z.enum` |
   | UNIQUE | UNIQUE kolom bisnis di tabel tersinkron (target `ON CONFLICT` sync disengaja) | `grep -n UNIQUE storage.rs turso.rs` |

9. Fungsional: uji bolak-balik (template → isi → import; export → sunting → import ulang).
10. Verifikasi setiap dugaan (baca baris, cek pemanggil, cek lapisan pertahanan lain: CHECK lokal,
    validasi handler, guard halaman Mobile). Klaim angka dibuktikan dengan eksekusi kecil
    (`bun -e …`). Jangan mencetak secret; cukup "ada/kosong".

## C. Laporan, lalu BERHENTI

```markdown
<Berapa temuan, jenis audit, gerbang bawaan yang lulus, belum ada kode diubah.>

## Jawaban pertanyaan Anda
**"<pertanyaan>"** <jawaban langsung, file:baris>

## Temuan (urut dampak)
| # | Area | Masalah ([file:baris](path#Lbaris)) | Dampak nyata |
<Keamanan: tiap temuan diberi Severity, Lokasi, Eksploitasi/alur kejadian, Fix.>

**Yang sudah benar:** <kategori bersih>
**Belum tercakup:** <apa dan kenapa>

## Keputusan
**A. <topik>:** <opsi>. *(Rekomendasi saya.)*
Bug murni yang dikerjakan tanpa keputusan: <nomor>.
```

Severity = dampak nyata di proyek ini, termasuk kondisi yang melemahkannya. Temuan tanpa bukti
tidak dilaporkan; yang belum dibuktikan eksekusi/kompilasi ditandai "belum diverifikasi".

## D. Kerjakan hanya yang disetujui

11. Kalimat pertama: tafsiran atas jawaban user, termasuk yang TIDAK dikerjakan. Catat keputusan di
    memori.
12. Sebelum mengubah atau menghapus simbol, Grep seluruh repo termasuk `mobile/src/app`,
    `mobile/src/components`, kedua `build.rs`, `capabilities/default.json`,
    `permissions/autogenerated/`. Menghapus command menyentuh fungsi, kedua `lib.rs`, kedua
    `build.rs`, kedua capability, berkas `.toml`-nya, dan gateway TS.
13. Per nomor, dari yang paling terisolasi: sunting `web-desktop`, aturan identik TS ↔ Rust dengan
    pesan sama; fungsi bersama diberi opsi yang hanya dikirim pemanggil yang butuh; satu tes yang
    gagal bila logikanya rusak (vektor kembar bila aturan dieja dua kali). Bug yang sama di halaman
    Mobile (tidak disalin) diperbaiki terpisah.
14. Dari `mobile/`: `bun run scripts/sync-rust-modules.ts` dan `bun run scripts/sync-frontend-lib.ts`;
    `drift.ts` harus identik; kembalikan berkas Mobile yang hanya berubah akhir baris;
    `bunx biome check --write <berkas>`.
15. Kode `#[cfg(target_os = "android")]`: `cargo check --lib --target aarch64-linux-android` dengan
    `CC_`/`AR_`/linker diarahkan ke NDK. Hindari mutasi di dalam blok `#[cfg]`.
16. Verifikasi per berkas: `tsc`, `bun test <berkas>`, `cargo test <nama>` dengan keluaran ke
    scratchpad (baca baris `test result` saja). Claude TIDAK menjalankan `bun run check`/
    `check:quick`, suite Rust penuh, antislop, atau commit; pemilik menjalankan `jalankan-antislop`
    lalu `jalankan-check` (ringkasan di `.claude/HASIL.md`). Agen lain (Antigravity) menjalankan
    `jalankan-check` sendiri setelah semua ditulis.

## Laporan selesai

```markdown
<Status + bukti nyata (tes/audit yang lulus), dan gerbang yang belum dijalankan.>
## Yang berubah
**<Huruf/nomor>. <judul>:** <perilaku sekarang, tautan berkas>
## Penyimpangan dari laporan audit (bila ada)
## Perlu dicoba di aplikasi
1. <langkah + hasil yang diharapkan>
Belum di-commit.
```

## Dilarang

Mengerjakan nomor yang tidak disetujui atau "sekalian merapikan"; menulis ke database produksi saat
audit; mengubah bawaan fungsi bersama tanpa memeriksa pemanggilnya; menyunting salinan Mobile saja;
menghapus kode setelah Grep `web-desktop` saja; suntingan massal tanpa dry-run; melonggarkan audit
(`audit-sync-contract.ts`, `schema-audit.ts`); `UNIQUE` baru di tabel tersinkron; mengubah skema
produksi tanpa persetujuan eksplisit.

## Kegagalan yang sering terjadi

1. Fix yang merusak pemakaian sah (contoh: rate limit tanpa reset saat login sukses mengunci satu
   kantor di balik NAT). Telusuri efek sampingnya dulu.
2. Kode dihapus padahal dipakai platform lain (`desktop_set_server_url` dipakai login Mobile).
   Grep seluruh repo; bila dipakai, ganti penghapusan dengan guard.
3. Perbaikan hanya di satu workspace: halaman Mobile tidak disalin, jadi bug yang sama tetap hidup.
4. Positif palsu dari regex dilaporkan sebagai temuan. Buka setiap berkas sebelum masuk tabel.
5. Cabang Android hanya ditulis di salinan Mobile lalu terhapus sinkronisasi.
