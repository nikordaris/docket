import { afterEach, describe, expect, it, vi } from "vitest";
import type { Item } from "./api";

const api = vi.hoisted(() => ({ listItems: vi.fn(), deleteSource: vi.fn(async () => ({ removed: 0, kept: 0 })) }));
const dialog = vi.hoisted(() => ({ ask: vi.fn(async (_msg: string, _ok?: string) => true) }));
vi.mock("./api", () => ({ api }));
vi.mock("./ask", () => dialog);

import { removalOf, removeSource } from "./removeSource";

const item = (o: Partial<Item>): Item => ({
  slug: Math.random().toString(36),
  source: "prs",
  id: "1",
  title: "t",
  updatedAt: "",
  tags: {},
  userTags: {},
  payload: null,
  status: "triage",
  sourceState: "open",
  session: null,
  docket: { name: "web", cwd: "/d", dirs: [] },
  ...o,
});

const items = [
  item({}),
  item({}),
  item({ status: "todo" }),
  item({ session: "dk-x" }),
  item({ docket: { name: "web", cwd: "/d", dirs: ["/wt"] } }),
  item({ source: "issues" }),
  item({ docket: { name: "api", cwd: "/a", dirs: [] } }),
];

afterEach(() => vi.clearAllMocks());

describe("removing a source", () => {
  it("deletes only its untouched triage items in that docket; the rest are kept", () => {
    expect(removalOf(items, "web", "prs")).toEqual({ removed: 2, kept: 3 });
  });

  it("says what happens to the items, then removes", async () => {
    api.listItems.mockResolvedValue(items);
    expect(await removeSource({ docket: "web", name: "prs", title: "My PRs" })).toBe(true);
    const msg = dialog.ask.mock.calls[0][0];
    expect(msg).toContain("Remove source My PRs from web?");
    expect(msg).toContain("2 items still in triage are deleted with it.");
    expect(msg).toContain("3 items you've accepted or worked on stay in the docket, detached from the source: they no longer sync.");
    expect(api.deleteSource).toHaveBeenCalledWith("web", "prs");
  });

  it("removes nothing when you cancel", async () => {
    api.listItems.mockResolvedValue([]);
    dialog.ask.mockResolvedValueOnce(false);
    expect(await removeSource({ docket: "web", name: "prs" })).toBe(false);
    expect(dialog.ask.mock.calls[0][0]).toContain("It has no items.");
    expect(api.deleteSource).not.toHaveBeenCalled();
  });
});
