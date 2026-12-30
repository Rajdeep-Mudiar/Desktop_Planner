use rusqlite::params;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::State;
use uuid::Uuid;

use crate::backup::{create_backup, restore_backup_bytes};
use crate::database::{
    ensure_data_dirs, get_setting, now_iso, open_and_init_db, save_data_root_pointer, write_audit,
    AppState,
};
use crate::error::{AppError, AppResult};
use crate::security::{hash_passphrase, validate_loopback_url, verify_passphrase};

#[derive(Debug, Serialize, Deserialize)]
pub struct StorageSummary {
    pub data_root: String,
    pub db_path: String,
    pub db_size_bytes: u64,
    pub backup_count: i64,
    pub attachments_size_bytes: u64,
    pub is_locked: bool,
    pub app_lock_enabled: bool,
    pub journal_encrypted_at_rest: bool,
    pub dpapi_active: bool,
    pub version: String,
}

fn dir_size(path: &Path) -> u64 {
    let mut total = 0u64;
    if let Ok(entries) = fs::read_dir(path) {
        for e in entries.flatten() {
            let p = e.path();
            if p.is_dir() {
                total += dir_size(&p);
            } else if let Ok(m) = p.metadata() {
                total += m.len();
            }
        }
    }
    total
}

#[tauri::command]
pub fn get_all_settings(state: State<AppState>) -> AppResult<HashMap<String, String>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock poisoned".into()))?;
    let mut stmt = conn.prepare("SELECT key, value FROM app_settings")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    let mut map = HashMap::new();
    for r in rows {
        let (k, v) = r?;
        if k == "app_lock_hash" {
            map.insert("app_lock_enabled".into(), (!v.is_empty()).to_string());
        } else {
            map.insert(k, v);
        }
    }
    Ok(map)
}

#[tauri::command]
pub fn set_setting(state: State<AppState>, key: String, value: String) -> AppResult<()> {
    if key == "app_lock_hash" {
        return Err(AppError::Security("Use dedicated lock passphrase command".into()));
    }
    if key == "ollama_url" {
        validate_loopback_url(&value)?;
    }
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock poisoned".into()))?;
    conn.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        params![key, value, now_iso()],
    )?;
    write_audit(&conn, "user", "setting_updated", "setting", Some(&key), json!({ "key": key }));
    Ok(())
}

#[tauri::command]
pub fn get_storage_summary(state: State<AppState>) -> AppResult<StorageSummary> {
    let root = state.data_root.lock().map_err(|_| AppError::Lock("root lock".into()))?.clone();
    let is_locked = *state.is_locked.lock().map_err(|_| AppError::Lock("lock flag".into()))?;
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let db_path = root.join("database").join("lifeos.db");
    let db_size_bytes = db_path.metadata().map(|m| m.len()).unwrap_or(0);
    let backup_count: i64 = conn.query_row("SELECT COUNT(*) FROM backups", [], |r| r.get(0)).unwrap_or(0);
    let lock_hash = get_setting(&conn, "app_lock_hash", "");
    let journal_enc = get_setting(&conn, "journal_encrypt_at_rest", "true") == "true";

    Ok(StorageSummary {
        data_root: root.to_string_lossy().to_string(),
        db_path: db_path.to_string_lossy().to_string(),
        db_size_bytes,
        backup_count,
        attachments_size_bytes: dir_size(&root.join("attachments")),
        is_locked,
        app_lock_enabled: !lock_hash.is_empty(),
        journal_encrypted_at_rest: journal_enc,
        dpapi_active: cfg!(windows),
        version: env!("CARGO_PKG_VERSION").to_string(),
    })
}

#[tauri::command]
pub fn set_app_lock_passphrase(
    state: State<AppState>,
    current_passphrase: Option<String>,
    new_passphrase: String,
) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let existing = get_setting(&conn, "app_lock_hash", "");
    if !existing.is_empty() {
        let cur = current_passphrase.unwrap_or_default();
        if !verify_passphrase(&cur, &existing) {
            return Err(AppError::Security("Current passphrase is incorrect".into()));
        }
    }
    let next_hash = if new_passphrase.trim().is_empty() {
        String::new()
    } else {
        if new_passphrase.trim().len() < 4 {
            return Err(AppError::Validation("Passphrase must be at least 4 characters".into()));
        }
        hash_passphrase(new_passphrase.trim())?
    };
    conn.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES ('app_lock_hash', ?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        params![next_hash, now_iso()],
    )?;
    write_audit(
        &conn,
        "user",
        if next_hash.is_empty() { "app_lock_disabled" } else { "app_lock_updated" },
        "security",
        None,
        json!({}),
    );
    Ok(())
}

