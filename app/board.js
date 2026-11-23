// The board on screen: squares, pieces, highlights and every animation (moves on a hop with squash and stretch,
// captures knocked into the captured-pieces tray, castling, promotion, check, the board turning round, the opening
// drop-in). Input: tap a piece then a square, or drag it; keyboard arrows and Enter for players without a pointer.
//
// It knows nothing about the rules: the controller hands it board arrays (64 entries of { type, color } or null),
// the legal targets of a square, and calls play(move) / morph(board) to animate changes. All updates go through one
// queue, so a quick sequence (an online move arriving while the last one still flies) plays in order.
import { pieceSVG } from './pieces.js';

const FILES = 'abcdefgh';
const STAR_SVG = `<svg viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="tk-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2a8"/><stop offset="1" stop-color="#ffb81f"/></linearGradient></defs>
  <path d="M50 14 L60.6 36.4 L85 39.3 L67 56.2 L71.8 80.5 L50 68.4 L28.2 80.5 L33 56.2 L15 39.3 L39.4 36.4 Z" fill="url(#tk-g)" stroke="#d9860b" stroke-width="5" stroke-linejoin="round"/>
  <path d="M40 40 L46 30" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity="0.85"/>
  <circle cx="43" cy="53" r="3.4" fill="#7a4a10"/><circle cx="57" cy="53" r="3.4" fill="#7a4a10"/><path d="M45 61 Q50 65 55 61" fill="none" stroke="#7a4a10" stroke-width="3" stroke-linecap="round"/></svg>`;
