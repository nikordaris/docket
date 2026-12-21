// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // `docket mcp ...`: the stdio MCP server Claude sessions start (see `mcp.rs`), not the app.
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(String::as_str) == Some("mcp") {
        std::process::exit(docket_lib::mcp::shim_main(&args[2..]));
    }
    // `docket hook ...`: a Claude Code hook in item sessions' settings (see `worker.rs`).
    if args.get(1).map(String::as_str) == Some("hook") {
        std::process::exit(docket_lib::worker::hook_main(&args[2..]));
    }
    docket_lib::run()
}
