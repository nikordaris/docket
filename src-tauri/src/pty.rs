//! Pseudo-terminals for the chat (`hc attach`) and shell panels. Watching a session read-only
//! doesn't use one: see `hc::observe`.
use portable_pty::{Child, CommandBuilder, MasterPty, PtySize, native_pty_system};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU32, Ordering};

struct Pty {
    writer: Box<dyn Write + Send>,
    master: Box<dyn MasterPty + Send>,
    child: Box<dyn Child + Send + Sync>,
}

#[derive(Default)]
pub struct Ptys {
    next: AtomicU32,
    map: Mutex<HashMap<u32, Pty>>,
}

/// Turns a byte stream into UTF-8 text without splitting a character across chunks.
#[derive(Default)]
pub struct Utf8Stream {
    pending: Vec<u8>,
}

impl Utf8Stream {
    pub fn push(&mut self, bytes: &[u8]) -> String {
        self.pending.extend_from_slice(bytes);
        let mut out = String::new();
        loop {
            match std::str::from_utf8(&self.pending) {
                Ok(s) => {
                    out.push_str(s);
                    self.pending.clear();
                    return out;
                }
                Err(e) => {
                    let good = e.valid_up_to();
                    out.push_str(std::str::from_utf8(&self.pending[..good]).unwrap());
                    match e.error_len() {
                        // Incomplete character at the end: keep it for the next chunk.
                        None => {
                            self.pending.drain(..good);
                            return out;
                        }
                        Some(n) => {
                            out.push('\u{FFFD}');
                            self.pending.drain(..good + n);
                        }
                    }
                }
            }
        }
    }
}

fn size(cols: u16, rows: u16) -> PtySize {
    // A terminal program can't draw in a zero-sized grid.
    PtySize { rows: rows.max(2), cols: cols.max(10), pixel_width: 0, pixel_height: 0 }
}

impl Ptys {
    pub fn spawn(
        &self,
        cmd: CommandBuilder,
        cols: u16,
        rows: u16,
        mut on_data: impl FnMut(String) + Send + 'static,
        on_exit: impl FnOnce() + Send + 'static,
    ) -> Result<u32, String> {
        let pair = native_pty_system().openpty(size(cols, rows)).map_err(|e| e.to_string())?;
        let child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
        drop(pair.slave);
        let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
        let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
        let id = self.next.fetch_add(1, Ordering::SeqCst) + 1;
        std::thread::spawn(move || {
            let mut utf8 = Utf8Stream::default();
            let mut buf = [0u8; 16384];
            loop {
                match reader.read(&mut buf) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        let s = utf8.push(&buf[..n]);
                        if !s.is_empty() {
                            on_data(s);
                        }
                    }
                }
            }
            on_exit();
        });
        self.map.lock().unwrap().insert(id, Pty { writer, master: pair.master, child });
        Ok(id)
    }

    pub fn write(&self, id: u32, data: &str) -> Result<(), String> {
        let mut map = self.map.lock().unwrap();
        let p = map.get_mut(&id).ok_or("no such terminal")?;
        p.writer.write_all(data.as_bytes()).map_err(|e| e.to_string())?;
        p.writer.flush().map_err(|e| e.to_string())
    }

    pub fn resize(&self, id: u32, cols: u16, rows: u16) -> Result<(), String> {
        let map = self.map.lock().unwrap();
        let p = map.get(&id).ok_or("no such terminal")?;
        p.master.resize(size(cols, rows)).map_err(|e| e.to_string())
    }

    /// Ends the process in the terminal. For chat this detaches; the Herdr agent keeps running.
    pub fn kill(&self, id: u32) {
        if let Some(mut p) = self.map.lock().unwrap().remove(&id) {
            let _ = p.child.kill();
            let _ = p.child.wait();
        }
    }

    pub fn kill_all(&self) {
        let ids: Vec<u32> = self.map.lock().unwrap().keys().copied().collect();
        for id in ids {
            self.kill(id);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use std::time::Duration;

    #[test]
    fn utf8_split_across_chunks() {
        let mut s = Utf8Stream::default();
        let bytes = "é✓".as_bytes();
        assert_eq!(s.push(&bytes[..1]), "");
        assert_eq!(s.push(&bytes[1..3]), "é");
        assert_eq!(s.push(&bytes[3..]), "✓");
    }

    #[test]
    fn spawn_echo_and_resize() {
        let ptys = Ptys::default();
        let (tx, rx) = mpsc::channel();
        let (etx, erx) = mpsc::channel();
        let mut cmd = CommandBuilder::new("/bin/sh");
        cmd.args(["-c", "stty size; read x; echo got:$x"]);
        let id = ptys
            .spawn(cmd, 100, 30, move |s| tx.send(s).unwrap(), move || etx.send(()).unwrap())
            .unwrap();
        std::thread::sleep(Duration::from_millis(300));
        ptys.write(id, "hello\r").unwrap();
        erx.recv_timeout(Duration::from_secs(5)).unwrap();
        let out: String = rx.try_iter().collect();
        assert!(out.contains("30 100"), "{out:?}");
        assert!(out.contains("got:hello"), "{out:?}");
        ptys.kill(id);
    }
}