#[tauri::command]
pub fn lock_app(state: State<AppState>) -> AppResult<bool> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let existing = get_setting(&conn, "app_lock_hash", "");
    if existing.is_empty() {
        return Err(AppError::Validation("Set a lock passphrase in Settings → Privacy first".into()));
    }
    drop(conn);
    *state.is_locked.lock().map_err(|_| AppError::Lock("lock flag".into()))? = true;
    Ok(true)
}

#[tauri::command]
pub fn unlock_app(state: State<AppState>, passphrase: String) -> AppResult<bool> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let existing = get_setting(&conn, "app_lock_hash", "");
    if existing.is_empty() || verify_passphrase(&passphrase, &existing) {
        drop(conn);
        *state.is_locked.lock().map_err(|_| AppError::Lock("lock flag".into()))? = false;
        Ok(true)
    } else {
        Err(AppError::Security("Incorrect passphrase".into()))
    }
}

#[tauri::command]
pub fn get_privacy_report(state: State<AppState>) -> AppResult<Value> {
    let root = state.data_root.lock().map_err(|_| AppError::Lock("root lock".into()))?.clone();
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let excluded_folders: Vec<String> = conn
        .prepare("SELECT name FROM note_folders WHERE exclude_from_rag = 1")?
        .query_map([], |r| r.get(0))?
        .filter_map(|x| x.ok())
        .collect();
    let chunk_count: i64 = conn.query_row("SELECT COUNT(*) FROM document_chunks", [], |r| r.get(0)).unwrap_or(0);
    let ai_tool_count: i64 = conn.query_row("SELECT COUNT(*) FROM ai_tool_history", [], |r| r.get(0)).unwrap_or(0);
    let memory_count: i64 = conn.query_row("SELECT COUNT(*) FROM ai_memory", [], |r| r.get(0)).unwrap_or(0);
    let lock_enabled = !get_setting(&conn, "app_lock_hash", "").is_empty();

    Ok(json!({
        "data_root": root.to_string_lossy().to_string(),
        "ollama_url": get_setting(&conn, "ollama_url", "http://127.0.0.1:11434"),
        "loopback_only": true,
        "telemetry_enabled": false,
        "cloud_sync_enabled": false,
        "lan_listeners": 0,
        "ai_access_journal": get_setting(&conn, "ai_access_journal", "false") == "true",
        "ai_access_finance": get_setting(&conn, "ai_access_finance", "true") == "true",
        "ai_access_notes": get_setting(&conn, "ai_access_notes", "true") == "true",
        "ai_memory_enabled": get_setting(&conn, "ai_memory_enabled", "true") == "true",
        "journal_encrypt_at_rest": get_setting(&conn, "journal_encrypt_at_rest", "true") == "true",
        "dpapi_key_protection": cfg!(windows),
        "app_lock_enabled": lock_enabled,
        "excluded_folders": excluded_folders,
        "indexed_chunks": chunk_count,
        "ai_tool_events": ai_tool_count,
        "ai_memory_items": memory_count,
        "note": "Bundled SQLite 3 with AES-256-GCM field encryption (DPAPI-protected master key) and Argon2id+AES-256-GCM encrypted backups. For full-disk database encryption at rest on Windows, store LIFE_OS_DATA on a BitLocker volume."
    }))
}

#[tauri::command]
pub fn list_backups(state: State<AppState>) -> AppResult<Vec<Value>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT id, file_path, size_bytes, encrypted, checksum_sha256, notes, created_at FROM backups ORDER BY created_at DESC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(json!({
            "id": r.get::<_, String>(0)?,
            "file_path": r.get::<_, String>(1)?,
            "size_bytes": r.get::<_, i64>(2)?,
            "encrypted": r.get::<_, i32>(3)? == 1,
            "checksum_sha256": r.get::<_, String>(4)?,
            "notes": r.get::<_, String>(5)?,
            "created_at": r.get::<_, String>(6)?,
        }))
    })?;
    Ok(rows.filter_map(|x| x.ok()).collect())
}

