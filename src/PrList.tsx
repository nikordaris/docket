import { useEffect, useRef, useState } from "react";
import { CHECKS_TEXT, prStatus, stackDepths, type PrInfo } from "./lib/prs";

/** A PR's status chip and CI dot. */
export function PrChip({ pr }: { pr: PrInfo }) {
  const s = prStatus(pr);
  return (
    <>
      <span className={`badge pr-state ${s.kind}`}>{s.label}</span>
      {pr.checks && <span className={`ci ${pr.checks}`} title={CHECKS_TEXT[pr.checks]} aria-label={CHECKS_TEXT[pr.checks]} />}
    </>
  );
}

/** One row per PR: number, branch, author and status, indented by how deep it sits in its stack. */
export function PrRows({ prs, selected, onPick, label = "Pull requests" }: { prs: PrInfo[]; selected: number | null; onPick: (n: number) => void; label?: string }) {
  const depth = stackDepths(prs);
  return (
    <ul className="pr-rows" role="listbox" aria-label={label}>
      {prs.map((p) => (
        <li
          key={p.number}
          role="option"
          aria-selected={p.number === selected}
          className={p.number === selected ? "sel" : ""}
          style={{ paddingLeft: 8 + 14 * (depth.get(p.number) ?? 0) }}
          title={`#${p.number} ${p.title}\n${p.branch} → ${p.base}`}
          onClick={(e) => {
            e.stopPropagation();
            onPick(p.number);
          }}
        >
          {(depth.get(p.number) ?? 0) > 0 && <span className="stack-arm" aria-hidden>└</span>}
          <span className="pr-num">#{p.number}</span>
          <span className="pr-branch">{p.branch}</span>
          <span className="pr-author">{p.role === "author" ? "you" : `@${p.author}`}</span>
          <PrChip pr={p} />
        </li>
      ))}
    </ul>
  );
}

/** The item tab's PR switcher: the selected PR, and a list of all of them to pick another. */
export function BranchSwitcher({ prs, selected, onPick }: { prs: PrInfo[]; selected: PrInfo | null; onPick: (n: number) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  if (!selected) return null;
  const many = prs.length > 1;
  return (
    <div className="branch-switcher" ref={ref}>
      <button
        className="branch-current"
        onClick={() => many && setOpen(!open)}
        disabled={!many}
        aria-haspopup={many ? "listbox" : undefined}
        aria-expanded={many ? open : undefined}
        title={many ? `${prs.length} pull requests: pick one to show` : `${selected.branch} → ${selected.base}`}
      >
        <span className="pr-num">#{selected.number}</span>
        <span className="pr-branch">{selected.branch}</span>
        <PrChip pr={selected} />
        {many && <span className="muted">· {prs.length} PRs ▾</span>}
      </button>
      {open && (
        <div className="branch-menu">
          <PrRows
            label="Show pull request"
            prs={prs}
            selected={selected.number}
            onPick={(n) => {
              onPick(n);
              setOpen(false);
            }}
          />
        </div>
      )}
    </div>
  );
}
