import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

const desktopSrc = join(__dirname, "../../web-desktop/src");
const mobileSrc = join(__dirname, "../src");

const desktopIcons = join(__dirname, "../../web-desktop/src-tauri/icons");
const mobileIcons = join(__dirname, "../src-tauri/icons");

if (existsSync(desktopIcons)) {
  mkdirSync(mobileIcons, { recursive: true });
  cpSync(desktopIcons, mobileIcons, { recursive: true });
  console.log("Copied icons to src-tauri/icons");
}

const filesToCopy = [
  // Dropdown dengan kotak cari dan dialog konfirmasi: bergantung pada `Modal`
  // dan `components/inventory/gaya.ts` yang juga disalin.
  "components/ui/PilihCari.tsx",
  // Nol di depan input angka ("0300" → "300"), dipasang di kedua shell.
  "components/NolDepanAngka.tsx",
  "components/NolDepanAngka.test.ts",
  // Isian organisasi HRIS (v36) di form karyawan: cabang, divisi, jabatan, atasan.
  "components/personnel/IsianOrganisasi.tsx",
  "components/ui/KonfirmasiData.tsx",
  // Sakelar on/off: warna di kelas `.sakelar*` kedua `globals.css`, bukan utilitas.
  "components/ui/Sakelar.tsx",
  // Baris tab: dipakai komponen HRIS/Inventaris/Keuangan/Perjalanan yang ikut disalin.
  "components/ui/TabBar.tsx",
  // Layar tunggu sesi: dipakai halaman Payroll Mobile, gaya di `.memuat-halaman*`.
  "components/ui/MemuatHalaman.tsx",
  // Pengirim notifikasi Telegram: berjalan di setiap sesi login, identik di kedua build.
  "components/AutoTelegramRunner.tsx",
  "components/AutoSlipEmailRunner.tsx",
  // Saldo tutup buku berubah ke Telegram, sesi pemegang accounting.view.
  "components/AutoTutupBukuRunner.tsx",
  // Masa simpan foto laporan perjalanan 90 hari, berjalan di setiap sesi login.
  "components/AutoFotoCleanupRunner.tsx",
  // Audit keamanan P1b: daftar perangkat dan sakelar cabut (T-18).
  "components/PerangkatTerdaftarCard.tsx",
  // Tahap 1 & 3A keamanan: akun jebakan Canary, pairing KOSP2, dan guard rilis Anti-RE.
  "components/settings/PengamananCanaryCard.tsx",
  "components/settings/PasangServerKosp2Form.tsx",
  "components/settings/MigrasiServerAmanBanner.tsx",
  "components/DbKeyRecoveryPanel.tsx",
  "components/ReleaseHardeningGuard.tsx",
  "lib/db.ts",
  "lib/db-schema.ts",
  "lib/db-migrations.ts",
  // UI lisensi: identik di kedua build supaya layar aktivasi, nama dan kode
  // perangkat, serta mode baca-saja tidak pernah berbeda antara PC dan HP.
  "components/license/LicenseActivationPanel.tsx",
  "components/license/LicenseBootstrapField.tsx",
  "components/license/LicenseCard.tsx",
  "components/license/LicenseNotice.tsx",
  // Pendaftaran wajah (verifikasi 1:1): hanya bergantung pada `Modal` dan
  // gateway tersinkron, jadi satu komponen dipakai kedua build.
  "components/wajah/WajahWorkspace.tsx",
  // Ekspor laporan kehadiran per karyawan × tanggal dari dasbor.
  "components/dashboard/EksporLaporanKehadiran.tsx",
  "components/dashboard/laporanKehadiranExcel.ts",
  // UI inventaris: satu komponen untuk ketiga build. Hanya bergantung pada
  // kontrak `Modal` yang sama dan gateway tersinkron; pesan sukses/galat ditulis
  // di dalamnya karena `FeedbackBanner` kedua workspace berbeda props.
  "components/inventory/InventarisWorkspace.tsx",
  "components/inventory/PanelPemantauan.tsx",
  "components/inventory/gaya.ts",
  "components/inventory/beritaAcara.ts",
  "components/inventory/ekspor.ts",
  // Dialog ekspor Excel berkolom pilihan, misalnya lembar validasi stok.
  "components/inventory/DialogEkspor.tsx",
  // Pemindai label (kamera + pemindai USB) dan dialog cetak label QR.
  "components/inventory/LabelQr.tsx",
  // Registri aset per unit: daftarkan unit dan ubah nomor seri.
  "components/inventory/UnitAset.tsx",
  // Kolom tambahan barang (v25): tambah, ganti nama, nonaktifkan.
  "components/inventory/KolomTambahan.tsx",
  // Servis aset (v29): tab Servis, rincian barang, dan dialognya.
  "components/inventory/Servis.tsx",
  // Pengajuan pembelian (v30): tab Pengajuan dan bagian persetujuan di Keuangan.
  "components/inventory/Pengajuan.tsx",
  // Pembelian cicilan (v31): isian syarat di pengajuan dan tab Cicilan.
  "components/inventory/SyaratCicilan.tsx",
  // Pembukuan: satu UI untuk kedua build, bergantung pada `Modal` dan gaya
  // `components/inventory/gaya.ts` yang juga disalin.
  "components/keuangan/KeuanganWorkspace.tsx",
  "components/keuangan/LaporanKeuangan.tsx",
  "components/keuangan/eksporKeuangan.ts",
  "components/keuangan/KasbonWorkspace.tsx",
  // Pemilih akun Kas/Bank: dipakai Kasbon dan detail proses gaji.
  "components/keuangan/PilihAkunBayar.tsx",
  // Berkas transfer gaji ke bank (HRIS fase 12) di detail proses gaji; kedua
  // `RunDetailClient` (milik masing-masing workspace) memasangnya.
  "components/payroll/BerkasTransfer.tsx",
  "components/payroll/KonstantaPajak.tsx",
  // Navigasi & UI Rapel gaji (v53): dipakai bersama Web/Desktop & Mobile.
  "components/payroll/PayrollNavTabs.tsx",
  "components/payroll/RapelWorkspace.tsx",
  // Tab Cicilan di Keuangan (v31).
  "components/keuangan/CicilanWorkspace.tsx",
  "components/keuangan/TutupBukuPanel.tsx",
  // Jurnal pengadaan dan hibah inventaris (v28), tab "Dari Inventaris".
  "components/keuangan/JurnalInventaris.tsx",
  // Hari kerja shift dan tambah hari libur massal.
  "components/shift/PilihHariKerja.tsx",
  "components/holiday/LiburMassalDialog.tsx",
  // Pemilih karyawan halaman Operasional dan bilah "Ubah massal" Karyawan.
  "components/operational/PilihPersonil.tsx",
  "components/operational/aturanPilihPersonil.ts",
  "components/personnel/UbahMassal.tsx",
  "components/personnel/aturanUbahMassal.ts",
  // Perjalanan driver (v34): layar dispatcher. Cetak surat jalan disembunyikan
  // di Mobile karena WebView Android tidak punya dialog cetak.
  "components/perjalanan/PerjalananWorkspace.tsx",
  "components/perjalanan/FormSuratJalan.tsx",
  "components/perjalanan/RincianSuratJalan.tsx",
  "components/perjalanan/ArmadaPanel.tsx",
  "components/perjalanan/UnduhFotoPanel.tsx",
  "components/perjalanan/cetakSuratJalan.ts",
  "components/perjalanan/tampilan.ts",
  // Tab Upah (v35): rekap, pembayaran, tanda terima A4 (disembunyikan di
  // Mobile), dan ekspor Excel.
  "components/perjalanan/UpahPanel.tsx",
  "components/perjalanan/rekapUpah.ts",
  "components/perjalanan/cetakTandaTerimaUpah.ts",
  "components/PrivacyPolicyView.tsx",
  // Layar driver: kamera + GPS + stempel, laporan, dan ambil alih darurat.
  "components/perjalanan/DriverWorkspace.tsx",
];

