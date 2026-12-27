pub mod auth;
pub mod config;
pub mod handlers;
pub mod rbac;

use std::sync::Arc;

use axum::{
    middleware,
    routing::{get, post},
    Router,
};
use perusahaan_core::turso::TursoClient;
use tower_http::limit::RequestBodyLimitLayer;

use config::ServerConfig;
use handlers::{AppState, SchemaReadiness};

/// Batas ukuran body JSON sinkronisasi (25 MB, sama dengan aturan kontrak sync).
pub const MAX_BODY_BYTES: usize = 25 * 1024 * 1024;

pub fn build_router(
    config: ServerConfig,
    turso: Arc<TursoClient>,
    http: reqwest::Client,
) -> Router {
    build_router_with_readiness(config, turso, http, SchemaReadiness::ready())
}

pub fn build_router_with_readiness(
    config: ServerConfig,
    turso: Arc<TursoClient>,
    http: reqwest::Client,
    readiness: SchemaReadiness,
) -> Router {
    let state = AppState {
        config: Arc::new(config),
        turso,
        http,
        readiness,
    };

    let guarded = Router::new()
        .route("/_sync/pair/redeem", post(handlers::pair_redeem))
        .route("/_sync/pair/status", post(handlers::pair_status))
        .route("/_sync/auth/login", post(handlers::auth_login))
        .route("/_sync/auth/refresh", post(handlers::auth_refresh))
        .route("/_sync/auth/logout", post(handlers::auth_logout))
        .route("/_sync/push", post(handlers::sync_push))
        .route("/_sync/pull", post(handlers::sync_pull))
        .route("/_sync/cloud/{*aksi}", post(handlers::cloud_action))
        .route(
            "/_internal/license/check",
            post(handlers::internal_license_check),
        )
        .route(
            "/_internal/pair/generate",
            post(handlers::internal_pair_generate),
        )
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            handlers::require_schema_ready,
        ));

    Router::new()
        .route("/health", get(handlers::health))
        .merge(guarded)
        .layer(RequestBodyLimitLayer::new(MAX_BODY_BYTES))
        .with_state(state)
}
