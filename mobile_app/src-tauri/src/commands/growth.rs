use chrono::{Datelike, Duration, Local, NaiveDate};
use rusqlite::params;
use serde::Deserialize;
use serde_json::{json, Value};
use tauri::State;
use uuid::Uuid;

use crate::database::{award_xp_and_check_achievements, now_iso, today_iso, AppState};
use crate::error::{AppError, AppResult};

// ---------------- NOTES & KNOWLEDGE ----------------

#[tauri::command]
pub fn list_note_folders(state: State<AppState>) -> AppResult<Vec<Value>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT f.id, f.name, f.parent_id, f.color, f.sort_order, f.exclude_from_rag,
                (SELECT COUNT(*) FROM notes n WHERE n.folder_id = f.id AND n.is_deleted = 0) AS note_count
         FROM note_folders f
         ORDER BY f.sort_order ASC, f.name ASC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, Option<String>>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, i64>(4)?,
            r.get::<_, i32>(5)? == 1,
            r.get::<_, i64>(6)?,
        ))
    })?;
    // Deduplicate folders by case-insensitive trimmed name (guards against sync-merged defaults)
    let mut by_name: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
    let mut deduped: Vec<Value> = Vec::new();
    for row in rows.filter_map(|x| x.ok()) {
        let (id, name, parent_id, color, sort_order, exclude_from_rag, note_count) = row;
        let key = name.trim().to_lowercase();
        if let Some(&idx) = by_name.get(&key) {
            let existing_count = deduped[idx]["note_count"].as_i64().unwrap_or(0);
            if note_count > existing_count {
                deduped[idx] = json!({
                    "id": id,
                    "name": name,
                    "parent_id": parent_id,
                    "color": color,
                    "sort_order": sort_order,
                    "exclude_from_rag": exclude_from_rag,
                    "note_count": existing_count + note_count,
                });
            } else {
                deduped[idx]["note_count"] = json!(existing_count + note_count);
            }
        } else {
            let idx = deduped.len();
            by_name.insert(key, idx);
            deduped.push(json!({
                "id": id,
                "name": name,
                "parent_id": parent_id,
                "color": color,
                "sort_order": sort_order,
                "exclude_from_rag": exclude_from_rag,
                "note_count": note_count,
            }));
        }
    }
    Ok(deduped)
}

#[tauri::command]
pub fn update_note_folder(state: State<AppState>, id: String, name: String) -> AppResult<()> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("Folder name is required".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("UPDATE note_folders SET name = ?1 WHERE id = ?2", params![trimmed, id])?;
    Ok(())
}

#[tauri::command]
pub fn delete_note_folder(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("UPDATE notes SET folder_id = NULL WHERE folder_id = ?1", params![id])?;
    conn.execute("DELETE FROM note_folders WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn create_note_folder(state: State<AppState>, name: String, parent_id: Option<String>, color: Option<String>) -> AppResult<String> {
    if name.trim().is_empty() {
        return Err(AppError::Validation("Folder name is required".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO note_folders (id, name, parent_id, color, sort_order, exclude_from_rag, created_at) VALUES (?1, ?2, ?3, ?4, 99, 0, ?5)",
        params![id, name.trim(), parent_id, color.unwrap_or_else(|| "lavender".into()), now_iso()],
    )?;
    Ok(id)
}

#[tauri::command]
pub fn toggle_folder_rag_exclusion(state: State<AppState>, id: String, exclude: bool) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("UPDATE note_folders SET exclude_from_rag = ?1 WHERE id = ?2", params![exclude as i32, id])?;
    Ok(())
}

fn sync_wikilinks(conn: &rusqlite::Connection, source_note_id: &str, content: &str) {
    let _ = conn.execute("DELETE FROM note_links WHERE source_note_id = ?1", params![source_note_id]);
    let mut rest = content;
    while let Some(start) = rest.find("[[") {
        let after = &rest[start + 2..];
        if let Some(end) = after.find("]]") {
            let link_title = after[..end].trim();
            if !link_title.is_empty() {
                if let Ok(target_id) = conn.query_row(
                    "SELECT id FROM notes WHERE lower(title) = lower(?1) AND is_deleted = 0 AND id != ?2 LIMIT 1",
                    params![link_title, source_note_id],
                    |r| r.get::<_, String>(0),
                ) {
                    let _ = conn.execute(
                        "INSERT OR IGNORE INTO note_links (id, source_note_id, target_note_id) VALUES (?1, ?2, ?3)",
                        params![Uuid::new_v4().to_string(), source_note_id, target_id],
                    );
                }
            }
            rest = &after[end + 2..];
        } else {
            break;
        }
    }
}

#[tauri::command]
pub fn list_notes(state: State<AppState>, folder_id: Option<String>, search: Option<String>) -> AppResult<Vec<Value>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT id, folder_id, title, content, is_pinned, is_favorite, created_at, updated_at FROM notes WHERE is_deleted = 0 ORDER BY is_pinned DESC, updated_at DESC",
    )?;
    let q = search.unwrap_or_default().to_lowercase();
    let mut notes: Vec<Value> = stmt
        .query_map([], |r| {
            Ok(json!({
                "id": r.get::<_, String>(0)?,
                "folder_id": r.get::<_, Option<String>>(1)?,
                "title": r.get::<_, String>(2)?,
                "content": r.get::<_, String>(3)?,
                "is_pinned": r.get::<_, i32>(4)? == 1,
                "is_favorite": r.get::<_, i32>(5)? == 1,
                "created_at": r.get::<_, String>(6)?,
                "updated_at": r.get::<_, String>(7)?,
            }))
        })?
        .filter_map(|x| x.ok())
        .filter(|n| {
            if let Some(ref fid) = folder_id {
                if !fid.is_empty() && n["folder_id"].as_str() != Some(fid.as_str()) {
                    return false;
                }
            }
            if !q.is_empty() {
                let t = n["title"].as_str().unwrap_or("").to_lowercase();
                let c = n["content"].as_str().unwrap_or("").to_lowercase();
                return t.contains(&q) || c.contains(&q);
            }
            true
        })
        .collect();

    for n in &mut notes {
        if let Some(nid) = n["id"].as_str().map(|s| s.to_string()) {
            let backlinks: Vec<Value> = conn
                .prepare("SELECT n.id, n.title FROM note_links l JOIN notes n ON l.source_note_id = n.id WHERE l.target_note_id = ?1 AND n.is_deleted = 0")?
                .query_map(params![nid], |r| Ok(json!({ "id": r.get::<_, String>(0)?, "title": r.get::<_, String>(1)? })))?
                .filter_map(|x| x.ok())
                .collect();
            let tags: Vec<String> = conn
                .prepare("SELECT tag FROM note_tags WHERE note_id = ?1")?
                .query_map(params![nid], |r| r.get(0))?
                .filter_map(|x| x.ok())
                .collect();
            n["backlinks"] = Value::Array(backlinks);
            n["tags"] = json!(tags);
        }
    }
    Ok(notes)
}

