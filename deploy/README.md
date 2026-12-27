# Memasang Absensi Perusahaan di server sendiri (Docker)

Panduan ini untuk teknisi yang memasang aplikasi di **Linux** maupun
**Windows + WSL 2** memakai Docker.

Server tidak perlu internet untuk berjalan sehari-hari. Bila image diterima
sebagai berkas `.tar`, pemasangannya pun tidak butuh internet: berkas itu
memuat ketiga image bawaan (database libSQL, aplikasi Web, dan proxy HTTPS
Caddy + Coraza WAF OWASP CRS). Profile opsional `keamanan` (CrowdSec) hanya
ditarik bila Anda mengaktifkannya (atau sertakan `--dengan-crowdsec` saat
membangun arsip `.tar`).

Untuk server Windows tanpa Docker ada paket terpisah dengan panduannya sendiri
(`absensi-perusahaan-<versi>-windows.zip`).

## Yang dibutuhkan

- **Linux:** komputer/server dengan Docker dan Docker Compose.
- **Windows + WSL 2:** Windows 10/11 64-bit (virtualisasi BIOS/VT-x/AMD-V aktif).
  WSL 2, Ubuntu, dan Docker Engine bisa dipasang otomatis lewat
  `Pasang-Prasyarat-Windows.cmd` di folder ini.
- Image aplikasi dari Kemal Office Studio: satu berkas `.tar`, atau alamat
  registry beserta aksesnya.
- Alamat akses: `localhost` (uji coba lokal), alamat IP tetap LAN/VPN, atau
  satu nama domain.

## Langkah pemasangan

### Tahap 1 — Pasang prasyarat

- **Windows + WSL 2:**
  1. Ekstrak folder paket ini ke lokasi tetap, misalnya
     `C:\AbsensiPerusahaan` (jangan dijalankan dari dalam berkas `.zip`).
  2. Klik kanan **`Pasang-Prasyarat-Windows.cmd`** → **Run as administrator**.
     Wizard akan mendeteksi perangkat lalu menawarkan pemasangan **WSL 2 +
     Ubuntu**, **Docker Engine di dalam Ubuntu WSL 2** (disarankan), serta
     opsional **Cloudflared** dan **Tailscale**.
  3. Bila wizard menampilkan status `[PERLU RESTART]`:
     - Restart Windows 1x.
     - Buka aplikasi **Ubuntu** dari Start Menu sekali untuk membuat username
       dan password Linux.
     - Jalankan ulang **`Pasang-Prasyarat-Windows.cmd`** (*Run as
       administrator*) untuk menyelesaikan pemasangan Docker Engine di WSL 2.
  4. Laporan ringkas pemasangan tersimpan di `HASIL-PRASYARAT.txt`.
- **Linux:** pastikan `docker` dan plugin `docker compose` sudah terpasang
  (`docker compose version`).

### Tahap 2 — Muat image dan jalankan wizard `siapkan-server.sh`

1. Buka terminal:
   - **Windows + WSL 2:** buka aplikasi **Ubuntu** (Start Menu), lalu **salin
     folder paket ke disk Linux native (`ext4`)** terlebih dahulu (misalnya
     `/opt/absensi-perusahaan`), baru masuk ke sana:

     ```bash
     sudo mkdir -p /opt/absensi-perusahaan
     sudo cp -r /mnt/c/AbsensiPerusahaan/. /opt/absensi-perusahaan/
     cd /opt/absensi-perusahaan
     ```

     > **PENTING (Performa WSL 2):** jangan menjalankan `docker compose`
     > langsung dari `/mnt/c/...`. Di WSL 2, folder `/mnt/c/...` melewati
     > jembatan filesystem `9p` ke NTFS Windows sehingga query database
     > menjadi puluhan kali lipat lebih lambat.

   - **Linux:** masuk ke folder tempat paket ini disalin, misalnya:

     ```bash
     cd /opt/absensi-perusahaan
     ```

2. Siapkan image aplikasi dengan salah satu cara:
   - **Berkas `.tar`:** `docker load -i absensi-perusahaan-<versi>.tar`
     *(tambahkan `sudo` bila muncul error izin socket Docker)*.
   - **Registry:** `docker login <alamat-registry>`.
