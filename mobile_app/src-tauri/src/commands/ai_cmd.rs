use chrono::{Duration, Utc};
use rusqlite::params;
use serde::Deserialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};
use uuid::Uuid;

use crate::ai::{
    call_single_provider, check_ollama_status, chunk_text, cosine_similarity, decode_vec,
    default_base_url, default_model_for_provider, encode_vec, fetch_provider_models,
    generate_embedding, hash_content, mask_api_key, stream_chat, ChatMessage, DecryptedApiKey,
    OllamaStatus, StreamChunkPayload,
};
use crate::database::{get_setting, now_iso, today_iso, write_audit, AppState};
use crate::error::{AppError, AppResult};
use crate::security::{decrypt_text, encrypt_text};

#[tauri::command]
pub async fn get_ollama_status(state: State<'_, AppState>) -> AppResult<OllamaStatus> {
    let url = {
        let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
        get_setting(&conn, "ollama_url", "http://127.0.0.1:11434")
    };
    Ok(check_ollama_status(&url).await)
}

#[tauri::command]
pub fn list_ai_conversations(state: State<AppState>) -> AppResult<Vec<Value>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT id, title, model, system_role, created_at, updated_at FROM ai_conversations ORDER BY updated_at DESC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(json!({
            "id": r.get::<_, String>(0)?,
            "title": r.get::<_, String>(1)?,
            "model": r.get::<_, String>(2)?,
            "system_role": r.get::<_, String>(3)?,
            "created_at": r.get::<_, String>(4)?,
            "updated_at": r.get::<_, String>(5)?,
        }))
    })?;
    Ok(rows.filter_map(|x| x.ok()).collect())
}

#[tauri::command]
pub fn create_ai_conversation(state: State<AppState>, title: Option<String>, model: String, system_role: Option<String>) -> AppResult<String> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let id = Uuid::new_v4().to_string();
    let ts = now_iso();
    conn.execute(
        "INSERT INTO ai_conversations (id, title, model, system_role, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
        params![
            id,
            title.unwrap_or_else(|| "New Chat".into()),
            model,
            system_role.unwrap_or_else(|| "assistant".into()),
            ts
        ],
    )?;
    Ok(id)
}

#[tauri::command]
pub fn rename_ai_conversation(state: State<AppState>, id: String, title: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("UPDATE ai_conversations SET title = ?1, updated_at = ?2 WHERE id = ?3", params![title.trim(), now_iso(), id])?;
    Ok(())
}

#[tauri::command]
pub fn delete_ai_conversation(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM ai_conversations WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn list_ai_messages(state: State<AppState>, conversation_id: String) -> AppResult<Vec<Value>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT id, role, content, model, sources_json, tool_calls_json, created_at FROM ai_messages WHERE conversation_id = ?1 ORDER BY created_at ASC",
    )?;
    let rows = stmt.query_map(params![conversation_id], |r| {
        Ok(json!({
            "id": r.get::<_, String>(0)?,
            "role": r.get::<_, String>(1)?,
            "content": r.get::<_, String>(2)?,
            "model": r.get::<_, Option<String>>(3)?,
            "sources_json": r.get::<_, Option<String>>(4)?,
            "tool_calls_json": r.get::<_, Option<String>>(5)?,
            "created_at": r.get::<_, String>(6)?,
        }))
    })?;
    Ok(rows.filter_map(|x| x.ok()).collect())
}