const lerp = (a, b, t) => a + (b - a) * t;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export class Board {
  // opts: { fx, sound, onMove({ from, to, promo }, { dropped }) -> bool, canMove(color) -> bool, targets(sq) -> [{ to, captured }],
  //         isPromotion(from, to), trayPoint(capturedColor) -> { x, y } (screen) | null, onCaptured(color, type), label(sq) }
  constructor(root, opts) {
    this.root = root; this.o = opts;
    this.orientation = 'w';
    this.els = new Map();   // square -> piece element
    this.selected = -1; this.tgts = []; this.last = null; this.checkSq = -1; this.cursor = -1;
    this.faces = true; this.showMoves = true; this.motion = 1;
    this.queue = Promise.resolve();
    this.drag = null;
    this.build();
    this.bindInput();
  }

  build() {
    this.root.innerHTML = `<div class="squares"></div><svg class="arrows" viewBox="0 0 8 8" aria-hidden="true"></svg><div class="tokens"></div><div class="pieces"></div><div class="promo" hidden></div>`;
    this.sqLayer = this.root.querySelector('.squares');
    this.arrows = this.root.querySelector('.arrows');
    this.tokenLayer = this.root.querySelector('.tokens');
    this.tokens = new Map();
    this.layer = this.root.querySelector('.pieces');
    this.promo = this.root.querySelector('.promo');
    this.sqEls = [];
    for (let i = 0; i < 64; i++) {
      const d = document.createElement('div');
      d.className = 'sq';
      this.sqEls.push(d);
    }
    this.layoutSquares();
  }
  // squares in screen order for the current orientation, with coordinates on the edge squares
  layoutSquares() {
    this.sqLayer.textContent = '';
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const sq = this.squareAt(col, row), el = this.sqEls[sq];
        el.className = 'sq ' + (((sq >> 3) + (sq & 7)) % 2 ? 'light' : 'dark');
        el.dataset.sq = sq;
        let coords = '';
        if (col === 0) coords += `<span class="rank">${(sq >> 3) + 1}</span>`;
        if (row === 7) coords += `<span class="file">${FILES[sq & 7]}</span>`;
        el.innerHTML = coords;
        this.sqLayer.appendChild(el);
      }
    }
    this.paintMarks();
  }
  // board square -> screen cell and back
  xy(sq) { const f = sq & 7, r = sq >> 3; return this.orientation === 'w' ? { x: f, y: 7 - r } : { x: 7 - f, y: r }; }
  squareAt(col, row) { return this.orientation === 'w' ? (7 - row) * 8 + col : row * 8 + (7 - col); }
  squareFromPoint(cx, cy) {
    const r = this.root.getBoundingClientRect(), s = r.width / 8;
    const col = Math.floor((cx - r.left) / s), row = Math.floor((cy - r.top) / s);
    if (col < 0 || col > 7 || row < 0 || row > 7) return -1;
    return this.squareAt(col, row);
  }
  // the centre of a square on screen
  screenPoint(sq) {
    const r = this.root.getBoundingClientRect(), s = r.width / 8, { x, y } = this.xy(sq);
    return { x: r.left + (x + 0.5) * s, y: r.top + (y + 0.5) * s, size: s };
  }
  tr(x, y, extra = '') { return `translate(${x * 100}%, ${y * 100}%)${extra}`; }

  // ---- pieces ----
  makePiece(p) {
    const el = document.createElement('div');
    el.className = `piece c-${p.color}`;
    el.dataset.c = p.color; el.dataset.t = p.type;
    el.innerHTML = `<div class="shadow"></div><div class="pi">${pieceSVG(p.color, p.type, { faces: this.faces })}</div>`;
    el.style.setProperty('--blink-delay', `${(-Math.random() * 9).toFixed(2)}s`);
    el.style.setProperty('--blink-dur', `${(5 + Math.random() * 5).toFixed(2)}s`);
    this.layer.appendChild(el);
    return el;
  }
  setType(el, color, type) {
    el.dataset.c = color; el.dataset.t = type;
    el.className = `piece c-${color}`;
    el.querySelector('.pi').innerHTML = pieceSVG(color, type, { faces: this.faces });
  }
  place(el, sq) { const { x, y } = this.xy(sq); el.style.transform = this.tr(x, y); }
  setFaces(on) {
    this.faces = on;
    for (const el of this.els.values()) this.setType(el, el.dataset.c, el.dataset.t);
  }

  // ---- the update queue ----
  enqueue(fn) {
    const run = this.queue.then(fn).catch((e) => console.error(e));
    this.queue = run;
    return run;
  }

  // show a position at once; intro: the pieces drop in; last / check: the marks it starts with
  set(board, { intro = false, last = null, check = -1 } = {}) {
    return this.enqueue(async () => {
      for (const el of this.els.values()) el.remove();
      this.els.clear();
      this.last = last; this.checkSq = check;
      this.clearSelection();
      const anims = [];
      board.forEach((p, sq) => {
        if (!p) return;
        const el = this.makePiece(p);
        this.els.set(sq, el);
        this.place(el, sq);
        if (intro && this.motion) {
          const { x, y } = this.xy(sq), order = (7 - y) * 8 + (this.orientation === 'w' ? x : 7 - x);
          const delay = (p.color === this.orientation ? 0 : 140) + (y < 4 ? 7 - y : y) * 45 + x * 18;
          anims.push(el.animate([
            { transform: this.tr(x, y - 2.2, ' scale(0.6)'), opacity: 0 },
            { transform: this.tr(x, y, ' scale(1.08, 0.9)'), opacity: 1, offset: 0.75 },
            { transform: this.tr(x, y, ' scale(0.97, 1.04)'), offset: 0.88 },
            { transform: this.tr(x, y) },
          ], { duration: 520, delay: delay + order * 0, easing: 'cubic-bezier(.5,0,.4,1)', fill: 'backwards' }).finished);
        }
      });
      await Promise.all(anims);
    });
  }

  // A hop from one cell to another along an arc, the shadow staying on the ground. Returns when it lands.
  fly(el, a, b, { duration = 380, delay = 0, arc = 0.35, easing = 'cubic-bezier(.45,.05,.3,1)', spin = 0, endScale = 1 } = {}) {
    const N = 14, kf = [], sk = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, h = arc * 4 * t * (1 - t);
      const sc = lerp(1, endScale, t);
      kf.push({ offset: t, transform: this.tr(lerp(a.x, b.x, t), lerp(a.y, b.y, t) - h, ` rotate(${spin * t}deg) scale(${sc})`) });
      sk.push({ offset: t, transform: `translateY(${h * 100}%) scale(${1 - Math.min(0.55, h * 0.7)})`, opacity: 1 - Math.min(0.6, h * 0.8) });
    }
    el.style.transform = this.tr(b.x, b.y, endScale !== 1 ? ` scale(${endScale})` : '');
    const opts = { duration: duration * this.motion, delay: delay * this.motion, easing, fill: 'backwards' };
    el.querySelector('.shadow')?.animate(sk, opts);
    return el.animate(kf, opts).finished;
  }
  squash(el, strength = 1) {
    const s = 0.16 * strength;
    return el.querySelector('.pi').animate([
      { transform: `scale(${1 + s}, ${1 - s})` }, { transform: `scale(${1 - s * 0.4}, ${1 + s * 0.4})`, offset: 0.45 }, { transform: 'scale(1)' },
    ], { duration: 300 * this.motion || 1, easing: 'ease-out' }).finished;
  }
  lift(el, duration) {
    return el.querySelector('.pi').animate([
      { transform: 'scale(1)' }, { transform: 'translateY(-3%) scale(1.1)', offset: 0.2 }, { transform: 'translateY(-3%) scale(1.1)', offset: 0.85 }, { transform: 'scale(1.03, 0.97)' },
    ], { duration: duration * this.motion || 1, easing: 'ease-in-out' }).finished;
  }

  // Animate one move. move: { from, to, piece, color, captured, promo, castle, ep }; board: the position after it.
  play(move, board, { dropped = false, check = -1 } = {}) {
    return this.enqueue(async () => {
      this.clearSelection();
      this.clearHint();
      const el = this.els.get(move.from);
      if (!el) return this.reconcile(board, { check, last: move });
      const a = dropped && this.dragPos ? this.dragPos : this.xy(move.from), b = this.xy(move.to);
      this.dragPos = null;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const knight = move.piece === 'n';
      const duration = dropped ? 140 : Math.min(560, 260 + dist * 48);
      const arc = dropped ? 0.05 : knight ? 0.9 + dist * 0.08 : Math.min(0.8, 0.22 + dist * 0.08);
      el.classList.add('moving');
      this.els.delete(move.from);
      const capSq = move.ep ? (move.to & 7) | (move.from & 56) : move.to;
      const victim = move.captured ? this.els.get(capSq) : null;
      if (victim) this.els.delete(capSq);
      this.els.set(move.to, el);
      this.last = move; this.checkSq = -1; this.paintMarks();

      const jobs = [];
      if (!dropped) jobs.push(this.lift(el, duration));
      const landed = this.fly(el, a, b, { duration, arc });
      // castling: the rook hops over the king
      if (move.castle) {
        const rank = move.from & 56, rf = rank | (move.castle === 'k' ? 7 : 0), rt = rank | (move.castle === 'k' ? 5 : 3);
        const rook = this.els.get(rf);
        if (rook) {
          this.els.delete(rf); this.els.set(rt, rook);
          rook.classList.add('moving');
          jobs.push(this.fly(rook, this.xy(rf), this.xy(rt), { duration: duration + 80, delay: 90, arc: 1.1 }).then(() => { rook.classList.remove('moving'); this.landFx(rt, 0.7); return this.squash(rook); }));
        }
      }
      if (victim && !dropped) {   // it sees it coming
        jobs.push(wait(duration * 0.55 * this.motion).then(() => victim.querySelector('.pi').animate([
          { transform: 'scale(1)' }, { transform: 'translateY(-10%) scale(0.95, 1.1)', offset: 0.5 }, { transform: 'scale(1.05, 0.95)' },
        ], { duration: duration * 0.45 * this.motion || 1, easing: 'ease-out' }).finished));
      }
      await landed;
      el.classList.remove('moving');
      if (victim) {
        this.o.sound?.capture();
        this.burst(move.to, victim.dataset.c);
        jobs.push(this.knockOut(victim, capSq, move.to));
      } else if (move.castle) this.o.sound?.castle();
      else this.o.sound?.move();
      this.landFx(move.to, victim ? 1 : 0.8);
      jobs.push(this.squash(el, victim ? 1.3 : 1));
      if (move.promo) jobs.push(this.promote(el, move.color, move.promo, move.to));
      this.checkSq = check; this.paintMarks();
      if (check >= 0) this.shake(check);
      await Promise.all(jobs);
      this.reconcile(board, { check, last: move });
    });
  }

  // the captured piece gets knocked off the board and flies to its tray
  async knockOut(victim, sq, from) {
    victim.classList.add('captured');
    const a = this.xy(sq), r = this.root.getBoundingClientRect(), s = r.width / 8;
    const tp = this.o.trayPoint?.(victim.dataset.c);
    let b, endScale = 0.38;
    if (tp) b = { x: (tp.x - r.left) / s - 0.5, y: (tp.y - r.top) / s - 0.5 };
    else { b = { x: a.x + (a.x < 4 ? -2 : 2), y: a.y - 1.5 }; endScale = 0.2; }
    const spin = (b.x > a.x ? 1 : -1) * 540;
    victim.animate([{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: tp ? 1 : 0 }], { duration: 620 * this.motion || 1 });
    await this.fly(victim, a, b, { duration: 620, arc: 1.6, spin, endScale, easing: 'cubic-bezier(.3,.1,.4,1)' });
    victim.remove();
    this.o.onCaptured?.(victim.dataset.c, victim.dataset.t);
  }
  async promote(el, color, type, sq) {
    await wait(120 * this.motion);
    const pi = el.querySelector('.pi');
    await pi.animate([{ transform: 'scale(1)', filter: 'brightness(1)' }, { transform: 'scale(1.25) rotate(-8deg)', filter: 'brightness(2.2)' }], { duration: 180 * this.motion || 1, easing: 'ease-in' }).finished;
    this.setType(el, color, type);
    const p = this.screenPoint(sq);
    this.o.fx?.stars(p.x, p.y, { count: 18, colors: ['#ffd166', '#fff3b0', '#ffb703'], speed: 300, size: 10 });
    this.o.fx?.sparkle(p.x, p.y, p.size * 0.7, 12);
    this.o.sound?.promote();
    await el.querySelector('.pi').animate([{ transform: 'scale(1.3) rotate(8deg)', filter: 'brightness(2)' }, { transform: 'scale(0.92)', filter: 'brightness(1.1)', offset: 0.6 }, { transform: 'scale(1)', filter: 'brightness(1)' }], { duration: 420 * this.motion || 1, easing: 'cubic-bezier(.3,1.5,.5,1)' }).finished;
  }
  shake(sq) {
    const el = this.els.get(sq);
    el?.querySelector('.pi').animate([
      { transform: 'rotate(0)' }, { transform: 'rotate(-9deg)' }, { transform: 'rotate(8deg)' }, { transform: 'rotate(-6deg)' }, { transform: 'rotate(4deg)' }, { transform: 'rotate(0)' },
    ], { duration: 520 * this.motion || 1, easing: 'ease-in-out' });
  }
  // the losing king topples over
  topple(sq) {
    return this.enqueue(async () => {
      const el = this.els.get(sq);
      if (!el) return;
      el.classList.add('toppled');
      await el.querySelector('.pi').animate([
        { transform: 'rotate(0)' }, { transform: 'rotate(-12deg)', offset: 0.25 }, { transform: 'rotate(8deg)', offset: 0.45 }, { transform: 'rotate(84deg) translateY(4%)', offset: 0.85 }, { transform: 'rotate(78deg) translateY(4%)' },
      ], { duration: 900 * this.motion || 1, easing: 'cubic-bezier(.5,0,.6,1)', fill: 'forwards' }).finished;
    });
  }
  landFx(sq, k = 1) {
    if (!this.o.fx || !this.motion) return;
    const p = this.screenPoint(sq);
    this.o.fx.dust(p.x, p.y + p.size * 0.36, p.size * k);
  }
  burst(sq, color) {
    if (!this.o.fx) return;
    const p = this.screenPoint(sq);
    this.o.fx.stars(p.x, p.y, { colors: color === 'w' ? ['#fff4d6', '#ffd166', '#ff7aa2'] : ['#8d95ff', '#ffd166', '#7bdff2'], speed: p.size * 4 });
  }

  // Animate to any position: pieces already right stay, the others slide to the nearest matching place, the rest
  // fade out or pop in. Used for undo, for a resync, and for anything that isn't one plain move.
  morph(board, { check = -1, last = null } = {}) {
    return this.enqueue(async () => {
      this.clearSelection(); this.clearHint();
      const free = new Map(this.els), next = new Map(), want = [];
      board.forEach((p, sq) => {
        if (!p) return;
        const el = free.get(sq);
        if (el && el.dataset.c === p.color && el.dataset.t === p.type) { free.delete(sq); next.set(sq, el); } else want.push(sq);
      });
      const jobs = [];
      for (const sq of want) {
        const p = board[sq], b = this.xy(sq);
        let best = null, bestD = Infinity;
        for (const [s, el] of free) {
          if (el.dataset.c !== p.color || el.dataset.t !== p.type) continue;
          const a = this.xy(s), d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < bestD) { bestD = d; best = s; }
        }
        if (best !== null) {
          const el = free.get(best); free.delete(best); next.set(sq, el);
          el.classList.add('moving');
          jobs.push(this.fly(el, this.xy(best), b, { duration: 300 + bestD * 30, arc: 0.25 + bestD * 0.05 }).then(() => { el.classList.remove('moving'); return this.squash(el, 0.6); }));
        } else {
          const el = this.makePiece(p); next.set(sq, el); this.place(el, sq);
          jobs.push(el.querySelector('.pi').animate([{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(1.15)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)' }], { duration: 360 * this.motion || 1, easing: 'ease-out', delay: 160 * this.motion }).finished);
        }
      }
      for (const el of free.values()) jobs.push(el.animate([{ opacity: 1, transform: el.style.transform }, { opacity: 0, transform: el.style.transform + ' scale(0.4)' }], { duration: 260 * this.motion || 1, easing: 'ease-in' }).finished.then(() => el.remove()));
      this.els = next;
      this.last = last; this.checkSq = check; this.paintMarks();
      if (jobs.length) this.o.sound?.move();
      await Promise.all(jobs);
      this.reconcile(board, { check, last });
    });
  }

  // make the DOM match the position exactly (after animations, or when something got out of step)
  reconcile(board, { check = -1, last = this.last } = {}) {
    const next = new Map();
    board.forEach((p, sq) => {
      if (!p) return;
      let el = this.els.get(sq);
      if (!el) { el = this.makePiece(p); this.place(el, sq); }
      else if (el.dataset.c !== p.color || el.dataset.t !== p.type) this.setType(el, p.color, p.type);
      this.place(el, sq);
      next.set(sq, el);
    });
    for (const [sq, el] of this.els) if (next.get(sq) !== el) el.remove();
    this.els = next;
    this.last = last; this.checkSq = check;
    this.paintMarks();
  }

  // turn the board round: every piece glides to its new place
  setOrientation(o, animate = true) {
    if (o === this.orientation) return Promise.resolve();
    return this.enqueue(async () => {
      const before = new Map([...this.els].map(([sq]) => [sq, this.xy(sq)]));
      this.orientation = o;
      this.root.classList.toggle('flipped', o === 'b');
      this.layoutSquares();
      if (!animate || !this.motion) { for (const [sq, el] of this.els) this.place(el, sq); return; }
      this.root.animate([{ transform: 'scale(1)' }, { transform: 'scale(0.96)', offset: 0.5 }, { transform: 'scale(1)' }], { duration: 620, easing: 'ease-in-out' });
      this.sqLayer.animate([{ opacity: 1 }, { opacity: 0.55, offset: 0.5 }, { opacity: 1 }], { duration: 620 });
      const jobs = [];
      let i = 0;
      for (const [sq, el] of this.els) {
        const a = before.get(sq), b = this.xy(sq);
        jobs.push(this.fly(el, a, b, { duration: 560, delay: (i++ % 8) * 12, arc: 0.6, spin: 360, easing: 'cubic-bezier(.6,0,.3,1)' }));
      }
      await Promise.all(jobs);
    });
  }

  // ---- marks: last move, selection, targets, check, keyboard cursor, hint ----
  paintMarks() {
    const tg = new Map(this.tgts.map((m) => [m.to, m]));
    const sel = this.selected >= 0 ? this.xy(this.selected) : null;
    for (let sq = 0; sq < 64; sq++) {
      const c = this.sqEls[sq].classList;
      c.toggle('last', !!this.last && (this.last.from === sq || this.last.to === sq));
      c.toggle('sel', sq === this.selected);
      c.toggle('check', sq === this.checkSq);
      c.toggle('kbd', sq === this.cursor);
      const t = tg.get(sq);
      c.toggle('tgt', !!t && this.showMoves);
      c.toggle('cap', !!t && !!t.captured && this.showMoves);
      if (t && sel) { const { x, y } = this.xy(sq); this.sqEls[sq].style.setProperty('--d', `${Math.hypot(x - sel.x, y - sel.y) * 28}ms`); }
    }
    for (const [sq, el] of this.els) el.classList.toggle('selected', sq === this.selected);
  }
  select(sq) {
    this.selected = sq;
    this.tgts = sq >= 0 ? this.o.targets(sq) : [];
    this.paintMarks();
  }
  clearSelection() { this.selected = -1; this.tgts = []; this.paintMarks(); }

  showHint(from, to) {
    this.clearHint();
    const a = this.xy(from), b = this.xy(to);
    const ax = a.x + 0.5, ay = a.y + 0.5, bx = b.x + 0.5, by = b.y + 0.5;
    const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len;
    const ex = bx - ux * 0.32, ey = by - uy * 0.32;   // the shaft stops at the head
    const hx = bx - ux * 0.05, hy = by - uy * 0.05, px = -uy * 0.22, py = ux * 0.22, back = 0.38;
    this.arrows.innerHTML = `<g class="hint-arrow"><line x1="${ax}" y1="${ay}" x2="${ex}" y2="${ey}" pathLength="1"/><path d="M${hx} ${hy} L${hx - ux * back + px} ${hy - uy * back + py} L${hx - ux * back - px} ${hy - uy * back - py} Z"/></g>`;
    this.sqEls[from].classList.add('hint'); this.sqEls[to].classList.add('hint');
    const p = this.screenPoint(from);
    this.o.fx?.sparkle(p.x, p.y, p.size * 0.6, 10);
  }
  clearHint() {
    this.arrows.innerHTML = '';
    for (const s of this.sqEls) s.classList.remove('hint');
  }

  // a "not now" wiggle (someone else's piece, a move that isn't allowed)
  nope(sq) {
    const el = this.els.get(sq);
    el?.querySelector('.pi').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-7%)' }, { transform: 'translateX(6%)' }, { transform: 'translateX(-4%)' }, { transform: 'translateX(0)' }], { duration: 320, easing: 'ease-in-out' });
    this.o.sound?.illegal();
  }

  // ---- promotion picker: four pieces fan out from the square ----
  pickPromotion(to, color) {
    return new Promise((resolve) => {
      const { x, y } = this.xy(to), down = y === 0;
      this.promo.hidden = false;
      this.promo.innerHTML = '';
      const veil = document.createElement('div'); veil.className = 'promo-veil'; this.promo.appendChild(veil);
      ['q', 'n', 'r', 'b'].forEach((t, i) => {
        const b = document.createElement('button');
        b.className = 'promo-btn';
        b.style.transform = this.tr(x, down ? y + i : y - i);
        b.style.setProperty('--i', i);
        b.setAttribute('aria-label', this.o.label?.(t) || t);
        b.innerHTML = `<div class="pi">${pieceSVG(color, t, { faces: this.faces })}</div>`;
        b.addEventListener('click', (e) => { e.stopPropagation(); done(t); });
        this.promo.appendChild(b);
      });
      const done = (t) => { this.promo.hidden = true; this.promo.innerHTML = ''; resolve(t); };
      veil.addEventListener('click', () => done(null));
      this.promo.querySelector('.promo-btn')?.focus({ preventScroll: true });
    });
  }

  // ---- input ----
  async commit(from, to, opts = {}) {
    const el = this.els.get(from);
    let promo = null;
    if (this.o.isPromotion(from, to)) {
      if (opts.dropped && el) { const b = this.xy(to); el.style.transform = this.tr(b.x, b.y); this.dragPos = null; }
      promo = await this.pickPromotion(to, el?.dataset.c || 'w');
      if (!promo) { if (el) this.fly(el, this.xy(to), this.xy(from), { duration: 220, arc: 0.1 }); this.clearSelection(); return; }
      opts = { ...opts, dropped: false };
    }
    const ok = this.o.onMove({ from, to, promo }, opts);
    if (!ok) { this.snapBack(from); this.nope(from); }
  }
  snapBack(sq) {
    const el = this.els.get(sq);
    if (!el) return;
    el.classList.remove('dragging');
    const a = this.dragPos || this.xy(sq);
    this.dragPos = null;
    this.fly(el, a, this.xy(sq), { duration: 240, arc: 0.12, easing: 'cubic-bezier(.3,1.4,.5,1)' });
  }

  bindInput() {
    const root = this.root;
    root.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || !this.promo.hidden) return;
      const sq = this.squareFromPoint(e.clientX, e.clientY);
      if (sq < 0) return;
      this.o.sound?.unlock?.();
      this.cursor = -1;
      if (this.selected >= 0 && this.tgts.some((m) => m.to === sq)) { const from = this.selected; this.clearSelection(); this.commit(from, sq); return; }
      const el = this.els.get(sq);
      if (el && this.o.canMove(el.dataset.c) && (!this.o.canPick || this.o.canPick(sq))) {
        const again = this.selected === sq;
        if (!again) { this.select(sq); this.o.sound?.select(); this.bob(el); }
        this.drag = { sq, el, x0: e.clientX, y0: e.clientY, id: e.pointerId, active: false, again, touch: e.pointerType === 'touch' };
        try { root.setPointerCapture(e.pointerId); } catch { /* fine */ }
        e.preventDefault();
      } else if (el && this.o.isMine?.(el.dataset.c)) {   // one of yours, but not your turn
        this.clearSelection(); this.nope(sq);
      } else this.clearSelection();
    });
    root.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) { if (e.pointerType === 'mouse') this.hover(e); return; }
      if (!d.active && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
      if (!d.active) { d.active = true; d.el.classList.add('dragging'); this.o.sound?.lift(); }
      const r = root.getBoundingClientRect(), s = r.width / 8;
      const x = (e.clientX - r.left) / s - 0.5, y = (e.clientY - r.top) / s - 0.5 - (d.touch ? 0.45 : 0.08);
      this.dragPos = { x, y };
      d.el.style.transform = this.tr(x, y);
      const over = this.squareFromPoint(e.clientX, e.clientY - (d.touch ? 0.45 * s : 0));
      for (const el of this.sqEls) el.classList.toggle('over', +el.dataset.sq === over && this.tgts.some((m) => m.to === over));
    });
    const end = (e) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      this.drag = null;
      for (const el of this.sqEls) el.classList.remove('over');
      if (d.active) {
        d.el.classList.remove('dragging');
        const r = root.getBoundingClientRect(), s = r.width / 8;
        const to = e.type === 'pointercancel' ? -1 : this.squareFromPoint(e.clientX, e.clientY - (d.touch ? 0.45 * s : 0));
        if (to >= 0 && to !== d.sq && this.tgts.some((m) => m.to === to)) { this.clearSelection(); this.commit(d.sq, to, { dropped: true }); }
        else this.snapBack(d.sq);
      } else if (d.again && !this.o.sticky) this.clearSelection();   // a second tap on the selected piece puts it down (not in lessons)
    };
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    root.addEventListener('pointerleave', () => { for (const el of this.els.values()) el.classList.remove('hovered'); });

    // keyboard: arrows move a cursor, Enter / Space picks up and puts down, Escape lets go
    root.addEventListener('keydown', (e) => {
      const dirs = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
      if (this.cursor < 0) this.cursor = this.selected >= 0 ? this.selected : this.squareAt(4, 6);
      if (dirs[e.key]) {
        const { x, y } = this.xy(this.cursor), [dx, dy] = dirs[e.key];
        this.cursor = this.squareAt(Math.max(0, Math.min(7, x + dx)), Math.max(0, Math.min(7, y + dy)));
        this.paintMarks(); e.preventDefault();
      } else if (e.key === 'Enter' || e.key === ' ') {
        const sq = this.cursor, el = this.els.get(sq);
        e.preventDefault();
        if (this.selected >= 0 && this.tgts.some((m) => m.to === sq)) { const from = this.selected; this.clearSelection(); this.commit(from, sq); }
        else if (el && this.o.canMove(el.dataset.c) && (!this.o.canPick || this.o.canPick(sq))) { this.select(sq); this.o.sound?.select(); this.bob(el); }
        else this.clearSelection();
      } else if (e.key === 'Escape') this.clearSelection();
    });
    root.addEventListener('blur', () => { this.cursor = -1; this.paintMarks(); });
  }
  hover(e) {
    const sq = this.squareFromPoint(e.clientX, e.clientY);
    for (const [s, el] of this.els) el.classList.toggle('hovered', s === sq && this.o.canMove(el.dataset.c));
  }
  // ---- tokens: stars to collect in the lessons, drawn under the pieces ----
  setTokens(squares) {
    this.tokenLayer.textContent = '';
    this.tokens.clear();
    squares.forEach((sq, i) => {
      const el = document.createElement('div');
      el.className = 'token';
      el.innerHTML = `<div class="tk">${STAR_SVG}</div>`;
      el.style.setProperty('--d', `${(i * 0.37).toFixed(2)}s`);
      this.tokenLayer.appendChild(el);
      this.place(el, sq);
      el.animate([{ opacity: 0, transform: el.style.transform + ' scale(0)' }, { opacity: 1, transform: el.style.transform + ' scale(1.25)', offset: 0.7 }, { opacity: 1, transform: el.style.transform }],
        { duration: 450, delay: 250 + i * 120, easing: 'ease-out', fill: 'backwards' });
      this.tokens.set(sq, el);
    });
  }
  // the star on sq bursts; returns whether there was one
  collectToken(sq) {
    const el = this.tokens.get(sq);
    if (!el) return false;
    this.tokens.delete(sq);
    const p = this.screenPoint(sq);
    this.o.fx?.stars(p.x, p.y, { colors: ['#ffd166', '#fff3b0', '#ffb703', '#ff9f1c'], speed: p.size * 4.5, size: p.size * 0.14 });
    this.o.fx?.sparkle(p.x, p.y, p.size * 0.6, 8);
    el.animate([{ transform: el.style.transform + ' scale(1)', opacity: 1 }, { transform: el.style.transform + ' translateY(-40%) scale(1.6) rotate(40deg)', opacity: 1, offset: 0.5 }, { transform: el.style.transform + ' translateY(-90%) scale(0.2) rotate(120deg)', opacity: 0 }],
      { duration: 520, easing: 'ease-out' }).finished.then(() => el.remove());
    return true;
  }

  bob(el) {
    el.querySelector('.pi').animate([{ transform: 'scale(1)' }, { transform: 'translateY(-8%) scale(1.08, 1.04)', offset: 0.4 }, { transform: 'scale(1.06, 0.95)', offset: 0.75 }, { transform: 'scale(1)' }], { duration: 300 * this.motion || 1, easing: 'ease-out' });
  }
}
