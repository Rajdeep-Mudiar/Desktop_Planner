use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use chrono::Utc;
use rand::RngCore;
use rusqlite::{params, types::ValueRef, Connection};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{HashMap, HashSet};
use std::net::UdpSocket;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::watch;

use crate::database::{get_setting, now_iso, set_setting_kv};
use crate::error::{AppError, AppResult};
use crate::security::{decrypt_text, encrypt_text};

pub const SYNC_PORT: u16 = 47821;
const MAX_HTTP_BODY: usize = 64 * 1024 * 1024; // 64 MB max snapshot

/// Ordered parents -> children so foreign keys stay naturally consistent.
pub const SYNC_TABLES: &[&str] = &[
    "tags",
    "goals",
    "goal_milestones",
    "projects",
    "project_tasks",
    "event_recurrences",
    "calendar_events",
    "skills",
    "learning_roadmaps",
    "courses",
    "learning_sessions",
    "tasks",
    "task_subtasks",
    "task_tags",
    "habits",
    "habit_schedules",
    "habit_logs",
    "journal_entries",
    "mood_logs",
    "water_logs",
    "sleep_logs",
    "exercise_logs",
    "weight_logs",
    "health_metrics",
    "health_metric_logs",
    "financial_accounts",
    "transactions",
    "budgets",
    "savings_goals",
    "note_folders",
    "notes",
    "note_tags",
    "note_links",
    "academic_subjects",
    "assignments",
    "attendance_records",
    "focus_sessions",
    "user_rewards",
    "xp_events",
    "ai_conversations",
    "ai_messages",
    "ai_memory",
    "dashboard_layouts",
];

