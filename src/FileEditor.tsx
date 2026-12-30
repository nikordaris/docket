import { useEffect, useMemo, useRef, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { EditorView, keymap } from "@codemirror/view";
import { Prec, type Extension } from "@codemirror/state";
import { LanguageDescription } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { oneDark } from "@codemirror/theme-one-dark";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { baseName, rangeHeading, readOnlyReason, type FileTab } from "./lib/files";
import { capSelection, type Selection } from "./lib/selection";
import { useDark } from "./lib/theme";

/** One open file in CodeMirror: Cmd+S saves, selecting text sends a highlight to Claude. */
export function FileEditor(props: {
  tab: FileTab;
  /** Open with the cursor on this line (from 1), in view. */
  line?: number | null;
  onEdit: (content: string) => void;
  onSave: () => void;
  onReload: () => void;
  onKeep: () => void;
  onSelect: (s: Selection) => void;
}) {
  const { tab } = props;
  const view = useRef<EditorView | null>(null);
  const save = useRef(props.onSave);
  save.current = props.onSave;
  const [lang, setLang] = useState<Extension | null>(null);
  const isDark = useDark();

  // Language support is loaded on demand from the file name.
  useEffect(() => {
    setLang(null);
    const d = LanguageDescription.matchFilename(languages, baseName(tab.path));
    if (!d) return;
    let live = true;
    d.load().then((s) => live && setLang(s)).catch(() => {});
    return () => {
      live = false;
    };
  }, [tab.path]);

  const extensions = useMemo(() => {
    const ext: Extension[] = [
      Prec.highest(keymap.of([{ key: "Mod-s", preventDefault: true, run: () => (save.current(), true) }])),
      EditorView.lineWrapping,
    ];
    if (lang) ext.push(lang);
    return ext;
  }, [lang]);

  const sendSelection = () => {
    const v = view.current;
    if (!v) return;
    const r = v.state.selection.main;
    if (r.empty) return;
    const text = v.state.sliceDoc(r.from, r.to).trim();
    if (!text) return;
    const a = v.state.doc.lineAt(r.from).number;
    const b = v.state.doc.lineAt(r.to).number;
    props.onSelect({ doc: rangeHeading(tab.path, a, b), heading: null, text: capSelection(text) });
  };

  if (tab.problem) {
    const why = { binary: "This looks like a binary file.", large: "This file is over 2 MB.", missing: "This file can't be read (deleted or moved?)." }[tab.problem];
    return (
      <div className="file-problem">
        <p>{why}</p>
        {tab.problem !== "missing" && <button onClick={() => revealItemInDir(tab.path)}>Show in Finder</button>}
      </div>
    );
  }

  return (
    <div className="file-editor" onMouseUp={sendSelection} onKeyUp={(e) => e.shiftKey && sendSelection()}>
      {tab.diskChanged !== null && (
        <div className="disk-banner">
          Changed on disk.
          <button onClick={props.onReload}>Reload</button>
          <button onClick={props.onKeep}>Keep mine</button>
        </div>
      )}
      {tab.readOnly && <div className="disk-banner muted">{readOnlyReason(tab.path)}</div>}
      <CodeMirror
        value={tab.content}
        height="100%"
        theme={isDark ? oneDark : "light"}
        readOnly={tab.readOnly}
        editable={!tab.readOnly}
        extensions={extensions}
        onChange={props.onEdit}
        onCreateEditor={(v) => {
          view.current = v;
          if (!props.line) return;
          const at = v.state.doc.line(Math.min(props.line, v.state.doc.lines)).from;
          v.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: "center" }) });
        }}
        className="cm-host"
      />
    </div>
  );
}
