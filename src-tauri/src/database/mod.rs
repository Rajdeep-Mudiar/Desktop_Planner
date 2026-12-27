use chrono::Utc;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::security::load_or_create_master_key;

const MIGRATION_001: &str = include_str!("../../migrations/001_init.sql");
const MIGRATION_002: &str = include_str!("../../migrations/002_api_keys.sql");

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BootstrapConfig {
    pub data_root: String,
}

pub struct AppState {
    pub conn: Mutex<Connection>,
    pub data_root: Mutex<PathBuf>,
    pub master_key: Mutex<[u8; 32]>,
    pub is_locked: Mutex<bool>,
}

fn pointer_file_path() -> AppResult<PathBuf> {
    let base = dirs::config_dir()
        .or_else(dirs::data_local_dir)
        .ok_or_else(|| AppError::Io(std::io::Error::new(std::io::ErrorKind::NotFound, "No OS config dir")))?;
    let dir = base.join("LIFE_OS");
    fs::create_dir_all(&dir)?;
    Ok(dir.join("data_root.json"))
}

pub fn resolve_data_root() -> AppResult<PathBuf> {
    let ptr = pointer_file_path()?;
    if ptr.exists() {
        if let Ok(text) = fs::read_to_string(&ptr) {
            if let Ok(cfg) = serde_json::from_str::<BootstrapConfig>(&text) {
                let p = PathBuf::from(&cfg.data_root);
                if ensure_data_dirs(&p).is_ok() {
                    return Ok(p);
                }
            }
        }
    }

    let preferred = PathBuf::from(r"D:\LIFE_OS_DATA");
    let chosen = if Path::new(r"D:\").exists() && ensure_data_dirs(&preferred).is_ok() {
        preferred
    } else {
        let fallback = dirs::data_local_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("LIFE_OS_DATA");
        ensure_data_dirs(&fallback)?;
        fallback
    };

    let cfg = BootstrapConfig {
        data_root: chosen.to_string_lossy().to_string(),
    };
    let _ = fs::write(&ptr, serde_json::to_string_pretty(&cfg)?);
    Ok(chosen)
}

pub fn save_data_root_pointer(new_root: &Path) -> AppResult<()> {
    let ptr = pointer_file_path()?;
    let cfg = BootstrapConfig {
        data_root: new_root.to_string_lossy().to_string(),
    };
    fs::write(ptr, serde_json::to_string_pretty(&cfg)?)?;
    Ok(())
}

pub fn ensure_data_dirs(root: &Path) -> AppResult<()> {
    for rel in [
        "database",
        "attachments/images",
        "attachments/documents",
        "attachments/journal",
        "attachments/notes",
        "ai/conversations",
        "ai/memory",
        "ai/embeddings",
        "notes",
        "exports",
        "backups",
        "settings",
        "logs",
    ] {
        fs::create_dir_all(root.join(rel))?;
    }
    Ok(())
}

pub fn open_and_init_db(data_root: &Path) -> AppResult<(Connection, [u8; 32])> {
    ensure_data_dirs(data_root)?;
    let key = load_or_create_master_key(&data_root.join("settings"))?;
    let db_path = data_root.join("database").join("lifeos.db");
    let conn = Connection::open(&db_path)?;
    conn.execute_batch(
        "PRAGMA foreign_keys = ON;
         PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA busy_timeout = 5000;",
    )?;
    run_migrations(&conn)?;
    seed_defaults(&conn)?;
    Ok((conn, key))
}

pub fn run_migrations(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);",
    )?;
    let applied: i64 = conn.query_row(
        "SELECT COUNT(*) FROM schema_migrations WHERE version = 1",
        [],
        |r| r.get(0),
    )?;
    if applied == 0 {
        conn.execute_batch(MIGRATION_001)?;
        conn.execute(
            "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (1, ?1)",
            params![now_iso()],
        )?;
    }
    let applied_v2: i64 = conn.query_row(
        "SELECT COUNT(*) FROM schema_migrations WHERE version = 2",
        [],
        |r| r.get(0),
    )?;
    if applied_v2 == 0 {
        conn.execute_batch(MIGRATION_002)?;
        conn.execute(
            "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (2, ?1)",
            params![now_iso()],
        )?;
    }
    Ok(())
}