/// Non-device-specific user settings safe to sync across Desktop & Mobile.
pub const SYNC_SETTING_KEYS: &[&str] = &[
    "user_name",
    "profile_avatar",
    "currency_symbol",
    "daily_water_target_ml",
    "daily_focus_target_min",
    "theme_accent",
    "font_scale",
    "gamification_enabled",
    "reduced_motion",
    "animations_enabled",
    "finance_subscriptions_json",
    "academics_grades_json",
    "ritual_morning_last_date",
    "ritual_evening_last_date",
    "habit_freezes_json",
    "ext_flashcards_json",
    "ext_recurring_rules_json",
    "ext_templates_json",
    "ext_exams_json",
    "ext_reading_json",
    "ext_decisions_json",
    "ext_workouts_json",
    "ext_wishlist_json",
    "ext_people_json",
    "ext_brag_json",
    "ext_jobs_json",
    "ext_dsa_json",
    "ext_ideas_json",
    "ext_splits_json",
    "ext_vault_docs_json",
    "ext_trips_json",
    "ext_vision_pins_json",
    "ext_countdowns_json",
    "ext_meals_json",
    "ext_groceries_json",
    "ext_snippets_json",
    "ext_quit_habits_json",
    "ext_routines_json",
    "ext_sidebar_config_json",
    "ext_life_mode",
    "ext_backup_schedule_json",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncRow {
    pub id: String,
    pub ts: String,
    pub data: Map<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncTombstone {
    pub table_name: String,
    pub record_id: String,
    pub deleted_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncSetting {
    pub key: String,
    pub value: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SyncSnapshot {
    pub device_name: String,
    pub exported_at: String,
    pub tables: HashMap<String, Vec<SyncRow>>,
    pub tombstones: Vec<SyncTombstone>,
    pub settings: Vec<SyncSetting>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SyncStats {
    pub sent_rows: usize,
    pub received_rows: usize,
    pub applied_rows: usize,
    pub deleted_rows: usize,
    pub synced_at: String,
    pub peer_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncEnvelope {
    pub nonce: String,
    pub ciphertext: String,
}

#[derive(Default)]
pub struct SyncRuntimeInner {
    pub server_running: bool,
    pub port: u16,
    pub pairing_code: String,
    pub shutdown_tx: Option<watch::Sender<bool>>,
    pub last_sync_at: Option<String>,
    pub last_error: Option<String>,
}

#[derive(Clone, Default)]
pub struct SyncRuntime(pub Arc<Mutex<SyncRuntimeInner>>);

pub fn sync_timestamp_now() -> String {
    Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

pub fn generate_pairing_code() -> String {
    let mut b = [0u8; 4];
    rand::thread_rng().fill_bytes(&mut b);
    let n = u32::from_le_bytes(b) % 1_000_000;
    format!("{:06}", n)
}

pub fn generate_sync_secret() -> [u8; 32] {
    let mut key = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut key);
    key
}

pub fn local_lan_ips() -> Vec<String> {
    let mut ips = Vec::new();
    for probe in ["192.168.1.1:80", "10.0.0.1:80", "8.8.8.8:80"] {
        if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
            if sock.connect(probe).is_ok() {
                if let Ok(addr) = sock.local_addr() {
                    let ip = addr.ip().to_string();
                    if !ip.starts_with("127.") && !ips.contains(&ip) {
                        ips.push(ip);
                    }
                }
            }
        }
    }
    ips
}

pub fn encrypt_envelope(key: &[u8; 32], snapshot: &SyncSnapshot) -> AppResult<SyncEnvelope> {
    let cipher = Aes256Gcm::new(key.into());
    let mut nonce_bytes = [0u8; 12];
    rand::thread_rng().fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);
    let plain = serde_json::to_vec(snapshot)?;
    let ct = cipher
        .encrypt(nonce, plain.as_slice())
        .map_err(|_| AppError::Security("Sync encryption failed".into()))?;
    Ok(SyncEnvelope {
        nonce: B64.encode(nonce_bytes),
        ciphertext: B64.encode(ct),
    })
}

pub fn decrypt_envelope(key: &[u8; 32], env: &SyncEnvelope) -> AppResult<SyncSnapshot> {
    let cipher = Aes256Gcm::new(key.into());
    let nonce_bytes = B64
        .decode(&env.nonce)
        .map_err(|_| AppError::Security("Invalid sync nonce".into()))?;
    if nonce_bytes.len() != 12 {
        return Err(AppError::Security("Invalid sync nonce length".into()));
    }
    let ct = B64
        .decode(&env.ciphertext)
        .map_err(|_| AppError::Security("Invalid sync payload".into()))?;
    let plain = cipher
        .decrypt(Nonce::from_slice(&nonce_bytes), ct.as_slice())
        .map_err(|_| AppError::Security("Sync decryption failed — check pairing".into()))?;
    Ok(serde_json::from_slice(&plain)?)
}

pub fn install_sync_triggers(conn: &Connection) -> AppResult<()> {
    let exists: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='sync_meta'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if exists == 0 {
        return Ok(());
    }
    for table in SYNC_TABLES {
        let t_exists: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?1",
                params![table],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if t_exists == 0 {
            continue;
        }
        // RFC3339 millisecond UTC timestamp expression in pure SQLite
        let ts_expr = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
        let guard = "(SELECT value FROM sync_meta WHERE key = 'applying_remote') = '0'";
        let sql = format!(
            "
            CREATE TRIGGER IF NOT EXISTS sync_ai_{t} AFTER INSERT ON {t}
            WHEN {guard}
            BEGIN
              INSERT OR REPLACE INTO sync_versions (table_name, record_id, updated_at) VALUES ('{t}', NEW.id, {ts});
              DELETE FROM sync_tombstones WHERE table_name = '{t}' AND record_id = NEW.id;
            END;
            CREATE TRIGGER IF NOT EXISTS sync_au_{t} AFTER UPDATE ON {t}
            WHEN {guard}
            BEGIN
              INSERT OR REPLACE INTO sync_versions (table_name, record_id, updated_at) VALUES ('{t}', NEW.id, {ts});
            END;
            CREATE TRIGGER IF NOT EXISTS sync_ad_{t} AFTER DELETE ON {t}
            WHEN {guard}
            BEGIN
              INSERT OR REPLACE INTO sync_tombstones (table_name, record_id, deleted_at) VALUES ('{t}', OLD.id, {ts});
              DELETE FROM sync_versions WHERE table_name = '{t}' AND record_id = OLD.id;
            END;
            ",
            t = table,
            guard = guard,
            ts = ts_expr
        );
        conn.execute_batch(&sql)?;
    }
    Ok(())
}

fn table_columns(conn: &Connection, table: &str) -> Vec<String> {
    let mut stmt = match conn.prepare(&format!("PRAGMA table_info({table})")) {
        Ok(s) => s,
        Err(_) => return vec![],
    };
    stmt.query_map([], |r| r.get::<_, String>(1))
        .ok()
        .map(|it| it.filter_map(|x| x.ok()).collect())
        .unwrap_or_default()
}

fn sql_val_to_json(v: ValueRef<'_>) -> Value {
    match v {
        ValueRef::Null => Value::Null,
        ValueRef::Integer(i) => json!(i),
        ValueRef::Real(f) => json!(f),
        ValueRef::Text(bytes) => Value::String(String::from_utf8_lossy(bytes).to_string()),
        ValueRef::Blob(bytes) => Value::String(B64.encode(bytes)),
    }
}

fn json_to_rusqlite(v: &Value) -> rusqlite::types::Value {
    match v {
        Value::Null => rusqlite::types::Value::Null,
        Value::Bool(b) => rusqlite::types::Value::Integer(if *b { 1 } else { 0 }),
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                rusqlite::types::Value::Integer(i)
            } else {
                rusqlite::types::Value::Real(n.as_f64().unwrap_or(0.0))
            }
        }
        Value::String(s) => rusqlite::types::Value::Text(s.clone()),
        other => rusqlite::types::Value::Text(other.to_string()),
    }
}

pub fn load_sync_secret(conn: &Connection, master_key: &[u8; 32]) -> Option<[u8; 32]> {
    let enc = get_setting(conn, "sync_shared_secret_enc", "");
    if enc.is_empty() {
        return None;
    }
    let b64 = decrypt_text(master_key, &enc).ok()?;
    let bytes = B64.decode(b64.trim()).ok()?;
    if bytes.len() != 32 {
        return None;
    }
    let mut arr = [0u8; 32];
    arr.copy_from_slice(&bytes);
    Some(arr)
}

pub fn save_sync_secret(conn: &Connection, master_key: &[u8; 32], secret: &[u8; 32]) -> AppResult<()> {
    let b64 = B64.encode(secret);
    let enc = encrypt_text(master_key, &b64)?;
    set_setting_kv(conn, "sync_shared_secret_enc", &enc)?;
    Ok(())
}

pub fn export_snapshot(
    conn: &Connection,
    master_key: &[u8; 32],
    device_name: &str,
) -> AppResult<SyncSnapshot> {
    let mut tables_map: HashMap<String, Vec<SyncRow>> = HashMap::new();

    // Load achievement id -> code lookup so user_rewards sync cleanly across devices
    let mut ach_id_to_code: HashMap<String, String> = HashMap::new();
    if let Ok(mut stmt) = conn.prepare("SELECT id, code FROM achievements") {
        if let Ok(rows) = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))) {
            for item in rows.flatten() {
                ach_id_to_code.insert(item.0, item.1);
            }
        }
    }

    // Load sync_versions lookup
    let mut versions: HashMap<(String, String), String> = HashMap::new();
    if let Ok(mut stmt) = conn.prepare("SELECT table_name, record_id, updated_at FROM sync_versions") {
        if let Ok(rows) = stmt.query_map([], |r| {
            Ok((
                (r.get::<_, String>(0)?, r.get::<_, String>(1)?),
                r.get::<_, String>(2)?,
            ))
        }) {
            for item in rows.flatten() {
                versions.insert(item.0, item.1);
            }
        }
    }

    for table in SYNC_TABLES {
        let cols = table_columns(conn, table);
        if cols.is_empty() || !cols.iter().any(|c| c == "id") {
            continue;
        }
        let sql = format!("SELECT {} FROM {table}", cols.join(", "));
        let mut stmt = conn.prepare(&sql)?;
        let rows: Vec<SyncRow> = stmt
            .query_map([], |r| {
                let mut map = Map::new();
                for (i, col) in cols.iter().enumerate() {
                    let val = sql_val_to_json(r.get_ref(i)?);
                    map.insert(col.clone(), val);
                }
                Ok(map)
            })?
            .filter_map(|x| x.ok())
            .filter_map(|mut data| {
                let id = data.get("id")?.as_str()?.to_string();

                // Decrypt journal content_enc into transient content_plain inside encrypted transport envelope
                if *table == "journal_entries" {
                    if let Some(enc) = data.get("content_enc").and_then(|v| v.as_str()) {
                        let plain = if enc.is_empty() {
                            String::new()
                        } else {
                            decrypt_text(master_key, enc).unwrap_or_default()
                        };
                        data.insert("__content_plain".into(), Value::String(plain));
                    }
                    data.remove("content_enc");
                }

                // Map user_rewards.achievement_id -> __achievement_code
                if *table == "user_rewards" {
                    if let Some(aid) = data.get("achievement_id").and_then(|v| v.as_str()) {
                        if let Some(code) = ach_id_to_code.get(aid) {
                            data.insert("__achievement_code".into(), Value::String(code.clone()));
                        } else {
                            return None;
                        }
                    }
                }

                let ts = versions
                    .get(&((*table).to_string(), id.clone()))
                    .cloned()
                    .or_else(|| data.get("updated_at").and_then(|v| v.as_str()).map(|s| s.to_string()))
                    .or_else(|| data.get("created_at").and_then(|v| v.as_str()).map(|s| s.to_string()))
                    .or_else(|| data.get("unlocked_at").and_then(|v| v.as_str()).map(|s| s.to_string()))
                    .unwrap_or_else(|| "1970-01-01T00:00:00.000Z".into());

                Some(SyncRow { id, ts, data })
            })
            .collect();

        if !rows.is_empty() {
            tables_map.insert((*table).to_string(), rows);
        }
    }

    let tombstones: Vec<SyncTombstone> = conn
        .prepare("SELECT table_name, record_id, deleted_at FROM sync_tombstones")?
        .query_map([], |r| {
            Ok(SyncTombstone {
                table_name: r.get(0)?,
                record_id: r.get(1)?,
                deleted_at: r.get(2)?,
            })
        })?
        .filter_map(|x| x.ok())
        .collect();

    let mut settings = Vec::new();
    for key in SYNC_SETTING_KEYS {
        if let Ok((val, upd)) = conn.query_row(
            "SELECT value, updated_at FROM app_settings WHERE key = ?1",
            params![key],
            |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
        ) {
            settings.push(SyncSetting {
                key: (*key).to_string(),
                value: val,
                updated_at: upd,
            });
        }
    }

    Ok(SyncSnapshot {
        device_name: device_name.to_string(),
        exported_at: sync_timestamp_now(),
        tables: tables_map,
        tombstones,
        settings,
    })
}

