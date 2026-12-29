//! Following Docket's terminals through core's `events.subscribe`, so session status arrives as it
//! changes instead of on the next poll.
//!
//! # Contract
//!
//! - **Own connection:** [`HcClient::subscribe`] takes the client. In plain mode the connection
//!   then carries only notifications, and calls on it would drop them anyway.
//! - **Snapshot, then changes:** the reply holds the matching terminals and a `seq`; `event`
//!   notifications follow, each with a `seq`, the terminal's `address`, a `type` and its `data`.
//!   A `heartbeat` comes every 15 s. Events at or below the snapshot's `seq` are ignored.
//! - **Events invalidate:** [`Terminals`] applies the few event types that settle a session's
//!   status (`created`, `restarted`, `status`, `finished`, `removed`). One it can't place (an
//!   unknown terminal, a `lost` or `labels` change, a body it can't read) asks for a resync
//!   instead of guessing. Other types don't change status and are skipped, as are types core adds
//!   later.
//! - **Resync:** after `missed` (core dropped events for a slow subscriber), a resync, or a broken
//!   connection, [`follow`] subscribes again on a fresh connection, and that reply is the re-read.
//!   Subscribing before reading means nothing that changes in between is lost.
//!
//! [`follow`] hands its caller each terminal's status as `(name, status)` pairs, with a blocked
//! session's `kind` and `msg`, as [`super::runtime`] reads them for the poll, and `None` while it can't subscribe. `app.rs`
//! feeds them to `delivery::Poller`, whose 1.5 s poll reads `terminal.list` only while the
//! subscription is down.
use super::runtime::status_from;
use crate::session::AgentStatus;
use super::{HcClient, HcError, Result, types};
use serde::Deserialize;
use serde_json::Value;
use std::collections::BTreeMap;
use std::time::Duration;

/// One notification on a subscription.
#[derive(Debug, Clone, PartialEq)]
pub enum Note {
    Event(Event),
    Heartbeat,
    /// Core dropped events for this subscriber: what's known is stale.
    Missed,
    /// A notification this client doesn't know.
    Other(String),
}

/// One fact change about a terminal.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct Event {
    pub seq: u64,
    /// The terminal's address (`t7`), not its name.
    #[serde(default)]
    pub terminal: String,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub data: Value,
}

/// A connection that only carries a subscription's notifications.
pub struct Subscription {
    client: HcClient,
}

impl HcClient {
    /// Subscribes on this connection, which from then on only carries notifications.
    pub fn subscribe(mut self, p: &types::EventsSubscribeParams) -> Result<(Subscription, types::SubscribeResult)> {
        let snapshot = self.call("events.subscribe", p)?;
        Ok((Subscription { client: self }, snapshot))
    }
}

impl Subscription {
    /// Waits for the next notification.
    pub fn next(&mut self) -> Result<Note> {
        loop {
            let msg = self.client.read_message()?;
            let Some(method) = msg.get("method").and_then(Value::as_str) else { continue };
            return Ok(match method {
                "event" => Note::Event(
                    serde_json::from_value(msg["params"].clone()).map_err(|e| HcError::Protocol(format!("event: {e}")))?,
                ),
                "heartbeat" => Note::Heartbeat,
                "missed" => Note::Missed,
                other => Note::Other(other.into()),
            });
        }
    }
}

/// What an event did to the known statuses.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Applied {
    Changed,
    Same,
    /// The event can't be placed: subscribe again and start from that snapshot.
    Resync,
}

#[derive(Debug, Clone, PartialEq)]
struct Entry {
    name: Option<String>,
    live: bool,
    /// The last status reported, as if live (see [`Entry::status`]).
    status: Option<AgentStatus>,
}

impl Entry {
    fn status(&self) -> AgentStatus {
        match &self.status {
            Some(s) if self.live => s.clone(),
            _ => "unknown".into(),
        }
    }
}

