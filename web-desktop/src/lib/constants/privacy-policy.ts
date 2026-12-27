/**
 * Dokumen Kebijakan Privasi kanonik untuk pendaftaran PSE Lingkup Privat
 * (UU PDP No. 27 Tahun 2022, PP No. 71 Tahun 2019, Permenkominfo No. 5/2020 jo. 10/2021).
 *
 * `web-desktop` adalah sumber kebenaran; disalin ke `mobile`
 * oleh `mobile/scripts/sync-frontend-lib.ts`.
 */

export interface PrivacyDataCategory {
  kategori: string;
  rincian: string;
  tujuan: string;
}

export interface PrivacyPermissionItem {
  izin: string;
  platform: string;
  kegunaan: string;
}

export interface PrivacySection {
  id: string;
  judul: string;
  paragraf: readonly string[];
  poin?: readonly string[];
}

export interface PrivacyPolicyDocument {
  appName: string;
  providerName: string;
  dpoTitle: string;
  email: string;
  phoneDisplay: string;
  phoneHref: string;
  address: string;
  effectiveDate: string;
  version: string;
  ringkasan: string;
  dasarHukum: readonly string[];
  kategoriData: readonly PrivacyDataCategory[];
  izinPerangkat: readonly PrivacyPermissionItem[];
  bab: readonly PrivacySection[];
}

