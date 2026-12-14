import { describe, expect, it } from "vitest";
import { modeOf } from "./flow";

describe("modeOf", () => {
  it("talks to the review session on the Review step, whoever wrote the pull request", () => {
    for (const role of ["author", "reviewer"] as const) {
      expect(modeOf("summary", role)).toBe("review");
      expect(modeOf("changes", role)).toBe("review");
    }
    expect(modeOf("description", "author")).toBe("build");
    expect(modeOf("description", "reviewer")).toBe("review");
    expect(modeOf("plan")).toBe("plan");
    expect(modeOf("artifact")).toBe("build");
    expect(modeOf("build-changes")).toBe("build");
    expect(modeOf("item")).toBeNull();
  });
});
