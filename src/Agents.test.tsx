// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const agent = (name: string, o = {}) => ({ name, description: `${name} things`, model: null, dir: `/dk/agents/${name}`, builtin: false, usedBy: [], error: null, ...o });
const api = vi.hoisted(() => ({
  listAgents: vi.fn(),
  createAgent: vi.fn(async () => {}),
  removeAgent: vi.fn(async () => {}),
  configFile: vi.fn(async (_o: string, n: string, p: string) => `/dk/agents/${n}/${p}`),
}));
const ask = vi.hoisted(() => vi.fn(async () => true));
vi.mock("./lib/api", () => ({ api }));
vi.mock("./lib/ask", () => ({ ask }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));

import { AgentsSection } from "./Agents";

afterEach(cleanup);
const row = async (name: string) => within((await screen.findByText(name, { selector: "strong" })).closest("tr") as HTMLElement);

it("lists agents, adds a copy, edits files, and removes only what nothing uses", async () => {
  Element.prototype.scrollIntoView = vi.fn();
  api.listAgents.mockResolvedValue([agent("build", { builtin: true }), agent("mine"), agent("used", { usedBy: ["code"] })]);
  const onFile = vi.fn();
  render(<AgentsSection onFile={onFile} />);
  expect((await row("build")).queryByRole("button", { name: "Remove" })).toBeNull();

  fireEvent.click((await row("mine")).getByRole("button", { name: "Permissions" }));
  await waitFor(() => expect(onFile).toHaveBeenCalledWith("/dk/agents/mine/settings.json"));

  fireEvent.click(screen.getByRole("button", { name: "Add agent" }));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "careful" } });
  fireEvent.change(screen.getByLabelText("Copy of"), { target: { value: "mine" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  await waitFor(() => expect(api.createAgent).toHaveBeenCalledWith("careful", "mine"));

  fireEvent.click((await row("used")).getByRole("button", { name: "Remove" }));
  expect(await screen.findByText(/used is in use by workspace code/)).toBeTruthy();
  expect(ask).not.toHaveBeenCalled();
  fireEvent.click((await row("mine")).getByRole("button", { name: "Remove" }));
  await waitFor(() => expect(api.removeAgent).toHaveBeenCalledWith("mine"));
});