#[tauri::command]
pub fn create_db_backup(
    state: State<AppState>,
    passphrase: Option<String>,
    notes: Option<String>,
) -> AppResult<Value> {
    let root = state.data_root.lock().map_err(|_| AppError::Lock("root lock".into()))?.clone();
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let (id, fp, size, encrypted, checksum) = create_backup(
        &conn,
        &root,
        passphrase.as_deref(),
        notes.as_deref().unwrap_or("Manual backup"),
    )?;
    write_audit(&conn, "user", "backup_created", "backup", Some(&id), json!({ "encrypted": encrypted, "size": size }));
    Ok(json!({
        "id": id,
        "file_path": fp,
        "size_bytes": size,
        "encrypted": encrypted,
        "checksum_sha256": checksum
    }))
}

#[tauri::command]
pub fn restore_db_backup(
    state: State<AppState>,
    file_path: String,
    passphrase: Option<String>,
) -> AppResult<Value> {
    let src = PathBuf::from(&file_path);
    let plain_bytes = restore_backup_bytes(&src, passphrase.as_deref())?;
    let root = state.data_root.lock().map_err(|_| AppError::Lock("root lock".into()))?.clone();
    let db_path = root.join("database").join("lifeos.db");

    // Lock connection, snapshot current DB before replacing, then swap and re-open.
    let mut conn_guard = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let safety_name = format!("pre_restore_{}.db", chrono::Utc::now().format("%Y%m%d_%H%M%S"));
    let safety_path = root.join("backups").join(safety_name);
    let escaped = safety_path.to_string_lossy().replace('\'', "''");
    let _ = conn_guard.execute_batch(&format!("VACUUM INTO '{escaped}';"));

    // Write to temporary file and swap
    let temp_target = root.join("database").join("_restore_incoming.db");
    fs::write(&temp_target, &plain_bytes)?;

    // Swap out old connection safely by replacing with in-memory while moving files
    let dummy = rusqlite::Connection::open_in_memory()?;
    let old = std::mem::replace(&mut *conn_guard, dummy);
    drop(old);

    let _ = fs::remove_file(root.join("database").join("lifeos.db-wal"));
    let _ = fs::remove_file(root.join("database").join("lifeos.db-shm"));
    fs::rename(&temp_target, &db_path)?;

    let (reopened, new_key) = open_and_init_db(&root)?;
    *conn_guard = reopened;
    *state.master_key.lock().map_err(|_| AppError::Lock("key lock".into()))? = new_key;
    write_audit(&conn_guard, "user", "backup_restored", "backup", None, json!({ "source": file_path }));

    Ok(json!({ "ok": true, "safety_backup": safety_path.to_string_lossy().to_string() }))
}

#[tauri::command]
pub fn relocate_data_directory(state: State<AppState>, new_path: String) -> AppResult<String> {
    let target = PathBuf::from(new_path.trim());
    if new_path.trim().is_empty() {
        return Err(AppError::Validation("Target path cannot be empty".into()));
    }
    ensure_data_dirs(&target)?;

    let old_root = state.data_root.lock().map_err(|_| AppError::Lock("root lock".into()))?.clone();
    if old_root == target {
        return Ok(target.to_string_lossy().to_string());
    }

    let mut conn_guard = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let target_db = target.join("database").join("lifeos.db");
    let escaped = target_db.to_string_lossy().replace('\'', "''");
    conn_guard.execute_batch(&format!("VACUUM INTO '{escaped}';"))?;

    // Copy key.dpapi if exists
    let old_key = old_root.join("settings").join("key.dpapi");
    if old_key.exists() {
        let _ = fs::copy(&old_key, target.join("settings").join("key.dpapi"));
    }

    let (new_conn, new_key) = open_and_init_db(&target)?;
    *conn_guard = new_conn;
    *state.master_key.lock().map_err(|_| AppError::Lock("key lock".into()))? = new_key;
    *state.data_root.lock().map_err(|_| AppError::Lock("root lock".into()))? = target.clone();
    save_data_root_pointer(&target)?;
    write_audit(&conn_guard, "user", "data_root_relocated", "system", None, json!({ "new_path": new_path }));
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
pub fn get_dashboard_layout(state: State<AppState>) -> AppResult<String> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let layout: String = conn
        .query_row(
            "SELECT layout_json FROM dashboard_layouts WHERE is_active = 1 LIMIT 1",
            [],
            |r| r.get(0),
        )
        .unwrap_or_else(|_| "[]".into());
    Ok(layout)
}

