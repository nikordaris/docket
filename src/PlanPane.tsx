// The plan: the worker's Markdown plan for the item's work (`plan.md`), which you edit and comment on
// to refine it with the worker (`DocPane.tsx`, its threads go to the worker like the item doc's), and
// under it the worker tasks that carry it out as a tree, top down by what each one waits for
// (`lib/plangraph.ts`). Each task is a card with its title, agent, start policy and state; clicking
// it shows its instructions, criteria, what it waits for and the agent's latest word. Research the
// worker ran outside the plan isn't shown: the tree is what the plan does once you submit it.
// The worker writes the plan and proposes the tasks (`propose_plan`); you can edit both, and approve
// with Submit plan. Agents that change the workspace start only as tasks of the plan you approved
// (see `src-tauri/src/tasks.rs`); a new proposal waits for you again. The full map is always shown.

import { useLayoutEffect, useRef, useState } from "react";
import { api, PLAN_DOC, type AgentStart, type Flow, type PlannedTask, type Task } from "./lib/api";
import { awaitingApproval, editable, layout, nextId, planTasks, removeTask, taskTitle } from "./lib/plangraph";
import { DocPane } from "./DocPane";
import { renderMarkdown } from "./lib/markdown";
import { docThreads, queued } from "./lib/flow";

const START_TEXT: Record<AgentStart["start"], string> = { auto: "starts on its own", approve: "asks you first", "not-allowed": "not allowed" };

