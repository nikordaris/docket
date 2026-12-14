import { useEffect, useRef, useState } from "react";
import { api, PLAN_DOC, ARTIFACT_DOC, BUILD_DIFF, DIFF_DOC, REVIEW_DOC, threadOpen, type AgentState, type DocTab, type Flow, type FlowDoc, type Item, type PrDocs, type Step } from "./lib/api";
import type { Selection } from "./lib/selection";
import { ask } from "./lib/ask";
import { finishedAtSource, itemPrs, selectedPr } from "./lib/prs";
import { BranchSwitcher } from "./PrList";
import { ChangesView } from "./ChangesView";
import { DocView } from "./Viewer";
import { DocPane } from "./DocPane";
import { SubmitDialog } from "./SubmitDialog";
import { docOf, docText, modeOf, openQuestions, openThreads, prQueued, prThreads, queued, reached, shownStep, sourceKind, stateFor, statusText, unread } from "./lib/flow";

/** How long a doc counts as "being written" after it last changed while its session works. */
const WRITING_MS = 20_000;

const LABEL: Record<Step, string> = { item: "Item", plan: "Plan", artifact: "Artifact", "build-changes": "Changes", description: "PR description", summary: "Summary", changes: "Changes" };
/** The stepper: the item, Build (the plan, the Artifact, the build's changes, and the selected PR's description), then
 * Review (the selected PR's summary and changes). */
type Top = "item" | "build" | "review";
const TOP: Top[] = ["item", "build", "review"];
const TOP_LABEL: Record<Top, string> = { item: "Item", build: "Build", review: "Review" };
const SUBS: Record<Top, Step[]> = { item: ["item"], build: ["plan", "artifact", "build-changes", "description"], review: ["summary", "changes"] };

/**
 * The item's pinned tab: a progress flow (the issue or PR → Build → Review) with one action button
 * that follows the stage (Build plan, then Implement; Review on Review). Pressing it moves you to
 * the next step; nothing else ever switches the step. A pull request built elsewhere has no plan:
 * its Build is its description, and it opens on Review.
 */
