import { useCallback, useEffect, useState, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type ConfigField, type DocTab, type PluginInfo, type PluginKind } from "./lib/api";
import { MAX_TITLE } from "./lib/names";
import { PluginReview } from "./PluginReview";
import { message, removeUnused } from "./lib/remove";
import { useReveal } from "./lib/reveal";

/** Ids you type yourself: dockets, agents and plugins. */
export const NAME_RE = /^[a-z][a-z0-9-]{0,31}$/;

/** The plugins of one kind: status and what uses them, with Review & enable, Disable, Edit (its folder's
 * files, in the editor) and Remove. */
export function PluginsTable(props: {
  kind: PluginKind;
  plugins: PluginInfo[];
  /** What enabling lets the plugin do, shown in the review. */
  enabling: string;
  onFile: (path: string) => void;
  onChange: () => void;
  onError: (e: string) => void;
}) {
  const [review, setReview] = useState<{ id: string; files: DocTab[] } | null>(null);
  const reviewed = review && props.plugins.find((p) => p.id === review.id);
  // The review opens below the table, often off screen: scroll to its top.
  const reviewPanel = useReveal<HTMLDivElement>(review?.id, "start");
  const fail = (e: unknown) => props.onError(message(e));
  return (
    <>
      <table>
        <thead>
          <tr>
            <th>Plugin</th>
            <th>Status</th>
            <th>Used by</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {props.plugins.map((p) => (
            <tr key={p.id} className={review?.id === p.id ? "reviewing" : undefined}>
              <td>
                <strong>{p.name ?? p.id}</strong>
                <div className="muted">
                  {p.id}
                  {p.intervalSeconds ? ` · every ${Math.round(p.intervalSeconds / 60)} min` : ""}
                </div>
              </td>
              <td>
                {p.manifestError ? (
                  <span className="error">{p.manifestError}</span>
                ) : p.enabled ? (
                  "Enabled"
                ) : p.changed ? (
                  <span className="warn">Changed — review again</span>
                ) : (
                  "Off"
                )}
              </td>
              <td className="muted">{p.usedBy.length ? p.usedBy.map((u) => <div key={u}>{u}</div>) : "—"}</td>
              <td className="actions">
                {p.enabled ? (
                  <button onClick={() => api.disablePlugin(props.kind, p.id).then(props.onChange).catch(fail)}>Disable</button>
                ) : (
                  !p.manifestError &&
                  (review?.id === p.id ? (
                    <span className="muted">Reviewing below</span>
                  ) : (
                    <button onClick={() => api.pluginFiles(props.kind, p.id).then((files) => setReview({ id: p.id, files })).catch(fail)}>
                      Review & enable
                    </button>
                  ))
                )}
                <button onClick={() => props.onFile(`${p.dir}/plugin.json`)}>Edit</button>
                {!p.bundled && (
                  <button
                    onClick={() =>
                      removeUnused("plugin", p.id, p.usedBy, "This deletes its folder.", () => api.removePlugin(props.kind, p.id))
                        .then(props.onChange)
                        .catch(fail)
                    }
                  >
                    Remove
                  </button>
                )}
              </td>
            </tr>
          ))}
          {!props.plugins.length && (
            <tr>
              <td colSpan={4} className="muted">
                No plugins installed.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {review && reviewed && (
        <div ref={reviewPanel}>
          <PluginReview
            title={`Review ${reviewed.name ?? review.id}`}
            intro={
              <>
                <p>
                  {props.enabling} It runs as your user account. This is a review step, not a sandbox: an enabled plugin can do anything you
                  can.
                </p>
                <p>
                  Environment variables it asks for: {reviewed.env.length ? reviewed.env.map((v) => <code key={v}>{v} </code>) : <em>none</em>}
                </p>
              </>
            }
            files={review.files}
            openFile="plugin.json"
            onEnable={() =>
              api
                .enablePlugin(props.kind, review.id)
                .then(() => {
                  setReview(null);
                  props.onChange();
                })
                .catch(fail)
            }
            onCancel={() => setReview(null)}
          />
        </div>
      )}
    </>
  );
}

/** Settings → Plugins: both kinds, and the form to start one. */
export function PluginsSection({ onFile }: { onFile: (path: string) => void }) {
  const [plugins, setPlugins] = useState<Record<PluginKind, PluginInfo[]>>({ source: [], workspace: [] });
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<PluginKind>("source");
  const [id, setId] = useState("");
  const form = useReveal<HTMLDivElement>(adding);
  const load = useCallback(
    () =>
      Promise.all([api.listPlugins("source"), api.listPlugins("workspace")]).then(([source, workspace]) => {
        setPlugins({ source, workspace });
        return { source, workspace };
      }),
    [],
  );
  useEffect(() => {
    void load();
    const uns = [listen("sources-changed", load), listen("dockets-changed", load)];
    return () => uns.forEach((u) => u.then((f) => f()));
  }, [load]);
  const reload = () => {
    setError(null);
    void load();
  };
  const create = () => {
    setError(null);
    api
      .createPlugin(kind, id)
      .then(load)
      .then((all) => {
        setAdding(false);
        const made = all[kind].find((p) => p.id === id);
        if (made) onFile(`${made.dir}/plugin.py`);
      })
      .catch((e) => setError(message(e)));
  };
  return (
    <>
      <div className="sources-head">
        <h3>Plugins</h3>
        <div className="actions">
          <button
            onClick={() => {
              setId("");
              setAdding(true);
            }}
          >
            Add plugin
          </button>
        </div>
      </div>
      <p className="muted">
        A plugin connects Docket to something outside it. It runs only once you've reviewed and enabled it, and changing its files turns it off again.
      </p>
      {error && <p className="error">{error}</p>}
      {adding && (
        <div className="review" ref={form}>
          <h3>New plugin</h3>
          <p className="muted">
            It starts as a program that does nothing, for you to write. Or ask Claude, in the panel, to write the whole plugin.
          </p>
          <div className="form">
            <label>
              Kind
              <select value={kind} onChange={(e) => setKind(e.target.value as PluginKind)}>
                <option value="source">Source: where items come from</option>
                <option value="workspace">Workspace: where items are worked on</option>
              </select>
            </label>
            <label>
              Name
              <input autoFocus value={id} placeholder="e.g. linear" onChange={(e) => setId(e.target.value.trim())} />
            </label>
          </div>
          {id && !NAME_RE.test(id) && <p className="warn">Lowercase letters, digits and dashes, starting with a letter.</p>}
          <div className="review-actions">
            <button className="primary" disabled={!NAME_RE.test(id)} onClick={create}>
              Add
            </button>
            <button onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </div>
      )}
      <h4>Source plugins</h4>
      <PluginsTable
        kind="source"
        plugins={plugins.source}
        enabling="Enabling lets every source made from this plugin run its program on a timer."
        onFile={onFile}
        onChange={reload}
        onError={setError}
      />
      <h4>Workspace plugins</h4>
      <PluginsTable
        kind="workspace"
        plugins={plugins.workspace}
        enabling="Enabling lets this plugin set up the workspaces you make from it and prepare directories for each item you open."
        onFile={onFile}
        onChange={reload}
        onError={setError}
      />
    </>
  );
}

const initialConfig = (fields: ConfigField[]) => Object.fromEntries(fields.map((f) => [f.key, f.default ?? ""]));

const missing = (fields: ConfigField[], config: Record<string, string>) => fields.some((f) => f.required && !(config[f.key] ?? "").trim());

/** "New source" / "New workspace": pick an enabled plugin, name it anything, fill in its settings. `children`
 * are more fields. */
export function NewFromPlugin(props: {
  title: string;
  plugins: PluginInfo[];
  namePlaceholder: string;
  /** Button label; defaults to "Create". */
  submitLabel?: string;
  onCreate: (title: string, plugin: string, config: Record<string, string>) => Promise<void>;
  onCancel: () => void;
  children?: ReactNode;
}) {
  const enabled = props.plugins.filter((p) => p.enabled);
  const [plugin, setPlugin] = useState(enabled[0]?.id ?? "");
  const [name, setName] = useState("");
  const fields = enabled.find((p) => p.id === plugin)?.config ?? [];
  const [config, setConfig] = useState<Record<string, string>>(() => initialConfig(fields));
  const [busy, setBusy] = useState(false);

  return (
    <div className="review">
      <h3>{props.title}</h3>
      <div className="form">
        <label>
          Plugin
          <select
            value={plugin}
            onChange={(e) => {
              setPlugin(e.target.value);
              setConfig(initialConfig(enabled.find((p) => p.id === e.target.value)?.config ?? []));
            }}
          >
            {enabled.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name ?? p.id}
              </option>
            ))}
          </select>
        </label>
        <label>
          Name
          <input value={name} maxLength={MAX_TITLE} placeholder={props.namePlaceholder} onChange={(e) => setName(e.target.value)} />
        </label>
        {fields.map((f) => (
          <ConfigInput key={f.key} field={f} value={config[f.key] ?? ""} onChange={(v) => setConfig({ ...config, [f.key]: v })} />
        ))}
        {props.children}
      </div>
      <div className="review-actions">
        <button
          className="primary"
          disabled={busy || !name.trim() || missing(fields, config)}
          onClick={() => {
            setBusy(true);
            props.onCreate(name.trim(), plugin, config).finally(() => setBusy(false));
          }}
        >
          {props.submitLabel ?? "Create"}
        </button>
        <button onClick={props.onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function ConfigInput({ field: f, value, onChange }: { field: ConfigField; value: string; onChange: (v: string) => void }) {
  const label = `${f.label}${f.required ? "" : " (optional)"}`;
  if (f.type !== "choices") {
    return (
      <label>
        {label}
        <input value={value} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />
      </label>
    );
  }
  if (!f.multiple) {
    return (
      <label>
        {label}
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          {!f.required && <option value="">—</option>}
          {f.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const picked = new Set(value.split(",").filter(Boolean));
  const toggle = (v: string) => {
    if (picked.has(v)) picked.delete(v);
    else picked.add(v);
    // Keep the manifest's order.
    onChange(
      f.options
        .map((o) => o.value)
        .filter((x) => picked.has(x))
        .join(","),
    );
  };
  return (
    <>
      <span>{label}</span>
      <div className="choices">
        {f.options.map((o) => (
          <label key={o.value} className="check">
            <input type="checkbox" checked={picked.has(o.value)} onChange={() => toggle(o.value)} /> {o.label}
          </label>
        ))}
      </div>
    </>
  );
}

/** Change an existing source's or workspace's name (`name`: what it's called now) and settings. `note` says what saving does; `children` are more
 * fields. */
export function EditConfig(props: {
  title: string;
  name: string;
  fields: ConfigField[];
  config: Record<string, string>;
  note?: string;
  /** `changed`: whether you changed any of the settings. */
  onSave: (name: string, config: Record<string, string>, changed: boolean) => Promise<void>;
  onCancel: () => void;
  children?: ReactNode;
}) {
  const [name, setName] = useState(props.name);
  const [before] = useState<Record<string, string>>(() => ({ ...initialConfig(props.fields), ...props.config }));
  const [config, setConfig] = useState(before);
  const [busy, setBusy] = useState(false);
  return (
    <div className="review">
      <h3>{props.title}</h3>
      <div className="form">
        <label>
          Name
          <input value={name} maxLength={MAX_TITLE} onChange={(e) => setName(e.target.value)} />
        </label>
        {props.fields.map((f) => (
          <ConfigInput key={f.key} field={f} value={config[f.key] ?? ""} onChange={(v) => setConfig({ ...config, [f.key]: v })} />
        ))}
        {props.children}
      </div>
      {props.note && <p className="muted">{props.note}</p>}
      <div className="review-actions">
        <button
          className="primary"
          disabled={busy || !name.trim() || missing(props.fields, config)}
          onClick={() => {
            setBusy(true);
            props.onSave(name.trim(), config, Object.keys(config).some((k) => config[k] !== before[k])).finally(() => setBusy(false));
          }}
        >
          Save
        </button>
        <button onClick={props.onCancel}>Cancel</button>
      </div>
    </div>
  );
}

/** Settings as `label: value`, with choice values shown by their labels. */
/** `compact`: values only, one line each, with the field labels in a tooltip (for tables). */
export function ConfigSummary({
  config,
  fields,
  compact = false,
}: {
  config: Record<string, string>;
  fields: ConfigField[] | undefined;
  compact?: boolean;
}) {
  return (
    <>
      {Object.entries(config)
        .filter(([, v]) => v)
        .map(([k, v]) => {
          const f = fields?.find((x) => x.key === k);
          const shown =
            f?.type === "choices"
              ? v
                  .split(",")
                  .map((x) => f.options.find((o) => o.value === x)?.label ?? x)
                  .join(", ")
              : v;
          const label = f?.label ?? k;
          return compact ? (
            <div key={k} className="config-compact" title={`${label}: ${shown}`}>
              {shown}
            </div>
          ) : (
            <div key={k}>
              {label}: <code>{shown}</code>
            </div>
          );
        })}
    </>
  );
}
