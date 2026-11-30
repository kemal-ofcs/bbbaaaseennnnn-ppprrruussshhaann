# Memasang Absensi Perusahaan di server sendiri

Panduan ini untuk teknisi yang memasang aplikasi di server milik perusahaan.
Server tidak perlu internet untuk berjalan sehari-hari. Bila image diterima
sebagai berkas `.tar`, pemasangannya pun tidak butuh internet: berkas itu
memuat ketiga image yang dipakai, termasuk database dan proxy. Yang harus
sudah terpasang di server hanya Docker.

Untuk server Windows tanpa Docker ada paket terpisah dengan panduannya sendiri
(`absensi-perusahaan-<versi>-windows.zip`).

## Yang dibutuhkan

- Komputer atau server dengan Docker dan Docker Compose.
- Image aplikasi dari Kemal Office Studio: sebagai satu berkas `.tar`, atau
  sebagai alamat registry beserta aksesnya.
- Alamat IP tetap untuk server di jaringan kantor, atau satu nama domain.

## Langkah pemasangan

1. Salin folder ini ke server.
2. Siapkan image-nya dengan salah satu cara:
   - Berkas `.tar`: `docker load -i absensi-perusahaan-<versi>.tar`
   - Registry: `docker login <alamat-registry>`
3. Salin `.env.example` menjadi `.env`, lalu isi `KOS_SITE_ADDRESS` dan
   `KOS_SETUP_TOKEN`. Pada paket berkas `.tar`, `KOS_WEB_IMAGE` sudah terisi.
   Pada jalur registry, isi dengan alamat yang Anda terima.
   Token bisa dibuat dengan `openssl rand -base64 32`.
4. Jalankan `docker compose up -d`.
5. Buka `https://<KOS_SITE_ADDRESS>/setup` di browser. Halaman itu menampilkan
   kode server, berawalan `S-`. Kirim kode itu kepada Kemal Office Studio untuk
   mendapatkan lisensi.
6. Setelah lisensi diterima, kembali ke `/setup`: isi token, data akun
   Superadmin, dan tempel teks lisensinya.
7. Cetak atau salin delapan kode pemulihan yang tampil. Kode itu hanya tampil
   sekali, dan menjadi satu-satunya jalan masuk bila password Superadmin
   terlupa.
8. Kosongkan `KOS_SETUP_TOKEN` di `.env`, lalu jalankan `docker compose up -d`
   sekali lagi.

## Lisensi

Kode server terikat pada database, bukan pada komputernya. Memindahkan folder
`data/database` ke server lain tidak mengubah kodenya, dan lisensinya tetap
berlaku. Database yang dibuat baru mendapat kode baru dan butuh lisensi baru.

Bila lisensi dikunci ke sebuah alamat, aplikasi hanya bisa dibuka lewat alamat
itu. Membukanya lewat alamat lain menampilkan layar aktivasi.

Saat masa sewa berakhir, aplikasi tetap bisa dibuka dalam mode baca-saja: data
bisa dilihat dan diekspor, tetapi tidak bisa diubah. Superadmin memasang
lisensi perpanjangan dari Pengaturan, bagian Lisensi.

## Peringatan sertifikat di jaringan lokal

Dengan `KOS_TLS=internal`, server membuat sertifikatnya sendiri, sehingga
browser menampilkan peringatan pada kunjungan pertama. Ada dua cara
menanganinya:

- Lanjutkan lewat peringatan itu di setiap perangkat.
- Pasang sertifikat akar server di setiap perangkat supaya peringatannya
  hilang. Berkasnya ada di
  `data/caddy/caddy/pki/authorities/local/root.crt`.

HTTPS tidak bisa dilewati. Browser hanya mengizinkan kamera, yang dipakai
pemindai QR dan foto bukti, pada alamat HTTPS.

## Cadangan

Seluruh data ada di folder `data/database`. `cadangkan.sh` menghentikan
database selama beberapa detik, mengemas folder itu ke
`cadangan/database-<tanggal>.tar.gz`, lalu menyalakannya lagi. Hanya 14 salinan
terbaru yang disimpan; ubah lewat `KOS_SIMPAN_CADANGAN`.

Jadwalkan setiap hari. Jalankan `crontab -e`, lalu tambahkan satu baris
(sesuaikan foldernya):

```
0 2 * * * cd /opt/absensi-perusahaan && sh cadangkan.sh >> cadangan.log 2>&1
```

Cadangan di server yang sama ikut hilang bila server rusak atau terkena
ransomware. Karena itu:

- **Simpan salinan kedua di luar server**, setidaknya seminggu sekali: hard
  disk eksternal yang dicabut setelah disalin, atau penyimpanan cloud milik
  perusahaan. Server tidak boleh bisa menghapus salinan itu.
