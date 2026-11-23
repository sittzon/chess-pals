// The "Learn to play" lessons: one per piece. The child moves one white piece around the board to collect every
// star; other pieces only show what blocks (own pieces) or what can be taken (black ones). Squares are 0..63 (a1 = 0).
// No rules engine here on purpose: there is no other side to move and no king to protect, just how one piece moves.

// pieces: { square: 'wp' | 'bp' | ... }; piece: the square of the piece being taught
export const LESSONS = [
  { id: 'r', piece: 0, pieces: { 0: 'wr' }, stars: [40, 45, 13, 10] },
  { id: 'b', piece: 2, pieces: { 2: 'wb' }, stars: [20, 38, 59, 32] },
  { id: 'q', piece: 3, pieces: { 3: 'wq' }, stars: [35, 62, 14, 49] },
  { id: 'k', piece: 4, pieces: { 4: 'wk' }, stars: [13, 22, 29, 28] },
  { id: 'n', piece: 6, pieces: { 6: 'wn', 13: 'wp', 14: 'wp', 15: 'wp' }, stars: [21, 36, 26, 41] },
  { id: 'p', piece: 12, pieces: { 12: 'wp', 35: 'bp' }, stars: [28, 35, 43, 59] },
];

const DIRS = {
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  n: [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]],
};
DIRS.q = DIRS.k = [...DIRS.r, ...DIRS.b];

// where the piece on sq can go: [{ to, captured }] (captured: the type taken, or null)
export function lessonTargets(pieces, sq) {
  const me = pieces[sq];
  if (!me) return [];
  const type = me[1], f = sq & 7, r = sq >> 3, out = [];
  const at = (ff, rr) => (ff < 0 || ff > 7 || rr < 0 || rr > 7 ? undefined : pieces[rr * 8 + ff] || null);
  const push = (ff, rr) => { const p = pieces[rr * 8 + ff]; out.push({ to: rr * 8 + ff, captured: p ? p[1] : null }); };
  if (type === 'p') {
    if (at(f, r + 1) === null) {
      push(f, r + 1);
      if (r === 1 && at(f, r + 2) === null) push(f, r + 2);
    }
    for (const df of [-1, 1]) { const p = at(f + df, r + 1); if (p && p[0] === 'b') push(f + df, r + 1); }
    return out;
  }
  const slide = type === 'r' || type === 'b' || type === 'q';
  for (const [df, dr] of DIRS[type]) {
    let ff = f + df, rr = r + dr;
    while (at(ff, rr) !== undefined) {
      const p = at(ff, rr);
      if (p) { if (p[0] === 'b') push(ff, rr); break; }
      push(ff, rr);
      if (!slide) break;
      ff += df; rr += dr;
    }
  }
  return out;
}

// play from -> to: the new pieces map (a pawn reaching the far side becomes a queen), and what it was
export function lessonMove(pieces, from, to) {
  const next = { ...pieces }, me = next[from], captured = next[to] ? next[to][1] : null;
  delete next[from];
  const promo = me === 'wp' && to >> 3 === 7 ? 'q' : null;
  next[to] = promo ? 'wq' : me;
  return { pieces: next, move: { from, to, piece: me[1], color: 'w', captured, promo, castle: null, ep: false } };
}

// can the remaining stars still all be reached? (a pawn that has walked past a star cannot)
export function lessonStuck(pieces, sq, stars) {
  const me = pieces[sq];
  if (!stars.length) return false;
  if (!lessonTargets(pieces, sq).length) return true;
  if (me !== 'wp') return false;
  const f = sq & 7, r = sq >> 3;
  return stars.some((s) => (s >> 3) <= r || Math.abs((s & 7) - f) > (s >> 3) - r);
}