#[tauri::command]
pub fn upsert_note(
    state: State<AppState>,
    id: Option<String>,
    folder_id: Option<String>,
    title: String,
    content: String,
    is_pinned: Option<bool>,
    is_favorite: Option<bool>,
    tags: Option<Vec<String>>,
) -> AppResult<String> {
    if title.trim().is_empty() {
        return Err(AppError::Validation("Note title is required".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let ts = now_iso();
    let nid = if let Some(existing_id) = id {
        if let Ok((old_title, old_content)) = conn.query_row(
            "SELECT title, content FROM notes WHERE id = ?1",
            params![existing_id],
            |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
        ) {
            if old_content != content || old_title != title {
                let _ = conn.execute(
                    "INSERT INTO note_revisions (id, note_id, title, content, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![Uuid::new_v4().to_string(), existing_id, old_title, old_content, ts],
                );
            }
        }
        conn.execute(
            "UPDATE notes SET folder_id = ?1, title = ?2, content = ?3, is_pinned = ?4, is_favorite = ?5, updated_at = ?6 WHERE id = ?7",
            params![folder_id, title.trim(), content, is_pinned.unwrap_or(false) as i32, is_favorite.unwrap_or(false) as i32, ts, existing_id],
        )?;
        existing_id
    } else {
        let new_id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO notes (id, folder_id, title, content, is_pinned, is_favorite, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
            params![new_id, folder_id, title.trim(), content, is_pinned.unwrap_or(false) as i32, is_favorite.unwrap_or(false) as i32, ts],
        )?;
        award_xp_and_check_achievements(&conn, "note_created", Some(&new_id), 10);
        new_id
    };

    if let Some(tag_list) = tags {
        conn.execute("DELETE FROM note_tags WHERE note_id = ?1", params![nid])?;
        for t in tag_list {
            let tr = t.trim();
            if !tr.is_empty() {
                conn.execute("INSERT INTO note_tags (id, note_id, tag) VALUES (?1, ?2, ?3)", params![Uuid::new_v4().to_string(), nid, tr])?;
            }
        }
    }
    sync_wikilinks(&conn, &nid, &content);
    Ok(nid)
}

#[tauri::command]
pub fn delete_note(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("UPDATE notes SET is_deleted = 1, updated_at = ?1 WHERE id = ?2", params![now_iso(), id])?;
    Ok(())
}

// ---------------- LEARNING ----------------

fn sync_skill_level_from_logs(conn: &rusqlite::Connection, skill_id: &str) {
    if let Ok(target_hours) = conn.query_row(
        "SELECT target_hours FROM skills WHERE id = ?1",
        params![skill_id],
        |r| r.get::<_, i64>(0),
    ) {
        let mins: i64 = conn
            .query_row(
                "SELECT COALESCE(SUM(duration_minutes), 0) FROM learning_sessions WHERE skill_id = ?1",
                params![skill_id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let target_mins = (target_hours.max(1) * 60) as f64;
        let pct = ((mins as f64 / target_mins) * 100.0).round().clamp(0.0, 100.0) as i64;
        let _ = conn.execute(
            "UPDATE skills SET current_level = ?1, updated_at = ?2 WHERE id = ?3",
            params![pct, now_iso(), skill_id],
        );
    }
}

fn compute_study_streak(conn: &rusqlite::Connection) -> i64 {
    let dates: std::collections::HashSet<chrono::NaiveDate> = conn
        .prepare("SELECT DISTINCT session_date FROM learning_sessions")
        .ok()
        .and_then(|mut s| {
            s.query_map([], |r| r.get::<_, String>(0))
                .ok()
                .map(|it| {
                    it.filter_map(|x| x.ok())
                        .filter_map(|d| chrono::NaiveDate::parse_from_str(&d, "%Y-%m-%d").ok())
                        .collect()
                })
        })
        .unwrap_or_default();

    let today = Local::now().date_naive();
    let mut cursor = if dates.contains(&today) {
        today
    } else {
        today - Duration::days(1)
    };
    let mut streak = 0i64;
    while dates.contains(&cursor) {
        streak += 1;
        cursor -= Duration::days(1);
    }
    streak
}

#[tauri::command]
pub fn get_learning_overview(state: State<AppState>) -> AppResult<Value> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let skills: Vec<Value> = conn
        .prepare("SELECT id, name, category, current_level, target_hours, notes, color FROM skills ORDER BY created_at ASC")?
        .query_map([], |r| {
            let sid: String = r.get(0)?;
            Ok(json!({
                "id": sid,
                "name": r.get::<_, String>(1)?,
                "category": r.get::<_, String>(2)?,
                "current_level": r.get::<_, i64>(3)?,
                "target_hours": r.get::<_, i64>(4)?,
                "notes": r.get::<_, String>(5)?,
                "color": r.get::<_, String>(6)?,
            }))
        })?
        .filter_map(|x| x.ok())
        .map(|mut s| {
            let sid = s["id"].as_str().unwrap_or("");
            let target_hours = s["target_hours"].as_i64().unwrap_or(1).max(1);
            let mins: i64 = conn
                .query_row("SELECT COALESCE(SUM(duration_minutes), 0) FROM learning_sessions WHERE skill_id = ?1", params![sid], |r| r.get(0))
                .unwrap_or(0);
            let calculated_pct = ((mins as f64 / (target_hours * 60) as f64) * 100.0)
                .round()
                .clamp(0.0, 100.0) as i64;
            s["logged_minutes"] = json!(mins);
            s["calculated_level"] = json!(calculated_pct);
            s
        })
        .collect();

    let courses: Vec<Value> = conn
        .prepare("SELECT id, roadmap_id, title, platform, total_lessons, completed_lessons, status, url_note FROM courses ORDER BY created_at DESC")?
        .query_map([], |r| Ok(json!({
            "id": r.get::<_, String>(0)?,
            "roadmap_id": r.get::<_, Option<String>>(1)?,
            "title": r.get::<_, String>(2)?,
            "platform": r.get::<_, String>(3)?,
            "total_lessons": r.get::<_, i64>(4)?,
            "completed_lessons": r.get::<_, i64>(5)?,
            "status": r.get::<_, String>(6)?,
            "url_note": r.get::<_, String>(7)?,
        })))?
        .filter_map(|x| x.ok())
        .collect();

    let sessions: Vec<Value> = conn
        .prepare(
            "SELECT ls.id, ls.skill_id, ls.course_id, ls.session_date, ls.duration_minutes, ls.topic, ls.notes, s.name, c.title
             FROM learning_sessions ls
             LEFT JOIN skills s ON ls.skill_id = s.id
             LEFT JOIN courses c ON ls.course_id = c.id
             ORDER BY ls.session_date DESC, ls.created_at DESC
             LIMIT 50",
        )?
        .query_map([], |r| Ok(json!({
            "id": r.get::<_, String>(0)?,
            "skill_id": r.get::<_, Option<String>>(1)?,
            "course_id": r.get::<_, Option<String>>(2)?,
            "session_date": r.get::<_, String>(3)?,
            "duration_minutes": r.get::<_, i64>(4)?,
            "topic": r.get::<_, String>(5)?,
            "notes": r.get::<_, String>(6)?,
            "skill_name": r.get::<_, Option<String>>(7)?,
            "course_title": r.get::<_, Option<String>>(8)?,
        })))?
        .filter_map(|x| x.ok())
        .collect();

    let total_minutes: i64 = conn
        .query_row("SELECT COALESCE(SUM(duration_minutes), 0) FROM learning_sessions", [], |r| r.get(0))
        .unwrap_or(0);
    let week_start = (Local::now().date_naive() - Duration::days(6)).format("%Y-%m-%d").to_string();
    let week_minutes: i64 = conn
        .query_row(
            "SELECT COALESCE(SUM(duration_minutes), 0) FROM learning_sessions WHERE session_date >= ?1",
            params![week_start],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let active_courses: i64 = conn
        .query_row("SELECT COUNT(*) FROM courses WHERE status != 'completed'", [], |r| r.get(0))
        .unwrap_or(0);
    let study_streak = compute_study_streak(&conn);

    Ok(json!({
        "skills": skills,
        "courses": courses,
        "sessions": sessions,
        "total_minutes": total_minutes,
        "week_minutes": week_minutes,
        "active_courses": active_courses,
        "study_streak": study_streak,
    }))
}

#[tauri::command]
pub fn create_skill(state: State<AppState>, name: String, category: String, target_hours: i64, current_level: i64, color: Option<String>) -> AppResult<String> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let id = Uuid::new_v4().to_string();
    let ts = now_iso();
    conn.execute(
        "INSERT INTO skills (id, name, category, current_level, target_hours, color, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
        params![id, name.trim(), category, current_level.clamp(0, 100), target_hours.max(1), color.unwrap_or_else(|| "sky".into()), ts],
    )?;
    Ok(id)
}

#[tauri::command]
pub fn update_skill(
    state: State<AppState>,
    id: String,
    name: String,
    category: String,
    target_hours: i64,
    color: Option<String>,
) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute(
        "UPDATE skills SET name = ?1, category = ?2, target_hours = ?3, color = COALESCE(?4, color), updated_at = ?5 WHERE id = ?6",
        params![name.trim(), category.trim(), target_hours.max(1), color, now_iso(), id],
    )?;
    sync_skill_level_from_logs(&conn, &id);
    Ok(())
}

#[tauri::command]
pub fn update_skill_level(state: State<AppState>, id: String, current_level: i64) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("UPDATE skills SET current_level = ?1, updated_at = ?2 WHERE id = ?3", params![current_level.clamp(0, 100), now_iso(), id])?;
    Ok(())
}

#[tauri::command]
pub fn delete_skill(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM skills WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn create_course(state: State<AppState>, title: String, platform: String, total_lessons: i64) -> AppResult<String> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO courses (id, title, platform, total_lessons, completed_lessons, status, created_at) VALUES (?1, ?2, ?3, ?4, 0, 'in_progress', ?5)",
        params![id, title.trim(), platform, total_lessons.max(1), now_iso()],
    )?;
    Ok(id)
}

#[tauri::command]
pub fn update_course(
    state: State<AppState>,
    id: String,
    title: String,
    platform: String,
    total_lessons: i64,
    completed_lessons: i64,
) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let tot = total_lessons.max(1);
    let comp = completed_lessons.clamp(0, tot);
    let status = if comp >= tot { "completed" } else { "in_progress" };
    conn.execute(
        "UPDATE courses SET title = ?1, platform = ?2, total_lessons = ?3, completed_lessons = ?4, status = ?5 WHERE id = ?6",
        params![title.trim(), platform.trim(), tot, comp, status, id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn delete_course(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM courses WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn update_course_progress(state: State<AppState>, id: String, completed_lessons: i64, total_lessons: i64) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let clamped = completed_lessons.clamp(0, total_lessons.max(1));
    let status = if clamped >= total_lessons && total_lessons > 0 { "completed" } else { "in_progress" };
    conn.execute("UPDATE courses SET completed_lessons = ?1, status = ?2 WHERE id = ?3", params![clamped, status, id])?;
    Ok(())
}

#[tauri::command]
pub fn add_learning_session(state: State<AppState>, skill_id: Option<String>, course_id: Option<String>, session_date: String, duration_minutes: i64, topic: String, notes: Option<String>) -> AppResult<String> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO learning_sessions (id, skill_id, course_id, session_date, duration_minutes, topic, notes, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![id, skill_id, course_id, session_date, duration_minutes.max(1), topic.trim(), notes.unwrap_or_default(), now_iso()],
    )?;
    if let Some(ref sid) = skill_id {
        sync_skill_level_from_logs(&conn, sid);
    }
    award_xp_and_check_achievements(&conn, "learning_session", Some(&id), 15);
    Ok(id)
}

#[tauri::command]
pub fn update_learning_session(
    state: State<AppState>,
    id: String,
    skill_id: Option<String>,
    course_id: Option<String>,
    session_date: String,
    duration_minutes: i64,
    topic: String,
    notes: Option<String>,
) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let prev_skill: Option<String> = conn
        .query_row("SELECT skill_id FROM learning_sessions WHERE id = ?1", params![id], |r| r.get(0))
        .ok()
        .flatten();
    conn.execute(
        "UPDATE learning_sessions SET skill_id = ?1, course_id = ?2, session_date = ?3, duration_minutes = ?4, topic = ?5, notes = ?6 WHERE id = ?7",
        params![skill_id, course_id, session_date, duration_minutes.max(1), topic.trim(), notes.unwrap_or_default(), id],
    )?;
    if let Some(ref ps) = prev_skill {
        sync_skill_level_from_logs(&conn, ps);
    }
    if let Some(ref ns) = skill_id {
        sync_skill_level_from_logs(&conn, ns);
    }
    Ok(())
}

#[tauri::command]
pub fn delete_learning_session(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let prev_skill: Option<String> = conn
        .query_row("SELECT skill_id FROM learning_sessions WHERE id = ?1", params![id], |r| r.get(0))
        .ok()
        .flatten();
    conn.execute("DELETE FROM learning_sessions WHERE id = ?1", params![id])?;
    if let Some(ref ps) = prev_skill {
        sync_skill_level_from_logs(&conn, ps);
    }
    Ok(())
}

// ---------------- ACADEMICS ----------------

#[tauri::command]
pub fn get_academics_overview(state: State<AppState>) -> AppResult<Value> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let subjects: Vec<Value> = conn
        .prepare("SELECT id, semester, code, name, credits, instructor, color, notes, COALESCE(target_attendance, 75) FROM academic_subjects ORDER BY semester ASC, name ASC")?
        .query_map([], |r| Ok(json!({
            "id": r.get::<_, String>(0)?,
            "semester": r.get::<_, String>(1)?,
            "code": r.get::<_, String>(2)?,
            "name": r.get::<_, String>(3)?,
            "credits": r.get::<_, i64>(4)?,
            "instructor": r.get::<_, String>(5)?,
            "color": r.get::<_, String>(6)?,
            "notes": r.get::<_, String>(7)?,
            "target_attendance": r.get::<_, i64>(8)?,
        })))?
        .filter_map(|x| x.ok())
        .map(|mut s| {
            let sid = s["id"].as_str().unwrap_or("");
            let total: i64 = conn.query_row("SELECT COUNT(*) FROM attendance_records WHERE subject_id = ?1 AND status != 'excused'", params![sid], |r| r.get(0)).unwrap_or(0);
            let present: i64 = conn.query_row("SELECT COUNT(*) FROM attendance_records WHERE subject_id = ?1 AND status = 'present'", params![sid], |r| r.get(0)).unwrap_or(0);
            s["attendance_total"] = json!(total);
            s["attendance_present"] = json!(present);
            s
        })
        .collect();

    let assignments: Vec<Value> = conn
        .prepare("SELECT id, subject_id, title, assignment_type, due_date, status, score, max_score, notes FROM assignments ORDER BY due_date IS NULL, due_date ASC")?
        .query_map([], |r| Ok(json!({
            "id": r.get::<_, String>(0)?,
            "subject_id": r.get::<_, String>(1)?,
            "title": r.get::<_, String>(2)?,
            "assignment_type": r.get::<_, String>(3)?,
            "due_date": r.get::<_, Option<String>>(4)?,
            "status": r.get::<_, String>(5)?,
            "score": r.get::<_, Option<f64>>(6)?,
            "max_score": r.get::<_, Option<f64>>(7)?,
            "notes": r.get::<_, String>(8)?,
        })))?
        .filter_map(|x| x.ok())
        .collect();

    Ok(json!({ "subjects": subjects, "assignments": assignments }))
}

