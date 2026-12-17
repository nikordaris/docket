//! A typed client for herdr-core (`hc`), the terminal runtime Docket's sessions run in.
//!
//! # Contract
//!
//! - **Types** are generated at build time (`build.rs`, with typify) from
//!   `schema/hc.openrpc.json`, the herdr-core API as released at [`HC_VERSION`]. A component
//!   type keeps its schema name (`Terminal`, `RunResult`); a method's params are
//!   `<Method>Params` (`terminal.run` → [`types::TerminalRunParams`]). Unknown fields in replies
//!   are ignored, as core asks of clients.
//! - **Wire:** JSON-RPC 2.0, one message per line (core's "plain mode"). Errors carry a stable
//!   `data.kind` ([`HcError::kind`]); match on that, never on the message.
//! - **Version floor:** [`HcClient`] says `hello` first and refuses a core whose protocol
//!   generation isn't [`HC_GENERATION`], whose version is below [`HC_VERSION`], or which lacks a
//!   method in [`NEEDED`].
//!
//! # Connecting
//!
//! [`HcClient::connect`] tries core's socket and falls back to `hc connect`, which speaks the same
//! protocol over stdin and stdout. [`socket_path`] follows core's endpoint rules for macOS:
//! `HC_SOCKET`, else `$XDG_RUNTIME_DIR/herdr-core/<session>.sock`, else
//! `<state>/herdr-core/<session>/<session>.sock`. `HC_SESSION` picks the session (`default`).
//! A `socket` set in core's `config.toml` isn't read here; the fallback finds that core anyway.
//!
//! # Updating core
//!
//! Copy `schema/released.openrpc.json` from the herdr-core tag over `schema/hc.openrpc.json` and
//! raise [`HC_VERSION`]. The API only grows within a generation, so older replies still parse.
//!
//! # Gotcha
//!
//! The client is blocking and holds one connection; call it from `spawn_blocking` or a thread.
//! Event notifications that arrive while waiting for a reply are dropped: subscribe on a
//! connection of its own ([`HcClient::subscribe`] takes the client, so nothing else can call on
//! it; see [`events`]).
//!
//! [`HcClient`] speaks plain mode only. Watching a terminal needs framed mode, on a connection of
//! its own: see [`observe`].

use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use std::io::{self, BufRead, BufReader, Write};
use std::os::unix::net::UnixStream;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::Duration;

pub mod events;
pub mod observe;
pub mod runtime;
pub use runtime::HcRuntime;

/// Generated from `schema/hc.openrpc.json`.
#[allow(dead_code, clippy::all)]
pub mod types {
    include!(concat!(env!("OUT_DIR"), "/hc_types.rs"));
}

/// The herdr-core release the vendored schema comes from, and the oldest core Docket accepts.
pub const HC_VERSION: &str = "0.1.23";
/// herdr-core's protocol generation. A new one means a breaking API.
pub const HC_GENERATION: u32 = 1;
/// The methods Docket calls. Each must be in core itself, not only in the Herdr app.
pub const NEEDED: &[&str] = &[
    "terminal.run",
    "terminal.list",
    "terminal.get",
    "terminal.kill",
    "terminal.rm",
    "terminal.send",
    "terminal.label",
    "terminal.attach",
    "events.subscribe",
    "machine.list",
];

