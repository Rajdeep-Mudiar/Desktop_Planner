use rusqlite::params;
use serde::Deserialize;
use serde_json::{json, Value};
use std::fs;
use tauri::State;
use uuid::Uuid;

use crate::database::{award_xp_and_check_achievements, get_setting, now_iso, today_iso, write_audit, AppState};
use crate::error::{AppError, AppResult};
use crate::security::{decrypt_text, encrypt_text};

// ---------------- JOURNAL ----------------

#[derive(Debug, Deserialize)]
pub struct JournalInput {
    pub entry_date: String,
    pub entry_type: Option<String>,
    pub title: Option<String>,
    pub content: String,
    pub mood: Option<String>,
    pub emotion_tags: Option<String>,
    pub highlights: Option<String>,
    pub lessons_learned: Option<String>,
    pub challenges: Option<String>,
    pub allow_ai: Option<bool>,
}

#[tauri::command]
pub fn list_journal_entries(state: State<AppState>, search: Option<String>) -> AppResult<Vec<Value>> {
    let key = *state.master_key.lock().map_err(|_| AppError::Lock("key lock".into()))?;
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT id, entry_date, entry_type, title, content_enc, is_encrypted, mood, emotion_tags, highlights, lessons_learned, challenges, allow_ai, created_at, updated_at
         FROM journal_entries ORDER BY entry_date DESC, created_at DESC",
    )?;
    let q = search.unwrap_or_default().to_lowercase();
    let rows = stmt.query_map([], |r| {
        let enc: String = r.get(4)?;
        let is_enc: bool = r.get::<_, i32>(5)? == 1;
        let content = if is_enc {
            decrypt_text(&key, &enc).unwrap_or_else(|_| "[Unable to decrypt entry]".into())
        } else {
            enc
        };
        Ok(json!({
            "id": r.get::<_, String>(0)?,
            "entry_date": r.get::<_, String>(1)?,
            "entry_type": r.get::<_, String>(2)?,
            "title": r.get::<_, String>(3)?,
            "content": content,
            "is_encrypted": is_enc,
            "mood": r.get::<_, String>(6)?,
            "emotion_tags": r.get::<_, String>(7)?,
            "highlights": r.get::<_, String>(8)?,
            "lessons_learned": r.get::<_, String>(9)?,
            "challenges": r.get::<_, String>(10)?,
            "allow_ai": r.get::<_, i32>(11)? == 1,
            "created_at": r.get::<_, String>(12)?,
            "updated_at": r.get::<_, String>(13)?,
        }))
    })?;
    let mut out = Vec::new();
    for item in rows.flatten() {
        if q.is_empty()
            || item["title"].as_str().unwrap_or("").to_lowercase().contains(&q)
            || item["content"].as_str().unwrap_or("").to_lowercase().contains(&q)
            || item["emotion_tags"].as_str().unwrap_or("").to_lowercase().contains(&q)
        {
            out.push(item);
        }
    }
    Ok(out)
}

#[tauri::command]
pub fn create_journal_entry(state: State<AppState>, input: JournalInput) -> AppResult<String> {
    let key = *state.master_key.lock().map_err(|_| AppError::Lock("key lock".into()))?;
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let should_encrypt = get_setting(&conn, "journal_encrypt_at_rest", "true") == "true";
    let stored = if should_encrypt {
        encrypt_text(&key, &input.content)?
    } else {
        input.content.clone()
    };
    let id = Uuid::new_v4().to_string();
    let ts = now_iso();
    conn.execute(
        "INSERT INTO journal_entries (id, entry_date, entry_type, title, content_enc, is_encrypted, mood, emotion_tags, highlights, lessons_learned, challenges, allow_ai, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?13)",
        params![
            id,
            input.entry_date,
            input.entry_type.unwrap_or_else(|| "daily".into()),
            input.title.unwrap_or_default(),
            stored,
            should_encrypt as i32,
            input.mood.unwrap_or_default(),
            input.emotion_tags.unwrap_or_default(),
            input.highlights.unwrap_or_default(),
            input.lessons_learned.unwrap_or_default(),
            input.challenges.unwrap_or_default(),
            input.allow_ai.unwrap_or(false) as i32,
            ts
        ],
    )?;
    award_xp_and_check_achievements(&conn, "journal_entry", Some(&id), 20);
    Ok(id)
}

