import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const desktopDir = join(__dirname, "../../web-desktop/src-tauri/src/desktop");
const mobileDir = join(__dirname, "../src-tauri/src/mobile");

const filesToSync = [
  "sync.rs",
  "operational.rs",
  "administration.rs",
  "scanner.rs",
  // Verifikasi wajah 1:1: aturan vonis wajib identik dengan Desktop dan TS.
  "face_match.rs",
  // Hari kerja shift dan libur massal: aturan wajib masuk dipakai Generate
  // Alfa dan audit absensi, dan wajib identik dengan Desktop dan TS.
  "hari_kerja.rs",
  // Inventaris: validasi, normalisasi tempat, dan rumus saldo wajib identik
  // dengan Desktop dan TS, karena ketiganya membaca mutasi yang sama.
  "inventory.rs",
  "inventory_pengajuan.rs",
  "cicilan.rs",
  // Pembukuan: aturan jurnal seimbang, nomor jurnal, dan rumus laporan wajib
  // identik dengan Desktop dan TS. Bagan akun bawaannya dibaca dari
  // `src/lib/validations/akun-bawaan.json`, yang disalin sync-frontend-lib.ts.
  "accounting.rs",
  // Kasbon: rumus potong cicilan dan jurnal gaji wajib identik dengan Desktop
  // dan TS, karena payroll_admin (salinan payroll Desktop) memanggilnya.
  "loan.rs",
  // Tutup buku: gerbang periode di `accounting::tulis_jurnal_tx` dan aturan
  // bentrokan wajib identik dengan Desktop dan TS.
  "tutup_buku.rs",
  // Notifikasi grup Telegram: SQL sumber dan isi pesan wajib identik dengan TS.
  "telegram.rs",
  // Pengamanan akun jebakan Canary & log kejadian keamanan (v51).
  "keamanan_canary.rs",
  // Arsitektur 3-tier: pairing KOSP2, TLS Pinning TOFU, klien sync server, dan anti-tamper.
  "pairing.rs",
  "tls_pinning.rs",
  "sync_client.rs",
  "anti_tamper.rs",
  // Tahap 4 (K-11): provider kripto SQLCipher, manajemen kunci OS, & auto-migrasi.
  "db_key.rs",
  // Perjalanan driver: status turunan, urutan laporan, dan tanda tinjau wajib
  // identik dengan Desktop dan TS, karena HP driver dan dispatcher membaca
  // laporan yang sama.
  "driver.rs",
  // HRIS: aturan organisasi, kontrak, dan validasi profil/dokumen wajib
  // identik dengan Desktop dan TS.
  "hris.rs",
  // HRIS fase 2: status pengajuan, jatah cuti, dan kait Alfa/gaji wajib
  // identik dengan Desktop dan TS.
  "hr_pengajuan.rs",
  // HRIS fase 5: aturan SP, status keluar, dan usulan pesangon wajib identik
  // dengan Desktop dan TS.
  "hr_keluar.rs",
  // HRIS fase 6: template, status, disiplin otomatis, dan nilai akhir
  // penilaian kinerja wajib identik dengan Desktop dan TS.
  "hr_kinerja.rs",
  // HRIS fase 7: status lowongan/pelamar/pelatihan, id deterministik Jadikan
  // karyawan, dan SQL retensi wajib identik dengan Desktop dan TS.
  "hr_rekrutmen.rs",
  "hr_pelatihan.rs",
  // HRIS fase 12: pencocokan bank, tanda baris, dan render format transfer
  // wajib identik dengan Desktop dan TS.
  "transfer.rs",
  // Rapel gaji (v53): deteksi, simpan, batal, dan integrasi payroll.
  "rapel.rs",
  // Pelaporan pajak & BPJS (v54): rekap PPh 21, BPJS, A1, data pemotong.
  "lapor_pajak.rs",
  // Kirim slip gaji otomatis ke email karyawan (v55).
  "payroll_slip_email.rs",
  "commands.rs",
  // Tarif default payroll: satu sumber untuk SQLite lokal dan Turso cloud, di
  // kedua workspace. Perbedaan sekecil apa pun di sini membuat baris seed lokal
  // terdorong ke cloud dan menggandakan bracket pajak.
  "payroll_seed.rs",
  // Klien Turso: DDL cloud, seed katalog permission, dan guard prioritas
  // absensi. Dulu berkas ini dipelihara terpisah dan sudah drift dua arah —
  // seed permission Mobile ketinggalan lima permission payroll dan menanam dua
  // permission yang tidak ada di `catalog.ts`, sementara hanya Mobile yang
  // menanam shift default. Karena keduanya membangun database Turso yang sama,
  // berkas ini WAJIB identik.
  "turso.rs",
  // Seam transport SQL. Wajib ikut: ia memuat dekoder sel Hrana yang dipakai
  // jalur cloud DAN jalur SQLite lokal, sehingga bentuk nilai hasil query di
  // kedua platform tidak boleh berbeda satu tipe pun.
  "sql_backend.rs",
  // Ekspor/impor berkas hub. Ikut disinkronkan supaya aturan validasi cadangan
  // — versi skema, integritas, dan penolakan database asing — tidak pernah
  // berbeda antara Desktop dan Mobile.
  "portability.rs",
  // Audit keamanan P1b (T-18): laporan perangkat dan sakelar cabut wajib
  // identik, karena keduanya menulis tabel cloud yang sama.
  "perangkat.rs",
  // Audit keamanan P5 (T-39): pembatalan oleh pencatatnya sendiri.
  "pemisahan_tugas.rs",
  // Sumber kebenaran tunggal untuk timestamp absensi: penentuan tanggal kerja,
  // jendela scan pulang, deteksi shift fleksibel, dan cutoff Generate Alfa.
  // Berkas ini dulu dipelihara terpisah di kedua workspace tanpa alat apa pun
  // yang menjaganya tetap sama — persis kelas drift yang membuat aturan shift
  // berbeda antar platform.
  "time_policy.rs",
  // Lisensi offline Ed25519: pemeriksa yang sama persis di Desktop dan Mobile,
  // karena keduanya membaca `app_license` yang sama lewat sync.
  "license.rs",
];

