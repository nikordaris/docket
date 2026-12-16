//! Watching a terminal read-only: core's `terminal.attach` with `observe: true`, in framed mode.
//! This is the read-only session view; the human watches Claude without typing, resizing or
//! taking the terminal from anyone else.
//!
//! # Contract
//!
//! - **Framed mode:** `hello` with `framed: true` answers in plain mode, then every message is a
//!   frame `[channel u32 LE][kind u8][len u32 LE][payload]` ([`read_frame`], [`write_frame`]).
//!   Channel 0 carries JSON-RPC; `terminal.attach` names the stream's channel, on which core sends
//!   the first paint (the current screen), then the program's raw output.
//! - **An observer only reads.** It sends the attach call, CREDIT and CLOSE, never DATA (keys) or
//!   RESIZE, so watching can't disturb whoever else is attached. The tests check this frame by
//!   frame.
//! - **Credit:** a stream starts with 256 KiB of credit. [`Observer`] sends CREDIT for each DATA
//!   frame once it has handed the bytes on. A viewer more than 4 MiB behind gets a repaint.
//! - **Size follows core.** The observer never sets the grid; it reports core's
//!   ([`ObserveEvent::Size`]): the attach reply's, then each RESIZE (asked for with
//!   `resize_notifications`, which also makes core repaint after a size change).
//! - **Events** ([`ObserveEvent`]): `size`, `data`, `reset` (a new first paint follows, so clear
//!   the screen), and `end` once, with core's reason.
//!
//! # Reconnect
//!
//! A lost connection (a core restart) or a CLOSE whose reason isn't one of
//! [`ENDED`] attaches again on a fresh connection, after a backoff, and sends `reset`. An attach
//! that says `not_found` or `finished` ends the view, as does no core for [`Backoff::give_up`].
//!
//! # Decisions
//!
//! - A native framed client, not `hc attach --observe` in a pseudo-terminal: the PTY's size is
//!   the panel's, not core's grid, and it hides the size and close frames.
//! - One connection per observer: channel 0 is shared by calls, and a connection that dies takes
//!   only its own view with it.
use super::{HcClient, HcError, Result, rpc_error, types};
use crate::pty::Utf8Stream;
use serde::Serialize;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::io::{self, Read, Write};
use std::os::unix::net::UnixStream;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

pub const DATA: u8 = 0;
pub const CREDIT: u8 = 1;
pub const CLOSE: u8 = 2;
pub const RESIZE: u8 = 3;
/// Core's limit on a frame's payload.
const MAX_FRAME: u32 = 16 << 20;

/// Close reasons that mean the program is over, so there is nothing to attach to again.
pub const ENDED: &[&str] = &["exited", "killed", "server_stop", "host_shutdown", "signaled", "holder_lost", "stopped_by_restart"];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Frame {
    pub channel: u32,
    pub kind: u8,
    pub payload: Vec<u8>,
}

pub fn write_frame(w: &mut dyn Write, channel: u32, kind: u8, payload: &[u8]) -> io::Result<()> {
    let mut buf = Vec::with_capacity(9 + payload.len());
    buf.extend_from_slice(&channel.to_le_bytes());
    buf.push(kind);
    buf.extend_from_slice(&(payload.len() as u32).to_le_bytes());
    buf.extend_from_slice(payload);
    w.write_all(&buf)?;
    w.flush()
}

pub fn read_frame(r: &mut dyn Read) -> io::Result<Frame> {
    let mut head = [0u8; 9];
    r.read_exact(&mut head)?;
    let channel = u32::from_le_bytes(head[0..4].try_into().unwrap());
    let len = u32::from_le_bytes(head[5..9].try_into().unwrap());
    if len > MAX_FRAME {
        return Err(io::Error::new(io::ErrorKind::InvalidData, format!("frame of {len} bytes")));
    }
    let mut payload = vec![0u8; len as usize];
    r.read_exact(&mut payload)?;
    Ok(Frame { channel, kind: head[4], payload })
}

