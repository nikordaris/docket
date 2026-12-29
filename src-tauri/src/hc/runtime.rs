//! [`HcRuntime`]: the [`Herdr`] operations Docket's sessions need, on herdr-core terminals.
//!
//! Each Claude session is one hc terminal running `claude` directly (no shell around it), so it
//! finishes when Claude exits.
//!
//! - **Names:** the terminal's `name` is the agent name (`dk-…`). hc addresses terminals by
//!   name, so `get`, `send` and `attach` use it directly.
//! - **Labels:** `docket=1` marks Docket's terminals, and `docket.workspace=<label>` replaces the
//!   Herdr workspace label that items and fixed sessions are closed by. The caller adds labels
//!   for Herdr clients to show (an item session's are [`crate::session::item_labels`]); a
//!   label change makes Docket's event stream resync once.
//! - **Status:** a live terminal's status is whatever Claude reported through OSC 7501, and
//!   `unknown` when it hasn't (core never guesses). A blocked report keeps its `kind`
//!   (`permission`, `question` or `auth`) and `msg`, which the UI shows as the reason. Claude Code reports by itself once hc answers
//!   its startup probe, so Docket adds no status hook. A finished terminal is `unknown`.
//! - **Session:** `session` becomes `HC_SESSION` for every `hc` command and picks the socket, so
//!   `npm run dev` gets a core of its own.
//!
//! `create_workspace` only records where the next agent runs (hc has no workspaces), and
//! `start_agent` makes the terminal. Closing kills a live terminal and removes it, so its name is
//! free again.
//!
//! # Core restarts
//!
//! - `hc server restart` (planned, e.g. after `hc update`): Claude keeps running and the next core
//!   adopts the terminal with its name, labels and status. Docket's connection breaks, and
//!   [`HcRuntime`] reconnects on the next call.
//! - `hc server stop` (or a reboot) ends Claude. The terminal stays listed as `finished`, with
//!   reason `server_stop`. Docket sees the agent as not alive, and the next open removes the
//!   terminal and starts a new Claude under the same name. The new Claude starts a new
//!   conversation.
//! - **Don't set `keep`.** A kept terminal comes back after a stop by running the command the
//!   program gave through OSC 7577, or a login shell if it gave none. Claude Code doesn't give
//!   one, so the terminal comes back live running a shell. Docket would then count it as a live
//!   agent and send prompts to the shell.
use super::{HcClient, HcError, socket_path, types};
use crate::session::{Agent, AgentStatus, Herdr};
use crate::tools::Tools;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;

/// The label every Docket terminal carries.
const MARK: (&str, &str) = ("docket", "1");
/// The label that groups an item's or a fixed session's terminals.
const WORKSPACE: &str = "docket.workspace";

pub struct HcRuntime {
    pub tools: Tools,
    /// hc session (`HC_SESSION`); `None` is core's default session.
    pub session: Option<String>,
    /// Where core's socket is; `None` works it out from the session and environment.
    pub socket: Option<PathBuf>,
    conn: Mutex<Option<HcClient>>,
    pending: Mutex<HashMap<String, Pending>>,
}

/// Where the next agent runs, from `create_workspace`.
struct Pending {
    cwd: PathBuf,
    label: String,
    env: Vec<(String, String)>,
}

impl HcRuntime {
    pub fn new(tools: Tools, session: Option<String>) -> Self {
        HcRuntime { tools, session, socket: None, conn: Mutex::new(None), pending: Mutex::new(HashMap::new()) }
    }

    /// An `hc` command for this session, on Docket's PATH.
    pub fn hc(&self) -> Command {
        let mut c = self.tools.cmd("hc");
        if let Some(s) = &self.session {
            c.env("HC_SESSION", s);
        }
        c
    }

    pub(super) fn socket(&self) -> PathBuf {
        self.socket.clone().unwrap_or_else(|| {
            let home = dirs::home_dir().unwrap_or_else(|| "/".into());
            socket_path(self.session.as_deref(), |k| std::env::var(k).ok(), &home)
        })
    }

    fn connect(&self) -> Result<HcClient, HcError> {
        HcClient::connect(&self.socket(), || {
            let mut c = self.hc();
            c.arg("connect");
            c
        })
    }