export function PlanPane(props: { slug: string; flow: Flow; onChanged: () => void }) {
  const { slug, flow } = props;
  const { plan, tasks } = flow.tasks;
  const [draft, setDraft] = useState<PlannedTask[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waiting = awaitingApproval(plan);
  const shown = planTasks(tasks);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.submitPlan(slug, draft ?? editable(tasks), plan.version);
      setDraft(null);
      props.onChanged();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const state =
    plan.version === 0
      ? flow.plan === null
        ? "No plan yet: the worker writes one once it has looked into the brief."
        : "The worker is planning. Comment on the plan to refine it with the worker; its tasks come next."
      : waiting
        ? `Version ${plan.version}${plan.by ? `, by ${plan.by === "you" ? "you" : "the worker"},` : ""} is waiting for you. Agents that change the workspace start only once you submit it.`
        : `You approved version ${plan.version}.`;

  return (
    <div className="plan-pane">
      <div className="plan-bar">
        <span className="muted">{draft ? "Editing the worker tasks. Submitting approves the plan as you leave it." : state}</span>
        {error && <span className="error">{error}</span>}
        <button
          className="primary"
          onClick={submit}
          disabled={busy || (plan.version === 0 && !draft?.length) || (draft === null && !waiting)}
          title="Approve the plan as shown: the worker starts its tasks, each agent within worker.md"
        >
          {busy ? "Submitting…" : "Submit plan"}
        </button>
      </div>
      <DocPane
        key={slug}
        slug={slug}
        doc={PLAN_DOC}
        text={flow.plan}
        empty={
          flow.started
            ? "The worker writes the plan here once it has looked into the brief: the approach, the criteria and the decisions behind them. Select text to comment on it; the worker refines the plan with you."
            : "The plan shows here once you submit the brief: the worker researches it and writes how the work will be done, for you to refine and approve."
        }
        seen={flow.planSeen}
        authors={flow.planAuthors}
        threads={docThreads(flow, PLAN_DOC)}
        queued={queued(flow)}
        after={
          <section className="plan-tasks" aria-label="Worker tasks">
            <header>
              <h3>Worker tasks</h3>
              {draft === null ? (
                shown.length > 0 && (
                  <button onClick={() => setDraft(editable(tasks))} title="Change the planned tasks: their agents, instructions, criteria and order">
                    Edit tasks
                  </button>
                )
              ) : (
                <button onClick={() => setDraft(null)} disabled={busy}>
                  Cancel
                </button>
              )}
            </header>
            {draft ? (
              <PlanEditor draft={draft} started={tasks.filter((t) => t.state !== "planned")} agents={flow.agents} onChange={setDraft} />
            ) : shown.length === 0 ? (
              <p className="muted">The worker proposes the tasks that carry out the plan: each one, the agent that runs it, and what it waits for.</p>
            ) : (
              <PlanGraph tasks={shown} agents={flow.agents} />
            )}
          </section>
        }
      />
    </div>
  );
}

/** The tasks top down, a row per depth, with an arrow from each task to those that wait for it. */
export function PlanGraph(props: { tasks: Task[]; agents: AgentStart[] }) {
  const g = layout(props.tasks);
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [paths, setPaths] = useState<string[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const key = JSON.stringify(props.tasks) + [...open].join();
  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const at = el.getBoundingClientRect();
      const rect = (id: string) => el.querySelector<HTMLElement>(`[data-task="${id}"]`)?.getBoundingClientRect();
      const next: string[] = [];
      for (const [from, to] of g.edges) {
        const a = rect(from);
        const b = rect(to);
        if (!a || !b) continue;
        const x1 = a.left + a.width / 2 - at.left + el.scrollLeft;
        const y1 = a.bottom - at.top + el.scrollTop;
        const x2 = b.left + b.width / 2 - at.left + el.scrollLeft;
        const y2 = b.top - at.top + el.scrollTop;
        const mid = (y1 + y2) / 2;
        next.push(`M${x1},${y1} C${x1},${mid} ${x2},${mid} ${x2},${y2 - 6}`);
      }
      setPaths(next);
      setSize({ w: el.scrollWidth, h: el.scrollHeight });
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.querySelectorAll("[data-task]").forEach((c) => ro.observe(c));
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const shown = new Set(props.tasks.map((t) => t.id));
  return (
    <div className="plan-graph" ref={box}>
      <svg className="plan-edges" width={size.w} height={size.h} aria-hidden>
        <defs>
          <marker id="plan-arrow" viewBox="0 0 8 8" refX="1" refY="4" markerWidth="8" markerHeight="8" orient="auto">
            <path d="M0,0 L8,4 L0,8 z" />
          </marker>
        </defs>
        {paths.map((d, i) => (
          <path key={i} d={d} markerEnd="url(#plan-arrow)" />
        ))}
      </svg>
      {g.columns.map((row, i) => (
        <div className="plan-row" key={i}>
          {row.map((t) => (
            <TaskCard
              key={t.id}
              task={t}
              waitsFor={(t.dependsOn ?? []).filter((d) => shown.has(d))}
              start={props.agents.find((a) => a.name === t.agent)?.start}
              open={open.has(t.id)}
              onToggle={() => toggle(t.id)}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function TaskCard(props: { task: Task; waitsFor: string[]; start: AgentStart["start"] | undefined; open: boolean; onToggle: () => void }) {
  const { task, start, open } = props;
  return (
    <section className={`plan-task ${task.state}${open ? " open" : ""}`} data-task={task.id} aria-label={`Task ${task.id}`}>
      <button className="plan-task-head" onClick={props.onToggle} aria-expanded={open} title={open ? "Hide the details" : "Show the instructions and criteria"}>
        <span className="plan-title">{taskTitle(task)}</span>
        <span className="plan-meta">
          <span className="plan-agent">{task.agent}</span>
          {start && <span className={`plan-start ${start}`}>{START_TEXT[start]}</span>}
          <span className={`plan-state ${task.state}`}>{task.state}</span>
        </span>
        {!open && task.summary && <span className="plan-summary-line">{task.summary}</span>}
      </button>
      {open && (
        <div className="plan-details">
          <div className="plan-instructions md" dangerouslySetInnerHTML={{ __html: renderMarkdown(task.instructions) }} />
          {task.criteria.length > 0 && (
            <>
              <h4>Criteria</h4>
              <ul className="plan-criteria" aria-label="Criteria">
                {task.criteria.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </>
          )}
          {props.waitsFor.length > 0 && <div className="plan-deps muted">Waits for {props.waitsFor.join(", ")}</div>}
          {task.summary && <div className="plan-summary">{task.summary}</div>}
          <div className="plan-id muted">{task.id}</div>
        </div>
      )}
    </section>
  );
}

/** The planned tasks as forms: agent, instructions, criteria (one a line) and what each waits for. */
function PlanEditor(props: { draft: PlannedTask[]; started: Task[]; agents: AgentStart[]; onChange: (d: PlannedTask[]) => void }) {
  const { draft, onChange } = props;
  const set = (id: string, patch: Partial<PlannedTask>) => onChange(draft.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  const add = () => {
    const id = nextId([...props.started, ...draft].map((t) => t.id));
    onChange([...draft, { id, title: "", agent: props.agents.find((a) => a.start !== "not-allowed")?.name ?? "", instructions: "", criteria: [], dependsOn: [] }]);
  };
  const others = (id: string) => [...props.started.map((t) => t.id), ...draft.map((t) => t.id)].filter((x) => x !== id);
  return (
    <div className="plan-editor">
      {draft.map((t) => (
        <section className="plan-task editing" key={t.id} aria-label={`Edit task ${t.id}`}>
          <header>
            <span className="plan-id">{t.id}</span>
            <select aria-label="Agent" value={t.agent} onChange={(e) => set(t.id, { agent: e.target.value })}>
              {props.agents.map((a) => (
                <option key={a.name} value={a.name}>
                  {a.name} ({START_TEXT[a.start]})
                </option>
              ))}
            </select>
            <button className="plan-remove" onClick={() => onChange(removeTask(draft, t.id))} title="Take this task out of the plan">
              Remove
            </button>
          </header>
          <label>
            Title
            <input value={t.title} placeholder={taskTitle({ instructions: t.instructions })} onChange={(e) => set(t.id, { title: e.target.value })} />
          </label>
          <label>
            Instructions
            <textarea rows={4} value={t.instructions} onChange={(e) => set(t.id, { instructions: e.target.value })} />
          </label>
          <label>
            Criteria, one a line
            <textarea rows={2} value={t.criteria.join("\n")} onChange={(e) => set(t.id, { criteria: e.target.value.split("\n") })} />
          </label>
          {others(t.id).length > 0 && (
            <fieldset className="plan-deps-edit">
              <legend>Waits for</legend>
              {others(t.id).map((o) => (
                <label key={o}>
                  <input
                    type="checkbox"
                    checked={t.dependsOn.includes(o)}
                    onChange={(e) => set(t.id, { dependsOn: e.target.checked ? [...t.dependsOn, o] : t.dependsOn.filter((d) => d !== o) })}
                  />
                  {o}
                </label>
              ))}
            </fieldset>
          )}
        </section>
      ))}
      <button className="plan-add" onClick={add}>
        Add task
      </button>
    </div>
  );
}
