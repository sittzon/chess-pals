// The computer opponent: iterative-deepening alpha-beta with quiescence, a transposition table, MVV-LVA and killer
// move ordering, and piece-square tables. The friendly levels play weaker on purpose: a shallow search with noise
// added to each root move, and now and then a plain random move, so a young player can win and learn.
import { Chess, WHITE, BLACK, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, F, mFrom, mTo, mFlags, mPromo, from88 } from './chess.js';

// levels: depth limit, thinking time (ms), noise added to root scores (centipawns), chance of a random move
export const LEVELS = [
  { id: 'chick', depth: 1, time: 300, noise: 220, blunder: 0.3 },
  { id: 'bunny', depth: 2, time: 500, noise: 110, blunder: 0.12 },
  { id: 'fox', depth: 3, time: 900, noise: 40, blunder: 0.03 },
  { id: 'owl', depth: 5, time: 1500, noise: 8, blunder: 0 },
  { id: 'dragon', depth: 64, time: 2600, noise: 0, blunder: 0 },
];

const VAL = [0, 100, 320, 330, 500, 900, 0];
const MATE = 100000, INF = MATE + 1000;

// Simplified evaluation tables (Michniewski), written from White's side with a8 first; flipped for Black
const PST_SRC = {
  [PAWN]: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  [KNIGHT]: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  [BISHOP]: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  [ROOK]: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  [QUEEN]: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  [KING]: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
  END_KING: [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50],
};
// PST[piece][sq88]: the bonus for that piece (with its colour) on that square
const PST = [];
for (let p = 0; p < 16; p++) PST.push(new Int16Array(128));
const END_K = [new Int16Array(128), new Int16Array(128)];
for (let s = 0; s < 128; s++) {
  if (s & 0x88) continue;
  const r = s >> 4, f = s & 7, wi = (7 - r) * 8 + f, bi = r * 8 + f;
  for (let t = PAWN; t <= KING; t++) { PST[t | WHITE][s] = PST_SRC[t][wi]; PST[t | BLACK][s] = PST_SRC[t][bi]; }
  END_K[0][s] = PST_SRC.END_KING[wi]; END_K[1][s] = PST_SRC.END_KING[bi];
}

// from the side to move's point of view
export function evaluate(g) {
  const b = g.b;
  let score = 0, material = 0, bishops = [0, 0];
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) { s += 7; continue; }
    const p = b[s];
    if (!p) continue;
    const t = p & 7, sign = p & 8 ? -1 : 1;
    if (t !== KING) { score += sign * (VAL[t] + PST[p][s]); if (t !== PAWN) material += VAL[t]; }
    if (t === BISHOP) bishops[p >> 3]++;
  }
  const endgame = material <= 1300;
  const wk = g.kings[0], bk = g.kings[1];
  score += endgame ? END_K[0][wk] - END_K[1][bk] : PST[KING | WHITE][wk] - PST[KING | BLACK][bk];
  if (bishops[0] >= 2) score += 30;
  if (bishops[1] >= 2) score -= 30;
  return g.turn === WHITE ? score : -score;
}

export class Searcher {
  constructor() { this.tt = new Map(); this.killers = []; this.history = new Int32Array(128 * 128); }

  // returns { move (integer), score, depth, nodes }
  search(g, { depth = 4, time = 1000, noise = 0, blunder = 0, rng = Math.random } = {}) {
    this.g = g; this.nodes = 0; this.stop = false;
    const start = performance.now();
    this.deadline = start + time;
    this.killers = []; this.history.fill(0);
    if (this.tt.size > 400000) this.tt.clear();
    const root = g.legalInts();
    if (!root.length) return { move: 0, score: 0, depth: 0, nodes: 0 };
    if (root.length === 1) return { move: root[0], score: 0, depth: 0, nodes: 0 };
    if (blunder && rng() < blunder) return { move: root[Math.floor(rng() * root.length)], score: 0, depth: 0, nodes: 0 };
    const jitter = new Map(root.map((m) => [m, noise ? Math.round((rng() * 2 - 1) * noise) : 0]));
    let best = root[0], bestScore = -INF, reached = 0;
    let order = root.slice();
    for (let d = 1; d <= depth; d++) {
      let alpha = -INF, iterBest = 0, iterScore = -INF;
      const scored = [];
      for (const m of order) {
        g.make(m);
        const s = -this.negamax(d - 1, -INF, -alpha + (noise ? noise * 2 : 0), 1) + jitter.get(m);
        g.unmake();
        if (this.stop) break;
        scored.push([m, s]);
        if (s > iterScore) { iterScore = s; iterBest = m; }
        if (s > alpha) alpha = s;
      }
      if (this.stop && d > 1) break;   // an unfinished iteration: keep the last whole one
      if (iterBest) { best = iterBest; bestScore = iterScore; reached = d; }
      scored.sort((a, b) => b[1] - a[1]);
      order = scored.map((x) => x[0]).concat(order.filter((m) => !scored.some((x) => x[0] === m)));
      if (Math.abs(bestScore) > MATE - 100) break;   // a found mate needs no deeper look
      if (performance.now() + (performance.now() - start) * 2 > this.deadline) break;   // the next iteration would most likely not finish
    }
    return { move: best, score: bestScore, depth: reached, nodes: this.nodes };
  }