    /// A framed connection of its own, for watching a terminal (see [`super::observe`]).
    pub fn connect_framed(&self) -> Result<super::observe::Framed, HcError> {
        HcClient::connect_framed(&self.socket(), || {
            let mut c = self.hc();
            c.arg("connect");
            c
        })
    }

    /// Runs `f` on the connection, connecting first if needed. A broken connection is dropped and
    /// tried once more on a fresh one.
    fn with<R>(&self, f: impl Fn(&mut HcClient) -> Result<R, HcError>) -> Result<R, String> {
        let mut conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        for attempt in 0..2 {
            if conn.is_none() {
                *conn = Some(self.connect().map_err(|e| e.to_string())?);
            }
            match f(conn.as_mut().unwrap()) {
                Err(HcError::Io(_)) if attempt == 0 => *conn = None,
                r => return r.map_err(message),
            }
        }
        unreachable!()
    }

    /// Subscribes to Docket's terminals on a connection of its own (see [`super::events`]).
    pub fn subscribe(&self) -> Result<(super::events::Subscription, types::SubscribeResult), HcError> {
        let p = types::EventsSubscribeParams {
            labels: HashMap::from([(MARK.0.into(), MARK.1.into())]),
            ..Default::default()
        };
        self.connect()?.subscribe(&p)
    }

    fn list(&self, labels: &[(&str, &str)]) -> Result<Vec<types::Terminal>, String> {
        let p = types::TerminalListParams {
            all: true,
            labels: labels.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect(),
        };
        self.with(|c| c.list(&p)).map(|r| r.terminals)
    }

    /// Kill the terminal if it still runs, then remove it. Gone already is fine.
    fn close(&self, terminal: &str) -> Result<(), String> {
        self.with(|c| {
            let t = match c.get(terminal) {
                Err(e) if e.kind() == Some("not_found") => return Ok(()),
                r => r?,
            };
            if t.state == "live" {
                c.kill(&t.address).map(|_| ()).or_else(ignore_not_found)?;
            }
            c.rm(&t.address).map(|_| ()).or_else(ignore_not_found)
        })
    }
}

fn ignore_not_found(e: HcError) -> Result<(), HcError> {
    if e.kind() == Some("not_found") { Ok(()) } else { Err(e) }
}

/// `<kind>: <message>`, so callers can match on core's error kind as they did on Herdr's codes.
fn message(e: HcError) -> String {
    match e.kind() {
        Some(k) => format!("{k}: {e}"),
        None => e.to_string(),
    }
}

/// A terminal's status for the UI and delivery: what it reported while live, else `unknown`.
fn status_of(t: &types::Terminal) -> AgentStatus {
    status_from(t.state == "live", t.status.as_ref())
}

/// The reported status, with its `kind` and `msg`, while the terminal is live; else `unknown`
/// with no reason. An empty `msg` counts as none.
pub(crate) fn status_from(live: bool, status: Option<&types::Status>) -> AgentStatus {
    match status {
        Some(s) if live => AgentStatus {
            state: s.state.clone(),
            kind: s.kind.clone().filter(|k| !k.is_empty()),
            msg: s.msg.clone().filter(|m| !m.trim().is_empty()),
        },
        _ => "unknown".into(),
    }
}

