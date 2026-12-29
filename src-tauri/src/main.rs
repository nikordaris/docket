// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // `docket mcp ...`: the stdio MCP server Claude sessions start (see `mcp.rs`), not the app.
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(String::as_str) == Some("mcp") {
        std::process::exit(docket_lib::mcp::shim_main(&args[2..]));
    }
    // `docket check-tools ...`: a hook that tells Claude when a session has no Docket tools.
    if args.get(1).map(String::as_str) == Some("check-tools") {
        std::process::exit(docket_lib::mcp::check_main(&args[2..]));
    }
    // `docket hook ...`: a hook that settings written by earlier versions still run. It decides
    // nothing now: print nothing, exit 0, so those sessions carry on until they're reopened.
    if args.get(1).map(String::as_str) == Some("hook") {
        std::process::exit(0);
    }
    docket_lib::run()
}
