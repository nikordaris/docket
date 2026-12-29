// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { ANSI_NAMES, termTheme, useDark } from "./theme";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("termTheme", () => {
  it("is dark on light in light mode, and light on dark in dark mode", () => {
    const light = termTheme(false);
    const dark = termTheme(true);
    expect(luminance(light.background!)).toBeGreaterThan(luminance(light.foreground!));
    expect(luminance(dark.background!)).toBeLessThan(luminance(dark.foreground!));
  });

  it("keeps every ANSI colour readable on the light background", () => {
    const light = termTheme(false);
    for (const name of ANSI_NAMES) {
      expect(contrast(light[name]!, light.background!), name).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("useDark", () => {
  it("follows the system appearance", () => {
    const mq = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal("matchMedia", () => mq);
    const { result } = renderHook(() => useDark());
    expect(result.current).toBe(false);
    act(() => {
      mq.matches = true;
      mq.dispatchEvent(new Event("change"));
    });
    expect(result.current).toBe(true);
  });
});
