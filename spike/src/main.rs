//! Task 1 spike: attach to a Herdr agent through portable-pty, type, resize, detach, reattach.
use portable_pty::{CommandBuilder, PtySize, native_pty_system};
use std::io::{Read, Write};
use std::sync::{Arc, Mutex};
use std::time::Duration;

fn attach(session: &str, agent: &str, label: &str) {
    let pty = native_pty_system();
    let pair = pty.openpty(PtySize { rows: 30, cols: 100, pixel_width: 0, pixel_height: 0 }).unwrap();
    let mut cmd = CommandBuilder::new("herdr");
    cmd.args(["--session", session, "agent", "attach", agent]);
    cmd.env("TERM", "xterm-256color");
    let mut child = pair.slave.spawn_command(cmd).unwrap();
    drop(pair.slave);
    let mut reader = pair.master.try_clone_reader().unwrap();
    let buf = Arc::new(Mutex::new(Vec::new()));
    let b2 = buf.clone();
    std::thread::spawn(move || {
        let mut chunk = [0u8; 8192];
        while let Ok(n) = reader.read(&mut chunk) { if n == 0 { break; } b2.lock().unwrap().extend_from_slice(&chunk[..n]); }
    });
    std::thread::sleep(Duration::from_secs(2));
    println!("[{label}] bytes after attach: {}", buf.lock().unwrap().len());
    let mut w = pair.master.take_writer().unwrap();
    w.write_all(b"\x1b[B").unwrap(); // Down arrow: moves the dialog selection, confirms nothing
    w.flush().unwrap();
    std::thread::sleep(Duration::from_millis(800));
    pair.master.resize(PtySize { rows: 40, cols: 140, pixel_width: 0, pixel_height: 0 }).unwrap();
    std::thread::sleep(Duration::from_millis(800));
    w.write_all(b"\x1b[A").unwrap(); // Up arrow: restore selection
    w.flush().unwrap();
    std::thread::sleep(Duration::from_millis(800));
    let text = String::from_utf8_lossy(&buf.lock().unwrap()).to_string();
    println!("[{label}] total bytes: {}, saw 'trust': {}", text.len(), text.contains("trust"));
    child.kill().ok();
    child.wait().ok();
    println!("[{label}] detached");
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    attach(&a[1], &a[2], "first");
    attach(&a[1], &a[2], "second");
}
