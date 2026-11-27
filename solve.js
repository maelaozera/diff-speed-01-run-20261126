// solve.js — a faster drop-in for makefun-diff 1.0.0.
//
// The rule, as the competition states it and the reference's header spells it
// out: a text is cut into lines after every '\n' (a '\r' is part of its line,
// and a last line with no '\n' is a line too); two lines are equal only when
// they are the same code units, newline or its absence included. The lines
// both texts share at their start are kept, then the lines both share at
// their end, of the lines left. Between them Myers's greedy search runs from
// the first lines: for d = 0, 1, 2, ... edits and each diagonal k = x - y from
// -d to d in steps of 2, the furthest point a path of d edits reaches on k is
// either one old line past the furthest (d-1)-point on diagonal k - 1 (a
// deletion) or one new line past the furthest (d-1)-point on diagonal k + 1
// (an insertion), whichever lies further into the old text, and the deletion
// when both reach the same point; a move past the end of either text is no
// candidate, no edge diagonal is pruned, and from that point the path follows
// every run of lines equal in both as far as it goes. The first path to reach
// the ends of both texts is the script. The patch is a header line
// "makefun-diff/1 old=N new=M hunks=H deleted=D inserted=I", then each hunk:
// "@ os ol ns nl" and one line per line it covers, '=' for a kept line, '-'
// for a deleted one, '+' for an inserted one; each run of changes lists its
// deletions before its insertions and shows up to 3 kept lines before and
// after it, and two runs at most 6 kept lines apart share a hunk. A line that
// ends its text with no newline is written with one and followed by a line
// '%'. Identical texts are the first line alone.
//
// This module returns exactly that patch, but computes the edit script with
// the search's furthest points kept in flat typed arrays, indexed by line
// ids, instead of the reference's linked path objects and string lines. The
// search, the tie-break and the backtrack below follow the rule above step
// for step, so the script — and therefore the patch — is the same one.

/** The op of a kept, a deleted and an inserted line, as runs record them. */
const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/** The kept lines a hunk shows before and after each change run. */
const CONTEXT = 3;

/** A text's lines, each with its "\n" (the last one without, when the text does not end in one). */
function tokenize(text) {
  const parts = text.split('\n');
  const lines = [];
  const last = parts.length - 1;
  for (let i = 0; i < last; i++) lines.push(`${parts[i]}\n`);
  if (parts[last] !== '') lines.push(parts[last]);
  return lines;
}

/** Both texts' lines as integer ids, one id per distinct line (the two texts share the id space). */
function intern(aLines, bLines) {
  const idOf = new Map();
  const A = new Int32Array(aLines.length);
  const B = new Int32Array(bLines.length);
  for (let i = 0; i < aLines.length; i++) {
    const s = aLines[i];
    let id = idOf.get(s);
    if (id === undefined) {
      id = idOf.size;
      idOf.set(s, id);
    }
    A[i] = id;
  }
  for (let i = 0; i < bLines.length; i++) {
    const s = bLines[i];
    let id = idOf.get(s);
    if (id === undefined) {
      id = idOf.size;
      idOf.set(s, id);
    }
    B[i] = id;
  }
  return { A, B };
}

/**
 * The edit script's runs for the middle of the two texts: A[a0 .. a0+N) into
 * B[b0 .. b0+M), as [{ kind, count }] in order. Myers's greedy search, with
 * the furthest point of every (d, k) kept in one flat array V: the slice for
 * depth d starts at d*(d+1)/2 and holds d+1 entries, one per diagonal k =
 * -d, -d+2, ..., d, at index (k+d)/2; an entry holds x+1, the old lines its
 * path consumed plus one, and 0 when no path of d edits reaches that
 * diagonal. The search stops at the first (d, k) whose snake reaches both
 * ends, and the script is read back from V.
 */