#[tauri::command]
pub fn create_academic_subject(
    state: State<AppState>,
    semester: String,
    code: String,
    name: String,
    credits: i64,
    instructor: Option<String>,
    color: Option<String>,
    target_attendance: Option<i64>,
) -> AppResult<String> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO academic_subjects (id, semester, code, name, credits, instructor, color, target_attendance, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            id,
            semester.trim(),
            code.trim(),
            name.trim(),
            credits.max(1),
            instructor.unwrap_or_default().trim().to_string(),
            color.unwrap_or_else(|| "sky".into()),
            target_attendance.unwrap_or(75).clamp(1, 100),
            now_iso()
        ],
    )?;
    Ok(id)
}

#[tauri::command]
pub fn update_academic_subject(
    state: State<AppState>,
    id: String,
    semester: String,
    code: String,
    name: String,
    credits: i64,
    instructor: Option<String>,
    target_attendance: Option<i64>,
) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute(
        "UPDATE academic_subjects SET semester = ?1, code = ?2, name = ?3, credits = ?4, instructor = ?5, target_attendance = ?6 WHERE id = ?7",
        params![
            semester.trim(),
            code.trim(),
            name.trim(),
            credits.max(1),
            instructor.unwrap_or_default().trim().to_string(),
            target_attendance.unwrap_or(75).clamp(1, 100),
            id
        ],
    )?;
    Ok(())
}

