import { describe, expect, it } from "vitest";
import { briefChanged, shownView } from "./flow";
import type { Flow } from "./api";

const flow = (o: Partial<Flow> = {}): Flow => ({
  started: false,
  doc: null,
  seen: null,
  authors: [],
  threads: [],
  brief: "# Brief\n",
  briefSubmitted: null,
  tasks: { plan: { version: 0, approved: 0 }, tasks: [] },
  agents: [{ name: "build", start: "approve" }, { name: "plan", start: "auto" }],
  ...o,
});

describe("shownView", () => {
  it("opens on the brief until the worker starts, then on the doc once there is one", () => {
    expect(shownView(flow(), undefined)).toBe("brief");
    expect(shownView(flow({ started: true }), undefined)).toBe("item");
    expect(shownView(flow({ started: true, doc: "# Plan\n" }), undefined)).toBe("doc");
    expect(shownView(flow({ doc: "# Plan\n" }), undefined)).toBe("doc");
    expect(shownView(null, undefined)).toBe("item");
  });

  it("keeps the view you chose", () => {
    expect(shownView(flow(), "session")).toBe("session");
    expect(shownView(flow({ started: true, doc: "x" }), "brief")).toBe("brief");
  });
});

describe("briefChanged", () => {
  it("is true only for a submitted brief edited since", () => {
    expect(briefChanged(flow())).toBe(false);
    expect(briefChanged(flow({ briefSubmitted: "# Brief\n" }))).toBe(false);
    expect(briefChanged(flow({ briefSubmitted: "# Old\n" }))).toBe(true);
  });
});
