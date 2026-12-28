/** The worker plan as a graph: worker tasks in rows by how deep they sit in the dependencies,
 * with an edge from each task to every task that waits for it. Pure; `PlanPane.tsx` draws it.
 * Research the worker ran outside the plan (`adHoc`) isn't part of it: see `planTasks`.
 *
 * A task's depth is the longest chain of tasks it waits for (0: it waits for none), so every edge
 * points to a later column. Dependencies on tasks that aren't there are ignored, and a cycle (which
 * Docket refuses, see `tasks.rs`) can't loop: a task already being placed counts as depth 0. */
import type { PlannedTask, Task } from "./api";

type Node = Pick<Task, "id"> & { dependsOn?: string[] };

export interface Layout<T extends Node> {
  /** Tasks by depth (a row each, top down), each in the tasks' own order. */
  columns: T[][];
  /** `[from, to]`: `to` waits for `from`. */
  edges: [string, string][];
}

export function layout<T extends Node>(tasks: T[]): Layout<T> {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const depth = new Map<string, number>();
  const placing = new Set<string>();
  const depthOf = (t: T): number => {
    const known = depth.get(t.id);
    if (known !== undefined) return known;
    if (placing.has(t.id)) return 0;
    placing.add(t.id);
    let d = 0;
    for (const id of t.dependsOn ?? []) {
      const dep = byId.get(id);
      if (dep) d = Math.max(d, depthOf(dep) + 1);
    }
    placing.delete(t.id);
    depth.set(t.id, d);
    return d;
  };
  const columns: T[][] = [];
  for (const t of tasks) (columns[depthOf(t)] ??= []).push(t);
  const edges: [string, string][] = tasks.flatMap((t) => (t.dependsOn ?? []).filter((id) => byId.has(id) && id !== t.id).map((id): [string, string] => [id, t.id]));
  return { columns: columns.filter(Boolean), edges };
}

/** The plan is waiting for you: there is one, and you haven't approved it as it is. */
export function awaitingApproval(plan: { version: number; approved: number }): boolean {
  return plan.version > 0 && plan.approved !== plan.version;
}

/** The plan's tasks, planned or started: not the research the worker ran outside it. */
export function planTasks(tasks: Task[]): Task[] {
  return tasks.filter((t) => !t.adHoc);
}

/** A task's card title: its own, or the start of its instructions for tasks proposed without one. */
export function taskTitle(t: Pick<Task, "title" | "instructions">): string {
  if (t.title?.trim()) return t.title.trim();
  const first = t.instructions.trim().split("\n")[0] ?? "";
  const sentence = first.match(/^(.+?[.!?])(\s|$)/)?.[1] ?? first;
  return sentence.length > 80 ? `${sentence.slice(0, 77).trimEnd()}…` : sentence;
}

/** The planned tasks, as you edit them. */
export function editable(tasks: Task[]): PlannedTask[] {
  return tasks
    .filter((t) => t.state === "planned")
    .map((t) => ({ id: t.id, title: t.title ?? "", agent: t.agent, instructions: t.instructions, criteria: [...t.criteria], dependsOn: [...(t.dependsOn ?? [])] }));
}

/** The next free task id (`t<n>`), after every task and planned task so far. */
export function nextId(ids: string[]): string {
  const n = Math.max(0, ...ids.map((id) => Number(id.slice(1))).filter((n) => Number.isFinite(n)));
  return `t${n + 1}`;
}

/** Remove task `id` from the plan, and from what the others wait for. */
export function removeTask(plan: PlannedTask[], id: string): PlannedTask[] {
  return plan.filter((t) => t.id !== id).map((t) => ({ ...t, dependsOn: t.dependsOn.filter((d) => d !== id) }));
}