pub fn count_snapshot_rows(snap: &SyncSnapshot) -> usize {
    snap.tables.values().map(|v| v.len()).sum()
}

pub fn merge_snapshot(
    conn: &Connection,
    master_key: &[u8; 32],
    incoming: &SyncSnapshot,
) -> AppResult<SyncStats> {
    let received_rows = count_snapshot_rows(incoming);
    let mut applied_rows = 0usize;
    let mut deleted_rows = 0usize;

    let allowed_tables: HashSet<&str> = SYNC_TABLES.iter().copied().collect();
    let allowed_settings: HashSet<&str> = SYNC_SETTING_KEYS.iter().copied().collect();

    // Load local achievement code -> id lookup
    let mut ach_code_to_id: HashMap<String, String> = HashMap::new();
    if let Ok(mut stmt) = conn.prepare("SELECT code, id FROM achievements") {
        if let Ok(rows) = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))) {
            for item in rows.flatten() {
                ach_code_to_id.insert(item.0, item.1);
            }
        }
    }

    conn.execute_batch("PRAGMA foreign_keys = OFF; UPDATE sync_meta SET value = '1' WHERE key = 'applying_remote'; BEGIN IMMEDIATE;")?;

    let result = (|| -> AppResult<()> {
        // Load local versions & tombstones
        let mut local_versions: HashMap<(String, String), String> = HashMap::new();
        {
            let mut stmt = conn.prepare("SELECT table_name, record_id, updated_at FROM sync_versions")?;
            let rows = stmt.query_map([], |r| {
                Ok(((r.get::<_, String>(0)?, r.get::<_, String>(1)?), r.get::<_, String>(2)?))
            })?;
            for item in rows.flatten() {
                local_versions.insert(item.0, item.1);
            }
        }

        let mut local_tombstones: HashMap<(String, String), String> = HashMap::new();
        {
            let mut stmt = conn.prepare("SELECT table_name, record_id, deleted_at FROM sync_tombstones")?;
            let rows = stmt.query_map([], |r| {
                Ok(((r.get::<_, String>(0)?, r.get::<_, String>(1)?), r.get::<_, String>(2)?))
            })?;
            for item in rows.flatten() {
                local_tombstones.insert(item.0, item.1);
            }
        }

        // 1. Apply incoming tombstones
        for tomb in &incoming.tombstones {
            if !allowed_tables.contains(tomb.table_name.as_str()) {
                continue;
            }
            let key = (tomb.table_name.clone(), tomb.record_id.clone());
            let local_del = local_tombstones.get(&key).cloned().unwrap_or_default();
            if tomb.deleted_at > local_del {
                let local_ver = local_versions.get(&key).cloned().unwrap_or_default();
                conn.execute(
                    "INSERT OR REPLACE INTO sync_tombstones (table_name, record_id, deleted_at) VALUES (?1, ?2, ?3)",
                    params![tomb.table_name, tomb.record_id, tomb.deleted_at],
                )?;
                local_tombstones.insert(key.clone(), tomb.deleted_at.clone());
                if tomb.deleted_at >= local_ver {
                    let del_sql = format!("DELETE FROM {} WHERE id = ?1", tomb.table_name);
                    if let Ok(changed) = conn.execute(&del_sql, params![tomb.record_id]) {
                        if changed > 0 {
                            deleted_rows += 1;
                        }
                    }
                    conn.execute(
                        "DELETE FROM sync_versions WHERE table_name = ?1 AND record_id = ?2",
                        params![tomb.table_name, tomb.record_id],
                    )?;
                    local_versions.remove(&key);
                }
            }
        }

        // 2. Merge table rows in FK-safe order
        for table in SYNC_TABLES {
            let Some(rows) = incoming.tables.get(*table) else {
                continue;
            };
            let local_cols = table_columns(conn, table);
            if local_cols.is_empty() {
                continue;
            }
            let col_set: HashSet<&str> = local_cols.iter().map(|s| s.as_str()).collect();

            for row in rows {
                let key = ((*table).to_string(), row.id.clone());

                // Skip if deleted by a newer or equal tombstone
                if let Some(del_ts) = local_tombstones.get(&key) {
                    if del_ts >= &row.ts {
                        continue;
                    }
                }

                // Check whether local row exists and its version timestamp
                let exists_local: bool = conn
                    .query_row(
                        &format!("SELECT 1 FROM {table} WHERE id = ?1"),
                        params![row.id],
                        |_| Ok(true),
                    )
                    .unwrap_or(false);

                let local_ts = local_versions
                    .get(&key)
                    .cloned()
                    .or_else(|| {
                        if exists_local && col_set.contains("updated_at") {
                            conn.query_row(
                                &format!("SELECT updated_at FROM {table} WHERE id = ?1"),
                                params![row.id],
                                |r| r.get::<_, String>(0),
                            )
                            .ok()
                        } else {
                            None
                        }
                    });

                let should_apply = match &local_ts {
                    None => !exists_local,
                    Some(lts) => row.ts > *lts,
                };
                if !should_apply {
                    continue;
                }

                let mut data = row.data.clone();

                // Re-encrypt journal content with local master key
                if *table == "journal_entries" {
                    let plain = data
                        .remove("__content_plain")
                        .and_then(|v| v.as_str().map(|s| s.to_string()))
                        .unwrap_or_default();
                    let re_enc = encrypt_text(master_key, &plain)?;
                    data.insert("content_enc".into(), Value::String(re_enc));
                }

                // Remap user_rewards.achievement_id using __achievement_code
                if *table == "user_rewards" {
                    if let Some(code) = data.remove("__achievement_code").and_then(|v| v.as_str().map(|s| s.to_string())) {
                        if let Some(local_ach_id) = ach_code_to_id.get(&code) {
                            data.insert("achievement_id".into(), Value::String(local_ach_id.clone()));
                        } else {
                            continue;
                        }
                    }
                }

                // Build INSERT OR REPLACE using intersection of incoming keys & local columns
                let mut insert_cols = Vec::new();
                let mut insert_vals: Vec<rusqlite::types::Value> = Vec::new();
                for col in &local_cols {
                    if let Some(val) = data.get(col) {
                        insert_cols.push(col.as_str());
                        insert_vals.push(json_to_rusqlite(val));
                    }
                }
                if insert_cols.is_empty() {
                    continue;
                }
                let placeholders: Vec<String> = (1..=insert_cols.len()).map(|i| format!("?{i}")).collect();
                let sql = format!(
                    "INSERT OR REPLACE INTO {table} ({}) VALUES ({})",
                    insert_cols.join(", "),
                    placeholders.join(", ")
                );
                let _ = conn.execute(&sql, rusqlite::params_from_iter(insert_vals.iter()))?;
                conn.execute(
                    "INSERT OR REPLACE INTO sync_versions (table_name, record_id, updated_at) VALUES (?1, ?2, ?3)",
                    params![*table, row.id, row.ts],
                )?;
                conn.execute(
                    "DELETE FROM sync_tombstones WHERE table_name = ?1 AND record_id = ?2",
                    params![*table, row.id],
                )?;
                applied_rows += 1;
            }
        }

        // 3. Merge safe app_settings keys
        for setting in &incoming.settings {
            if !allowed_settings.contains(setting.key.as_str()) {
                continue;
            }
            let local_upd: Option<String> = conn
                .query_row(
                    "SELECT updated_at FROM app_settings WHERE key = ?1",
                    params![setting.key],
                    |r| r.get(0),
                )
                .ok();
            let apply = match local_upd {
                None => true,
                Some(lu) => setting.updated_at > lu,
            };
            if apply {
                conn.execute(
                    "INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES (?1, ?2, ?3)",
                    params![setting.key, setting.value, setting.updated_at],
                )?;
            }
        }

        Ok(())
    })();

    match result {
        Ok(()) => {
            let _ = conn.execute_batch(
                "COMMIT; UPDATE sync_meta SET value = '0' WHERE key = 'applying_remote'; PRAGMA foreign_keys = ON;",
            );
            Ok(SyncStats {
                sent_rows: 0,
                received_rows,
                applied_rows,
                deleted_rows,
                synced_at: sync_timestamp_now(),
                peer_name: incoming.device_name.clone(),
            })
        }
        Err(e) => {
            let _ = conn.execute_batch(
                "ROLLBACK; UPDATE sync_meta SET value = '0' WHERE key = 'applying_remote'; PRAGMA foreign_keys = ON;",
            );
            Err(e)
        }
    }
}