- **Berkas cadangan berisi seluruh data perusahaan**, termasuk hash password
  dan data gaji. Simpan seperti dokumen rahasia.
- **Uji pemulihan sekali per semester**, di komputer lain:
  1. Salin folder pemasangan (tanpa `data/`) dan satu berkas cadangan.
  2. Jalankan `mkdir -p data && tar -xzf <berkas cadangan> -C data`.
  3. Jalankan `docker compose up -d`, lalu periksa data terbaru bisa dibuka.

Pemasangan yang memakai Turso Cloud punya pemulihan titik waktu dari Turso
sendiri, sesuai paket langganannya.

## Memperbarui aplikasi

Ganti versi pada `KOS_WEB_IMAGE` di `.env`, lalu:

- Berkas `.tar`: muat berkas versi baru dengan `docker load -i <berkas>`, lalu
  jalankan `docker compose up -d`.
- Registry: jalankan `docker compose pull`, lalu `docker compose up -d`.

Data tidak tersentuh: ia ada di folder `data/`, di luar image.

## Aplikasi Desktop dan Mobile

Port database tidak dibuka secara bawaan. Bila hanya versi Web yang dipakai,
biarkan tertutup. Bila Desktop atau Mobile perlu menyambung ke database ini,
pasang autentikasinya lebih dulu (langkah 1), lalu pilih SATU jalur:

| Jalur | Untuk | Token terenkripsi di jaringan |
|---|---|---|
| A. HTTPS lewat proxy | Server dengan nama domain (`KOS_TLS` berisi email) | Ya |
| B. VPN (Tailscale, WireGuard) | Perangkat di luar kantor, atau server tanpa domain | Ya, oleh VPN |
| C. HTTP polos di port 8080 | Hanya jaringan kabel kantor yang terpisah dari WiFi tamu | **Tidak** |

Jalur C adalah satu-satunya yang mengirim token tanpa enkripsi: siapa pun yang
tersambung ke jaringan itu bisa menyadapnya dan mendapat akses penuh ke
database. Pakai A atau B bila memungkinkan.

1. Buat kunci dan token database. Jalankan di folder ini, setelah
   `KOS_WEB_IMAGE` di `.env` terisi:

   ```
   docker compose run --rm --no-deps --entrypoint node \
     -v "$PWD/buat-token-database.mjs:/buat-token-database.mjs:ro" \
     web /buat-token-database.mjs
   ```

   Keluarannya dua baris, `KOS_DATABASE_JWT_KEY=...` dan
   `KOS_DATABASE_AUTH_TOKEN=...`. Ganti dua baris yang masih kosong di `.env`
   dengan keduanya.
2. Di `docker-compose.yml`, pada layanan `database`, hapus tanda `#` di depan
   `environment:` dan baris di bawahnya.
3. Sesuai jalur:
   - **A.** Arahkan satu nama domain (misalnya `db.perusahaan.co.id`) ke
     server ini, isi `KOS_DATABASE_ADDRESS` di `.env` dengan nama itu, lalu di
     `Caddyfile` hapus tanda `#` pada blok database di bagian bawah. Port 8080
     tetap tertutup.
   - **B.** Pasang VPN di server dan setiap perangkat, lalu hapus tanda `#` di
     depan `ports:` dan baris di bawahnya. Ganti `192.168.1.10` dengan alamat
     VPN server.
   - **C.** Hapus tanda `#` di depan `ports:` dan baris di bawahnya. Ganti
     `192.168.1.10` dengan alamat IP server di jaringan kabel kantor.
4. Jalankan `docker compose up -d`.
5. Di Desktop atau Mobile, pilih server libSQL sendiri, isi tokennya dengan
   nilai `KOS_DATABASE_AUTH_TOKEN`, dan alamatnya:
   - **A.** `https://db.perusahaan.co.id`
   - **B.** `http://<alamat VPN server>:8080`
   - **C.** `http://<IP server>:8080`

Perhatikan juga hal berikut:

- **Token memberi akses penuh ke seluruh data**, melewati login dan hak akses
  aplikasi. Simpan seperti password Superadmin dan pasang hanya di perangkat
  milik perusahaan.
- **Jangan buka port 8080 ke internet.** Perangkat yang dipakai di luar kantor
  menyambung lewat jalur A atau B, atau pakai Turso Cloud.
- **Bila perangkat hilang**, cabut dulu di Pengaturan → Data → Perangkat
  terdaftar (Superadmin). Begitu perangkat itu tersambung lagi, ia keluar dan
  menghapus token databasenya sendiri. Itu tidak menolong bila tokennya sudah
  sempat disalin, jadi lanjutkan dengan langkah di bawah.
- **Bila perangkat hilang atau karyawan keluar**, ulangi langkah 1 dan 3, lalu
  isi token baru di setiap perangkat yang masih dipakai. Kunci baru langsung
  mematikan semua token lama.