  timeUp() {
    if ((++this.nodes & 2047) === 0 && performance.now() > this.deadline) this.stop = true;
    return this.stop;
  }

  orderMoves(moves, ttMove, ply) {
    const b = this.g.b, k = this.killers[ply] || [];
    const keyed = moves.map((m) => {
      let s;
      if (m === ttMove) s = 1e9;
      else if (mFlags(m) & F.CAPTURE) s = 1e8 + VAL[b[mTo(m)] & 7 || PAWN] * 10 - VAL[b[mFrom(m)] & 7];
      else if (mPromo(m)) s = 9e7 + VAL[mPromo(m)];
      else if (m === k[0]) s = 8e7;
      else if (m === k[1]) s = 7e7;
      else s = this.history[mFrom(m) * 128 + mTo(m)];
      return [s, m];
    });
    keyed.sort((a, b2) => b2[0] - a[0]);
    return keyed.map((x) => x[1]);
  }

  negamax(depth, alpha, beta, ply) {
    const g = this.g;
    if (this.timeUp()) return 0;
    if (g.half >= 100 || g.repetitions() >= 2) return 0;
    const inCheck = g.inCheck();
    if (inCheck) depth++;   // check extension
    if (depth <= 0) return this.quiesce(alpha, beta, ply);
    const key = g.key(), hit = this.tt.get(key), a0 = alpha;
    if (hit && hit.depth >= depth) {
      if (hit.flag === 0) return hit.score;
      if (hit.flag === 1 && hit.score >= beta) return hit.score;
      if (hit.flag === 2 && hit.score <= alpha) return hit.score;
    }
    // null move pruning: if passing still beats beta, this line is good enough to cut
    if (!inCheck && depth >= 3 && ply > 0 && this.hasPieces()) {
      g.makeNull();
      const s = -this.negamax(depth - 3, -beta, -beta + 1, ply + 1);
      g.unmakeNull();
      if (this.stop) return 0;
      if (s >= beta) return beta;
    }
    const moves = this.orderMoves(g.gen(), hit?.move || 0, ply);
    let best = -INF, bestMove = 0, legal = 0;
    for (const m of moves) {
      if (!g.make(m)) continue;
      legal++;
      const s = -this.negamax(depth - 1, -beta, -alpha, ply + 1);
      g.unmake();
      if (this.stop) return 0;
      if (s > best) { best = s; bestMove = m; }
      if (s > alpha) alpha = s;
      if (alpha >= beta) {
        if (!(mFlags(m) & F.CAPTURE)) {
          const k = this.killers[ply] || (this.killers[ply] = [0, 0]);
          if (k[0] !== m) { k[1] = k[0]; k[0] = m; }
          this.history[mFrom(m) * 128 + mTo(m)] += depth * depth;
        }
        break;
      }
    }
    if (!legal) return inCheck ? -MATE + ply : 0;
    this.tt.set(key, { depth, score: best, flag: best <= a0 ? 2 : best >= beta ? 1 : 0, move: bestMove });
    return best;
  }

  hasPieces() {
    const b = this.g.b, us = this.g.turn;
    for (let s = 0; s < 128; s++) { if (s & 0x88) { s += 7; continue; } const p = b[s]; if (p && (p & 8) === us && (p & 7) !== PAWN && (p & 7) !== KING) return true; }
    return false;
  }

  quiesce(alpha, beta, ply) {
    const g = this.g;
    if (this.timeUp()) return 0;
    const stand = evaluate(g);
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    if (ply > 40) return stand;
    const moves = this.orderMoves(g.gen([], true), 0, ply);
    for (const m of moves) {
      if (!g.make(m)) continue;
      const s = -this.quiesce(-beta, -alpha, ply + 1);
      g.unmake();
      if (this.stop) return 0;
      if (s >= beta) return s;
      if (s > alpha) alpha = s;
    }
    return alpha;
  }
}

// The search settings for a strength between 0 (the chick) and LEVELS.length - 1 (the dragon). A fraction lies between
// two levels (the adaptive opponent moves in small steps): depth and time from the nearer one, noise and blunders
// blended, so each step is a little stronger than the one before.
export function levelParams(strength) {
  const x = Math.max(0, Math.min(LEVELS.length - 1, Number(strength) || 0)), i = Math.floor(x), f = x - i;
  const a = LEVELS[i], b = LEVELS[Math.min(LEVELS.length - 1, i + 1)], near = f < 0.5 ? a : b;
  const mix = (k) => a[k] + (b[k] - a[k]) * f;
  return { depth: near.depth, time: Math.round(mix('time')), noise: mix('noise'), blunder: mix('blunder') };
}

// one move for a position: { from, to, promo } in 0..63 squares, or null when there is none
export function think(fen, history, strength, rng = Math.random) {
  const g = new Chess(fen);
  for (const m of history) g.move(m);
  const lv = levelParams(strength);
  const r = new Searcher().search(g, { ...lv, rng });
  if (!r.move) return null;
  const pr = mPromo(r.move);
  return { from: from88(mFrom(r.move)), to: from88(mTo(r.move)), promo: pr ? ' pnbrqk'[pr] : null, score: r.score, depth: r.depth, nodes: r.nodes };
}
