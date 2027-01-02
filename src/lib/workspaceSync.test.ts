import { describe, expect, it } from "vitest";
import type { Docket } from "./api";
import { agoSecs, refreshTitle, results, summary, syncTargets } from "./workspaceSync";

const docket = (name: string, o: Partial<Docket> = {}): Docket => ({
  name,
  workspace: "app",
  plugin: "github",
  config: {},
  paused: false,
  pluginReady: true,
  intervalSeconds: 300,
  status: { lastSync: null, lastError: null, lastReport: null },
  ...o,
});
const NOW = 1_800_000_000_000;
const secsAgo = (m: number) => NOW / 1000 - m * 60;

describe("syncTargets", () => {
  it("syncs unpaused dockets whose plugin is ready, and names the paused ones it skips", () => {
    const { sync, paused } = syncTargets([docket("a"), docket("b", { paused: true }), docket("c", { pluginReady: false })]);
    expect(sync.map((d) => d.name)).toEqual(["a"]);
    expect(paused.map((d) => d.name)).toEqual(["b"]);
  });
});

describe("refreshTitle", () => {
  it("says when the dockets it syncs last synced, and which paused ones it skips", () => {
    const ds = [docket("a", { status: { lastSync: secsAgo(10), lastError: null, lastReport: null } }), docket("b", { status: { lastSync: secsAgo(3), lastError: null, lastReport: null } }), docket("p", { title: "Design reviews", paused: true, status: { lastSync: secsAgo(1), lastError: null, lastReport: null } })];
    expect(refreshTitle(ds, NOW)).toBe("Sync this workspace's dockets now · last synced 3m ago · skips paused: Design reviews");
  });

  it("says never synced, or why nothing can sync", () => {
    expect(refreshTitle([docket("a")], NOW)).toBe("Sync this workspace's dockets now · never synced");
    expect(refreshTitle([docket("a", { paused: true })], NOW)).toBe("All of this workspace's dockets are paused");
    expect(refreshTitle([docket("a", { pluginReady: false })], NOW)).toBe("None of this workspace's dockets can sync now");
  });
});

describe("agoSecs", () => {
  it("reads minutes, hours and days", () => {
    expect(agoSecs(secsAgo(0), NOW)).toBe("just now");
    expect(agoSecs(secsAgo(90), NOW)).toBe("2h ago");
    expect(agoSecs(secsAgo(3 * 1440), NOW)).toBe("3d ago");
  });
});

describe("summary and results", () => {
  it("sums the reports of the dockets that synced, leaving out zero counts", () => {
    const rs = [
      { name: "a", title: "a", error: null, report: { added: 2, updated: 0, closed: 1 } },
      { name: "b", title: "b", error: "HTTP 502", report: { added: 5, updated: 5, closed: 5 } },
    ];
    expect(summary(rs)).toBe("2 new, 1 closed");
    expect(summary([{ name: "a", title: "a", error: null, report: { added: 0, updated: 0, closed: 0 } }])).toBe("Up to date");
  });

  it("takes a docket's error from its rejected sync, else its status afterwards", () => {
    const synced = [docket("a"), docket("b", { title: "Bee" }), docket("c")];
    const after = [
      docket("a", { status: { lastSync: 1, lastError: null, lastReport: { added: 1, updated: 0, closed: 0 } } }),
      docket("b", { status: { lastSync: 1, lastError: "gh: not logged in", lastReport: null } }),
    ];
    const settled: PromiseSettledResult<unknown>[] = [
      { status: "fulfilled", value: undefined },
      { status: "fulfilled", value: undefined },
      { status: "rejected", reason: "no such docket" },
    ];
    expect(results(synced, settled, after)).toEqual([
      { name: "a", title: "a", error: null, report: { added: 1, updated: 0, closed: 0 } },
      { name: "b", title: "Bee", error: "gh: not logged in", report: null },
      { name: "c", title: "c", error: "no such docket", report: null },
    ]);
  });
});