// ---------------- LIGHTWEIGHT LAN HTTP/1.1 SYNC SERVER ----------------

async fn read_http_request(stream: &mut TcpStream) -> Option<(String, String, Vec<u8>)> {
    let mut buf = Vec::with_capacity(4096);
    let mut chunk = [0u8; 4096];
    let header_end;
    loop {
        let n = stream.read(&mut chunk).await.ok()?;
        if n == 0 {
            return None;
        }
        buf.extend_from_slice(&chunk[..n]);
        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            header_end = pos + 4;
            break;
        }
        if buf.len() > 64 * 1024 {
            return None;
        }
    }
    let header_str = String::from_utf8_lossy(&buf[..header_end]).to_string();
    let mut lines = header_str.lines();
    let req_line = lines.next()?;
    let mut parts = req_line.split_whitespace();
    let method = parts.next()?.to_string();
    let path = parts.next()?.to_string();

    let mut content_len: usize = 0;
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case("content-length") {
                content_len = v.trim().parse().unwrap_or(0);
            }
        }
    }
    if content_len > MAX_HTTP_BODY {
        return None;
    }

    let mut body = buf[header_end..].to_vec();
    while body.len() < content_len {
        let n = stream.read(&mut chunk).await.ok()?;
        if n == 0 {
            break;
        }
        body.extend_from_slice(&chunk[..n]);
    }
    body.truncate(content_len);
    Some((method, path, body))
}

