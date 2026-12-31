use crate::database::{get_setting, set_setting_kv, AppState};
use crate::error::{AppError, AppResult};
use crate::sync::{
    client_exchange, client_pair, count_snapshot_rows, export_snapshot, generate_pairing_code,
    load_sync_secret, local_lan_ips, merge_snapshot, normalize_peer_url, run_sync_server,
    save_sync_secret, SyncRuntime, SyncStats, SYNC_PORT,
};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};
use tokio::sync::watch;

#[tauri::command]
pub fn get_sync_status(state: State<AppState>, runtime: State<SyncRuntime>) -> AppResult<Value> {
    let (paired, peer_url, peer_name, device_name, last_sync_at, auto_sync, server_enabled) = {
        let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
        let key = *state.master_key.lock().map_err(|_| AppError::Lock("key lock".into()))?;
        (
            load_sync_secret(&conn, &key).is_some(),
            get_setting(&conn, "sync_peer_url", ""),
            get_setting(&conn, "sync_peer_name", ""),
            get_setting(&conn, "sync_device_name", if cfg!(mobile) { "LIFE OS Mobile" } else { "LIFE OS Desktop" }),
            get_setting(&conn, "sync_last_at", ""),
            get_setting(&conn, "sync_auto_enabled", "true") == "true",
            get_setting(&conn, "sync_server_enabled", "true") == "true",
        )
    };
    let (server_running, port, pairing_code, rt_last_sync, last_error) = {
        let g = runtime.0.lock().map_err(|_| AppError::Lock("rt lock".into()))?;
        (
            g.server_running,
            if g.port == 0 { SYNC_PORT } else { g.port },
            g.pairing_code.clone(),
            g.last_sync_at.clone(),
            g.last_error.clone(),
        )
    };
    let ips = local_lan_ips();
    Ok(json!({
        "paired": paired,
        "peer_url": peer_url,
        "peer_name": peer_name,
        "device_name": device_name,
        "last_sync_at": rt_last_sync.filter(|s| !s.is_empty()).unwrap_or(last_sync_at),
        "auto_sync": auto_sync,
        "server_enabled": server_enabled,
        "server_running": server_running,
        "port": port,
        "local_ips": ips,
        "pairing_code": pairing_code,
        "last_error": last_error,
    }))
}

#[tauri::command]
pub fn start_sync_server(
    app: AppHandle,
    state: State<AppState>,
    runtime: State<SyncRuntime>,
) -> AppResult<Value> {
    {
        let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
        set_setting_kv(&conn, "sync_server_enabled", "true")?;
    }
    let already = runtime.0.lock().map(|g| g.server_running).unwrap_or(false);
    if !already {
        let code = {
            let mut g = runtime.0.lock().map_err(|_| AppError::Lock("rt lock".into()))?;
            if g.pairing_code.is_empty() {
                g.pairing_code = generate_pairing_code();
            }
            let (tx, rx) = watch::channel(false);
            g.shutdown_tx = Some(tx);
            let conn_arc = state.conn.clone();
            let master_key = *state.master_key.lock().map_err(|_| AppError::Lock("key lock".into()))?;
            let rt_clone = runtime.inner().clone();
            let app_clone = app.clone();
            let code = g.pairing_code.clone();
            drop(g);
            tauri::async_runtime::spawn(run_sync_server(
                app_clone,
                conn_arc,
                master_key,
                rt_clone,
                SYNC_PORT,
                rx,
            ));
            code
        };
        return Ok(json!({ "running": true, "port": SYNC_PORT, "pairing_code": code, "local_ips": local_lan_ips() }));
    }
    let code = runtime.0.lock().map(|g| g.pairing_code.clone()).unwrap_or_default();
    Ok(json!({ "running": true, "port": SYNC_PORT, "pairing_code": code, "local_ips": local_lan_ips() }))
}

#[tauri::command]
pub fn stop_sync_server(state: State<AppState>, runtime: State<SyncRuntime>) -> AppResult<()> {
    {
        let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
        set_setting_kv(&conn, "sync_server_enabled", "false")?;
    }
    if let Ok(mut g) = runtime.0.lock() {
        if let Some(tx) = g.shutdown_tx.take() {
            let _ = tx.send(true);
        }
        g.server_running = false;
    }
    Ok(())
}

