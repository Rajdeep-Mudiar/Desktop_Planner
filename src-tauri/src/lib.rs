mod ai;
mod backup;
mod commands;
mod database;
mod error;
mod security;
mod sync;

use database::{get_setting, open_and_init_db, resolve_data_root, AppState};
use std::sync::{Arc, Mutex};
use sync::{generate_pairing_code, run_sync_server, SyncRuntime, SYNC_PORT};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let data_root = resolve_data_root().expect("Failed to initialize LIFE OS data directory");
    let (conn, master_key) = open_and_init_db(&data_root).expect("Failed to initialize LIFE OS database");

    let app_state = AppState {
        conn: Arc::new(Mutex::new(conn)),
        data_root: Mutex::new(data_root),
        master_key: Mutex::new(master_key),
        is_locked: Mutex::new(false),
    };
    let sync_runtime = SyncRuntime::default();
    if let Ok(mut rt) = sync_runtime.0.lock() {
        rt.pairing_code = generate_pairing_code();
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(app_state)
        .manage(sync_runtime)
        .setup(|app| {
            // Auto-start local Wi-Fi sync server on Desktop when enabled
            let app_handle = app.handle().clone();
            let state = app.state::<AppState>();
            let rt = app.state::<SyncRuntime>().inner().clone();
            let should_start = state
                .conn
                .lock()
                .map(|c| get_setting(&c, "sync_server_enabled", "true") == "true")
                .unwrap_or(true);
            if should_start {
                let conn_arc = state.conn.clone();
                let key = *state.master_key.lock().expect("master key lock");
                let (tx, rx) = tokio::sync::watch::channel(false);
                if let Ok(mut g) = rt.0.lock() {
                    g.shutdown_tx = Some(tx);
                }
                tauri::async_runtime::spawn(run_sync_server(
                    app_handle,
                    conn_arc,
                    key,
                    rt,
                    SYNC_PORT,
                    rx,
                ));
            }
            // System tray setup
            let show_item = MenuItem::with_id(app, "show", "Open LIFE OS", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit LIFE OS", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("LIFE OS — Local Personal Operating System")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                });

            let app_icon = tauri::image::Image::from_bytes(include_bytes!("../icons/icon.png"))
                .ok()
                .or_else(|| app.default_window_icon().cloned());

            if let Some(ref icon) = app_icon {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.set_icon(icon.clone());
                }
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _ = tray_builder.build(app);

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // System & Security & Backup
            commands::system::get_all_settings,
            commands::system::set_setting,
            commands::system::get_storage_summary,
            commands::system::set_app_lock_passphrase,
            commands::system::lock_app,
            commands::system::unlock_app,
            commands::system::get_privacy_report,
            commands::system::list_backups,
            commands::system::create_db_backup,
            commands::system::restore_db_backup,
            commands::system::relocate_data_directory,
            commands::system::get_dashboard_layout,
            commands::system::save_dashboard_layout,
            commands::system::list_notifications,
            commands::system::mark_notifications_read,
            commands::system::list_audit_logs,
            commands::system::global_search,
            commands::system::export_all_json,
            commands::system::get_table_counts,
            // Core Productivity
            commands::productivity::get_dashboard_summary,
            commands::productivity::list_goals,
            commands::productivity::create_goal,
            commands::productivity::update_goal,
            commands::productivity::delete_goal,
            commands::productivity::add_goal_milestone,
            commands::productivity::toggle_goal_milestone,
            commands::productivity::delete_goal_milestone,
            commands::productivity::list_tasks,
            commands::productivity::create_task,
            commands::productivity::update_task,
            commands::productivity::set_task_status,
            commands::productivity::delete_task,
            commands::productivity::add_task_subtask,
            commands::productivity::toggle_task_subtask,
            commands::productivity::update_task_subtask,
            commands::productivity::set_task_subtask_estimate,
            commands::productivity::reorder_task_subtasks,
            commands::productivity::promote_subtask_to_task,
            commands::productivity::delete_task_subtask,
            commands::productivity::list_events,
            commands::productivity::create_event,
            commands::productivity::update_event,
            commands::productivity::delete_event,
            commands::productivity::list_habits,
            commands::productivity::create_habit,
            commands::productivity::delete_habit,
            commands::productivity::log_habit,
            // Personal Tracking
            commands::tracking::list_journal_entries,
            commands::tracking::create_journal_entry,
            commands::tracking::update_journal_entry,
            commands::tracking::delete_journal_entry,
            commands::tracking::list_mood_logs,
            commands::tracking::upsert_mood_log,
            commands::tracking::get_health_summary,
            commands::tracking::add_water_log,
            commands::tracking::delete_water_log,
            commands::tracking::upsert_sleep_log,
            commands::tracking::add_exercise_log,
            commands::tracking::add_weight_log,
            commands::tracking::delete_exercise_log,
            commands::tracking::delete_weight_log,
            commands::tracking::create_health_metric,
            commands::tracking::delete_health_metric,
            commands::tracking::add_health_metric_log,
            commands::tracking::delete_health_metric_log,
            commands::tracking::get_finance_overview,
            commands::tracking::create_financial_account,
            commands::tracking::create_transaction,
            commands::tracking::delete_transaction,
            commands::tracking::upsert_budget,
            commands::tracking::upsert_savings_goal,
            commands::tracking::delete_savings_goal,
            commands::tracking::export_transactions_csv,
            // Growth, Knowledge, Analytics, Gamification
            commands::growth::list_note_folders,
            commands::growth::create_note_folder,
            commands::growth::update_note_folder,
            commands::growth::delete_note_folder,
            commands::growth::toggle_folder_rag_exclusion,
            commands::growth::list_notes,
            commands::growth::upsert_note,
            commands::growth::delete_note,
            commands::growth::get_learning_overview,
            commands::growth::create_skill,
            commands::growth::update_skill,
            commands::growth::update_skill_level,
            commands::growth::delete_skill,
            commands::growth::create_course,
            commands::growth::update_course,
            commands::growth::delete_course,
            commands::growth::update_course_progress,
            commands::growth::add_learning_session,
            commands::growth::update_learning_session,
            commands::growth::delete_learning_session,
            commands::growth::get_academics_overview,
            commands::growth::create_academic_subject,
            commands::growth::update_academic_subject,
            commands::growth::create_assignment,
            commands::growth::update_assignment,
            commands::growth::delete_assignment,
            commands::growth::set_assignment_status,
            commands::growth::record_attendance,
            commands::growth::undo_last_attendance,
            commands::growth::delete_academic_subject,
            commands::growth::list_projects,
            commands::growth::create_project,
            commands::growth::update_project,
            commands::growth::delete_project,
            commands::growth::add_project_task,
            commands::growth::set_project_task_status,
            commands::growth::update_project_task,
            commands::growth::delete_project_task,
            commands::growth::list_focus_sessions,
            commands::growth::record_focus_session,
            commands::growth::delete_focus_session,
            commands::growth::get_analytics_report,
            commands::growth::get_gamification_status,
            // Local AI & RAG
            commands::ai_cmd::get_ollama_status,
            commands::ai_cmd::list_ai_conversations,
            commands::ai_cmd::create_ai_conversation,
            commands::ai_cmd::rename_ai_conversation,
            commands::ai_cmd::delete_ai_conversation,
            commands::ai_cmd::list_ai_messages,
            commands::ai_cmd::send_ai_message,
            commands::ai_cmd::index_knowledge_rag,
            commands::ai_cmd::get_rag_status,
            commands::ai_cmd::clear_rag_index,
            commands::ai_cmd::list_ai_memory,
            commands::ai_cmd::upsert_ai_memory,
            commands::ai_cmd::delete_ai_memory,
            commands::ai_cmd::execute_ai_tool,
            commands::ai_cmd::list_ai_tool_history,
            // Encrypted API Keys & Rotation
            commands::ai_cmd::list_api_keys,
            commands::ai_cmd::add_api_key,
            commands::ai_cmd::update_api_key,
            commands::ai_cmd::reorder_api_keys,
            commands::ai_cmd::reset_api_key_status,
            commands::ai_cmd::delete_api_key,
            commands::ai_cmd::test_api_key,
            commands::ai_cmd::fetch_api_key_models,
            commands::ai_cmd::fetch_provider_models_raw,
            // Local Wi-Fi Sync (Desktop <-> Mobile)
            commands::sync_cmd::get_sync_status,
            commands::sync_cmd::start_sync_server,
            commands::sync_cmd::stop_sync_server,
            commands::sync_cmd::rotate_pairing_code,
            commands::sync_cmd::unpair_sync_device,
            commands::sync_cmd::pair_sync_device,
            commands::sync_cmd::sync_now,
        ])
        .run(tauri::generate_context!())
        .expect("error while running LIFE OS");
}