#[tauri::command]
pub fn save_dashboard_layout(state: State<AppState>, layout_json: String) -> AppResult<()> {
    let _: Value = serde_json::from_str(&layout_json)?;
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let updated = conn.execute(
        "UPDATE dashboard_layouts SET layout_json = ?1, updated_at = ?2 WHERE is_active = 1",
        params![layout_json, now_iso()],
    )?;
    if updated == 0 {
        conn.execute(
            "INSERT INTO dashboard_layouts (id, name, layout_json, is_active, updated_at) VALUES (?1, 'Default Layout', ?2, 1, ?3)",
            params![Uuid::new_v4().to_string(), layout_json, now_iso()],
        )?;
    }
    Ok(())
}

#[tauri::command]
pub fn list_notifications(state: State<AppState>) -> AppResult<Vec<Value>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT id, title, body, category, is_read, link_route, due_at, created_at FROM notifications ORDER BY created_at DESC LIMIT 50",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(json!({
            "id": r.get::<_, String>(0)?,
            "title": r.get::<_, String>(1)?,
            "body": r.get::<_, String>(2)?,
            "category": r.get::<_, String>(3)?,
            "is_read": r.get::<_, i32>(4)? == 1,
            "link_route": r.get::<_, Option<String>>(5)?,
            "due_at": r.get::<_, Option<String>>(6)?,
            "created_at": r.get::<_, String>(7)?,
        }))
    })?;
    Ok(rows.filter_map(|x| x.ok()).collect())
}

#[tauri::command]
pub fn mark_notifications_read(state: State<AppState>, id: Option<String>) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    if let Some(nid) = id {
        conn.execute("UPDATE notifications SET is_read = 1 WHERE id = ?1", params![nid])?;
    } else {
        conn.execute("UPDATE notifications SET is_read = 1", [])?;
    }
    Ok(())
}

#[tauri::command]
pub fn list_audit_logs(state: State<AppState>, limit: Option<i64>) -> AppResult<Vec<Value>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let lim = limit.unwrap_or(100).clamp(1, 500);
    let mut stmt = conn.prepare(
        "SELECT id, actor, action, entity_type, entity_id, details_json, created_at FROM audit_logs ORDER BY created_at DESC LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![lim], |r| {
        Ok(json!({
            "id": r.get::<_, String>(0)?,
            "actor": r.get::<_, String>(1)?,
            "action": r.get::<_, String>(2)?,
            "entity_type": r.get::<_, String>(3)?,
            "entity_id": r.get::<_, Option<String>>(4)?,
            "details_json": r.get::<_, String>(5)?,
            "created_at": r.get::<_, String>(6)?,
        }))
    })?;
    Ok(rows.filter_map(|x| x.ok()).collect())
}