#[tauri::command]
pub fn create_assignment(state: State<AppState>, subject_id: String, title: String, assignment_type: String, due_date: Option<String>) -> AppResult<String> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO assignments (id, subject_id, title, assignment_type, due_date, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 'pending', ?6)",
        params![id, subject_id, title.trim(), assignment_type, due_date, now_iso()],
    )?;
    Ok(id)
}

#[tauri::command]
pub fn update_assignment(
    state: State<AppState>,
    id: String,
    subject_id: String,
    title: String,
    assignment_type: String,
    due_date: Option<String>,
    status: Option<String>,
) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute(
        "UPDATE assignments SET subject_id = ?1, title = ?2, assignment_type = ?3, due_date = ?4, status = COALESCE(?5, status) WHERE id = ?6",
        params![subject_id, title.trim(), assignment_type, due_date, status, id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn delete_assignment(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM assignments WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn set_assignment_status(state: State<AppState>, id: String, status: String, score: Option<f64>, max_score: Option<f64>) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("UPDATE assignments SET status = ?1, score = ?2, max_score = ?3 WHERE id = ?4", params![status, score, max_score, id])?;
    Ok(())
}

#[tauri::command]
pub fn record_attendance(state: State<AppState>, subject_id: String, record_date: String, status: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute(
        "INSERT INTO attendance_records (id, subject_id, record_date, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![Uuid::new_v4().to_string(), subject_id, record_date, status, now_iso()],
    )?;
    Ok(())
}

#[tauri::command]
pub fn undo_last_attendance(state: State<AppState>, subject_id: String) -> AppResult<Option<String>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let last: Option<(String, String)> = conn
        .query_row(
            "SELECT id, status FROM attendance_records WHERE subject_id = ?1 ORDER BY rowid DESC LIMIT 1",
            params![subject_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .ok();
    if let Some((rid, status)) = last {
        conn.execute("DELETE FROM attendance_records WHERE id = ?1", params![rid])?;
        Ok(Some(status))
    } else {
        Ok(None)
    }
}

#[tauri::command]
pub fn delete_academic_subject(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM academic_subjects WHERE id = ?1", params![id])?;
    Ok(())
}

// ---------------- PROJECTS ----------------

#[derive(Debug, Deserialize)]
pub struct ProjectInput {
    pub name: String,
    pub description: Option<String>,
    pub category: Option<String>,
    pub status: Option<String>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub progress: Option<i64>,
    pub goal_id: Option<String>,
    pub color: Option<String>,
    pub notes: Option<String>,
}

#[tauri::command]
pub fn list_projects(state: State<AppState>) -> AppResult<Vec<Value>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut projects: Vec<Value> = conn
        .prepare("SELECT id, name, description, category, status, start_date, end_date, progress, goal_id, color, notes, created_at, updated_at FROM projects WHERE is_deleted = 0 ORDER BY updated_at DESC")?
        .query_map([], |r| Ok(json!({
            "id": r.get::<_, String>(0)?,
            "name": r.get::<_, String>(1)?,
            "description": r.get::<_, String>(2)?,
            "category": r.get::<_, String>(3)?,
            "status": r.get::<_, String>(4)?,
            "start_date": r.get::<_, Option<String>>(5)?,
            "end_date": r.get::<_, Option<String>>(6)?,
            "progress": r.get::<_, i64>(7)?,
            "goal_id": r.get::<_, Option<String>>(8)?,
            "color": r.get::<_, String>(9)?,
            "notes": r.get::<_, String>(10)?,
            "created_at": r.get::<_, String>(11)?,
            "updated_at": r.get::<_, String>(12)?,
        })))?
        .filter_map(|x| x.ok())
        .collect();

    for p in &mut projects {
        if let Some(pid) = p["id"].as_str().map(|s| s.to_string()) {
            let tasks: Vec<Value> = conn
                .prepare("SELECT id, title, status, priority, due_date FROM project_tasks WHERE project_id = ?1 ORDER BY sort_order ASC, created_at ASC")?
                .query_map(params![pid], |r| Ok(json!({ "id": r.get::<_, String>(0)?, "title": r.get::<_, String>(1)?, "status": r.get::<_, String>(2)?, "priority": r.get::<_, String>(3)?, "due_date": r.get::<_, Option<String>>(4)? })))?
                .filter_map(|x| x.ok())
                .collect();
            p["tasks"] = Value::Array(tasks);
        }
    }
    Ok(projects)
}

#[tauri::command]
pub fn create_project(state: State<AppState>, input: ProjectInput) -> AppResult<String> {
    if input.name.trim().is_empty() {
        return Err(AppError::Validation("Project name is required".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let id = Uuid::new_v4().to_string();
    let ts = now_iso();
    conn.execute(
        "INSERT INTO projects (id, name, description, category, status, start_date, end_date, progress, goal_id, color, notes, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)",
        params![
            id,
            input.name.trim(),
            input.description.unwrap_or_default(),
            input.category.unwrap_or_else(|| "Personal".into()),
            input.status.unwrap_or_else(|| "active".into()),
            input.start_date,
            input.end_date,
            input.progress.unwrap_or(0).clamp(0, 100),
            input.goal_id,
            input.color.unwrap_or_else(|| "lavender".into()),
            input.notes.unwrap_or_default(),
            ts
        ],
    )?;
    award_xp_and_check_achievements(&conn, "project_created", Some(&id), 20);
    Ok(id)
}

#[tauri::command]
pub fn update_project(state: State<AppState>, id: String, input: ProjectInput) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute(
        "UPDATE projects SET name = ?1, description = ?2, category = ?3, status = ?4, start_date = ?5, end_date = ?6, progress = ?7, goal_id = ?8, color = ?9, notes = ?10, updated_at = ?11 WHERE id = ?12",
        params![
            input.name.trim(),
            input.description.unwrap_or_default(),
            input.category.unwrap_or_else(|| "Personal".into()),
            input.status.unwrap_or_else(|| "active".into()),
            input.start_date,
            input.end_date,
            input.progress.unwrap_or(0).clamp(0, 100),
            input.goal_id,
            input.color.unwrap_or_else(|| "lavender".into()),
            input.notes.unwrap_or_default(),
            now_iso(),
            id
        ],
    )?;
    Ok(())
}

#[tauri::command]
pub fn delete_project(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("UPDATE projects SET is_deleted = 1, updated_at = ?1 WHERE id = ?2", params![now_iso(), id])?;
    Ok(())
}

#[tauri::command]
pub fn add_project_task(state: State<AppState>, project_id: String, title: String, priority: Option<String>, due_date: Option<String>) -> AppResult<String> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO project_tasks (id, project_id, title, status, priority, due_date, created_at) VALUES (?1, ?2, ?3, 'todo', ?4, ?5, ?6)",
        params![id, project_id, title.trim(), priority.unwrap_or_else(|| "medium".into()), due_date, now_iso()],
    )?;
    Ok(id)
}

fn recompute_project_progress(conn: &rusqlite::Connection, pid: &str) -> i64 {
    let total: i64 = conn
        .query_row("SELECT COUNT(*) FROM project_tasks WHERE project_id = ?1", params![pid], |r| r.get(0))
        .unwrap_or(0);
    let done: i64 = conn
        .query_row("SELECT COUNT(*) FROM project_tasks WHERE project_id = ?1 AND status = 'done'", params![pid], |r| r.get(0))
        .unwrap_or(0);
    let pct = if total > 0 { (done * 100) / total } else { 0 };
    let _ = conn.execute(
        "UPDATE projects SET progress = ?1, updated_at = ?2 WHERE id = ?3",
        params![pct, now_iso(), pid],
    );
    pct
}

#[tauri::command]
pub fn set_project_task_status(state: State<AppState>, id: String, status: String) -> AppResult<i64> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let pid: String = conn.query_row("SELECT project_id FROM project_tasks WHERE id = ?1", params![id], |r| r.get(0))?;
    conn.execute("UPDATE project_tasks SET status = ?1 WHERE id = ?2", params![status, id])?;
    Ok(recompute_project_progress(&conn, &pid))
}

#[tauri::command]
pub fn update_project_task(state: State<AppState>, id: String, title: String) -> AppResult<()> {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("Task title is required".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let pid: String = conn.query_row("SELECT project_id FROM project_tasks WHERE id = ?1", params![id], |r| r.get(0))?;
    conn.execute("UPDATE project_tasks SET title = ?1 WHERE id = ?2", params![trimmed, id])?;
    conn.execute("UPDATE projects SET updated_at = ?1 WHERE id = ?2", params![now_iso(), pid])?;
    Ok(())
}

#[tauri::command]
pub fn delete_project_task(state: State<AppState>, id: String) -> AppResult<i64> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let pid: String = conn.query_row("SELECT project_id FROM project_tasks WHERE id = ?1", params![id], |r| r.get(0))?;
    conn.execute("DELETE FROM project_tasks WHERE id = ?1", params![id])?;
    Ok(recompute_project_progress(&conn, &pid))
}

// ---------------- FOCUS MODE ----------------

#[tauri::command]
pub fn list_focus_sessions(state: State<AppState>) -> AppResult<Vec<Value>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT f.id, f.task_id, f.project_id, f.skill_id, f.session_type, f.planned_minutes, f.actual_minutes, f.status, f.distraction_notes, f.started_at, f.ended_at,
                t.title, p.name, s.name
         FROM focus_sessions f
         LEFT JOIN tasks t ON f.task_id = t.id
         LEFT JOIN projects p ON f.project_id = p.id
         LEFT JOIN skills s ON f.skill_id = s.id
         ORDER BY f.started_at DESC
         LIMIT 50",
    )?;
    let rows = stmt.query_map([], |r| Ok(json!({
        "id": r.get::<_, String>(0)?,
        "task_id": r.get::<_, Option<String>>(1)?,
        "project_id": r.get::<_, Option<String>>(2)?,
        "skill_id": r.get::<_, Option<String>>(3)?,
        "session_type": r.get::<_, String>(4)?,
        "planned_minutes": r.get::<_, i64>(5)?,
        "actual_minutes": r.get::<_, i64>(6)?,
        "status": r.get::<_, String>(7)?,
        "distraction_notes": r.get::<_, String>(8)?,
        "started_at": r.get::<_, String>(9)?,
        "ended_at": r.get::<_, Option<String>>(10)?,
        "task_title": r.get::<_, Option<String>>(11)?,
        "project_name": r.get::<_, Option<String>>(12)?,
        "skill_name": r.get::<_, Option<String>>(13)?,
    })))?;
    Ok(rows.filter_map(|x| x.ok()).collect())
}