export function ItemTab(props: {
  item: Item;
  flow: Flow | null;
  /** The source's doc (`doc.md`). */
  doc: DocTab | null;
  step: Step;
  onStep: (s: Step) => void;
  states: AgentState[];
  onChat: () => void;
  onSelect: (s: Selection) => void;
  /** The PR you picked, if the item has several. */
  pr?: number;
  onPr?: (pr: number) => void;
}) {
  const { item, flow, step } = props;
  const [busy, setBusy] = useState<"plan" | "implement" | "publish" | "review" | "sync" | "done" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const writing = useWriting(flow);
  const stage = flow?.stage ?? "read";
  const prs = itemPrs(item);
  const pr = selectedPr(item, prs, props.pr);
  const can = reached(stage, !!pr);
  const shown = shownStep(flow, step, !!pr);
  const status = stateFor(props.states, item, shown, pr?.role);
  const docs = usePrDocs(item, pr?.number ?? null);
  const buildDiff = useBuildChanges(item, shown === "build-changes", stateFor(props.states, item, "artifact"));
  const [submitting, setSubmitting] = useState(false);
  const prKey = pr ? String(pr.number) : undefined;
  const prUnsent = prQueued(flow, prKey);
  const prSession = "review session";
  const topOf = (s: Step): Top => (SUBS.build.includes(s) ? "build" : SUBS.review.includes(s) ? "review" : "item");

  const run = async (what: NonNullable<typeof busy>, f: () => Promise<unknown>) => {
    setBusy(what);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(null);
    }
  };
  const review = () => pr && run("review", () => api.requestReview(item.slug, String(pr.number)).then(() => props.onStep("changes")));
  // Everything Docket has from the source (the item, its pull requests, their descriptions and changes), fetched now.
  const sync = () => item.docket && run("sync", () => api.syncNow(item.docket!.name, item.source));
  const publish = () => run("publish", () => api.publish(item.slug));
  const finished = item.status === "done" ? null : finishedAtSource(item, prs);
  // Done is yours: it never follows the source. Ask first if threads or comments would be left behind.
  const markDone = () =>
    run("done", async () => {
      const open = flow?.threads.filter(threadOpen).length ?? 0;
      const unsent = flow?.threads.flatMap((t) => t.messages).filter((m) => m.state === "queued").length ?? 0;
      if (open || unsent) {
        const parts = [open ? `${open} open thread${open > 1 ? "s" : ""}` : "", unsent ? `${unsent} unsent comment${unsent > 1 ? "s" : ""}` : ""].filter(Boolean);
        if (!(await ask(`This item has ${parts.join(" and ")}.\n\nMark it done anyway? They stay as they are.`, "Mark done"))) return;
      }
      await api.setStatus(item.slug, "done");
    });

  const buildPlan = async () => {
    setBusy("plan");
    setError(null);
    try {
      await api.buildPlan(item.slug);
      props.onStep("plan");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(null);
    }
  };

  const implement = async () => {
    setBusy("implement");
    setError(null);
    try {
      let left = await api.implement(item.slug);
      if (left) {
        const parts = [
          left.openThreads ? `${left.openThreads} open thread${left.openThreads > 1 ? "s" : ""}` : "",
          left.unsent ? `${left.unsent} unsent comment${left.unsent > 1 ? "s" : ""}` : "",
        ].filter(Boolean);
        const ok = await ask(
          `The plan has ${parts.join(" and ")}.\n\nImplement anyway? Unsent comments are dropped and open threads become read-only. ` +
            "The plan locks, and a fresh build session starts that sees only the plan; the planning session stays available.",
          "Implement",
        );
        if (!ok) return;
        left = await api.implement(item.slug, true);
      }
      if (!left) props.onStep("artifact");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(null);
    }
  };

  // Implement waits until the plan is written: not while the planning session is still working on it
  // (the first draft, or changes you asked for), so it never locks a half-written plan.
  const planning = stateFor(props.states, item, "plan") === "working";
  const notReady = !flow?.plan ? "Claude is still drafting the plan" : planning ? "Claude is still working on the plan" : null;

  const stepState = (s: Step) => {
    if ((s === "summary" || s === "changes") && pr) {
      const open = prThreads(flow, prKey, s === "summary" ? REVIEW_DOC : DIFF_DOC).filter(threadOpen);
      return { unread: false, threads: open.length, questions: 0, writing: false };
    }
    if (s === "build-changes") {
      return flow ? { unread: false, threads: openThreads(flow, BUILD_DIFF), questions: openQuestions(flow, BUILD_DIFF), writing: false } : null;
    }
    const doc = docOf(s);
    if (!doc || !flow) return null;
    const mode = modeOf(s);
    const working = props.states.some((x) => x.slug === item.slug && x.mode === mode && x.status === "working");
    return {
      unread: unread(flow, doc),
      threads: openThreads(flow, doc),
      questions: openQuestions(flow, doc),
      writing: working && writing(doc),
    };
  };

  return (
    <div className="item-tab">
      <header className="item-head">
        <span className="item-title" title={item.title}>
          {item.title}
        </span>
        <BranchSwitcher prs={prs} selected={pr} onPick={(n) => props.onPr?.(n)} />
        {status && (
          <span className={`item-status ${status}`}>
            <span className={`dot ${status === "working" ? "busy pulse" : status === "blocked" ? "err" : "ok"}`} />
            {statusText(shown, status)}
          </span>
        )}
        {item.docket && (
          <button className="item-sync" onClick={sync} disabled={!!busy} title={`Fetch this item from ${item.source} now: its doc, pull requests and their changes (Docket also does it on its own every few minutes)`}>
            {busy === "sync" ? "Syncing…" : "Sync"}
          </button>
        )}
        <button
          className={`item-chat ${status === "blocked" ? "primary" : ""}`}
          onClick={props.onChat}
          title="Show the Claude chat for this step"
        >
          {status === "blocked" ? "Open chat" : "Chat"}
        </button>
      </header>
      <nav className="stepper" aria-label="Item flow">
        {TOP.map((t, i) => {
          const subs = SUBS[t];
          const on = subs.some((x) => can.includes(x));
          const here = topOf(shown) === t;
          const sts = subs.map(stepState).filter((x) => !!x);
          const done = t === "item" && (stage !== "read" || !!pr);
          const blocked = !here && subs.some((x) => stateFor(props.states, item, x, pr?.role) === "blocked");
          const threads = sts.reduce((n, x) => n + x.threads, 0);
          const questions = sts.reduce((n, x) => n + x.questions, 0);
          const writingNow = sts.some((x) => x.writing);
          const target: Step =
            t === "build" ? (stage === "build" ? "artifact" : stage === "plan" ? "plan" : "description") : t === "review" ? "summary" : "item";
          return (
            <span key={t} className="step-wrap">
              {i > 0 && <span className="step-line" />}
              <button
                className={`step ${here ? "on" : ""} ${done ? "done" : ""}`}
                disabled={!on}
                aria-current={here ? "step" : undefined}
                onClick={here ? undefined : () => props.onStep(target)}
                title={t === "review" && !on ? (stage === "build" ? "Review opens once the item has a pull request: press Publish" : "Review opens once the item has a pull request") : TOP_LABEL[t]}
              >
                {done && <span className="tick">✓</span>}
                {blocked && (
                  <span className="count question" title="Its Claude session is waiting on you in chat">
                    ⚠
                  </span>
                )}
                {t === "item" ? sourceKind(item) : TOP_LABEL[t]}
                {writingNow && <span className="dot busy pulse" aria-label="Claude is writing" />}
                {!here && sts.some((x) => x.unread) && !writingNow && <span className="unread" aria-label="Changed since you looked" />}
                {!here && !!threads && <span className="count" title="Open threads">💬{threads}</span>}
                {!here && !!questions && <span className="count question" title="Questions from Claude">?{questions}</span>}
              </button>
            </span>
          );
        })}
        <span className="step-action">
          {topOf(shown) === "review" && pr && docs && (
            <button
              className={docs.review ? "" : "primary"}
              onClick={review}
              disabled={!!busy}
              title={
                docs.review
                  ? "Ask Claude to review this pull request again"
                  : "Ask Claude to review this pull request: comments on the changes, and a summary of what changed, why, and its verdict"
              }
            >
              {busy === "review" ? "Starting…" : "Review PR"}
            </button>
          )}
          {topOf(shown) === "review" && pr && docs && (
            <button
              className={docs.review || prUnsent ? "primary" : ""}
              onClick={() => setSubmitting(true)}
              title={pr.role === "author" ? "Send your comments to Claude, or post them on the pull request" : "Post your review, or ask Claude about it"}
            >
              Submit review{prUnsent ? ` (${prUnsent})` : ""}…
            </button>
          )}
          {topOf(shown) === "review" && item.status !== "done" && !finished && (
            <button onClick={markDone} disabled={!!busy} title="Your task is finished: set the item done. Docket never does this for you.">
              Mark done
            </button>
          )}
          {topOf(shown) !== "review" && stage === "read" && (
            <button className="primary" onClick={buildPlan} disabled={!!busy}>
              {busy === "plan" ? "Starting…" : "Build plan"}
            </button>
          )}
          {topOf(shown) !== "review" && stage === "build" && !pr && (
            <button
              className="primary"
              onClick={publish}
              disabled={!!busy}
              title="The build is ready: Claude publishes it as the docket's on-publish-requested skill says (by default: push, and open the pull request, or update the open one), which takes it to Review"
            >
              {busy === "publish" ? "Starting…" : "Publish"}
            </button>
          )}
          {topOf(shown) !== "review" && stage === "plan" && (
            <button className="primary" onClick={implement} disabled={!!busy || !!notReady} title={notReady ?? "Lock the plan and start building it"}>
              {busy === "implement" ? "Starting…" : "Implement"}
            </button>
          )}
        </span>
      </nav>
      {topOf(shown) !== "item" && (
        <nav className="subtabs" aria-label={TOP_LABEL[topOf(shown)]}>
          {SUBS[topOf(shown)]
            .filter((x) => (x !== "description" || pr) && (x !== "build-changes" || stage === "build"))
            .map((x) => {
              const st = stepState(x);
              return (
                <button
                  key={x}
                  className={`subtab ${shown === x ? "on" : ""}`}
                  disabled={!can.includes(x)}
                  aria-current={shown === x ? "page" : undefined}
                  onClick={() => props.onStep(x)}
                  title={x === "build-changes" ? "What the build changed in the item's worktrees, committed or not: review it before you publish" : x === "plan" && stage === "build" ? "Plan (locked)" : x === "plan" && !can.includes(x) ? "Nothing was planned here" : LABEL[x]}
                >
                  {LABEL[x]}
                  {x === "description" && pr && <span className="muted"> #{pr.number}</span>}
                  {x === "plan" && stage === "build" && <span className="muted"> (locked)</span>}
                  {st?.writing && <span className="dot busy pulse" aria-label="Claude is writing" />}
                  {st?.unread && !st.writing && <span className="unread" aria-label="Changed since you looked" />}
                  {!!st?.threads && <span className="count" title="Open threads">💬{st.threads}</span>}
                  {!!st?.questions && <span className="count question" title="Questions from Claude">?{st.questions}</span>}
                </button>
              );
            })}
        </nav>
      )}
      {finished && (
        <div className="done-banner" role="status">
          <span>{finished} Done is yours to decide.</span>
          <button onClick={markDone} disabled={!!busy}>
            Mark done
          </button>
        </div>
      )}
      {error && <div className="error item-error">{error}</div>}
      <div className="step-body">
        {shown === "item" ? (
          props.doc ? (
            <DocView doc={props.doc} onSelect={props.onSelect} />
          ) : (
            <div className="doc-empty muted">Loading…</div>
          )
        ) : shown === "description" ? (
          docs?.description ? (
            <DocView doc={{ name: "pr.md", content: docs.description }} onSelect={props.onSelect} />
          ) : (
            <div className="doc-empty muted">{docs ? "The source hasn't given this pull request's description yet. Sync to fetch it." : "Loading…"}</div>
          )
        ) : shown === "summary" ? (
          docs?.review && flow ? (
            <DocPane
              key={`${item.slug}:summary:${prKey}`}
              slug={item.slug}
              doc={REVIEW_DOC}
              pr={prKey}
              session={prSession}
              text={docs.review}
              editable={false}
              empty=""
              seen={null}
              authors={[]}
              threads={prThreads(flow, prKey, REVIEW_DOC)}
              canComment
              queued={prUnsent}
              onSelect={props.onSelect}
            />
          ) : (
            <div className="doc-empty muted">
              {docs ? "No summary yet. Review PR asks Claude to review this pull request: it comments on the changes, and writes here what changed, why, and its verdict." : "Loading…"}
            </div>
          )
        ) : shown === "build-changes" ? (
          buildDiff.error ? (
            <div className="doc-empty error">{buildDiff.error}</div>
          ) : buildDiff.diff != null && flow ? (
            <ChangesView
              key={`${item.slug}:build-changes`}
              doc={BUILD_DIFF}
              diff={buildDiff.diff}
              slug={item.slug}
              threads={flow.threads.filter((t) => t.doc === BUILD_DIFF)}
              session="build session"
              queued={queued(flow)}
            />
          ) : (
            <div className="doc-empty muted">Loading…</div>
          )
        ) : shown === "changes" ? (
          docs?.diff != null ? (
            <ChangesView
              key={`${item.slug}:changes:${prKey}`}
              diff={docs.diff}
              slug={item.slug}
              pr={prKey}
              threads={prThreads(flow, prKey, DIFF_DOC)}
              session={prSession}
            />
          ) : (
            <div className="doc-empty muted">{docs ? "The source hasn't given this pull request's changes yet. Sync to fetch them." : "Loading…"}</div>
          )
        ) : flow ? (
          <DocPane
            key={`${item.slug}:${shown}`}
            slug={item.slug}
            doc={docOf(shown)!}
            text={docText(flow, docOf(shown)!)}
            editable={shown === "plan" && stage === "plan"}
            note={shown === "plan" && stage === "build" ? "Locked: the plan is read-only since Implement." : undefined}
            empty={shown === "plan" ? "Claude is drafting the plan…" : "Claude writes the Artifact as it builds: what was built, and why."}
            seen={flow.docs[docOf(shown)!]?.seen ?? null}
            authors={flow.docs[docOf(shown)!]?.authors ?? []}
            threads={flow.threads}
            canComment={shown === "plan" ? stage === "plan" : stage === "build"}
            queued={queued(flow)}
            onSelect={props.onSelect}
          />
        ) : null}
      </div>
      {submitting && pr && (
        <SubmitDialog
          pr={pr.number}
          role={pr.role}
          queued={prUnsent}
          onClose={() => setSubmitting(false)}
          onDiscard={async () => {
            await api.discardUnsent(item.slug, String(pr.number));
          }}
          onSubmit={async (action, body) => {
            await api.submitReview(item.slug, String(pr.number), action, body);
          }}
        />
      )}
    </div>
  );
}

