import { describe, expect, it } from "vitest";
import { awaitingApproval, editable, layout, nextId, outline, planTasks, removeTask, taskTitle } from "./plangraph";
import type { Task } from "./api";

const t = (id: string, dependsOn: string[] = [], state: Task["state"] = "planned"): Task => ({
  id,
  agent: "build",
  instructions: `Do ${id}.`,
  criteria: [],
  dependsOn,
  state,
  summary: "",
  startedAt: 0,
});
const ids = (cols: { id: string }[][]) => cols.map((c) => c.map((x) => x.id));

describe("layout", () => {
  it("puts a diamond in three columns, by the longest chain each task waits for", () => {
    const g = layout([t("t1"), t("t2", ["t1"]), t("t3", ["t1"]), t("t4", ["t2", "t3"])]);
    expect(ids(g.columns)).toEqual([["t1"], ["t2", "t3"], ["t4"]]);
    expect(g.edges).toEqual([["t1", "t2"], ["t1", "t3"], ["t2", "t4"], ["t3", "t4"]]);
  });

  it("goes by the longest chain, not the shortest", () => {
    expect(ids(layout([t("t3", ["t1", "t2"]), t("t2", ["t1"]), t("t1")]).columns)).toEqual([["t1"], ["t2"], ["t3"]]);
  });

  it("keeps tasks that wait for nothing in the first column, such as research outside the plan", () => {
    const g = layout([t("t1", [], "done"), t("t2"), t("t3", ["t1"])]);
    expect(ids(g.columns)).toEqual([["t1", "t2"], ["t3"]]);
  });

  it("ignores missing dependencies and survives a cycle", () => {
    expect(layout([t("t1", ["t9"])]).edges).toEqual([]);
    expect(ids(layout([t("t1", ["t2"]), t("t2", ["t1"])]).columns).flat().sort()).toEqual(["t1", "t2"]);
    expect(layout([]).columns).toEqual([]);
  });
});

describe("outline", () => {
  type N = { task: { id: string }; alsoWaitsFor: string[]; children: N[] };
  const shape = (ns: N[]): unknown => ns.map((n) => [n.task.id, n.alsoWaitsFor, shape(n.children)]);

  it("nests each task under the deepest task it waits for, and names the rest", () => {
    const tree = outline([t("t1"), t("t2", ["t1"]), t("t3", ["t1"]), t("t4", ["t2", "t3"]), t("t5")]);
    expect(shape(tree)).toEqual([["t1", [], [["t2", [], [["t4", ["t3"], []]]], ["t3", [], []]]], ["t5", [], []]]);
  });

  it("makes a task waiting only on tasks not shown a root, and survives a cycle", () => {
    expect(shape(outline([t("t2", ["t1"])]))).toEqual([["t2", [], []]]);
    expect(outline([t("t1", ["t2"]), t("t2", ["t1"])]).length).toBeGreaterThan(0);
  });
});

describe("editing the plan", () => {
  it("edits only planned tasks, and numbers new ones after every task", () => {
    expect(editable([t("t1", [], "running"), t("t2", ["t1"])])).toEqual([{ id: "t2", title: "", description: "", agent: "build", instructions: "Do t2.", criteria: [], dependsOn: ["t1"] }]);
    expect(nextId(["t1", "t7", "t3"])).toBe("t8");
    expect(nextId([])).toBe("t1");
  });

  it("removing a task drops it from what others wait for", () => {
    const plan = editable([t("t1"), t("t2", ["t1"])]);
    expect(removeTask(plan, "t1")).toEqual([{ id: "t2", title: "", description: "", agent: "build", instructions: "Do t2.", criteria: [], dependsOn: [] }]);
  });

  it("leaves out research run outside the plan", () => {
    expect(planTasks([{ ...t("t1", [], "done"), adHoc: true }, t("t2", ["t1"])]).map((x) => x.id)).toEqual(["t2"]);
  });

  it("titles a task with its own title, or the first sentence of its instructions", () => {
    expect(taskTitle({ title: " Limit /search ", instructions: "Add it." })).toBe("Limit /search");
    expect(taskTitle({ instructions: "Add a limiter. Then test it.\nMore." })).toBe("Add a limiter.");
    expect(taskTitle({ instructions: "x".repeat(100) })).toHaveLength(78);
  });

  it("waits for you only while the plan as it is isn't approved", () => {
    expect(awaitingApproval({ version: 0, approved: 0 })).toBe(false);
    expect(awaitingApproval({ version: 2, approved: 1 })).toBe(true);
    expect(awaitingApproval({ version: 2, approved: 2 })).toBe(false);
  });
});