#[tauri::command]
pub fn global_search(state: State<AppState>, query: String) -> AppResult<Vec<Value>> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(vec![]);
    }
    let pattern = format!("%{q}%");
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut results = Vec::new();

    if let Ok(mut stmt) = conn.prepare("SELECT id, title, status, due_date FROM tasks WHERE is_deleted = 0 AND (title LIKE ?1 OR description LIKE ?1) LIMIT 8") {
        if let Ok(rows) = stmt.query_map(params![&pattern], |r| {
            Ok(json!({
                "type": "task",
                "id": r.get::<_, String>(0)?,
                "title": r.get::<_, String>(1)?,
                "subtitle": r.get::<_, Option<String>>(3)?.unwrap_or_else(|| r.get::<_, String>(2).unwrap_or_default()),
                "route": "/tasks"
            }))
        }) {
            results.extend(rows.filter_map(|x| x.ok()));
        }
    }

    if let Ok(mut stmt) = conn.prepare("SELECT id, title, category, progress FROM goals WHERE is_deleted = 0 AND (title LIKE ?1 OR description LIKE ?1) LIMIT 6") {
        if let Ok(rows) = stmt.query_map(params![&pattern], |r| {
            Ok(json!({
                "type": "goal",
                "id": r.get::<_, String>(0)?,
                "title": r.get::<_, String>(1)?,
                "subtitle": format!("{} · {}%", r.get::<_, String>(2)?, r.get::<_, i64>(3)?),
                "route": "/goals"
            }))
        }) {
            results.extend(rows.filter_map(|x| x.ok()));
        }
    }

    if let Ok(mut stmt) = conn.prepare("SELECT id, title, updated_at FROM notes WHERE is_deleted = 0 AND (title LIKE ?1 OR content LIKE ?1) LIMIT 8") {
        if let Ok(rows) = stmt.query_map(params![&pattern], |r| {
            Ok(json!({
                "type": "note",
                "id": r.get::<_, String>(0)?,
                "title": r.get::<_, String>(1)?,
                "subtitle": r.get::<_, String>(2)?,
                "route": "/notes"
            }))
        }) {
            results.extend(rows.filter_map(|x| x.ok()));
        }
    }

    if let Ok(mut stmt) = conn.prepare("SELECT id, name, status FROM projects WHERE is_deleted = 0 AND (name LIKE ?1 OR description LIKE ?1) LIMIT 6") {
        if let Ok(rows) = stmt.query_map(params![&pattern], |r| {
            Ok(json!({
                "type": "project",
                "id": r.get::<_, String>(0)?,
                "title": r.get::<_, String>(1)?,
                "subtitle": r.get::<_, String>(2)?,
                "route": "/projects"
            }))
        }) {
            results.extend(rows.filter_map(|x| x.ok()));
        }
    }

    if let Ok(mut stmt) = conn.prepare("SELECT id, title, start_at FROM calendar_events WHERE is_deleted = 0 AND title LIKE ?1 LIMIT 6") {
        if let Ok(rows) = stmt.query_map(params![&pattern], |r| {
            Ok(json!({
                "type": "event",
                "id": r.get::<_, String>(0)?,
                "title": r.get::<_, String>(1)?,
                "subtitle": r.get::<_, String>(2)?,
                "route": "/calendar"
            }))
        }) {
            results.extend(rows.filter_map(|x| x.ok()));
        }
    }

    Ok(results)
}

