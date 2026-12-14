import { useEffect, useRef, useState } from "react";
import { api, PLAN_DOC, ARTIFACT_DOC, type AgentState, type DocTab, type Flow, type FlowDoc, type Item, type Step } from "./lib/api";
import type { Selection } from "./lib/selection";
import { ask } from "./lib/ask";
import { itemPrs, selectedPr } from "./lib/prs";
import { BranchSwitcher } from "./PrList";
import { DocView } from "./Viewer";
import { DocPane } from "./DocPane";
import { docOf, docText, modeOf, openQuestions, openThreads, queued, reached, shownStep, sourceKind, stateFor, statusText, unread } from "./lib/flow";

/** How long a doc counts as "being written" after it last changed while its session works. */
const WRITING_MS = 20_000;

const LABEL: Record<Step, string> = { item: "Item", plan: "Plan", artifact: "Artifact" };
/** The stepper: the item, Build (the plan, then the Artifact), then Review. */
type Top = "item" | "build" | "review";
const TOP: Top[] = ["item", "build", "review"];
const TOP_LABEL: Record<Top, string> = { item: "Item", build: "Build", review: "Review" };
const BUILD_DOCS: Step[] = ["plan", "artifact"];

/**
 * The item's pinned tab: a progress flow (the issue or PR → Build → Review; Build holds the Plan and
 * the Artifact) with one action button
 * that follows the stage (Build plan, then Implement, then none). Pressing it moves you to the next
 * step; nothing else ever switches the step.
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
  const [busy, setBusy] = useState<"plan" | "implement" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const writing = useWriting(flow);
  const stage = flow?.stage ?? "read";
  const can = reached(stage);
  const shown = shownStep(flow, step);
  const status = stateFor(props.states, item, shown);
  const prs = itemPrs(item);
  const pr = selectedPr(item, prs, props.pr);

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
          const subs = t === "build" ? BUILD_DOCS : t === "review" ? [] : [t as Step];
          const on = t === "build" ? stage !== "read" : t === "review" ? false : true;
          const here = t === "build" ? BUILD_DOCS.includes(shown) : shown === t;
          const sts = subs.map(stepState).filter((x) => !!x);
          const done = t === "item" && stage !== "read";
          const blocked = !here && subs.some((s) => stateFor(props.states, item, s) === "blocked");
          const threads = sts.reduce((n, x) => n + x.threads, 0);
          const questions = sts.reduce((n, x) => n + x.questions, 0);
          const writingNow = sts.some((x) => x.writing);
          const go = () => (t === "build" ? props.onStep(stage === "build" ? "artifact" : "plan") : props.onStep(t as Step));
          return (
            <span key={t} className="step-wrap">
              {i > 0 && <span className="step-line" />}
              <button
                className={`step ${here ? "on" : ""} ${done ? "done" : ""}`}
                disabled={!on}
                aria-current={here ? "step" : undefined}
                onClick={here ? undefined : go}
                title={t === "review" ? "Review opens once the item has a pull request" : TOP_LABEL[t]}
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
          {stage === "read" && (
            <button className="primary" onClick={buildPlan} disabled={!!busy}>
              {busy === "plan" ? "Starting…" : "Build plan"}
            </button>
          )}
          {stage === "plan" && (
            <button className="primary" onClick={implement} disabled={!!busy || !!notReady} title={notReady ?? "Lock the plan and start building it"}>
              {busy === "implement" ? "Starting…" : "Implement"}
            </button>
          )}
        </span>
      </nav>
      {BUILD_DOCS.includes(shown) && (
        <nav className="subtabs" aria-label="Build">
          {BUILD_DOCS.map((s) => {
            const st = stepState(s);
            return (
              <button
                key={s}
                className={`subtab ${shown === s ? "on" : ""}`}
                disabled={!can.includes(s)}
                aria-current={shown === s ? "page" : undefined}
                onClick={() => props.onStep(s)}
                title={s === "plan" && stage === "build" ? "Plan (locked)" : LABEL[s]}
              >
                {LABEL[s]}
                {s === "plan" && stage === "build" && <span className="muted"> (locked)</span>}
                {st?.writing && <span className="dot busy pulse" aria-label="Claude is writing" />}
                {st?.unread && !st.writing && <span className="unread" aria-label="Changed since you looked" />}
                {!!st?.threads && <span className="count" title="Open threads">💬{st.threads}</span>}
                {!!st?.questions && <span className="count question" title="Questions from Claude">?{st.questions}</span>}
              </button>
            );
          })}
        </nav>
      )}
      {error && <div className="error item-error">{error}</div>}
      <div className="step-body">
        {shown === "item" ? (
          props.doc ? (
            <DocView doc={props.doc} onSelect={props.onSelect} />
          ) : (
            <div className="doc-empty muted">Loading…</div>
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
    </div>
  );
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
