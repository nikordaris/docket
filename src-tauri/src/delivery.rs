//! Getting submitted comments (and the opening prompt) to an item's session, and telling the UI
//! what each session is doing.
//!
//! A session that's working picks its outbox up itself, through its hooks (`comments_hook.py`):
//! after each tool call, or when it tries to stop. One that's idle can't, so Docket types the batch
//! in with hc's `terminal.send`. One that's blocked on a dialog is left alone until it's answered.
//! Every deliverer claims a batch by renaming it into `delivered/` first, so each is delivered once.
//!
//! [`Poller`] drives delivery and sends the UI each session's state (`agent-status`). hc's events
//! (`hc::events`, followed in `app.rs`) push statuses as they change, and a timer ticks every
//! 1.5 s: on the pushed statuses while the subscription is up (so a comment submitted to an idle
//! session still goes out), and by reading hc's terminals while it's down. Claude Code reports its own state to hc (OSC 7501,
//! once hc answers its startup probe); a session that hasn't reported is `unknown` and isn't typed
//! into. Start sends the session's opening prompt the same way.
//!
//! A blocked session's state carries Claude's reason (`kind` and `msg`), which the UI shows on the
//! item's row and header. A new reason on a session that stays blocked is a change too, so it is
//! reported.
use crate::flow;
use crate::session::{self, AgentStatus, Herdr};
use crate::store::Store;
use serde::Serialize;
use std::collections::{BTreeMap, HashMap};

/// What one session is doing, for the UI.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentState {
    /// The Herdr agent: what the Claude panel attaches to.
    pub agent: String,
    /// An item's session: its item.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub slug: Option<String>,
    /// A session from before one session per item (its plan or build agent). None for the item's session.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub task: Option<String>,
    /// The orchestrator's session.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub orchestrator: bool,
    /// `idle`, `working`, `blocked`, `done` or `unknown`.
    pub status: String,
    /// Why it's blocked: `permission`, `question` or `auth`, when Claude said.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
    /// What it's waiting on, in Claude's words, when it said.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub msg: Option<String>,
}

/// Who each Docket agent name belongs to.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Owner {
    /// The item's own session.
    Item(String),
    /// A session from before one session per item, running its plan or build agent.
    Task { slug: String, task: String },
    Orchestrator,
}

/// Agent names of every item's session and the orchestrator's.
pub fn owners(store: &Store) -> HashMap<String, Owner> {
    let mut out = HashMap::new();
    for i in store.list_items().unwrap_or_default() {
        out.insert(session::agent_name(&i.slug), Owner::Item(i.slug.clone()));
        for (agent, task) in session::task_agents(store, &i.slug) {
            out.insert(agent, Owner::Task { slug: i.slug.clone(), task });
        }
    }
    out.insert(crate::orchestrator::AGENT.to_string(), Owner::Orchestrator);
    out
}

/// The UI's view of `statuses` (from Herdr), for agents Docket knows.
pub fn states(owners: &HashMap<String, Owner>, statuses: &[(String, AgentStatus)]) -> Vec<AgentState> {
    let mut out: Vec<AgentState> = statuses
        .iter()
        .filter_map(|(name, status)| {
            let (slug, task, orchestrator) = match owners.get(name)? {
                Owner::Item(slug) => (Some(slug.clone()), None, false),
                Owner::Task { slug, task } => (Some(slug.clone()), Some(task.clone()), false),
                Owner::Orchestrator => (None, None, true),
            };
            Some(AgentState {
                agent: name.clone(),
                slug,
                task,
                orchestrator,
                status: status.state.clone(),
                kind: status.kind.clone(),
                msg: status.msg.clone(),
            })
        })
        .collect();
    out.sort_by(|a, b| (&a.slug, &a.task, a.orchestrator).cmp(&(&b.slug, &b.task, b.orchestrator)));
    out
}

/// Whether a session is waiting for input: Herdr says `idle`, or `done` (finished its turn).
fn waiting(status: &str) -> bool {
    matches!(status, "idle" | "done")
}

/// Type each idle item session's waiting batches into it. A batch Herdr refuses (the session went
/// onto a dialog in between) goes back in the outbox. Returns the agents prompted.
pub fn deliver_tick(store: &Store, herdr: &dyn Herdr, owners: &HashMap<String, Owner>, statuses: &[(String, AgentStatus)]) -> Vec<String> {
    let mut prompted = vec![];
    for (name, status) in statuses {
        let Some(Owner::Item(slug)) = owners.get(name) else { continue };
        if !waiting(&status.state) || !flow::has_outbox(store, slug) {
            continue;
        }
        let dir = flow::doc_dir(store, slug);
        let mut batches = vec![];
        while let Some(b) = flow::claim(store, slug) {
            batches.push(b);
        }
        if batches.is_empty() {
            continue;
        }
        let text = batches.iter().map(|b| flow::render_batch(b, &dir)).collect::<Vec<_>>().join("\n");
        match herdr.prompt(name, &text) {
            Ok(()) => prompted.push(name.clone()),
            Err(_) => {
                // Put them back for the next tick (or the session's own hooks).
                for b in &batches {
                    let _ = std::fs::remove_file(flow::delivered_dir(store, slug).join(format!("{}.json", b.id)));
                    let _ = flow::enqueue(store, slug, b);
                }
            }
        }
    }
    prompted
}

