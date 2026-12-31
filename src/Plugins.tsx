import { type ReactNode, useCallback, useEffect, useId, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type ConfigField, type DocTab, type PluginInfo, type SourcePreview } from "./lib/api";
import { MAX_TITLE } from "./lib/names";
import { PluginReview } from "./PluginReview";
import { message, removeUnused } from "./lib/remove";
import { useReveal } from "./lib/reveal";

/** Ids you type yourself: agents and plugins. */
export const NAME_RE = /^[a-z][a-z0-9-]{0,31}$/;

/** The source plugins: status and what uses them, with Review & enable, Disable, Edit (its folder's
 * files, in the editor) and Remove. A bundled plugin is part of the app: it turns on without a review,
 * and can't be edited or removed. */
export function PluginsTable(props: {
  plugins: PluginInfo[];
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
                  {p.bundled ? " · comes with Docket" : ""}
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
                  <button onClick={() => api.disablePlugin(p.id).then(props.onChange).catch(fail)}>Disable</button>
                ) : p.bundled ? (
                  <button onClick={() => api.enablePlugin(p.id).then(props.onChange).catch(fail)}>Enable</button>
                ) : (
                  !p.manifestError &&
                  (review?.id === p.id ? (
                    <span className="muted">Reviewing below</span>
                  ) : (
                    <button onClick={() => api.pluginFiles(p.id).then((files) => setReview({ id: p.id, files })).catch(fail)}>
                      Review & enable
                    </button>
                  ))
                )}
                {!p.bundled && <button onClick={() => props.onFile(`${p.dir}/plugin.json`)}>Edit</button>}
                {!p.bundled && (
                  <button
                    onClick={() =>
                      removeUnused("plugin", p.id, p.usedBy, "This deletes its folder.", () => api.removePlugin(p.id))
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
                  Enabling lets every docket that uses this plugin run its program on a timer. It runs as your user account. This is a review step, not a sandbox: an enabled plugin can do anything you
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
                .enablePlugin(review.id)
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

/** Settings → Plugins: every plugin, and the form to start one. */
export function PluginsSection({ onFile }: { onFile: (path: string) => void }) {
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [id, setId] = useState("");
  const form = useReveal<HTMLDivElement>(adding);
  const load = useCallback(
    () =>
      api.listPlugins().then((all) => {
        setPlugins(all);
        return all;
      }),
    [],
  );
  useEffect(() => {
    void load();
    const un = listen("dockets-changed", load);
    return () => void un.then((f) => f());
  }, [load]);
  const reload = () => {
    setError(null);
    void load();
  };
  const create = () => {
    setError(null);
    api
      .createPlugin(id)
      .then(load)
      .then((all) => {
        setAdding(false);
        const made = all.find((p) => p.id === id);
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
        A plugin brings items from a service, such as GitHub, into a docket. It runs only once you've reviewed and enabled it, and changing its files turns it off again.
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
      <PluginsTable plugins={plugins} onFile={onFile} onChange={reload} onError={setError} />
    </>
  );
}

const initialConfig = (fields: ConfigField[]) => Object.fromEntries(fields.map((f) => [f.key, f.default ?? ""]));

const missing = (fields: ConfigField[], config: Record<string, string>) => fields.some((f) => f.required && !(config[f.key] ?? "").trim());

/** A new docket's fields: pick an enabled plugin, name it anything, fill in the plugin's settings. */
export function NewFromPlugin(props: {
  title: string;
  plugins: PluginInfo[];
  namePlaceholder: string;
  /** Button label; defaults to "Create". */
  submitLabel?: string;
  onCreate: (title: string, plugin: string, config: Record<string, string>) => Promise<void>;
  onCancel: () => void;
}) {
  const enabled = props.plugins.filter((p) => p.enabled);
  const [plugin, setPlugin] = useState(enabled[0]?.id ?? "");
  const [name, setName] = useState("");
  const fields = enabled.find((p) => p.id === plugin)?.config ?? [];
  const [config, setConfig] = useState<Record<string, string>>(() => initialConfig(fields));
  const [busy, setBusy] = useState(false);
  const test = useTest();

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
        {plugin && <TestButton test={test} disabled={missing(fields, config)} plugin={plugin} config={config} />}
      </div>
      <PreviewResult test={test} config={config} />
    </div>
  );
}

function ConfigInput({ field: f, value, onChange }: { field: ConfigField; value: string; onChange: (v: string) => void }) {
  const label = `${f.label}${f.required ? "" : " (optional)"}`;
  const id = useId();
  const helpId = `${id}-help`;
  const described = f.help ? helpId : undefined;
  const help = f.help && (
    <span id={helpId} className="muted field-help">
      {f.help}
    </span>
  );
  if (f.type !== "choices" && f.presets.length) return <PresetInput field={f} label={label} id={id} help={help} described={described} value={value} onChange={onChange} />;
  if (f.type !== "choices") {
    // The help sits outside the label, so it isn't part of the field's name.
    return (
      <>
        <label htmlFor={id}>{label}</label>
        <span className="field">
          <input id={id} value={value} placeholder={f.placeholder} aria-describedby={described} onChange={(e) => onChange(e.target.value)} />
          {help}
        </span>
      </>
    );
  }
  if (!f.multiple) {
    return (
      <>
        <label htmlFor={id}>{label}</label>
        <span className="field">
          <select id={id} value={value} aria-describedby={described} onChange={(e) => onChange(e.target.value)}>
            {!f.required && <option value="">—</option>}
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          {help}
        </span>
      </>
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
      <div className="choices" role="group" aria-label={label} aria-describedby={described}>
        {f.options.map((o) => (
          <label key={o.value} className="check">
            <input type="checkbox" checked={picked.has(o.value)} onChange={() => toggle(o.value)} /> {o.label}
          </label>
        ))}
        {help}
      </div>
    </>
  );
}

/** The select's value for "Custom": not a value a preset can have. */
const CUSTOM = "\u0000custom";

/** A text field with presets: a select of them and "Custom". Only "Custom" shows the field, starting from
 * `customDefault` when you come from a preset. A value that's no preset opens as Custom. */
function PresetInput(props: {
  field: ConfigField;
  label: string;
  id: string;
  help: ReactNode;
  described: string | undefined;
  value: string;
  onChange: (v: string) => void;
}) {
  const { field: f, value, onChange } = props;
  const isPreset = f.presets.some((p) => p.value === value);
  // Kept apart from the value, so a custom query that happens to equal a preset stays editable.
  const [custom, setCustom] = useState(!isPreset);
  return (
    <>
      <label htmlFor={props.id}>{props.label}</label>
      <span className="field">
        <select
          id={props.id}
          value={custom ? CUSTOM : value}
          onChange={(e) => {
            const v = e.target.value;
            setCustom(v === CUSTOM);
            if (v !== CUSTOM) onChange(v);
            else if (isPreset) onChange(f.customDefault ?? value);
          }}
        >
          {f.presets.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
          <option value={CUSTOM}>Custom</option>
        </select>
        {custom && (
          <>
            <input aria-label={`Custom ${f.label.toLowerCase()}`} value={value} placeholder={f.placeholder} aria-describedby={props.described} onChange={(e) => onChange(e.target.value)} />
            {props.help}
          </>
        )}
      </span>
    </>
  );
}

/** A settings test: the settings it ran with (as JSON), and what came back. */
type TestRun = { for: string; busy: boolean; result?: SourcePreview; error?: string };
type Test = { run: TestRun | null; start: (plugin: string, config: Record<string, string>) => void };

/** Run a plugin's `list` with the form's settings (`api.previewSource`). Only the latest run counts. */
function useTest(): Test {
  const [run, setRun] = useState<TestRun | null>(null);
  const start = useCallback((plugin: string, config: Record<string, string>) => {
    const key = JSON.stringify(config);
    setRun({ for: key, busy: true });
    const done = (r: Partial<TestRun>) => setRun((cur) => (cur?.for === key ? { for: key, busy: false, ...r } : cur));
    api.previewSource(plugin, config).then(
      (result) => done({ result }),
      (e) => done({ error: message(e) }),
    );
  }, []);
  return { run, start };
}

/** Test: shows what a docket with these settings would bring in, before you create or save it. */
function TestButton(props: { test: Test; plugin: string; config: Record<string, string>; disabled: boolean }) {
  return (
    <button
      disabled={props.disabled || !!props.test.run?.busy}
      title="See the first few items these settings bring in"
      onClick={() => props.test.start(props.plugin, props.config)}
    >
      {props.test.run?.busy ? "Testing…" : "Test"}
    </button>
  );
}

/** The latest test's items or error, shown only while the settings are the ones it ran with. */
function PreviewResult({ test, config }: { test: Test; config: Record<string, string> }) {
  const run = test.run;
  if (!run || run.busy || run.for !== JSON.stringify(config)) return null;
  if (run.error) return <p className="error preview">{run.error}</p>;
  const r = run.result!;
  if (!r.items.length) return <p className="muted preview">No items match.</p>;
  return (
    <div className="preview" aria-label="Test results">
      <p className="muted">{r.total > r.items.length ? `First ${r.items.length} of ${r.total} items` : `${r.total} item${r.total === 1 ? "" : "s"}`}</p>
      <ul>
        {r.items.map((i) => (
          <li key={i.id}>
            {i.url ? (
              <a href={i.url} target="_blank" rel="noreferrer">
                {i.title}
              </a>
            ) : (
              i.title
            )}{" "}
            <span className="muted">{i.id}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Change a docket's name (`name`: what it's called now) and settings. `note` says what saving does. */
export function EditConfig(props: {
  title: string;
  name: string;
  fields: ConfigField[];
  config: Record<string, string>;
  /** The docket's plugin, when it's enabled: then the settings can be tested before saving. */
  plugin?: string;
  note?: string;
  /** `changed`: whether you changed any of the settings. */
  onSave: (name: string, config: Record<string, string>, changed: boolean) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(props.name);
  const [before] = useState<Record<string, string>>(() => ({ ...initialConfig(props.fields), ...props.config }));
  const [config, setConfig] = useState(before);
  const [busy, setBusy] = useState(false);
  const test = useTest();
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
        {props.plugin && <TestButton test={test} disabled={missing(props.fields, config)} plugin={props.plugin} config={config} />}
      </div>
      <PreviewResult test={test} config={config} />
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
            f?.presets.find((p) => p.value === v)?.label ??
            (f?.type === "choices"
              ? v
                  .split(",")
                  .map((x) => f.options.find((o) => o.value === x)?.label ?? x)
                  .join(", ")
              : v);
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
