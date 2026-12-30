import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, isActive, STATUS_LABEL, STATUSES, type Docket, type Item, type Page, type PluginInfo, type SourceInfo } from "./lib/api";
import { ask } from "./lib/ask";
import { MAX_TITLE, titleOf } from "./lib/names";
import { EditConfig } from "./Plugins";
import { SourcesTable } from "./Sources";

/** The form to make a docket. Any name will do; `onCreated` gets the id made from it. */
export function NewDocketPage({ onCreated, onCancel }: { onCreated: (name: string) => void; onCancel: () => void }) {
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="page">
      <h2>New docket</h2>
      <p className="muted">
        A docket is a queue of work items. Add sources to fill it, such as the GitHub plugin pointed at a repo. Each source names the workspace its
        items are worked in, such as that git repo; dockets can share one. Each item gets its own folder in the docket, with a copy of the item kept
        up to date and its notes. When you open an item, its workspace prepares what it needs, such as a worktree, and Claude starts in the item's
        folder with access to that.
      </p>
      {error && <p className="error">{error}</p>}
      <div className="review">
        <div className="form">
          <label>
            Name
            <input autoFocus value={newName} maxLength={MAX_TITLE} placeholder="e.g. My reviews" onChange={(e) => setNewName(e.target.value)} />
          </label>
        </div>
        <div className="review-actions">
          <button
            className="primary"
            disabled={!newName.trim()}
            onClick={() =>
              api
                .createDocket(newName.trim())
                .then(onCreated)
                .catch((e) => setError(String(e)))
            }
          >
            Create
          </button>
          <button onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

/** One docket's page: how its items stand and the sources that fill it. The Claude panel next to it shows
 * the orchestrator. */
export function DocketPage({
  name,
  items,
  onOpen,
  onGone,
}: {
  name: string;
  items: Item[];
  onOpen: (p: Page) => void;
  onGone: () => void;
}) {
  const [dockets, setDockets] = useState<Docket[] | null>(null);
  const [sourcePlugins, setSourcePlugins] = useState<PluginInfo[]>([]);
  const [sources, setSources] = useState<SourceInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);

  const load = useCallback(() => {
    api.listDockets().then(setDockets);
    api.listPlugins("source").then(setSourcePlugins);
    api.listSources().then(setSources);
  }, []);
  useEffect(() => {
    load();
    const uns = [listen("dockets-changed", load), listen("sources-changed", load)];
    return () => uns.forEach((u) => u.then((f) => f()));
  }, [load]);
  useEffect(() => {
    setError(null);
    setRenaming(false);
  }, [name]);

  const fail = (e: unknown) => setError(String(e));
  const run = (p: Promise<unknown>) => {
    setError(null);
    p.then(load).catch(fail);
  };

  if (dockets === null) return <div className="page" />;
  const w = dockets.find((x) => x.name === name);
  if (!w) {
    return (
      <div className="page">
        <p>This docket no longer exists.</p>
        <button onClick={onGone}>Back to queue</button>
      </div>
    );
  }

  const mine = sources.filter((s) => s.docket === w.name);
  const here = items.filter((i) => i.docket?.name === w.name);
  const count = (f: (i: Item) => boolean) => here.filter(f).length;
  const stats: [string, number][] = [
    ...STATUSES.map((s): [string, number] => [STATUS_LABEL[s].toLowerCase(), count((i) => i.status === s)]),
    ["with a session", count((i) => !!i.session)],
    // The source closed these but you haven't settled them yet.
    ["closed at source", count((i) => i.sourceState === "closed" && isActive(i.status))],
  ];

  return (
    <div className="page">
      <div className="sources-head">
        <h2>{titleOf(w)}</h2>
        <div className="actions">
          <button onClick={() => onOpen({ kind: "source", docket: w.name, name: null })}>Add source</button>
          <button disabled={renaming} onClick={() => setRenaming(true)}>
            Rename
          </button>
          <button
            onClick={async () => {
              if (
                await ask(
                  `Delete docket ${titleOf(w)}? This removes every item in it (with notes), its sources, and its folder. Their worktrees go too; workspaces stay.`,
                  "Delete",
                )
              )
                api.deleteDocket(w.name).then(onGone).catch(fail);
            }}
          >
            Delete
          </button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {renaming && (
        <EditConfig
          title={`Rename ${titleOf(w)}`}
          name={titleOf(w)}
          fields={[]}
          config={{}}
          onSave={(title) => {
            setError(null);
            return api
              .renameDocket(w.name, title)
              .then(() => {
                setRenaming(false);
                load();
              })
              .catch(fail);
          }}
          onCancel={() => setRenaming(false)}
        />
      )}
      <p className="muted">Ask Claude here to sort, tag or close out this docket's items, or to set up its sources.</p>
      <div className="stats">
        {stats.map(([label, n]) => (
          <div key={label} className="stat">
            <strong>{n}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <h3>Sources</h3>
      {mine.length ? (
        <SourcesTable sources={mine} plugins={sourcePlugins} onOpen={onOpen} run={run} />
      ) : (
        <p className="muted">No sources yet. Add one to fill this docket.</p>
      )}
    </div>
  );
}