export const PRIVACY_POLICY: PrivacyPolicyDocument = {
  appName: "Manajemen Perusahaan",
  providerName: "Kemal Office Studio",
  dpoTitle: "Pejabat Pelindungan Data Pribadi Kemal Office Studio",
  email: "kemalofficestudio@gmail.com",
  phoneDisplay: "085846153092",
  phoneHref: "tel:+6285846153092",
  address: "Bekasi, Jawa Barat, Indonesia",
  effectiveDate: "10 Desember 2026",
  version: "1.0",
  ringkasan:
    "Kebijakan Privasi ini menjelaskan bagaimana Kemal Office Studio selaku Penyelenggara Sistem Elektronik (PSE) Lingkup Privat bersama perusahaan pengguna mengelola, menyimpan, melindungi, dan memenuhi hak atas Data Pribadi pada sistem elektronik Manajemen Perusahaan (aplikasi Web, Desktop Windows/macOS/Linux, dan Android).",
  dasarHukum: [
    "Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP).",
    "Undang-Undang Nomor 11 Tahun 2008 tentang Informasi dan Transaksi Elektronik sebagaimana diubah terakhir dengan Undang-Undang Nomor 1 Tahun 2024.",
    "Peraturan Pemerintah Nomor 71 Tahun 2019 tentang Penyelenggaraan Sistem dan Transaksi Elektronik.",
    "Peraturan Menteri Komunikasi dan Informatika Nomor 5 Tahun 2020 tentang Penyelenggara Sistem Elektronik Lingkup Privat sebagaimana diubah dengan Permenkominfo Nomor 10 Tahun 2021.",
    "Peraturan Menteri Komunikasi dan Informatika Nomor 20 Tahun 2016 tentang Perlindungan Data Pribadi Dalam Sistem Elektronik.",
    "Peraturan Badan Siber dan Sandi Negara (BSSN) Nomor 8 Tahun 2020 tentang Sistem Pengamanan dalam Penyelenggaraan Sistem Elektronik.",
  ],
  kategoriData: [
    {
      kategori: "Identitas Umum & Kontak Karyawan",
      rincian:
        "Nama lengkap, alamat email, nomor handphone, alamat domisili, tempat dan tanggal lahir, cabang, divisi, jabatan, shift kerja, status aktif, serta token kartu QR.",
      tujuan:
        "Administrasi karyawan, pencatatan absensi harian, penugasan shift, dan komunikasi internal perusahaan.",
    },
    {
      kategori: "Identitas Kependudukan & HRIS",
      rincian:
        "NIK/KTP karyawan, alamat KTP, kontrak kerja, dokumen kepegawaian, evaluasi kinerja, data pelatihan, rekrutmen, riwayat karyawan keluar, serta pengajuan cuti, izin, dan sakit.",
      tujuan:
        "Pengelolaan sumber daya manusia (HRIS), pemenuhan administrasi ketenagakerjaan, dan jejak audit perubahan data.",
    },
    {
      kategori: "Keuangan & Penggajian",
      rincian:
        "Tarif gaji harian atau per jam, komponen tunjangan dan potongan, lembur, PPh 21, NPWP, nomor dan nama rekening bank, nomor BPJS Kesehatan/Ketenagakerjaan, kasbon karyawan, serta berkas transfer bank.",
      tujuan:
        "Perhitungan penggajian, pelaporan pajak dan jaminan sosial, pengelolaan kasbon, serta pembukuan dan inventaris perusahaan.",
    },
    {
      kategori: "Data Biometrik & Visual",
      rincian:
        "Foto profil karyawan, foto bukti absensi beserta metadata waktu/alamat IP/operator, data vektor pengenalan wajah opsional untuk pencocokan 1:1, verifikasi wajah (liveness) saat pemulihan kata sandi, serta foto bukti tahap perjalanan driver.",
      tujuan:
        "Verifikasi kehadiran dan pelaksanaan perjalanan yang sah, pencegahan titip absen, serta verifikasi identitas pemulihan akses akun.",
    },
    {
      kategori: "Data Lokasi & Perjalanan Driver",
      rincian:
        "Koordinat GPS, stempel waktu, dan catatan tahap perjalanan pada modul Surat Jalan dan Lapor Perjalanan Driver, termasuk pemeriksaan anti-kecurangan lokasi palsu dan kesesuaian jam perangkat.",
      tujuan:
        "Memverifikasi realisasi pengantaran pada surat jalan yang ditugaskan serta perhitungan upah perjalanan driver secara akurat.",
    },
    {
      kategori: "Data Teknis & Log Aktivitas",
      rincian:
        "Username dan peran operator, status sesi, pengenal perangkat terdaftar, stempel waktu operasional (WIB), serta log audit absensi dan riwayat pemulihan kata sandi.",
      tujuan:
        "Keamanan akses berbasis peran, pencegahan penyalahgunaan akun, sinkronisasi luring-daring, dan audit kepatuhan.",
    },
  ],
  izinPerangkat: [
    {
      izin: "Kamera",
      platform: "Web, Desktop, Android",
      kegunaan:
        "Memindai kartu QR absensi dan label inventaris, mengambil foto bukti absensi, pendaftaran/pencocokan wajah opsional, verifikasi liveness saat pemulihan kata sandi, serta foto bukti tahap perjalanan driver.",
    },
    {
      izin: "Lokasi (GPS)",
      platform: "Android & Web/Perangkat Driver",
      kegunaan:
        "Mencatat titik lokasi pada modul Lapor Perjalanan Driver saat driver mengirimkan laporan tahap perjalanan. Aplikasi tidak melacak lokasi di luar aktivitas pelaporan perjalanan tersebut.",
    },
    {
      izin: "Penyimpanan (Storage Access Framework)",
      platform: "Desktop & Android",
      kegunaan:
        "Menyimpan dan mengekspor laporan Excel/PDF, surat jalan, kartu QR, slip gaji, serta arsip cadangan basis data terenkripsi ke folder yang dipilih langsung oleh pengguna.",
    },
    {
      izin: "Jaringan / Internet",
      platform: "Web, Desktop, Android",
      kegunaan:
        "Menjalankan sinkronisasi dua arah antara SQLite lokal perangkat dan basis data bersama perusahaan (LibSQL/Turso atau server perusahaan) serta layanan notifikasi resmi.",
    },
  ],
  bab: [
    {
      id: "ruang-lingkup",
      judul: "1. Identitas Penyelenggara & Ruang Lingkup",
      paragraf: [
        "Aplikasi Manajemen Perusahaan diselenggarakan oleh Kemal Office Studio yang berkedudukan di Bekasi, Jawa Barat, Indonesia, sebagai Penyelenggara Sistem Elektronik (PSE) Lingkup Privat.",
        "Dalam operasionalnya, masing-masing perusahaan atau badan usaha pemegang lisensi bertindak sebagai Pengendali Data atas Data Pribadi karyawan, driver, dan operator pada basis data perusahaannya, sedangkan Kemal Office Studio bertindak sebagai penyelenggara sistem elektronik dan/atau pemroses sesuai perjanjian layanan.",
      ],
    },
    {
      id: "tujuan-pemrosesan",
      judul: "2. Tujuan & Dasar Pemrosesan Data Pribadi",
      paragraf: [
        "Setiap pemrosesan Data Pribadi dilakukan secara sah, terbatas, dan transparan berdasarkan perjanjian layanan dengan perusahaan pengguna, pemenuhan kontrak kerja, kewajiban hukum ketenagakerjaan dan perpajakan, atau persetujuan eksplisit pemilik data untuk fitur tertentu (seperti pencocokan wajah opsional atau pelaporan perjalanan driver).",
      ],
      poin: [
        "Menyelenggarakan absensi berbasis kartu QR, shift kerja, hari libur, serta pengajuan cuti, izin, dan sakit.",
        "Mengelola kepegawaian (HRIS), penggajian, lembur, PPh 21, BPJS, kasbon, pembukuan, inventaris, dan perjalanan driver.",
        "Data Pribadi dilarang keras diperjualbelikan, disewakan, atau dimanfaatkan untuk periklanan maupun pemrofilan komersial pihak ketiga.",
      ],
    },
    {
      id: "penyimpanan-keamanan",
      judul: "3. Lokasi Penyimpanan, Arsitektur Luring-Daring & Keamanan Data",
      paragraf: [
        "Basis data dan layanan produksi dioperasikan pada infrastruktur yang berlokasi di wilayah hukum Republik Indonesia atau pada server internal yang dikelola sendiri oleh perusahaan pemegang lisensi.",
        "Aplikasi Desktop dan Android menerapkan arsitektur offline-first menggunakan basis data SQLite lokal sehingga pencatatan absensi dan laporan perjalanan tetap berjalan saat jaringan terputus, lalu menyinkronkan perubahan secara transaksional melalui rute kanonik tervalidasi.",
      ],
      poin: [
        "Kata sandi pengguna disimpan dalam bentuk hash kriptografis, tidak pernah dalam teks polos.",
        "Kredensial basis data yang tersimpan di perangkat dienkripsi menggunakan AES-256-GCM dengan derivasi kunci Argon2id serta terikat pada perangkat.",
        "Seluruh komunikasi jaringan dilindungi enkripsi HTTPS/TLS, verifikasi lisensi menggunakan tanda tangan digital Ed25519, dan arsip cadangan dapat dienkripsi dengan frasa sandi.",
        "Penerapan kontrol akses berbasis peran (RBAC) di antarmuka dan sisi server, pembatasan percobaan masuk (rate limit), autentikasi dua langkah (TOTP), serta pencabutan akses perangkat yang hilang atau tidak berwenang.",
      ],
    },
    {
      id: "fitur-otomatis",
      judul: "4. Tata Kelola Fitur Otomatis & Pengawasan Manusia",
      paragraf: [
        "Fitur otomasi dalam Manajemen Perusahaan dirancang sebagai alat bantu operasional di bawah kendali admin perusahaan yang berwenang dan tidak mengambil keputusan berdampak hukum sepihak tanpa peninjauan manusia.",
      ],
      poin: [
        "Sinkronisasi dua arah luring-daring menjaga data tertunda di perangkat agar tidak tertimpa secara diam-diam.",
        "Notifikasi Telegram atau email hanya dikirim ke tujuan yang dikonfigurasi secara sah dan berada di bawah kendali admin perusahaan.",
        "Pencocokan wajah opsional berfungsi sebagai verifikasi pendamping; kegagalan pembacaan kamera tidak memblokir pencatatan kehadiran oleh petugas manusia.",
        "Perhitungan draf gaji, lembur, PPh 21, dan BPJS pada modul penggajian wajib melalui pemeriksaan dan persetujuan berjenjang pejabat berwenang.",
      ],
    },
    {
      id: "pihak-ketiga",
      judul: "5. Pengungkapan kepada Pihak Ketiga & Aparat Penegak Hukum",
      paragraf: [
        "Kami tidak membagikan Data Pribadi kepada pihak ketiga untuk kepentingan komersial. Pengungkapan terbatas hanya dapat dilakukan dalam kondisi berikut:",
      ],
      poin: [
        "Kepada penyedia infrastruktur basis data atau layanan pesan (Telegram/email) yang dikonfigurasi secara sah oleh perusahaan dengan kewajiban kerahasiaan dan standar keamanan data.",
        "Kepada Aparat Penegak Hukum (Kepolisian, Kejaksaan, Penyidik PNS) atau Kementerian/Lembaga terkait berdasarkan surat permintaan resmi atau penetapan hukum yang sah setelah diverifikasi oleh Pejabat Pelindungan Data Pribadi.",
      ],
    },
    {
      id: "retensi-pemusnahan",
      judul: "6. Masa Retensi & Pemusnahan Data",
      paragraf: [
        "Data operasional absensi, kepegawaian, penggajian, dan catatan transaksi disimpan sekurang-kurangnya 5 (lima) tahun atau selama jangka waktu yang dipersyaratkan oleh peraturan perundang-undangan dan perjanjian layanan dengan perusahaan. Foto bukti laporan perjalanan driver dibersihkan secara berkala setelah masa simpan 90 (sembilan puluh) hari.",
        "Data yang telah melampaui masa retensi, tidak lagi diperlukan untuk tujuan pemrosesan yang sah, atau dimohonkan penghapusannya secara sah akan dihapus permanen atau dianonimkan sehingga tidak lagi dapat mengidentifikasi individu, termasuk memastikan tidak dipulihkan kembali dari arsip cadangan.",
      ],
    },
    {
      id: "hak-subjek-data",
      judul: "7. Hak Subjek Data Pribadi",
      paragraf: [
        "Sesuai Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi, setiap pemilik data berhak:",
      ],
      poin: [
        "Memperoleh kejelasan identitas, dasar kepentingan hukum, tujuan permintaan, dan akuntabilitas pengelolaan data.",
        "Mengakses dan memperoleh salinan Data Pribadi miliknya melalui mekanisme yang ditetapkan perusahaan atau pengelola sistem.",
        "Melengkapi, memperbarui, dan/atau memperbaiki kesalahan atau ketidakakuratan Data Pribadi dalam waktu paling lambat 3×24 jam setelah permintaan perbaikan terverifikasi diterima.",
        "Mengakhiri pemrosesan, menghapus, dan/atau memusnahkan Data Pribadi, serta menarik kembali persetujuan pemrosesan sepanjang tidak bertentangan dengan kewajiban hukum penyimpanan.",
        "Mengajukan keberatan atas pemrosesan otomatis dan menyampaikan pengaduan atas dugaan pelanggaran pelindungan Data Pribadi.",
      ],
    },
    {
      id: "penanganan-insiden",
      judul: "8. Penanganan Insiden Kegagalan Pelindungan Data Pribadi",
      paragraf: [
        "Apabila terjadi dugaan kebocoran atau kegagalan pelindungan Data Pribadi, Kemal Office Studio segera melakukan isolasi akun dan perangkat terdampak, pencabutan sesi aktif, pengamanan log audit, serta investigasi penyebab insiden.",
        "Pemberitahuan tertulis mengenai data pribadi yang terungkap, waktu dan penyebab kejadian, serta langkah penanganan dan pemulihan akan disampaikan kepada Pemilik Data Pribadi dan otoritas berwenang paling lambat 3×24 jam sejak kegagalan diketahui sesuai Pasal 46 UU PDP.",
      ],
    },
    {
      id: "pembaruan-kontak",
      judul: "9. Pembaruan Kebijakan & Layanan Pengaduan Resmi",
      paragraf: [
        "Kebijakan Privasi ini dapat diperbarui sewaktu-waktu menyesuaikan perkembangan fitur aplikasi maupun peraturan perundang-undangan. Perubahan signifikan akan dicantumkan bersama tanggal berlaku terbaru pada halaman ini.",
        "Permintaan akses, koreksi, penghapusan data, maupun pengaduan dugaan pelanggaran pelindungan Data Pribadi dapat disampaikan melalui admin/HRD perusahaan terkait atau langsung kepada Pejabat Pelindungan Data Pribadi Kemal Office Studio pada kontak resmi yang tercantum di halaman ini.",
      ],
    },
  ],
};