#[tauri::command]
pub fn record_focus_session(
    state: State<AppState>,
    task_id: Option<String>,
    project_id: Option<String>,
    skill_id: Option<String>,
    session_type: String,
    planned_minutes: i64,
    actual_minutes: i64,
    status: String,
    distraction_notes: Option<String>,
    started_at: String,
) -> AppResult<String> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let id = Uuid::new_v4().to_string();
    let ts = now_iso();
    let safe_actual = actual_minutes.max(0);
    conn.execute(
        "INSERT INTO focus_sessions (id, task_id, project_id, skill_id, session_type, planned_minutes, actual_minutes, status, distraction_notes, started_at, ended_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
        params![
            id,
            task_id,
            project_id,
            skill_id,
            session_type,
            planned_minutes.max(1),
            safe_actual,
            status,
            distraction_notes.unwrap_or_default(),
            started_at,
            ts
        ],
    )?;
    if status == "completed" && (session_type == "pomodoro" || session_type == "deep_work" || session_type == "custom") {
        if let Some(ref sid) = skill_id {
            if !sid.is_empty() && safe_actual > 0 {
                let topic = if session_type == "deep_work" {
                    "Deep Work Focus Session"
                } else {
                    "Focus Mode Session"
                };
                let _ = conn.execute(
                    "INSERT INTO learning_sessions (id, skill_id, course_id, session_date, duration_minutes, topic, notes, created_at) VALUES (?1, ?2, NULL, ?3, ?4, ?5, ?6, ?7)",
                    params![Uuid::new_v4().to_string(), sid, today_iso(), safe_actual, topic, "Logged from Focus Mode", ts],
                );
                sync_skill_level_from_logs(&conn, sid);
            }
        }
        award_xp_and_check_achievements(&conn, "focus_session", Some(&id), (safe_actual.max(5) / 2).min(60));
    }
    Ok(id)
}