fn build_context_snapshot(conn: &rusqlite::Connection, mode: &str, key: &[u8; 32]) -> String {
    let today = today_iso();
    let tomorrow = (chrono::Local::now().date_naive() + chrono::Duration::days(1))
        .format("%Y-%m-%d")
        .to_string();
    let mut ctx = String::new();
    ctx.push_str(&format!("Current local date: {today}. Tomorrow's date: {tomorrow}.\n"));

    if mode == "planner" || mode == "assistant" || mode == "goal_coach" {
        let tasks: Vec<String> = conn
            .prepare("SELECT title, priority, status, COALESCE(due_date, 'no due date') FROM tasks WHERE is_deleted = 0 AND status != 'done' ORDER BY due_date IS NULL, due_date ASC LIMIT 20")
            .ok()
            .and_then(|mut s| {
                s.query_map([], |r| Ok(format!("- {} [priority: {}, status: {}, due: {}]", r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?))).ok().map(|it| it.filter_map(|x| x.ok()).collect())
            })
            .unwrap_or_default();
        if !tasks.is_empty() {
            ctx.push_str("\nOpen Tasks:\n");
            ctx.push_str(&tasks.join("\n"));
            ctx.push('\n');
        }

        let goals: Vec<String> = conn
            .prepare("SELECT title, category, progress, status FROM goals WHERE is_deleted = 0 LIMIT 12")
            .ok()
            .and_then(|mut s| {
                s.query_map([], |r| Ok(format!("- {} ({}, {}%, {})", r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?, r.get::<_, String>(3)?))).ok().map(|it| it.filter_map(|x| x.ok()).collect())
            })
            .unwrap_or_default();
        if !goals.is_empty() {
            ctx.push_str("\nGoals:\n");
            ctx.push_str(&goals.join("\n"));
            ctx.push('\n');
        }
    }

    if mode == "planner" || mode == "assistant" {
        let events: Vec<String> = conn
            .prepare("SELECT title, start_at, end_at FROM calendar_events WHERE is_deleted = 0 AND substr(start_at, 1, 10) >= ?1 ORDER BY start_at ASC LIMIT 10")
            .ok()
            .and_then(|mut s| {
                s.query_map(params![today], |r| Ok(format!("- {} ({} to {})", r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?))).ok().map(|it| it.filter_map(|x| x.ok()).collect())
            })
            .unwrap_or_default();
        if !events.is_empty() {
            ctx.push_str("\nUpcoming Events:\n");
            ctx.push_str(&events.join("\n"));
            ctx.push('\n');
        }
    }

    if mode == "finance" && get_setting(conn, "ai_access_finance", "true") == "true" {
        let mk = &today[..7];
        let inc: i64 = conn.query_row("SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE tx_type = 'income' AND substr(tx_date, 1, 7) = ?1", params![mk], |r| r.get(0)).unwrap_or(0);
        let exp: i64 = conn.query_row("SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE tx_type = 'expense' AND substr(tx_date, 1, 7) = ?1", params![mk], |r| r.get(0)).unwrap_or(0);
        let sym = get_setting(conn, "currency_symbol", "₹");
        ctx.push_str(&format!(
            "\nVerified Database Finance Summary for {mk} (minor-unit integer exact):\n- Income: {sym}{:.2}\n- Expense: {sym}{:.2}\n- Savings: {sym}{:.2}\n",
            inc as f64 / 100.0,
            exp as f64 / 100.0,
            (inc - exp) as f64 / 100.0
        ));
        let cats: Vec<String> = conn
            .prepare("SELECT category, COALESCE(SUM(amount_minor), 0) FROM transactions WHERE tx_type = 'expense' AND substr(tx_date, 1, 7) = ?1 GROUP BY category ORDER BY 2 DESC")
            .ok()
            .and_then(|mut s| {
                s.query_map(params![mk], |r| {
                    let c: String = r.get(0)?;
                    let amt: i64 = r.get(1)?;
                    Ok(format!("- {c}: {sym}{:.2}", amt as f64 / 100.0))
                }).ok().map(|it| it.filter_map(|x| x.ok()).collect())
            })
            .unwrap_or_default();
        if !cats.is_empty() {
            ctx.push_str("Spending by category:\n");
            ctx.push_str(&cats.join("\n"));
            ctx.push('\n');
        }
    }

    if mode == "journal" && get_setting(conn, "ai_access_journal", "false") == "true" {
        let entries: Vec<String> = conn
            .prepare("SELECT entry_date, title, content_enc, is_encrypted, mood FROM journal_entries WHERE allow_ai = 1 ORDER BY entry_date DESC LIMIT 8")
            .ok()
            .and_then(|mut s| {
                s.query_map([], |r| {
                    let date: String = r.get(0)?;
                    let title: String = r.get(1)?;
                    let raw: String = r.get(2)?;
                    let is_enc: bool = r.get::<_, i32>(3)? == 1;
                    let mood: String = r.get(4)?;
                    let text = if is_enc { decrypt_text(key, &raw).unwrap_or_default() } else { raw };
                    let snippet: String = text.chars().take(280).collect();
                    Ok(format!("- [{date}] {title} (mood: {mood}): {snippet}"))
                }).ok().map(|it| it.filter_map(|x| x.ok()).collect())
            })
            .unwrap_or_default();
        if !entries.is_empty() {
            ctx.push_str("\nPermitted Journal Reflections:\n");
            ctx.push_str(&entries.join("\n"));
            ctx.push('\n');
        }
    }

    if get_setting(conn, "ai_memory_enabled", "true") == "true" {
        let mems: Vec<String> = conn
            .prepare("SELECT key, content FROM ai_memory WHERE enabled = 1 LIMIT 12")
            .ok()
            .and_then(|mut s| s.query_map([], |r| Ok(format!("- {}: {}", r.get::<_, String>(0)?, r.get::<_, String>(1)?))).ok().map(|it| it.filter_map(|x| x.ok()).collect()))
            .unwrap_or_default();
        if !mems.is_empty() {
            ctx.push_str("\nUser Memory Preferences:\n");
            ctx.push_str(&mems.join("\n"));
            ctx.push('\n');
        }
    }

    ctx
}