/// What a watched terminal sends the view.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum ObserveEvent {
    /// Core's grid for the terminal: draw at this size.
    Size { cols: u16, rows: u16 },
    Data { data: String },
    /// Attached again: clear the screen; a new first paint follows.
    Reset,
    /// The view is over, for `reason` (`exited`, or why it couldn't attach).
    End { reason: String },
}

/// A framed connection to core.
pub struct Framed {
    reader: Box<dyn Read + Send>,
    writer: Arc<Mutex<Box<dyn Write + Send>>>,
    sock: Option<UnixStream>,
    /// Keeps `hc connect` running; killed on drop.
    _client: HcClient,
    next_id: u64,
}

impl HcClient {
    /// A framed connection: core's socket if it answers, else `hc connect` started with `hc_cmd`.
    pub fn connect_framed(socket: &std::path::Path, hc_cmd: impl FnOnce() -> std::process::Command) -> Result<Framed> {
        Self::connect_mode(socket, hc_cmd, true).map(Framed::from)
    }
}

impl From<HcClient> for Framed {
    fn from(mut c: HcClient) -> Self {
        // The reader is buffered: bytes core sent right after `hello` stay in it.
        let reader = std::mem::replace(&mut c.reader, Box::new(io::empty()));
        let writer = std::mem::replace(&mut c.writer, Box::new(io::sink()));
        Framed { reader: Box::new(reader), writer: Arc::new(Mutex::new(writer)), sock: c.sock.take(), _client: c, next_id: 0 }
    }
}

impl Framed {
    fn send(&self, channel: u32, kind: u8, payload: &[u8]) -> io::Result<()> {
        write_frame(&mut **self.writer.lock().unwrap(), channel, kind, payload)
    }

    /// Calls `terminal.attach` as an observer and reads its reply. Stream frames come after it.
    pub fn attach(&mut self, terminal: &str, cols: u16, rows: u16) -> Result<types::AttachResult> {
        self.next_id += 1;
        let id = self.next_id;
        let params = json!({ "terminal": terminal, "cols": cols, "rows": rows, "observe": true, "resize_notifications": true });
        let msg = json!({ "jsonrpc": "2.0", "id": id, "method": "terminal.attach", "params": params });
        self.send(0, DATA, msg.to_string().as_bytes())?;
        loop {
            let f = read_frame(&mut self.reader)?;
            if f.channel != 0 || f.kind != DATA {
                continue;
            }
            let reply: Value = serde_json::from_slice(&f.payload).map_err(|e| HcError::Protocol(e.to_string()))?;
            if reply.get("id").and_then(Value::as_u64) != Some(id) {
                continue; // a notification
            }
            if let Some(err) = reply.get("error") {
                return Err(rpc_error(err));
            }
            return serde_json::from_value(reply["result"].clone()).map_err(|e| HcError::Protocol(format!("terminal.attach: {e}")));
        }
    }

    /// Something that ends this connection from another thread: CLOSE on `channel`, then shut.
    fn closer(&self, channel: u32) -> Closer {
        Closer { writer: self.writer.clone(), sock: self.sock.as_ref().and_then(|s| s.try_clone().ok()), channel }
    }
}

struct Closer {
    writer: Arc<Mutex<Box<dyn Write + Send>>>,
    sock: Option<UnixStream>,
    channel: u32,
}

impl Closer {
    fn close(self) {
        let _ = write_frame(&mut **self.writer.lock().unwrap(), self.channel, CLOSE, &[]);
        // Core answers CLOSE, which ends the pump; shutting the socket also ends it if core can't.
        if let Some(s) = self.sock {
            let _ = s.shutdown(std::net::Shutdown::Both);
        }
    }
}

/// How long to wait between attach attempts, and when to stop trying.
#[derive(Clone, Copy)]
pub struct Backoff {
    pub first: Duration,
    pub max: Duration,
    /// Stop after this long without an attach.
    pub give_up: Duration,
}

