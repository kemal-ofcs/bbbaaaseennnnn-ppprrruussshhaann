#![allow(dead_code)]

#[path = "../../../web-desktop/src-tauri/src/desktop/mod.rs"]
pub mod desktop;

pub use desktop::{
    accounting, anti_tamper, cicilan, db_key, driver, hari_kerja, hr_keluar, hr_kinerja,
    hr_pelatihan, hr_pengajuan, hr_rekrutmen, hris, inventory, inventory_pengajuan,
    keamanan_canary, lapor_pajak, license, loan, models, pairing, payroll, payroll_slip_email, pemisahan_tugas, perangkat, rapel,
    sql_backend, sync, sync_client, telegram, tls_pinning, transfer, turso, tutup_buku,
};

#[cfg(test)]
#[ctor::ctor]
fn init_rustls_test_provider() {
    let _ = rustls::crypto::ring::default_provider().install_default();
}
