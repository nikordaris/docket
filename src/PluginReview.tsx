import type { ReactNode } from "react";
import type { DocTab } from "./lib/api";

/** Every file in a plugin folder, with Enable / Cancel. Used for sources and workspace plugins. */
export function PluginReview(props: {
  title: string;
  intro: ReactNode;
  files: DocTab[];
  /** File shown expanded, e.g. the manifest. */
  openFile: string;
  onEnable: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="review">
      <h3>{props.title}</h3>
      {props.intro}
      {props.files.map((f) => (
        <details key={f.name} open={f.name === props.openFile}>
          <summary>{f.name}</summary>
          <pre>{f.content}</pre>
        </details>
      ))}
      <div className="review-actions">
        <button className="primary" onClick={props.onEnable}>
          Enable
        </button>
        <button onClick={props.onCancel}>Cancel</button>
      </div>
    </div>
  );
}
