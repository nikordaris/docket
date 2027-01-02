// The queue's board layout: when the docket panel is wide enough, each workspace's items show as
// cards in one column per Docket status (`BOARD_STATUSES`, left to right), instead of the grouped
// list. The columns are Docket's statuses, never the source's state. Declined, the archive, has no
// column: it would fill up, so you decline an item from its status pick and declined items show
// only in the list. This module holds the pure parts: when the board shows, how items fall into
// columns, and what a drop means. `Board.tsx` draws it.

import { STATUSES, type Item, type Status } from "./api";
import { sortItems } from "./queueFilter";

/** The board's columns: `STATUSES` in process order, without the archive. */
export const BOARD_STATUSES: Status[] = STATUSES.filter((s) => s !== "declined");

/** The narrowest a column gets. */
export const BOARD_COLUMN_MIN = 170;
/** The space between columns, and the padding at each side of the board. */
export const BOARD_GAP = 6;
export const BOARD_PAD = 8;
/** The docket panel's width from which it shows the board: every column at its minimum. */
export const BOARD_MIN_WIDTH = BOARD_STATUSES.length * BOARD_COLUMN_MIN + (BOARD_STATUSES.length - 1) * BOARD_GAP + 2 * BOARD_PAD;

/** Whether a docket panel `width` px wide shows the board rather than the list. */
export const isBoard = (width: number) => width >= BOARD_MIN_WIDTH;

/** `items` in one column per board status, in order, each newest first (the list's order). Every
 * column is there, even an empty one; declined items, which have none, are left out. `moved`
 * overrides an item's status (a drop not yet reflected in `items`). */
export function columns(items: Item[], moved: Record<string, Status> = {}): [Status, Item[]][] {
  const sorted = sortItems(items);
  return BOARD_STATUSES.map((s) => [s, sorted.filter((i) => (moved[i.slug] ?? i.status) === s)]);
}

/** Where a card was dragged from or dropped on: its lane (a workspace) and its column. */
export interface Spot {
  lane: string;
  status: Status;
}

/** The status a drop sets, or null when it changes nothing: dropped outside, on another lane (a
 * drop changes the status, never the docket), or on its own column. */
export function dropStatus(from: Spot, to: Spot | null | undefined): Status | null {
  if (!to || to.lane !== from.lane || to.status === from.status) return null;
  return to.status;
}