impl Default for Backoff {
    fn default() -> Self {
        Backoff { first: Duration::from_millis(500), max: Duration::from_secs(5), give_up: Duration::from_secs(60) }
    }
}

enum Pumped {
    Ended(String),
    Lost,
    Stopped,
}

/// One running view; [`stop`](Observer::stop) detaches it.
pub struct Observer {
    stopped: Arc<AtomicBool>,
    closer: Arc<Mutex<Option<Closer>>>,
}

impl Observer {
    /// Watches `terminal` on a thread. `connect` opens a fresh framed connection for each attach;
    /// `emit` gets every [`ObserveEvent`], and `end` last unless stopped.
    pub fn start(
        connect: impl Fn() -> Result<Framed> + Send + 'static,
        terminal: String,
        cols: u16,
        rows: u16,
        backoff: Backoff,
        mut emit: impl FnMut(ObserveEvent) + Send + 'static,
    ) -> Observer {
        let stopped = Arc::new(AtomicBool::new(false));
        let closer: Arc<Mutex<Option<Closer>>> = Arc::new(Mutex::new(None));
        let (st, cl) = (stopped.clone(), closer.clone());
        std::thread::spawn(move || {
            let mut attached_before = false;
            let mut wait = backoff.first;
            let mut since = std::time::Instant::now();
            let mut last_err: String;
            loop {
                if st.load(Ordering::SeqCst) {
                    return;
                }
                match connect().and_then(|mut c| c.attach(&terminal, cols, rows).map(|r| (c, r))) {
                    Ok((mut conn, reply)) => {
                        if attached_before {
                            emit(ObserveEvent::Reset);
                        }
                        attached_before = true;
                        emit(ObserveEvent::Size { cols: reply.terminal.cols, rows: reply.terminal.rows });
                        let channel = reply.channel;
                        *cl.lock().unwrap() = Some(conn.closer(channel));
                        if st.load(Ordering::SeqCst) {
                            // Stopped while attaching: the closer above came too late for stop().
                            if let Some(c) = cl.lock().unwrap().take() {
                                c.close();
                            }
                            return;
                        }
                        let res = pump(&mut conn, channel, &st, &mut emit);
                        cl.lock().unwrap().take();
                        match res {
                            Pumped::Ended(reason) => return emit(ObserveEvent::End { reason }),
                            Pumped::Stopped => return,
                            Pumped::Lost => {
                                wait = backoff.first;
                                since = std::time::Instant::now();
                                last_err = "lost the connection to hc".into();
                            }
                        }
                    }
                    Err(e) if matches!(e.kind(), Some("not_found" | "finished")) || matches!(e, HcError::Unsupported(_)) => {
                        return emit(ObserveEvent::End { reason: e.to_string() });
                    }
                    Err(e) => last_err = e.to_string(),
                }
                if since.elapsed() >= backoff.give_up {
                    return emit(ObserveEvent::End { reason: last_err });
                }
                let until = std::time::Instant::now() + wait;
                while std::time::Instant::now() < until {
                    if st.load(Ordering::SeqCst) {
                        return;
                    }
                    std::thread::sleep(Duration::from_millis(20).min(wait));
                }
                wait = (wait * 2).min(backoff.max);
            }
        });
        Observer { stopped, closer }
    }

    /// Detaches. No `end` event follows.
    pub fn stop(&self) {
        self.stopped.store(true, Ordering::SeqCst);
        if let Some(c) = self.closer.lock().unwrap().take() {
            c.close();
        }
    }
}

