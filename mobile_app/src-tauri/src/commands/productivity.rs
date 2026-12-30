use chrono::{Duration, Local, NaiveDate};
use rusqlite::{params, Connection};
use serde::Deserialize;
use serde_json::{json, Value};
use tauri::State;
use uuid::Uuid;

use crate::database::{award_xp_and_check_achievements, now_iso, today_iso, write_audit, AppState};
use crate::error::{AppError, AppResult};

fn compute_habit_streak(conn: &Connection, habit_id: &str) -> (i64, i64) {
    let mut stmt = match conn.prepare(
        "SELECT log_date, status FROM habit_logs WHERE habit_id = ?1 ORDER BY log_date DESC",
    ) {
        Ok(s) => s,
        Err(_) => return (0, 0),
    };
    let rows: Vec<(String, String)> = stmt
        .query_map(params![habit_id], |r| Ok((r.get(0)?, r.get(1)?)))
        .ok()
        .map(|it| it.filter_map(|x| x.ok()).collect())
        .unwrap_or_default();

    let mut set = std::collections::HashSet::new();
    let mut dates_ok = Vec::new();
    for (d_str, status) in rows {
        if status == "completed" || status == "rest" || status == "skipped" {
            if let Ok(d) = NaiveDate::parse_from_str(&d_str, "%Y-%m-%d") {
                if status == "completed" {
                    set.insert(d);
                    dates_ok.push(d);
                } else {
                    set.insert(d);
                }
            }
        }
    }

    let today = Local::now().date_naive();
    let mut current = 0i64;
    let mut cursor = if set.contains(&today) {
        today
    } else {
        today - Duration::days(1)
    };
    while set.contains(&cursor) {
        current += 1;
        cursor -= Duration::days(1);
    }

    // Best streak across completed/rest dates
    let mut sorted: Vec<NaiveDate> = set.into_iter().collect();
    sorted.sort();
    let mut best = 0i64;
    let mut run = 0i64;
    let mut prev: Option<NaiveDate> = None;
    for d in sorted {
        if let Some(p) = prev {
            if (d - p).num_days() == 1 {
                run += 1;
            } else {
                run = 1;
            }
        } else {
            run = 1;
        }
        if run > best {
            best = run;
        }
        prev = Some(d);
    }
    (current, best)
}

