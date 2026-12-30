// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { readDir, readFile, stat } from "@tauri-apps/plugin-fs";
import { Channel } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { api, PLAN_DOC } from "../lib/api";
import { installBackend } from "./backend";
import { defaultState, slugOf } from "./fixtures";
import { progress } from "./term";

let remove: (() => void) | null = null;
afterEach(() => {
  remove?.();
  remove = null;
  progress().errors.length = 0;
});

describe("mock backend", () => {
  it("answers every api command without an unmocked one", async () => {
    const s = defaultState();
    remove = installBackend(s);
    const slug = s.items[0].slug;
    // The brief is read-only once there's a plan: brief commands go to an item without one.
    const fresh = s.items.find((i) => !s.flows[i.slug]?.plan && !s.flows[i.slug]?.mode)!.slug;
    const calls: Record<keyof typeof api, () => Promise<unknown>> = {
      listItems: () => api.listItems(),
      readDocs: () => api.readDocs(slug),
      itemRoots: () => api.itemRoots(slug),
      docketRoots: () => api.docketRoots("web-app"),
      setUserTags: () => api.setUserTags(slug, { a: "b" }),
      setStatus: () => api.setStatus(slug, "todo"),
      saveSelection: () => api.saveSelection(slug, { doc: "item.md", heading: null, text: "x" }),
      readSelection: () => api.readSelection(slug),
      clearSelection: () => api.clearSelection(slug),
      openItem: () => api.openItem(slug),
      closeItem: () => api.closeItem(slug),
      sessionAlive: () => api.sessionAlive(slug),
      readFlow: () => api.readFlow(slug),
      itemProgress: () => api.itemProgress(),
      startItem: () => api.startItem(slug),
      saveBrief: () => api.saveBrief(fresh, "# Brief\n"),
      submitBrief: () => api.submitBrief(fresh, "# Brief\n"),
      submitPlan: async () => {
        await api.saveDoc(fresh, "# Plan\n", PLAN_DOC);
        return api.submitPlan(fresh, "accept-edits");
      },
      keepPlanning: async () => {
        await api.addComment(slug, { quote: "x", body: "Split it in two." });
        return api.keepPlanning(slug);
      },
      acceptWork: async () => {
        await api.saveDoc(slug, "# Built\n");
        return api.acceptWork(slug);
      },
      keepBuilding: async () => {
        await api.addComment(slug, { quote: "x", body: "Retry it." });
        return api.keepBuilding(slug);
      },
      saveDoc: () => api.saveDoc(slug, "# Plan\n"),
      markSeen: () => api.markSeen(slug),
      docHistory: () => api.docHistory(slug),
      docVersion: async () => api.docVersion(slug, (await api.docHistory(slug))[0].id),
      restoreDoc: async () => api.restoreDoc(slug, (await api.docHistory(slug))[0].id),
      addComment: () => api.addComment(slug, { quote: "x", body: "why?" }),
      replyComment: () => api.replyComment(slug, "t1", "ok"),
      resolveThread: () => api.resolveThread(slug, "t1"),
      discardComment: () => api.discardComment(slug, "m0"),
      submitComments: () => api.submitComments(slug),
      agentStatuses: () => api.agentStatuses(),
      ptySpawn: () => api.ptySpawn({ kind: "home" }, 80, 24, () => {}),
      ptyWrite: () => api.ptyWrite(1, "x"),
      ptyResize: () => api.ptyResize(1, 80, 24),
      ptyKill: () => api.ptyKill(1),
      observeStart: () => api.observeStart({ kind: "chat", slug }, 80, 24, () => {}),
      observeStop: () => api.observeStop(1),
      listPlugins: () => api.listPlugins("source"),
      pluginFiles: () => api.pluginFiles("source", "linear"),
      enablePlugin: () => api.enablePlugin("source", "linear"),
      disablePlugin: () => api.disablePlugin("source", "linear"),
      createPlugin: () => api.createPlugin("workspace", "mine"),
      removePlugin: () => api.removePlugin("workspace", "mine"),
      listSources: () => api.listSources(),
      createSource: () => api.createSource("api", "more", "github", { repo: "acme/more" }, "web-app"),
      renameSource: () => api.renameSource("api", "more", "More issues"),
      setSourcePaused: () => api.setSourcePaused("api", "more", true),
      updateSourceConfig: () => api.updateSourceConfig("api", "more", { repo: "acme/other" }),
      syncNow: () => api.syncNow("api", "more"),
      deleteSource: () => api.deleteSource("api", "more"),
      setSourceWorkspace: () => api.setSourceWorkspace("web-app", "design-reviews", "web-app"),
      listWorkspaces: () => api.listWorkspaces(),
      createWorkspace: () => api.createWorkspace("extra", "git", { repo: "acme/extra" }),
      renameWorkspace: () => api.renameWorkspace("extra", "Extra repo"),
      retryWorkspace: () => api.retryWorkspace("extra"),
      updateWorkspaceConfig: () => api.updateWorkspaceConfig("extra", { repo: "acme/other" }),
      setWorkspaceAgents: () => api.setWorkspaceAgents("extra", { plan: "plan" }),
      removeWorkspace: () => api.removeWorkspace("extra"),
      listAgents: () => api.listAgents(),
      createAgent: () => api.createAgent("mine", "build"),
      removeAgent: () => api.removeAgent("mine"),
      configFile: () => api.configFile("workspace", "web-app", "settings.json"),
      listDockets: () => api.listDockets(),
      createDocket: () => api.createDocket("new"),
      renameDocket: () => api.renameDocket("new", "New work"),
      deleteDocket: () => api.deleteDocket("new"),
      openOrchestrator: () => api.openOrchestrator(),
      setFocus: () => api.setFocus("web-app", null),
      locateTools: () => api.locateTools(),
      checkSetup: () => api.checkSetup(() => {}),
      getToolSettings: () => api.getToolSettings(),
      saveToolSettings: () => api.saveToolSettings({ tools: { gh: "/opt/gh" }, extraPath: [] }),
      updateStatus: () => api.updateStatus(),
      installUpdate: () => api.installUpdate(),
      // Last: it clears the item's threads, which the calls above use.
      startOver: () => api.startOver(slug),
    };
    for (const [k, call] of Object.entries(calls)) {
      await call().catch((e) => {
        throw new Error(`${k}: ${String(e)}`);
      });
    }
    expect(progress().errors).toEqual([]);
    expect(await api.openOrchestrator()).toBe("dk-orchestrator");
    expect((await api.listItems()).find((i) => i.slug === slug)?.userTags).toEqual({ a: "b" });
  });

  it("serves the fixture files through the fs plugin", async () => {
    const s = defaultState();
    remove = installBackend(s);
    const slug = slugOf(s, "Checkout");
    const root = `/Users/demo/.docket/items/${slug}`;
    expect((await readDir(root)).map((e) => e.name).sort()).toEqual(["item.md", "review.md"]);
    expect((await stat(root)).isDirectory).toBe(true);
    expect(new TextDecoder().decode(await readFile(`${root}/review.md`))).toContain("Review notes");
  });

  it("records and rejects an unmocked command", async () => {
    remove = installBackend(defaultState());
    const { invoke } = await import("@tauri-apps/api/core");
    await expect(invoke("no_such_command")).rejects.toThrow("unmocked command: no_such_command");
    expect(progress().errors).toEqual(["unmocked command: no_such_command"]);
  });

  it("keeps IPC working after a story's cleanup, until the next story installs", async () => {
    // Storybook runs a story's cleanup before it unmounts the story, so the old tree still listens,
    // unlistens and opens channels after it.
    const first = defaultState();
    installBackend(first)();
    const got: unknown[] = [];
    const unlisten = await listen("items-changed", (e) => got.push(e.payload));
    expect(() => new Channel<string>()).not.toThrow();
    await emit("items-changed", 1);
    expect(got).toEqual([1]);
    unlisten();
    expect((await api.listItems()).length).toBe(first.items.length);

    const second = defaultState();
    second.items = second.items.slice(0, 1);
    remove = installBackend(second);
    expect(await api.listItems()).toHaveLength(1);
  });
});