impl Herdr for HcRuntime {
    fn ensure_server(&self) -> Result<(), String> {
        if self.with(|_| Ok(())).is_ok() {
            return Ok(());
        }
        // `hc server start` starts core detached, with the login shell's environment.
        let out = self.hc().args(["server", "start"]).output().map_err(|e| format!("cannot run hc: {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr);
            return Err(format!("hc server start failed: {}", err.trim()));
        }
        self.with(|_| Ok(()))
    }

    fn agent_alive(&self, name: &str) -> bool {
        self.with(|c| c.get(name)).is_ok_and(|t| t.state == "live")
    }

    fn close_agent(&self, name: &str) -> Result<(), String> {
        self.close(name)
    }

    fn list_agents(&self) -> Result<Vec<Agent>, String> {
        let agent = |t: types::Terminal| Some(Agent { running: t.state == "live", cwd: t.cwd.into(), name: t.name? });
        Ok(self.list(&[MARK])?.into_iter().filter_map(agent).collect())
    }

    fn close_workspaces_labeled(&self, label: &str) -> Result<(), String> {
        for t in self.list(&[(WORKSPACE, label)])? {
            self.close(&t.address)?;
        }
        Ok(())
    }

    fn create_workspace(&self, cwd: &Path, label: &str, env: &[(String, String)]) -> Result<String, String> {
        let p = Pending { cwd: cwd.into(), label: label.into(), env: env.to_vec() };
        self.pending.lock().unwrap().insert(label.into(), p);
        Ok(label.into())
    }

    fn start_agent(&self, name: &str, pane: &str, args: &[String], labels: &[(String, String)]) -> Result<(), String> {
        let p = self.pending.lock().unwrap().remove(pane).ok_or_else(|| format!("no workspace `{pane}` to start {name} in"))?;
        // Claude runs from Docket's PATH (the login shell's, plus the tool settings), and so do
        // the programs it starts.
        let claude = self.tools.which("claude").map_or_else(|| "claude".into(), |p| p.display().to_string());
        let mut env: HashMap<String, String> = p.env.into_iter().collect();
        env.insert("PATH".into(), self.tools.path.clone());
        let params = types::TerminalRunParams {
            name: Some(name.into()),
            cwd: Some(p.cwd.display().to_string()),
            argv: std::iter::once(claude).chain(args.iter().cloned()).collect(),
            env,
            labels: labels
                .iter()
                .cloned()
                .chain([(MARK.0.into(), MARK.1.into()), (WORKSPACE.into(), p.label)])
                .collect(),
            // Not kept: see "Core restarts" above.
            keep: false,
            ..Default::default()
        };
        self.with(|c| c.run(&params)).map(|_| ())
    }

    fn label_agent(&self, name: &str, labels: &[(String, String)]) -> Result<(), String> {
        let p = types::TerminalLabelParams { terminal: name.into(), labels: labels.iter().cloned().collect() };
        self.with(|c| c.label(&p)).map(|_| ())
    }

    fn agent_statuses(&self) -> Result<Vec<(String, AgentStatus)>, String> {
        Ok(self.list(&[MARK])?.iter().filter_map(|t| Some((t.name.clone()?, status_of(t)))).collect())
    }

    fn prompt(&self, name: &str, text: &str) -> Result<(), String> {
        let p = types::TerminalSendParams {
            terminal: name.into(),
            text: text.into(),
            caller: None,
            force: false,
            if_: None,
            timeout: None,
            wait: false,
        };
        // Core refuses with kind `blocked` while Claude is on a dialog, as Herdr did.
        self.with(|c| c.send(&p)).map(|_| ()).map_err(|e| e.replacen("blocked:", "agent_blocked:", 1))
    }
}

#[cfg(test)]
mod tests {
    use super::super::fake::{FakeCore, hello};
    use super::*;
    use serde_json::{Value, json};
    use std::sync::{Arc, Mutex};

    fn terminal(addr: &str, name: &str, state: &str, status: Option<&str>, ws: &str) -> Value {
        json!({ "address": addr, "name": name, "argv": ["claude"], "cwd": "/w", "state": state,
                "created_ms": 1, "screen": "", "cols": 80, "rows": 24,
                "labels": { "docket": "1", "docket.workspace": ws },
                "status": status.map(|s| json!({ "state": s })) })
    }