#[tauri::command]
pub async fn send_ai_message(
    app: AppHandle,
    state: State<'_, AppState>,
    conversation_id: String,
    model: String,
    user_message: String,
    mode: String,
    use_rag: bool,
    request_id: String,
    temperature: Option<f32>,
    provider_mode: Option<String>,
) -> AppResult<Value> {
    let (url, embed_model, context_str, mut history, chosen_provider_mode, prev_count) = {
        let key = *state.master_key.lock().map_err(|_| AppError::Lock("key lock".into()))?;
        let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
        let url = get_setting(&conn, "ollama_url", "http://127.0.0.1:11434");
        let embed_model = get_setting(&conn, "ai_embed_model", "nomic-embed-text:latest");
        let pmode = provider_mode.unwrap_or_else(|| get_setting(&conn, "ai_provider_mode", "ollama"));
        let ctx = build_context_snapshot(&conn, &mode, &key);

        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM ai_messages WHERE conversation_id = ?1", params![conversation_id], |r| r.get(0))
            .unwrap_or(0);

        let hist: Vec<ChatMessage> = conn
            .prepare("SELECT role, content FROM ai_messages WHERE conversation_id = ?1 ORDER BY created_at DESC LIMIT 11")?
            .query_map(params![conversation_id], |r| Ok(ChatMessage { role: r.get(0)?, content: r.get(1)? }))?
            .filter_map(|x| x.ok())
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect();
        (url, embed_model, ctx, hist, pmode, count)
    };
    history.push(ChatMessage { role: "user".into(), content: user_message.clone() });

    // Optional RAG retrieval
    let mut rag_sources: Vec<Value> = Vec::new();
    let mut rag_block = String::new();
    if use_rag {
        if let Ok(q_vec) = generate_embedding(&url, &embed_model, &user_message).await {
            let dims = q_vec.len() as i64;
            let scored = {
                let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
                let mut stmt = conn.prepare(
                    "SELECT source_type, source_id, source_title, content, embedding_blob FROM document_chunks WHERE embedding_model = ?1 AND dimensions = ?2",
                )?;
                let mut items: Vec<(f32, Value)> = stmt
                    .query_map(params![embed_model, dims], |r| {
                        let blob: Vec<u8> = r.get(4)?;
                        let v = decode_vec(&blob);
                        let score = cosine_similarity(&q_vec, &v);
                        Ok((
                            score,
                            json!({
                                "source_type": r.get::<_, String>(0)?,
                                "source_id": r.get::<_, String>(1)?,
                                "source_title": r.get::<_, String>(2)?,
                                "excerpt": r.get::<_, String>(3)?.chars().take(320).collect::<String>(),
                                "score": (score * 100.0).round() / 100.0,
                            }),
                        ))
                    })?
                    .filter_map(|x| x.ok())
                    .filter(|(s, _)| *s > 0.25)
                    .collect();
                items.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
                items.truncate(4);
                items
            };
            if !scored.is_empty() {
                rag_block.push_str("\nRelevant Local Knowledge Sources:\n");
                for (_, src) in scored {
                    rag_block.push_str(&format!("- [{}] {}: {}\n", src["source_type"].as_str().unwrap_or("doc"), src["source_title"].as_str().unwrap_or("Untitled"), src["excerpt"].as_str().unwrap_or("")));
                    rag_sources.push(src);
                }
            }
        }
    }

    let role_prompt = match mode.as_str() {
        "planner" => "You are LIFE OS AI, a calm local personal daily planner. Use the real open tasks, goals, and upcoming events below to propose a realistic time-blocked schedule. Never fabricate tasks or claim you already saved changes — remind the user to approve actions.",
        "goal_coach" => "You are LIFE OS AI, a practical goal coach. Break goals into clear milestones, spot stalled goals, and suggest achievable weekly steps.",
        "journal" => "You are LIFE OS AI, a thoughtful reflection analyst. Only analyze permitted journal entries supplied below; respect privacy and avoid medical diagnoses.",
        "finance" => "You are LIFE OS AI, a careful local personal finance analyst. All numerical totals in the context below come from exact integer SQLite calculations. Never invent transactions.",
        "coder" => "You are LIFE OS AI running in programming assistant mode. Provide clean, well-explained code and practical debugging guidance.",
        _ => "You are LIFE OS AI, a strictly local, privacy-focused personal assistant inside the LIFE OS desktop application.",
    };

    let system_prompt = format!(
        "{role_prompt}\nIf the user wants to create one task, include a fenced JSON block labelled ```lifeos_tool with: {{\"tool\":\"create_task\",\"args\":{{\"title\":\"...\",\"priority\":\"medium\",\"due_date\":\"YYYY-MM-DD\",\"estimated_minutes\":60}}}}. If the user wants to create MULTIPLE tasks, include ONE fenced JSON block labelled ```lifeos_tool with: {{\"tool\":\"create_tasks\",\"args\":{{\"tasks\":[{{\"title\":\"...\",\"priority\":\"medium\",\"due_date\":\"YYYY-MM-DD\",\"estimated_minutes\":60}}]}}}}. Never claim tasks are already saved until the user approves the action. Never execute SQL. Always stay concise, helpful, and grounded in the context.\n\n{context_str}{rag_block}"
    );

    let mut messages = vec![ChatMessage { role: "system".into(), content: system_prompt }];
    messages.extend(history);

    let (assistant_text, used_model_label, rotated_keys) = if chosen_provider_mode == "cloud_rotation" {
        let keys = {
            let master = *state.master_key.lock().map_err(|_| AppError::Lock("key lock".into()))?;
            let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
            let now_str = now_iso();
            let mut stmt = conn.prepare(
                "SELECT id, provider, label, api_key_enc, base_url, model_name, cooldown_until
                 FROM ai_api_keys
                 WHERE is_active = 1
                 ORDER BY priority ASC, created_at ASC",
            )?;
            let all_active: Vec<(DecryptedApiKey, Option<String>)> = stmt
                .query_map([], |r| {
                    let enc: String = r.get(3)?;
                    let raw = decrypt_text(&master, &enc).unwrap_or_default();
                    Ok((
                        DecryptedApiKey {
                            id: r.get(0)?,
                            provider: r.get(1)?,
                            label: r.get(2)?,
                            api_key: raw,
                            base_url: r.get(4)?,
                            model_name: r.get(5)?,
                        },
                        r.get(6)?,
                    ))
                })?
                .filter_map(|x| x.ok())
                .filter(|(k, _)| !k.api_key.is_empty())
                .collect();

            if all_active.is_empty() {
                return Err(AppError::Validation(
                    "No active API keys configured. Add Gemini, OpenRouter, Groq, or custom keys in Settings → API Keys.".into(),
                ));
            }
            let ready: Vec<DecryptedApiKey> = all_active
                .iter()
                .filter(|(_, cd)| cd.as_deref().map(|s| s <= now_str.as_str()).unwrap_or(true))
                .map(|(k, _)| k.clone())
                .collect();
            if ready.is_empty() {
                // All keys were in cooldown; try them in priority order so user isn't permanently stuck
                all_active.into_iter().map(|(k, _)| k).collect()
            } else {
                ready
            }
        };

        let mut rotated_from = Vec::new();
        let mut last_err = String::new();
        let mut succeeded: Option<(String, DecryptedApiKey)> = None;

        for candidate in keys {
            match call_single_provider(&candidate, &messages, temperature.unwrap_or(0.6)).await {
                Ok(text) => {
                    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
                    let ts = now_iso();
                    let _ = conn.execute(
                        "UPDATE ai_api_keys SET status = 'active', last_error = '', cooldown_until = NULL, usage_count = usage_count + 1, last_used_at = ?1, updated_at = ?1 WHERE id = ?2",
                        params![ts, candidate.id],
                    );
                    write_audit(
                        &conn,
                        "ai_rotation",
                        "api_key_used",
                        "ai_api_key",
                        Some(&candidate.id),
                        json!({ "provider": candidate.provider, "label": candidate.label, "rotated_from": rotated_from }),
                    );
                    succeeded = Some((text, candidate));
                    break;
                }
                Err((err_msg, next_status, cooldown_sec)) => {
                    let until = (Utc::now() + Duration::seconds(cooldown_sec))
                        .format("%Y-%m-%dT%H:%M:%SZ")
                        .to_string();
                    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
                    let _ = conn.execute(
                        "UPDATE ai_api_keys SET status = ?1, last_error = ?2, cooldown_until = ?3, updated_at = ?4 WHERE id = ?5",
                        params![next_status, err_msg, until, now_iso(), candidate.id],
                    );
                    rotated_from.push(format!("{} ({})", candidate.label, next_status));
                    last_err = err_msg;
                }
            }
        }

        let Some((reply, winner)) = succeeded else {
            return Err(AppError::Ai(format!(
                "All active API keys failed during rotation. Last error: {last_err}"
            )));
        };

        let _ = app.emit(
            "ai-stream-chunk",
            StreamChunkPayload {
                request_id: request_id.clone(),
                conversation_id: conversation_id.clone(),
                token: reply.clone(),
                done: true,
                error: None,
            },
        );
        (
            reply,
            format!("{} · {} ({})", winner.provider, winner.model_name, winner.label),
            rotated_from,
        )
    } else {
        let reply = stream_chat(
            &app,
            &url,
            &model,
            messages,
            &request_id,
            &conversation_id,
            temperature.unwrap_or(0.6),
        )
        .await?;
        (reply, model.clone(), vec![])
    };

    let sources_json = if rag_sources.is_empty() {
        None
    } else {
        Some(serde_json::to_string(&rag_sources).unwrap_or_default())
    };

    let msg_id = Uuid::new_v4().to_string();
    let title_update = {
        let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
        let user_ts = now_iso();
        conn.execute(
            "INSERT INTO ai_messages (id, conversation_id, role, content, created_at) VALUES (?1, ?2, 'user', ?3, ?4)",
            params![Uuid::new_v4().to_string(), conversation_id, user_message, user_ts],
        )?;
        let new_title = if prev_count == 0 {
            let t: String = user_message.trim().chars().take(48).collect();
            conn.execute("UPDATE ai_conversations SET title = ?1, model = ?2, updated_at = ?3 WHERE id = ?4", params![t, used_model_label, now_iso(), conversation_id])?;
            Some(t)
        } else {
            conn.execute("UPDATE ai_conversations SET model = ?1, updated_at = ?2 WHERE id = ?3", params![used_model_label, now_iso(), conversation_id])?;
            None
        };
        conn.execute(
            "INSERT INTO ai_messages (id, conversation_id, role, content, model, sources_json, created_at) VALUES (?1, ?2, 'assistant', ?3, ?4, ?5, ?6)",
            params![msg_id, conversation_id, assistant_text, used_model_label, sources_json, now_iso()],
        )?;
        new_title
    };

    Ok(json!({
        "id": msg_id,
        "content": assistant_text,
        "model": used_model_label,
        "rotated_from": rotated_keys,
        "sources": rag_sources,
        "title_update": title_update,
    }))
}