#[tauri::command]
pub fn export_all_json(state: State<AppState>) -> AppResult<String> {
    let root = state.data_root.lock().map_err(|_| AppError::Lock("root lock".into()))?.clone();
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut export = serde_json::Map::new();
    for table in [
        "goals",
        "goal_milestones",
        "tasks",
        "task_subtasks",
        "habits",
        "habit_logs",
        "calendar_events",
        "mood_logs",
        "water_logs",
        "sleep_logs",
        "exercise_logs",
        "weight_logs",
        "financial_accounts",
        "transactions",
        "budgets",
        "savings_goals",
        "note_folders",
        "notes",
        "skills",
        "learning_roadmaps",
        "courses",
        "learning_sessions",
        "academic_subjects",
        "assignments",
        "projects",
        "project_tasks",
        "focus_sessions",
    ] {
        let mut stmt = conn.prepare(&format!("SELECT * FROM {table}"))?;
        let col_count = stmt.column_count();
        let names: Vec<String> = (0..col_count).map(|i| stmt.column_name(i).unwrap_or("").to_string()).collect();
        let rows = stmt.query_map([], |row| {
            let mut obj = serde_json::Map::new();
            for (i, n) in names.iter().enumerate() {
                let v = match row.get_ref(i)? {
                    rusqlite::types::ValueRef::Null => Value::Null,
                    rusqlite::types::ValueRef::Integer(x) => json!(x),
                    rusqlite::types::ValueRef::Real(x) => json!(x),
                    rusqlite::types::ValueRef::Text(x) => json!(String::from_utf8_lossy(x).to_string()),
                    rusqlite::types::ValueRef::Blob(_) => json!("<binary>"),
                };
                obj.insert(n.clone(), v);
            }
            Ok(Value::Object(obj))
        })?;
        export.insert(table.to_string(), Value::Array(rows.filter_map(|x| x.ok()).collect()));
    }

    let out_dir = root.join("exports");
    fs::create_dir_all(&out_dir)?;
    let out_path = out_dir.join(format!("lifeos_export_{}.json", chrono::Utc::now().format("%Y%m%d_%H%M%S")));
    fs::write(&out_path, serde_json::to_string_pretty(&Value::Object(export))?)?;
    write_audit(&conn, "user", "export_json", "system", None, json!({ "path": out_path.to_string_lossy().to_string() }));
    Ok(out_path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn get_table_counts(state: State<AppState>) -> AppResult<HashMap<String, i64>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut map = HashMap::new();
    for (label, sql) in [
        ("tasks", "SELECT COUNT(*) FROM tasks WHERE is_deleted = 0"),
        ("goals", "SELECT COUNT(*) FROM goals WHERE is_deleted = 0"),
        ("habits", "SELECT COUNT(*) FROM habits WHERE archived = 0"),
        ("journal_entries", "SELECT COUNT(*) FROM journal_entries"),
        ("mood_logs", "SELECT COUNT(*) FROM mood_logs"),
        ("transactions", "SELECT COUNT(*) FROM transactions"),
        ("notes", "SELECT COUNT(*) FROM notes WHERE is_deleted = 0"),
        ("projects", "SELECT COUNT(*) FROM projects WHERE is_deleted = 0"),
        ("calendar_events", "SELECT COUNT(*) FROM calendar_events WHERE is_deleted = 0"),
        ("focus_sessions", "SELECT COUNT(*) FROM focus_sessions"),
        ("document_chunks", "SELECT COUNT(*) FROM document_chunks"),
        ("ai_conversations", "SELECT COUNT(*) FROM ai_conversations"),
    ] {
        let count: i64 = conn.query_row(sql, [], |r| r.get(0)).unwrap_or(0);
        map.insert(label.to_string(), count);
    }
    Ok(map)
}

fn parse_semver(tag: &str) -> (u64, u64, u64) {
    let clean = tag.trim().trim_start_matches('v').trim_start_matches('V');
    let mut parts = clean.split(['.', '-', '+']);
    let major = parts.next().and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
    let minor = parts.next().and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
    let patch = parts.next().and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
    (major, minor, patch)
}

#[tauri::command]
pub async fn check_mobile_update() -> AppResult<Value> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .user_agent(format!("LIFE-OS-Mobile/{current}"))
        .build()
        .map_err(|e| AppError::Network(e.to_string()))?;

    // Scan recent releases so desktop-only tags (v*) never hide mobile APK releases (mobile-v*)
    let api_url = "https://api.github.com/repos/Rajdeep-Mudiar/Desktop_Planner/releases?per_page=30";
    let resp = client
        .get(api_url)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| AppError::Network(format!("Could not check updates: {e}")))?;

    if !resp.status().is_success() {
        return Err(AppError::Network(format!("GitHub returned HTTP {}", resp.status())));
    }

    let releases: Vec<Value> = resp
        .json()
        .await
        .map_err(|e| AppError::Network(format!("Invalid releases payload: {e}")))?;

    let mut best: Option<((u64, u64, u64), String, String, String, String)> = None;

    for release in releases {
        if release["draft"].as_bool().unwrap_or(false) || release["prerelease"].as_bool().unwrap_or(false) {
            continue;
        }
        let mut apk_url: Option<String> = None;
        if let Some(assets) = release["assets"].as_array() {
            for a in assets {
                let name = a["name"].as_str().unwrap_or("").to_lowercase();
                if name.ends_with(".apk") {
                    if let Some(dl) = a["browser_download_url"].as_str() {
                        if name.contains("life-os") || apk_url.is_none() {
                            apk_url = Some(dl.to_string());
                        }
                    }
                }
            }
        }
        let Some(dl_url) = apk_url else { continue };

        let tag = release["tag_name"].as_str().unwrap_or("");
        // Accept both "mobile-v1.3.3" and "v1.3.3"
        let stripped = tag
            .trim()
            .trim_start_matches("mobile-")
            .trim_start_matches("android-")
            .trim_start_matches('v')
            .trim_start_matches('V')
            .to_string();
        let ver = parse_semver(&stripped);
        let notes = release["body"].as_str().unwrap_or("").to_string();
        let rel_url = release["html_url"].as_str().unwrap_or("").to_string();

        if best.as_ref().map(|b| ver > b.0).unwrap_or(true) {
            best = Some((ver, stripped, dl_url, rel_url, notes));
        }
    }

    let current_ver = parse_semver(&current);
    if let Some((best_ver, latest_clean, dl_url, release_url, release_notes)) = best {
        let update_available = best_ver > current_ver;
        return Ok(json!({
            "current_version": current,
            "latest_version": latest_clean,
            "update_available": update_available,
            "apk_url": dl_url,
            "release_url": release_url,
            "release_notes": release_notes,
        }));
    }

    Ok(json!({
        "current_version": current,
        "latest_version": current,
        "update_available": false,
        "apk_url": Value::Null,
        "release_url": Value::Null,
        "release_notes": "",
    }))
}