#[tauri::command]
pub fn delete_focus_session(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM focus_sessions WHERE id = ?1", params![id])?;
    Ok(())
}

// ---------------- ANALYTICS & GAMIFICATION ----------------

#[tauri::command]
pub fn get_analytics_report(state: State<AppState>, days: Option<i64>) -> AppResult<Value> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let window = days.unwrap_or(30).clamp(7, 365);
    let today_date = Local::now().date_naive();
    let since_date = today_date - Duration::days(window - 1);
    let prev_since_date = since_date - Duration::days(window);
    let prev_until_date = since_date - Duration::days(1);

    let since = since_date.format("%Y-%m-%d").to_string();
    let prev_since = prev_since_date.format("%Y-%m-%d").to_string();
    let prev_until = prev_until_date.format("%Y-%m-%d").to_string();
    let today = today_iso();

    let tasks_done: i64 = conn.query_row("SELECT COUNT(*) FROM tasks WHERE is_deleted = 0 AND status = 'done' AND substr(completed_at, 1, 10) >= ?1", params![since], |r| r.get(0)).unwrap_or(0);
    let prev_tasks_done: i64 = conn.query_row("SELECT COUNT(*) FROM tasks WHERE is_deleted = 0 AND status = 'done' AND substr(completed_at, 1, 10) BETWEEN ?1 AND ?2", params![prev_since, prev_until], |r| r.get(0)).unwrap_or(0);
    let tasks_open: i64 = conn.query_row("SELECT COUNT(*) FROM tasks WHERE is_deleted = 0 AND status != 'done'", [], |r| r.get(0)).unwrap_or(0);

    let focus_minutes: i64 = conn.query_row("SELECT COALESCE(SUM(actual_minutes), 0) FROM focus_sessions WHERE status = 'completed' AND session_type IN ('pomodoro','deep_work','custom') AND substr(started_at, 1, 10) >= ?1", params![since], |r| r.get(0)).unwrap_or(0);
    let prev_focus_minutes: i64 = conn.query_row("SELECT COALESCE(SUM(actual_minutes), 0) FROM focus_sessions WHERE status = 'completed' AND session_type IN ('pomodoro','deep_work','custom') AND substr(started_at, 1, 10) BETWEEN ?1 AND ?2", params![prev_since, prev_until], |r| r.get(0)).unwrap_or(0);

    let learning_minutes: i64 = conn.query_row("SELECT COALESCE(SUM(duration_minutes), 0) FROM learning_sessions WHERE session_date >= ?1", params![since], |r| r.get(0)).unwrap_or(0);
    let prev_learning_minutes: i64 = conn.query_row("SELECT COALESCE(SUM(duration_minutes), 0) FROM learning_sessions WHERE session_date BETWEEN ?1 AND ?2", params![prev_since, prev_until], |r| r.get(0)).unwrap_or(0);

    let habit_completions: i64 = conn.query_row("SELECT COUNT(*) FROM habit_logs WHERE status = 'completed' AND log_date >= ?1", params![since], |r| r.get(0)).unwrap_or(0);
    let prev_habit_completions: i64 = conn.query_row("SELECT COUNT(*) FROM habit_logs WHERE status = 'completed' AND log_date BETWEEN ?1 AND ?2", params![prev_since, prev_until], |r| r.get(0)).unwrap_or(0);

    let avg_mood: f64 = conn.query_row("SELECT COALESCE(AVG(mood_score), 0.0) FROM mood_logs WHERE log_date >= ?1", params![since], |r| r.get(0)).unwrap_or(0.0);
    let prev_avg_mood: f64 = conn.query_row("SELECT COALESCE(AVG(mood_score), 0.0) FROM mood_logs WHERE log_date BETWEEN ?1 AND ?2", params![prev_since, prev_until], |r| r.get(0)).unwrap_or(0.0);

    let avg_sleep_min: f64 = conn.query_row("SELECT COALESCE(AVG(duration_minutes), 0.0) FROM sleep_logs WHERE log_date >= ?1", params![since], |r| r.get(0)).unwrap_or(0.0);
    let prev_avg_sleep_min: f64 = conn.query_row("SELECT COALESCE(AVG(duration_minutes), 0.0) FROM sleep_logs WHERE log_date BETWEEN ?1 AND ?2", params![prev_since, prev_until], |r| r.get(0)).unwrap_or(0.0);

    let income_minor: i64 = conn.query_row("SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE tx_type = 'income' AND tx_date >= ?1", params![since], |r| r.get(0)).unwrap_or(0);
    let prev_income_minor: i64 = conn.query_row("SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE tx_type = 'income' AND tx_date BETWEEN ?1 AND ?2", params![prev_since, prev_until], |r| r.get(0)).unwrap_or(0);

    let expense_minor: i64 = conn.query_row("SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE tx_type = 'expense' AND tx_date >= ?1", params![since], |r| r.get(0)).unwrap_or(0);
    let prev_expense_minor: i64 = conn.query_row("SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE tx_type = 'expense' AND tx_date BETWEEN ?1 AND ?2", params![prev_since, prev_until], |r| r.get(0)).unwrap_or(0);

    let daily_trend: Vec<Value> = {
        let count_days = window.min(31);
        let mut arr = Vec::new();
        for offset in (0..count_days).rev() {
            let dt = today_date - Duration::days(offset);
            let d = dt.format("%Y-%m-%d").to_string();
            let nice_label = format!("{} {}", dt.format("%b"), dt.day());
            let td: i64 = conn.query_row("SELECT COUNT(*) FROM tasks WHERE is_deleted = 0 AND status = 'done' AND substr(completed_at, 1, 10) = ?1", params![d], |r| r.get(0)).unwrap_or(0);
            let fm: i64 = conn.query_row("SELECT COALESCE(SUM(actual_minutes), 0) FROM focus_sessions WHERE status = 'completed' AND session_type IN ('pomodoro','deep_work','custom') AND substr(started_at, 1, 10) = ?1", params![d], |r| r.get(0)).unwrap_or(0);
            let mood: Option<i64> = conn.query_row("SELECT mood_score FROM mood_logs WHERE log_date = ?1", params![d], |r| r.get(0)).ok();
            let sleep_hrs: Option<f64> = conn
                .query_row("SELECT duration_minutes FROM sleep_logs WHERE log_date = ?1", params![d], |r| r.get::<_, i64>(0))
                .ok()
                .map(|m| ((m as f64 / 60.0) * 10.0).round() / 10.0);
            let hl: i64 = conn.query_row("SELECT COUNT(*) FROM habit_logs WHERE status = 'completed' AND log_date = ?1", params![d], |r| r.get(0)).unwrap_or(0);
            arr.push(json!({ "date": d, "label": nice_label, "tasks_done": td, "focus_minutes": fm, "mood": mood, "sleep_hours": sleep_hrs, "habits_done": hl }));
        }
        arr
    };

    let goal_breakdown: Vec<Value> = conn
        .prepare("SELECT category, COUNT(*), COALESCE(AVG(progress), 0) FROM goals WHERE is_deleted = 0 GROUP BY category")?
        .query_map([], |r| Ok(json!({ "category": r.get::<_, String>(0)?, "count": r.get::<_, i64>(1)?, "avg_progress": (r.get::<_, f64>(2)?).round() })))?
        .filter_map(|x| x.ok())
        .collect();

    let expense_by_category: Vec<Value> = conn
        .prepare("SELECT category, COALESCE(SUM(amount_minor), 0) FROM transactions WHERE tx_type = 'expense' AND tx_date >= ?1 GROUP BY category ORDER BY 2 DESC")?
        .query_map(params![since], |r| Ok(json!({ "category": r.get::<_, String>(0)?, "amount_minor": r.get::<_, i64>(1)? })))?
        .filter_map(|x| x.ok())
        .collect();

    let learning_by_skill: Vec<Value> = conn
        .prepare(
            "SELECT COALESCE(s.name, 'General'), COALESCE(SUM(ls.duration_minutes), 0)
             FROM learning_sessions ls
             LEFT JOIN skills s ON ls.skill_id = s.id
             WHERE ls.session_date >= ?1
             GROUP BY COALESCE(s.name, 'General')
             ORDER BY 2 DESC
             LIMIT 8",
        )?
        .query_map(params![since], |r| Ok(json!({ "skill": r.get::<_, String>(0)?, "minutes": r.get::<_, i64>(1)? })))?
        .filter_map(|x| x.ok())
        .collect();

    Ok(json!({
        "window_days": window,
        "since": since,
        "until": today,
        "tasks_done": tasks_done,
        "prev_tasks_done": prev_tasks_done,
        "tasks_open": tasks_open,
        "focus_minutes": focus_minutes,
        "prev_focus_minutes": prev_focus_minutes,
        "learning_minutes": learning_minutes,
        "prev_learning_minutes": prev_learning_minutes,
        "habit_completions": habit_completions,
        "prev_habit_completions": prev_habit_completions,
        "avg_mood": (avg_mood * 10.0).round() / 10.0,
        "prev_avg_mood": (prev_avg_mood * 10.0).round() / 10.0,
        "avg_sleep_hours": ((avg_sleep_min / 60.0) * 10.0).round() / 10.0,
        "prev_avg_sleep_hours": ((prev_avg_sleep_min / 60.0) * 10.0).round() / 10.0,
        "income_minor": income_minor,
        "prev_income_minor": prev_income_minor,
        "expense_minor": expense_minor,
        "prev_expense_minor": prev_expense_minor,
        "net_minor": income_minor - expense_minor,
        "prev_net_minor": prev_income_minor - prev_expense_minor,
        "daily_trend": daily_trend,
        "goal_breakdown": goal_breakdown,
        "expense_by_category": expense_by_category,
        "learning_by_skill": learning_by_skill,
    }))
}