async fn write_json_response(stream: &mut TcpStream, status: &str, value: &Value) {
    let body = serde_json::to_vec(value).unwrap_or_else(|_| b"{}".to_vec());
    let head = format!(
        "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\nAccess-Control-Allow-Origin: *\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(head.as_bytes()).await;
    let _ = stream.write_all(&body).await;
    let _ = stream.flush().await;
}

pub async fn run_sync_server(
    app: AppHandle,
    db_state_conn: Arc<Mutex<Connection>>,
    master_key: [u8; 32],
    runtime: SyncRuntime,
    port: u16,
    mut shutdown_rx: watch::Receiver<bool>,
) {
    let listener = match TcpListener::bind(("0.0.0.0", port)).await {
        Ok(l) => l,
        Err(e) => {
            if let Ok(mut rt) = runtime.0.lock() {
                rt.server_running = false;
                rt.last_error = Some(format!("Port {port} unavailable: {e}"));
            }
            return;
        }
    };

    if let Ok(mut rt) = runtime.0.lock() {
        rt.server_running = true;
        rt.port = port;
        rt.last_error = None;
    }

    loop {
        tokio::select! {
            _ = shutdown_rx.changed() => {
                if *shutdown_rx.borrow() {
                    break;
                }
            }
            accept_res = listener.accept() => {
                let (mut stream, _addr) = match accept_res {
                    Ok(pair) => pair,
                    Err(_) => continue,
                };
                let conn_arc = db_state_conn.clone();
                let rt = runtime.clone();
                let app_handle = app.clone();
                tokio::spawn(async move {
                    let Some((method, path, body)) = read_http_request(&mut stream).await else {
                        return;
                    };
                    if method == "GET" && path == "/sync/ping" {
                        let (device_name, paired) = {
                            let c = conn_arc.lock().ok();
                            let name = c.as_ref().map(|x| get_setting(x, "sync_device_name", "LIFE OS Desktop")).unwrap_or_else(|| "LIFE OS Desktop".into());
                            let has_secret = c.as_ref().map(|x| load_sync_secret(x, &master_key).is_some()).unwrap_or(false);
                            (name, has_secret)
                        };
                        write_json_response(&mut stream, "200 OK", &json!({
                            "ok": true,
                            "app": "LIFE OS",
                            "device_name": device_name,
                            "paired": paired,
                        })).await;
                        return;
                    }

                    if method == "POST" && path == "/sync/pair" {
                        let req: Value = match serde_json::from_slice(&body) {
                            Ok(v) => v,
                            Err(_) => {
                                write_json_response(&mut stream, "400 Bad Request", &json!({ "ok": false, "error": "Invalid JSON" })).await;
                                return;
                            }
                        };
                        let code = req.get("code").and_then(|v| v.as_str()).unwrap_or("").trim().replace(' ', "");
                        let peer_name = req.get("device_name").and_then(|v| v.as_str()).unwrap_or("Mobile Device").to_string();
                        let valid = {
                            rt.0.lock().map(|g| !g.pairing_code.is_empty() && g.pairing_code == code).unwrap_or(false)
                        };
                        if !valid {
                            tokio::time::sleep(std::time::Duration::from_millis(300)).await;
                            write_json_response(&mut stream, "403 Forbidden", &json!({ "ok": false, "error": "Invalid pairing code" })).await;
                            return;
                        }
                        let secret = generate_sync_secret();
                        let desktop_name_res: Result<String, &str> = (|| {
                            let c = conn_arc.lock().map_err(|_| "DB busy")?;
                            let _ = save_sync_secret(&c, &master_key, &secret);
                            let _ = set_setting_kv(&c, "sync_peer_name", &peer_name);
                            Ok(get_setting(&c, "sync_device_name", "LIFE OS Desktop"))
                        })();
                        let desktop_name = match desktop_name_res {
                            Ok(n) => n,
                            Err(msg) => {
                                write_json_response(&mut stream, "500 Internal Server Error", &json!({ "ok": false, "error": msg })).await;
                                return;
                            }
                        };
                        if let Ok(mut g) = rt.0.lock() {
                            g.pairing_code = generate_pairing_code();
                            g.last_sync_at = Some(now_iso());
                        }
                        let _ = app_handle.emit("sync-paired", json!({ "peer_name": peer_name }));
                        write_json_response(&mut stream, "200 OK", &json!({
                            "ok": true,
                            "secret": B64.encode(secret),
                            "device_name": desktop_name,
                        })).await;
                        return;
                    }

                    if method == "POST" && path == "/sync/exchange" {
                        let env: SyncEnvelope = match serde_json::from_slice(&body) {
                            Ok(v) => v,
                            Err(_) => {
                                write_json_response(&mut stream, "400 Bad Request", &json!({ "ok": false, "error": "Invalid envelope" })).await;
                                return;
                            }
                        };
                        let secret_opt = {
                            conn_arc.lock().ok().and_then(|c| load_sync_secret(&c, &master_key))
                        };
                        let Some(secret) = secret_opt else {
                            write_json_response(&mut stream, "401 Unauthorized", &json!({ "ok": false, "error": "Desktop not paired" })).await;
                            return;
                        };
                        let incoming = match decrypt_envelope(&secret, &env) {
                            Ok(s) => s,
                            Err(e) => {
                                write_json_response(&mut stream, "403 Forbidden", &json!({ "ok": false, "error": e.to_string() })).await;
                                return;
                            }
                        };
                        let exchange_res: Result<(SyncEnvelope, SyncStats), String> = (|| {
                            let c = conn_arc.lock().map_err(|_| "DB busy".to_string())?;
                            let mut st = merge_snapshot(&c, &master_key, &incoming).map_err(|e| e.to_string())?;
                            let desktop_name = get_setting(&c, "sync_device_name", "LIFE OS Desktop");
                            let snap = export_snapshot(&c, &master_key, &desktop_name).map_err(|e| e.to_string())?;
                            st.sent_rows = count_snapshot_rows(&snap);
                            let _ = set_setting_kv(&c, "sync_last_at", &st.synced_at);
                            let _ = set_setting_kv(&c, "sync_peer_name", &incoming.device_name);
                            let out_env = encrypt_envelope(&secret, &snap).map_err(|e| e.to_string())?;
                            Ok((out_env, st))
                        })();
                        let (out_env, stats) = match exchange_res {
                            Ok(pair) => pair,
                            Err(msg) => {
                                write_json_response(&mut stream, "500 Internal Server Error", &json!({ "ok": false, "error": msg })).await;
                                return;
                            }
                        };
                        if let Ok(mut g) = rt.0.lock() {
                            g.last_sync_at = Some(stats.synced_at.clone());
                            g.last_error = None;
                        }
                        let _ = app_handle.emit("sync-completed", &stats);
                        write_json_response(&mut stream, "200 OK", &json!({ "ok": true, "envelope": out_env })).await;
                        return;
                    }

                    write_json_response(&mut stream, "404 Not Found", &json!({ "ok": false, "error": "Not found" })).await;
                });
            }
        }
    }

    if let Ok(mut rt) = runtime.0.lock() {
        rt.server_running = false;
    }
}

// ---------------- CLIENT HELPERS (Mobile -> Desktop over Wi-Fi) ----------------

pub fn normalize_peer_url(raw: &str) -> String {
    let mut trimmed = raw.trim().trim_end_matches('/').replace(' ', "");
    // Gracefully fix common mobile keyboard typo: "192.168.31.83.47821" -> "192.168.31.83:47821"
    if !trimmed.contains(':') {
        let bare = trimmed
            .strip_prefix("http://")
            .or_else(|| trimmed.strip_prefix("https://"))
            .unwrap_or(&trimmed);
        let octets: Vec<&str> = bare.split('.').collect();
        if octets.len() == 5 && octets.iter().all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_digit())) {
            let prefix = if trimmed.starts_with("https://") { "https://" } else { "http://" };
            trimmed = format!("{prefix}{}.{}.{}.{}:{}", octets[0], octets[1], octets[2], octets[3], octets[4]);
        }
    }
    let with_scheme = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed
    } else {
        format!("http://{trimmed}")
    };
    if let Ok(u) = url::Url::parse(&with_scheme) {
        if u.port().is_none() {
            let mut u2 = u;
            let _ = u2.set_port(Some(SYNC_PORT));
            return u2.to_string().trim_end_matches('/').to_string();
        }
    }
    with_scheme
}