/** Sesuaikan tipe & jalur modul Desktop ke padanan Mobile. */
function adaptToMobile(content: string) {
  return content
    .replaceAll("DesktopState", "MobileState")
    .replaceAll("DesktopSyncStatus", "MobileSyncStatus")
    .replaceAll("DesktopLoginResult", "MobileLoginResult")
    .replaceAll("DesktopRuntimeStatus", "MobileRuntimeStatus")
    .replaceAll("DesktopSession", "MobileSession")
    .replaceAll("desktop-security.db", "mobile-security.db")
    .replaceAll("crate::desktop::", "crate::mobile::")
    .replaceAll("use crate::desktop", "use crate::mobile")
    .replaceAll("super::super::desktop", "super::super::mobile");
}

for (const file of filesToSync) {
  const srcPath = join(desktopDir, file);
  const content = adaptToMobile(readFileSync(srcPath, "utf-8"));
  const destPath = join(mobileDir, file);
  writeFileSync(destPath, content, "utf-8");
  console.log(`Synced ${file} to ${destPath}`);
}

// Administrasi payroll (konfigurasi gaji, aturan pajak/BPJS/lembur, payroll
// run). Menyangkut UANG, jadi satu implementasi saja: modul Desktop disalin
// apa adanya, tidak pernah ditulis ulang di Mobile. Tujuannya `payroll_admin/`
// karena `mobile/payroll.rs` sudah dipakai command baca-saja `mobile_*`
// (slip & estimasi karyawan). Command-nya tetap bernama `desktop_*` supaya
// gateway `payroll.ts` yang sama dipakai kedua build tanpa cabang baru.
const payrollAdminFiles = [
  "mod.rs",
  "commands.rs",
  "engine.rs",
  "models.rs",
  "pajak.rs",
];
const payrollAdminDest = join(mobileDir, "payroll_admin");
mkdirSync(payrollAdminDest, { recursive: true });
for (const file of payrollAdminFiles) {
  const srcPath = join(desktopDir, "payroll", file);
  const content = adaptToMobile(readFileSync(srcPath, "utf-8"));
  const destPath = join(payrollAdminDest, file);
  writeFileSync(destPath, content, "utf-8");
  console.log(`Synced payroll/${file} to ${destPath}`);
}