3. Jalankan wizard konfigurasi otomatis:

   ```bash
   sudo bash siapkan-server.sh
   ```

   Wizard mendeteksi perangkat, mode lingkungan (Linux Native vs WSL 2), IP
   LAN, serta CGNAT, menawarkan pemasangan opsional **Tailscale** dan
   **Cloudflare Tunnel (`cloudflared` + service token)**, membuat `.env`
   (termasuk `KOS_SETUP_TOKEN` acak dan kunci CrowdSec), menampilkan pratinjau
   rencana perubahan untuk dikonfirmasi, lalu menjalankan `docker compose`.

   Laporan akhir wizard tersimpan di `HASIL-SIAPKAN.txt` (nilai rahasia
   `KOS_SETUP_TOKEN` tidak ditulis ke berkas laporan).

4. *(Alternatif manual tanpa wizard)* Salin `.env.example` menjadi `.env`, isi
   `KOS_SITE_ADDRESS` dan `KOS_SETUP_TOKEN` (buat dengan `openssl rand -base64 32`),
   lalu jalankan:
   - Dengan CrowdSec: `docker compose --profile keamanan up -d`
   - Tanpa CrowdSec: `docker compose up -d`

### Tahap 3 — Aktivasi awal (`/setup`) dan penguncian

1. Buka `https://<KOS_SITE_ADDRESS>/setup` di browser. Halaman itu menampilkan
   kode server, berawalan `S-`. Kirim kode itu kepada Kemal Office Studio untuk
   mendapatkan lisensi.
2. Setelah lisensi diterima, kembali ke `/setup`: isi token, data akun
   Superadmin, dan tempel teks lisensinya.
3. Cetak atau salin delapan kode pemulihan yang tampil. Kode itu hanya tampil
   sekali, dan menjadi satu-satunya jalan masuk bila password Superadmin
   terlupa.
4. Kosongkan `KOS_SETUP_TOKEN=` di `.env`, lalu jalankan ulang
   `docker compose --profile keamanan up -d` (atau `docker compose up -d` bila
   CrowdSec tidak diaktifkan).

## Keamanan Perimeter (Coraza WAF & CrowdSec)

Image proxy bawaan (`KOS_PROXY_IMAGE`) sudah menyertakan **Coraza WAF + OWASP
Core Rule Set (CRS)** yang aktif bawaan (`KOS_WAF_MODE=On`) dan bekerja 100%
offline. URL pemindai otomatis (`/.env`, `/.git`, `/phpmyadmin`, `/backup.sql`,
`/wp-login.php`, dll.) dibalas `404` polos dan dicatat ke
`data/caddy/logs/access.log` (format JSON). Endpoint internal `/_internal/*`
juga selalu diblokir `404`.

- **Diagnostik WAF sementara:** bila ada alur sah yang dicurigai terkena blokir
  `403`, ubah `KOS_WAF_MODE=DetectionOnly` di `.env`, jalankan
  `docker compose up -d proxy`, periksa log, lalu kembalikan ke
  `KOS_WAF_MODE=On`.
- **Auto-ban IP dengan CrowdSec (opsional, `--profile keamanan`):**
  1. Buat kunci bouncer di `.env`: `KOS_CROWDSEC_API_KEY=<hasil openssl rand -hex 24>`.
  2. Set `KOS_CROWDSEC_ENABLED=1`.
  3. Bila server memiliki internet dan ingin menarik *Community Blocklist*, set
     `KOS_CROWDSEC_ONLINE=1` (bawaan `0` untuk mode offline penuh).
  4. Jalankan `docker compose --profile keamanan up -d`.
  5. Pastikan folder `./data/logs` dapat ditulis oleh UID `1000` (`node`) agar
     `security.jsonl` tercatat (`mkdir -p data/logs && chown 1000:1000 data/logs`).
  6. Skenario bawaan: sentuhan akun jebakan Canary (`1x` → ban `24h`), URL
     umpan (`2x/5m` → ban `12h`), dan brute-force/gagal 2FA/HTTP `429`
     (`5x/2m` → ban `4h`).
  7. Pantau blokir dengan `docker exec perusahaan-crowdsec cscli decisions list`.