#[tauri::command]
pub async fn index_knowledge_rag(state: State<'_, AppState>) -> AppResult<Value> {
    let (url, embed_model, sources_to_index) = {
        let key = *state.master_key.lock().map_err(|_| AppError::Lock("key lock".into()))?;
        let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
        let url = get_setting(&conn, "ollama_url", "http://127.0.0.1:11434");
        let embed_model = get_setting(&conn, "ai_embed_model", "nomic-embed-text:latest");
        let allow_notes = get_setting(&conn, "ai_access_notes", "true") == "true";
        let allow_journal = get_setting(&conn, "ai_access_journal", "false") == "true";

        let mut docs: Vec<(String, String, String, String, String)> = Vec::new();
        if allow_notes {
            let mut stmt = conn.prepare(
                "SELECT n.id, n.title, n.content, COALESCE(f.name, 'General')
                 FROM notes n LEFT JOIN note_folders f ON n.folder_id = f.id
                 WHERE n.is_deleted = 0 AND COALESCE(f.exclude_from_rag, 0) = 0",
            )?;
            let rows = stmt.query_map([], |r| {
                Ok((
                    "note".to_string(),
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(2)?,
                ))
            })?;
            docs.extend(rows.filter_map(|x| x.ok()));
        }

        if allow_journal {
            let mut stmt = conn.prepare(
                "SELECT id, COALESCE(NULLIF(title,''), entry_date), content_enc, is_encrypted FROM journal_entries WHERE allow_ai = 1",
            )?;
            let rows = stmt.query_map([], |r| {
                let raw: String = r.get(2)?;
                let is_enc: bool = r.get::<_, i32>(3)? == 1;
                let text = if is_enc { decrypt_text(&key, &raw).unwrap_or_default() } else { raw };
                Ok(("journal".to_string(), r.get::<_, String>(0)?, r.get::<_, String>(1)?, "Journal".to_string(), text))
            })?;
            docs.extend(rows.filter_map(|x| x.ok()));
        }

        // Projects & descriptions
        if let Ok(mut stmt) = conn.prepare("SELECT id, name, description || '\n' || notes FROM projects WHERE is_deleted = 0") {
            if let Ok(rows) = stmt.query_map([], |r| Ok(("project".to_string(), r.get::<_, String>(0)?, r.get::<_, String>(1)?, "Projects".to_string(), r.get::<_, String>(2)?))) {
                docs.extend(rows.filter_map(|x| x.ok()));
            }
        }
        (url, embed_model, docs)
    };

    let mut indexed_chunks = 0i64;
    let mut dims = 0i64;

    {
        let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
        conn.execute("DELETE FROM document_chunks WHERE embedding_model = ?1", params![embed_model])?;
    }

    for (stype, sid, title, folder, body) in sources_to_index {
        let combined = format!("{title}\n\n{body}");
        for (idx, chunk) in chunk_text(&combined, 600, 100).into_iter().enumerate() {
            let vec = generate_embedding(&url, &embed_model, &chunk).await?;
            dims = vec.len() as i64;
            let blob = encode_vec(&vec);
            let h = hash_content(&chunk);
            let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
            conn.execute(
                "INSERT INTO document_chunks (id, source_type, source_id, source_title, folder_path, chunk_index, content, embedding_model, dimensions, embedding_blob, content_hash, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                params![Uuid::new_v4().to_string(), stype, sid, title, folder, idx as i64, chunk, embed_model, dims, blob, h, now_iso()],
            )?;
            indexed_chunks += 1;
        }
    }

    {
        let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
        conn.execute(
            "INSERT INTO embedding_metadata (id, model_name, dimensions, last_indexed_at, chunk_count) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(model_name) DO UPDATE SET dimensions = excluded.dimensions, last_indexed_at = excluded.last_indexed_at, chunk_count = excluded.chunk_count",
            params![Uuid::new_v4().to_string(), embed_model, dims, now_iso(), indexed_chunks],
        )?;
        write_audit(&conn, "user", "rag_reindexed", "rag", None, json!({ "model": embed_model, "chunks": indexed_chunks, "dims": dims }));
    }

    Ok(json!({ "model": embed_model, "chunks": indexed_chunks, "dimensions": dims }))
}

