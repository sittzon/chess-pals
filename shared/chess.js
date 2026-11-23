// The rules of chess, shared by the server (it referees online games), the browser (the board, hints, local games)
// and the computer opponent (shared/ai.js searches with the same move generator).
//
// Inside, the board is 0x88 (sq = rank * 16 + file, rank 0 is White's back rank) and a move is one integer, so the
// search can make and unmake millions of them. Outside, squares are 0..63 (rank * 8 + file, a1 = 0, h8 = 63) and
// moves are small objects: { from, to, piece, color, captured, promo, castle, ep, san }.
//
// No dependencies; identical in Node and the browser.

export const WHITE = 0, BLACK = 8;
export const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const CHARS = ' pnbrqk';
export const F = { CAPTURE: 1, EP: 2, CASTLE: 4, DOUBLE: 8, PROMO: 16 };
const WK = 1, WQ = 2, BK = 4, BQ = 8;

const N_OFF = [33, 31, 18, 14, -33, -31, -18, -14];
const K_OFF = [1, -1, 16, -16, 17, 15, -17, -15];
const B_DIR = [17, 15, -17, -15];
const R_DIR = [1, -1, 16, -16];

// castling rights that survive a move touching this square (a king or rook leaving home, a rook being captured)
const KEEP = new Uint8Array(128).fill(15);
KEEP[0x04] = 15 & ~(WK | WQ); KEEP[0x00] = 15 & ~WQ; KEEP[0x07] = 15 & ~WK;
KEEP[0x74] = 15 & ~(BK | BQ); KEEP[0x70] = 15 & ~BQ; KEEP[0x77] = 15 & ~BK;

// Zobrist keys, two 32-bit halves (the hash is a 52-bit number: hi's low 20 bits, then lo)
function rng32(seed) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (t ^ (t >>> 14)) >>> 0; };
}
const rnd = rng32(20251123);
const ZP_LO = new Uint32Array(16 * 128), ZP_HI = new Uint32Array(16 * 128);
for (let i = 0; i < ZP_LO.length; i++) { ZP_LO[i] = rnd(); ZP_HI[i] = rnd(); }
const ZC_LO = new Uint32Array(16), ZC_HI = new Uint32Array(16);
for (let i = 0; i < 16; i++) { ZC_LO[i] = rnd(); ZC_HI[i] = rnd(); }
const ZE_LO = new Uint32Array(8), ZE_HI = new Uint32Array(8);
for (let i = 0; i < 8; i++) { ZE_LO[i] = rnd(); ZE_HI[i] = rnd(); }
const ZS_LO = rnd(), ZS_HI = rnd();

// ---- square and move helpers ----
export const to88 = (i) => ((i >> 3) << 4) | (i & 7);
export const from88 = (s) => ((s >> 4) << 3) | (s & 7);
export const sqName = (i) => 'abcdefgh'[i & 7] + (1 + (i >> 3));
export const sqIndex = (name) => (name.charCodeAt(0) - 97) + (name.charCodeAt(1) - 49) * 8;
export const isLight = (i) => ((i >> 3) + (i & 7)) % 2 === 1;

export const mFrom = (m) => m & 127;
export const mTo = (m) => (m >> 7) & 127;
export const mPromo = (m) => (m >> 14) & 7;
export const mFlags = (m) => m >>> 17;
const enc = (from, to, promo, flags) => from | (to << 7) | (promo << 14) | (flags << 17);

export class Chess {
  constructor(fen = START_FEN) { this.load(fen); }

  load(fen) {
    const [placement, side = 'w', castle = '-', ep = '-', half = '0', full = '1'] = fen.trim().split(/\s+/);
    this.b = new Uint8Array(128);
    this.kings = [-1, -1];
    const rows = placement.split('/');
    if (rows.length !== 8) throw new Error('bad FEN');
    rows.forEach((row, i) => {
      let f = 0;
      const rank = 7 - i;
      for (const ch of row) {
        if (ch >= '1' && ch <= '8') { f += +ch; continue; }
        const t = CHARS.indexOf(ch.toLowerCase());
        if (t < 1 || f > 7) throw new Error('bad FEN');
        const c = ch === ch.toLowerCase() ? BLACK : WHITE, sq = rank * 16 + f;
        this.b[sq] = t | c;
        if (t === KING) this.kings[c >> 3] = sq;
        f++;
      }
    });
    this.turn = side === 'b' ? BLACK : WHITE;
    this.castling = (castle.includes('K') ? WK : 0) | (castle.includes('Q') ? WQ : 0) | (castle.includes('k') ? BK : 0) | (castle.includes('q') ? BQ : 0);
    this.ep = ep === '-' ? -1 : to88(sqIndex(ep));
    this.half = +half || 0;
    this.full = +full || 1;
    this.stack = [];
    this.computeHash();
    this.keys = [this.key()];
    this.startFen = this.fen();
    this.played = [];   // the external move objects, in order (for the move list and replays)
  }