pub async fn client_pair(peer_url: &str, code: &str, device_name: &str) -> AppResult<([u8; 32], String)> {
    let base = normalize_peer_url(peer_url);
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| AppError::Network(e.to_string()))?;
    let resp = client
        .post(format!("{base}/sync/pair"))
        .json(&json!({ "code": code.trim().replace(' ', ""), "device_name": device_name }))
        .send()
        .await
        .map_err(|e| AppError::Network(format!("Could not reach desktop at {base}: {e}")))?;
    let body: Value = resp
        .json()
        .await
        .map_err(|e| AppError::Network(format!("Invalid response from desktop: {e}")))?;
    if !body.get("ok").and_then(|v| v.as_bool()).unwrap_or(false) {
        let msg = body.get("error").and_then(|v| v.as_str()).unwrap_or("Pairing failed");
        return Err(AppError::Validation(msg.to_string()));
    }
    let secret_b64 = body.get("secret").and_then(|v| v.as_str()).ok_or_else(|| AppError::Network("Missing sync secret".into()))?;
    let bytes = B64.decode(secret_b64).map_err(|_| AppError::Security("Invalid sync secret".into()))?;
    if bytes.len() != 32 {
        return Err(AppError::Security("Invalid sync secret length".into()));
    }
    let mut secret = [0u8; 32];
    secret.copy_from_slice(&bytes);
    let desktop_name = body.get("device_name").and_then(|v| v.as_str()).unwrap_or("LIFE OS Desktop").to_string();
    Ok((secret, desktop_name))
}

