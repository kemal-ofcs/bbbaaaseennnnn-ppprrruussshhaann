# Memasang Absensi Perusahaan di Windows

Panduan ini untuk teknisi yang memasang aplikasi di komputer Windows 64-bit
milik perusahaan. Tidak ada yang perlu dipasang lebih dulu: semua yang
dibutuhkan sudah ada di folder ini.

Server tidak perlu internet. Komputer dan HP lain cukup berada di jaringan
yang sama dengan server.

## Langkah pemasangan

### Cara cepat (Wizard Otomatis — disarankan)

1. Ekstrak folder ini ke lokasi tetap, misalnya `C:\AbsensiPerusahaan`. Jangan
   menjalankannya dari dalam berkas zip.
2. *(Opsional, bila butuh Cloudflare Tunnel atau Tailscale)* Klik kanan
   **`Pasang-Prasyarat-Windows.cmd`** → **Run as administrator**.
3. Klik kanan **`Siapkan.cmd`** → **Run as administrator**. Wizard akan
   mendeteksi perangkat, IP LAN, CGNAT, dan port kosong, mengisi `.env`,
   mengatur Windows Firewall, RDP, dan opsi menyala otomatis, lalu menyimpan
   laporan ke `HASIL-SIAPKAN.txt`.
4. Buka `https://<KOS_SITE_ADDRESS>/setup` di browser, kirim kode server
   `S-...` untuk mendapatkan lisensi, isi token setup (`KOS_SETUP_TOKEN`), akun
   Superadmin, dan teks lisensinya.
5. Cetak atau salin **delapan kode pemulihan** yang tampil (hanya tampil
   sekali).
6. Kosongkan `KOS_SETUP_TOKEN=` di `.env`, jalankan `Hentikan.cmd`, lalu
   `Mulai.cmd` lagi.

### Cara manual (alternatif)

1. Ekstrak folder ini ke lokasi tetap, misalnya `C:\AbsensiPerusahaan`. Jangan
   menjalankannya dari dalam berkas zip.
2. Salin `.env.example` menjadi `.env`, lalu isi `KOS_SITE_ADDRESS` dan
   `KOS_SETUP_TOKEN`. Lisensi tidak diisi di sini.
3. Klik dua kali `Mulai.cmd`. Bila Windows Firewall bertanya, izinkan akses
   untuk jaringan privat.
4. Buka `https://<KOS_SITE_ADDRESS>/setup` di browser. Halaman itu menampilkan
   kode server, berawalan `S-`. Kirim kode itu kepada Kemal Office Studio untuk
   mendapatkan lisensi. Alamat yang diketik dengan `http://` dialihkan sendiri
   ke `https://`.
5. Setelah lisensi diterima, kembali ke `/setup`: isi token, data akun
   Superadmin, dan tempel teks lisensinya.
6. Cetak atau salin delapan kode pemulihan yang tampil. Kode itu hanya tampil
   sekali, dan menjadi satu-satunya jalan masuk bila password Superadmin
   terlupa.
7. Kosongkan `KOS_SETUP_TOKEN` di `.env`, jalankan `Hentikan.cmd`, lalu
   `Mulai.cmd` lagi.

## Menyala otomatis

Klik kanan `Pasang-otomatis.cmd`, lalu pilih "Run as administrator". Setelah
itu aplikasi menyala sendiri setiap Windows dinyalakan, tanpa perlu ada yang
login. `Copot-otomatis.cmd` membatalkannya.

Tanpa langkah ini, aplikasi hanya berjalan selama jendela `Mulai.cmd` terbuka.

## Database

Bila `KOS_DATABASE_URL` di `.env` dikosongkan, data disimpan sebagai berkas di
folder `data`. Cara ini paling sederhana, tetapi hanya untuk versi Web:
aplikasi Desktop dan Mobile tidak bisa terhubung ke berkas itu.

Bila Desktop atau Mobile juga dipakai, isi `KOS_DATABASE_URL` dengan alamat
server database (libSQL di komputer lain dalam jaringan, atau Turso).

## Keamanan Perimeter (WAF Bawaan Caddy)

`runtime\caddy.exe` pada paket Windows memakai biner **Caddy resmi** yang
dilengkapi aturan filter WAF ringan bawaan (`KOS_WAF_MODE=On`, 100% offline,
bebas *false positive* Windows Defender): memblokir pola serangan umum (SQLi,
XSS, Path Traversal), membatasi ukuran request body `12 MB`, membalas `404`
polos pada URL pemindai otomatis (`/.env`, `/.git`, `/phpmyadmin`,
`/backup.sql`, dll.), dan mencatat akses JSON ke `log\access.log`.

- Bila teknisi perlu mendiagnosis dugaan *false positive*, ubah
  `KOS_WAF_MODE=Off` di `.env`, mulai ulang aplikasi, lalu kembalikan ke
  `KOS_WAF_MODE=On` setelah selesai.
- Perlindungan **Coraza WAF + OWASP CRS penuh** dan auto-ban IP berbasis
  **CrowdSec** (`--profile keamanan`) tersedia di paket Docker Linux untuk
  server VPS yang terbuka ke internet.
- Checklist pengamanan host Windows/Linux (BitLocker, firewall, VPN privat,
  backup 3-2-1): lihat berkas `KEAMANAN-SERVER.md` di folder paket ini.