/// The poller's memory between ticks: the last statuses sent to the UI, who owns each agent name
/// (rebuilt when an agent shows up that it doesn't know), and the statuses hc's events last pushed.
#[derive(Default)]
pub struct Poller {
    last: BTreeMap<String, AgentStatus>,
    owners: HashMap<String, Owner>,
    pushed: Option<Vec<(String, AgentStatus)>>,
}

impl Poller {
    /// One timed tick: deliver to idle sessions, and return the UI's view if anything changed.
    /// While events are pushing statuses it uses those; otherwise it reads hc.
    pub fn tick(&mut self, store: &Store, herdr: &dyn Herdr) -> Option<Vec<AgentState>> {
        let statuses = match &self.pushed {
            Some(s) => s.clone(),
            None => herdr.agent_statuses().ok()?,
        };
        self.apply(store, herdr, statuses)
    }

    /// Statuses pushed by hc's events: delivered on and reported at once. `None` means the
    /// subscription is down, so ticks read hc again.
    pub fn push(&mut self, store: &Store, herdr: &dyn Herdr, statuses: Option<Vec<(String, AgentStatus)>>) -> Option<Vec<AgentState>> {
        self.pushed = statuses.clone();
        self.apply(store, herdr, statuses?)
    }

    fn apply(&mut self, store: &Store, herdr: &dyn Herdr, statuses: Vec<(String, AgentStatus)>) -> Option<Vec<AgentState>> {
        if statuses.iter().any(|(n, _)| n.starts_with("dk-") && !self.owners.contains_key(n)) {
            self.owners = owners(store);
        }
        deliver_tick(store, herdr, &self.owners, &statuses);
        let now: BTreeMap<String, AgentStatus> = statuses.iter().cloned().collect();
        if now == self.last {
            return None;
        }
        self.last = now;
        Some(states(&self.owners, &statuses))
    }