for (const file of filesToCopy) {
  const src = join(desktopSrc, file);
  const dest = join(mobileSrc, file);
  if (existsSync(src)) {
    mkdirSync(dirname(dest), { recursive: true });
    cpSync(src, dest);
    console.log(`Copied ${file} to mobile`);
  }
}

const dirsToCopy = [
  // Seluruh layar HRIS (fase 10, §25.3): `/hris`, `/pengajuan`, dan kartu
  // "Perlu perhatian" di /dashboard. Di luar direktori ini hanya bergantung
  // pada `PilihCari`, `KonfirmasiData`, `Modal`, dan `inventory/gaya`.
  "components/hris",
  "lib/attendance",
  "lib/auth",
  "lib/client",
  "lib/constants",
  "lib/context",
  "lib/contracts",
  "lib/gateways",
  "lib/hooks",
  "lib/license",
  // Konfigurasi pengirim email sistem dan mesin liveness "Lupa Password":
  // keduanya murni logika lintas platform dan WAJIB identik di kedua workspace
  // karena Web menghitung ulang vonis liveness dengan modul yang sama.
  "lib/mail",
  "lib/operators",
  "lib/rbac",
  "lib/runtime",
  "lib/security",
  "lib/server",
  "lib/services",
  "lib/utils",
  "lib/validations",
  "types",
];

for (const dir of dirsToCopy) {
  const src = join(desktopSrc, dir);
  const dest = join(mobileSrc, dir);
  if (existsSync(src)) {
    mkdirSync(dest, { recursive: true });
    cpSync(src, dest, { recursive: true });
    console.log(`Copied ${dir} to mobile`);
  }
}
