//! Docket's Rust side: the Tauri app and everything that touches files, plugins, Herdr and Claude
//! sessions. Each module's own doc says what it owns:
//!
//! - [`store`]: all state as files under `~/.docket`, item status, and putting an older layout aside.
//! - [`docket`], [`source`], [`sync`], [`plugin`]: dockets, running the plugin that fills one, and plugin manifests.
//! - [`session`], [`pty`]: opening items in Herdr, and terminals for the chat and shell panels.
//! - [`hc`]: the typed herdr-core client, generated from its pinned API schema.
//! - [`itemdoc`], [`flow`], [`delivery`], [`hooks`]: the versioned item doc, an item's session and
//!   comments, comment delivery, and each session's Claude settings and sandbox.
//! - [`orchestrator`]: the app-wide chat, the one app-level session.
//! - [`agent`]: the agents item sessions run.
//! - [`workspace`]: a folder of the user's and how items are worked in it; [`worktree`] gives each item
//!   its own copy of it.
//! - [`names`]: what people call dockets and workspaces, and the ids made from that.
//! - [`mcp`]: the MCP server sessions change Docket through.
//! - [`code`], [`prs`]: where each item's branch and pull requests stand, the pull requests its
//!   session reports, and their review comments to and from the session.
//! - [`toolconfig`], [`tools`], [`shellenv`]: finding the programs Docket runs.
//! - [`update`]: updating an installed app from `main`.
//! - [`app`]: Tauri commands and background work.

pub mod agent;
pub mod app;
pub mod claude_trust;
pub mod code;
pub mod delivery;
pub mod flow;
pub mod hc;
pub mod plugin;
pub mod prs;
pub mod hooks;
pub mod itemdoc;
pub mod mcp;
pub mod orchestrator;
pub mod pty;
pub mod session;
pub mod shellenv;
pub mod source;
pub mod store;
pub mod sync;
pub mod toolconfig;
pub mod tools;
pub mod update;
pub mod docket;
pub mod configfile;
pub mod events;
pub mod names;
pub mod workspace;
pub mod worktree;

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

/// Whether launching should leave focus with the app in use. True for dev builds: `tauri dev`
/// restarts the app after every Rust change, and taking focus each time interrupts typing in the
/// IDE. A built app is launched on purpose, so it comes to the front.
///
/// Three things activate the app at launch, and all are turned off:
/// - tao activates the app when it finishes launching, ignoring other apps unless told not to.
/// - wry asks macOS to activate the app when it creates a focused webview, and macOS 14+ grants
///   that request once the window is shown. The window's `focus` config turns it off.
/// - The window-state plugin calls `set_focus` when it shows the restored window. Leaving
///   `VISIBLE` out of its flags stops that, so `setup` shows the window instead.
const LAUNCH_WITHOUT_FOCUS: bool = cfg!(debug_assertions);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let state = app::new_state();
    let mut context = tauri::generate_context!();
    // The window starts hidden (`visible: false`) so it never flashes at the default place before
    // the window-state plugin moves it.
    let mut window_state = tauri_plugin_window_state::Builder::default();
    if LAUNCH_WITHOUT_FOCUS {
        for w in &mut context.config_mut().app.windows {
            w.focus = false;
        }
        window_state = window_state.with_state_flags(StateFlags::all() - StateFlags::VISIBLE);
    }
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.activate_ignoring_other_apps(!LAUNCH_WITHOUT_FOCUS);
    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        // Reopen the window where it was last (monitor, position, size).
        .plugin(window_state.build())
        .manage(state.clone())
        .setup(move |a| {
            if LAUNCH_WITHOUT_FOCUS {
                if let Some(w) = a.get_webview_window("main") {
                    let _ = w.show();
                }
            }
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
            app::item_progress,
            app::item_code,
            app::code_seen,
            app::agent_statuses,
            app::start_item,
            app::save_brief,
            app::submit_brief,
            app::submit_plan,
            app::keep_planning,
            app::accept_work,
            app::keep_building,
            app::save_doc,
            app::doc_history,
            app::doc_version,
            app::restore_doc,
            app::mark_seen,
            app::add_comment,
            app::reply_comment,
            app::resolve_thread,
            app::discard_comment,
            app::submit_comments,
            app::close_item,
            app::start_over,
            app::session_alive,
            app::pty_spawn,
            app::pty_write,
            app::pty_resize,
            app::pty_kill,
            app::observe_start,
            app::observe_stop,
            app::list_plugins,
            app::read_plugin_files,
            app::enable_plugin,
            app::disable_plugin,
            app::sync_now,
            app::preview_source,
            app::list_dockets,
            app::create_docket,
            app::update_docket,
            app::set_docket_paused,
            app::delete_docket,
            app::list_workspaces,
            app::create_workspace,
            app::rename_workspace,
            app::set_workspace_folder,
            app::set_workspace_agent,
            app::remove_workspace,
            app::create_plugin,
            app::remove_plugin,
            app::list_agents,
            app::create_agent,
            app::remove_agent,
            app::config_file,
            app::open_orchestrator,
            app::set_focus,
            app::docket_roots,
            app::locate_tools,
            app::check_setup,
            app::get_tool_settings,
            app::save_tool_settings,
            app::claude_trust,
            app::update_status,
            app::install_update,
        ])
        .build(context)
        .expect("error while building tauri application")
        .run(|handle, event| {
            if let tauri::RunEvent::Exit = event {
                // Shell terminals end with the app; Claude sessions live on in Herdr.
                let st = &handle.state::<app::AppState>().0;
                st.ptys.kill_all();
                st.observers.stop_all();
            }
        });
}
