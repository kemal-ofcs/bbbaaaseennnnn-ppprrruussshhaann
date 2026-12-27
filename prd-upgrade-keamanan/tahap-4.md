# Tahap 4 — Enkripsi SQLite Lokal (SQLCipher Pure-Rust + Keychain/Keystore), Pemulihan Kunci & Verifikasi Rilis `1.0.0`

Induk: [../prd-upgrade-keamanan.md](../prd-upgrade-keamanan.md) (Keputusan K-3, K-11, K-12).
Bergantung pada: [tahap-3.md](tahap-3.md) (3A & 3B hijau).
Sumber referensi teruji: `c:\dev\sekolah` (commit `38ee0e8`, `db_key.rs`, `DbKeyRecoveryPanel.tsx`, `mobile/scripts/patch-android-release.ts::KeystoreBridge.kt`, `.cargo/config.toml`).
Target skema: tetap **`v52` (113 tabel)** — enkripsi berada di lapisan berkas penyimpanan SQLite lokal (`storage.rs`, `sql_backend.rs`, `portability.rs`), tidak mengubah DDL tabel cloud.

---

## 1. Tujuan

1. Mengenkripsi seluruh berkas SQLite lokal (`desktop-security.db` dan `sppg-hub.db` pada mode `local_file`) di Desktop dan Mobile menggunakan **SQLCipher (AES-256-CBC + HMAC-SHA512)** dengan **provider kripto pure-Rust (`RustCrypto`)** — bebas OpenSSL, Perl, dan NASM sehingga kompilasi silang Windows x64, macOS, Linux, dan Android ARM64 NDK selalu bersih dan deterministik.
2. Menyimpan kunci 256-bit acak secara aman di **OS Keychain** (`id.absensi.perusahaan.sqlcipher`) pada Desktop dan **Android Keystore (TEE/StrongBox)** via `KeystoreBridge.kt` pada Mobile.
3. Melakukan **auto-migrasi zero-data-loss** dari berkas SQLite polos pelanggan lama ke format SQLCipher tanpa kehilangan satu pun baris data atau antrean `desktop_sync_outbox`.
4. Menyediakan layar pemulihan ramah pengguna (`DbKeyRecoveryPanel.tsx`) bila kunci OS/Keystore hilang atau perangkat direset, menaikkan versi ke **`1.0.0`**, dan menuntaskan **uji build rilis Desktop Windows + APK Android ARM64**.

---

## 2. Arsitektur SQLCipher Pure-Rust & Manajemen Kunci

### 2.1 Konfigurasi Cargo & Provider `RustCrypto` (`db_key.rs`)
Mengikuti arsitektur teruji dari `sekolah` (bukan `vendored-openssl`):
- Di `web-desktop/src-tauri/Cargo.toml` dan `mobile/src-tauri/Cargo.toml`:
  - Aktifkan fitur default: `default = ["tauri-runtime", "local-sqlcipher", "os-keyring"]`
  - `rusqlite = { version = "0.44.0", features = ["bundled-sqlcipher"] }`
  - Tambahkan dependensi pure-Rust: `aes = "0.8"`, `cbc = "0.1"` (crate `hmac`, `pbkdf2`, `sha1`, `sha2`, `rand_core`, `zeroize` sudah ada).
  - Di Mobile `Cargo.toml`: tambahkan `[target.'cfg(any(windows, target_os = "macos"))'.dependencies]` `keyring = { version = "3.6", features = ["windows-native", "apple-native"] }` khusus untuk unit test di mesin host (tidak pernah masuk ke APK Android).
- Di `web-desktop/src-tauri/src/desktop/db_key.rs` (disinkronkan ke Mobile via `sync-rust-modules.ts`, dan di-re-export `crates/perusahaan-core` tanpa `os-keyring`/`tauri-runtime`):
  - Registrasi `struct SqlcipherProvider` (`#[repr(C)]`) berbasis `RustCrypto` (`Aes256` CBC, `Hmac<Sha512/Sha256/Sha1>`, `pbkdf2_hmac`, `OsRng`) sekali saat startup sebelum koneksi SQLite pertama dibuka.
  - Kunci raw 256-bit (`Zeroizing<[u8; 32]>`) diberikan sebagai `PRAGMA key = "x'<64-hex>'"` sehingga buka koneksi tetap cepat (< 2 ms, tanpa penalti iterasi PBKDF2 berulang) dengan kekuatan penuh AES-256.
  - Verifikasi langsung `SELECT count(*) FROM sqlite_master;` setelah `PRAGMA key` + pertahankan seluruh `LOCAL_PRAGMAS` (`foreign_keys = ON`, `journal_mode = WAL`, `busy_timeout = 5000`, `temp_store = MEMORY`).