function myersRuns(A, B, a0, b0, N, M) {
  const base = (d) => (d * (d + 1)) / 2;
  let cap = 2048;
  let V = new Int32Array(((cap + 1) * (cap + 2)) / 2);

  // d = 0: the snake from the first lines.
  let x = 0;
  while (x < N && x < M && A[a0 + x] === B[b0 + x]) x++;
  V[0] = x + 1;
  if (x === N && x === M) return [];

  let D = -1;
  let Kend = 0;
  for (let d = 1; d <= N + M; d++) {
    if (d > cap) {
      const ncap = cap * 2;
      const grown = new Int32Array(((ncap + 1) * (ncap + 2)) / 2);
      grown.set(V);
      V = grown;
      cap = ncap;
    }
    const bP = base(d - 1);
    const bC = base(d);

    // k = -d: an insertion only, from diagonal k + 1.
    {
      const s = V[bP];
      const x0 = s !== 0 && s - 1 + d <= M ? s - 1 : -1;
      if (x0 >= 0) {
        let xx = x0;
        let y = x0 + d;
        while (xx < N && y < M && A[a0 + xx] === B[b0 + y]) {
          xx++;
          y++;
        }
        V[bC] = xx + 1;
        if (xx === N && y === M) {
          D = d;
          Kend = -d;
        }
      } else {
        V[bC] = 0;
      }
    }

    // k = -d + 2 .. d - 2: a deletion or an insertion, the deletion on a tie.
    for (let j = 1; j < d && D < 0; j++) {
      const k = (j << 1) - d;
      const sD = V[bP + j - 1];
      const sI = V[bP + j];
      const xD = sD !== 0 && sD <= N ? sD : -1;
      const xI = sI !== 0 && sI - 1 - k <= M ? sI - 1 : -1;
      const x0 = xD >= xI ? xD : xI;
      if (x0 < 0) {
        V[bC + j] = 0;
        continue;
      }
      let xx = x0;
      let y = x0 - k;
      while (xx < N && y < M && A[a0 + xx] === B[b0 + y]) {
        xx++;
        y++;
      }
      V[bC + j] = xx + 1;
      if (xx === N && y === M) {
        D = d;
        Kend = k;
      }
    }
    if (D >= 0) break;

    // k = d: a deletion only, from diagonal k - 1.
    {
      const s = V[bP + d - 1];
      const x0 = s !== 0 && s <= N ? s : -1;
      if (x0 >= 0) {
        let xx = x0;
        let y = x0 - d;
        while (xx < N && y < M && A[a0 + xx] === B[b0 + y]) {
          xx++;
          y++;
        }
        V[bC + d] = xx + 1;
        if (xx === N && y === M) {
          D = d;
          Kend = d;
        }
      } else {
        V[bC + d] = 0;
      }
    }
    if (D >= 0) break;
  }
  if (D < 0) throw new Error('diff: the search ended without reaching both ends');

  // The script, read back from the furthest points: from (D, Kend) the
  // choice at each (d, k) is recomputed from V[d - 1] by the same rule the
  // search used, the snake above it is the kept lines, and one edit step
  // follows; the runs are collected backwards, then turned round.
  const rev = [];
  const addRev = (kind, count) => {
    if (count <= 0) return;
    const last = rev[rev.length - 1];
    if (last !== undefined && last.kind === kind) last.count += count;
    else rev.push({ kind, count });
  };
  let cx = V[base(D) + ((Kend + D) >> 1)] - 1;
  let ck = Kend;
  for (let d = D; d >= 1; d--) {
    const bP = base(d - 1);
    const j = (ck + d) >> 1;
    const sD = j > 0 ? V[bP + j - 1] : 0;
    const sI = j < d ? V[bP + j] : 0;
    const xD = sD !== 0 && sD <= N ? sD : -1;
    const xI = sI !== 0 && sI - 1 - ck <= M ? sI - 1 : -1;
    let x0;
    let isDel;
    if (xD >= xI) {
      x0 = xD;
      isDel = true;
    } else {
      x0 = xI;
      isDel = false;
    }
    addRev(KEEP, cx - x0);
    if (isDel) {
      addRev(DELETE, 1);
      cx = x0 - 1;
      ck = ck - 1;
    } else {
      addRev(INSERT, 1);
      cx = x0;
      ck = ck + 1;
    }
  }
  addRev(KEEP, cx);
  rev.reverse();
  return rev;
}

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(op, line) {
  return line.endsWith('\n') ? `${op}${line}` : `${op}${line}\n%\n`;
}

/** The patch of the two texts' lines, from the script's runs in order. */
function render(aLines, bLines, runs) {
  const n = aLines.length;
  const m = bLines.length;

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DELETE) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', aLines[at]));
      for (let i = 0; i < c.dels; i++) out.push(written('-', aLines[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written('+', bLines[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', aLines[at]));
  }
  return out.join('');
}

/** makefun-diff 1.0.0's answer for one case's input: its patch of { old, new }, as one string. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const aLines = tokenize(input.old);
  const bLines = tokenize(input.new);
  const { A, B } = intern(aLines, bLines);
  const n = A.length;
  const m = B.length;

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && A[prefix] === B[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && A[n - 1 - suffix] === B[m - 1 - suffix]) suffix++;
  const N = n - prefix - suffix;
  const M = m - prefix - suffix;

  let mid;
  if (N === 0 && M === 0) mid = [];
  else if (N === 0) mid = [{ kind: INSERT, count: M }];
  else if (M === 0) mid = [{ kind: DELETE, count: N }];
  else mid = myersRuns(A, B, prefix, prefix, N, M);

  const runs = [];
  if (prefix > 0) runs.push({ kind: KEEP, count: prefix });
  runs.push(...mid);
  if (suffix > 0) runs.push({ kind: KEEP, count: suffix });
  return render(aLines, bLines, runs);
}
