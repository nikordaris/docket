pub mod app;
pub mod hooks;
pub mod pty;
pub mod session;
pub mod shellenv;
pub mod source;
pub mod store;
pub mod sync;
pub mod tools;
pub mod worktree;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let state = app::new_state();
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(state.clone())
        .setup(move |a| {
            app::start_background(a.handle(), state.clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app::list_items,
            app::read_docs,
            app::set_user_tags,
            app::set_done,
            app::save_selection,
            app::read_selection,
            app::clear_selection,
            app::open_item,
            app::session_alive,
            app::pty_spawn,
            app::pty_write,
            app::pty_resize,
            app::pty_kill,
            app::list_sources,
            app::source_files,
            app::enable_source,
            app::disable_source,
            app::sync_now,
            app::get_config,
            app::save_config,
            app::open_add_source,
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