#[tauri::command]
pub fn get_rag_status(state: State<AppState>) -> AppResult<Vec<Value>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut stmt = conn.prepare("SELECT model_name, dimensions, last_indexed_at, chunk_count FROM embedding_metadata")?;
    let rows = stmt.query_map([], |r| Ok(json!({
        "model_name": r.get::<_, String>(0)?,
        "dimensions": r.get::<_, i64>(1)?,
        "last_indexed_at": r.get::<_, String>(2)?,
        "chunk_count": r.get::<_, i64>(3)?,
    })))?;
    Ok(rows.filter_map(|x| x.ok()).collect())
}

#[tauri::command]
pub fn clear_rag_index(state: State<AppState>) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM document_chunks", [])?;
    conn.execute("DELETE FROM embedding_metadata", [])?;
    Ok(())
}

// ---------------- AI MEMORY & CONTROLLED TOOL EXECUTION ----------------

#[tauri::command]
pub fn list_ai_memory(state: State<AppState>) -> AppResult<Vec<Value>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut stmt = conn.prepare("SELECT id, key, content, category, enabled, updated_at FROM ai_memory ORDER BY updated_at DESC")?;
    let rows = stmt.query_map([], |r| Ok(json!({
        "id": r.get::<_, String>(0)?,
        "key": r.get::<_, String>(1)?,
        "content": r.get::<_, String>(2)?,
        "category": r.get::<_, String>(3)?,
        "enabled": r.get::<_, i32>(4)? == 1,
        "updated_at": r.get::<_, String>(5)?,
    })))?;
    Ok(rows.filter_map(|x| x.ok()).collect())
}

#[tauri::command]
pub fn upsert_ai_memory(state: State<AppState>, id: Option<String>, key: String, content: String, category: String, enabled: bool) -> AppResult<String> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let ts = now_iso();
    if let Some(eid) = id {
        conn.execute("UPDATE ai_memory SET key = ?1, content = ?2, category = ?3, enabled = ?4, updated_at = ?5 WHERE id = ?6", params![key.trim(), content.trim(), category, enabled as i32, ts, eid])?;
        Ok(eid)
    } else {
        let nid = Uuid::new_v4().to_string();
        conn.execute("INSERT INTO ai_memory (id, key, content, category, enabled, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)", params![nid, key.trim(), content.trim(), category, enabled as i32, ts])?;
        Ok(nid)
    }
}