pub fn seed_defaults(conn: &Connection) -> AppResult<()> {
    let ts = now_iso();
    let default_settings = [
        ("user_name", "Friend"),
        ("planning_year", "2027"),
        ("currency", "INR"),
        ("currency_symbol", "₹"),
        ("date_format", "DD MMM YYYY"),
        ("time_format", "12h"),
        ("daily_water_target_ml", "2500"),
        ("daily_focus_target_min", "120"),
        ("theme_accent", "lavender"),
        ("font_scale", "default"),
        ("animations_enabled", "true"),
        ("reduced_motion", "false"),
        ("sidebar_collapsed", "false"),
        ("gamification_enabled", "true"),
        ("ollama_url", "http://127.0.0.1:11434"),
        ("ai_primary_model", "qwen3:latest"),
        ("ai_coding_model", "qwen2.5-coder:7b"),
        ("ai_vision_model", "minicpm-v:latest"),
        ("ai_fallback_model", "llama3.2:1b"),
        ("ai_embed_model", "nomic-embed-text:latest"),
        ("ai_provider_mode", "ollama"),
        ("ai_access_journal", "false"),
        ("ai_access_finance", "true"),
        ("ai_access_notes", "true"),
        ("ai_memory_enabled", "true"),
        ("journal_encrypt_at_rest", "true"),
        ("notifications_enabled", "true"),
        ("auto_backup_enabled", "false"),
        ("minimize_to_tray", "true"),
        ("auto_check_updates", "true"),
        ("app_lock_hash", ""),
        ("onboarding_done", "true"),
    ];
    for (k, v) in default_settings {
        conn.execute(
            "INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?1, ?2, ?3)",
            params![k, v, ts],
        )?;
    }

    // Default note folders if empty
    let folder_count: i64 = conn.query_row("SELECT COUNT(*) FROM note_folders", [], |r| r.get(0))?;
    if folder_count == 0 {
        let folders = [
            ("Programming", "lavender"),
            ("DSA", "sky"),
            ("Python", "butter"),
            ("JavaScript", "peach"),
            ("AI/ML", "blush"),
            ("Computer Vision", "lavender"),
            ("Web Development", "mint"),
            ("App Development", "sky"),
            ("Academics", "butter"),
            ("Projects", "peach"),
            ("Personal", "mint"),
        ];
        for (i, (name, color)) in folders.iter().enumerate() {
            conn.execute(
                "INSERT INTO note_folders (id, name, color, sort_order, exclude_from_rag, created_at) VALUES (?1, ?2, ?3, ?4, 0, ?5)",
                params![Uuid::new_v4().to_string(), name, color, i as i64, ts],
            )?;
        }
    }

    // Default financial account if empty
    let acct_count: i64 = conn.query_row("SELECT COUNT(*) FROM financial_accounts", [], |r| r.get(0))?;
    if acct_count == 0 {
        conn.execute(
            "INSERT INTO financial_accounts (id, name, account_type, currency, initial_balance_minor, color, is_archived, created_at) VALUES (?1, 'Main Account', 'bank', 'INR', 0, 'mint', 0, ?2)",
            params![Uuid::new_v4().to_string(), ts],
        )?;
    }

    // Default achievements catalog
    let achievements = [
        ("first_task", "First Step", "Complete your very first task.", "productivity", 25, "check-circle", "mint", 1),
        ("task_10", "Momentum Builder", "Complete 10 tasks.", "productivity", 100, "zap", "lavender", 10),
        ("task_50", "Task Master", "Complete 50 tasks.", "productivity", 300, "award", "butter", 50),
        ("habit_streak_7", "Seven-Day Streak", "Maintain any habit for 7 consecutive days.", "habits", 120, "flame", "peach", 7),
        ("habit_streak_30", "Consistency Master", "Maintain any habit for 30 consecutive days.", "habits", 400, "crown", "butter", 30),
        ("goal_created", "Vision Setter", "Create your first goal.", "goals", 30, "compass", "sky", 1),
        ("goal_crusher", "Goal Crusher", "Reach 100% completion on a goal.", "goals", 250, "mountain", "blush", 1),
        ("focus_master", "Focus Master", "Complete 5 focus sessions.", "focus", 150, "timer", "lavender", 5),
        ("first_note", "Knowledge Keeper", "Write your first note.", "knowledge", 25, "book-open", "sky", 1),
        ("first_journal", "Mindful Reflector", "Write your first journal entry.", "wellness", 30, "feather", "blush", 1),
        ("finance_discipline", "Financial Discipline", "Record 10 transactions and stay mindful of spending.", "finance", 120, "wallet", "mint", 10),
    ];
    for (code, title, desc, cat, xp, icon, color, target) in achievements {
        conn.execute(
            "INSERT OR IGNORE INTO achievements (id, code, title, description, category, xp_reward, icon, color, target_value) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![Uuid::new_v4().to_string(), code, title, desc, cat, xp, icon, color, target],
        )?;
    }

    // Default dashboard layout
    let layout_count: i64 = conn.query_row("SELECT COUNT(*) FROM dashboard_layouts", [], |r| r.get(0))?;
    if layout_count == 0 {
        let default_layout = serde_json::json!([
            { "id": "hero", "visible": true, "order": 0 },
            { "id": "kpis", "visible": true, "order": 1 },
            { "id": "tasks", "visible": true, "order": 2 },
            { "id": "calendar", "visible": true, "order": 3 },
            { "id": "goals", "visible": true, "order": 4 },
            { "id": "upcoming", "visible": true, "order": 5 },
            { "id": "habits", "visible": true, "order": 6 },
            { "id": "wellness_finance", "visible": true, "order": 7 },
            { "id": "activity_chart", "visible": true, "order": 8 },
            { "id": "motivation", "visible": true, "order": 9 }
        ]);
        conn.execute(
            "INSERT INTO dashboard_layouts (id, name, layout_json, is_active, updated_at) VALUES (?1, 'Default Layout', ?2, 1, ?3)",
            params![Uuid::new_v4().to_string(), default_layout.to_string(), ts],
        )?;
    }

    Ok(())
}

