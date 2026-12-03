// Chess Pals in the browser: the screens, the three ways to play (the computer, two players on one device, online),
// settings, saving a game in progress, and the PWA plumbing (fieldkit's service worker registration, update reload
// and install prompt).
import { Chess, VALUE } from '../shared/chess.js';
import { LEVELS } from '../shared/ai.js';
import { EMOTES, NAME_COUNTS, PHASE, SEAT, normalizeCode, validCode } from '../shared/protocol.js';
import { registerWorker, reloadForUpdate, installPrompt } from '../fieldkit/client/pwa.js';
import { Board } from './board.js';
import { Fx } from './fx.js';
import { Sound } from './sound.js';
import { ChessNet } from './net.js';
import { defsSVG, pieceSVG } from './pieces.js';
import { t, setLang, getLang, detectLanguage, onLang, playerName, ANIMAL_EMOJI } from './i18n.js';
import { createTutorial } from './tutorial.js';

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const store = {
  get(k, d = null) { try { const v = localStorage.getItem('chesspals.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { if (v === null) localStorage.removeItem('chesspals.' + k); else localStorage.setItem('chesspals.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const LEVEL_EMOJI = { chick: '🐣', bunny: '🐰', fox: '🦊', owl: '🦉', dragon: '🐲', adaptive: '🦎' };
const levelId = (lv) => (lv === 'adaptive' ? 'adaptive' : (LEVELS[lv] || LEVELS[1]).id);
const levelLabel = (lv) => `${LEVEL_EMOJI[levelId(lv)]} ${t('level.' + levelId(lv))}`;
// stars for a strength 0..4 (the adaptive one rounds to the nearest level)
const stars = (x) => { const n = Math.round(x) + 1; return '★'.repeat(n) + '☆'.repeat(LEVELS.length - n); };
const THEMES = { meadow: ['#f6f9df', '#8fca72'], candy: ['#fff1f6', '#f7a6c4'], ocean: ['#e8f6ff', '#74b9ea'], wood: ['#f3dfbf', '#c48c5a'], night: ['#c8c9f2', '#7376c9'] };
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- settings and profile ----------
const settings = { sound: true, theme: 'meadow', faces: true, showMoves: true, autoFlip: false, level: 1, side: 'w', ...store.get('settings', {}) };
const saveSettings = () => store.set('settings', settings);
let profile = store.get('profile');
if (!profile) { profile = rollName(); store.set('profile', profile); }
function rollName() { return { adj: Math.floor(Math.random() * NAME_COUNTS.adjectives), animal: Math.floor(Math.random() * NAME_COUNTS.animals) }; }

// ---------- shared pieces ----------
document.body.insertAdjacentHTML('afterbegin', defsSVG());
const fx = new Fx($('#fx'));
const sound = new Sound();
const buzz = (p) => { try { navigator.vibrate?.(p); } catch { /* not allowed */ } };

// ---------- screens ----------
let current = null;
function show(name) {
  const next = $(`#screen-${name}`);
  if (current === next) return;
  if (current) {
    const prev = current;
    prev.classList.remove('active'); prev.classList.add('leaving');
    setTimeout(() => prev.classList.remove('leaving'), 220);
  }
  next.classList.add('active');
  current = next;
  if (name === 'game') requestAnimationFrame(layout);
  if (name === 'home') refreshContinue();
}
const screen = () => current?.id.replace('screen-', '');

// ---------- toast, banner, modal ----------
let toastTimer = 0;
function toast(msg, ms = 2600) {
  const el = $('#toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}
function banner(text, cls = '') {
  const el = $('#banner');
  el.className = 'banner'; void el.offsetWidth;
  el.textContent = text; el.className = `banner show ${cls}`;
}
let modalClose = null;
function openModal(html, { onClose = null, dismissable = true } = {}) {
  const m = $('#modal'), card = $('#modal-card');
  card.innerHTML = html;
  m.hidden = false; m.classList.remove('closing');
  modalClose = onClose;
  m.onclick = (e) => { if (e.target === m && dismissable) closeModal(); };
  setTimeout(() => card.querySelector('button')?.focus({ preventScroll: true }), 50);
  return card;
}
function closeModal() {
  const m = $('#modal');
  if (m.hidden) return;
  m.classList.add('closing');
  setTimeout(() => { m.hidden = true; m.classList.remove('closing'); }, 190);
  const fn = modalClose; modalClose = null; fn?.();
}
function confirmBox(question) {
  return new Promise((resolve) => {
    let answered = false;
    const card = openModal(`<h2 style="font-size:24px">${question}</h2><div class="actions two"><button class="big-btn c-white" data-no><span class="bb-text"><b>${t('no')}</b></span></button><button class="big-btn c-pink" data-yes><span class="bb-text"><b>${t('yes')}</b></span></button></div>`,
      { onClose: () => { if (!answered) resolve(false); } });
    card.querySelector('[data-yes]').onclick = () => { answered = true; closeModal(); resolve(true); };
    card.querySelector('[data-no]').onclick = () => { answered = true; closeModal(); resolve(false); };
  });
}
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });

// ---------- the computer opponent (a module worker; on the main thread where those don't exist) ----------
const engine = {
  worker: null, seq: 0, waiting: new Map(),
  init() {
    try {
      this.worker = new Worker('/app/ai-worker.js', { type: 'module' });
      this.worker.onmessage = (e) => { const r = this.waiting.get(e.data.id); this.waiting.delete(e.data.id); r?.(e.data.move); };
      this.worker.onerror = () => { this.worker = null; for (const r of this.waiting.values()) r(undefined); this.waiting.clear(); };
    } catch { this.worker = null; }
  },
  think(chess, level) {
    const id = ++this.seq, fen = chess.startFen, moves = chess.played.map((m) => ({ from: m.from, to: m.to, promo: m.promo }));
    return new Promise((resolve) => {
      const local = () => import('../shared/ai.js').then(({ think }) => setTimeout(() => resolve(think(fen, moves, level)), 30));
      if (!this.worker) return local();
      this.waiting.set(id, (m) => (m === undefined ? local() : resolve(m)));
      this.worker.postMessage({ id, fen, moves, level });
    });
  },
};
engine.init();

// ---------- the adaptive opponent ----------
// The chameleon keeps a strength between the chick (0) and the dragon (4). Each finished game moves it: a win makes it
// stronger, a loss gentler. Within a game it also leans with the material: when you are behind it eases off a little,
// when you are ahead it tries harder, so games stay close.
const adaptive = {
  get() { return { rating: 1, games: 0, ...store.get('adaptive', {}) }; },
  rate(outcome) {
    const a = this.get(), before = a.rating;
    a.rating = Math.max(0, Math.min(LEVELS.length - 1, a.rating + (outcome === 'win' ? 0.5 : outcome === 'lose' ? -0.4 : 0.1)));
    a.games++;
    store.set('adaptive', a);
    return a.rating - before;
  },
};
function strength() {
  if (G.level !== 'adaptive') return G.level;
  const cap = G.chess.captured(), sum = (l) => l.reduce((a, p) => a + VALUE[p], 0);
  const humanLead = G.human === 'w' ? sum(cap.b) - sum(cap.w) : sum(cap.w) - sum(cap.b);
  return Math.max(0, Math.min(LEVELS.length - 1, adaptive.get().rating + Math.max(-0.8, Math.min(0.8, humanLead * 0.1))));
}

// ---------- the game ----------
const G = {
  id: 0, mode: null, chess: new Chess(), human: 'w', level: 1, over: null, thinking: false, hinting: false,
  room: null, roomGame: 0, trayCounts: { w: 0, b: 0 },
};
const board = new Board($('#board'), {
  fx, sound,
  canMove, isMine,
  targets: (sq) => G.chess.moves(sq).map((m) => ({ to: m.to, captured: m.captured })),
  isPromotion: (from, to) => G.chess.isPromotion(from, to),
  onMove: humanMove,
  trayPoint: (capturedColor) => {
    const tray = $(`.player[data-color="${capturedColor === 'w' ? 'b' : 'w'}"] .tray`);
    if (!tray) return null;
    const icons = tray.querySelectorAll('.ti'), r = (icons[icons.length - 1] || tray).getBoundingClientRect();
    return icons.length ? { x: r.right + 4, y: r.top + r.height / 2 } : { x: r.right - 12, y: r.top + r.height / 2 };
  },
  onCaptured: () => renderTrays(),
  label: (type) => t('piece.' + type),
});
board.faces = settings.faces; board.showMoves = settings.showMoves; board.motion = reducedMotion ? 0.35 : 1;

function canMove(color) {
  const c = G.chess;
  if (G.over || !G.mode || color !== c.side) return false;
  if (G.mode === 'ai') return color === G.human && !G.thinking;
  if (G.mode === 'local') return true;
  return G.room?.phase === PHASE.PLAYING && color === G.room.you;
}
function isMine(color) {
  if (G.mode === 'ai') return color === G.human;
  if (G.mode === 'online') return color === G.room?.you;
  return G.mode === 'local';
}
function myColor() { return G.mode === 'ai' ? G.human : G.mode === 'online' ? G.room?.you : G.chess.side; }

function humanMove({ from, to, promo }, { dropped = false } = {}) {
  if (!canMove(G.chess.side)) return false;
  const move = G.chess.move({ from, to, promo: promo || 'q' });
  if (!move) return false;
  if (G.mode === 'online') G.net.sendMove(G.chess.ply - 1, move);
  afterMove(move, { dropped });
  return true;
}

async function afterMove(move, { dropped = false } = {}) {
  const c = G.chess, id = G.id;
  const status = c.status(), check = c.checkSquare();
  if (G.mode !== 'online') { G.over = status.over ? status : null; save(); }
  renderPlayers(); renderMoves(); renderControls();
  buzz(move.captured ? 18 : 8);
  await board.play(move, c.board(), { dropped, check });
  if (id !== G.id) return;
  renderTrays();
  if (check >= 0 && !status.over) { banner(t('check'), 'check'); sound.check(); buzz([20, 40, 20]); }
  if (status.over && G.mode !== 'online') return endGame(status);
  if (G.mode === 'ai' && c.side !== G.human) aiMove();
  if (G.mode === 'local' && settings.autoFlip) { await wait(250); if (id === G.id && !G.over) board.setOrientation(c.side); renderPlayers(); }
}

async function aiMove() {
  const id = G.id, ply = G.chess.ply;
  G.thinking = true; renderPlayers();
  const t0 = performance.now();
  const m = await engine.think(G.chess, strength());
  const minDelay = 450 + Math.random() * 500 - (performance.now() - t0);
  if (minDelay > 0) await wait(minDelay);
  if (id !== G.id || G.chess.ply !== ply) return;   // a new game or an undo meanwhile
  G.thinking = false;
  const move = m && G.chess.move(m);
  renderPlayers();
  if (move) afterMove(move);
}

function newGame({ mode, human = 'w', level = 1, moves = [], orientation = null, intro = true }) {
  G.id++; G.mode = mode; G.human = human; G.level = level; G.thinking = false; G.over = null; G.hinting = false; G.resultShown = false; G.rated = false; G.adaptNote = '';
  G.chess = new Chess();
  for (const m of moves) if (!G.chess.move(m)) break;
  const st = G.chess.status();
  if (st.over && mode !== 'online') G.over = st;
  closeModal(); $('#emote-bar').hidden = true;
  show('game');
  layout();
  board.setOrientation(orientation || (mode === 'ai' ? human : mode === 'online' ? G.room.you : (settings.autoFlip ? G.chess.side : 'w')), false);
  board.set(G.chess.board(), { intro, check: G.chess.checkSquare(), last: G.chess.played[G.chess.ply - 1] || null });
  G.trayCounts = { w: 0, b: 0 };
  renderControls(); renderPlayers(); renderTrays(); renderMoves();
  $('#game-title').textContent = title();
  if (intro && moves.length === 0) sound.start();
  if (mode !== 'online') save();
  if (mode === 'ai' && G.chess.side !== human && !G.over) board.queue.then(() => wait(300)).then(() => { if (G.mode === 'ai') aiMove(); });
}
function title() {
  if (G.mode === 'ai') return levelLabel(G.level) + (G.level === 'adaptive' ? ` ${stars(adaptive.get().rating)}` : '');
  if (G.mode === 'local') return `👫 ${t('playLocal')}`;
  if (G.mode === 'online') return `🌍 ${G.room?.code || ''}`;
  return '';
}

function save() {
  if (G.mode !== 'ai' && G.mode !== 'local') return;
  if (G.over || !G.chess.ply) { store.set('save', null); return; }
  store.set('save', { mode: G.mode, human: G.human, level: G.level, moves: G.chess.played.map((m) => ({ from: m.from, to: m.to, promo: m.promo })), t: Date.now() });
}

async function endGame(status) {
  G.over = status; G.thinking = false;
  if (G.mode !== 'online') store.set('save', null);
  if (G.mode === 'ai' && G.level === 'adaptive' && !G.rated) {   // once per game (an undo and a second ending don't count again)
    G.rated = true;
    const d = adaptive.rate(outcomeFor());
    G.adaptNote = d > 0 ? t('adaptUp') : d < 0 ? t('adaptDown') : '';
    $('#game-title').textContent = title();
  }
  renderPlayers(); renderControls();
  const loser = status.result === 'w' ? 'b' : status.result === 'b' ? 'w' : null;
  if (status.reason === 'checkmate' && loser) {
    banner(t('reason.checkmate'), 'check');
    let ksq = -1;
    G.chess.board().forEach((p, i) => { if (p && p.type === 'k' && p.color === loser) ksq = i; });
    board.topple(ksq);
  }
  const id = G.id;
  await wait(status.reason === 'checkmate' ? 1300 : 600);
  if (id !== G.id) return;
  showResult();
}

function outcomeFor() {
  const r = G.over.result, me = myColor();
  if (r === 'draw') return 'draw';
  if (G.mode === 'local') return 'win';
  return r === me ? 'win' : 'lose';
}
function showResult() {
  if (!G.over) return;
  const r = G.over.result, kind = outcomeFor();
  let heading, cheer, trophy;
  if (kind === 'draw') { heading = t('draw'); cheer = t('drawCheer'); trophy = '🤝'; }
  else if (G.mode === 'local') { heading = r === 'w' ? t('whiteWins') : t('blackWins'); cheer = t('winCheer'); trophy = '🏆'; }
  else if (kind === 'win') { heading = t('youWin'); cheer = t('winCheer'); trophy = '🏆'; }
  else { heading = t('youLose'); cheer = t('loseCheer'); trophy = '🌈'; }
  const loserName = G.over.result === 'w' ? nameOf('b') : nameOf('w');
  const reason = t('reason.' + G.over.reason, { who: G.over.reason === 'resign' || G.over.reason === 'abandon' ? loserName : '' });
  const online = G.mode === 'online';
  const rm = online ? rematchState() : null;
  const card = openModal(`
    <button class="icon-btn" data-close style="position:absolute;right:12px;top:12px;width:40px;height:40px" aria-label="${t('close')}"><svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
    <div class="trophy">${trophy}</div>
    <h2>${heading}</h2>
    <p class="result-reason">${reason}</p>
    <p>${cheer}</p>
    ${G.adaptNote ? `<p class="adapt-note">🦎 ${G.adaptNote} <span class="stars">${stars(adaptive.get().rating)}</span></p>` : ''}
    ${rm?.note ? `<p class="rematch-note">${rm.note}</p>` : ''}
    <div class="actions">
      <button class="big-btn c-sun" data-again ${rm?.disabled ? 'disabled' : ''}><span class="bb-text"><b>${online ? (rm.mine ? t('rematchWaiting') : t('rematch')) : t('playAgain')}</b></span></button>
      <button class="big-btn c-white" data-home><span class="bb-text"><b>${t('home')}</b></span></button>
    </div>`);
  card.querySelector('[data-close]').onclick = () => closeModal();
  card.querySelector('[data-home]').onclick = () => { closeModal(); leaveGame(); };
  card.querySelector('[data-again]').onclick = () => {
    if (online) { G.net.rematch(); sound.tap(); return; }
    closeModal();
    if (G.mode === 'ai') newGame({ mode: 'ai', human: settings.side === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : G.human, level: G.level });
    else newGame({ mode: 'local' });
  };
  if (!G.resultShown) {
    G.resultShown = true;
    const p = $('.board-area').getBoundingClientRect();
    if (kind === 'win') { fx.confetti(); setTimeout(() => fx.confetti({ count: 90 }), 600); sound.win(); buzz([30, 60, 30, 60, 60]); }
    else if (kind === 'lose') { fx.float(p.left + p.width / 2, p.top + p.height * 0.7, '💖', 12); sound.lose(); }
    else { fx.float(p.left + p.width / 2, p.top + p.height * 0.7, '⭐', 12); sound.draw(); }
  }
}
function rematchState() {
  const room = G.room;
  if (!room) return { disabled: true };
  const mine = room.rematch[room.you === 'w' ? 0 : 1], theirs = room.rematch[room.you === 'w' ? 1 : 0];
  const gone = room.players.some((p) => !p);
  return { mine, disabled: mine || gone, note: gone ? t('friendLeft') : theirs ? t('rematchAsked') : '' };
}

async function leaveGame() {
  if (G.mode === 'online') {
    if (G.room?.phase === PHASE.PLAYING && !(await confirmBox(t('confirmLeave')))) return;
    G.net.leave(); store.set('online', null); G.room = null;
    $('#conn-pill').hidden = true;
  }
  G.id++; G.mode = null; G.thinking = false;
  show('home');
}

// ---------- players, trays, moves, controls ----------
function nameOf(color) {
  if (G.mode === 'local') return color === 'w' ? t('white') : t('black');
  if (G.mode === 'ai') return color === G.human ? playerName(profile.adj, profile.animal) : t('level.' + levelId(G.level));
  const p = G.room?.players[color === 'w' ? 0 : 1] || G.seen?.[color];   // (someone who left keeps their name)
  return p ? playerName(p.adj, p.animal) : '…';
}
function avatarOf(color) {
  if (G.mode === 'local') return pieceSVG(color, 'k', { faces: settings.faces });
  if (G.mode === 'ai') return color === G.human ? ANIMAL_EMOJI[profile.animal] : LEVEL_EMOJI[levelId(G.level)];
  const p = G.room?.players[color === 'w' ? 0 : 1];
  return p ? ANIMAL_EMOJI[p.animal] : '❔';
}
function renderPlayers() {
  const bottom = board.orientation, top = bottom === 'w' ? 'b' : 'w';
  for (const [el, color] of [[$('#player-top'), top], [$('#player-bottom'), bottom]]) {
    el.dataset.color = color;
    const turn = !G.over && G.chess.side === color && (G.mode !== 'online' || G.room?.phase === PHASE.PLAYING);
    el.classList.toggle('turn', turn);
    let sub = '', warn = false, dot = '';
    const mine = isMine(color) && G.mode !== 'local';
    if (G.mode === 'online') {
      const p = G.room?.players[color === 'w' ? 0 : 1];
      dot = !p ? 'gone' : p.state === SEAT.AWAY ? 'away' : '';
      if (!mine && !p) { sub = t('friendLeft'); warn = true; } else if (!mine && p.state === SEAT.AWAY) { sub = t('friendAway'); warn = true; }
    }
    if (!sub && turn) {
      if (G.mode === 'ai' && color !== G.human) sub = `${t('thinking')} <span class="bouncy-dots"><i></i><i></i><i></i></span>`;
      else if (mine) sub = t('yourTurn');
      else if (G.mode === 'local') sub = color === 'w' ? t('whiteTurn') : t('blackTurn');
      else sub = t('theirTurn');
    }
    const youTag = mine ? ` <small style="opacity:.6">(${t('you')})</small>` : '';
    const prevTray = el.querySelector('.tray');
    el.innerHTML = `<div class="avatar">${avatarOf(color)}</div><div class="p-text"><div class="p-name">${dot !== null && G.mode === 'online' ? `<span class="conn-dot ${dot}" style="display:inline-block;margin-right:6px"></span>` : ''}${nameOf(color)}${youTag}</div><div class="p-sub ${warn ? 'warn' : ''}">${sub}</div></div>`;
    el.appendChild(prevTray || Object.assign(document.createElement('div'), { className: 'tray' }));
  }
  $('#status').textContent = G.over ? '' : (G.chess.side === 'w' ? t('whiteTurn') : t('blackTurn'));
  $('#status').hidden = !!G.over;
}
// the captured pieces next to the player who took them, and the material lead
function renderTrays() {
  const cap = G.chess.captured();   // cap.w: white pieces taken (by black)
  const score = (list) => list.reduce((a, p) => a + VALUE[p], 0);
  const lead = score(cap.b) - score(cap.w);   // > 0: white is ahead
  for (const color of ['w', 'b']) {
    const tray = $(`.player[data-color="${color}"] .tray`);
    if (!tray) continue;
    const taken = cap[color === 'w' ? 'b' : 'w'];
    const prev = G.trayCounts[color] || 0;
    let html = '', last = '';
    taken.forEach((type, i) => {
      html += `<span class="ti ${i >= prev && prev < taken.length ? 'new' : ''} ${last && last !== type ? 'gap' : ''}">${pieceSVG(color === 'w' ? 'b' : 'w', type, { faces: false })}</span>`;
      last = type;
    });
    const adv = color === 'w' ? lead : -lead;
    if (adv > 0) html += `<span class="adv">+${adv}</span>`;
    tray.innerHTML = html;
    G.trayCounts[color] = taken.length;
  }
}
function renderMoves() {
  const ol = $('#movelist'), list = G.chess.played;
  let html = '';
  for (let i = 0; i < list.length; i += 2) {
    const n = i === list.length - 1 ? ' now' : '', n2 = i + 1 === list.length - 1 ? ' now' : '';
    html += `<li><span class="no">${i / 2 + 1}.</span><span class="mv${n}">${list[i].san}</span><span class="mv${n2}">${list[i + 1]?.san || ''}</span></li>`;
  }
  ol.innerHTML = html;
  ol.scrollTop = ol.scrollHeight;
}
function renderControls() {
  const online = G.mode === 'online';
  $('#btn-undo').hidden = online; $('#btn-hint').hidden = online; $('#btn-emote').hidden = !online;
  $('#btn-undo').disabled = !G.chess.ply || (G.mode === 'ai' && G.chess.ply === 1 && G.human === 'b');
  $('#btn-hint').disabled = !!G.over;
}

// ---------- controls ----------
$('#btn-undo').onclick = async () => {
  if (G.mode === 'online' || !G.chess.ply) return;
  sound.tap();
  G.id++; G.thinking = false; G.hinting = false;
  const c = G.chess;
  if (G.mode === 'ai') {
    c.undo();
    if (c.side !== G.human && c.ply) c.undo();   // take back the computer's reply and your move
  } else c.undo();
  G.over = null; G.resultShown = false; closeModal();
  save();
  renderPlayers(); renderControls(); renderMoves();
  await board.morph(c.board(), { check: c.checkSquare(), last: c.played[c.ply - 1] || null });
  renderTrays();
  if (G.mode === 'local' && settings.autoFlip) { board.setOrientation(c.side); renderPlayers(); }
  if (G.mode === 'ai' && c.side !== G.human) aiMove();
};
$('#btn-hint').onclick = async () => {
  if (G.over || G.hinting || !canMove(G.chess.side)) return;
  sound.tap();
  G.hinting = true;
  const id = G.id, ply = G.chess.ply;
  const m = await engine.think(G.chess, 3);
  G.hinting = false;
  if (id !== G.id || ply !== G.chess.ply) return;
  if (m) { board.showHint(m.from, m.to); sound.select(); } else toast(t('noHint'));
};
$('#btn-flip').onclick = () => { sound.tap(); board.setOrientation(board.orientation === 'w' ? 'b' : 'w').then(() => { renderPlayers(); renderTrays(); }); renderPlayers(); renderTrays(); };
$('#btn-emote').onclick = () => {
  const bar = $('#emote-bar');
  bar.hidden = !bar.hidden;
  if (!bar.hidden) bar.innerHTML = EMOTES.map((e, i) => `<button data-e="${i}" aria-label="${e}">${e}</button>`).join('');
};
$('#emote-bar').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  G.net?.emote(+b.dataset.e); $('#emote-bar').hidden = true;
};
$('#btn-home').onclick = () => { sound.tap(); leaveGame(); };
$('#btn-sound').onclick = () => { settings.sound = !settings.sound; saveSettings(); applySettings(); if (settings.sound) { sound.unlock(); sound.tap(); } toast(settings.sound ? t('soundOn') : t('soundOff'), 1200); };
$('#btn-menu').onclick = () => {
  sound.tap();
  const items = [];
  if (G.mode !== 'online') items.push(['new', '✨', t('newGame')]);
  if (G.mode === 'ai') items.push(['level', LEVEL_EMOJI[levelId(G.level)], `${t('difficulty')}: ${t('level.' + levelId(G.level))}`]);
  items.push(['flip', '🔄', t('flip')]);
  if (G.mode !== 'local' && !G.over && (G.mode === 'ai' || G.room?.phase === PHASE.PLAYING)) items.push(['resign', '🏳️', t('resign'), 'danger']);
  items.push(['settings', '⚙️', t('settings')], ['home', '🏠', t('home')]);
  const card = openModal(`<h2>${t('menu')}</h2><div class="menu-list">${items.map(([k, i, l, cls = '']) => `<button class="menu-item ${cls}" data-k="${k}"><span class="mi-i">${i}</span>${l}</button>`).join('')}</div>`);
  card.onclick = async (e) => {
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (!k) return;
    closeModal(); await wait(200);
    if (k === 'new') { if (G.mode === 'ai') openAISetup(); else newGame({ mode: 'local' }); }
    else if (k === 'flip') $('#btn-flip').click();
    else if (k === 'level') openDifficulty();
    else if (k === 'settings') openSettings();
    else if (k === 'home') leaveGame();
    else if (k === 'resign' && await confirmBox(t('confirmResign'))) {
      if (G.mode === 'online') G.net.resign();
      else { G.id++; endGame({ over: true, result: G.human === 'w' ? 'b' : 'w', reason: 'resign' }); }
    }
  };
};

// change the computer's difficulty in the middle of a game: its next move uses the new one
function openDifficulty() {
  const card = openModal(`<h2>${t('difficulty')}</h2><p>${t('difficultyNow')}</p><div class="levels compact">${levelCards(G.level)}</div>`);
  card.querySelector('.levels').onclick = (e) => {
    const b = e.target.closest('.level'); if (!b) return;
    sound.select();
    G.level = settings.level = parseLevel(b.dataset.level); saveSettings(); save();
    $('#game-title').textContent = title(); renderPlayers();
    closeModal();
    toast(`${levelLabel(G.level)} ✓`, 1600);
  };
}

// ---------- layout: the biggest board that fits, beside or between the players ----------
function layout() {
  const sc = $('#screen-game'), g = $('#game');
  if (!sc.classList.contains('active')) return;
  const cs = getComputedStyle(sc);
  const W = sc.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const H = sc.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  let size, wide = false, compact = false;
  const side = Math.max(250, Math.min(340, W * 0.32)), gap = Math.max(14, Math.min(30, W * 0.025));
  const wideSize = Math.min(H * 0.955, W - side - gap);   // (room for the frame's shadow)
  const tallSize = Math.min(W, H - 262);
  if (W > H * 1.05 && wideSize >= Math.min(tallSize, 600) * 0.92 && wideSize > 240) { wide = true; size = wideSize; }
  else {
    size = tallSize;
    if (size < Math.min(W, 340)) { compact = true; size = Math.min(W, H - 196); }
  }
  size = Math.max(200, Math.floor(size / 8) * 8);
  g.style.setProperty('--board', `${size}px`);
  g.classList.toggle('wide', wide); g.classList.toggle('compact', compact);
}
addEventListener('resize', layout);
visualViewport?.addEventListener('resize', layout);

// ---------- settings ----------
function applySettings() {
  document.body.dataset.theme = settings.theme;
  document.body.classList.toggle('muted', !settings.sound);
  sound.setOn(settings.sound);
  if (board.faces !== settings.faces) { board.setFaces(settings.faces); tutorial.setFaces(settings.faces); }
  board.showMoves = settings.showMoves; board.paintMarks();
  renderLogo();
}
function openSettings() {
  const sw = (k) => `<button class="switch" role="switch" aria-checked="${settings[k]}" data-sw="${k}" aria-label="${k}"></button>`;
  const card = openModal(`<h2>${t('settings')}</h2>
    <div class="setting"><span>${t('language')}</span><div class="seg"><button data-lang="en" aria-pressed="${getLang() === 'en'}">English</button><button data-lang="sv" aria-pressed="${getLang() === 'sv'}">Svenska</button></div></div>
    <div class="setting"><span>${t('sound')}</span>${sw('sound')}</div>
    <div class="setting"><span>${t('faces')}</span>${sw('faces')}</div>
    <div class="setting"><span>${t('showMoves')}</span>${sw('showMoves')}</div>
    <div class="setting"><span>${t('autoFlip')}</span>${sw('autoFlip')}</div>
    <div class="setting"><span>${t('boardTheme')}</span><div class="themes">${Object.entries(THEMES).map(([k, [l, d]]) => `<button class="theme-sw" style="--l:${l};--d:${d}" data-theme="${k}" aria-pressed="${settings.theme === k}" aria-label="${t('theme.' + k)}" title="${t('theme.' + k)}"><i></i><i></i><i></i><i></i></button>`).join('')}</div></div>
    <div class="actions"><button class="big-btn c-sun" data-close><span class="bb-text"><b>${t('close')}</b></span></button></div>`);
  card.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    sound.tap();
    if (b.dataset.close !== undefined) return closeModal();
    if (b.dataset.lang) { setLang(b.dataset.lang); closeModal(); setTimeout(openSettings, 200); return; }
    if (b.dataset.sw) { settings[b.dataset.sw] = !settings[b.dataset.sw]; b.setAttribute('aria-checked', settings[b.dataset.sw]); if (b.dataset.sw === 'sound' && settings.sound) sound.unlock(); }
    if (b.dataset.theme) { settings.theme = b.dataset.theme; $$('.theme-sw', card).forEach((x) => x.setAttribute('aria-pressed', x === b)); }
    saveSettings(); applySettings();
    if (G.mode) { renderPlayers(); renderTrays(); }
  };
}

// ---------- home ----------
function renderLogo() {
  const title = $('#home-title');
  title.style.setProperty('--len', [...t('appName')].length);
  title.innerHTML = [...t('appName')].map((ch, i) => (ch === ' ' ? ' ' : `<span class="ch" style="--n:${i}">${ch}</span>`)).join('');
  $('.lp1').innerHTML = pieceSVG('b', 'n', { faces: settings.faces });
  $('.lp2').innerHTML = pieceSVG('w', 'k', { faces: settings.faces });
  $('.lp3').innerHTML = pieceSVG('w', 'p', { faces: settings.faces });
  $('#btn-lang .flag').className = `flag ${getLang() === 'en' ? 'sv' : 'en'}`;   // the flag shows the language you switch to
  $('#btn-lang').title = getLang() === 'en' ? 'Svenska' : 'English';
}
// this tab's own seat first (two tabs of one browser share localStorage, not sessionStorage)
const sessionToken = () => { try { return sessionStorage.getItem('chesspals.token') || ''; } catch { return ''; } };
function refreshContinue() {
  const s = store.get('save'), on = store.get('online');
  const btn = $('#btn-continue');
  if (on && Date.now() - on.t < 10 * 60000) {
    btn.hidden = false; $('#continue-sub').textContent = `🌍 ${on.code}`;
    btn.onclick = () => { sound.tap(); startOnline('resume', { token: sessionToken() || on.token }); };
  } else if (s && s.moves?.length) {
    btn.hidden = false;
    $('#continue-sub').textContent = s.mode === 'ai' ? levelLabel(s.level) : `👫 ${t('playLocal')}`;
    btn.onclick = () => { sound.tap(); newGame({ mode: s.mode, human: s.human, level: s.level, moves: s.moves, intro: false }); };
  } else btn.hidden = true;
}
$('#btn-ai').onclick = () => { sound.unlock(); sound.tap(); openAISetup(); };
$('#btn-local').onclick = () => { sound.unlock(); sound.tap(); newGame({ mode: 'local' }); };
$('#btn-online').onclick = () => { sound.unlock(); sound.tap(); openLobby(); };
$('#btn-settings').onclick = () => { sound.unlock(); sound.tap(); openSettings(); };
$('#btn-lang').onclick = () => { sound.unlock(); sound.tap(); setLang(getLang() === 'en' ? 'sv' : 'en'); };
$$('[data-back]').forEach((b) => { b.onclick = () => { sound.tap(); cancelOnline(); show('home'); }; });

// ---------- computer setup ----------
function openAISetup() {
  const levels = $('#levels');
  levels.innerHTML = levelCards(settings.level);
  $$('.side-pc [data-pc], .side-pc[data-pc]').forEach((el) => { el.innerHTML = pieceSVG(el.dataset.pc[0], el.dataset.pc[1], { faces: settings.faces }); });
  paintSides();
  show('ai');
}
// the difficulty choices: the adaptive chameleon first, then the five fixed levels
function levelCards(selected) {
  const card = (lv, i, starsText) => `<button class="level ${lv === 'adaptive' ? 'adaptive' : ''}" role="radio" style="--i:${i}" data-level="${lv}" aria-checked="${selected === lv}"><span class="em">${LEVEL_EMOJI[levelId(lv)]}</span><b>${t('level.' + levelId(lv))}</b><span class="stars">${starsText}</span><small>${t('level.' + levelId(lv) + '.d')}</small></button>`;
  return card('adaptive', 0, stars(adaptive.get().rating)) + LEVELS.map((lv, i) => card(i, i + 1, stars(i))).join('');
}
const parseLevel = (v) => (v === 'adaptive' ? 'adaptive' : +v);
function paintSides() { $$('#sides .side').forEach((b) => b.setAttribute('aria-checked', b.dataset.side === settings.side)); }
$('#levels').onclick = (e) => {
  const b = e.target.closest('.level'); if (!b) return;
  settings.level = parseLevel(b.dataset.level); saveSettings(); sound.select();
  $$('#levels .level').forEach((x) => x.setAttribute('aria-checked', x === b));
};
$('#sides').onclick = (e) => { const b = e.target.closest('.side'); if (!b) return; settings.side = b.dataset.side; saveSettings(); sound.select(); paintSides(); };
$('#btn-start-ai').onclick = () => {
  sound.tap();
  const human = settings.side === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : settings.side;
  newGame({ mode: 'ai', human, level: settings.level });
};

// ---------- online ----------
function renderMe() {
  $('#me-avatar').textContent = ANIMAL_EMOJI[profile.animal];
  $('#me-name').textContent = playerName(profile.adj, profile.animal);
  $('#radar-me').textContent = ANIMAL_EMOJI[profile.animal];
}
function lobbyPanel(which) {
  for (const id of ['main', 'join', 'wait', 'search']) $(`#lobby-${id}`).hidden = id !== which;
  $('.me-card').hidden = which === 'wait';
}
function openLobby(code = '') {
  renderMe(); lobbyPanel('main'); netNote('');
  show('online');
  if (!navigator.onLine) netNote(t('offline'));
  if (code) openJoin(code);
}
function netNote(msg) { const n = $('#net-note'); n.textContent = msg; n.hidden = !msg; }
$('#btn-reroll').onclick = () => {
  profile = rollName(); store.set('profile', profile); renderMe(); sound.pop();
  $('#me-avatar').animate([{ transform: 'scale(0.4) rotate(-40deg)' }, { transform: 'scale(1.2) rotate(10deg)' }, { transform: 'scale(1)' }], { duration: 450, easing: 'ease-out' });
};
$('#btn-create').onclick = () => { sound.tap(); startOnline('create'); };
$('#btn-quick').onclick = () => { sound.tap(); startOnline('quick'); };
$('#btn-join-open').onclick = () => { sound.tap(); openJoin(''); };
function openJoin(code) {
  lobbyPanel('join');
  const boxes = $$('#code-boxes input');
  boxes.forEach((b, i) => { b.value = code[i] || ''; });
  setTimeout(() => boxes[Math.min(code.length, 3)].focus(), 60);
}
$('#code-boxes').addEventListener('input', (e) => {
  const boxes = $$('#code-boxes input'), i = boxes.indexOf(e.target);
  const v = normalizeCode(e.target.value);
  if (v.length > 1) {   // pasted the whole code
    [...v].forEach((ch, k) => { if (boxes[i + k]) boxes[i + k].value = ch; });
    boxes[Math.min(3, i + v.length)].focus();
  } else { e.target.value = v; if (v && i < 3) boxes[i + 1].focus(); }
  if (boxes.every((b) => b.value)) $('#btn-join').focus();
});
$('#code-boxes').addEventListener('keydown', (e) => {
  const boxes = $$('#code-boxes input'), i = boxes.indexOf(e.target);
  if (e.key === 'Backspace' && !e.target.value && i > 0) { boxes[i - 1].focus(); boxes[i - 1].value = ''; e.preventDefault(); }
});
$('#lobby-join').onsubmit = (e) => {
  e.preventDefault();
  const code = normalizeCode($$('#code-boxes input').map((b) => b.value).join(''));
  if (!validCode(code)) { const b = $('#code-boxes'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); sound.illegal(); return; }
  sound.tap();
  startOnline('join', { code });
};
$$('[data-lobby-cancel]').forEach((b) => { b.onclick = () => { sound.tap(); cancelOnline(); lobbyPanel('main'); }; });
$('#btn-share').onclick = async () => {
  const code = G.net?.code, url = `${location.origin}/?join=${code}`;
  const text = t('shareText', { code });
  try {
    if (navigator.share) await navigator.share({ title: t('appName'), text, url });
    else { await navigator.clipboard.writeText(`${text}\n${url}`); toast(t('copied')); }
  } catch { /* cancelled */ }
};

function ensureNet() {
  if (G.net) return G.net;
  G.net = new ChessNet({
    welcome: (w) => { store.set('online', { token: G.net.token, code: w.code, t: Date.now() }); },
    snapshot: () => {},
    state: onRoom,
    emote: ({ color, emote }) => {
      const card = $(`.player[data-color="${color}"]`);
      if (!card) return;
      const el = Object.assign(document.createElement('div'), { className: 'emote-float', textContent: emote });
      card.appendChild(el); setTimeout(() => el.remove(), 2300);
      sound.pop();
    },
    kicked: (reason) => {
      store.set('online', null);
      $('#conn-pill').hidden = true;
      if (reason === 'outdated') { toast(t('kick.outdated')); reloadForUpdate({ key: 'chesspals.reload' }); return; }
      toast(t('kick.' + reason), 3200);
      if (screen() === 'game' && G.mode === 'online') { G.mode = null; show('online'); }
      if (screen() === 'online') lobbyPanel('main');
      else if (screen() !== 'online') openLobby();
    },
    status: (state) => {
      const pill = $('#conn-pill');
      const online = G.mode === 'online' || screen() === 'online';
      if (state === 'reconnecting' && online) { pill.innerHTML = `<span class="bouncy-dots"><i></i><i></i><i></i></span> ${t('reconnecting')}`; pill.hidden = false; }
      else pill.hidden = true;
    },
  });
  return G.net;
}
function startOnline(intent, { code = '', token = null } = {}) {
  if (!navigator.onLine) { openLobby(); netNote(t('offline')); return; }
  const net = ensureNet();
  G.room = null; G.roomGame = 0;
  if (screen() !== 'online') { renderMe(); show('online'); }
  if (intent === 'quick') lobbyPanel('search');
  else if (intent === 'create') { lobbyPanel('wait'); $('#code-show').innerHTML = '<span style="--n:0">·</span><span style="--n:1">·</span><span style="--n:2">·</span><span style="--n:3">·</span>'; }
  netNote(intent === 'join' || intent === 'resume' ? t('connecting') : '');
  net.start({ intent, code, adj: profile.adj, animal: profile.animal, token });
}
function cancelOnline() {
  if (G.net && G.net.state !== 'idle') { G.net.leave(); store.set('online', null); }
  G.room = null; netNote(''); $('#conn-pill').hidden = true;
}

function onRoom(room) {
  const first = !G.room || G.room.code !== room.code;
  if (first) G.seen = {};
  room.players.forEach((p, i) => { if (p) G.seen[i ? 'b' : 'w'] = p; });
  G.room = room;
  store.set('online', { token: G.net.token, code: room.code, t: Date.now() });
  netNote('');
  if (room.phase === PHASE.WAITING) {
    if (G.mode === 'online' && screen() === 'game') { renderPlayers(); return; }
    if (G.net.intent !== undefined && $('#lobby-search').hidden) {
      lobbyPanel('wait');
      $('#code-show').innerHTML = [...room.code].map((ch, i) => `<span style="--n:${i}">${ch}</span>`).join('');
    }
    if (first) sound.pop();
    return;
  }
  // a new game (the first, or a rematch), or this page just opened onto a running one
  if (G.mode !== 'online' || G.roomGame !== room.game || screen() !== 'game') {
    G.roomGame = room.game; G.resultShown = false;
    sound.unlock();
    newGame({ mode: 'online', moves: room.moves, intro: room.moves.length === 0 });
    if (room.phase === PHASE.OVER) { G.over = { over: true, result: room.result, reason: room.reason }; G.resultShown = true; renderPlayers(); showResult(); }
    else if (room.moves.length === 0) banner(room.you === 'w' ? t('yourTurn') : t('theirTurn'));
    return;
  }
  // the same game: play the opponent's move, or catch up
  const c = G.chess, moves = room.moves, have = c.played;
  const same = (a, b) => a.from === b.from && a.to === b.to && (a.promo || null) === (b.promo || null);
  const prefix = have.every((m, i) => moves[i] && same(m, moves[i]));
  if (prefix && moves.length === have.length + 1) {
    const move = c.move(moves[moves.length - 1]);
    if (move) afterMove(move);
  } else if (!(prefix && moves.length === have.length)) {
    G.chess = new Chess();
    for (const m of moves) G.chess.move(m);
    board.morph(G.chess.board(), { check: G.chess.checkSquare(), last: G.chess.played[G.chess.ply - 1] || null }).then(renderTrays);
    renderMoves();
  }
  if (room.phase === PHASE.OVER && !G.over) {
    const st = { over: true, result: room.result, reason: room.reason };
    board.queue.then(() => endGame(st));
    G.over = st;
  } else if (room.phase === PHASE.OVER && G.resultShown && !$('#modal').hidden) showResult();   // rematch flags changed
  renderPlayers(); renderControls();
}

// ---------- learn to play ----------
const tutorial = createTutorial({
  fx, sound, t, store, show, faces: () => settings.faces,
  onPlay: () => newGame({ mode: 'ai', human: 'w', level: 0 }),   // a first real game, against the chick
});
$('#btn-learn').onclick = () => { sound.unlock(); sound.tap(); tutorial.open(); };

// ---------- language ----------
onLang(() => {
  renderLogo();
  if (screen() === 'learn') tutorial.refresh();
  if (screen() === 'ai') openAISetup();
  if (screen() === 'online') renderMe();
  if (G.mode) { renderPlayers(); $('#game-title').textContent = title(); }
  refreshContinue();
});

// ---------- PWA ----------
registerWorker({ onUpdate: () => { if (!G.mode) location.reload(); else toast(t('updateReady'), 4000); } });
installPrompt((prompt) => {
  const b = $('#btn-install');
  b.hidden = false;
  b.onclick = () => { prompt(); b.hidden = true; };
});
addEventListener('offline', () => { if (screen() === 'online') netNote(t('offline')); });
addEventListener('online', () => { if (screen() === 'online') netNote(''); });

// ---------- start ----------
setLang(detectLanguage(), false);
applySettings();
const joinParam = new URLSearchParams(location.search).get('join');
if (joinParam) {
  history.replaceState(null, '', '/');
  const code = normalizeCode(joinParam);
  show('home');
  if (validCode(code)) { renderMe(); show('online'); startOnline('join', { code }); } else openLobby(code);
} else show('home');
window.CHESSPALS = { G, board, fx, sound, settings, newGame };   // (for poking at from the console)