#[tauri::command]
pub fn delete_ai_memory(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM ai_memory WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn execute_ai_tool(
    state: State<AppState>,
    conversation_id: Option<String>,
    tool_name: String,
    args_json: String,
    approved: bool,
) -> AppResult<Value> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let args: Value = serde_json::from_str(&args_json)?;

    // Reject disallowed or unapproved mutating calls
    let allowed_tools = ["create_task", "create_tasks", "update_goal_progress", "create_project", "get_tasks", "get_goals", "get_financial_summary"];
    if !allowed_tools.contains(&tool_name.as_str()) {
        conn.execute(
            "INSERT INTO ai_tool_history (id, conversation_id, tool_name, arguments_json, approved, result_summary, created_at) VALUES (?1, ?2, ?3, ?4, 0, 'Rejected: unauthorized tool name', ?5)",
            params![Uuid::new_v4().to_string(), conversation_id, tool_name, args_json, now_iso()],
        )?;
        return Err(AppError::Security(format!("Unauthorized AI tool '{tool_name}' rejected")));
    }

    if !approved && ["create_task", "create_tasks", "update_goal_progress", "create_project"].contains(&tool_name.as_str()) {
        conn.execute(
            "INSERT INTO ai_tool_history (id, conversation_id, tool_name, arguments_json, approved, result_summary, created_at) VALUES (?1, ?2, ?3, ?4, 0, 'Declined by user', ?5)",
            params![Uuid::new_v4().to_string(), conversation_id, tool_name, args_json, now_iso()],
        )?;
        return Ok(json!({ "ok": false, "summary": "Action declined by user." }));
    }

    let summary = match tool_name.as_str() {
        "create_task" => {
            let title = args["title"].as_str().unwrap_or("").trim();
            if title.is_empty() {
                return Err(AppError::Validation("Task title missing".into()));
            }
            let priority = args["priority"].as_str().unwrap_or("medium");
            let due = args["due_date"].as_str();
            let est = args["estimated_minutes"].as_i64();
            let id = Uuid::new_v4().to_string();
            let ts = now_iso();
            conn.execute(
                "INSERT INTO tasks (id, title, status, priority, category, due_date, estimated_minutes, created_at, updated_at) VALUES (?1, ?2, 'todo', ?3, 'AI Planned', ?4, ?5, ?6, ?6)",
                params![id, title, priority, due, est, ts],
            )?;
            format!("Created task: {title}")
        }
        "create_tasks" => {
            let items = args["tasks"]
                .as_array()
                .ok_or_else(|| AppError::Validation("Missing tasks array".into()))?;
            let mut created = 0i64;
            let ts = now_iso();
            for item in items {
                let title = item["title"].as_str().unwrap_or("").trim();
                if title.is_empty() {
                    continue;
                }
                let priority = item["priority"].as_str().unwrap_or("medium");
                let due = item["due_date"].as_str();
                let est = item["estimated_minutes"].as_i64();
                let id = Uuid::new_v4().to_string();
                conn.execute(
                    "INSERT INTO tasks (id, title, status, priority, category, due_date, estimated_minutes, created_at, updated_at) VALUES (?1, ?2, 'todo', ?3, 'AI Planned', ?4, ?5, ?6, ?6)",
                    params![id, title, priority, due, est, ts],
                )?;
                created += 1;
            }
            format!("Created {created} tasks!")
        }
        "create_project" => {
            let name = args["name"].as_str().unwrap_or("").trim();
            if name.is_empty() {
                return Err(AppError::Validation("Project name missing".into()));
            }
            let id = Uuid::new_v4().to_string();
            let ts = now_iso();
            conn.execute(
                "INSERT INTO projects (id, name, description, status, created_at, updated_at) VALUES (?1, ?2, ?3, 'active', ?4, ?4)",
                params![id, name, args["description"].as_str().unwrap_or(""), ts],
            )?;
            format!("Created project: {name}")
        }
        "update_goal_progress" => {
            let gid = args["goal_id"].as_str().unwrap_or("");
            let prog = args["progress"].as_i64().unwrap_or(0).clamp(0, 100);
            conn.execute("UPDATE goals SET progress = ?1, updated_at = ?2 WHERE id = ?3", params![prog, now_iso(), gid])?;
            format!("Updated goal progress to {prog}%")
        }
        "get_tasks" => {
            let cnt: i64 = conn.query_row("SELECT COUNT(*) FROM tasks WHERE is_deleted = 0 AND status != 'done'", [], |r| r.get(0)).unwrap_or(0);
            format!("{cnt} open tasks")
        }
        "get_goals" => {
            let cnt: i64 = conn.query_row("SELECT COUNT(*) FROM goals WHERE is_deleted = 0", [], |r| r.get(0)).unwrap_or(0);
            format!("{cnt} active goals")
        }
        "get_financial_summary" => {
            if get_setting(&conn, "ai_access_finance", "true") != "true" {
                return Err(AppError::Security("Finance access disabled in Privacy settings".into()));
            }
            let mk = today_iso()[..7].to_string();
            let exp: i64 = conn.query_row("SELECT COALESCE(SUM(amount_minor), 0) FROM transactions WHERE tx_type = 'expense' AND substr(tx_date, 1, 7) = ?1", params![mk], |r| r.get(0)).unwrap_or(0);
            format!("Monthly expenses ({mk}): {:.2}", exp as f64 / 100.0)
        }
        _ => "Done".into(),
    };

    conn.execute(
        "INSERT INTO ai_tool_history (id, conversation_id, tool_name, arguments_json, approved, result_summary, created_at) VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6)",
        params![Uuid::new_v4().to_string(), conversation_id, tool_name, args_json, summary, now_iso()],
    )?;
    write_audit(&conn, "ai_approved", &tool_name, "ai_tool", conversation_id.as_deref(), json!({ "summary": summary }));
    Ok(json!({ "ok": true, "summary": summary }))
}