## Akses dari luar kantor (Cloudflare Tunnel / Tailscale)

- **Tailscale (internal staf tanpa domain):** pasang lewat
  `Pasang-Prasyarat-Windows.cmd` → login Tailscale → isi `KOS_SITE_ADDRESS`
  dengan IP Tailscale (`100.x.y.z`) → restart `Hentikan.cmd` lalu `Mulai.cmd`.
- **Cloudflare Tunnel (pakai domain, tembus CGNAT):** pasang `cloudflared` lewat
  `Pasang-Prasyarat-Windows.cmd`, lalu buat *Published application* yang
  mengarah ke **`http://127.0.0.1:3100`** (sesuaikan bila `KOS_PORT_APP`
  diubah). Pakai `http` (bukan `https`) dan biarkan `KOS_TLS=internal`.

## Peringatan sertifikat

Server membuat sertifikat HTTPS-nya sendiri, sehingga browser menampilkan
peringatan pada kunjungan pertama di setiap komputer dan HP. Ada dua cara
menanganinya:

- Lanjutkan lewat peringatan itu di setiap perangkat.
- Pasang sertifikat akar server di setiap perangkat supaya peringatannya
  hilang. Berkasnya ada di
  `data\caddy\caddy\pki\authorities\local\root.crt`.

HTTPS tidak bisa dilewati. Browser hanya mengizinkan kamera, yang dipakai
pemindai QR dan foto bukti, pada alamat HTTPS.

## Lisensi

Kode server terikat pada database, bukan pada komputernya. Memindahkan folder
`data` ke server lain tidak mengubah kodenya, dan lisensinya tetap berlaku.
Database yang dibuat baru mendapat kode baru dan butuh lisensi baru.

Saat masa sewa berakhir, aplikasi tetap bisa dibuka dalam mode baca-saja: data
bisa dilihat dan diekspor, tetapi tidak bisa diubah. Superadmin memasang
lisensi perpanjangan dari Pengaturan, bagian Lisensi.

## Cadangan

Seluruh data ada di folder `data`. `Cadangkan.cmd` menghentikan aplikasi selama
beberapa detik, mengemas folder itu ke `cadangan\data-<tanggal>.zip`, lalu
menyalakannya lagi. Hanya 14 salinan terbaru yang disimpan.
`Pasang-otomatis.cmd` menjadwalkannya setiap hari pukul 02.00. Tanpa
`Pasang-otomatis.cmd`, jalankan `Cadangkan.cmd` sendiri secara berkala.

Cadangan di komputer yang sama ikut hilang bila komputernya rusak atau terkena
ransomware. Karena itu:

- **Simpan salinan kedua di luar komputer ini**, setidaknya seminggu sekali:
  hard disk eksternal yang dicabut setelah disalin, atau penyimpanan cloud
  milik perusahaan. Komputer server tidak boleh bisa menghapus salinan itu.
- **Berkas cadangan berisi seluruh data perusahaan**, termasuk hash password
  dan data gaji. Simpan seperti dokumen rahasia.
- **Uji pemulihan sekali per semester**, di komputer lain: ekstrak paket yang
  sama, ekstrak satu berkas cadangan menjadi folder `data`, salin `.env`, lalu
  jalankan `Mulai.cmd` dan periksa data terbaru bisa dibuka.

## Memperbarui aplikasi

1. Jalankan `Hentikan.cmd`.
2. Ekstrak paket versi baru ke folder baru.
3. Pindahkan folder `data` dan berkas `.env` dari pemasangan lama ke folder
   baru itu.
4. Jalankan `Mulai.cmd` di folder baru. Bila memakai menyala otomatis,
   jalankan lagi `Pasang-otomatis.cmd` dari folder baru.

## Bila ada yang tidak jalan

- `Mulai.cmd` langsung menutup: buka Command Prompt di folder ini, lalu jalankan
  `runtime\node.exe mulai.mjs --periksa`. Perintah itu menyebut isian `.env`
  yang kurang. *(Berkas `.env` yang disimpan Notepad dengan UTF-8 BOM sudah
  ditangani otomatis.)*
- Halaman tidak terbuka: lihat berkas di folder `log`. `proxy.log` untuk
  HTTPS, `aplikasi.log` untuk aplikasinya.
- `Mulai.cmd` melapor "Port 443 sudah dipakai program lain": jalankan ulang
  `Siapkan.cmd` (*Run as administrator*) atau beri `KOS_SITE_ADDRESS` port
  sendiri, misalnya `192.168.1.10:9443`, lalu buka aplikasi di
  `https://192.168.1.10:9443`.
- Alamat aplikasi menampilkan halaman program lain (misalnya "Forbidden" dari
  Apache): penyebabnya sama, port 443 dipakai program itu. Jalan keluarnya
  sama dengan butir di atas.
- `Mulai.cmd` melapor port 80 sudah dipakai: aplikasi tetap menyala, tetapi
  alamat yang tidak memakai port harus diketik lengkap dengan `https://`.
- Terbuka di server tetapi tidak di komputer atau HP lain: pastikan perangkat
  itu di jaringan yang sama, ubah profil jaringan menjadi **Private network**,
  lalu izinkan port Caddy dan `runtime\caddy.exe` di Windows Firewall untuk
  jaringan privat.