    /// A fake core holding `terminals`; run adds one, kill finishes one, rm removes one.
    fn core(terminals: Vec<Value>) -> (FakeCore, Arc<Mutex<Vec<Value>>>) {
        let ts = Arc::new(Mutex::new(terminals));
        let held = ts.clone();
        let c = FakeCore::start(Box::new(move |m, p| {
            let mut ts = held.lock().unwrap();
            let find = |ts: &Vec<Value>, t: &Value| ts.iter().position(|x| x["address"] == *t || x["name"] == *t);
            let missing = || Err(json!({ "code": -32000, "message": "no terminal", "data": { "kind": "not_found" } }));
            let r = match m {
                "hello" => Ok(hello()),
                "terminal.list" => {
                    let want = p["labels"].as_object().cloned().unwrap_or_default();
                    let hits: Vec<Value> =
                        ts.iter().filter(|t| want.iter().all(|(k, v)| t["labels"][k] == *v)).cloned().collect();
                    Ok(json!({ "terminals": hits, "hidden_finished": 0, "machines": [] }))
                }
                "terminal.get" => find(&ts, &p["terminal"]).map_or_else(missing, |i| Ok(ts[i].clone())),
                "terminal.kill" => match find(&ts, &p["terminal"]) {
                    Some(i) => {
                        ts[i]["state"] = json!("finished");
                        Ok(ts[i].clone())
                    }
                    None => missing(),
                },
                "terminal.rm" => match find(&ts, &p["terminal"]) {
                    Some(i) => {
                        let t = ts.remove(i);
                        Ok(json!({ "removed": t["address"] }))
                    }
                    None => missing(),
                },
                "terminal.run" => {
                    let addr = format!("t{}", ts.len() + 10);
                    let mut t = terminal(&addr, p["name"].as_str().unwrap(), "live", None, "");
                    t["labels"] = p["labels"].clone();
                    ts.push(t.clone());
                    Ok(t)
                }
                "terminal.label" => match find(&ts, &p["terminal"]) {
                    Some(i) => {
                        for (k, v) in p["labels"].as_object().unwrap() {
                            ts[i]["labels"][k] = v.clone();
                        }
                        Ok(ts[i].clone())
                    }
                    None => missing(),
                },
                "terminal.send" if p["terminal"] == "dk-busy" => {
                    Err(json!({ "code": -32000, "message": "on a dialog", "data": { "kind": "blocked" } }))
                }
                "terminal.send" => Ok(json!({ "turn": 1 })),
                _ => Err(json!({ "code": -32601, "message": m })),
            };
            (vec![], r)
        }));
        (c, ts)
    }

    fn runtime(c: &FakeCore) -> HcRuntime {
        let mut r = HcRuntime::new(Tools::current(), Some("docket-test".into()));
        r.socket = Some(c.path.clone());
        r
    }

    #[test]
    fn starting_an_agent_runs_claude_in_a_labeled_terminal() {
        let (c, ts) = core(vec![]);
        let h = runtime(&c);
        h.ensure_server().unwrap();
        let pane = h.create_workspace(Path::new("/items/x"), "x-plan", &[("DOCKET_ITEM".into(), "/items/x".into())]).unwrap();
        let shown = [("docket.title".to_string(), "Fix it".to_string())];
        h.start_agent("dk-1-plan", &pane, &["--settings".into(), "s.json".into()], &shown).unwrap();

        let calls = c.calls.lock().unwrap();
        let run = &calls.iter().find(|(m, _)| m == "terminal.run").unwrap().1;
        assert_eq!(run["name"], "dk-1-plan");
        assert_eq!(run["cwd"], "/items/x");
        assert!(run["argv"][0].as_str().unwrap().ends_with("claude"));
        assert_eq!(run["argv"][1], "--settings");
        assert_eq!(run["env"]["DOCKET_ITEM"], "/items/x");
        assert!(run["env"]["PATH"].is_string());
        assert_eq!(run["labels"], json!({ "docket": "1", "docket.workspace": "x-plan", "docket.title": "Fix it" }));
        assert_ne!(run["keep"], json!(true), "a kept terminal comes back as a shell after a core stop");
        drop(calls);
        assert!(h.agent_alive("dk-1-plan"));
        assert_eq!(ts.lock().unwrap().len(), 1);

        h.label_agent("dk-1-plan", &[("docket.title".into(), "Fix it now".into())]).unwrap();
        assert_eq!(ts.lock().unwrap()[0]["labels"]["docket.title"], "Fix it now");
        assert_eq!(ts.lock().unwrap()[0]["labels"]["docket.workspace"], "x-plan", "other labels stay");
    }

