// The queue's board layout (`lib/board.ts`): one column per Docket status but declined, left to
// right in process order (`BOARD_STATUSES`), with a swimlane per workspace. `Queue` decides the lanes, their headers, filters
// and card content, so a card shows exactly what a list row does; this draws the columns and does
// the dragging.
//
// - Column headers stick at the top with the count of cards in unfolded lanes. Each lane's cells
//   scroll on their own; a lone unfolded lane fills the panel.
// - A status the lane's filter hides still has an (empty) cell, as a drop target.
// - Declined has no column: it's the archive, and would fill up. A card's status pick declines it.
// - Dragging a card (@dnd-kit/core, pointer and keyboard) to another column of its own lane sets
//   its status through `onMove`, the status pick's path. Cards don't move between lanes: a drop
//   changes the status, never the docket. The card shows in its new column until `items` catch up,
//   and goes back if `onMove` fails. Nothing else moves cards.
// - Cards keep the list's order, newest updated first; there's no ordering by hand.

import { useEffect, useState, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { STATUS_LABEL, type Item, type Status } from "./lib/api";
import { BOARD_COLUMN_MIN, BOARD_GAP, BOARD_PAD, BOARD_STATUSES, columns, dropStatus, type Spot } from "./lib/board";

/** One swimlane: a workspace (or the no-docket group). */
export interface Lane {
  key: string;
  label: string;
  /** Its header (and filters), as the list shows them. */
  head: ReactNode;
  folded: boolean;
  /** The items its filter lets through. */
  items: Item[];
  /** The statuses its filter lets through; the others' cells say the filter hides them. */
  shown: Status[];
  /** Shown instead of the cells, e.g. when a workspace has no dockets yet. */
  empty?: ReactNode;
}

// The pointer picks the column under it; the keyboard sensor has no pointer, so fall back to overlap.
const collide: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : rectIntersection(args);
};

const spotId = (s: Spot) => `${s.lane}\u0000${s.status}`;

export function Board({
  lanes,
  selected,
  onSelect,
  onMove,
  card,
}: {
  lanes: Lane[];
  selected: string | null;
  onSelect: (slug: string) => void;
  /** Set an item's status (the status pick's path). */
  onMove: (slug: string, status: Status) => Promise<void> | void;
  /** A card's content, the same as a list row's. */
  card: (item: Item) => ReactNode;
}) {
  /** Drops not yet in `items`, by slug. */
  const [moved, setMoved] = useState<Record<string, Status>>({});
  const [dragging, setDragging] = useState<Item | null>(null);
  const all = lanes.flatMap((l) => l.items);
  // A drop is done once the item has its new status (or is gone).
  useEffect(() => {
    setMoved((m) => {
      const left = Object.entries(m).filter(([slug, s]) => all.some((i) => i.slug === slug && i.status !== s));
      return left.length === Object.keys(m).length ? m : Object.fromEntries(left);
    });
  }, [lanes]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor));
  const grid = { gridTemplateColumns: `repeat(${BOARD_STATUSES.length}, minmax(${BOARD_COLUMN_MIN}px, 1fr))`, columnGap: BOARD_GAP, paddingInline: BOARD_PAD };
  const open = lanes.filter((l) => !l.folded);
  const counts = Object.fromEntries(BOARD_STATUSES.map((s) => [s, open.reduce((n, l) => n + l.items.filter((i) => (moved[i.slug] ?? i.status) === s).length, 0)]));

  const onDragStart = (e: DragStartEvent) => setDragging(all.find((i) => i.slug === e.active.id) ?? null);
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const from = e.active.data.current as Spot | undefined;
    const to = from && dropStatus(from, e.over?.data.current as Spot | undefined);
    if (!to) return;
    const slug = String(e.active.id);
    setMoved((m) => ({ ...m, [slug]: to }));
    Promise.resolve(onMove(slug, to)).catch(() =>
      setMoved((m) => {
        const { [slug]: _, ...rest } = m;
        return rest;
      }),
    );
  };

  return (
    <DndContext sensors={sensors} collisionDetection={collide} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
      <div className="board">
        <div className="board-head" style={grid} role="row">
          {BOARD_STATUSES.map((s) => (
            <div key={s} className={`board-col-head ${s}`} role="columnheader" aria-label={`${STATUS_LABEL[s]} (${counts[s]})`}>
              <span className="title">{STATUS_LABEL[s]}</span>
              <span className="when">{counts[s]}</span>
            </div>
          ))}
        </div>
        <div className="board-lanes">
          {lanes.map((l) => (
            <section key={l.key} className={`lane ${open.length === 1 && !l.folded ? "fill" : ""}`} aria-label={`Lane ${l.label}`}>
              {l.head}
              {!l.folded &&
                (l.empty ?? (
                  <div className="lane-cells" style={grid}>
                    {columns(l.items, moved).map(([s, list]) => (
                      <Cell key={s} spot={{ lane: l.key, status: s }} hidden={!l.shown.includes(s)}>
                        {list.map((i) => (
                          <Card key={i.slug} item={i} lane={l.key} status={s} selected={i.slug === selected} onSelect={onSelect}>
                            {card(i)}
                          </Card>
                        ))}
                      </Cell>
                    ))}
                  </div>
                ))}
            </section>
          ))}
        </div>
      </div>
      <DragOverlay dropAnimation={null}>{dragging && <div className={`board-card dragging ${dragging.status}`}>{card(dragging)}</div>}</DragOverlay>
    </DndContext>
  );
}

/** One lane's column: a drop target that scrolls on its own. */
function Cell({ spot, hidden, children }: { spot: Spot; hidden: boolean; children: ReactNode[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: spotId(spot), data: spot });
  const label = STATUS_LABEL[spot.status];
  return (
    <ul ref={setNodeRef} className={`board-cell ${spot.status} ${isOver ? "over" : ""}`} aria-label={`${label} items`}>
      {children}
      {children.length === 0 && hidden && <li className="board-hint">Hidden by the filter. Drop here to set {label.toLowerCase()}.</li>}
    </ul>
  );
}

/** A draggable card. A click selects it, as a row's does. */
function Card({ item, lane, status, selected, onSelect, children }: { item: Item; lane: string; status: Status; selected: boolean; onSelect: (slug: string) => void; children: ReactNode }) {
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: item.slug, data: { lane, status } satisfies Spot });
  return (
    <li
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      aria-roledescription="card"
      className={`board-card ${item.status} ${selected ? "sel" : ""} ${isDragging ? "lifted" : ""}`}
      onClick={() => onSelect(item.slug)}
    >
      {children}
    </li>
  );
}
