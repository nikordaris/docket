// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const item = { slug: "a", source: "s", id: "1", title: "Item A", updatedAt: "", tags: {}, userTags: {}, payload: null, state: "open", session: null, workspace: null };
vi.mock("./lib/api", () => ({
  api: new Proxy({}, { get: (_t, k) => (k === "listItems" ? async () => [item] : async () => (String(k).startsWith("list") || k === "readDocs" ? [] : null)) }),
  effectiveTags: () => ({}),
  workspaceReady: () => true,
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));
vi.mock("./Term", () => ({ Term: ({ spec }: { spec: { kind: string } }) => <div>term:{spec.kind}</div> }));
vi.mock("./Viewer", () => ({ Viewer: () => <div className="viewer">viewer</div> }));
vi.mock("./Queue", () => ({
  Queue: ({
    items,
    onSelect,
    onHome,
    children,
  }: {
    items: { slug: string; title: string }[];
    onSelect: (s: string) => void;
    onHome: () => void;
    children?: React.ReactNode;
  }) => (
    <ul>
      {children}
      <li onClick={onHome}>Docket home</li>
      {items.map((i) => (
        <li key={i.slug} onClick={() => onSelect(i.slug)}>
          {i.title}
        </li>
      ))}
    </ul>
  ),
}));
vi.mock("./Sidebar", () => ({
  Sidebar: ({ onOpen }: { onOpen: (p: { kind: string; name: string }) => void }) => (
    <>
      <button onClick={() => onOpen({ kind: "source", name: "gh" })}>Open source gh</button>
      <button onClick={() => onOpen({ kind: "workspace", name: "web" })}>Open workspace web</button>
    </>
  ),
  sourceDot: () => "ok",
  workspaceDot: () => "ok",
}));
vi.mock("./Sources", () => ({ SourcePage: () => <div>source page</div> }));
vi.mock("./Workspaces", () => ({ WorkspacePage: () => <div>workspace page</div> }));

import App from "./App";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const shell = () => screen.getByText("term:shell").closest("section") as HTMLElement;
const grid = (c: HTMLElement) => (c.querySelector("main") as HTMLElement).style.gridTemplateAreas;

describe("terminal toggle", () => {
  it("hides the item's shell without closing it, and shows it again", async () => {
    const { container } = render(<App />);
    fireEvent.click(await screen.findByText("Item A"));
    await screen.findByText("term:shell");
    expect(shell().hidden).toBe(false);
    expect(grid(container)).toContain("shell");

    fireEvent.click(screen.getByText("Terminal"));
    await waitFor(() => expect(shell().hidden).toBe(true));
    expect(grid(container)).not.toContain("shell");
    expect(screen.getByText("term:shell")).toBeTruthy();

    fireEvent.click(screen.getByText("Terminal"));
    await waitFor(() => expect(shell().hidden).toBe(false));
  });

  it("shows a home shell when no item is open, and keeps it running while hidden", async () => {
    const { container } = render(<App />);
    await screen.findByText("term:home");
    const home = () => screen.getByText("term:home").closest("section") as HTMLElement;
    expect(home().hidden).toBe(false);
    expect(grid(container)).toContain("shell");
    fireEvent.click(screen.getByText("Terminal"));
    await waitFor(() => expect(home().hidden).toBe(true));
    expect(grid(container)).not.toContain("shell");
    fireEvent.click(screen.getByText("Terminal"));
    fireEvent.click(await screen.findByText("Item A"));
    await screen.findByText("term:shell");
    expect(home().hidden).toBe(true);
    expect(shell().hidden).toBe(false);
  });

  it("starts nothing while off, and the selection's shell when switched on", async () => {
    render(<App />);
    fireEvent.click(screen.getByText("Terminal"));
    fireEvent.click(await screen.findByText("Item A"));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("term:shell")).toBeNull();
    fireEvent.click(screen.getByText("Terminal"));
    expect((await screen.findByText("term:shell")).closest("section")?.hidden).toBe(false);
  });

  it("switches to the Docket folder's shell on Settings and back", async () => {
    render(<App />);
    fireEvent.click(await screen.findByText("Item A"));
    await screen.findByText("term:shell");
    fireEvent.click(screen.getByRole("button", { name: /Settings/ }));
    const settings = await screen.findByText("term:settings-shell");
    expect(settings.closest("section")?.hidden).toBe(false);
    expect(shell().hidden).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Settings/ }));
    await waitFor(() => expect(shell().hidden).toBe(false));
    expect(settings.closest("section")?.hidden).toBe(true);
  });
});

describe("docket home", () => {
  it("is the default context and can be reached again from a selected item", async () => {
    render(<App />);
    expect(await screen.findByText("Claude · Docket")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Docket" })).toBeTruthy();
    const home = () => screen.getByText("term:home").closest("section") as HTMLElement;
    expect(home().hidden).toBe(false);

    fireEvent.click(await screen.findByText("Item A"));
    await screen.findByText("term:shell");
    expect(screen.queryByText("Claude · Docket")).toBeNull();
    expect(home().hidden).toBe(true);

    fireEvent.click(screen.getByText("Docket home"));
    expect(await screen.findByText("Claude · Docket")).toBeTruthy();
    await waitFor(() => expect(home().hidden).toBe(false));
    expect(shell().hidden).toBe(true);
  });

  it("keeps the Docket session on source and workspace pages", async () => {
    render(<App />);
    fireEvent.click(await screen.findByText("Item A"));
    await screen.findByText("term:shell");
    fireEvent.click(screen.getByText("Open source gh"));
    expect(await screen.findByText("Claude · Docket")).toBeTruthy();
    fireEvent.click(screen.getByText("Open workspace web"));
    expect(await screen.findByText("Claude · Docket")).toBeTruthy();
  });
});
