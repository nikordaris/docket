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
use crate::flow;
use crate::session::{self, Herdr};
use crate::store::Store;
use serde::Serialize;
use std::collections::{BTreeMap, HashMap};

/// What one session is doing, for the UI.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentState {
    /// An item's session: its item.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub slug: Option<String>,
    /// A docket's session.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub docket: Option<String>,
    /// `idle`, `working`, `blocked`, `done` or `unknown`.
    pub status: String,
}

/// Who each Docket agent name belongs to.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Owner {
    Item(String),
    Docket(String),
}

/// Agent names of every item's session and every docket's session.
pub fn owners(store: &Store) -> HashMap<String, Owner> {
    let mut out = HashMap::new();
    for i in store.list_items().unwrap_or_default() {
        out.insert(session::agent_name(&i.slug), Owner::Item(i.slug.clone()));
    }
    for d in store.list_dockets().unwrap_or_default() {
        out.insert(crate::docket_session::agent(&d.name), Owner::Docket(d.name.clone()));
    }
    out
}

/// The UI's view of `statuses` (from Herdr), for agents Docket knows.
pub fn states(owners: &HashMap<String, Owner>, statuses: &[(String, String)]) -> Vec<AgentState> {
    let mut out: Vec<AgentState> = statuses
        .iter()
        .filter_map(|(name, status)| {
            let status = status.clone();
            Some(match owners.get(name)? {
                Owner::Item(slug) => AgentState { slug: Some(slug.clone()), docket: None, status },
                Owner::Docket(d) => AgentState { slug: None, docket: Some(d.clone()), status },
            })
        })
        .collect();
    out.sort_by(|a, b| (&a.slug, &a.docket).cmp(&(&b.slug, &b.docket)));
    out
}

/// Whether a session is waiting for input: Herdr says `idle`, or `done` (finished its turn).
fn waiting(status: &str) -> bool {
    matches!(status, "idle" | "done")
}

/// Type each idle item session's waiting batches into it. A batch Herdr refuses (the session went
/// onto a dialog in between) goes back in the outbox. Returns the agents prompted.
pub fn deliver_tick(store: &Store, herdr: &dyn Herdr, owners: &HashMap<String, Owner>, statuses: &[(String, String)]) -> Vec<String> {
    let mut prompted = vec![];
    for (name, status) in statuses {
        let Some(Owner::Item(slug)) = owners.get(name) else { continue };
        if !waiting(status) || !flow::has_outbox(store, slug) {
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
    last: BTreeMap<String, String>,
    owners: HashMap<String, Owner>,
    pushed: Option<Vec<(String, String)>>,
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
    pub fn push(&mut self, store: &Store, herdr: &dyn Herdr, statuses: Option<Vec<(String, String)>>) -> Option<Vec<AgentState>> {
        self.pushed = statuses.clone();
        self.apply(store, herdr, statuses?)
    }

    fn apply(&mut self, store: &Store, herdr: &dyn Herdr, statuses: Vec<(String, String)>) -> Option<Vec<AgentState>> {
        if statuses.iter().any(|(n, _)| n.starts_with("dk-") && !self.owners.contains_key(n)) {
            self.owners = owners(store);
        }
        deliver_tick(store, herdr, &self.owners, &statuses);
        let now: BTreeMap<String, String> = statuses.iter().cloned().collect();
        if now == self.last {
            return None;
        }
        self.last = now;
        Some(states(&self.owners, &statuses))
    }

    /// The last statuses seen, as the UI's view.
    pub fn current(&self) -> Vec<AgentState> {
        let statuses: Vec<(String, String)> = self.last.iter().map(|(k, v)| (k.clone(), v.clone())).collect();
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
        assert_eq!(first, vec![AgentState { slug: Some(SLUG.into()), docket: None, status: "idle".into() }]);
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
    fn docket_sessions_are_reported_too() {
        let (_t, store, herdr) = setup();
        crate::docket::create(&store, "web").unwrap();
        let agent = crate::docket_session::agent("web");
        herdr.agents.lock().unwrap().push(agent);
        let states = Poller::default().tick(&store, &herdr).unwrap();
        assert_eq!(states, vec![AgentState { slug: None, docket: Some("web".into()), status: "idle".into() }]);
    }
}