### 2.2 Penyimpanan Kunci per Platform

| Platform | Tempat Penyimpanan Kunci | Identitas & Mekanisme |
| :--- | :--- | :--- |
| **Windows Desktop** | Windows Credential Manager (`keyring` `windows-native`) | Layanan **`id.absensi.perusahaan.sqlcipher`**, akun unik per hash `data_dir`. Tidak pernah menulis kunci mentah ke folder `data_dir`. |
| **macOS Desktop** | macOS Keychain (`keyring` `apple-native`) | Layanan `id.absensi.perusahaan.sqlcipher`. |
| **Linux Desktop** | Secret Service (`keyring` `sync-secret-service`) | Fallback aman terdeteksi jelas dengan penanda batas proteksi lokal bila daemon keyring tidak tersedia. |
| **Android Mobile** | **Android Keystore** (AES-256-GCM TEE/StrongBox) | `KeystoreBridge.kt` (disuntik & diverifikasi oleh `mobile/scripts/patch-android-release.ts`) membungkus kunci 32-byte dan menyimpan ciphertext + IV di `context.noBackupFilesDir`. Dipanggil via JNI sekali saat startup. |

*Invarian koeksistensi Android (`patch-android-release.ts`):*
- `patch-android-release.ts` wajib mempertahankan dan memverifikasi **seluruh 3 kelas Kotlin sekaligus**:
  1. `AndroidNativeBridge.kt` (Share Sheet, Save Image, OpenExternal — fitur perusahaan)
  2. `SecurityBridge.kt` (Anti-Repackaging & Debugger check — Tahap 3)
  3. `KeystoreBridge.kt` (Android Keystore wrap/unwrap untuk SQLCipher — Tahap 4)
- Pasang aturan ProGuard `-keep` untuk ketiganya, pertahankan `isMinifyEnabled = false`, `network_security_config.xml`, dan `device_location.rs` (`jni` Fake GPS driver).

---

## 3. Auto-Migrasi Zero-Data-Loss (SQLite Polos → SQLCipher)

Diterapkan pada pembuka koneksi `storage.rs` (`desktop-security.db`), `sql_backend.rs` (`sppg-hub.db`), dan `portability.rs`:
1. **Deteksi Header 16 Byte:**
   - Berkas belum ada → buat langsung dalam format SQLCipher.
   - Header bukan `"SQLite format 3\0"` → sudah terenkripsi; buka dengan `PRAGMA key` + cek `sqlite_master`.
   - Header `"SQLite format 3\0"` → polos; jalankan migrasi otomatis 5 langkah di bawah.
2. **Checkpoint WAL:** jalankan `PRAGMA wal_checkpoint(TRUNCATE);` pada berkas polos lalu tutup koneksi.
3. **Cadangan Sementara Aman:** salin ke `<path>.pre-cipher.bak` (berkas asli tidak pernah diubah sebelum ekspor terverifikasi).
4. **Ekspor Terenkripsi:** `ATTACH DATABASE '<path>.enc.tmp' AS encrypted KEY "x'<64-hex>'"` → `SELECT sqlcipher_export('encrypted')` → `DETACH DATABASE encrypted`.
5. **Verifikasi Integritas & Jumlah Baris:** buka `<path>.enc.tmp` dengan kunci baru, pastikan `PRAGMA integrity_check == "ok"` dan jumlah baris tabel kritis (`desktop_sync_outbox`, `desktop_entity_revision`, `absensi_harian`, `master_data`, `drv_perjalanan`, `drv_laporan`, `system_settings`) **identik 100%** dengan berkas polos asal.
6. **Swap Atomik & Penghapusan Aman:** `rename` `<path>.enc.tmp` → `<path>`, hapus `-wal`/`-shm` lama, timpa `<path>.pre-cipher.bak` dengan byte nol sebelum dihapus.