#[tauri::command]
pub fn update_journal_entry(state: State<AppState>, id: String, input: JournalInput) -> AppResult<()> {
    let key = *state.master_key.lock().map_err(|_| AppError::Lock("key lock".into()))?;
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let should_encrypt = get_setting(&conn, "journal_encrypt_at_rest", "true") == "true";
    let stored = if should_encrypt {
        encrypt_text(&key, &input.content)?
    } else {
        input.content.clone()
    };
    conn.execute(
        "UPDATE journal_entries SET entry_date = ?1, entry_type = ?2, title = ?3, content_enc = ?4, is_encrypted = ?5, mood = ?6, emotion_tags = ?7, highlights = ?8, lessons_learned = ?9, challenges = ?10, allow_ai = ?11, updated_at = ?12 WHERE id = ?13",
        params![
            input.entry_date,
            input.entry_type.unwrap_or_else(|| "daily".into()),
            input.title.unwrap_or_default(),
            stored,
            should_encrypt as i32,
            input.mood.unwrap_or_default(),
            input.emotion_tags.unwrap_or_default(),
            input.highlights.unwrap_or_default(),
            input.lessons_learned.unwrap_or_default(),
            input.challenges.unwrap_or_default(),
            input.allow_ai.unwrap_or(false) as i32,
            now_iso(),
            id
        ],
    )?;
    Ok(())
}

#[tauri::command]
pub fn delete_journal_entry(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM journal_entries WHERE id = ?1", params![id])?;
    Ok(())
}

// ---------------- MOOD & YEAR IN PIXELS ----------------

#[derive(Debug, Deserialize)]
pub struct MoodInput {
    pub log_date: String,
    pub mood_score: i64,
    pub mood_label: Option<String>,
    pub productivity: Option<i64>,
    pub energy: Option<i64>,
    pub happiness: Option<i64>,
    pub stress: Option<i64>,
    pub note: Option<String>,
    pub tags: Option<String>,
}

#[tauri::command]
pub fn list_mood_logs(state: State<AppState>, year: Option<i64>) -> AppResult<Vec<Value>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let sql = if year.is_some() {
        "SELECT id, log_date, mood_score, mood_label, productivity, energy, happiness, stress, note, tags, updated_at FROM mood_logs WHERE substr(log_date, 1, 4) = ?1 ORDER BY log_date ASC"
    } else {
        "SELECT id, log_date, mood_score, mood_label, productivity, energy, happiness, stress, note, tags, updated_at FROM mood_logs ORDER BY log_date DESC"
    };
    let mut stmt = conn.prepare(sql)?;
    let map = |r: &rusqlite::Row| -> rusqlite::Result<Value> {
        Ok(json!({
            "id": r.get::<_, String>(0)?,
            "log_date": r.get::<_, String>(1)?,
            "mood_score": r.get::<_, i64>(2)?,
            "mood_label": r.get::<_, String>(3)?,
            "productivity": r.get::<_, i64>(4)?,
            "energy": r.get::<_, i64>(5)?,
            "happiness": r.get::<_, i64>(6)?,
            "stress": r.get::<_, i64>(7)?,
            "note": r.get::<_, String>(8)?,
            "tags": r.get::<_, String>(9)?,
            "updated_at": r.get::<_, String>(10)?,
        }))
    };
    let rows = if let Some(y) = year {
        stmt.query_map(params![y.to_string()], map)?.filter_map(|x| x.ok()).collect()
    } else {
        stmt.query_map([], map)?.filter_map(|x| x.ok()).collect()
    };
    Ok(rows)
}