pub async fn client_exchange(
    peer_url: &str,
    secret: &[u8; 32],
    outbound: &SyncSnapshot,
) -> AppResult<SyncSnapshot> {
    let base = normalize_peer_url(peer_url);
    let env = encrypt_envelope(secret, outbound)?;
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(25))
        .build()
        .map_err(|e| AppError::Network(e.to_string()))?;
    let resp = client
        .post(format!("{base}/sync/exchange"))
        .json(&env)
        .send()
        .await
        .map_err(|e| AppError::Network(format!("Could not reach desktop at {base}: {e}")))?;
    let body: Value = resp
        .json()
        .await
        .map_err(|e| AppError::Network(format!("Invalid sync response: {e}")))?;
    if !body.get("ok").and_then(|v| v.as_bool()).unwrap_or(false) {
        let msg = body.get("error").and_then(|v| v.as_str()).unwrap_or("Sync rejected");
        return Err(AppError::Network(msg.to_string()));
    }
    let env_val = body.get("envelope").ok_or_else(|| AppError::Network("Missing sync envelope".into()))?;
    let incoming_env: SyncEnvelope = serde_json::from_value(env_val.clone())?;
    decrypt_envelope(secret, &incoming_env)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::run_migrations;

    fn fresh_db() -> (Connection, [u8; 32]) {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        run_migrations(&conn).unwrap();
        install_sync_triggers(&conn).unwrap();
        let mut key = [0u8; 32];
        rand::thread_rng().fill_bytes(&mut key);
        (conn, key)
    }

    #[test]
    fn test_sync_merge_lww_tombstones_and_journal_reencrypt() {
        let (desktop, d_key) = fresh_db();
        let (mobile, m_key) = fresh_db();

        // Create a task + subtask + encrypted journal entry on Desktop
        desktop
            .execute(
                "INSERT INTO tasks (id, title, status, priority, category, created_at, updated_at)
                 VALUES ('t1', 'Study TOC', 'todo', 'high', 'GATE', '2026-12-31T01:00:00.000Z', '2026-12-31T01:00:00.000Z')",
                [],
            )
            .unwrap();
        desktop
            .execute(
                "INSERT INTO task_subtasks (id, task_id, title, completed, sort_order, estimated_minutes)
                 VALUES ('s1', 't1', 'Lecture 1', 0, 0, 30)",
                [],
            )
            .unwrap();
        let j_enc = encrypt_text(&d_key, "My private reflection").unwrap();
        desktop
            .execute(
                "INSERT INTO journal_entries (id, entry_date, entry_type, title, content_enc, created_at, updated_at)
                 VALUES ('j1', '2026-12-31', 'daily', 'Day 1', ?1, '2026-12-31T01:00:00.000Z', '2026-12-31T01:00:00.000Z')",
                params![j_enc],
            )
            .unwrap();

        // Round-trip encrypt envelope with shared pairing key
        let shared = generate_sync_secret();
        let d_snap = export_snapshot(&desktop, &d_key, "Desktop").unwrap();
        let wire = encrypt_envelope(&shared, &d_snap).unwrap();
        let recv_on_mobile = decrypt_envelope(&shared, &wire).unwrap();

        let st = merge_snapshot(&mobile, &m_key, &recv_on_mobile).unwrap();
        assert!(st.applied_rows >= 3);

        // Mobile reads task & subtask and decrypts journal using Mobile's OWN master key!
        let m_title: String = mobile.query_row("SELECT title FROM tasks WHERE id='t1'", [], |r| r.get(0)).unwrap();
        assert_eq!(m_title, "Study TOC");
        let m_est: i64 = mobile.query_row("SELECT estimated_minutes FROM task_subtasks WHERE id='s1'", [], |r| r.get(0)).unwrap();
        assert_eq!(m_est, 30);
        let m_j_enc: String = mobile.query_row("SELECT content_enc FROM journal_entries WHERE id='j1'", [], |r| r.get(0)).unwrap();
        assert_eq!(decrypt_text(&m_key, &m_j_enc).unwrap(), "My private reflection");

        // Mobile deletes subtask s1 -> tombstone propagates back to Desktop!
        mobile.execute("DELETE FROM task_subtasks WHERE id='s1'", []).unwrap();
        // Force tombstone timestamp strictly newer than Desktop's insert trigger
        mobile
            .execute(
                "UPDATE sync_tombstones SET deleted_at = '2099-01-01T00:00:00.000Z' WHERE table_name='task_subtasks' AND record_id='s1'",
                [],
            )
            .unwrap();
        let m_snap = export_snapshot(&mobile, &m_key, "Mobile").unwrap();
        merge_snapshot(&desktop, &d_key, &m_snap).unwrap();
        let remaining: i64 = desktop
            .query_row("SELECT COUNT(*) FROM task_subtasks WHERE id='s1'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(remaining, 0);
    }
}