#[tauri::command]
pub fn get_dashboard_summary(state: State<AppState>) -> AppResult<Value> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let today = today_iso();
    let month_key = &today[..7];

    let tasks_total_today: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM tasks WHERE is_deleted = 0 AND due_date = ?1",
            params![today],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let tasks_done_today: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM tasks WHERE is_deleted = 0 AND due_date = ?1 AND status = 'done'",
            params![today],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let tasks_completed_total: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM tasks WHERE is_deleted = 0 AND status = 'done'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let tasks_overdue: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM tasks WHERE is_deleted = 0 AND status != 'done' AND due_date IS NOT NULL AND due_date < ?1",
            params![today],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let goals_active: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM goals WHERE is_deleted = 0 AND status = 'active'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let focus_today_min: i64 = conn
        .query_row(
            "SELECT COALESCE(SUM(actual_minutes), 0) FROM focus_sessions WHERE status = 'completed' AND session_type IN ('pomodoro','deep_work') AND substr(started_at, 1, 10) = ?1",
            params![today],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let focus_week_min: i64 = {
        let start = (Local::now().date_naive() - Duration::days(6)).format("%Y-%m-%d").to_string();
        conn.query_row(
            "SELECT COALESCE(SUM(actual_minutes), 0) FROM focus_sessions WHERE status = 'completed' AND session_type IN ('pomodoro','deep_work') AND substr(started_at, 1, 10) >= ?1",
            params![start],
            |r| r.get(0),
        )
        .unwrap_or(0)
    };
    let water_today_ml: i64 = conn
        .query_row(
            "SELECT COALESCE(SUM(amount_ml), 0) FROM water_logs WHERE log_date = ?1",
            params![today],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let sleep_last_min: i64 = conn
        .query_row(
            "SELECT duration_minutes FROM sleep_logs ORDER BY log_date DESC LIMIT 1",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let mood_today: Option<Value> = conn
        .query_row(
            "SELECT mood_score, mood_label, energy, stress, productivity FROM mood_logs WHERE log_date = ?1",
            params![today],
            |r| {
                Ok(json!({
                    "mood_score": r.get::<_, i64>(0)?,
                    "mood_label": r.get::<_, String>(1)?,
                    "energy": r.get::<_, i64>(2)?,
                    "stress": r.get::<_, i64>(3)?,
                    "productivity": r.get::<_, i64>(4)?,
                }))
            },
        )
        .ok();

    let income_month_minor: i64 = conn
        .query_row(
            "SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE tx_type = 'income' AND substr(tx_date, 1, 7) = ?1",
            params![month_key],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let expense_month_minor: i64 = conn
        .query_row(
            "SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE tx_type = 'expense' AND substr(tx_date, 1, 7) = ?1",
            params![month_key],
            |r| r.get(0),
        )
        .unwrap_or(0);

    // Best current habit streak
    let habit_ids: Vec<String> = conn
        .prepare("SELECT id FROM habits WHERE archived = 0")?
        .query_map([], |r| r.get(0))?
        .filter_map(|x| x.ok())
        .collect();
    let mut best_current_streak = 0i64;
    let mut habits_done_today = 0i64;
    for hid in &habit_ids {
        let (cur, _best) = compute_habit_streak(&conn, hid);
        if cur > best_current_streak {
            best_current_streak = cur;
        }
        let done: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM habit_logs WHERE habit_id = ?1 AND log_date = ?2 AND status = 'completed'",
                params![hid, today],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if done > 0 {
            habits_done_today += 1;
        }
    }

    // Weekly productivity (last 7 days completed tasks + focus)
    let mut weekly_series = Vec::new();
    for offset in (0..7).rev() {
        let d = Local::now().date_naive() - Duration::days(offset);
        let d_str = d.format("%Y-%m-%d").to_string();
        let day_label = d.format("%a").to_string();
        let t_done: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM tasks WHERE is_deleted = 0 AND status = 'done' AND substr(completed_at, 1, 10) = ?1",
                params![d_str],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let f_min: i64 = conn
            .query_row(
                "SELECT COALESCE(SUM(actual_minutes), 0) FROM focus_sessions WHERE status = 'completed' AND substr(started_at, 1, 10) = ?1",
                params![d_str],
                |r| r.get(0),
            )
            .unwrap_or(0);
        weekly_series.push(json!({
            "date": d_str,
            "day": day_label,
            "tasks": t_done,
            "focus_minutes": f_min
        }));
    }

    let total_xp: i64 = conn.query_row("SELECT COALESCE(SUM(xp), 0) FROM xp_events", [], |r| r.get(0)).unwrap_or(0);

    let daily_progress = {
        let mut denom = 0i64;
        let mut num = 0i64;
        if tasks_total_today > 0 {
            denom += tasks_total_today;
            num += tasks_done_today;
        }
        if !habit_ids.is_empty() {
            denom += habit_ids.len() as i64;
            num += habits_done_today;
        }
        if denom == 0 { 0 } else { (num * 100) / denom }
    };

    // Recent notes
    let recent_notes: Vec<Value> = conn
        .prepare("SELECT id, title, updated_at FROM notes WHERE is_deleted = 0 ORDER BY updated_at DESC LIMIT 4")?
        .query_map([], |r| Ok(json!({ "id": r.get::<_, String>(0)?, "title": r.get::<_, String>(1)?, "updated_at": r.get::<_, String>(2)? })))?
        .filter_map(|x| x.ok())
        .collect();

    Ok(json!({
        "today": today,
        "daily_progress": daily_progress,
        "tasks_total_today": tasks_total_today,
        "tasks_done_today": tasks_done_today,
        "tasks_completed_total": tasks_completed_total,
        "tasks_overdue": tasks_overdue,
        "goals_active": goals_active,
        "habits_total": habit_ids.len(),
        "habits_done_today": habits_done_today,
        "best_current_streak": best_current_streak,
        "focus_today_min": focus_today_min,
        "focus_week_min": focus_week_min,
        "water_today_ml": water_today_ml,
        "sleep_last_min": sleep_last_min,
        "mood_today": mood_today,
        "income_month_minor": income_month_minor,
        "expense_month_minor": expense_month_minor,
        "total_xp": total_xp,
        "level": (total_xp / 250) + 1,
        "weekly_series": weekly_series,
        "recent_notes": recent_notes,
    }))
}

// ---------------- GOALS ----------------

#[derive(Debug, Deserialize)]
pub struct GoalInput {
    pub title: String,
    pub description: Option<String>,
    pub category: Option<String>,
    pub horizon: Option<String>,
    pub planning_year: Option<i64>,
    pub start_date: Option<String>,
    pub target_date: Option<String>,
    pub progress: Option<i64>,
    pub priority: Option<String>,
    pub status: Option<String>,
    pub notes: Option<String>,
    pub color: Option<String>,
}

#[tauri::command]
pub fn list_goals(state: State<AppState>, planning_year: Option<i64>) -> AppResult<Vec<Value>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let sql = if planning_year.is_some() {
        "SELECT id, title, description, category, horizon, planning_year, start_date, target_date, progress, priority, status, notes, color, created_at, updated_at FROM goals WHERE is_deleted = 0 AND planning_year = ?1 ORDER BY status ASC, priority DESC, updated_at DESC"
    } else {
        "SELECT id, title, description, category, horizon, planning_year, start_date, target_date, progress, priority, status, notes, color, created_at, updated_at FROM goals WHERE is_deleted = 0 ORDER BY status ASC, priority DESC, updated_at DESC"
    };
    let mut stmt = conn.prepare(sql)?;
    let map_row = |r: &rusqlite::Row| -> rusqlite::Result<Value> {
        let gid: String = r.get(0)?;
        Ok(json!({
            "id": gid,
            "title": r.get::<_, String>(1)?,
            "description": r.get::<_, String>(2)?,
            "category": r.get::<_, String>(3)?,
            "horizon": r.get::<_, String>(4)?,
            "planning_year": r.get::<_, i64>(5)?,
            "start_date": r.get::<_, Option<String>>(6)?,
            "target_date": r.get::<_, Option<String>>(7)?,
            "progress": r.get::<_, i64>(8)?,
            "priority": r.get::<_, String>(9)?,
            "status": r.get::<_, String>(10)?,
            "notes": r.get::<_, String>(11)?,
            "color": r.get::<_, String>(12)?,
            "created_at": r.get::<_, String>(13)?,
            "updated_at": r.get::<_, String>(14)?,
        }))
    };

    let mut goals: Vec<Value> = if let Some(y) = planning_year {
        stmt.query_map(params![y], map_row)?.filter_map(|x| x.ok()).collect()
    } else {
        stmt.query_map([], map_row)?.filter_map(|x| x.ok()).collect()
    };

    for g in &mut goals {
        if let Some(gid) = g.get("id").and_then(|v| v.as_str()).map(|s| s.to_string()) {
            let mut mstmt = conn.prepare(
                "SELECT id, title, description, target_date, completed, completed_at, sort_order FROM goal_milestones WHERE goal_id = ?1 ORDER BY sort_order ASC",
            )?;
            let milestones: Vec<Value> = mstmt
                .query_map(params![gid], |r| {
                    Ok(json!({
                        "id": r.get::<_, String>(0)?,
                        "title": r.get::<_, String>(1)?,
                        "description": r.get::<_, String>(2)?,
                        "target_date": r.get::<_, Option<String>>(3)?,
                        "completed": r.get::<_, i32>(4)? == 1,
                        "completed_at": r.get::<_, Option<String>>(5)?,
                        "sort_order": r.get::<_, i64>(6)?,
                    }))
                })?
                .filter_map(|x| x.ok())
                .collect();
            g["milestones"] = Value::Array(milestones);
        }
    }
    Ok(goals)
}

#[tauri::command]
pub fn create_goal(state: State<AppState>, input: GoalInput) -> AppResult<String> {
    if input.title.trim().is_empty() {
        return Err(AppError::Validation("Goal title is required".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let id = Uuid::new_v4().to_string();
    let ts = now_iso();
    conn.execute(
        "INSERT INTO goals (id, title, description, category, horizon, planning_year, start_date, target_date, progress, priority, status, notes, color, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?14)",
        params![
            id,
            input.title.trim(),
            input.description.unwrap_or_default(),
            input.category.unwrap_or_else(|| "Personal development".into()),
            input.horizon.unwrap_or_else(|| "annual".into()),
            input.planning_year.unwrap_or(2027),
            input.start_date,
            input.target_date,
            input.progress.unwrap_or(0).clamp(0, 100),
            input.priority.unwrap_or_else(|| "medium".into()),
            input.status.unwrap_or_else(|| "active".into()),
            input.notes.unwrap_or_default(),
            input.color.unwrap_or_else(|| "lavender".into()),
            ts
        ],
    )?;
    award_xp_and_check_achievements(&conn, "goal_created", Some(&id), 15);
    write_audit(&conn, "user", "goal_created", "goal", Some(&id), json!({ "title": input.title }));
    Ok(id)
}

#[tauri::command]
pub fn update_goal(state: State<AppState>, id: String, input: GoalInput) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let prog = input.progress.unwrap_or(0).clamp(0, 100);
    let status = if prog >= 100 {
        "completed".to_string()
    } else {
        input.status.unwrap_or_else(|| "active".into())
    };
    conn.execute(
        "UPDATE goals SET title = ?1, description = ?2, category = ?3, horizon = ?4, planning_year = ?5, start_date = ?6, target_date = ?7, progress = ?8, priority = ?9, status = ?10, notes = ?11, color = ?12, updated_at = ?13 WHERE id = ?14",
        params![
            input.title.trim(),
            input.description.unwrap_or_default(),
            input.category.unwrap_or_else(|| "Personal development".into()),
            input.horizon.unwrap_or_else(|| "annual".into()),
            input.planning_year.unwrap_or(2027),
            input.start_date,
            input.target_date,
            prog,
            input.priority.unwrap_or_else(|| "medium".into()),
            status,
            input.notes.unwrap_or_default(),
            input.color.unwrap_or_else(|| "lavender".into()),
            now_iso(),
            id
        ],
    )?;
    if prog >= 100 {
        award_xp_and_check_achievements(&conn, "goal_completed", Some(&id), 100);
    }
    Ok(())
}

#[tauri::command]
pub fn delete_goal(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("UPDATE goals SET is_deleted = 1, updated_at = ?1 WHERE id = ?2", params![now_iso(), id])?;
    Ok(())
}

#[tauri::command]
pub fn add_goal_milestone(state: State<AppState>, goal_id: String, title: String, target_date: Option<String>) -> AppResult<String> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let id = Uuid::new_v4().to_string();
    let order: i64 = conn.query_row("SELECT COALESCE(MAX(sort_order), -1) + 1 FROM goal_milestones WHERE goal_id = ?1", params![goal_id], |r| r.get(0)).unwrap_or(0);
    conn.execute(
        "INSERT INTO goal_milestones (id, goal_id, title, target_date, completed, sort_order) VALUES (?1, ?2, ?3, ?4, 0, ?5)",
        params![id, goal_id, title.trim(), target_date, order],
    )?;
    Ok(id)
}

#[tauri::command]
pub fn toggle_goal_milestone(state: State<AppState>, id: String, completed: bool) -> AppResult<i64> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let goal_id: String = conn.query_row("SELECT goal_id FROM goal_milestones WHERE id = ?1", params![id], |r| r.get(0))?;
    conn.execute(
        "UPDATE goal_milestones SET completed = ?1, completed_at = ?2 WHERE id = ?3",
        params![completed as i32, if completed { Some(now_iso()) } else { None }, id],
    )?;
    let (total, done): (i64, i64) = conn.query_row(
        "SELECT COUNT(*), COALESCE(SUM(completed), 0) FROM goal_milestones WHERE goal_id = ?1",
        params![goal_id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let pct = if total > 0 { (done * 100) / total } else { 0 };
    let status = if pct >= 100 { "completed" } else { "active" };
    conn.execute(
        "UPDATE goals SET progress = ?1, status = ?2, updated_at = ?3 WHERE id = ?4",
        params![pct, status, now_iso(), goal_id],
    )?;
    if completed {
        award_xp_and_check_achievements(&conn, "milestone_done", Some(&id), 25);
    }
    Ok(pct)
}

#[tauri::command]
pub fn delete_goal_milestone(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM goal_milestones WHERE id = ?1", params![id])?;
    Ok(())
}

// ---------------- TASKS ----------------

#[derive(Debug, Deserialize)]
pub struct TaskInput {
    pub title: String,
    pub description: Option<String>,
    pub status: Option<String>,
    pub priority: Option<String>,
    pub category: Option<String>,
    pub start_date: Option<String>,
    pub due_date: Option<String>,
    pub due_time: Option<String>,
    pub estimated_minutes: Option<i64>,
    pub goal_id: Option<String>,
    pub project_id: Option<String>,
    pub roadmap_id: Option<String>,
    pub event_id: Option<String>,
    pub recurrence_rule: Option<String>,
    pub notes: Option<String>,
    pub tags: Option<Vec<String>>,
}

#[tauri::command]
pub fn list_tasks(state: State<AppState>) -> AppResult<Vec<Value>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT id, title, description, status, priority, category, start_date, due_date, due_time, estimated_minutes, goal_id, project_id, roadmap_id, event_id, recurrence_rule, notes, sort_order, completed_at, created_at, updated_at
         FROM tasks WHERE is_deleted = 0
         ORDER BY CASE status WHEN 'done' THEN 2 WHEN 'in_progress' THEN 0 ELSE 1 END, due_date IS NULL, due_date ASC, CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, created_at DESC",
    )?;
    let mut tasks: Vec<Value> = stmt
        .query_map([], |r| {
            Ok(json!({
                "id": r.get::<_, String>(0)?,
                "title": r.get::<_, String>(1)?,
                "description": r.get::<_, String>(2)?,
                "status": r.get::<_, String>(3)?,
                "priority": r.get::<_, String>(4)?,
                "category": r.get::<_, String>(5)?,
                "start_date": r.get::<_, Option<String>>(6)?,
                "due_date": r.get::<_, Option<String>>(7)?,
                "due_time": r.get::<_, Option<String>>(8)?,
                "estimated_minutes": r.get::<_, Option<i64>>(9)?,
                "goal_id": r.get::<_, Option<String>>(10)?,
                "project_id": r.get::<_, Option<String>>(11)?,
                "roadmap_id": r.get::<_, Option<String>>(12)?,
                "event_id": r.get::<_, Option<String>>(13)?,
                "recurrence_rule": r.get::<_, Option<String>>(14)?,
                "notes": r.get::<_, String>(15)?,
                "sort_order": r.get::<_, i64>(16)?,
                "completed_at": r.get::<_, Option<String>>(17)?,
                "created_at": r.get::<_, String>(18)?,
                "updated_at": r.get::<_, String>(19)?,
            }))
        })?
        .filter_map(|x| x.ok())
        .collect();

    for t in &mut tasks {
        if let Some(tid) = t.get("id").and_then(|v| v.as_str()).map(|s| s.to_string()) {
            let subs: Vec<Value> = conn
                .prepare("SELECT id, title, completed, sort_order, estimated_minutes FROM task_subtasks WHERE task_id = ?1 ORDER BY sort_order ASC")?
                .query_map(params![tid], |r| Ok(json!({ "id": r.get::<_, String>(0)?, "title": r.get::<_, String>(1)?, "completed": r.get::<_, i32>(2)? == 1, "sort_order": r.get::<_, i64>(3)?, "estimated_minutes": r.get::<_, Option<i64>>(4)? })))?
                .filter_map(|x| x.ok())
                .collect();
            let tags: Vec<String> = conn
                .prepare("SELECT tag FROM task_tags WHERE task_id = ?1")?
                .query_map(params![tid], |r| r.get(0))?
                .filter_map(|x| x.ok())
                .collect();
            t["subtasks"] = Value::Array(subs);
            t["tags"] = json!(tags);
        }
    }
    Ok(tasks)
}

#[tauri::command]
pub fn create_task(state: State<AppState>, input: TaskInput) -> AppResult<String> {
    if input.title.trim().is_empty() {
        return Err(AppError::Validation("Task title is required".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let id = Uuid::new_v4().to_string();
    let ts = now_iso();
    let status = input.status.unwrap_or_else(|| "todo".into());
    let completed_at = if status == "done" { Some(ts.clone()) } else { None };
    conn.execute(
        "INSERT INTO tasks (id, title, description, status, priority, category, start_date, due_date, due_time, estimated_minutes, goal_id, project_id, roadmap_id, event_id, recurrence_rule, notes, completed_at, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?18)",
        params![
            id,
            input.title.trim(),
            input.description.unwrap_or_default(),
            status,
            input.priority.unwrap_or_else(|| "medium".into()),
            input.category.unwrap_or_else(|| "Personal".into()),
            input.start_date,
            input.due_date,
            input.due_time,
            input.estimated_minutes,
            input.goal_id,
            input.project_id,
            input.roadmap_id,
            input.event_id,
            input.recurrence_rule,
            input.notes.unwrap_or_default(),
            completed_at,
            ts
        ],
    )?;
    if let Some(tags) = input.tags {
        for tag in tags {
            let trimmed = tag.trim();
            if !trimmed.is_empty() {
                conn.execute(
                    "INSERT INTO task_tags (id, task_id, tag) VALUES (?1, ?2, ?3)",
                    params![Uuid::new_v4().to_string(), id, trimmed],
                )?;
            }
        }
    }
    write_audit(&conn, "user", "task_created", "task", Some(&id), json!({ "title": input.title }));
    Ok(id)
}

#[tauri::command]
pub fn update_task(state: State<AppState>, id: String, input: TaskInput) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let ts = now_iso();
    let status = input.status.unwrap_or_else(|| "todo".into());
    let prev_status: String = conn.query_row("SELECT status FROM tasks WHERE id = ?1", params![id], |r| r.get(0)).unwrap_or_default();
    let completed_at = if status == "done" { Some(ts.clone()) } else { None };
    conn.execute(
        "UPDATE tasks SET title = ?1, description = ?2, status = ?3, priority = ?4, category = ?5, start_date = ?6, due_date = ?7, due_time = ?8, estimated_minutes = ?9, goal_id = ?10, project_id = ?11, roadmap_id = ?12, event_id = ?13, recurrence_rule = ?14, notes = ?15, completed_at = ?16, updated_at = ?17 WHERE id = ?18",
        params![
            input.title.trim(),
            input.description.unwrap_or_default(),
            status,
            input.priority.unwrap_or_else(|| "medium".into()),
            input.category.unwrap_or_else(|| "Personal".into()),
            input.start_date,
            input.due_date,
            input.due_time,
            input.estimated_minutes,
            input.goal_id,
            input.project_id,
            input.roadmap_id,
            input.event_id,
            input.recurrence_rule,
            input.notes.unwrap_or_default(),
            completed_at,
            ts,
            id
        ],
    )?;
    if let Some(tags) = input.tags {
        conn.execute("DELETE FROM task_tags WHERE task_id = ?1", params![id])?;
        for tag in tags {
            let trimmed = tag.trim();
            if !trimmed.is_empty() {
                conn.execute(
                    "INSERT INTO task_tags (id, task_id, tag) VALUES (?1, ?2, ?3)",
                    params![Uuid::new_v4().to_string(), id, trimmed],
                )?;
            }
        }
    }
    if prev_status != "done" && status == "done" {
        award_xp_and_check_achievements(&conn, "task_done", Some(&id), 15);
    }
    Ok(())
}

#[tauri::command]
pub fn set_task_status(state: State<AppState>, id: String, status: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let prev: String = conn.query_row("SELECT status FROM tasks WHERE id = ?1", params![id], |r| r.get(0)).unwrap_or_default();
    let ts = now_iso();
    let completed_at = if status == "done" { Some(ts.clone()) } else { None };
    conn.execute(
        "UPDATE tasks SET status = ?1, completed_at = ?2, updated_at = ?3 WHERE id = ?4",
        params![status, completed_at, ts, id],
    )?;
    if prev != "done" && status == "done" {
        award_xp_and_check_achievements(&conn, "task_done", Some(&id), 15);
    }
    Ok(())
}

#[tauri::command]
pub fn delete_task(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("UPDATE tasks SET is_deleted = 1, updated_at = ?1 WHERE id = ?2", params![now_iso(), id])?;
    Ok(())
}

#[tauri::command]
pub fn add_task_subtask(
    state: State<AppState>,
    task_id: String,
    title: String,
    estimated_minutes: Option<i64>,
) -> AppResult<String> {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("Subtask title is required".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let id = Uuid::new_v4().to_string();
    let order: i64 = conn.query_row("SELECT COALESCE(MAX(sort_order), -1) + 1 FROM task_subtasks WHERE task_id = ?1", params![task_id], |r| r.get(0)).unwrap_or(0);
    let est = estimated_minutes.filter(|&m| m > 0 && m <= 1440);
    conn.execute(
        "INSERT INTO task_subtasks (id, task_id, title, completed, sort_order, estimated_minutes) VALUES (?1, ?2, ?3, 0, ?4, ?5)",
        params![id, task_id, trimmed, order, est],
    )?;
    Ok(id)
}

#[tauri::command]
pub fn toggle_task_subtask(state: State<AppState>, id: String, completed: bool) -> AppResult<bool> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let prev: i32 = conn
        .query_row("SELECT completed FROM task_subtasks WHERE id = ?1", params![id], |r| r.get(0))
        .unwrap_or(0);
    conn.execute("UPDATE task_subtasks SET completed = ?1 WHERE id = ?2", params![completed as i32, id])?;
    let mut awarded = false;
    if prev == 0 && completed {
        let already: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM xp_events WHERE source_type = 'subtask_done' AND source_id = ?1",
                params![id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if already == 0 {
            award_xp_and_check_achievements(&conn, "subtask_done", Some(&id), 5);
            awarded = true;
        }
    }
    Ok(awarded)
}

#[tauri::command]
pub fn update_task_subtask(state: State<AppState>, id: String, title: String) -> AppResult<()> {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("Subtask title is required".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("UPDATE task_subtasks SET title = ?1 WHERE id = ?2", params![trimmed, id])?;
    Ok(())
}

#[tauri::command]
pub fn set_task_subtask_estimate(
    state: State<AppState>,
    id: String,
    estimated_minutes: Option<i64>,
) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let est = estimated_minutes.filter(|&m| m > 0 && m <= 1440);
    conn.execute(
        "UPDATE task_subtasks SET estimated_minutes = ?1 WHERE id = ?2",
        params![est, id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn reorder_task_subtasks(
    state: State<AppState>,
    task_id: String,
    ordered_ids: Vec<String>,
) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    for (idx, sub_id) in ordered_ids.iter().enumerate() {
        conn.execute(
            "UPDATE task_subtasks SET sort_order = ?1 WHERE id = ?2 AND task_id = ?3",
            params![idx as i64, sub_id, task_id],
        )?;
    }
    Ok(())
}

#[tauri::command]
pub fn promote_subtask_to_task(state: State<AppState>, id: String) -> AppResult<String> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let (task_id, title, completed, est): (String, String, i32, Option<i64>) = conn.query_row(
        "SELECT task_id, title, completed, estimated_minutes FROM task_subtasks WHERE id = ?1",
        params![id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;
    let (priority, category, due_date, goal_id, project_id): (
        String,
        String,
        Option<String>,
        Option<String>,
        Option<String>,
    ) = conn.query_row(
        "SELECT priority, category, due_date, goal_id, project_id FROM tasks WHERE id = ?1",
        params![task_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
    )?;
    let new_id = Uuid::new_v4().to_string();
    let ts = now_iso();
    let status = if completed == 1 { "done" } else { "todo" };
    let completed_at = if completed == 1 { Some(ts.clone()) } else { None };
    conn.execute(
        "INSERT INTO tasks (id, title, description, status, priority, category, due_date, estimated_minutes, goal_id, project_id, notes, completed_at, created_at, updated_at)
         VALUES (?1, ?2, '', ?3, ?4, ?5, ?6, ?7, ?8, ?9, '', ?10, ?11, ?11)",
        params![new_id, title, status, priority, category, due_date, est, goal_id, project_id, completed_at, ts],
    )?;
    conn.execute("DELETE FROM task_subtasks WHERE id = ?1", params![id])?;
    write_audit(&conn, "user", "subtask_promoted", "task", Some(&new_id), json!({ "title": title, "from_task_id": task_id }));
    Ok(new_id)
}

#[tauri::command]
pub fn delete_task_subtask(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM task_subtasks WHERE id = ?1", params![id])?;
    Ok(())
}

// ---------------- CALENDAR ----------------

#[derive(Debug, Deserialize)]
pub struct EventInput {
    pub title: String,
    pub description: Option<String>,
    pub calendar_type: Option<String>,
    pub color: Option<String>,
    pub start_at: String,
    pub end_at: String,
    pub all_day: Option<bool>,
    pub location: Option<String>,
    pub reminder_minutes: Option<i64>,
    pub recurrence_frequency: Option<String>,
}

#[tauri::command]
pub fn list_events(state: State<AppState>) -> AppResult<Vec<Value>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT e.id, e.title, e.description, e.calendar_type, e.color, e.start_at, e.end_at, e.all_day, e.location, e.reminder_minutes, r.frequency, e.created_at
         FROM calendar_events e
         LEFT JOIN event_recurrences r ON e.recurrence_id = r.id
         WHERE e.is_deleted = 0
         ORDER BY e.start_at ASC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(json!({
            "id": r.get::<_, String>(0)?,
            "title": r.get::<_, String>(1)?,
            "description": r.get::<_, String>(2)?,
            "calendar_type": r.get::<_, String>(3)?,
            "color": r.get::<_, String>(4)?,
            "start_at": r.get::<_, String>(5)?,
            "end_at": r.get::<_, String>(6)?,
            "all_day": r.get::<_, i32>(7)? == 1,
            "location": r.get::<_, String>(8)?,
            "reminder_minutes": r.get::<_, Option<i64>>(9)?,
            "recurrence_frequency": r.get::<_, Option<String>>(10)?,
            "created_at": r.get::<_, String>(11)?,
        }))
    })?;
    Ok(rows.filter_map(|x| x.ok()).collect())
}

#[tauri::command]
pub fn create_event(state: State<AppState>, input: EventInput) -> AppResult<String> {
    if input.title.trim().is_empty() {
        return Err(AppError::Validation("Event title is required".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let rec_id = if let Some(freq) = input.recurrence_frequency.filter(|f| !f.is_empty() && f != "none") {
        let rid = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO event_recurrences (id, frequency, interval_val) VALUES (?1, ?2, 1)",
            params![rid, freq],
        )?;
        Some(rid)
    } else {
        None
    };
    let id = Uuid::new_v4().to_string();
    let ts = now_iso();
    conn.execute(
        "INSERT INTO calendar_events (id, title, description, calendar_type, color, start_at, end_at, all_day, location, reminder_minutes, recurrence_id, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)",
        params![
            id,
            input.title.trim(),
            input.description.unwrap_or_default(),
            input.calendar_type.unwrap_or_else(|| "personal".into()),
            input.color.unwrap_or_else(|| "sky".into()),
            input.start_at,
            input.end_at,
            input.all_day.unwrap_or(false) as i32,
            input.location.unwrap_or_default(),
            input.reminder_minutes,
            rec_id,
            ts
        ],
    )?;
    Ok(id)
}

#[tauri::command]
pub fn update_event(state: State<AppState>, id: String, input: EventInput) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute(
        "UPDATE calendar_events SET title = ?1, description = ?2, calendar_type = ?3, color = ?4, start_at = ?5, end_at = ?6, all_day = ?7, location = ?8, reminder_minutes = ?9, updated_at = ?10 WHERE id = ?11",
        params![
            input.title.trim(),
            input.description.unwrap_or_default(),
            input.calendar_type.unwrap_or_else(|| "personal".into()),
            input.color.unwrap_or_else(|| "sky".into()),
            input.start_at,
            input.end_at,
            input.all_day.unwrap_or(false) as i32,
            input.location.unwrap_or_default(),
            input.reminder_minutes,
            now_iso(),
            id
        ],
    )?;
    Ok(())
}

#[tauri::command]
pub fn delete_event(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("UPDATE calendar_events SET is_deleted = 1, updated_at = ?1 WHERE id = ?2", params![now_iso(), id])?;
    Ok(())
}

// ---------------- HABITS ----------------

#[derive(Debug, Deserialize)]
pub struct HabitInput {
    pub name: String,
    pub description: Option<String>,
    pub category: Option<String>,
    pub habit_type: Option<String>,
    pub target_value: Option<f64>,
    pub unit: Option<String>,
    pub color: Option<String>,
    pub icon: Option<String>,
    pub reminder_time: Option<String>,
    pub goal_id: Option<String>,
    pub frequency: Option<String>,
    pub target_per_week: Option<i64>,
}

#[tauri::command]
pub fn list_habits(state: State<AppState>) -> AppResult<Vec<Value>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT h.id, h.name, h.description, h.category, h.habit_type, h.target_value, h.unit, h.color, h.icon, h.reminder_time, h.goal_id, COALESCE(s.frequency, 'daily'), COALESCE(s.target_per_week, 7), h.created_at
         FROM habits h
         LEFT JOIN habit_schedules s ON h.id = s.habit_id
         WHERE h.archived = 0
         ORDER BY h.created_at ASC",
    )?;
    let mut habits: Vec<Value> = stmt
        .query_map([], |r| {
            Ok(json!({
                "id": r.get::<_, String>(0)?,
                "name": r.get::<_, String>(1)?,
                "description": r.get::<_, String>(2)?,
                "category": r.get::<_, String>(3)?,
                "habit_type": r.get::<_, String>(4)?,
                "target_value": r.get::<_, f64>(5)?,
                "unit": r.get::<_, String>(6)?,
                "color": r.get::<_, String>(7)?,
                "icon": r.get::<_, String>(8)?,
                "reminder_time": r.get::<_, Option<String>>(9)?,
                "goal_id": r.get::<_, Option<String>>(10)?,
                "frequency": r.get::<_, String>(11)?,
                "target_per_week": r.get::<_, i64>(12)?,
                "created_at": r.get::<_, String>(13)?,
            }))
        })?
        .filter_map(|x| x.ok())
        .collect();

    let since = (Local::now().date_naive() - Duration::days(35)).format("%Y-%m-%d").to_string();
    for h in &mut habits {
        if let Some(hid) = h.get("id").and_then(|v| v.as_str()).map(|s| s.to_string()) {
            let (cur, best) = compute_habit_streak(&conn, &hid);
            let logs: Vec<Value> = conn
                .prepare("SELECT log_date, value, status, note FROM habit_logs WHERE habit_id = ?1 AND log_date >= ?2 ORDER BY log_date ASC")?
                .query_map(params![hid, since], |r| Ok(json!({ "log_date": r.get::<_, String>(0)?, "value": r.get::<_, f64>(1)?, "status": r.get::<_, String>(2)?, "note": r.get::<_, String>(3)? })))?
                .filter_map(|x| x.ok())
                .collect();
            let completed_30: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM habit_logs WHERE habit_id = ?1 AND log_date >= ?2 AND status = 'completed'",
                    params![hid, (Local::now().date_naive() - Duration::days(29)).format("%Y-%m-%d").to_string()],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            h["current_streak"] = json!(cur);
            h["best_streak"] = json!(best);
            h["completion_rate_30d"] = json!(((completed_30 as f64 / 30.0) * 100.0).round() as i64);
            h["logs"] = Value::Array(logs);
        }
    }
    Ok(habits)
}

#[tauri::command]
pub fn create_habit(state: State<AppState>, input: HabitInput) -> AppResult<String> {
    if input.name.trim().is_empty() {
        return Err(AppError::Validation("Habit name is required".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let id = Uuid::new_v4().to_string();
    let ts = now_iso();
    conn.execute(
        "INSERT INTO habits (id, name, description, category, habit_type, target_value, unit, color, icon, reminder_time, goal_id, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)",
        params![
            id,
            input.name.trim(),
            input.description.unwrap_or_default(),
            input.category.unwrap_or_else(|| "Health".into()),
            input.habit_type.unwrap_or_else(|| "binary".into()),
            input.target_value.unwrap_or(1.0).max(0.1),
            input.unit.unwrap_or_default(),
            input.color.unwrap_or_else(|| "mint".into()),
            input.icon.unwrap_or_else(|| "sparkles".into()),
            input.reminder_time,
            input.goal_id,
            ts
        ],
    )?;
    conn.execute(
        "INSERT INTO habit_schedules (id, habit_id, frequency, target_per_week) VALUES (?1, ?2, ?3, ?4)",
        params![Uuid::new_v4().to_string(), id, input.frequency.unwrap_or_else(|| "daily".into()), input.target_per_week.unwrap_or(7)],
    )?;
    Ok(id)
}

#[tauri::command]
pub fn delete_habit(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("UPDATE habits SET archived = 1, updated_at = ?1 WHERE id = ?2", params![now_iso(), id])?;
    Ok(())
}

#[tauri::command]
pub fn log_habit(
    state: State<AppState>,
    habit_id: String,
    log_date: String,
    value: f64,
    status: String,
    note: Option<String>,
) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute(
        "INSERT INTO habit_logs (id, habit_id, log_date, value, status, note, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(habit_id, log_date) DO UPDATE SET value = excluded.value, status = excluded.status, note = excluded.note",
        params![Uuid::new_v4().to_string(), habit_id, log_date, value, status, note.unwrap_or_default(), now_iso()],
    )?;
    if status == "completed" {
        award_xp_and_check_achievements(&conn, "habit_log", Some(&habit_id), 10);
        let (cur, _best) = compute_habit_streak(&conn, &habit_id);
        for (code, thresh) in [("habit_streak_7", 7), ("habit_streak_14", 14), ("habit_streak_30", 30)] {
            if cur >= thresh {
                if let Ok((aid, xp)) = conn.query_row("SELECT id, xp_reward FROM achievements WHERE code = ?1", params![code], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))) {
                    let rows = conn.execute("INSERT OR IGNORE INTO user_rewards (id, achievement_id, unlocked_at, source_info) VALUES (?1, ?2, ?3, ?4)", params![Uuid::new_v4().to_string(), aid, now_iso(), format!("streak={cur}")]).unwrap_or(0);
                    if rows > 0 {
                        let _ = conn.execute("INSERT INTO xp_events (id, source_type, source_id, xp, created_at) VALUES (?1, 'achievement', ?2, ?3, ?4)", params![Uuid::new_v4().to_string(), aid, xp, now_iso()]);
                    }
                }
            }
        }
    }
    Ok(())
}