/// A reported status with its reason, read as if the terminal were live.
fn reported(s: &types::Status) -> AgentStatus {
    status_from(true, Some(s))
}

impl From<&types::Terminal> for Entry {
    fn from(t: &types::Terminal) -> Self {
        Entry { name: t.name.clone(), live: t.state == "live", status: t.status.as_ref().map(reported) }
    }
}

/// The subscribed terminals, kept up to date from events.
#[derive(Debug, Default)]
pub struct Terminals {
    seq: u64,
    by_address: BTreeMap<String, Entry>,
}

impl Terminals {
    pub fn new(snapshot: &types::SubscribeResult) -> Self {
        let by_address = snapshot.terminals.iter().map(|t| (t.address.clone(), Entry::from(t))).collect();
        Terminals { seq: snapshot.seq, by_address }
    }

    pub fn apply(&mut self, e: &Event) -> Applied {
        if e.seq <= self.seq {
            return Applied::Same;
        }
        self.seq = e.seq;
        let before = self.by_address.get(&e.terminal).cloned();
        match e.kind.as_str() {
            "created" | "restarted" => match serde_json::from_value::<types::Terminal>(e.data.clone()) {
                Ok(t) => {
                    self.by_address.insert(e.terminal.clone(), Entry::from(&t));
                }
                Err(_) => return Applied::Resync,
            },
            "status" => {
                let Some(t) = self.by_address.get_mut(&e.terminal) else { return Applied::Resync };
                let Some(status) = e.data.get("status") else { return Applied::Resync };
                t.status = match status {
                    Value::Null => None,
                    s => match serde_json::from_value::<types::Status>(s.clone()) {
                        Ok(s) => Some(reported(&s)),
                        Err(_) => return Applied::Resync,
                    },
                };
            }
            "finished" => {
                let Some(t) = self.by_address.get_mut(&e.terminal) else { return Applied::Resync };
                t.live = false;
            }
            "removed" => {
                self.by_address.remove(&e.terminal);
            }
            "lost" | "labels" => return Applied::Resync,
            _ => return Applied::Same,
        }
        if self.by_address.get(&e.terminal) == before.as_ref() { Applied::Same } else { Applied::Changed }
    }

    /// Each named terminal's status, as the poll words it.
    pub fn statuses(&self) -> Vec<(String, AgentStatus)> {
        self.by_address.values().filter_map(|t| Some((t.name.clone()?, t.status()))).collect()
    }
}