#[derive(Debug, thiserror::Error)]
pub enum HcError {
    /// Core answered with a JSON-RPC error.
    #[error("{message}")]
    Rpc { code: i64, message: String, kind: Option<String>, hint: Option<String> },
    /// Core is too old, too new, or lacks a method Docket needs.
    #[error("{0}")]
    Unsupported(String),
    /// A reply Docket can't read.
    #[error("unexpected reply from hc: {0}")]
    Protocol(String),
    #[error("hc connection: {0}")]
    Io(#[from] io::Error),
}

impl HcError {
    /// Core's stable error kind, such as `not_found` or `blocked`.
    pub fn kind(&self) -> Option<&str> {
        match self {
            HcError::Rpc { kind, .. } => kind.as_deref(),
            _ => None,
        }
    }
}

pub type Result<T> = std::result::Result<T, HcError>;

/// Where core's socket is for `session`, given an environment lookup and the home folder.
pub fn socket_path(session: Option<&str>, env: impl Fn(&str) -> Option<String>, home: &Path) -> PathBuf {
    let set = |k: &str| env(k).filter(|v| !v.is_empty());
    if let Some(s) = set("HC_SOCKET") {
        return s.into();
    }
    let session = session.map(str::trim).filter(|s| !s.is_empty()).unwrap_or("default");
    let sock = format!("{session}.sock");
    match set("XDG_RUNTIME_DIR") {
        Some(run) => Path::new(&run).join("herdr-core").join(sock),
        None => {
            let state = set("XDG_STATE_HOME").map_or_else(|| home.join(".local/state"), PathBuf::from);
            state.join("herdr-core").join(session).join(sock)
        }
    }
}

/// True when `version` (like `0.1.23`, or `hc 0.1.23 (abc)`) is at least `floor`.
pub fn version_at_least(version: &str, floor: &str) -> bool {
    match (parse_version(version), parse_version(floor)) {
        (Some(v), Some(f)) => v >= f,
        _ => false,
    }
}

/// The first `x.y.z` in `s`.
pub fn parse_version(s: &str) -> Option<(u64, u64, u64)> {
    s.split(|c: char| !(c.is_ascii_digit() || c == '.')).find_map(|word| {
        let mut parts = word.split('.').map(|p| p.parse::<u64>().ok());
        match (parts.next()?, parts.next()?, parts.next()?) {
            (Some(a), Some(b), Some(c)) => Some((a, b, c)),
            _ => None,
        }
    })
}

/// One connection to core.
pub struct HcClient {
    reader: Box<dyn BufRead + Send>,
    writer: Box<dyn Write + Send>,
    child: Option<Child>,
    /// The socket, when connected through one, so a framed stream can be shut from outside.
    sock: Option<UnixStream>,
    next_id: u64,
    /// Core's answer to `hello`: its version, generation, methods and features.
    pub hello: types::HelloResult,
}

impl HcClient {
    /// Core's socket if it answers, else `hc connect` started with `hc_cmd`.
    pub fn connect(socket: &Path, hc_cmd: impl FnOnce() -> Command) -> Result<Self> {
        Self::connect_mode(socket, hc_cmd, false)
    }

    /// Like [`connect`](Self::connect), but `framed` asks core to switch to framed mode after
    /// `hello` (see [`observe`]).
    fn connect_mode(socket: &Path, hc_cmd: impl FnOnce() -> Command, framed: bool) -> Result<Self> {
        match Self::open_socket(socket, framed) {
            Err(HcError::Io(_)) => Self::open_stdio(hc_cmd(), framed),
            other => other,
        }
    }

    pub fn socket(path: &Path) -> Result<Self> {
        Self::open_socket(path, false)
    }

    /// Speaks to `cmd` (`hc connect`, or `ssh box hc connect`) over its stdin and stdout.
    pub fn stdio(cmd: Command) -> Result<Self> {
        Self::open_stdio(cmd, false)
    }

    fn open_socket(path: &Path, framed: bool) -> Result<Self> {
        let stream = UnixStream::connect(path)?;
        stream.set_read_timeout(Some(Duration::from_secs(120)))?;
        let reader = BufReader::new(stream.try_clone()?);
        let sock = stream.try_clone()?;
        let mut c = Self::handshake(Box::new(reader), Box::new(stream), None, framed)?;
        if framed {
            // A watched terminal can stay quiet for hours; only a closed socket ends the stream.
            sock.set_read_timeout(None)?;
        }
        c.sock = Some(sock);
        Ok(c)
    }

    fn open_stdio(mut cmd: Command, framed: bool) -> Result<Self> {
        let mut child = cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn()?;
        let reader = BufReader::new(child.stdout.take().expect("piped stdout"));
        let writer = child.stdin.take().expect("piped stdin");
        Self::handshake(Box::new(reader), Box::new(writer), Some(child), framed)
    }

    fn handshake(
        reader: Box<dyn BufRead + Send>,
        writer: Box<dyn Write + Send>,
        child: Option<Child>,
        framed: bool,
    ) -> Result<Self> {
        let placeholder = types::HelloResult {
            core: types::CoreInfo { id: String::new(), name: String::new() },
            features: vec![],
            framed: false,
            generation: 0,
            keeps_running_after_logout: None,
            login_session: None,
            logout_linger_user: None,
            methods: vec![],
            version: String::new(),
        };
        let mut c = HcClient { reader, writer, child, sock: None, next_id: 0, hello: placeholder };
        let mut p = json!({ "generation": HC_GENERATION });
        if framed {
            p["framed"] = json!(true);
        }
        c.hello = c.call("hello", &p)?;
        check_hello(&c.hello)?;
        if framed && !c.hello.framed {
            return Err(HcError::Unsupported(format!("hc {} didn't switch to framed mode", c.hello.version)));
        }
        Ok(c)
    }

