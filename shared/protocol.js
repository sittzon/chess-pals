// The online game's messages, read and written by the server and the browser (binary, on fieldkit's wire codec).
//
// Chess is small, so after every change the server sends each player the whole room: who sits where, the moves so
// far, the result. A client that missed something simply gets the next state; there is nothing to reconcile.
//
// Names are never typed: a player is "<adjective> <animal>" picked from fixed lists (two indices on the wire), so
// each side shows them in its own language and nobody can write anything unkind. No chat either: only emotes.
import { Writer } from '../fieldkit/wire/codec.js';

export const VERSION = 1;
export const C = { HELLO: 1, MOVE: 2, RESIGN: 3, REMATCH: 4, EMOTE: 5, LEAVE: 6, PING: 7, ACK: 8 };
export const S = { WELCOME: 1, STATE: 2, EMOTE: 3, KICK: 4, PONG: 5, SNAPSHOT: 250, DELTA: 251 };   // (no snapshots: Connection wants the types)
export const INTENT = { RESUME: 0, CREATE: 1, JOIN: 2, QUICK: 3 };
export const KICK = { NOT_FOUND: 1, FULL: 2, OUTDATED: 3, GONE: 4, BAD: 5, REPLACED: 6 };
export const KICK_NAME = { 1: 'notFound', 2: 'full', 3: 'outdated', 4: 'gone', 5: 'bad', 6: 'replaced' };
export const PHASE = { WAITING: 0, PLAYING: 1, OVER: 2 };
export const RESULT = ['', 'w', 'b', 'draw'];
export const REASONS = ['', 'checkmate', 'stalemate', 'fifty', 'repetition', 'material', 'resign', 'abandon'];
export const SEAT = { EMPTY: 0, HERE: 1, AWAY: 2 };
export const EMOTES = ['👋', '👍', '😄', '😮', '🤔', '🎉', '❤️', '😅'];
export const NAME_COUNTS = { adjectives: 24, animals: 24 };
// room codes: four consonants (no vowels, so no words; no look-alikes)
export const CODE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ';
export const CODE_LENGTH = 4;
export const normalizeCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE_LENGTH);
export const validCode = (s) => s.length === CODE_LENGTH && [...s].every((c) => CODE_ALPHABET.includes(c));

const PROMO = ['', 'n', 'b', 'r', 'q'];
export const promoByte = (p) => Math.max(0, PROMO.indexOf(p || ''));
export const promoChar = (b) => PROMO[b] || null;

// ---- client -> server ----
export const hello = ({ token = '', intent = INTENT.RESUME, code = '', adj = 0, animal = 0 }) =>
  new Writer(48).u8(C.HELLO).u8(VERSION).str(token).u8(intent).str(code).u8(adj).u8(animal).bytes();
export const readHello = (r) => ({ version: r.u8(), token: r.str(), intent: r.u8(), code: r.str(), adj: r.u8() % NAME_COUNTS.adjectives, animal: r.u8() % NAME_COUNTS.animals });
export const moveMsg = (ply, { from, to, promo }) => new Writer(8).u8(C.MOVE).u16(ply).u8(from).u8(to).u8(promoByte(promo)).bytes();
export const readMove = (r) => ({ ply: r.u16(), from: r.u8() & 63, to: r.u8() & 63, promo: promoChar(r.u8()) });

// ---- server -> client ----
export const welcome = ({ token, code }) => new Writer(40).u8(S.WELCOME).u32(0).str(token).str(code).bytes();
export const readWelcome = (r) => ({ tick: r.u32(), token: r.str(), code: r.str() });

// room: { code, phase, result, reason, players: [w, b] each { state, adj, animal } , rematch: [w, b], game, moves }
export function stateMsg(room, you) {
  const w = new Writer(64 + room.moves.length * 3).u8(S.STATE).str(room.code).u8(you).u8(room.phase)
    .u8(Math.max(0, RESULT.indexOf(room.result || ''))).u8(Math.max(0, REASONS.indexOf(room.reason || '')));
  for (const p of room.players) w.u8(p ? p.state : SEAT.EMPTY).u8(p ? p.adj : 0).u8(p ? p.animal : 0);
  w.u8((room.rematch[0] ? 1 : 0) | (room.rematch[1] ? 2 : 0)).u16(room.game).u16(room.moves.length);
  for (const m of room.moves) w.u8(m.from).u8(m.to).u8(promoByte(m.promo));
  return w.bytes();
}
export function readState(r) {
  const code = r.str(), you = r.u8() ? 'b' : 'w', phase = r.u8(), result = RESULT[r.u8()] || null, reason = REASONS[r.u8()] || null;
  const players = [];
  for (let i = 0; i < 2; i++) { const state = r.u8(), adj = r.u8(), animal = r.u8(); players.push(state ? { state, adj, animal } : null); }
  const rm = r.u8(), game = r.u16(), moves = [];
  for (let n = r.u16(); n > 0; n--) moves.push({ from: r.u8(), to: r.u8(), promo: promoChar(r.u8()) });
  return { code, you, phase, result, reason, players, rematch: [!!(rm & 1), !!(rm & 2)], game, moves };
}
export const emoteMsg = (color, idx) => new Writer(4).u8(S.EMOTE).u8(color === 'b' ? 1 : 0).u8(idx).bytes();
export const kickMsg = (reason) => new Writer(2).u8(S.KICK).u8(reason).bytes();