/// Follows a subscription for good: `connect` opens a fresh one, and `on` gets the statuses
/// after the snapshot and after each change, or `None` when the subscription broke or couldn't
/// start. Retries wait `retry`, doubling to a minute while core stays away. Returns when `on`
/// returns false.
pub fn follow(
    mut connect: impl FnMut() -> Result<(Subscription, types::SubscribeResult)>,
    mut on: impl FnMut(Option<Vec<(String, AgentStatus)>>) -> bool,
    retry: Duration,
) {
    let mut wait = retry;
    loop {
        let (mut sub, snapshot) = match connect() {
            Ok(s) => s,
            Err(_) => {
                if !on(None) {
                    return;
                }
                std::thread::sleep(wait);
                wait = (wait * 2).min(Duration::from_secs(60)).max(retry);
                continue;
            }
        };
        wait = retry;
        let mut terminals = Terminals::new(&snapshot);
        if !on(Some(terminals.statuses())) {
            return;
        }
        loop {
            match sub.next() {
                Ok(Note::Event(e)) => match terminals.apply(&e) {
                    Applied::Changed => {
                        if !on(Some(terminals.statuses())) {
                            return;
                        }
                    }
                    Applied::Same => {}
                    Applied::Resync => break,
                },
                Ok(Note::Missed) => break,
                Ok(Note::Heartbeat | Note::Other(_)) => {}
                Err(_) => {
                    if !on(None) {
                        return;
                    }
                    std::thread::sleep(wait);
                    break;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::fake::{FakeCore, hello};
    use super::*;
    use serde_json::json;
    use std::sync::{Arc, Mutex};

    fn terminal(addr: &str, name: &str, state: &str, status: Option<&str>) -> Value {
        json!({ "address": addr, "name": name, "argv": ["claude"], "cwd": "/w", "state": state,
                "created_ms": 1, "screen": "exact", "cols": 80, "rows": 24, "labels": { "docket": "1" },
                "status": status.map(|s| json!({ "state": s })) })
    }

    fn event(seq: u64, addr: &str, kind: &str, data: Value) -> Event {
        Event { seq, terminal: addr.into(), kind: kind.into(), data }
    }

    fn note(e: &Event) -> Value {
        json!({ "jsonrpc": "2.0", "method": "event", "params": { "seq": e.seq, "terminal": e.terminal, "type": e.kind, "data": e.data } })
    }

    fn status(seq: u64, addr: &str, s: Option<&str>) -> Event {
        event(seq, addr, "status", json!({ "reported": true, "records": {}, "status": s.map(|s| json!({ "state": s })) }))
    }

    fn snapshot(seq: u64, terminals: Vec<Value>) -> types::SubscribeResult {
        serde_json::from_value(json!({ "seq": seq, "terminals": terminals })).unwrap()
    }

    #[test]
    fn events_keep_statuses_current() {
        let mut t = Terminals::new(&snapshot(4, vec![terminal("t1", "dk-a", "live", Some("idle"))]));
        assert_eq!(t.statuses(), [("dk-a".into(), "idle".into())]);

        assert_eq!(t.apply(&status(5, "t1", Some("working"))), Applied::Changed);
        assert_eq!(t.apply(&event(6, "t2", "created", terminal("t2", "dk-b", "live", None))), Applied::Changed);
        assert_eq!(t.statuses(), [("dk-a".into(), "working".into()), ("dk-b".into(), "unknown".into())]);

        assert_eq!(t.apply(&event(7, "t1", "turn", json!({ "state": "idle", "turn": 1 }))), Applied::Same);
        assert_eq!(t.apply(&status(8, "t1", Some("working"))), Applied::Same, "no change");
        assert_eq!(t.apply(&event(9, "t1", "finished", json!({ "exit_code": 0 }))), Applied::Changed);
        assert_eq!(t.statuses()[0], ("dk-a".into(), "unknown".into()), "a finished session is unknown");
        assert_eq!(t.apply(&event(10, "t1", "removed", json!({}))), Applied::Changed);
        assert_eq!(t.statuses(), [("dk-b".into(), "unknown".into())]);
    }

    #[test]
    fn a_status_event_carries_why_the_session_is_blocked() {
        let mut t = Terminals::new(&snapshot(1, vec![terminal("t1", "dk-a", "live", Some("working"))]));
        let why = json!({ "reported": true, "records": {}, "status": { "state": "blocked", "kind": "question", "msg": "Which branch?" } });
        assert_eq!(t.apply(&event(2, "t1", "status", why)), Applied::Changed);
        let blocked = AgentStatus { state: "blocked".into(), kind: Some("question".into()), msg: Some("Which branch?".into()) };
        assert_eq!(t.statuses(), [("dk-a".into(), blocked)]);
        assert_eq!(t.apply(&status(3, "t1", Some("working"))), Applied::Changed);
        assert_eq!(t.statuses(), [("dk-a".into(), "working".into())], "the reason goes with the dialog");
    }

    #[test]
    fn events_from_before_the_snapshot_are_ignored() {
        let mut t = Terminals::new(&snapshot(4, vec![terminal("t1", "dk-a", "live", Some("idle"))]));
        assert_eq!(t.apply(&status(4, "t1", Some("working"))), Applied::Same);
        assert_eq!(t.statuses(), [("dk-a".into(), "idle".into())]);
    }

    #[test]
    fn what_cant_be_placed_asks_for_a_resync() {
        let mut t = Terminals::new(&snapshot(0, vec![]));
        assert_eq!(t.apply(&status(1, "t9", Some("idle"))), Applied::Resync, "unknown terminal");
        assert_eq!(t.apply(&event(2, "t9", "lost", json!({}))), Applied::Resync);
        assert_eq!(t.apply(&event(3, "t9", "created", json!({ "garbled": true }))), Applied::Resync);
        assert_eq!(t.apply(&event(4, "t9", "some_future_type", json!({}))), Applied::Same);
    }

    /// A fake core whose `n`th subscription gets `subs[n]`: a snapshot and the notes after it.
    fn core(subs: Vec<(Value, Vec<Value>)>) -> (FakeCore, Arc<Mutex<Vec<Value>>>) {
        let next = Arc::new(Mutex::new(0usize));
        let params = Arc::new(Mutex::new(vec![]));
        let seen = params.clone();
        let c = FakeCore::start(Box::new(move |m, p| match m {
            "hello" => (vec![], Ok(hello())),
            "events.subscribe" => {
                seen.lock().unwrap().push(p.clone());
                let mut n = next.lock().unwrap();
                let (snap, notes) = subs.get(*n).cloned().unwrap_or((json!({ "seq": 0, "terminals": [] }), vec![Value::Null]));
                *n += 1;
                (notes, Ok(snap))
            }
            _ => (vec![], Err(json!({ "code": -32601, "message": m }))),
        }));
        (c, params)
    }

    fn run(c: &FakeCore, stop_after: usize) -> Vec<Option<Vec<(String, AgentStatus)>>> {
        let mut got = vec![];
        let path = c.path.clone();
        let p = types::EventsSubscribeParams { labels: [("docket".into(), "1".into())].into(), ..Default::default() };
        follow(
            || HcClient::socket(&path)?.subscribe(&p),
            |s| {
                got.push(s);
                got.len() < stop_after
            },
            Duration::ZERO,
        );
        got
    }

    #[test]
    fn follow_pushes_the_snapshot_then_each_change() {
        let (c, params) = core(vec![(
            json!({ "seq": 1, "terminals": [terminal("t1", "dk-a", "live", None)] }),
            vec![
                json!({ "jsonrpc": "2.0", "method": "heartbeat", "params": { "seq": 1 } }),
                note(&status(2, "t1", Some("working"))),
                note(&event(3, "t1", "title", json!({ "title": "x" }))),
                note(&status(4, "t1", Some("idle"))),
            ],
        )]);
        let got = run(&c, 3);
        let s = |st: &str| Some(vec![("dk-a".to_string(), AgentStatus::from(st))]);
        assert_eq!(got, [s("unknown"), s("working"), s("idle")]);
        assert_eq!(params.lock().unwrap()[0]["labels"], json!({ "docket": "1" }));
    }

    #[test]
    fn missed_and_resync_subscribe_again_and_reread() {
        let missed = json!({ "jsonrpc": "2.0", "method": "missed", "params": { "seq": 9 } });
        let (c, _) = core(vec![
            (json!({ "seq": 1, "terminals": [terminal("t1", "dk-a", "live", Some("idle"))] }), vec![missed]),
            (
                json!({ "seq": 9, "terminals": [terminal("t1", "dk-a", "live", Some("working"))] }),
                vec![note(&status(10, "t7", Some("idle")))],
            ),
            (json!({ "seq": 10, "terminals": [terminal("t7", "dk-b", "live", Some("idle"))] }), vec![]),
        ]);
        let got = run(&c, 3);
        assert_eq!(
            got,
            [
                Some(vec![("dk-a".into(), "idle".into())]),
                Some(vec![("dk-a".into(), "working".into())]),
                Some(vec![("dk-b".into(), "idle".into())]),
            ]
        );
        assert_eq!(c.methods(), ["events.subscribe"; 3]);
    }

    #[test]
    fn a_dropped_connection_reports_none_then_reconnects() {
        let (c, _) = core(vec![
            (json!({ "seq": 1, "terminals": [terminal("t1", "dk-a", "live", Some("idle"))] }), vec![Value::Null]),
            (json!({ "seq": 2, "terminals": [] }), vec![]),
        ]);
        let got = run(&c, 3);
        assert_eq!(got, [Some(vec![("dk-a".into(), "idle".into())]), None, Some(vec![])]);
    }

    #[test]
    fn no_core_reports_none_and_keeps_trying() {
        let path = std::path::PathBuf::from("/nonexistent/hc.sock");
        let mut tries = 0;
        let mut got = vec![];
        follow(
            || {
                tries += 1;
                HcClient::socket(&path)?.subscribe(&Default::default())
            },
            |s| {
                got.push(s);
                got.len() < 3
            },
            Duration::ZERO,
        );
        assert_eq!(got, [None, None, None]);
        assert_eq!(tries, 3);
    }
}

#[cfg(test)]
mod live {
    use super::*;
    use crate::hc::HcRuntime;
    use crate::session::Herdr;
    use crate::tools::Tools;
    use std::sync::mpsc;
    use std::path::Path;
    use std::time::Instant;

    /// Live check: starts Claude in a throwaway hc session (`HC_SESSION`, default `docket-live`),
    /// types one short prompt once it reports idle, and prints each status pushed. Costs one model
    /// turn. `DOCKET_LIVE_DIR` must be a folder Claude already trusts (the trust dialog resets
    /// Claude's status reporting). Run with
    /// `DOCKET_LIVE_DIR=… cargo test --lib -- --ignored hc_live_events --nocapture`.
    #[test]
    #[ignore]
    fn hc_live_events_follow_a_claude_turn() {
        let session = std::env::var("HC_SESSION").unwrap_or_else(|_| "docket-live".into());
        let dir = std::env::var("DOCKET_LIVE_DIR").expect("DOCKET_LIVE_DIR: a folder Claude trusts");
        let h = HcRuntime::new(Tools::login(), Some(session.clone()));
        h.ensure_server().unwrap();
        let name = "dk-live-events";
        let (tx, rx) = mpsc::channel();
        let s = session.clone();
        std::thread::spawn(move || {
            let sub = || HcRuntime::new(Tools::login(), Some(s.clone())).subscribe();
            follow(sub, |st| tx.send(st).is_ok(), Duration::from_secs(1));
        });
        assert!(rx.recv_timeout(Duration::from_secs(10)).unwrap().is_some(), "subscribed");

        let pane = h.create_workspace(Path::new(&dir), "docket-live-events", &[]).unwrap();
        h.start_agent(name, &pane, &["--model".into(), "haiku".into()], &[]).unwrap();

        let start = Instant::now();
        let mut seen: Vec<String> = vec![];
        let mut prompted = false;
        while start.elapsed() < Duration::from_secs(90) {
            let Ok(Some(statuses)) = rx.recv_timeout(Duration::from_secs(5)) else { continue };
            let Some((_, st)) = statuses.into_iter().find(|(n, _)| n == name) else { continue };
            let st = st.state;
            eprintln!("{:>5.1}s {st}", start.elapsed().as_secs_f32());
            seen.push(st.clone());
            if st == "idle" && !prompted {
                h.prompt(name, "Reply with the single word: hi").unwrap();
                prompted = true;
            } else if prompted && seen.iter().any(|s| s == "working") && (st == "idle" || st == "done") {
                break;
            }
        }
        h.close_workspaces_labeled("docket-live-events").unwrap();
        assert!(prompted, "never idle: {seen:?}");
        assert!(seen.iter().any(|s| s == "working"), "{seen:?}");
        assert!(seen.last().is_some_and(|s| s == "idle" || s == "done"), "{seen:?}");
    }
}
