/** The worker plan as a tree: each task under the task it waits for (`outline`), which goes by how
 * deep tasks sit in the dependencies (`layout`). Pure; `PlanPane.tsx` draws it.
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

export interface OutlineNode<T extends Node> {
  task: T;
  /** What the task waits for besides the task it sits under. */
  alsoWaitsFor: string[];
  children: OutlineNode<T>[];
}

/** The tasks as a tree: each under the deepest task it waits for (the first such, on a tie), with
 * the rest of what it waits for alongside. Tasks that wait for none, or only for tasks not shown,
 * are roots. Order follows the tasks'. */
export function outline<T extends Node>(tasks: T[]): OutlineNode<T>[] {
  const depth = new Map<string, number>();
  layout(tasks).columns.forEach((col, d) => col.forEach((t) => depth.set(t.id, d)));
  const nodes = new Map(tasks.map((t) => [t.id, { task: t, alsoWaitsFor: [] as string[], children: [] as OutlineNode<T>[] }]));
  const roots: OutlineNode<T>[] = [];
  for (const t of tasks) {
    const node = nodes.get(t.id)!;
    const deps = (t.dependsOn ?? []).filter((d) => d !== t.id && nodes.has(d));
    // Only a shallower task can be a parent, so a cycle can't hide tasks.
    const parent = deps.filter((d) => depth.get(d)! < depth.get(t.id)!).reduce<string | null>((best, d) => (best === null || depth.get(d)! > depth.get(best)! ? d : best), null);
    node.alsoWaitsFor = deps.filter((d) => d !== parent);
    if (parent) nodes.get(parent)!.children.push(node);
    else roots.push(node);
  }
  return roots;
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
    .map((t) => ({ id: t.id, title: t.title ?? "", description: t.description ?? "", agent: t.agent, instructions: t.instructions, criteria: [...t.criteria], dependsOn: [...(t.dependsOn ?? [])] }));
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
