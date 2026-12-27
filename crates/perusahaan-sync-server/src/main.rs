use std::sync::Arc;

use perusahaan_sync_server::{
    build_router_with_readiness, config::ServerConfig, handlers::SchemaReadiness,
};

#[tokio::main]
async fn main() {
    let _ = rustls::crypto::ring::default_provider().install_default();

    let config = match ServerConfig::from_env() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("Konfigurasi perusahaan-sync-server tidak valid: {e}");
            std::process::exit(1);
        }
    };

    let http = match ServerConfig::build_http_client() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(1);
        }
    };

    let turso = match config.build_turso_client(http.clone()) {
        Ok(t) => Arc::new(t),
        Err(e) => {
            eprintln!("Koneksi database gagal disiapkan: {e}");
            std::process::exit(1);
        }
    };

    let readiness = SchemaReadiness::pending();
    let bind_addr = config.bind_addr.clone();
    let app = build_router_with_readiness(config, Arc::clone(&turso), http, readiness.clone());

    let listener = match tokio::net::TcpListener::bind(&bind_addr).await {
        Ok(l) => l,
        Err(e) => {
            eprintln!("Gagal mendengarkan pada {bind_addr}: {e}");
            std::process::exit(1);
        }
    };
    eprintln!("perusahaan-sync-server berjalan di {bind_addr} (menyiapkan skema database...)");

    let turso_mig = Arc::clone(&turso);
    let readiness_mig = readiness.clone();
    tokio::spawn(async move {
        if let Err(e) = turso_mig.ensure_schema_current().await {
            eprintln!("Migrasi skema database gagal: {}", e.message);
            std::process::exit(1);
        }
        readiness_mig.mark_ready();
        eprintln!("Skema database siap.");
    });

    if let Err(e) = axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
    {
        eprintln!("Server berhenti dengan galat: {e}");
        std::process::exit(1);
    }
}

async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
    eprintln!("Menerima sinyal berhenti, menutup perusahaan-sync-server...");
}