    /// The last statuses seen, as the UI's view.
    pub fn current(&self) -> Vec<AgentState> {
        let statuses: Vec<(String, AgentStatus)> = self.last.iter().map(|(k, v)| (k.clone(), v.clone())).collect();
        states(&self.owners, &statuses)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::flow::{Author, NewComment};
    use crate::session::tests::FakeHerdr;

    const SLUG: &str = "manual-aaaaaaaaaaaa";

    fn setup() -> (tempfile::TempDir, Store, FakeHerdr) {
        let t = tempfile::tempdir().unwrap();
        let store = Store::new(t.path());
        store.init().unwrap();
        store.write_item(&crate::docket::tests::sample_item(SLUG)).unwrap();
        (t, store, FakeHerdr::default())
    }

    fn item_agent() -> String {
        session::agent_name(SLUG)
    }

    #[test]
    fn idle_sessions_get_their_outbox_typed_in() {
        let (_t, store, herdr) = setup();
        flow::start(&store, SLUG).unwrap();
        herdr.agents.lock().unwrap().push(item_agent());
        let mut p = Poller::default();
        let first = p.tick(&store, &herdr).unwrap();
        assert_eq!(first, vec![AgentState { agent: item_agent(), slug: Some(SLUG.into()), task: None, orchestrator: false, status: "idle".into(), ..Default::default() }]);
        let calls = herdr.calls.lock().unwrap().clone();
        assert!(calls.iter().any(|c| c.starts_with(&format!("prompt {}: The user started work", item_agent()))), "{calls:?}");
        assert!(!flow::has_outbox(&store, SLUG));
        assert!(p.tick(&store, &herdr).is_none(), "nothing new to report or send");

        // A submitted comment goes out on the next tick.
        std::fs::write(flow::doc_dir(&store, SLUG).join(crate::itemdoc::DOC), "x\n").unwrap();
        let t = flow::add_comment(
            &store,
            SLUG,
            NewComment { quote: "x".into(), body: "why middleware?".into(), ..Default::default() },
            Author::You,
        )
        .unwrap();
        flow::submit(&store, SLUG).unwrap();
        p.tick(&store, &herdr);
        let last = herdr.calls.lock().unwrap().last().unwrap().clone();
        assert!(last.contains(&format!("Thread {}", t.id)) && last.contains("why middleware?"), "{last}");
    }

    #[test]
    fn blocked_and_working_sessions_are_left_alone() {
        let (_t, store, herdr) = setup();
        flow::start(&store, SLUG).unwrap();
        herdr.agents.lock().unwrap().push(item_agent());
        for status in ["blocked", "working"] {
            herdr.statuses.lock().unwrap().insert(item_agent(), status.into());
            let states = Poller::default().tick(&store, &herdr).unwrap();
            assert_eq!(states[0].status, status);
            assert!(flow::has_outbox(&store, SLUG), "held while {status}");
        }
        assert!(!herdr.calls.lock().unwrap().iter().any(|c| c.starts_with("prompt")));
    }

    #[test]
    fn a_refused_prompt_goes_back_in_the_outbox() {
        let (_t, store, herdr) = setup();
        flow::start(&store, SLUG).unwrap();
        // Herdr said idle, but by the time Docket typed, a dialog was up.
        let owners = owners(&store);
        herdr.statuses.lock().unwrap().insert(item_agent(), "blocked".into());
        let prompted = deliver_tick(&store, &herdr, &owners, &[(item_agent(), "idle".into())]);
        assert!(prompted.is_empty());
        assert!(flow::has_outbox(&store, SLUG));
        assert!(flow::claim(&store, SLUG).unwrap().prompt.is_some(), "the batch survived");
    }

    #[test]
    fn a_batch_a_hook_claimed_first_is_not_sent_again() {
        let (_t, store, herdr) = setup();
        flow::start(&store, SLUG).unwrap();
        let owners = owners(&store);
        flow::claim(&store, SLUG).unwrap(); // the session's hook got it
        assert!(deliver_tick(&store, &herdr, &owners, &[(item_agent(), "idle".into())]).is_empty());
    }

    #[test]
    fn pushed_statuses_deliver_at_once_and_stand_in_for_reads() {
        let (_t, store, herdr) = setup();
        flow::start(&store, SLUG).unwrap();
        let mut p = Poller::default();
        let working = p.push(&store, &herdr, Some(vec![(item_agent(), "working".into())])).unwrap();
        assert_eq!(working[0].status, "working");
        assert!(flow::has_outbox(&store, SLUG), "held while working");
        // hc lists no agents, so a tick that read it would report a change.
        assert!(p.tick(&store, &herdr).is_none(), "ticks use the pushed statuses");

        let idle = p.push(&store, &herdr, Some(vec![(item_agent(), "idle".into())])).unwrap();
        assert_eq!(idle[0].status, "idle");
        assert!(!flow::has_outbox(&store, SLUG), "typed in as soon as it went idle");
    }

    #[test]
    fn ticks_read_hc_again_while_the_subscription_is_down() {
        let (_t, store, herdr) = setup();
        herdr.agents.lock().unwrap().push(item_agent());
        let mut p = Poller::default();
        p.push(&store, &herdr, Some(vec![(item_agent(), "working".into())]));
        assert!(p.push(&store, &herdr, None).is_none());
        let read = p.tick(&store, &herdr).unwrap();
        assert_eq!(read[0].status, "idle", "what hc says now");
    }

    #[test]
    fn the_orchestrator_is_reported_too() {
        let (_t, store, herdr) = setup();
        herdr.agents.lock().unwrap().push(crate::orchestrator::AGENT.into());
        let states = Poller::default().tick(&store, &herdr).unwrap();
        let me = crate::orchestrator::AGENT.to_string();
        assert_eq!(states, vec![AgentState { agent: me.clone(), slug: None, task: None, orchestrator: true, status: "idle".into(), ..Default::default() }]);
        assert_eq!(serde_json::to_value(&states[0]).unwrap(), serde_json::json!({ "agent": me, "orchestrator": true, "status": "idle" }));
    }

    #[test]
    fn sessions_under_the_worker_are_reported_with_their_task() {
        let (_t, store, herdr) = setup();
        let plan = format!("{}-plan", item_agent());
        herdr.agents.lock().unwrap().extend([item_agent(), plan.clone()]);
        herdr.statuses.lock().unwrap().insert(plan.clone(), "blocked".into());
        let states = Poller::default().tick(&store, &herdr).unwrap();
        assert_eq!(
            states,
            vec![
                AgentState { agent: item_agent(), slug: Some(SLUG.into()), task: None, orchestrator: false, status: "idle".into(), ..Default::default() },
                AgentState { agent: plan, slug: Some(SLUG.into()), task: Some("plan".into()), orchestrator: false, status: "blocked".into(), ..Default::default() },
            ]
        );
    }

    #[test]
    fn a_blocked_session_comes_with_its_reason_and_a_new_reason_is_reported() {
        let (_t, store, herdr) = setup();
        herdr.agents.lock().unwrap().push(item_agent());
        herdr.statuses.lock().unwrap().insert(item_agent(), "blocked".into());
        herdr.reasons.lock().unwrap().insert(item_agent(), ("permission".into(), "trust this folder".into()));
        let mut p = Poller::default();
        let first = p.tick(&store, &herdr).unwrap();
        assert_eq!((first[0].kind.as_deref(), first[0].msg.as_deref()), (Some("permission"), Some("trust this folder")));
        assert_eq!(serde_json::to_value(&first[0]).unwrap()["msg"], "trust this folder");

        herdr.reasons.lock().unwrap().insert(item_agent(), ("permission".into(), "Bash(gh api -X PATCH …)".into()));
        let next = p.tick(&store, &herdr).expect("still blocked, on another dialog");
        assert_eq!(next[0].msg.as_deref(), Some("Bash(gh api -X PATCH …)"));
    }
}
