pub mod shellenv;
pub mod source;
pub mod store;
pub mod sync;
pub mod tools;
pub mod hooks;
pub mod worktree;
pub mod session;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