  computeHash() {
    let lo = 0, hi = 0;
    for (let s = 0; s < 128; s++) if (!(s & 0x88) && this.b[s]) { lo ^= ZP_LO[this.b[s] * 128 + s]; hi ^= ZP_HI[this.b[s] * 128 + s]; }
    lo ^= ZC_LO[this.castling]; hi ^= ZC_HI[this.castling];
    if (this.ep >= 0) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; }
    if (this.turn === BLACK) { lo ^= ZS_LO; hi ^= ZS_HI; }
    this.lo = lo >>> 0; this.hi = hi >>> 0;
  }
  key() { return (this.hi & 0xfffff) * 4294967296 + this.lo; }

  fen() {
    let s = '';
    for (let r = 7; r >= 0; r--) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.b[r * 16 + f];
        if (!p) { empty++; continue; }
        if (empty) { s += empty; empty = 0; }
        const ch = CHARS[p & 7];
        s += p & BLACK ? ch : ch.toUpperCase();
      }
      if (empty) s += empty;
      if (r) s += '/';
    }
    const c = this.castling;
    const cs = (c & WK ? 'K' : '') + (c & WQ ? 'Q' : '') + (c & BK ? 'k' : '') + (c & BQ ? 'q' : '') || '-';
    return `${s} ${this.turn === WHITE ? 'w' : 'b'} ${cs} ${this.ep >= 0 ? sqName(from88(this.ep)) : '-'} ${this.half} ${this.full}`;
  }

  // ---- attacks ----
  attacked(sq, by) {
    const b = this.b;
    // pawns: a white pawn attacks up (+15, +17), so look down from sq for one
    if (by === WHITE) {
      if (!((sq - 15) & 0x88) && b[sq - 15] === (PAWN | WHITE)) return true;
      if (!((sq - 17) & 0x88) && b[sq - 17] === (PAWN | WHITE)) return true;
    } else {
      if (!((sq + 15) & 0x88) && b[sq + 15] === (PAWN | BLACK)) return true;
      if (!((sq + 17) & 0x88) && b[sq + 17] === (PAWN | BLACK)) return true;
    }
    for (let i = 0; i < 8; i++) {
      const t = sq + N_OFF[i];
      if (!(t & 0x88) && b[t] === (KNIGHT | by)) return true;
      const k = sq + K_OFF[i];
      if (!(k & 0x88) && b[k] === (KING | by)) return true;
    }
    for (let i = 0; i < 4; i++) {
      let d = B_DIR[i], t = sq + d;
      while (!(t & 0x88)) {
        const p = b[t];
        if (p) { if ((p & 8) === by && ((p & 7) === BISHOP || (p & 7) === QUEEN)) return true; break; }
        t += d;
      }
      d = R_DIR[i]; t = sq + d;
      while (!(t & 0x88)) {
        const p = b[t];
        if (p) { if ((p & 8) === by && ((p & 7) === ROOK || (p & 7) === QUEEN)) return true; break; }
        t += d;
      }
    }
    return false;
  }
  inCheck(side = this.turn) { return this.attacked(this.kings[side >> 3], side ^ 8); }

  // ---- move generation (pseudo-legal; legality is checked by making the move) ----
  gen(out = [], capturesOnly = false) {
    const b = this.b, us = this.turn, them = us ^ 8;
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = b[s];
      if (!p || (p & 8) !== us) continue;
      const t = p & 7;
      if (t === PAWN) {
        const fwd = us === WHITE ? 16 : -16, startRank = us === WHITE ? 1 : 6, lastRank = us === WHITE ? 7 : 0;
        const one = s + fwd;
        if (!capturesOnly || (one >> 4) === lastRank) {
          if (!(one & 0x88) && !b[one]) {
            if ((one >> 4) === lastRank) for (let pr = QUEEN; pr >= KNIGHT; pr--) out.push(enc(s, one, pr, F.PROMO));
            else {
              out.push(enc(s, one, 0, 0));
              const two = one + fwd;
              if (!capturesOnly && (s >> 4) === startRank && !b[two]) out.push(enc(s, two, 0, F.DOUBLE));
            }
          }
        }
        for (const d of [fwd - 1, fwd + 1]) {
          const c = s + d;
          if (c & 0x88) continue;
          if (b[c] && (b[c] & 8) === them) {
            if ((c >> 4) === lastRank) for (let pr = QUEEN; pr >= KNIGHT; pr--) out.push(enc(s, c, pr, F.CAPTURE | F.PROMO));
            else out.push(enc(s, c, 0, F.CAPTURE));
          } else if (c === this.ep) out.push(enc(s, c, 0, F.CAPTURE | F.EP));
        }
      } else if (t === KNIGHT || t === KING) {
        const offs = t === KNIGHT ? N_OFF : K_OFF;
        for (let i = 0; i < 8; i++) {
          const d = s + offs[i];
          if (d & 0x88) continue;
          const q = b[d];
          if (!q) { if (!capturesOnly) out.push(enc(s, d, 0, 0)); }
          else if ((q & 8) === them) out.push(enc(s, d, 0, F.CAPTURE));
        }
        if (t === KING && !capturesOnly) this.genCastles(s, out);
      } else {
        const dirs = t === BISHOP ? B_DIR : t === ROOK ? R_DIR : K_OFF;
        for (let i = 0; i < dirs.length; i++) {
          const dir = dirs[i];
          let d = s + dir;
          while (!(d & 0x88)) {
            const q = b[d];
            if (!q) { if (!capturesOnly) out.push(enc(s, d, 0, 0)); }
            else { if ((q & 8) === them) out.push(enc(s, d, 0, F.CAPTURE)); break; }
            d += dir;
          }
        }
      }
    }
    return out;
  }
  genCastles(s, out) {
    const b = this.b, us = this.turn, them = us ^ 8;
    const home = us === WHITE ? 0x04 : 0x74;
    if (s !== home) return;
    const kr = us === WHITE ? WK : BK, qr = us === WHITE ? WQ : BQ;
    if (!(this.castling & (kr | qr)) || this.attacked(s, them)) return;
    if (this.castling & kr && !b[s + 1] && !b[s + 2] && b[s + 3] === (ROOK | us) && !this.attacked(s + 1, them) && !this.attacked(s + 2, them)) out.push(enc(s, s + 2, 0, F.CASTLE));
    if (this.castling & qr && !b[s - 1] && !b[s - 2] && !b[s - 3] && b[s - 4] === (ROOK | us) && !this.attacked(s - 1, them) && !this.attacked(s - 2, them)) out.push(enc(s, s - 2, 0, F.CASTLE));
  }

  // ---- make / unmake ----
  // make(m) plays a pseudo-legal move; it returns false (and takes it back) when it leaves the mover in check
  make(m) {
    const b = this.b, from = mFrom(m), to = mTo(m), flags = mFlags(m), promo = mPromo(m);
    const p = b[from], us = p & 8, them = us ^ 8;
    let capSq = to;
    if (flags & F.EP) capSq = to + (us === WHITE ? -16 : 16);
    const cap = flags & F.CAPTURE ? b[capSq] : 0;
    this.stack.push({ m, cap, castling: this.castling, ep: this.ep, half: this.half, full: this.full, lo: this.lo, hi: this.hi });
    let lo = this.lo, hi = this.hi;
    // remove the mover and the captured piece, put the mover (or what it promotes to) down
    lo ^= ZP_LO[p * 128 + from]; hi ^= ZP_HI[p * 128 + from];
    if (cap) { lo ^= ZP_LO[cap * 128 + capSq]; hi ^= ZP_HI[cap * 128 + capSq]; b[capSq] = 0; }
    const placed = promo ? promo | us : p;
    b[from] = 0; b[to] = placed;
    lo ^= ZP_LO[placed * 128 + to]; hi ^= ZP_HI[placed * 128 + to];
    if ((p & 7) === KING) {
      this.kings[us >> 3] = to;
      if (flags & F.CASTLE) {
        const rf = to > from ? from + 3 : from - 4, rt = to > from ? from + 1 : from - 1, r = ROOK | us;
        b[rf] = 0; b[rt] = r;
        lo ^= ZP_LO[r * 128 + rf] ^ ZP_LO[r * 128 + rt]; hi ^= ZP_HI[r * 128 + rf] ^ ZP_HI[r * 128 + rt];
      }
    }
    // castling rights, en passant square, side to move
    lo ^= ZC_LO[this.castling]; hi ^= ZC_HI[this.castling];
    this.castling &= KEEP[from] & KEEP[to];
    lo ^= ZC_LO[this.castling]; hi ^= ZC_HI[this.castling];
    if (this.ep >= 0) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; }
    // an en passant square only counts when a pawn could take there (so repeated positions compare equal)
    this.ep = -1;
    if (flags & F.DOUBLE) {
      const ep = them | PAWN;
      if ((!((to + 1) & 0x88) && b[to + 1] === ep) || (!((to - 1) & 0x88) && b[to - 1] === ep)) this.ep = (from + to) >> 1;
    }
    if (this.ep >= 0) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; }
    lo ^= ZS_LO; hi ^= ZS_HI;
    this.lo = lo >>> 0; this.hi = hi >>> 0;
    this.half = (p & 7) === PAWN || cap ? 0 : this.half + 1;
    this.turn = them;
    if (us === BLACK) this.full++;
    this.keys.push(this.key());
    if (this.attacked(this.kings[us >> 3], them)) { this.unmake(); return false; }
    return true;
  }
  unmake() {
    const u = this.stack.pop();
    if (!u) return null;
    this.keys.pop();
    const b = this.b, m = u.m, from = mFrom(m), to = mTo(m), flags = mFlags(m);
    const us = this.turn ^ 8;
    const moved = b[to];
    b[from] = mPromo(m) ? PAWN | us : moved;
    b[to] = 0;
    if (u.cap) b[flags & F.EP ? to + (us === WHITE ? -16 : 16) : to] = u.cap;
    if ((moved & 7) === KING) {
      this.kings[us >> 3] = from;
      if (flags & F.CASTLE) {
        const rf = to > from ? from + 3 : from - 4, rt = to > from ? from + 1 : from - 1;
        b[rf] = ROOK | us; b[rt] = 0;
      }
    }
    this.castling = u.castling; this.ep = u.ep; this.half = u.half; this.full = u.full; this.lo = u.lo; this.hi = u.hi;
    this.turn = us;
    return u;
  }
  // a null move (the search's "pass"): only flips the side and clears en passant
  makeNull() {
    this.stack.push({ m: 0, cap: 0, castling: this.castling, ep: this.ep, half: this.half, lo: this.lo, hi: this.hi, nul: true });
    let lo = this.lo ^ ZS_LO, hi = this.hi ^ ZS_HI;
    if (this.ep >= 0) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; }
    this.ep = -1; this.lo = lo >>> 0; this.hi = hi >>> 0; this.turn ^= 8; this.half++;
    this.keys.push(this.key());
  }
  unmakeNull() {
    const u = this.stack.pop(); this.keys.pop();
    this.ep = u.ep; this.half = u.half; this.lo = u.lo; this.hi = u.hi; this.turn ^= 8;
  }

  legalInts() {
    const out = [];
    for (const m of this.gen()) if (this.make(m)) { this.unmake(); out.push(m); }
    return out;
  }

  // ---- the outside view ----
  pieceAt(i) {
    const p = this.b[to88(i)];
    return p ? { type: CHARS[p & 7], color: p & 8 ? 'b' : 'w' } : null;
  }
  board() { const out = []; for (let i = 0; i < 64; i++) out.push(this.pieceAt(i)); return out; }
  get side() { return this.turn === WHITE ? 'w' : 'b'; }
  get ply() { return this.played.length; }

  describe(m) {
    const from = mFrom(m), to = mTo(m), flags = mFlags(m), p = this.b[from];
    let captured = null;
    if (flags & F.EP) captured = 'p';
    else if (flags & F.CAPTURE) captured = CHARS[this.b[to] & 7];
    return {
      from: from88(from), to: from88(to), piece: CHARS[p & 7], color: p & 8 ? 'b' : 'w', captured,
      promo: mPromo(m) ? CHARS[mPromo(m)] : null,
      castle: flags & F.CASTLE ? (to > from ? 'k' : 'q') : null, ep: !!(flags & F.EP), int: m,
    };
  }
  moves(fromIdx = null) {
    const list = this.legalInts().filter((m) => fromIdx === null || from88(mFrom(m)) === fromIdx);
    return list.map((m) => this.describe(m));
  }
  // find the legal move from -> to (promotion defaults to a queen); returns its integer or 0
  findMove(from, to, promo = 'q') {
    const f = to88(from), t = to88(to), pr = CHARS.indexOf(promo || 'q');
    for (const m of this.legalInts()) if (mFrom(m) === f && mTo(m) === t && (!mPromo(m) || mPromo(m) === pr)) return m;
    return 0;
  }
  isPromotion(from, to) {
    const f = to88(from), t = to88(to);
    return this.legalInts().some((m) => mFrom(m) === f && mTo(m) === t && mPromo(m));
  }
  // play { from, to, promo } (0..63, 'q'/'r'/'b'/'n'); returns the move object (with its SAN) or null if illegal
  move({ from, to, promo = 'q' }) {
    const m = this.findMove(from, to, promo);
    if (!m) return null;
    return this.playInt(m);
  }
  playInt(m) {
    const d = this.describe(m);
    const san = this.sanOf(m);
    this.make(m);
    const status = this.status();
    d.san = san + (status.reason === 'checkmate' ? '#' : this.inCheck() ? '+' : '');
    d.check = this.inCheck();
    this.played.push(d);
    return d;
  }
  undo() {
    if (!this.played.length) return null;
    this.unmake();
    return this.played.pop();
  }

  sanOf(m) {
    const from = mFrom(m), to = mTo(m), flags = mFlags(m), p = this.b[from], t = p & 7;
    if (flags & F.CASTLE) return to > from ? 'O-O' : 'O-O-O';
    const dest = sqName(from88(to));
    let s;
    if (t === PAWN) {
      s = flags & F.CAPTURE ? 'abcdefgh'[from & 7] + 'x' + dest : dest;
      if (mPromo(m)) s += '=' + CHARS[mPromo(m)].toUpperCase();
    } else {
      // disambiguate among same pieces that can reach the square
      let sameFile = false, sameRank = false, other = false;
      for (const o of this.legalInts()) {
        const of = mFrom(o);
        if (o === m || mTo(o) !== to || of === from || (this.b[of] & 7) !== t) continue;
        other = true;
        if ((of & 7) === (from & 7)) sameFile = true;
        if ((of >> 4) === (from >> 4)) sameRank = true;
      }
      let dis = '';
      if (other) dis = !sameFile ? 'abcdefgh'[from & 7] : !sameRank ? String((from >> 4) + 1) : sqName(from88(from));
      s = CHARS[t].toUpperCase() + dis + (flags & F.CAPTURE ? 'x' : '') + dest;
    }
    return s;
  }

  // how many times the current position has occurred (same side, castling and en passant rights)
  repetitions() {
    const k = this.keys[this.keys.length - 1];
    let n = 0;
    for (let i = this.keys.length - 1, back = 0; i >= 0 && back <= this.half; i -= 2, back += 2) if (this.keys[i] === k) n++;
    return n;
  }
  insufficientMaterial() {
    const minors = [], b = this.b;
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; }
      const t = b[s] & 7;
      if (!t || t === KING) continue;
      if (t === PAWN || t === ROOK || t === QUEEN) return false;
      minors.push({ t, light: ((s >> 4) + (s & 7)) % 2 });
    }
    if (minors.length <= 1) return true;
    // only bishops, all on one colour of square
    return minors.every((x) => x.t === BISHOP && x.light === minors[0].light);
  }
  // { over, result: 'w' | 'b' | 'draw' | null, reason: 'checkmate' | 'stalemate' | 'fifty' | 'repetition' | 'material' | null }
  status() {
    const any = this.legalInts().length > 0;
    if (!any) {
      if (this.inCheck()) return { over: true, result: this.turn === WHITE ? 'b' : 'w', reason: 'checkmate' };
      return { over: true, result: 'draw', reason: 'stalemate' };
    }
    if (this.insufficientMaterial()) return { over: true, result: 'draw', reason: 'material' };
    if (this.half >= 100) return { over: true, result: 'draw', reason: 'fifty' };
    if (this.repetitions() >= 3) return { over: true, result: 'draw', reason: 'repetition' };
    return { over: false, result: null, reason: null };
  }

  // the squares of the king in check (for the board's warning glow), or -1
  checkSquare() { return this.inCheck() ? from88(this.kings[this.turn >> 3]) : -1; }

  // captured pieces per side, from the material on the board (works after a FEN load too)
  captured() {
    const full = { p: 8, n: 2, b: 2, r: 2, q: 1 };
    const have = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
    for (let i = 0; i < 64; i++) { const p = this.pieceAt(i); if (p && p.type !== 'k') have[p.color][p.type]++; }
    const out = { w: [], b: [] };   // out.w: the white pieces that are gone (taken by black)
    for (const c of ['w', 'b']) for (const t of ['q', 'r', 'b', 'n', 'p']) for (let k = have[c][t]; k < full[t]; k++) out[c].push(t);
    return out;
  }

  perft(depth) {
    if (depth === 0) return 1;
    let n = 0;
    for (const m of this.gen()) {
      if (!this.make(m)) continue;
      n += depth === 1 ? 1 : this.perft(depth - 1);
      this.unmake();
    }
    return n;
  }
}

export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
