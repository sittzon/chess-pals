// The online game end to end: a real server and headless clients (Node's WebSocket) on the same ChessNet the page uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChessServer } from '../server.js';
import { ChessNet } from '../app/net.js';
import { sqIndex } from '../shared/chess.js';

const sq = (s) => sqIndex(s);
function client(port) {
  const c = { states: [], emotes: [], kicks: [] };
  c.net = new ChessNet({ welcome: () => {}, snapshot: () => {}, state: (s) => c.states.push(s), emote: (e) => c.emotes.push(e), kicked: (k) => c.kicks.push(k) }, { url: `ws://127.0.0.1:${port}/ws` });
  return c;
}
const until = async (fn, ms = 3000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 10)); } };
const last = (c) => c.states[c.states.length - 1];

test('two players meet by code, play to checkmate, and rematch with colours swapped', async () => {
  const srv = await createChessServer({ port: 0 });
  const a = client(srv.port), b = client(srv.port);
  try {
    a.net.start({ intent: 'create', adj: 3, animal: 5 });
    await until(() => last(a)?.phase === 0);
    const code = last(a).code;
    assert.match(code, /^[A-Z]{4}$/);
    b.net.start({ intent: 'join', code: code.toLowerCase(), adj: 1, animal: 2 });
    await until(() => last(a)?.phase === 1 && last(b)?.phase === 1);
    assert.equal(last(a).you, 'w'); assert.equal(last(b).you, 'b');
    assert.deepEqual(last(b).players[0], { state: 1, adj: 3, animal: 5 });

    // an illegal move and a move out of turn change nothing
    b.net.sendMove(0, { from: sq('e7'), to: sq('e5') });
    a.net.sendMove(0, { from: sq('e2'), to: sq('e5') });
    await until(() => a.states.length >= 3);
    assert.equal(last(a).moves.length, 0);

    const plays = [['f2', 'f3', a], ['e7', 'e5', b], ['g2', 'g4', a], ['d8', 'h4', b]];
    for (const [i, [f, t, who]] of plays.entries()) {
      who.net.sendMove(i, { from: sq(f), to: sq(t) });
      await until(() => last(a).moves.length === i + 1 && last(b).moves.length === i + 1);
    }
    assert.equal(last(a).phase, 2); assert.equal(last(a).result, 'b'); assert.equal(last(a).reason, 'checkmate');

    b.net.emote(5);
    await until(() => a.emotes.length === 1);
    assert.deepEqual(a.emotes[0], { color: 'b', emote: '🎉' });

    a.net.rematch(); b.net.rematch();
    await until(() => last(a).phase === 1 && last(a).game === 2);
    assert.equal(last(a).you, 'b'); assert.equal(last(b).you, 'w');
    assert.equal(last(a).moves.length, 0);
  } finally { a.net.close(); b.net.close(); await srv.close(); }
});

test('a dropped player comes back to the same seat; unknown codes are refused', async () => {
  const srv = await createChessServer({ port: 0 });
  const a = client(srv.port), b = client(srv.port), c = client(srv.port);
  try {
    a.net.start({ intent: 'quick' });
    b.net.start({ intent: 'quick' });
    await until(() => last(a)?.phase === 1 && last(b)?.phase === 1);
    assert.equal(last(a).code, last(b).code, 'quick match pairs the two');
    a.net.sendMove(0, { from: sq('e2'), to: sq('e4') });
    await until(() => last(b).moves.length === 1);

    // the socket dies; the Connection reconnects with its token and gets the seat back
    for (const s of srv.sockets.conns) if (s === [...srv.rooms.rooms.values()][0].seats[0].conn) s.terminate();
    await until(() => last(b).players[0].state === 2);
    await until(() => last(b).players[0].state === 1, 6000);
    assert.equal(last(a).moves.length, 1); assert.equal(last(a).you, 'w');

    c.net.start({ intent: 'join', code: 'ZZZZ' });
    await until(() => c.kicks.length === 1);
    assert.equal(c.kicks[0], 'notFound');
    c.net.start({ intent: 'join', code: last(a).code });
    await until(() => c.kicks.length === 2);
    assert.equal(c.kicks[1], 'full');
  } finally { a.net.close(); b.net.close(); c.net.close(); await srv.close(); }
});

test('resigning and leaving end the game for the other player', async () => {
  const srv = await createChessServer({ port: 0 });
  const a = client(srv.port), b = client(srv.port);
  try {
    a.net.start({ intent: 'create' });
    await until(() => last(a));
    b.net.start({ intent: 'join', code: last(a).code });
    await until(() => last(a).phase === 1);
    a.net.resign();
    await until(() => last(b).phase === 2);
    assert.equal(last(b).result, 'b'); assert.equal(last(b).reason, 'resign');
    a.net.rematch(); b.net.rematch();
    await until(() => last(b).phase === 1);
    b.net.leave();
    await until(() => last(a).phase === 2 && last(a).players.some((p) => !p));
    assert.equal(last(a).reason, 'abandon');
  } finally { a.net.close(); b.net.close(); await srv.close(); }
});