pub fn now_iso() -> String {
    Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string()
}

pub fn today_iso() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}

pub fn write_audit(
    conn: &Connection,
    actor: &str,
    action: &str,
    entity_type: &str,
    entity_id: Option<&str>,
    details: serde_json::Value,
) {
    let _ = conn.execute(
        "INSERT INTO audit_logs (id, actor, action, entity_type, entity_id, details_json, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            Uuid::new_v4().to_string(),
            actor,
            action,
            entity_type,
            entity_id,
            details.to_string(),
            now_iso()
        ],
    );
}

pub fn get_setting(conn: &Connection, key: &str, fallback: &str) -> String {
    conn.query_row(
        "SELECT value FROM app_settings WHERE key = ?1",
        params![key],
        |r| r.get::<_, String>(0),
    )
    .unwrap_or_else(|_| fallback.to_string())
}

pub fn award_xp_and_check_achievements(
    conn: &Connection,
    source_type: &str,
    source_id: Option<&str>,
    xp: i64,
) {
    if xp > 0 {
        let _ = conn.execute(
            "INSERT INTO xp_events (id, source_type, source_id, xp, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![Uuid::new_v4().to_string(), source_type, source_id, xp, now_iso()],
        );
    }

    let checks: Vec<(&str, i64)> = vec![
        (
            "first_task",
            conn.query_row("SELECT COUNT(*) FROM tasks WHERE status = 'done' AND is_deleted = 0", [], |r| r.get(0)).unwrap_or(0),
        ),
        (
            "task_10",
            conn.query_row("SELECT COUNT(*) FROM tasks WHERE status = 'done' AND is_deleted = 0", [], |r| r.get(0)).unwrap_or(0),
        ),
        (
            "task_50",
            conn.query_row("SELECT COUNT(*) FROM tasks WHERE status = 'done' AND is_deleted = 0", [], |r| r.get(0)).unwrap_or(0),
        ),
        (
            "goal_created",
            conn.query_row("SELECT COUNT(*) FROM goals WHERE is_deleted = 0", [], |r| r.get(0)).unwrap_or(0),
        ),
        (
            "goal_crusher",
            conn.query_row("SELECT COUNT(*) FROM goals WHERE progress >= 100 AND is_deleted = 0", [], |r| r.get(0)).unwrap_or(0),
        ),
        (
            "focus_master",
            conn.query_row("SELECT COUNT(*) FROM focus_sessions WHERE status = 'completed' AND session_type IN ('pomodoro','deep_work')", [], |r| r.get(0)).unwrap_or(0),
        ),
        (
            "first_note",
            conn.query_row("SELECT COUNT(*) FROM notes WHERE is_deleted = 0", [], |r| r.get(0)).unwrap_or(0),
        ),
        (
            "first_journal",
            conn.query_row("SELECT COUNT(*) FROM journal_entries", [], |r| r.get(0)).unwrap_or(0),
        ),
        (
            "finance_discipline",
            conn.query_row("SELECT COUNT(*) FROM transactions", [], |r| r.get(0)).unwrap_or(0),
        ),
    ];

    for (code, current_val) in checks {
        if let Ok((ach_id, target, xp_reward)) = conn.query_row(
            "SELECT id, target_value, xp_reward FROM achievements WHERE code = ?1",
            params![code],
            |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?)),
        ) {
            if current_val >= target {
                let inserted = conn.execute(
                    "INSERT OR IGNORE INTO user_rewards (id, achievement_id, unlocked_at, source_info) VALUES (?1, ?2, ?3, ?4)",
                    params![Uuid::new_v4().to_string(), ach_id, now_iso(), format!("count={current_val}")],
                );
                if let Ok(rows) = inserted {
                    if rows > 0 {
                        let _ = conn.execute(
                            "INSERT INTO xp_events (id, source_type, source_id, xp, created_at) VALUES (?1, 'achievement', ?2, ?3, ?4)",
                            params![Uuid::new_v4().to_string(), ach_id, xp_reward, now_iso()],
                        );
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_db_migration_and_seed() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        run_migrations(&conn).unwrap();
        seed_defaults(&conn).unwrap();
        let folder_count: i64 = conn.query_row("SELECT COUNT(*) FROM note_folders", [], |r| r.get(0)).unwrap();
        assert_eq!(folder_count, 11);
        let ach_count: i64 = conn.query_row("SELECT COUNT(*) FROM achievements", [], |r| r.get(0)).unwrap();
        assert!(ach_count >= 10);
        // Idempotent second call
        run_migrations(&conn).unwrap();
        seed_defaults(&conn).unwrap();
    }
}
