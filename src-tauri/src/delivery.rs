//! Getting submitted comments (and opening prompts) to an item's sessions, and telling the UI
//! what each session is doing.
//!
//! A session that's working picks its outbox up itself, through its hooks (`comments_hook.py`):
//! after each tool call, or when it tries to stop. One that's idle can't, so Docket types the batch
//! in with `herdr agent prompt`. One that's blocked on a dialog is left alone until it's answered.
//! Every deliverer claims a batch by renaming it into `delivered/` first, so each is delivered once.
use crate::flow::{self, Mode};
use crate::session::{self, Herdr};
use crate::store::Store;
use serde::Serialize;
use std::collections::{BTreeMap, HashMap};

/// What one session is doing, for the UI.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentState {
    /// An item session: its item and which one.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub slug: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mode: Option<Mode>,
    /// A docket's session.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub docket: Option<String>,
    /// `idle`, `working`, `blocked`, `done` or `unknown`.
    pub status: String,
}

/// Who each Docket agent name belongs to.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Owner {
    Item(String, Mode),
    Docket(String),
}

/// Agent names of every item's two sessions and every docket's session.
pub fn owners(store: &Store) -> HashMap<String, Owner> {
    let mut out = HashMap::new();
    for i in store.list_items().unwrap_or_default() {
        for m in [Mode::Plan, Mode::Build, Mode::Review] {
            out.insert(session::mode_agent(&i.slug, m), Owner::Item(i.slug.clone(), m));
        }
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
                Owner::Item(slug, m) => AgentState { slug: Some(slug.clone()), mode: Some(*m), docket: None, status },
                Owner::Docket(d) => AgentState { slug: None, mode: None, docket: Some(d.clone()), status },
            })
        })
        .collect();
    out.sort_by(|a, b| (&a.slug, a.mode.map(Mode::as_str), &a.docket).cmp(&(&b.slug, b.mode.map(Mode::as_str), &b.docket)));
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
        let Some(Owner::Item(slug, mode)) = owners.get(name) else { continue };
        if !waiting(status) || !flow::has_outbox(store, slug, *mode) {
            continue;
        }
        let dir = flow::doc_dir(store, slug);
        let mut batches = vec![];
        while let Some(b) = flow::claim(store, slug, *mode) {
            batches.push(b);
        }
        if batches.is_empty() {
            continue;
        }
        // An event goes on its own, telling the session to run its skill. Otherwise every plain batch
        // up to the next event goes in one prompt.
        let n = if batches[0].event.is_some() { 1 } else { batches.iter().take_while(|b| b.event.is_none()).count() };
        let later = batches.split_off(n);
        put_back(store, slug, *mode, &later);
        let text = match &batches[0].event {
            Some(e) => e.instruction(),
            None => batches.iter().map(|b| flow::render_batch(b, &dir)).collect::<Vec<_>>().join("\n"),
        };
        match herdr.prompt(name, &text) {
            Ok(()) => prompted.push(name.clone()),
            // For the next tick (or the session's own hooks).
            Err(_) => put_back(store, slug, *mode, &batches),
        }
    }
    prompted
}

/// Return claimed batches to the session's outbox, keeping their ids (and so their order).
fn put_back(store: &Store, slug: &str, mode: Mode, batches: &[flow::Batch]) {
    for b in batches {
        let _ = std::fs::remove_file(flow::delivered_dir(store, slug).join(format!("{}.json", b.id)));
        let _ = flow::enqueue(store, slug, mode, b);
    }
}

/// The poller's memory between ticks: the last statuses sent to the UI, and who owns each agent
/// name (rebuilt when an agent shows up that it doesn't know).
#[derive(Default)]
pub struct Poller {
    last: BTreeMap<String, String>,
    owners: HashMap<String, Owner>,
}