#[tauri::command]
pub fn upsert_mood_log(state: State<AppState>, input: MoodInput) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let ts = now_iso();
    conn.execute(
        "INSERT INTO mood_logs (id, log_date, mood_score, mood_label, productivity, energy, happiness, stress, note, tags, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)
         ON CONFLICT(log_date) DO UPDATE SET mood_score = excluded.mood_score, mood_label = excluded.mood_label, productivity = excluded.productivity, energy = excluded.energy, happiness = excluded.happiness, stress = excluded.stress, note = excluded.note, tags = excluded.tags, updated_at = excluded.updated_at",
        params![
            Uuid::new_v4().to_string(),
            input.log_date,
            input.mood_score.clamp(1, 5),
            input.mood_label.unwrap_or_default(),
            input.productivity.unwrap_or(3).clamp(1, 5),
            input.energy.unwrap_or(3).clamp(1, 5),
            input.happiness.unwrap_or(3).clamp(1, 5),
            input.stress.unwrap_or(2).clamp(1, 5),
            input.note.unwrap_or_default(),
            input.tags.unwrap_or_default(),
            ts
        ],
    )?;
    award_xp_and_check_achievements(&conn, "mood_log", None, 8);
    Ok(())
}

// ---------------- HEALTH & WELLNESS ----------------

#[tauri::command]
pub fn get_health_summary(state: State<AppState>, log_date: Option<String>) -> AppResult<Value> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let day = log_date.unwrap_or_else(today_iso);
    let water_today: i64 = conn.query_row("SELECT COALESCE(SUM(amount_ml), 0) FROM water_logs WHERE log_date = ?1", params![day], |r| r.get(0)).unwrap_or(0);
    let water_target: i64 = get_setting(&conn, "daily_water_target_ml", "2500").parse().unwrap_or(2500);
    let water_logs: Vec<Value> = conn
        .prepare("SELECT id, amount_ml, created_at FROM water_logs WHERE log_date = ?1 ORDER BY created_at DESC")?
        .query_map(params![day], |r| Ok(json!({ "id": r.get::<_, String>(0)?, "amount_ml": r.get::<_, i64>(1)?, "created_at": r.get::<_, String>(2)? })))?
        .filter_map(|x| x.ok())
        .collect();
    let sleep_logs: Vec<Value> = conn
        .prepare("SELECT id, log_date, bedtime, wake_time, duration_minutes, quality, note FROM sleep_logs ORDER BY log_date DESC LIMIT 14")?
        .query_map([], |r| Ok(json!({ "id": r.get::<_, String>(0)?, "log_date": r.get::<_, String>(1)?, "bedtime": r.get::<_, String>(2)?, "wake_time": r.get::<_, String>(3)?, "duration_minutes": r.get::<_, i64>(4)?, "quality": r.get::<_, i64>(5)?, "note": r.get::<_, String>(6)? })))?
        .filter_map(|x| x.ok())
        .collect();
    let exercise_logs: Vec<Value> = conn
        .prepare("SELECT id, log_date, workout_type, duration_minutes, intensity, calories_est, note FROM exercise_logs ORDER BY log_date DESC LIMIT 20")?
        .query_map([], |r| Ok(json!({ "id": r.get::<_, String>(0)?, "log_date": r.get::<_, String>(1)?, "workout_type": r.get::<_, String>(2)?, "duration_minutes": r.get::<_, i64>(3)?, "intensity": r.get::<_, String>(4)?, "calories_est": r.get::<_, Option<i64>>(5)?, "note": r.get::<_, String>(6)? })))?
        .filter_map(|x| x.ok())
        .collect();
    let weight_logs: Vec<Value> = conn
        .prepare("SELECT id, log_date, weight_kg_x10, note FROM weight_logs ORDER BY log_date DESC LIMIT 30")?
        .query_map([], |r| Ok(json!({ "id": r.get::<_, String>(0)?, "log_date": r.get::<_, String>(1)?, "weight_kg": r.get::<_, i64>(2)? as f64 / 10.0, "note": r.get::<_, String>(3)? })))?
        .filter_map(|x| x.ok())
        .collect();

    let custom_metrics: Vec<Value> = conn
        .prepare("SELECT id, name, unit, target_value, color, icon FROM health_metrics ORDER BY created_at ASC")?
        .query_map([], |r| {
            let mid: String = r.get(0)?;
            Ok(json!({
                "id": mid,
                "name": r.get::<_, String>(1)?,
                "unit": r.get::<_, String>(2)?,
                "target_value": r.get::<_, f64>(3)?,
                "color": r.get::<_, String>(4)?,
                "icon": r.get::<_, String>(5)?,
            }))
        })?
        .filter_map(|x| x.ok())
        .map(|mut m| {
            let mid = m["id"].as_str().unwrap_or("");
            let today_total: f64 = conn
                .query_row("SELECT COALESCE(SUM(value), 0) FROM health_metric_logs WHERE metric_id = ?1 AND log_date = ?2", params![mid, day], |r| r.get(0))
                .unwrap_or(0.0);
            let logs: Vec<Value> = conn
                .prepare("SELECT id, log_date, value, note FROM health_metric_logs WHERE metric_id = ?1 ORDER BY log_date DESC, created_at DESC LIMIT 8")
                .ok()
                .and_then(|mut s| s.query_map(params![mid], |r| Ok(json!({ "id": r.get::<_, String>(0)?, "log_date": r.get::<_, String>(1)?, "value": r.get::<_, f64>(2)?, "note": r.get::<_, String>(3)? }))).ok().map(|it| it.filter_map(|x| x.ok()).collect()))
                .unwrap_or_default();
            m["today_total"] = json!(today_total);
            m["logs"] = Value::Array(logs);
            m
        })
        .collect();

    Ok(json!({
        "date": day,
        "water_today_ml": water_today,
        "water_target_ml": water_target,
        "water_logs": water_logs,
        "sleep_logs": sleep_logs,
        "exercise_logs": exercise_logs,
        "weight_logs": weight_logs,
        "custom_metrics": custom_metrics
    }))
}