/** The selected pull request's docs, read again whenever the item changes (sync, or Claude writing
 * its summary). `null` while loading. */
function usePrDocs(item: Item, pr: number | null): PrDocs | null {
  const [docs, setDocs] = useState<{ key: string; docs: PrDocs } | null>(null);
  const key = `${item.slug}:${pr}`;
  useEffect(() => {
    if (pr == null) return;
    let live = true;
    api
      .prDocs(item.slug, String(pr))
      .then((d) => live && setDocs({ key, docs: d }))
      .catch(() => live && setDocs({ key, docs: { description: null, diff: null, review: null } }));
    return () => {
      live = false;
    };
  }, [item, pr, key]);
  return docs?.key === key ? docs.docs : null;
}

/** The build's changes in the item's worktrees, diffed again whenever you open them and whenever the
 * build session stops or starts working. */
function useBuildChanges(item: Item, active: boolean, session: AgentState["status"] | null): { diff: string | null; error: string | null } {
  const [got, setGot] = useState<{ diff: string | null; error: string | null }>({ diff: null, error: null });
  useEffect(() => {
    if (!active) return;
    let live = true;
    api
      .buildChanges(item.slug)
      .then((diff) => live && setGot({ diff, error: null }))
      .catch((e) => live && setGot({ diff: null, error: String(e) }));
    return () => {
      live = false;
    };
  }, [item.slug, active, session]);
  return got;
}

/** Whether each doc changed within the last `WRITING_MS`, re-rendering when that runs out. */
function useWriting(flow: Flow | null): (doc: FlowDoc) => boolean {
  const last = useRef<Partial<Record<FlowDoc, { text: string | null; at: number }>>>({});
  const [, tick] = useState(0);
  const now = Date.now();
  for (const doc of [PLAN_DOC, ARTIFACT_DOC] as FlowDoc[]) {
    const text = flow ? docText(flow, doc) : null;
    const prev = last.current[doc];
    if (!prev) last.current[doc] = { text, at: 0 };
    else if (prev.text !== text) last.current[doc] = { text, at: now };
  }
  const recent = Object.values(last.current).some((v) => v && now - v.at < WRITING_MS);
  useEffect(() => {
    if (!recent) return;
    const t = window.setTimeout(() => tick((n) => n + 1), WRITING_MS);
    return () => clearTimeout(t);
  });
  return (doc) => now - (last.current[doc]?.at ?? 0) < WRITING_MS;
}