impl Poller {
    /// One tick: read Herdr, deliver to idle sessions, and return the UI's view if anything changed.
    pub fn tick(&mut self, store: &Store, herdr: &dyn Herdr) -> Option<Vec<AgentState>> {
        let statuses = herdr.agent_statuses().ok()?;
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

    fn plan_agent() -> String {
        session::mode_agent(SLUG, Mode::Plan)
    }

    #[test]
    fn idle_sessions_get_their_outbox_typed_in() {
        let (_t, store, herdr) = setup();
        flow::start_plan(&store, SLUG).unwrap();
        herdr.agents.lock().unwrap().push(plan_agent());
        let mut p = Poller::default();
        let first = p.tick(&store, &herdr).unwrap();
        assert_eq!(first, vec![AgentState { slug: Some(SLUG.into()), mode: Some(Mode::Plan), docket: None, status: "idle".into() }]);
        let calls = herdr.calls.lock().unwrap().clone();
        // Build plan's event runs its skill as a slash command.
        assert!(calls.iter().any(|c| c.starts_with(&format!("prompt {}: Docket event `plan.requested`: invoke the `on-plan-requested` skill", plan_agent())) && c.contains("SKILL.md")), "{calls:?}");
        assert!(!flow::has_outbox(&store, SLUG, Mode::Plan));
        assert!(p.tick(&store, &herdr).is_none(), "nothing new to report or send");

        // A submitted comment goes out on the next tick, to the planning session only.
        let t = flow::add_comment(
            &store,
            SLUG,
            NewComment { doc: "plan.md".into(), quote: "x".into(), body: "why middleware?".into(), ..Default::default() },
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
        flow::start_plan(&store, SLUG).unwrap();
        herdr.agents.lock().unwrap().push(plan_agent());
        for status in ["blocked", "working"] {
            herdr.statuses.lock().unwrap().insert(plan_agent(), status.into());
            let states = Poller::default().tick(&store, &herdr).unwrap();
            assert_eq!(states[0].status, status);
            assert!(flow::has_outbox(&store, SLUG, Mode::Plan), "held while {status}");
        }
        assert!(!herdr.calls.lock().unwrap().iter().any(|c| c.starts_with("prompt")));
    }

    #[test]
    fn a_refused_prompt_goes_back_in_the_outbox() {
        let (_t, store, herdr) = setup();
        flow::start_plan(&store, SLUG).unwrap();
        // Herdr said idle, but by the time Docket typed, a dialog was up.
        let owners = owners(&store);
        herdr.statuses.lock().unwrap().insert(plan_agent(), "blocked".into());
        let prompted = deliver_tick(&store, &herdr, &owners, &[(plan_agent(), "idle".into())]);
        assert!(prompted.is_empty());
        assert!(flow::has_outbox(&store, SLUG, Mode::Plan));
        assert!(flow::claim(&store, SLUG, Mode::Plan).unwrap().event.is_some(), "the batch survived");
    }

    #[test]
    fn a_batch_a_hook_claimed_first_is_not_sent_again() {
        let (_t, store, herdr) = setup();
        flow::start_plan(&store, SLUG).unwrap();
        let owners = owners(&store);
        flow::claim(&store, SLUG, Mode::Plan).unwrap(); // the session's hook got it
        assert!(deliver_tick(&store, &herdr, &owners, &[(plan_agent(), "idle".into())]).is_empty());
    }

    #[test]
    fn an_event_goes_alone_and_the_rest_wait_their_turn() {
        let (_t, store, herdr) = setup();
        let owners = owners(&store);
        flow::enqueue_prompt(&store, SLUG, Mode::Plan, "first".into()).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(1100)); // outbox order is by id, which starts with the time
        flow::start_plan(&store, SLUG).unwrap();
        let idle = [(plan_agent(), "idle".to_string())];
        let prompts = |h: &FakeHerdr| h.calls.lock().unwrap().iter().filter(|c| c.starts_with("prompt")).cloned().collect::<Vec<_>>();
        deliver_tick(&store, &herdr, &owners, &idle);
        assert_eq!(prompts(&herdr), vec![format!("prompt {}: first\n", plan_agent())]);
        deliver_tick(&store, &herdr, &owners, &idle);
        let p = prompts(&herdr);
        assert!(p.len() == 2 && p[1].contains("invoke the `on-plan-requested` skill") && !p[1].contains("first"), "{p:?}");
        assert!(!flow::has_outbox(&store, SLUG, Mode::Plan));
    }

    #[test]
    fn docket_sessions_are_reported_too() {
        let (_t, store, herdr) = setup();
        crate::docket::create(&store, "web").unwrap();
        let agent = crate::docket_session::agent("web");
        herdr.agents.lock().unwrap().push(agent);
        let states = Poller::default().tick(&store, &herdr).unwrap();
        assert_eq!(states, vec![AgentState { slug: None, mode: None, docket: Some("web".into()), status: "idle".into() }]);
    }
}