#[tauri::command]
pub fn add_water_log(state: State<AppState>, log_date: String, amount_ml: i64) -> AppResult<()> {
    if amount_ml <= 0 || amount_ml > 5000 {
        return Err(AppError::Validation("Water amount must be between 1 and 5000 ml".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute(
        "INSERT INTO water_logs (id, log_date, amount_ml, created_at) VALUES (?1, ?2, ?3, ?4)",
        params![Uuid::new_v4().to_string(), log_date, amount_ml, now_iso()],
    )?;
    award_xp_and_check_achievements(&conn, "water_log", None, 4);
    Ok(())
}

#[tauri::command]
pub fn delete_water_log(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM water_logs WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn upsert_sleep_log(
    state: State<AppState>,
    log_date: String,
    bedtime: String,
    wake_time: String,
    duration_minutes: i64,
    quality: i64,
    note: Option<String>,
) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute(
        "INSERT INTO sleep_logs (id, log_date, bedtime, wake_time, duration_minutes, quality, note, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT(log_date) DO UPDATE SET bedtime = excluded.bedtime, wake_time = excluded.wake_time, duration_minutes = excluded.duration_minutes, quality = excluded.quality, note = excluded.note",
        params![Uuid::new_v4().to_string(), log_date, bedtime, wake_time, duration_minutes.max(0), quality.clamp(1, 5), note.unwrap_or_default(), now_iso()],
    )?;
    award_xp_and_check_achievements(&conn, "sleep_log", None, 10);
    Ok(())
}

#[tauri::command]
pub fn add_exercise_log(
    state: State<AppState>,
    log_date: String,
    workout_type: String,
    duration_minutes: i64,
    intensity: String,
    calories_est: Option<i64>,
    note: Option<String>,
) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute(
        "INSERT INTO exercise_logs (id, log_date, workout_type, duration_minutes, intensity, calories_est, note, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![Uuid::new_v4().to_string(), log_date, workout_type.trim(), duration_minutes.max(1), intensity, calories_est, note.unwrap_or_default(), now_iso()],
    )?;
    award_xp_and_check_achievements(&conn, "exercise", None, 15);
    Ok(())
}

#[tauri::command]
pub fn add_weight_log(state: State<AppState>, log_date: String, weight_kg_x10: i64, note: Option<String>) -> AppResult<()> {
    if weight_kg_x10 <= 0 {
        return Err(AppError::Validation("Invalid weight".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute(
        "INSERT INTO weight_logs (id, log_date, weight_kg_x10, note, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![Uuid::new_v4().to_string(), log_date, weight_kg_x10, note.unwrap_or_default(), now_iso()],
    )?;
    Ok(())
}

#[tauri::command]
pub fn delete_exercise_log(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM exercise_logs WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn delete_weight_log(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM weight_logs WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn create_health_metric(
    state: State<AppState>,
    name: String,
    unit: String,
    target_value: f64,
    color: Option<String>,
) -> AppResult<String> {
    if name.trim().is_empty() {
        return Err(AppError::Validation("Metric name is required".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO health_metrics (id, name, unit, target_value, color, icon, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 'sparkles', ?6)",
        params![id, name.trim(), unit.trim(), target_value.max(0.1), color.unwrap_or_else(|| "mint".into()), now_iso()],
    )?;
    Ok(id)
}

#[tauri::command]
pub fn delete_health_metric(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM health_metrics WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn add_health_metric_log(
    state: State<AppState>,
    metric_id: String,
    log_date: String,
    value: f64,
    note: Option<String>,
) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute(
        "INSERT INTO health_metric_logs (id, metric_id, log_date, value, note, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![Uuid::new_v4().to_string(), metric_id, log_date, value.max(0.0), note.unwrap_or_default(), now_iso()],
    )?;
    award_xp_and_check_achievements(&conn, "health_metric", Some(&metric_id), 6);
    Ok(())
}

#[tauri::command]
pub fn delete_health_metric_log(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM health_metric_logs WHERE id = ?1", params![id])?;
    Ok(())
}

// ---------------- PERSONAL FINANCE (EXACT INTEGER MINOR UNITS) ----------------

#[derive(Debug, Deserialize)]
pub struct TransactionInput {
    pub account_id: String,
    pub tx_type: String,
    pub category: String,
    pub amount_minor: i64,
    pub tx_date: String,
    pub merchant: Option<String>,
    pub note: Option<String>,
    pub is_recurring: Option<bool>,
    pub recurrence_rule: Option<String>,
    pub is_subscription: Option<bool>,
    pub next_due_date: Option<String>,
}

#[tauri::command]
pub fn get_finance_overview(state: State<AppState>, month_key: Option<String>) -> AppResult<Value> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mk = month_key.unwrap_or_else(|| today_iso()[..7].to_string());
    let currency_symbol = get_setting(&conn, "currency_symbol", "₹");

    let accounts: Vec<Value> = conn
        .prepare("SELECT id, name, account_type, currency, initial_balance_minor, color FROM financial_accounts WHERE is_archived = 0 ORDER BY created_at ASC")?
        .query_map([], |r| {
            let aid: String = r.get(0)?;
            let init: i64 = r.get(4)?;
            Ok(json!({
                "id": aid,
                "name": r.get::<_, String>(1)?,
                "account_type": r.get::<_, String>(2)?,
                "currency": r.get::<_, String>(3)?,
                "initial_balance_minor": init,
                "color": r.get::<_, String>(5)?,
            }))
        })?
        .filter_map(|x| x.ok())
        .collect();

    let mut accounts_with_bal = Vec::new();
    let mut total_balance_minor = 0i64;
    for mut a in accounts {
        let aid = a["id"].as_str().unwrap_or("").to_string();
        let init = a["initial_balance_minor"].as_i64().unwrap_or(0);
        let inc: i64 = conn.query_row("SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE account_id = ?1 AND tx_type = 'income'", params![aid], |r| r.get(0)).unwrap_or(0);
        let exp: i64 = conn.query_row("SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE account_id = ?1 AND tx_type = 'expense'", params![aid], |r| r.get(0)).unwrap_or(0);
        let bal = init + inc - exp;
        total_balance_minor += bal;
        a["balance_minor"] = json!(bal);
        accounts_with_bal.push(a);
    }

    let transactions: Vec<Value> = conn
        .prepare("SELECT id, account_id, tx_type, category, amount_minor, tx_date, merchant, note, is_recurring, recurrence_rule, is_subscription, next_due_date, created_at FROM transactions ORDER BY tx_date DESC, created_at DESC LIMIT 200")?
        .query_map([], |r| {
            Ok(json!({
                "id": r.get::<_, String>(0)?,
                "account_id": r.get::<_, String>(1)?,
                "tx_type": r.get::<_, String>(2)?,
                "category": r.get::<_, String>(3)?,
                "amount_minor": r.get::<_, i64>(4)?,
                "tx_date": r.get::<_, String>(5)?,
                "merchant": r.get::<_, String>(6)?,
                "note": r.get::<_, String>(7)?,
                "is_recurring": r.get::<_, i32>(8)? == 1,
                "recurrence_rule": r.get::<_, Option<String>>(9)?,
                "is_subscription": r.get::<_, i32>(10)? == 1,
                "next_due_date": r.get::<_, Option<String>>(11)?,
                "created_at": r.get::<_, String>(12)?,
            }))
        })?
        .filter_map(|x| x.ok())
        .collect();

    let monthly_income_minor: i64 = conn.query_row("SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE tx_type = 'income' AND substr(tx_date, 1, 7) = ?1", params![mk], |r| r.get(0)).unwrap_or(0);
    let monthly_expense_minor: i64 = conn.query_row("SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE tx_type = 'expense' AND substr(tx_date, 1, 7) = ?1", params![mk], |r| r.get(0)).unwrap_or(0);

    let category_totals: Vec<Value> = conn
        .prepare("SELECT category, COALESCE(SUM(amount_minor), 0) FROM transactions WHERE tx_type = 'expense' AND substr(tx_date, 1, 7) = ?1 GROUP BY category ORDER BY 2 DESC")?
        .query_map(params![mk], |r| Ok(json!({ "category": r.get::<_, String>(0)?, "amount_minor": r.get::<_, i64>(1)? })))?
        .filter_map(|x| x.ok())
        .collect();

    let budgets: Vec<Value> = conn
        .prepare("SELECT id, category, month_key, limit_minor FROM budgets WHERE month_key = ?1 ORDER BY category ASC")?
        .query_map(params![mk], |r| {
            let cat: String = r.get(1)?;
            let lim: i64 = r.get(3)?;
            Ok(json!({ "id": r.get::<_, String>(0)?, "category": cat, "month_key": r.get::<_, String>(2)?, "limit_minor": lim }))
        })?
        .filter_map(|x| x.ok())
        .map(|mut b| {
            let cat = b["category"].as_str().unwrap_or("");
            let spent: i64 = conn.query_row("SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE tx_type = 'expense' AND category = ?1 AND substr(tx_date, 1, 7) = ?2", params![cat, mk], |r| r.get(0)).unwrap_or(0);
            b["spent_minor"] = json!(spent);
            b
        })
        .collect();

    let savings_goals: Vec<Value> = conn
        .prepare("SELECT id, name, target_minor, current_minor, target_date, color FROM savings_goals ORDER BY created_at ASC")?
        .query_map([], |r| Ok(json!({ "id": r.get::<_, String>(0)?, "name": r.get::<_, String>(1)?, "target_minor": r.get::<_, i64>(2)?, "current_minor": r.get::<_, i64>(3)?, "target_date": r.get::<_, Option<String>>(4)?, "color": r.get::<_, String>(5)? })))?
        .filter_map(|x| x.ok())
        .collect();

    Ok(json!({
        "month_key": mk,
        "currency_symbol": currency_symbol,
        "total_balance_minor": total_balance_minor,
        "monthly_income_minor": monthly_income_minor,
        "monthly_expense_minor": monthly_expense_minor,
        "monthly_savings_minor": monthly_income_minor - monthly_expense_minor,
        "accounts": accounts_with_bal,
        "transactions": transactions,
        "category_totals": category_totals,
        "budgets": budgets,
        "savings_goals": savings_goals,
    }))
}

#[tauri::command]
pub fn create_financial_account(state: State<AppState>, name: String, account_type: String, initial_balance_minor: i64, color: Option<String>) -> AppResult<String> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let currency = get_setting(&conn, "currency", "INR");
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO financial_accounts (id, name, account_type, currency, initial_balance_minor, color, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![id, name.trim(), account_type, currency, initial_balance_minor, color.unwrap_or_else(|| "mint".into()), now_iso()],
    )?;
    Ok(id)
}

#[tauri::command]
pub fn create_transaction(state: State<AppState>, input: TransactionInput) -> AppResult<String> {
    if input.amount_minor < 0 {
        return Err(AppError::Validation("Amount cannot be negative".into()));
    }
    if !["income", "expense", "transfer"].contains(&input.tx_type.as_str()) {
        return Err(AppError::Validation("Invalid transaction type".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let id = Uuid::new_v4().to_string();
    let ts = now_iso();
    conn.execute(
        "INSERT INTO transactions (id, account_id, tx_type, category, amount_minor, tx_date, merchant, note, is_recurring, recurrence_rule, is_subscription, next_due_date, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?13)",
        params![
            id,
            input.account_id,
            input.tx_type,
            input.category,
            input.amount_minor,
            input.tx_date,
            input.merchant.unwrap_or_default(),
            input.note.unwrap_or_default(),
            input.is_recurring.unwrap_or(false) as i32,
            input.recurrence_rule,
            input.is_subscription.unwrap_or(false) as i32,
            input.next_due_date,
            ts
        ],
    )?;
    award_xp_and_check_achievements(&conn, "transaction", Some(&id), 5);
    Ok(id)
}

#[tauri::command]
pub fn delete_transaction(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM transactions WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn upsert_budget(state: State<AppState>, category: String, month_key: String, limit_minor: i64) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute(
        "INSERT INTO budgets (id, category, month_key, limit_minor) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(category, month_key) DO UPDATE SET limit_minor = excluded.limit_minor",
        params![Uuid::new_v4().to_string(), category, month_key, limit_minor.max(0)],
    )?;
    award_xp_and_check_achievements(&conn, "budget", None, 10);
    Ok(())
}

#[tauri::command]
pub fn upsert_savings_goal(state: State<AppState>, id: Option<String>, name: String, target_minor: i64, current_minor: i64, target_date: Option<String>, color: Option<String>) -> AppResult<String> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let ts = now_iso();
    if let Some(eid) = id {
        conn.execute(
            "UPDATE savings_goals SET name = ?1, target_minor = ?2, current_minor = ?3, target_date = ?4, color = ?5, updated_at = ?6 WHERE id = ?7",
            params![name.trim(), target_minor.max(0), current_minor.max(0), target_date, color.unwrap_or_else(|| "mint".into()), ts, eid],
        )?;
        Ok(eid)
    } else {
        let nid = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO savings_goals (id, name, target_minor, current_minor, target_date, color, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
            params![nid, name.trim(), target_minor.max(0), current_minor.max(0), target_date, color.unwrap_or_else(|| "mint".into()), ts],
        )?;
        award_xp_and_check_achievements(&conn, "savings_goal", Some(&nid), 15);
        Ok(nid)
    }
}

#[tauri::command]
pub fn delete_savings_goal(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM savings_goals WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn export_transactions_csv(state: State<AppState>) -> AppResult<String> {
    let root = state.data_root.lock().map_err(|_| AppError::Lock("root lock".into()))?.clone();
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut csv = String::from("date,type,category,amount_minor,merchant,note,is_subscription\n");
    let mut stmt = conn.prepare("SELECT tx_date, tx_type, category, amount_minor, merchant, note, is_subscription FROM transactions ORDER BY tx_date DESC")?;
    let rows = stmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, i64>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, String>(5)?,
            r.get::<_, i32>(6)? == 1,
        ))
    })?;
    for row in rows.flatten() {
        let esc = |s: &str| format!("\"{}\"", s.replace('"', "\"\""));
        csv.push_str(&format!("{},{},{},{},{},{},{}\n", row.0, row.1, esc(&row.2), row.3, esc(&row.4), esc(&row.5), row.6));
    }
    let out_dir = root.join("exports");
    fs::create_dir_all(&out_dir)?;
    let out_path = out_dir.join(format!("lifeos_transactions_{}.csv", chrono::Utc::now().format("%Y%m%d_%H%M%S")));
    fs::write(&out_path, csv)?;
    write_audit(&conn, "user", "export_finance_csv", "finance", None, json!({ "path": out_path.to_string_lossy().to_string() }));
    Ok(out_path.to_string_lossy().to_string())
}