    #[test]
    fn closing_kills_and_removes_and_tolerates_gone_terminals() {
        let (c, ts) = core(vec![
            terminal("t1", "dk-a", "live", None, "x-plan"),
            terminal("t2", "dk-b", "finished", None, "x-plan"),
            terminal("t3", "dk-c", "live", None, "y-plan"),
        ]);
        let h = runtime(&c);
        h.close_agent("dk-gone").unwrap();
        h.close_workspaces_labeled("x-plan").unwrap();
        let left: Vec<String> = ts.lock().unwrap().iter().map(|t| t["name"].as_str().unwrap().into()).collect();
        assert_eq!(left, ["dk-c"]);
        assert_eq!(c.methods().iter().filter(|m| *m == "terminal.kill").count(), 1, "only the live one is killed");
        h.close_agent("dk-c").unwrap();
        assert!(ts.lock().unwrap().is_empty());
        assert!(!h.agent_alive("dk-c"));
    }

    #[test]
    fn statuses_come_from_what_claude_reported() {
        let mut blocked = terminal("t1", "dk-a", "live", Some("blocked"), "a");
        blocked["status"] = json!({ "state": "blocked", "kind": "permission", "msg": "trust this folder" });
        let mut gone = terminal("t3", "dk-c", "finished", Some("blocked"), "c");
        gone["status"] = json!({ "state": "blocked", "kind": "permission", "msg": "stale" });
        let (c, _) = core(vec![blocked, terminal("t2", "dk-b", "live", None, "b"), gone]);
        let h = runtime(&c);
        let st = h.agent_statuses().unwrap();
        let blocked = AgentStatus { state: "blocked".into(), kind: Some("permission".into()), msg: Some("trust this folder".into()) };
        assert_eq!(st, [("dk-a".into(), blocked), ("dk-b".into(), "unknown".into()), ("dk-c".into(), "unknown".into())]);
        let agent = |name: &str, running| Agent { name: name.into(), running, cwd: "/w".into() };
        assert_eq!(h.list_agents().unwrap(), [agent("dk-a", true), agent("dk-b", true), agent("dk-c", false)]);
    }

    #[test]
    fn a_prompt_to_a_session_on_a_dialog_is_refused_as_before() {
        let (c, _) = core(vec![]);
        let h = runtime(&c);
        h.prompt("dk-a", "hello").unwrap();
        let err = h.prompt("dk-busy", "hello").unwrap_err();
        assert!(err.starts_with("agent_blocked:"), "{err}");
    }

    #[test]
    fn no_core_and_no_hc_is_an_error_not_a_hang() {
        let mut h = HcRuntime::new(Tools { path: "/nonexistent".into() }, None);
        h.socket = Some("/nonexistent/hc.sock".into());
        assert!(h.ensure_server().is_err());
        assert!(!h.agent_alive("dk-a"));
    }

    /// Live check against the installed hc, in a throwaway session.
    /// Run with `cargo test --lib -- --ignored hc_live`.
    #[test]
    #[ignore]
    fn hc_live_starts_lists_and_closes() {
        let h = HcRuntime::new(Tools::login(), Some("docket-test".into()));
        h.ensure_server().unwrap();
        let pane = h.create_workspace(&std::env::temp_dir(), "docket-live", &[]).unwrap();
        let shown = [("docket.title".to_string(), "Live check · plan".to_string())];
        h.start_agent("dk-live-test", &pane, &["--version".into()], &shown).unwrap();
        assert!(h.list_agents().unwrap().iter().any(|a| a.name == "dk-live-test"));
        h.label_agent("dk-live-test", &[("docket.title".into(), "Renamed".into())]).unwrap();
        let t = h.list(&[MARK]).unwrap().into_iter().find(|t| t.name.as_deref() == Some("dk-live-test")).unwrap();
        assert_eq!(t.labels.get("docket.title").map(String::as_str), Some("Renamed"));
        assert_eq!(t.labels.get("docket.workspace").map(String::as_str), Some("docket-live"));
        h.close_workspaces_labeled("docket-live").unwrap();
        assert!(!h.list_agents().unwrap().iter().any(|a| a.name == "dk-live-test"));
        let _ = h.hc().args(["server", "stop"]).output();
    }
}