#[tauri::command]
pub fn list_ai_tool_history(state: State<AppState>) -> AppResult<Vec<Value>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut stmt = conn.prepare("SELECT id, tool_name, arguments_json, approved, result_summary, created_at FROM ai_tool_history ORDER BY created_at DESC LIMIT 50")?;
    let rows = stmt.query_map([], |r| Ok(json!({
        "id": r.get::<_, String>(0)?,
        "tool_name": r.get::<_, String>(1)?,
        "arguments_json": r.get::<_, String>(2)?,
        "approved": r.get::<_, i32>(3)? == 1,
        "result_summary": r.get::<_, String>(4)?,
        "created_at": r.get::<_, String>(5)?,
    })))?;
    Ok(rows.filter_map(|x| x.ok()).collect())
}

// ---------------- ENCRYPTED API KEYS & ROTATION ----------------

#[derive(Debug, Deserialize)]
pub struct ApiKeyInput {
    pub provider: String,
    pub label: String,
    pub api_key: String,
    pub base_url: Option<String>,
    pub model_name: Option<String>,
    pub priority: Option<i64>,
    pub is_active: Option<bool>,
}

#[tauri::command]
pub fn list_api_keys(state: State<AppState>) -> AppResult<Vec<Value>> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT id, provider, label, key_preview, base_url, model_name, priority, is_active, status, last_error, usage_count, last_used_at, cooldown_until, created_at
         FROM ai_api_keys
         ORDER BY priority ASC, created_at ASC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(json!({
            "id": r.get::<_, String>(0)?,
            "provider": r.get::<_, String>(1)?,
            "label": r.get::<_, String>(2)?,
            "key_preview": r.get::<_, String>(3)?,
            "base_url": r.get::<_, String>(4)?,
            "model_name": r.get::<_, String>(5)?,
            "priority": r.get::<_, i64>(6)?,
            "is_active": r.get::<_, i32>(7)? == 1,
            "status": r.get::<_, String>(8)?,
            "last_error": r.get::<_, String>(9)?,
            "usage_count": r.get::<_, i64>(10)?,
            "last_used_at": r.get::<_, Option<String>>(11)?,
            "cooldown_until": r.get::<_, Option<String>>(12)?,
            "created_at": r.get::<_, String>(13)?,
        }))
    })?;
    Ok(rows.filter_map(|x| x.ok()).collect())
}

#[tauri::command]
pub fn add_api_key(state: State<AppState>, input: ApiKeyInput) -> AppResult<String> {
    let raw_key = input.api_key.trim();
    if raw_key.is_empty() {
        return Err(AppError::Validation("API key cannot be empty".into()));
    }
    let provider = input.provider.trim().to_lowercase();
    let base_url = input
        .base_url
        .filter(|u| !u.trim().is_empty())
        .unwrap_or_else(|| default_base_url(&provider).to_string());
    if base_url.is_empty() {
        return Err(AppError::Validation("Custom provider requires a Base URL".into()));
    }
    let model_name = input
        .model_name
        .filter(|m| !m.trim().is_empty())
        .unwrap_or_else(|| default_model_for_provider(&provider).to_string());
    let label = if input.label.trim().is_empty() {
        format!("{} key", provider.to_uppercase())
    } else {
        input.label.trim().to_string()
    };

    let master = *state.master_key.lock().map_err(|_| AppError::Lock("key lock".into()))?;
    let encrypted = encrypt_text(&master, raw_key)?;
    let preview = mask_api_key(raw_key);

    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let next_priority = input.priority.unwrap_or_else(|| {
        conn.query_row("SELECT COALESCE(MAX(priority), -1) + 1 FROM ai_api_keys", [], |r| r.get(0))
            .unwrap_or(0)
    });
    let id = Uuid::new_v4().to_string();
    let ts = now_iso();
    conn.execute(
        "INSERT INTO ai_api_keys (id, provider, label, api_key_enc, key_preview, base_url, model_name, priority, is_active, status, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'ready', ?10, ?10)",
        params![
            id,
            provider,
            label,
            encrypted,
            preview,
            base_url,
            model_name,
            next_priority,
            input.is_active.unwrap_or(true) as i32,
            ts
        ],
    )?;
    write_audit(&conn, "user", "api_key_added", "ai_api_key", Some(&id), json!({ "provider": provider, "label": label }));
    Ok(id)
}