    /// Calls `method` and reads its result, skipping notifications that arrive first.
    pub fn call<P: Serialize, R: DeserializeOwned>(&mut self, method: &str, params: &P) -> Result<R> {
        self.next_id += 1;
        let id = self.next_id;
        let msg = json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params });
        let mut line = serde_json::to_string(&msg).map_err(|e| HcError::Protocol(e.to_string()))?;
        line.push('\n');
        self.writer.write_all(line.as_bytes())?;
        self.writer.flush()?;
        loop {
            let reply = self.read_message()?;
            if reply.get("id").and_then(Value::as_u64) != Some(id) {
                continue; // a notification, or a reply to an earlier call that gave up
            }
            if let Some(err) = reply.get("error") {
                return Err(rpc_error(err));
            }
            let result = reply.get("result").cloned().unwrap_or(Value::Null);
            return serde_json::from_value(result).map_err(|e| HcError::Protocol(format!("{method}: {e}")));
        }
    }

    /// The next message core sends, whatever it is.
    fn read_message(&mut self) -> Result<Value> {
        let mut buf = String::new();
        if self.reader.read_line(&mut buf)? == 0 {
            return Err(io::Error::new(io::ErrorKind::UnexpectedEof, "hc closed the connection").into());
        }
        serde_json::from_str(&buf).map_err(|e| HcError::Protocol(format!("{e}: {buf}")))
    }

    pub fn run(&mut self, p: &types::TerminalRunParams) -> Result<types::RunResult> {
        self.call("terminal.run", p)
    }

    pub fn list(&mut self, p: &types::TerminalListParams) -> Result<types::ListResult> {
        self.call("terminal.list", p)
    }

    pub fn get(&mut self, terminal: &str) -> Result<types::Terminal> {
        self.call("terminal.get", &types::TerminalGetParams { caller: None, terminal: terminal.into() })
    }

    pub fn kill(&mut self, terminal: &str) -> Result<types::Terminal> {
        self.call("terminal.kill", &types::TerminalKillParams { caller: None, terminal: terminal.into() })
    }

    pub fn rm(&mut self, terminal: &str) -> Result<types::RemoveResult> {
        self.call("terminal.rm", &types::TerminalRmParams { caller: None, terminal: terminal.into() })
    }

    pub fn send(&mut self, p: &types::TerminalSendParams) -> Result<types::SendResult> {
        self.call("terminal.send", p)
    }

    pub fn label(&mut self, p: &types::TerminalLabelParams) -> Result<types::Terminal> {
        self.call("terminal.label", p)
    }
}