Panduan lengkap hardening host (firewall Windows/`ufw` + Docker `DOCKER-USER`,
SSH key-only, VPN Tailscale/WireGuard, enkripsi disk, dan backup 3-2-1):
[KEAMANAN-SERVER.md](./KEAMANAN-SERVER.md).

## Dibuka dari internet tanpa IP publik (Cloudflare Tunnel)

Banyak internet kantor/rumahan memakai CGNAT sehingga *port forwarding* tidak
bekerja. Cloudflare Tunnel membalik arahnya: server menyambung ke Cloudflare,
lalu pengunjung masuk lewat Cloudflare (paket **Free** cukup).

1. Pasang `cloudflared` lewat `sudo bash siapkan-server.sh` (Linux/WSL 2) atau
   `Pasang-Prasyarat-Windows.cmd` (Windows host), lalu tempel token tunnel.
2. Pada **Paket Docker**, arahkan *Published application* Cloudflare ke proxy
   Caddy (agar tetap terlindungi Coraza WAF + CrowdSec):
   - **Type:** `HTTPS`
   - **URL (Service):** `127.0.0.1:443`
   - **Additional application settings → TLS:** aktifkan **No TLS Verify**, dan
     isi **Origin Server Name** sesuai hostname aplikasi Anda.
3. Biarkan `KOS_TLS=internal` di `.env` (HTTPS publik ditangani Cloudflare).

## Akses privat staf tanpa domain (Tailscale)

1. Jalankan `sudo bash siapkan-server.sh` (pilih pasang Tailscale) atau pasang
   manual: `curl -fsSL https://tailscale.com/install.sh | sh && sudo tailscale up && tailscale ip -4`.
2. Pada Windows 10 + WSL 2 (NAT), pasang Tailscale **di dalam Ubuntu WSL 2**
   agar perangkat staf langsung menjangkau port `443`.
3. Isi `KOS_SITE_ADDRESS=<ip-tailscale>` dan `KOS_TLS=internal` di `.env`, lalu
   jalankan `docker compose --profile keamanan up -d`.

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

Ganti versi pada `KOS_WEB_IMAGE` dan `KOS_PROXY_IMAGE` di `.env`, lalu:

- Berkas `.tar`: muat berkas versi baru dengan `docker load -i <berkas>`, lalu
  jalankan `docker compose --profile keamanan up -d`.
- Registry: jalankan `docker compose pull`, lalu
  `docker compose --profile keamanan up -d`.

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

## Bila ada yang tidak jalan

- **Browser menampilkan `refused to connect`:** jalankan
  `docker compose --profile keamanan ps -a` dan periksa log dengan
  `docker compose logs --tail=30 proxy` dan `docker compose logs --tail=30 web`.
- **Error `Could not get lock /var/lib/dpkg/lock-frontend`:** Ubuntu sedang
  menjalankan update otomatis. Jangan hapus lock secara paksa; tunggu 1–2 menit
  lalu jalankan:
  `sudo apt-get -o DPkg::Lock::Timeout=300 install -y tailscale tailscale-archive-keyring && sudo systemctl enable --now tailscaled && sudo tailscale up`.
- **Aplikasi sangat lambat di Windows + WSL 2:** cek `df -T data/database`. Bila
  bertuliskan `9p`, pindahkan folder ke disk Linux native (`/opt/absensi-perusahaan`).
- **Log `security.jsonl` tidak tertulis:** pastikan kepemilikan folder log:
  `sudo chown -R 1000:1000 data/logs && docker compose --profile keamanan restart web`.
- **Cloudflare Tunnel `502 Bad Gateway`:** pastikan route memakai `HTTPS` ke
  `127.0.0.1:443` dengan **No TLS Verify: ON**.
- **Hemat RAM WSL 2 setelah mematikan server:** jalankan
  `docker compose --profile keamanan down` lalu `wsl --shutdown` di Windows.