#[tauri::command]
pub fn update_api_key(
    state: State<AppState>,
    id: String,
    label: Option<String>,
    model_name: Option<String>,
    base_url: Option<String>,
    is_active: Option<bool>,
    new_api_key: Option<String>,
) -> AppResult<()> {
    let master = *state.master_key.lock().map_err(|_| AppError::Lock("key lock".into()))?;
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let ts = now_iso();
    if let Some(l) = label {
        conn.execute("UPDATE ai_api_keys SET label = ?1, updated_at = ?2 WHERE id = ?3", params![l.trim(), ts, id])?;
    }
    if let Some(m) = model_name {
        conn.execute("UPDATE ai_api_keys SET model_name = ?1, updated_at = ?2 WHERE id = ?3", params![m.trim(), ts, id])?;
    }
    if let Some(u) = base_url {
        conn.execute("UPDATE ai_api_keys SET base_url = ?1, updated_at = ?2 WHERE id = ?3", params![u.trim(), ts, id])?;
    }
    if let Some(active) = is_active {
        conn.execute("UPDATE ai_api_keys SET is_active = ?1, updated_at = ?2 WHERE id = ?3", params![active as i32, ts, id])?;
    }
    if let Some(raw) = new_api_key.filter(|k| !k.trim().is_empty()) {
        let enc = encrypt_text(&master, raw.trim())?;
        let preview = mask_api_key(raw.trim());
        conn.execute(
            "UPDATE ai_api_keys SET api_key_enc = ?1, key_preview = ?2, status = 'ready', last_error = '', cooldown_until = NULL, updated_at = ?3 WHERE id = ?4",
            params![enc, preview, ts, id],
        )?;
    }
    Ok(())
}

#[tauri::command]
pub fn reorder_api_keys(state: State<AppState>, ordered_ids: Vec<String>) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let ts = now_iso();
    for (idx, kid) in ordered_ids.iter().enumerate() {
        conn.execute(
            "UPDATE ai_api_keys SET priority = ?1, updated_at = ?2 WHERE id = ?3",
            params![idx as i64, ts, kid],
        )?;
    }
    Ok(())
}

#[tauri::command]
pub fn reset_api_key_status(state: State<AppState>, id: Option<String>) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    let ts = now_iso();
    if let Some(kid) = id {
        conn.execute(
            "UPDATE ai_api_keys SET status = 'ready', last_error = '', cooldown_until = NULL, updated_at = ?1 WHERE id = ?2",
            params![ts, kid],
        )?;
    } else {
        conn.execute(
            "UPDATE ai_api_keys SET status = 'ready', last_error = '', cooldown_until = NULL, updated_at = ?1",
            params![ts],
        )?;
    }
    Ok(())
}

#[tauri::command]
pub fn delete_api_key(state: State<AppState>, id: String) -> AppResult<()> {
    let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
    conn.execute("DELETE FROM ai_api_keys WHERE id = ?1", params![id])?;
    write_audit(&conn, "user", "api_key_deleted", "ai_api_key", Some(&id), json!({}));
    Ok(())
}

#[tauri::command]
pub async fn fetch_api_key_models(state: State<'_, AppState>, id: String) -> AppResult<Vec<String>> {
    let (provider, base_url, api_key) = {
        let master = *state.master_key.lock().map_err(|_| AppError::Lock("key lock".into()))?;
        let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
        conn.query_row(
            "SELECT provider, base_url, api_key_enc FROM ai_api_keys WHERE id = ?1",
            params![id],
            |r| {
                let enc: String = r.get(2)?;
                let raw = decrypt_text(&master, &enc).unwrap_or_default();
                Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, raw))
            },
        )?
    };
    fetch_provider_models(&provider, &base_url, &api_key).await
}

#[tauri::command]
pub async fn fetch_provider_models_raw(
    provider: String,
    base_url: String,
    api_key: String,
) -> AppResult<Vec<String>> {
    let resolved_base = if base_url.trim().is_empty() {
        default_base_url(&provider).to_string()
    } else {
        base_url
    };
    fetch_provider_models(&provider, &resolved_base, &api_key).await
}

#[tauri::command]
pub async fn test_api_key(state: State<'_, AppState>, id: String) -> AppResult<Value> {
    let decrypted = {
        let master = *state.master_key.lock().map_err(|_| AppError::Lock("key lock".into()))?;
        let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
        conn.query_row(
            "SELECT id, provider, label, api_key_enc, base_url, model_name FROM ai_api_keys WHERE id = ?1",
            params![id],
            |r| {
                let enc: String = r.get(3)?;
                let raw = decrypt_text(&master, &enc).unwrap_or_default();
                Ok(DecryptedApiKey {
                    id: r.get(0)?,
                    provider: r.get(1)?,
                    label: r.get(2)?,
                    api_key: raw,
                    base_url: r.get(4)?,
                    model_name: r.get(5)?,
                })
            },
        )?
    };
    let ping = vec![ChatMessage { role: "user".into(), content: "Reply with just: OK".into() }];
    match call_single_provider(&decrypted, &ping, 0.0).await {
        Ok(reply) => {
            let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
            let _ = conn.execute(
                "UPDATE ai_api_keys SET status = 'ready', last_error = '', cooldown_until = NULL, updated_at = ?1 WHERE id = ?2",
                params![now_iso(), id],
            );
            Ok(json!({ "ok": true, "reply": reply.trim().chars().take(60).collect::<String>() }))
        }
        Err((msg, st, _cd)) => {
            let conn = state.conn.lock().map_err(|_| AppError::Lock("DB lock".into()))?;
            let _ = conn.execute(
                "UPDATE ai_api_keys SET status = ?1, last_error = ?2, updated_at = ?3 WHERE id = ?4",
                params![st, msg, now_iso(), id],
            );
            Ok(json!({ "ok": false, "status": st, "error": msg }))
        }
    }
}
