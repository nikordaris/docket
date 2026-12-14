pub mod app;
pub mod delivery;
pub mod docket_session;
pub mod flow;
pub mod plugin;
pub mod hooks;
pub mod mcp;
pub mod pty;
pub mod session;
pub mod settings_session;
pub mod shellenv;
pub mod source;
pub mod store;
pub mod sync;
pub mod toolconfig;
pub mod tools;
pub mod docket;
pub mod events;

use std::sync::mpsc;
use std::time::Duration;

use tauri::{AppHandle, Manager, WindowEvent};
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

/// Save the window's place shortly after it stops moving or resizing, so a
/// dev reload or Ctrl+C keeps it. The plugin only saves on a clean quit.
fn save_window_state_on_change(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else { return };
    let (tx, rx) = mpsc::channel::<()>();
    window.on_window_event(move |e| {
        if matches!(e, WindowEvent::Moved(_) | WindowEvent::Resized(_)) {
            let _ = tx.send(());
        }
    });
    let app = app.clone();
    std::thread::spawn(move || {
        while rx.recv().is_ok() {
            // Wait until events stop for half a second, then save once.
            while rx.recv_timeout(Duration::from_millis(500)).is_ok() {}
            // Save on the main thread. From here, the save holds the plugin's lock while it asks
            // the main thread for the window's state, and the main thread's own window-event
            // handler waits for that lock: the app freezes.
            let a = app.clone();
            let _ = app.run_on_main_thread(move || {
                // Leave out VISIBLE: a save while hidden would keep it hidden next launch.
                let _ = a.save_window_state(StateFlags::all() - StateFlags::VISIBLE);
            });
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let state = app::new_state();
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        // Reopen the window where it was last (monitor, position, size).
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .manage(state.clone())
        .setup(move |a| {
            save_window_state_on_change(a.handle());
            app::start_background(a.handle(), state.clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app::list_items,
            app::read_docs,
            app::item_roots,
            app::set_user_tags,
            app::set_status,
            app::save_selection,
            app::read_selection,
            app::clear_selection,
            app::open_item,
            app::read_flow,
            app::agent_statuses,
            app::build_plan,
            app::implement,
            app::request_review,
            app::pr_docs,
            app::build_changes,
            app::save_doc,
            app::mark_seen,
            app::add_comment,
            app::reply_comment,
            app::resolve_thread,
            app::discard_comment,
            app::discard_unsent,
            app::publish,
            app::submit_comments,
            app::submit_review,
            app::restart_session,
            app::close_item,
            app::session_alive,
            app::pty_spawn,
            app::pty_write,
            app::pty_resize,
            app::pty_kill,
            app::list_plugins,
            app::read_plugin_files,
            app::enable_plugin,
            app::disable_plugin,
            app::list_sources,
            app::create_source,
            app::update_source_config,
            app::update_workspace_config,
            app::set_source_paused,
            app::delete_source,
            app::sync_now,
            app::list_dockets,
            app::create_docket,
            app::delete_docket,
            app::add_workspace_plugin,
            app::retry_workspace_plugin,
            app::remove_workspace_plugin,
            app::open_settings_session,
            app::open_docket_session,
            app::docket_roots,
            app::locate_tools,
            app::check_setup,
            app::get_tool_settings,
            app::save_tool_settings,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|handle, event| {
            if let tauri::RunEvent::Exit = event {
                // Shell terminals end with the app; Claude sessions live on in Herdr.
                handle.state::<app::AppState>().0.ptys.kill_all();
            }
        });
}
