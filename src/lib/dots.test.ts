import { expect, it } from "vitest";
import { docketDot } from "./dots";
import type { Docket } from "./api";

it("a docket's dot says whether it's bringing in items", () => {
  const docket = (o: object) => ({ paused: false, pluginReady: true, status: { lastError: null }, ...o }) as Docket;
  expect(docketDot(docket({}))).toBe("ok");
  expect(docketDot(docket({ pluginReady: false }))).toBe("err");
  expect(docketDot(docket({ status: { lastError: "HTTP 502" } }))).toBe("err");
  expect(docketDot(docket({ paused: true, status: { lastError: "HTTP 502" } })), "you paused it").toBe("paused");
});