impl Drop for HcClient {
    fn drop(&mut self) {
        if let Some(child) = &mut self.child {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

fn check_hello(h: &types::HelloResult) -> Result<()> {
    if h.generation != HC_GENERATION {
        return Err(HcError::Unsupported(format!(
            "hc speaks protocol generation {}; Docket needs {HC_GENERATION}",
            h.generation
        )));
    }
    if !version_at_least(&h.version, HC_VERSION) {
        return Err(HcError::Unsupported(format!(
            "hc {} is older than {HC_VERSION}; run `hc update`",
            h.version
        )));
    }
    let missing: Vec<&str> = NEEDED.iter().copied().filter(|m| !h.methods.iter().any(|x| x == m)).collect();
    if !missing.is_empty() {
        return Err(HcError::Unsupported(format!("hc {} lacks {}", h.version, missing.join(", "))));
    }
    Ok(())
}

fn rpc_error(err: &Value) -> HcError {
    let s = |v: &Value| v.as_str().map(String::from);
    HcError::Rpc {
        code: err["code"].as_i64().unwrap_or(0),
        message: s(&err["message"]).unwrap_or_default(),
        kind: s(&err["data"]["kind"]),
        hint: s(&err["data"]["hint"]),
    }
}

#[cfg(test)]
pub(crate) mod fake {
    //! A fake core on a Unix socket, for tests here and of the session runtime.
    use super::*;
    use std::os::unix::net::UnixListener;
    use std::sync::{Arc, Mutex};

    /// What a fake core answers `hello` with: generation 1, [`HC_VERSION`], every needed method.
    pub fn hello() -> Value {
        json!({
            "generation": HC_GENERATION, "version": HC_VERSION, "framed": false, "features": [],
            "core": { "id": "c1", "name": "test" }, "methods": NEEDED,
        })
    }

    /// Serves connections one at a time. `handle(method, params)` gives the messages to send back:
    /// `Ok(result)` becomes the reply, `Err(error)` an error, and `notes` go out first. For
    /// `events.subscribe` the notes follow the reply instead, and a `null` note closes the
    /// connection there.
    pub struct FakeCore {
        pub path: PathBuf,
        pub calls: Arc<Mutex<Vec<(String, Value)>>>,
        _dir: tempfile::TempDir,
    }

    pub type Handler = dyn Fn(&str, &Value) -> (Vec<Value>, std::result::Result<Value, Value>) + Send + 'static;

    impl FakeCore {
        pub fn start(handle: Box<Handler>) -> FakeCore {
            let dir = tempfile::tempdir().unwrap();
            let path = dir.path().join("hc.sock");
            let listener = UnixListener::bind(&path).unwrap();
            let calls = Arc::new(Mutex::new(Vec::new()));
            let seen = calls.clone();
            std::thread::spawn(move || {
                for stream in listener.incoming() {
                    let Ok(stream) = stream else { return };
                    let mut out = stream.try_clone().unwrap();
                    for line in BufReader::new(stream).lines() {
                        let Ok(line) = line else { break };
                        let msg: Value = serde_json::from_str(&line).unwrap();
                        let method = msg["method"].as_str().unwrap().to_string();
                        seen.lock().unwrap().push((method.clone(), msg["params"].clone()));
                        let (notes, res) = handle(&method, &msg["params"]);
                        let reply = match res {
                            Ok(r) => json!({ "jsonrpc": "2.0", "id": msg["id"], "result": r }),
                            Err(e) => json!({ "jsonrpc": "2.0", "id": msg["id"], "error": e }),
                        };
                        // A subscription's notes follow its reply; a call's come before it.
                        let after = method == "events.subscribe";
                        if !after {
                            notes.iter().for_each(|n| writeln!(out, "{n}").unwrap());
                        }
                        writeln!(out, "{reply}").unwrap();
                        if after {
                            for n in &notes {
                                if n.is_null() {
                                    let _ = out.shutdown(std::net::Shutdown::Both);
                                    break;
                                }
                                writeln!(out, "{n}").unwrap();
                            }
                        }
                    }
                }
            });
            FakeCore { path, calls, _dir: dir }
        }

        /// The methods called so far, after `hello`.
        pub fn methods(&self) -> Vec<String> {
            self.calls.lock().unwrap().iter().map(|(m, _)| m.clone()).filter(|m| m != "hello").collect()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::fake::{FakeCore, hello};
    use super::*;

    fn core(handle: impl Fn(&str, &Value) -> std::result::Result<Value, Value> + Send + 'static) -> FakeCore {
        FakeCore::start(Box::new(move |m, p| if m == "hello" { (vec![], Ok(hello())) } else { (vec![], handle(m, p)) }))
    }

    fn terminal(name: &str) -> Value {
        json!({ "address": "t1", "name": name, "labels": { "docket.agent": name }, "argv": ["claude"],
                "cwd": "/w", "state": "live", "created_ms": 1, "screen": "", "cols": 80, "rows": 24,
                "status": { "state": "blocked", "kind": "permission" }, "some_future_field": true })
    }

    #[test]
    fn calls_round_trip_with_typed_params_and_results() {
        let c = core(|m, p| match m {
            "terminal.list" => {
                assert_eq!(p["labels"]["docket.agent"], "dk-1");
                Ok(json!({ "terminals": [terminal("dk-1")], "hidden_finished": 0, "machines": [] }))
            }
            _ => Err(json!({ "code": -32601, "message": "no" })),
        });
        let mut client = HcClient::socket(&c.path).unwrap();
        assert_eq!(client.hello.version, HC_VERSION);
        let mut p = types::TerminalListParams::default();
        p.labels.insert("docket.agent".into(), "dk-1".into());
        let list = client.list(&p).unwrap();
        let t = &list.terminals[0];
        assert_eq!(t.name.as_deref(), Some("dk-1"));
        assert_eq!(t.status.as_ref().unwrap().state, "blocked");
        assert_eq!(c.methods(), vec!["terminal.list"]);
    }

    #[test]
    fn errors_keep_their_kind_and_hint() {
        let c = core(|_, _| Err(json!({ "code": -32000, "message": "no terminal t9", "data": { "kind": "not_found", "hint": "hc ls" } })));
        let mut client = HcClient::socket(&c.path).unwrap();
        let err = client.get("t9").unwrap_err();
        assert_eq!(err.kind(), Some("not_found"));
        assert_eq!(err.to_string(), "no terminal t9");
        assert!(matches!(err, HcError::Rpc { hint: Some(ref h), .. } if h == "hc ls"));
    }

    #[test]
    fn notifications_before_a_reply_are_skipped() {
        let c = FakeCore::start(Box::new(|m, _| {
            if m == "hello" {
                return (vec![], Ok(hello()));
            }
            let note = json!({ "jsonrpc": "2.0", "method": "event", "params": { "seq": 1, "type": "heartbeat" } });
            (vec![note], Ok(terminal("dk-1")))
        }));
        let mut client = HcClient::socket(&c.path).unwrap();
        assert_eq!(client.get("dk-1").unwrap().address, "t1");
    }

    fn refused(hello: Value) -> String {
        let c = FakeCore::start(Box::new(move |_, _| (vec![], Ok(hello.clone()))));
        match HcClient::socket(&c.path) {
            Err(e @ HcError::Unsupported(_)) => e.to_string(),
            Err(e) => panic!("wrong error: {e}"),
            Ok(_) => panic!("accepted"),
        }
    }

    #[test]
    fn an_old_or_foreign_core_is_refused() {
        let mut old = hello();
        old["version"] = json!("0.1.20");
        assert_eq!(refused(old), "hc 0.1.20 is older than 0.1.23; run `hc update`");

        let mut next = hello();
        next["generation"] = json!(2);
        assert!(refused(next).contains("generation 2"));

        let mut thin = hello();
        thin["methods"] = json!(["terminal.run"]);
        assert!(refused(thin).contains("lacks terminal.list"));
    }

    #[test]
    fn a_missing_socket_falls_back_to_hc_connect() {
        // A stand-in for `hc connect`: answers hello, then one terminal.get.
        let script = format!(
            "import sys,json\nfor line in sys.stdin:\n  m=json.loads(line)\n  r={} if m['method']=='hello' else {}\n  print(json.dumps({{'jsonrpc':'2.0','id':m['id'],'result':r}}), flush=True)\n",
            hello(),
            terminal("dk-2")
        )
        .replace("true", "True")
        .replace("false", "False");
        let mut client = HcClient::connect(Path::new("/nonexistent/hc.sock"), || {
            let mut c = Command::new("python3");
            c.args(["-c", &script]);
            c
        })
        .unwrap();
        assert_eq!(client.get("dk-2").unwrap().name.as_deref(), Some("dk-2"));
    }

    #[test]
    fn the_socket_follows_cores_endpoint_rules() {
        let home = Path::new("/Users/u");
        let env = |pairs: &'static [(&'static str, &'static str)]| {
            move |k: &str| pairs.iter().find(|(n, _)| *n == k).map(|(_, v)| v.to_string())
        };
        assert_eq!(socket_path(None, env(&[]), home), home.join(".local/state/herdr-core/default/default.sock"));
        assert_eq!(
            socket_path(Some(" docket-dev "), env(&[("XDG_STATE_HOME", "/s")]), home),
            Path::new("/s/herdr-core/docket-dev/docket-dev.sock")
        );
        assert_eq!(
            socket_path(Some("dev"), env(&[("XDG_RUNTIME_DIR", "/run/1"), ("XDG_STATE_HOME", "/s")]), home),
            Path::new("/run/1/herdr-core/dev.sock")
        );
        assert_eq!(socket_path(Some("dev"), env(&[("HC_SOCKET", "/x.sock"), ("XDG_RUNTIME_DIR", "/r")]), home), Path::new("/x.sock"));
    }

    #[test]
    fn versions_compare_by_number() {
        assert!(version_at_least("0.1.23", "0.1.23"));
        assert!(version_at_least("hc 0.2.0 (abc1234)", "0.1.23"));
        assert!(version_at_least("0.1.100", "0.1.23"));
        assert!(!version_at_least("0.1.9", "0.1.23"));
        assert!(!version_at_least("unknown", "0.1.23"));
    }

    #[test]
    fn the_pinned_schema_has_every_method_docket_needs() {
        // The issue's check that Docket's needs live in herdr-core, not only in the Herdr app.
        let doc: Value = serde_json::from_str(include_str!("../../schema/hc.openrpc.json")).unwrap();
        assert_eq!(doc["info"]["version"], HC_VERSION);
        let methods: Vec<&str> = doc["methods"].as_array().unwrap().iter().filter_map(|m| m["name"].as_str()).collect();
        for m in NEEDED {
            assert!(methods.contains(m), "{m} is not in herdr-core {HC_VERSION}");
        }
    }
}