/// Hands on the stream's frames until it closes.
fn pump(conn: &mut Framed, channel: u32, stopped: &AtomicBool, emit: &mut dyn FnMut(ObserveEvent)) -> Pumped {
    let mut utf8 = Utf8Stream::default();
    loop {
        let f = match read_frame(&mut conn.reader) {
            Ok(f) => f,
            Err(_) if stopped.load(Ordering::SeqCst) => return Pumped::Stopped,
            Err(_) => return Pumped::Lost,
        };
        if f.channel != channel {
            continue; // channel 0: notifications
        }
        match f.kind {
            DATA => {
                let s = utf8.push(&f.payload);
                if !s.is_empty() {
                    emit(ObserveEvent::Data { data: s });
                }
                if conn.send(channel, CREDIT, &(f.payload.len() as u32).to_le_bytes()).is_err() {
                    return if stopped.load(Ordering::SeqCst) { Pumped::Stopped } else { Pumped::Lost };
                }
            }
            RESIZE if f.payload.len() >= 4 => {
                let cols = u16::from_le_bytes([f.payload[0], f.payload[1]]);
                let rows = u16::from_le_bytes([f.payload[2], f.payload[3]]);
                emit(ObserveEvent::Size { cols, rows });
            }
            CLOSE => {
                if stopped.load(Ordering::SeqCst) {
                    return Pumped::Stopped;
                }
                let reason = serde_json::from_slice::<Value>(&f.payload)
                    .ok()
                    .and_then(|v| v["reason"].as_str().map(String::from))
                    .unwrap_or_default();
                return if ENDED.contains(&reason.as_str()) { Pumped::Ended(reason) } else { Pumped::Lost };
            }
            _ => {}
        }
    }
}

/// The app's running views, by id.
#[derive(Default)]
pub struct Observers {
    next: AtomicU32,
    map: Mutex<HashMap<u32, Observer>>,
}

impl Observers {
    pub fn add(&self, o: Observer) -> u32 {
        let id = self.next.fetch_add(1, Ordering::SeqCst) + 1;
        self.map.lock().unwrap().insert(id, o);
        id
    }

    pub fn stop(&self, id: u32) {
        if let Some(o) = self.map.lock().unwrap().remove(&id) {
            o.stop();
        }
    }