*(Catatan: berkas `absensi-sppg.db` di root repo hanyalah fixture pengembangan untuk `bun run audit:schema`, sehingga tetap SQLite standar dan tidak terpengaruh.)*

---

## 4. Pemulihan Kunci Hilang / Korup (`DbKeyRecoveryPanel.tsx`)

Jika OS Keychain direset, profil Windows berpindah, atau Android Keystore dibersihkan sehingga berkas `.db` terenkripsi tidak bisa dibuka:
- Aplikasi **tidak crash diam-diam** dan **tidak menimpa database otomatis**.
- Command Tauri baru (didaftarkan lengkap di 3 tempat per workspace + `gateways/bootstrap.ts`):
  - `desktop_recover_reset_for_repairing` — untuk mode 3-tier (`server_aplikasi`): hapus berkas lokal yang terkunci dan siapkan perangkat untuk pairing ulang `KOSP2` (seluruh data server aman & ditarik ulang).
  - `desktop_recover_restore_local_backup` — untuk mode lokal (`local_file`): pulihkan hub dari berkas cadangan `.sppgbak` (`SPPGBACKUPAESv1` ber-passphrase) yang formatnya tetap 100% kompatibel dengan cadangan lama.
- UI `DbKeyRecoveryPanel.tsx` di halaman `/login` Desktop & Mobile menyajikan dua jalur pemulihan tersebut secara jelas.

---

## 5. Finalisasi Versi `1.0.0` & Verifikasi Build Rilis (K-3, K-12)

Setelah seluruh fitur Tahap 4 hijau pada unit test dan audit gate:
1. **Bump Versi ke `1.0.0`:**
   - `web-desktop/package.json`, `mobile/package.json`
   - `web-desktop/src-tauri/tauri.conf.json`, `mobile/src-tauri/tauri.conf.json`
   - `web-desktop/src-tauri/Cargo.toml`, `mobile/src-tauri/Cargo.toml`
   - `crates/perusahaan-core/Cargo.toml`, `crates/perusahaan-sync-server/Cargo.toml`
2. **Uji Bukti Enkripsi:**
   - Membuka `desktop-security.db` / `sppg-hub.db` tanpa kunci lewat `sqlite3` biasa gagal (`file is not a database`).
   - Pencarian string nama karyawan/operator/token pada file `.db` mengembalikan **0 kecocokan**.
3. **Uji Build Rilis Penuh:**
   - Desktop Windows: `bun run tauri:build:dist` (verifikasi 0 `.map`, verifikasi biner bebas path lokal & bebas `PRODUCT_PUBLIC_KEY_HEX` mentah).
   - Mobile Android ARM64: `bun run tauri:android:build:dist:arm64` (verifikasi cross-compile SQLCipher pure-Rust ARM64 + `patch-android-release.ts` lolos untuk `AndroidNativeBridge.kt` + `SecurityBridge.kt` + `KeystoreBridge.kt` + `network_security_config.xml`).
   - Paket Server: `bun test scripts/deploy-security.test.ts` + validasi skrip paket Windows (`0` berkas `coraza-coreruleset`, `perusahaan-sync-server.exe` ikut terkemas).

---

## 6. Kriteria Penerimaan & Gerbang Uji Tahap 4

1. Unit test `db_key`, `storage`, `portability`, dan `sync` lulus 100% (termasuk uji auto-migrasi polos → SQLCipher dengan `10/10` baris `desktop_sync_outbox` utuh, simulasi kegagalan migrasi tidak merusak file asal, dan uji kunci salah memicu status pemulihan tanpa crash).
2. Bukti enkripsi file `.db` terkonfirmasi (gagal dibuka `sqlite3` biasa + 0 plaintext).
3. Build rilis Desktop Windows (`tauri:build:dist`) dan Android ARM64 APK (`tauri:android:build:dist:arm64`) sukses tanpa error linker/OpenSSL/JNI.
4. `bunx biome format --write .`, `bun run sync:mobile`, seluruh **14 audit gate**, dan `bun run check` penuh + `cargo test` workspace hijau 100%.
5. Commit checkpoint Tahap 4 & siap digabung (*merge*) ke `main` setelah review pemilik.