#[tauri::command]
pub fn rotate_pairing_code(runtime: State<SyncRuntime>) -> AppResult<String> {
    let code = generate_pairing_code();
    let mut g = runtime.0.lock().map_err(|_| AppError::Lock("rt lock".into()))?;
    g.pairing_code = code.clone();
    Ok(code)
}

#[tauri::command]
pub fn unpair_sync_device(state: State<AppState>, runtime: State<SyncRuntime>) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    set_setting_kv(&conn, "sync_shared_secret_enc", "")?;
    set_setting_kv(&conn, "sync_peer_url", "")?;
    set_setting_kv(&conn, "sync_peer_name", "")?;
    if let Ok(mut g) = runtime.0.lock() {
        g.pairing_code = generate_pairing_code();
    }
    Ok(())
}

#[tauri::command]
pub async fn pair_sync_device(
    app: AppHandle,
    state: State<'_, AppState>,
    runtime: State<'_, SyncRuntime>,
    peer_url: String,
    code: String,
    device_name: Option<String>,
) -> AppResult<Value> {
    let normalized = normalize_peer_url(&peer_url);
    let my_name = device_name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| if cfg!(mobile) { "LIFE OS Mobile".into() } else { "LIFE OS Desktop".into() });
    let (secret, peer_name) = client_pair(&normalized, &code, &my_name).await?;
    {
        let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
        let key = *state.master_key.lock().map_err(|_| AppError::Lock("key lock".into()))?;
        save_sync_secret(&conn, &key, &secret)?;
        set_setting_kv(&conn, "sync_peer_url", &normalized)?;
        set_setting_kv(&conn, "sync_peer_name", &peer_name)?;
        set_setting_kv(&conn, "sync_device_name", &my_name)?;
        set_setting_kv(&conn, "sync_auto_enabled", "true")?;
    }
    // Immediately run first bidirectional sync!
    let stats = sync_now_inner(&app, &state, &runtime).await?;
    Ok(json!({ "ok": true, "peer_name": peer_name, "peer_url": normalized, "stats": stats }))
}

async fn sync_now_inner(
    app: &AppHandle,
    state: &AppState,
    runtime: &SyncRuntime,
) -> AppResult<SyncStats> {
    let (peer_url, secret, my_name, outbound) = {
        let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
        let key = *state.master_key.lock().map_err(|_| AppError::Lock("key lock".into()))?;
        let peer_url = get_setting(&conn, "sync_peer_url", "");
        if peer_url.is_empty() {
            return Err(AppError::Validation("Not paired with a desktop host yet".into()));
        }
        let secret = load_sync_secret(&conn, &key)
            .ok_or_else(|| AppError::Validation("Sync pairing key missing — pair again".into()))?;
        let my_name = get_setting(&conn, "sync_device_name", "LIFE OS Mobile");
        let outbound = export_snapshot(&conn, &key, &my_name)?;
        (peer_url, secret, my_name, outbound)
    };
    let sent_rows = count_snapshot_rows(&outbound);
    let _ = my_name;
    let incoming = client_exchange(&peer_url, &secret, &outbound).await?;

    let stats = {
        let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
        let key = *state.master_key.lock().map_err(|_| AppError::Lock("key lock".into()))?;
        let mut st = merge_snapshot(&conn, &key, &incoming)?;
        st.sent_rows = sent_rows;
        set_setting_kv(&conn, "sync_last_at", &st.synced_at)?;
        set_setting_kv(&conn, "sync_peer_name", &incoming.device_name)?;
        st
    };
    if let Ok(mut g) = runtime.0.lock() {
        g.last_sync_at = Some(stats.synced_at.clone());
        g.last_error = None;
    }
    let _ = app.emit("sync-completed", &stats);
    Ok(stats)
}

#[tauri::command]
pub async fn sync_now(
    app: AppHandle,
    state: State<'_, AppState>,
    runtime: State<'_, SyncRuntime>,
) -> AppResult<SyncStats> {
    match sync_now_inner(&app, &state, &runtime).await {
        Ok(st) => Ok(st),
        Err(e) => {
            if let Ok(mut g) = runtime.0.lock() {
                g.last_error = Some(e.to_string());
            }
            Err(e)
        }
    }
}
