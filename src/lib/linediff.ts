/** Past this many cells the LCS table is skipped and the whole differing middle counts as changed. */
const MAX_CELLS = 4_000_000;

/**
 * The lines of `now` (0-based) that are new or changed since `before`: lines not in a longest common
 * subsequence of the two. Deleted lines leave no mark (there's nothing left to highlight).
 */
export function changedLines(before: string, now: string): Set<number> {
  const a = before === "" ? [] : before.split("\n");
  const b = now.split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const out = new Set<number>();
  const n = endA - start;
  const m = endB - start;
  if (m === 0) return out;
  if (n === 0 || n * m > MAX_CELLS) {
    for (let j = start; j < endB; j++) out.add(j);
    return out;
  }
  // lcs[i][j]: the LCS length of a[start+i..endA) and b[start+j..endB).
  const lcs = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = a[start + i] === b[start + j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (j < m) {
    if (i < n && a[start + i] === b[start + j]) {
      i++;
      j++;
    } else if (i < n && lcs[i + 1][j] >= lcs[i][j + 1]) {
      i++;
    } else {
      out.add(start + j);
      j++;
    }
  }
  return out;
}