    pub fn stop_all(&self) {
        for (_, o) in self.map.lock().unwrap().drain() {
            o.stop();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::fake::hello;
    use super::*;
    use std::io::{BufRead, BufReader};
    use std::os::unix::net::UnixListener;
    use std::path::PathBuf;
    use std::sync::mpsc;

    /// One connection to the fake core, after its framed `hello`.
    struct Conn {
        r: BufReader<UnixStream>,
        w: UnixStream,
        /// Every frame the viewer sent on this connection.
        seen: Arc<Mutex<Vec<Frame>>>,
    }

    impl Conn {
        fn read(&mut self) -> Frame {
            let f = read_frame(&mut self.r).unwrap();
            self.seen.lock().unwrap().push(f.clone());
            f
        }
        fn send(&mut self, ch: u32, kind: u8, payload: &[u8]) {
            let _ = write_frame(&mut self.w, ch, kind, payload); // the viewer may have gone
        }
        /// Reads the attach call and returns its id and params.
        fn attach_call(&mut self) -> (Value, Value) {
            let f = self.read();
            assert_eq!((f.channel, f.kind), (0, DATA));
            let m: Value = serde_json::from_slice(&f.payload).unwrap();
            assert_eq!(m["method"], "terminal.attach");
            (m["id"].clone(), m["params"].clone())
        }
        fn reply(&mut self, id: Value, result: Value) {
            self.send(0, DATA, json!({ "jsonrpc": "2.0", "id": id, "result": result }).to_string().as_bytes());
        }
        fn error(&mut self, id: Value, kind: &str) {
            let e = json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32000, "message": kind, "data": { "kind": kind } } });
            self.send(0, DATA, e.to_string().as_bytes());
        }
        /// Attaches on channel `ch` at 100x30.
        fn accept(&mut self, ch: u32) -> Value {
            let (id, params) = self.attach_call();
            self.reply(id, attached(ch));
            params
        }
        /// Records the viewer's frames until it closes the connection.
        fn drain(mut self) {
            while read_frame(&mut self.r).map(|f| self.seen.lock().unwrap().push(f)).is_ok() {}
        }
    }

    fn attached(ch: u32) -> Value {
        json!({ "channel": ch, "resize_notifications": true, "automatic_input": false,
                "terminal": { "address": "t1", "name": "dk-1", "labels": {}, "argv": ["claude"], "cwd": "/w",
                              "state": "live", "created_ms": 1, "screen": "", "cols": 100, "rows": 30 } })
    }

    struct FakeCore {
        path: PathBuf,
        seen: Arc<Mutex<Vec<Frame>>>,
        done: mpsc::Receiver<()>,
        _dir: tempfile::TempDir,
    }

    /// Serves `script`'s connections in order; each script gets its connection after `hello`.
    fn core(scripts: Vec<Box<dyn FnOnce(Conn) + Send>>) -> FakeCore {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("hc.sock");
        let listener = UnixListener::bind(&path).unwrap();
        let seen = Arc::new(Mutex::new(Vec::new()));
        let (tx, done) = mpsc::channel();
        let s = seen.clone();
        std::thread::spawn(move || {
            for script in scripts {
                let (stream, _) = listener.accept().unwrap();
                let w = stream.try_clone().unwrap();
                let mut r = BufReader::new(stream);
                let mut line = String::new();
                r.read_line(&mut line).unwrap();
                let m: Value = serde_json::from_str(&line).unwrap();
                assert_eq!(m["params"]["framed"], true);
                let mut h = hello();
                h["framed"] = json!(true);
                let mut w2 = w.try_clone().unwrap();
                writeln!(w2, "{}", json!({ "jsonrpc": "2.0", "id": m["id"], "result": h })).unwrap();
                script(Conn { r, w, seen: s.clone() });
            }
            let _ = tx.send(());
        });
        FakeCore { path, seen, done, _dir: dir }
    }

    fn fast() -> Backoff {
        Backoff { first: Duration::from_millis(10), max: Duration::from_millis(20), give_up: Duration::from_millis(300) }
    }

    fn watch(c: &FakeCore) -> (Observer, mpsc::Receiver<ObserveEvent>) {
        let (tx, rx) = mpsc::channel();
        let path = c.path.clone();
        let o = Observer::start(
            move || HcClient::open_socket(&path, true).map(Framed::from),
            "dk-1".into(),
            80,
            24,
            fast(),
            move |e| {
                let _ = tx.send(e);
            },
        );
        (o, rx)
    }

    /// Events until `end` (included), with adjacent data joined.
    fn events(rx: &mpsc::Receiver<ObserveEvent>) -> Vec<ObserveEvent> {
        let mut out: Vec<ObserveEvent> = Vec::new();
        loop {
            let e = rx.recv_timeout(Duration::from_secs(5)).expect("an event");
            let end = matches!(e, ObserveEvent::End { .. });
            match (out.last_mut(), e) {
                (Some(ObserveEvent::Data { data: a }), ObserveEvent::Data { data: b }) => a.push_str(&b),
                (_, e) => out.push(e),
            }
            if end {
                return out;
            }
        }
    }

    fn data(s: &str) -> ObserveEvent {
        ObserveEvent::Data { data: s.into() }
    }

    #[test]
    fn frames_round_trip() {
        let mut buf = Vec::new();
        write_frame(&mut buf, 7, RESIZE, &[1, 2, 3, 4]).unwrap();
        assert_eq!(buf[..9], [7, 0, 0, 0, RESIZE, 4, 0, 0, 0]);
        let f = read_frame(&mut &buf[..]).unwrap();
        assert_eq!(f, Frame { channel: 7, kind: RESIZE, payload: vec![1, 2, 3, 4] });
    }

    #[test]
    fn an_oversized_frame_is_refused() {
        let mut head = vec![0, 0, 0, 0, DATA];
        head.extend_from_slice(&(MAX_FRAME + 1).to_le_bytes());
        assert_eq!(read_frame(&mut &head[..]).unwrap_err().kind(), io::ErrorKind::InvalidData);
    }

    #[test]
    fn watching_streams_the_paint_and_output_and_only_sends_credit() {
        let bytes = "é hi".as_bytes().to_vec();
        let b = bytes.clone();
        let c = core(vec![Box::new(move |mut conn| {
            let params = conn.accept(5);
            assert_eq!(params["observe"], true);
            assert_eq!(params["resize_notifications"], true);
            assert_eq!(params["terminal"], "dk-1");
            conn.send(5, RESIZE, &[120, 0, 40, 0]);
            conn.send(5, DATA, &b[..1]); // half of é
            conn.send(0, DATA, br#"{"jsonrpc":"2.0","method":"event","params":{}}"#);
            conn.send(5, DATA, &b[1..]);
            // Wait for both credits before closing, so they're recorded.
            assert_eq!(conn.read().kind, CREDIT);
            assert_eq!(conn.read().kind, CREDIT);
            conn.send(5, CLOSE, br#"{"reason":"exited","exit_code":0,"signal":null}"#);
            conn.drain();
        })]);
        let (_o, rx) = watch(&c);
        assert_eq!(
            events(&rx),
            vec![
                ObserveEvent::Size { cols: 100, rows: 30 },
                ObserveEvent::Size { cols: 120, rows: 40 },
                data("é hi"),
                ObserveEvent::End { reason: "exited".into() },
            ]
        );
        c.done.recv_timeout(Duration::from_secs(5)).unwrap();

        // Observing never disturbs another client: past the attach call, only CREDIT, for every byte.
        let seen = c.seen.lock().unwrap();
        assert_eq!((seen[0].channel, seen[0].kind), (0, DATA));
        let rest = &seen[1..];
        assert!(rest.iter().all(|f| f.kind == CREDIT && f.channel == 5), "{rest:?}");
        let credited: u32 = rest.iter().map(|f| u32::from_le_bytes(f.payload[..4].try_into().unwrap())).sum();
        assert_eq!(credited as usize, bytes.len());
    }

    #[test]
    fn stopping_sends_close_and_no_end() {
        let (ready_tx, ready) = mpsc::channel();
        let c = core(vec![Box::new(move |mut conn| {
            conn.accept(3);
            conn.send(3, DATA, b"screen");
            ready_tx.send(()).unwrap();
            loop {
                let f = conn.read();
                if f.kind == CLOSE {
                    conn.send(3, CLOSE, b"");
                    break;
                }
            }
            conn.drain();
        })]);
        let (o, rx) = watch(&c);
        ready.recv_timeout(Duration::from_secs(5)).unwrap();
        assert_eq!(rx.recv_timeout(Duration::from_secs(5)).unwrap(), ObserveEvent::Size { cols: 100, rows: 30 });
        assert_eq!(rx.recv_timeout(Duration::from_secs(5)).unwrap(), data("screen"));
        o.stop();
        c.done.recv_timeout(Duration::from_secs(5)).unwrap();
        assert!(rx.recv_timeout(Duration::from_millis(200)).is_err(), "no end after stop");
        let seen = c.seen.lock().unwrap();
        assert!(seen.iter().any(|f| f.kind == CLOSE && f.channel == 3));
        assert!(seen.iter().all(|f| f.kind != RESIZE && !(f.kind == DATA && f.channel != 0)));
    }

    #[test]
    fn a_dropped_connection_attaches_again_with_a_reset() {
        let c = core(vec![
            Box::new(|mut conn| {
                conn.accept(5);
                conn.send(5, DATA, b"one");
                conn.read(); // its credit
                let _ = conn.w.shutdown(std::net::Shutdown::Both); // core restarts
            }),
            Box::new(|mut conn| {
                conn.accept(9);
                conn.send(9, DATA, b"two");
                conn.read();
                conn.send(9, CLOSE, br#"{"reason":"killed"}"#);
                conn.drain();
            }),
        ]);
        let (_o, rx) = watch(&c);
        let size = ObserveEvent::Size { cols: 100, rows: 30 };
        assert_eq!(
            events(&rx),
            vec![size.clone(), data("one"), ObserveEvent::Reset, size, data("two"), ObserveEvent::End { reason: "killed".into() }]
        );
    }

    #[test]
    fn a_finished_terminal_ends_the_view() {
        let c = core(vec![Box::new(|mut conn| {
            let (id, _) = conn.attach_call();
            conn.error(id, "finished");
            conn.drain();
        })]);
        let (_o, rx) = watch(&c);
        assert_eq!(events(&rx), vec![ObserveEvent::End { reason: "finished".into() }]);
    }

    #[test]
    fn no_core_ends_the_view_after_trying_for_a_while() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("none.sock");
        let (tx, rx) = mpsc::channel();
        let start = std::time::Instant::now();
        let _o = Observer::start(move || HcClient::open_socket(&path, true).map(Framed::from), "dk-1".into(), 80, 24, fast(), move |e| {
            let _ = tx.send(e);
        });
        assert!(matches!(&events(&rx)[..], [ObserveEvent::End { .. }]));
        assert!(start.elapsed() >= fast().give_up);
    }

    /// Live check against real hc: runs a shell in a throwaway session (`HC_SESSION`, default
    /// `docket-live`), watches it at a size unlike its own, types through `terminal.send` as
    /// another client would, and checks the watcher sees the output and left the grid alone. Run
    /// with `cargo test --lib -- --ignored hc_live_observe --nocapture`.
    #[test]
    #[ignore]
    fn hc_live_observe_watches_without_resizing() {
        use crate::hc::HcRuntime;
        use crate::session::Herdr;
        use crate::tools::Tools;
        let session = std::env::var("HC_SESSION").unwrap_or_else(|_| "docket-live".into());
        let h = HcRuntime::new(Tools::login(), Some(session.clone()));
        h.ensure_server().unwrap();
        let name = "dk-live-observe";
        let mut cl = HcClient::socket(&h.socket()).unwrap();
        let _ = cl.kill(name);
        let _ = cl.rm(name);
        let run = types::TerminalRunParams {
            name: Some(name.into()),
            argv: vec!["/bin/sh".into()],
            size: Some(serde_json::from_value(json!({ "cols": 90, "rows": 25 })).unwrap()),
            ..Default::default()
        };
        cl.run(&run).unwrap();

        let (tx, rx) = mpsc::channel();
        let watcher = HcRuntime::new(Tools::login(), Some(session));
        let o = Observer::start(move || watcher.connect_framed(), name.into(), 200, 60, Backoff::default(), move |e| {
            let _ = tx.send(e);
        });
        let first = rx.recv_timeout(Duration::from_secs(10)).unwrap();
        eprintln!("first event: {first:?}");
        assert_eq!(first, ObserveEvent::Size { cols: 90, rows: 25 }, "the watcher draws at core's grid");

        let send = types::TerminalSendParams {
            terminal: name.into(),
            text: "echo observed-$((6*7))".into(),
            caller: None,
            force: false,
            if_: None,
            timeout: None,
            wait: false,
        };
        cl.send(&send).unwrap();
        let start = std::time::Instant::now();
        let mut out = String::new();
        while !out.contains("observed-42") && start.elapsed() < Duration::from_secs(10) {
            if let Ok(ObserveEvent::Data { data }) = rx.recv_timeout(Duration::from_millis(500)) {
                out.push_str(&data);
            }
        }
        eprintln!("watched {} bytes: {:?}", out.len(), out.lines().last());
        assert!(out.contains("observed-42"), "{out:?}");
        let t = cl.get(name).unwrap();
        eprintln!("grid after watching: {}x{}", t.cols, t.rows);
        assert_eq!((t.cols, t.rows), (90, 25), "watching left the grid alone");

        o.stop();
        let _ = cl.kill(name);
        let _ = cl.rm(name);
        assert!(!h.agent_alive(name));
    }
}