fn best_habit_streak(conn: &rusqlite::Connection) -> i64 {
    let mut habit_ids: Vec<String> = Vec::new();
    if let Ok(mut stmt) = conn.prepare("SELECT id FROM habits WHERE is_archived = 0") {
        if let Ok(rows) = stmt.query_map([], |r| r.get::<_, String>(0)) {
            habit_ids = rows.filter_map(|x| x.ok()).collect();
        }
    }
    let mut best = 0i64;
    for hid in habit_ids {
        let dates: Vec<NaiveDate> = conn
            .prepare("SELECT DISTINCT log_date FROM habit_logs WHERE habit_id = ?1 AND status = 'completed' ORDER BY log_date ASC")
            .ok()
            .and_then(|mut s| {
                s.query_map(params![hid], |r| r.get::<_, String>(0))
                    .ok()
                    .map(|it| {
                        it.filter_map(|x| x.ok())
                            .filter_map(|d| NaiveDate::parse_from_str(&d, "%Y-%m-%d").ok())
                            .collect()
                    })
            })
            .unwrap_or_default();
        let mut cur = 0i64;
        let mut prev: Option<NaiveDate> = None;
        for d in dates {
            if let Some(p) = prev {
                if (d - p).num_days() == 1 {
                    cur += 1;
                } else {
                    cur = 1;
                }
            } else {
                cur = 1;
            }
            if cur > best {
                best = cur;
            }
            prev = Some(d);
        }
    }
    best
}

fn current_progress_for_achievement(conn: &rusqlite::Connection, code: &str, max_streak: i64) -> i64 {
    match code {
        "first_task" | "task_10" | "task_50" | "task_100" => conn.query_row("SELECT COUNT(*) FROM tasks WHERE status = 'done' AND is_deleted = 0", [], |r| r.get(0)).unwrap_or(0),
        "first_habit" => conn.query_row("SELECT COUNT(*) FROM habit_logs WHERE status = 'completed'", [], |r| r.get(0)).unwrap_or(0),
        "habit_streak_7" | "habit_streak_14" | "habit_streak_30" => max_streak,
        "goal_created" => conn.query_row("SELECT COUNT(*) FROM goals WHERE is_deleted = 0", [], |r| r.get(0)).unwrap_or(0),
        "milestone_5" => conn.query_row("SELECT COUNT(*) FROM goal_milestones WHERE completed = 1", [], |r| r.get(0)).unwrap_or(0),
        "goal_crusher" | "goal_crusher_3" => conn.query_row("SELECT COUNT(*) FROM goals WHERE progress >= 100 AND is_deleted = 0", [], |r| r.get(0)).unwrap_or(0),
        "first_focus" | "focus_master" | "focus_20" | "focus_50" => conn.query_row("SELECT COUNT(*) FROM focus_sessions WHERE status = 'completed' AND session_type IN ('pomodoro','deep_work','custom')", [], |r| r.get(0)).unwrap_or(0),
        "first_note" | "note_10" => conn.query_row("SELECT COUNT(*) FROM notes WHERE is_deleted = 0", [], |r| r.get(0)).unwrap_or(0),
        "learn_5" => conn.query_row("SELECT COUNT(*) FROM learning_sessions", [], |r| r.get(0)).unwrap_or(0),
        "first_project" => conn.query_row("SELECT COUNT(*) FROM projects WHERE is_deleted = 0", [], |r| r.get(0)).unwrap_or(0),
        "first_journal" => conn.query_row("SELECT COUNT(*) FROM journal_entries", [], |r| r.get(0)).unwrap_or(0),
        "mood_7" => conn.query_row("SELECT COUNT(DISTINCT log_date) FROM mood_logs", [], |r| r.get(0)).unwrap_or(0),
        "water_first" | "water_10" => conn.query_row("SELECT COUNT(*) FROM water_logs", [], |r| r.get(0)).unwrap_or(0),
        "sleep_7" => conn.query_row("SELECT COUNT(*) FROM sleep_logs", [], |r| r.get(0)).unwrap_or(0),
        "workout_5" => conn.query_row("SELECT COUNT(*) FROM exercise_logs", [], |r| r.get(0)).unwrap_or(0),
        "health_custom_5" => conn.query_row("SELECT COUNT(*) FROM health_metric_logs", [], |r| r.get(0)).unwrap_or(0),
        "finance_discipline" => conn.query_row("SELECT COUNT(*) FROM transactions", [], |r| r.get(0)).unwrap_or(0),
        "budget_first" => conn.query_row("SELECT COUNT(*) FROM budgets", [], |r| r.get(0)).unwrap_or(0),
        "savings_first" => conn.query_row("SELECT COUNT(*) FROM savings_goals", [], |r| r.get(0)).unwrap_or(0),
        _ => 0,
    }
}

