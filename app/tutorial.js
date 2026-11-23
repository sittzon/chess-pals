// "Learn to play": a lesson per piece, taught by Professor Owl. The child taps the piece (where it can go is always
// shown), then moves it around to collect every star. Finished lessons get a tick; after the last one the owl
// suggests a first real game against the Chick.
import { Board } from './board.js';
import { pieceSVG } from './pieces.js';
import { LESSONS, lessonTargets, lessonMove, lessonStuck } from '../shared/lessons.js';

const $ = (s) => document.querySelector(s);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function createTutorial({ fx, sound, t, store, show, onPlay, faces }) {
  const L = { lesson: null, index: -1, pieces: {}, at: -1, stars: [], busy: false, done: false, id: 0 };
  const learned = () => store.get('learned', {});

  const board = new Board($('#learn-board'), {
    fx, sound,
    canMove: (color) => color === 'w' && !L.busy && !L.done,
    canPick: (sq) => sq === L.at,
    sticky: true,   // the piece stays picked up, so its moves always show
    isMine: () => true,
    targets: (sq) => (sq === L.at ? lessonTargets(L.pieces, sq) : []),
    isPromotion: () => false,   // (a pawn on the far side simply becomes a queen)
    onMove: ({ from, to }, { dropped }) => {
      if (L.busy || L.done || from !== L.at || !lessonTargets(L.pieces, from).some((m) => m.to === to)) return false;
      play(from, to, dropped);
      return true;
    },
    label: (type) => t('piece.' + type),
  });
  board.faces = faces();
  const boardArray = () => { const a = new Array(64).fill(null); for (const [sq, p] of Object.entries(L.pieces)) a[sq] = { color: p[0], type: p[1] }; return a; };

  async function play(from, to, dropped) {
    const id = L.id;
    L.busy = true;
    const { pieces, move } = lessonMove(L.pieces, from, to);
    L.pieces = pieces; L.at = to;
    const got = L.stars.includes(to);
    L.stars = L.stars.filter((s) => s !== to);
    await board.play(move, boardArray(), { dropped });
    if (id !== L.id) return;
    if (got) { board.collectToken(to); sound.pop(); renderCount(true); }
    L.busy = false;
    if (!L.stars.length) return finish();
    if (lessonStuck(L.pieces, L.at, L.stars)) {
      say(t('lessonStuck')); sound.illegal();
      await wait(2200);
      if (id === L.id) start(L.index, false);
      return;
    }
    board.select(L.at);
  }

  async function finish() {
    L.done = true;
    const id = L.id;
    store.set('learned', { ...learned(), [L.lesson.id]: true });
    board.clearSelection();
    say(t('lessonDone', { piece: t('def.' + L.lesson.id) }), 'happy');
    sound.win(); fx.confetti({ count: 120 });
    await wait(700);
    if (id !== L.id) return;
    const last = L.index === LESSONS.length - 1;
    const next = $('#lesson-next');
    next.hidden = false;
    next.querySelector('b').textContent = last ? t('playChick') : t('nextLesson');
    next.onclick = () => { sound.tap(); if (last) onPlay(); else start(L.index + 1); };
    if (last && LESSONS.every((l) => learned()[l.id])) say(t('allLearned'), 'happy');
  }

  function say(text, mood = '') {
    const b = $('#lesson-text');
    b.textContent = text;
    b.className = `bubble ${mood}`;
    b.animate([{ transform: 'scale(0.85)', opacity: 0.4 }, { transform: 'scale(1.04)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' });
    $('#teacher-face').animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-12deg) translateY(-6px)' }, { transform: 'rotate(8deg)' }, { transform: 'rotate(0)' }], { duration: 600, easing: 'ease-in-out' });
  }
  function renderCount(bump = false) {
    const total = L.lesson.stars.length, have = total - L.stars.length;
    const el = $('#star-count');
    el.innerHTML = Array.from({ length: total }, (_, i) => `<span class="${i < have ? 'got' : ''}">★</span>`).join('');
    if (bump) el.children[have - 1]?.animate([{ transform: 'scale(2.2) rotate(-30deg)' }, { transform: 'scale(1)' }], { duration: 450, easing: 'cubic-bezier(.3,1.6,.5,1)' });
  }

  // one lesson: the board, the stars, the owl's explanation; the piece is picked up at once so its moves show
  function start(index, intro = true) {
    L.id++; L.index = index; L.lesson = LESSONS[index];
    L.pieces = { ...L.lesson.pieces }; L.at = L.lesson.piece; L.stars = [...L.lesson.stars]; L.busy = false; L.done = false;
    $('#lesson-list').hidden = true; $('#lesson').hidden = false; $('#lesson-next').hidden = true;
    $('#learn-title').textContent = t('piece.' + L.lesson.id);
    show('learn');
    layout();
    board.faces = faces();
    board.set(boardArray(), { intro });
    board.setTokens(L.stars);
    renderCount();
    say(t('lesson.' + L.lesson.id));
    const id = L.id;
    board.queue.then(() => wait(intro ? 500 : 150)).then(() => { if (id === L.id) { board.select(L.at); const p = board.screenPoint(L.at); fx.sparkle(p.x, p.y, p.size * 0.7, 10); } });
  }

  function list() {
    L.id++; L.lesson = null;
    const done = learned();
    $('#learn-title').textContent = t('learn');
    $('#lesson-list').hidden = false; $('#lesson').hidden = true;
    $('#lesson-list').innerHTML = `<div class="teacher"><div class="teacher-face">🦉</div><div class="bubble">${t('learnIntro')}</div></div><div class="lesson-cards">${LESSONS.map((l, i) => `
      <button class="lesson-card ${done[l.id] ? 'done' : ''}" data-i="${i}" style="--i:${i}">
        <span class="lc-pc">${pieceSVG('w', l.id, { faces: faces() })}</span><b>${t('piece.' + l.id)}</b>${done[l.id] ? '<span class="tick">✓</span>' : ''}
      </button>`).join('')}</div>`;
    show('learn');
  }
  $('#lesson-list').addEventListener('click', (e) => { const b = e.target.closest('.lesson-card'); if (b) { sound.unlock(); sound.tap(); start(+b.dataset.i); } });
  $('#lesson-restart').onclick = () => { sound.tap(); start(L.index, false); };
  $('#learn-back').onclick = () => { sound.tap(); if (L.lesson) list(); else show('home'); };

  // the board as big as fits under the owl and above the buttons
  function layout() {
    const el = $('#lesson');
    if (el.hidden) return;
    const sc = $('#screen-learn'), cs = getComputedStyle(sc);
    const W = Math.min(560, sc.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
    // what is left after the heading (60), the owl, the bar (64), the gaps (3 x 12) and the frame's shadow
    const H = (sc.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 60 - $('.lesson .teacher').offsetHeight - 64 - 36) / 1.05;
    const size = Math.max(200, Math.floor(Math.min(W, H) / 8) * 8);
    el.style.setProperty('--board', `${size}px`);
  }
  addEventListener('resize', layout);

  return { open: list, start, refresh: () => { if (L.lesson) { say(t('lesson.' + L.lesson.id)); $('#learn-title').textContent = t('piece.' + L.lesson.id); } else if (!$('#lesson-list').hidden) list(); }, setFaces: (on) => board.setFaces(on) };
}