#[tauri::command]
pub fn get_gamification_status(state: State<AppState>) -> AppResult<Value> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let total_xp: i64 = conn.query_row("SELECT COALESCE(SUM(xp), 0) FROM xp_events", [], |r| r.get(0)).unwrap_or(0);
    let level = (total_xp / 250) + 1;
    let xp_in_level = total_xp % 250;
    let max_streak = best_habit_streak(&conn);

    let achievements: Vec<Value> = conn
        .prepare(
            "SELECT a.id, a.code, a.title, a.description, a.category, a.xp_reward, a.icon, a.color, a.target_value, r.unlocked_at
             FROM achievements a
             LEFT JOIN user_rewards r ON a.id = r.achievement_id
             ORDER BY r.unlocked_at IS NULL, a.xp_reward ASC",
        )?
        .query_map([], |r| {
            let code: String = r.get(1)?;
            let target: i64 = r.get(8)?;
            let unlocked_at: Option<String> = r.get(9)?;
            let unlocked = unlocked_at.is_some();
            let current_raw = current_progress_for_achievement(&conn, &code, max_streak);
            let current_value = if unlocked { target.max(current_raw) } else { current_raw.min(target) };
            Ok(json!({
                "id": r.get::<_, String>(0)?,
                "code": code,
                "title": r.get::<_, String>(2)?,
                "description": r.get::<_, String>(3)?,
                "category": r.get::<_, String>(4)?,
                "xp_reward": r.get::<_, i64>(5)?,
                "icon": r.get::<_, String>(6)?,
                "color": r.get::<_, String>(7)?,
                "target_value": target,
                "current_value": current_value,
                "unlocked_at": unlocked_at,
                "unlocked": unlocked,
            }))
        })?
        .filter_map(|x| x.ok())
        .collect();

    let recent_xp: Vec<Value> = {
        let mut stmt = conn.prepare(
            "SELECT id, source_type, source_id, xp, created_at FROM xp_events ORDER BY created_at DESC LIMIT 30",
        )?;
        let raw_rows: Vec<(String, String, Option<String>, i64, String)> = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))?
            .filter_map(|x| x.ok())
            .collect();

        raw_rows
            .into_iter()
            .map(|(id, source_type, source_id, xp, created_at)| {
                let sid = source_id.as_deref().unwrap_or("");
                let (source_title, category): (Option<String>, &str) = match source_type.as_str() {
                    "task_done" => (
                        conn.query_row("SELECT title FROM tasks WHERE id = ?1", params![sid], |r| r.get(0)).ok(),
                        "Productivity",
                    ),
                    "subtask_done" => (
                        conn.query_row("SELECT title FROM task_subtasks WHERE id = ?1", params![sid], |r| r.get(0)).ok(),
                        "Productivity",
                    ),
                    "note_created" => (
                        conn.query_row("SELECT title FROM notes WHERE id = ?1", params![sid], |r| r.get(0)).ok(),
                        "Knowledge",
                    ),
                    "achievement" => (
                        conn.query_row("SELECT title FROM achievements WHERE id = ?1", params![sid], |r| r.get(0)).ok(),
                        "Achievement",
                    ),
                    "goal_created" | "goal_completed" => (
                        conn.query_row("SELECT title FROM goals WHERE id = ?1", params![sid], |r| r.get(0)).ok(),
                        "Goals",
                    ),
                    "milestone_done" => (
                        conn.query_row("SELECT title FROM goal_milestones WHERE id = ?1", params![sid], |r| r.get(0)).ok(),
                        "Goals",
                    ),
                    "habit_log" => (
                        conn.query_row("SELECT name FROM habits WHERE id = ?1", params![sid], |r| r.get(0)).ok(),
                        "Habits",
                    ),
                    "journal_entry" => (
                        conn.query_row(
                            "SELECT NULLIF(title, '') FROM journal_entries WHERE id = ?1",
                            params![sid],
                            |r| r.get::<_, Option<String>>(0),
                        )
                        .ok()
                        .flatten(),
                        "Wellness",
                    ),
                    "project_created" => (
                        conn.query_row("SELECT name FROM projects WHERE id = ?1", params![sid], |r| r.get(0)).ok(),
                        "Projects",
                    ),
                    "learning_session" => (
                        conn.query_row("SELECT topic FROM learning_sessions WHERE id = ?1", params![sid], |r| r.get(0)).ok(),
                        "Learning",
                    ),
                    "focus_session" => (
                        conn.query_row(
                            "SELECT CASE session_type WHEN 'deep_work' THEN 'Deep Work Session' ELSE 'Pomodoro Session' END FROM focus_sessions WHERE id = ?1",
                            params![sid],
                            |r| r.get(0),
                        )
                        .ok(),
                        "Focus",
                    ),
                    "transaction" => (
                        conn.query_row(
                            "SELECT COALESCE(NULLIF(merchant, ''), category) FROM transactions WHERE id = ?1",
                            params![sid],
                            |r| r.get(0),
                        )
                        .ok(),
                        "Finance",
                    ),
                    "budget" => (Some("Monthly Budget".to_string()), "Finance"),
                    "savings_goal" => (
                        conn.query_row("SELECT name FROM savings_goals WHERE id = ?1", params![sid], |r| r.get(0)).ok(),
                        "Finance",
                    ),
                    "mood_log" => (Some("Daily Mood Check-in".to_string()), "Wellness"),
                    "water_log" => (Some("Water Intake".to_string()), "Wellness"),
                    "sleep_log" => (Some("Sleep Log".to_string()), "Wellness"),
                    "exercise" => (Some("Workout Logged".to_string()), "Wellness"),
                    "health_metric" => (
                        conn.query_row("SELECT name FROM health_metrics WHERE id = ?1", params![sid], |r| r.get(0)).ok(),
                        "Wellness",
                    ),
                    _ => (None, "Activity"),
                };
                json!({
                    "id": id,
                    "source_type": source_type,
                    "source_title": source_title,
                    "category": category,
                    "xp": xp,
                    "created_at": created_at,
                })
            })
            .collect()
    };

    Ok(json!({
        "total_xp": total_xp,
        "level": level,
        "xp_in_level": xp_in_level,
        "xp_per_level": 250,
        "achievements": achievements,
        "recent_xp": recent_xp,
    }))
}
