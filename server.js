// Chess Pals server: the PWA (fieldkit's static host with its generated service worker) and the online rooms on
// fieldkit's WebSocket endpoint. The server is the referee: it checks every move with the shared rules, decides the
// result, and sends both players the room after each change.
//
//   node server.js                       (PORT = 8080, or the next free port above it; DEV=1 reads files from disk on every request)
//   createChessServer({ port: 0 })       (tests: resolves once listening, with close())
import http from 'node:http';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, randomInt } from 'node:crypto';
import { Reader, Writer } from './fieldkit/wire/codec.js';
import { createStaticHost } from './fieldkit/server/static.js';
import { attachWebSockets } from './fieldkit/server/sockets.js';
import { sendJson, requestPath, lanAddresses } from './fieldkit/server/http.js';
import { Chess } from './shared/chess.js';
import {
  VERSION, C, S, INTENT, KICK, PHASE, SEAT, EMOTES, CODE_ALPHABET, CODE_LENGTH,
  readHello, readMove, welcome, stateMsg, emoteMsg, kickMsg, normalizeCode,
} from './shared/protocol.js';

const HERE = dirname(fileURLToPath(import.meta.url));

export class Rooms {
  // awayLimit: how long a player may be gone mid-game before the other wins; idleLimit: how long a room nobody is in lasts
  constructor({ awayLimit = 120000, idleLimit = 10 * 60000, now = () => Date.now() } = {}) {
    this.rooms = new Map(); this.byToken = new Map();
    this.awayLimit = awayLimit; this.idleLimit = idleLimit; this.now = now;
  }

  newCode() {
    for (;;) {
      let s = '';
      for (let i = 0; i < CODE_LENGTH; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (!this.rooms.has(s)) return s;
    }
  }
  create(quick = false) {
    const room = { code: this.newCode(), quick, seats: [null, null], chess: new Chess(), moves: [], phase: PHASE.WAITING, result: null, reason: null, rematch: [false, false], game: 1, emptySince: this.now() };
    this.rooms.set(room.code, room);
    return room;
  }
  seat(room, i, { adj, animal }, conn) {
    const s = { token: randomBytes(12).toString('base64url'), adj, animal, conn, awaySince: 0, room, index: i, sentAt: [] };
    room.seats[i] = s;
    this.byToken.set(s.token, s);
    if (room.seats[0] && room.seats[1] && room.phase === PHASE.WAITING) room.phase = PHASE.PLAYING;
    return s;
  }
  // which seat plays white this game: seat 0 in odd games, seat 1 in even ones (a rematch swaps colours)
  whiteSeat(room) { return (room.game - 1) % 2; }
  colorOf(seat) { return seat.index === this.whiteSeat(seat.room) ? 'w' : 'b'; }

  // A hello: resume by token, or create / join / quick-match. Returns the seat, or a KICK reason.
  enter(h, conn) {
    const known = h.token && this.byToken.get(h.token);
    if (known && this.rooms.get(known.room.code) === known.room) {
      if (known.conn && known.conn !== conn) { known.conn.send(kickMsg(KICK.REPLACED)); known.conn.close(4006, 'replaced'); }   // (it stops reconnecting)
      known.conn = conn; known.awaySince = 0;
      return known;
    }
    if (h.intent === INTENT.CREATE) return this.seat(this.create(false), 0, h, conn);
    if (h.intent === INTENT.QUICK) {
      for (const room of this.rooms.values()) {
        if (room.quick && room.phase === PHASE.WAITING && room.seats[0]?.conn && !room.seats[1]) return this.seat(room, 1, h, conn);
      }
      return this.seat(this.create(true), 0, h, conn);
    }
    if (h.intent === INTENT.JOIN) {
      const room = this.rooms.get(normalizeCode(h.code));
      if (!room) return KICK.NOT_FOUND;
      const free = room.seats.findIndex((s) => !s);
      if (free < 0) return KICK.FULL;
      return this.seat(room, free, h, conn);
    }
    return KICK.GONE;
  }

  // the room as the protocol sends it, players in colour order
  view(room) {
    const ws = this.whiteSeat(room);
    const p = (s) => s && { state: s.conn ? SEAT.HERE : SEAT.AWAY, adj: s.adj, animal: s.animal };
    return { ...room, players: [p(room.seats[ws]), p(room.seats[1 - ws])] };
  }
  broadcast(room) {
    const v = this.view(room);
    for (const s of room.seats) if (s?.conn) s.conn.send(stateMsg(v, this.colorOf(s) === 'b' ? 1 : 0));
  }
  finish(room, result, reason) {
    room.phase = PHASE.OVER; room.result = result; room.reason = reason; room.rematch = [false, false];
  }

  move(seat, m) {
    const room = seat.room, g = room.chess;
    if (room.phase !== PHASE.PLAYING || m.ply !== room.moves.length || g.side !== this.colorOf(seat)) return false;
    const done = g.move(m);
    if (!done) return false;
    room.moves.push({ from: done.from, to: done.to, promo: done.promo });
    const st = g.status();
    if (st.over) this.finish(room, st.result, st.reason);
    return true;
  }
  resign(seat) {
    const room = seat.room;
    if (room.phase !== PHASE.PLAYING) return false;
    this.finish(room, this.colorOf(seat) === 'w' ? 'b' : 'w', 'resign');
    return true;
  }
  rematch(seat) {
    const room = seat.room;
    if (room.phase !== PHASE.OVER || !room.seats[0] || !room.seats[1]) return false;
    room.rematch[seat.index] = true;
    if (room.rematch[0] && room.rematch[1]) {
      room.game++; room.chess = new Chess(); room.moves = []; room.phase = PHASE.PLAYING; room.result = room.reason = null; room.rematch = [false, false];
    }
    return true;
  }
  // a player who leaves for good: the game goes to the other one, and the seat opens for someone new
  leave(seat) {
    const room = seat.room;
    if (room.phase === PHASE.PLAYING) this.finish(room, this.colorOf(seat) === 'w' ? 'b' : 'w', 'abandon');
    room.seats[seat.index] = null;
    this.byToken.delete(seat.token);
    if (room.phase === PHASE.OVER) room.rematch = [false, false];
    if (!room.seats[0] && !room.seats[1]) this.drop(room);
  }
  disconnected(seat, conn) {
    if (seat.conn !== conn) return false;
    seat.conn = null; seat.awaySince = this.now();
    return true;
  }
  drop(room) {
    for (const s of room.seats) if (s) this.byToken.delete(s.token);
    this.rooms.delete(room.code);
  }
  // timeouts: a player away too long mid-game loses; rooms nobody is in go away
  sweep() {
    const now = this.now(), changed = [];
    for (const room of [...this.rooms.values()]) {
      const here = room.seats.filter((s) => s?.conn).length;
      if (!here) {
        room.emptySince ||= now;
        if (now - room.emptySince > (room.phase === PHASE.WAITING ? this.idleLimit / 3 : this.idleLimit)) { this.drop(room); continue; }
      } else room.emptySince = 0;
      if (room.phase === PHASE.PLAYING) {
        const away = room.seats.find((s) => s && !s.conn && now - s.awaySince > this.awayLimit);
        if (away && here) { this.finish(room, this.colorOf(away) === 'w' ? 'b' : 'w', 'abandon'); changed.push(room); }
      }
    }
    return changed;
  }

  // one socket's life: the hello, then its messages
  connect(conn) {
    let seat = null;
    const kick = (reason) => { conn.send(kickMsg(reason)); conn.close(4000 + reason, 'kick'); };
    conn.on('message', (data, binary) => {
      if (!binary) return conn.close(1003, 'binary only');
      try {
        const r = new Reader(data), type = r.u8();
        if (type === C.PING) return conn.send(new Writer(17).u8(S.PONG).f64(r.f64()).f64(0).bytes());
        if (!seat) {
          if (type !== C.HELLO) return kick(KICK.BAD);
          const h = readHello(r);
          if (h.version !== VERSION) return kick(KICK.OUTDATED);
          const got = this.enter(h, conn);
          if (typeof got === 'number') return kick(got);
          seat = got;
          conn.send(welcome({ token: seat.token, code: seat.room.code }));
          return this.broadcast(seat.room);
        }
        // a few messages a second is plenty for chess; a flood is cut off
        const now = this.now();
        seat.sentAt = seat.sentAt.filter((t) => now - t < 1000); seat.sentAt.push(now);
        if (seat.sentAt.length > 20) return conn.close(4008, 'too many messages');
        const room = seat.room;
        if (type === C.MOVE) { this.move(seat, readMove(r)); this.broadcast(room); }   // (refused: the mover gets the true state back)
        else if (type === C.RESIGN) { if (this.resign(seat)) this.broadcast(room); }
        else if (type === C.REMATCH) { if (this.rematch(seat)) this.broadcast(room); }
        else if (type === C.EMOTE) {
          const idx = r.u8();
          if (idx < EMOTES.length) for (const s of room.seats) s?.conn?.send(emoteMsg(this.colorOf(seat), idx));
        } else if (type === C.LEAVE) {
          const s = seat; seat = null;
          this.leave(s); this.broadcast(room); conn.close(1000, 'left');
        }
      } catch { conn.close(4000, 'bad message'); }
    });
    conn.on('close', () => { if (seat && this.disconnected(seat, conn)) this.broadcast(seat.room); });
  }
}

export function createChessServer({ port = 8080, scan = 0, dev = false, log = () => {}, rooms: roomOpts = {} } = {}) {
  const rooms = new Rooms(roomOpts);
  const fieldkit = (d) => [`/fieldkit/${d}/`, join(HERE, 'fieldkit', d)];
  const statics = createStaticHost({
    // the URL tree mirrors the file tree, so the same relative imports work in Node and in the browser
    mounts: [fieldkit('core'), fieldkit('wire'), fieldkit('client'), fieldkit('audio'), ['/shared/', join(HERE, 'shared')], ['/app/', join(HERE, 'app')], ['/', join(HERE, 'public')]],
    dev, log,
    sw: { name: 'chesspals', bypass: ['/ws', '/api'] },
    headers: { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' },
  });
  const server = http.createServer((req, res) => {
    const pathname = requestPath(req);
    if (pathname === null) { res.writeHead(400); return res.end(); }
    if (pathname === '/api/health') return sendJson(res, 200, { ok: true, rooms: rooms.rooms.size, sockets: sockets.count() });
    statics.serve(req, res, pathname);
  });
  const sockets = attachWebSockets(server, { path: '/ws', maxPerIp: 12, trustProxy: !!process.env.TRUST_PROXY, maxPayload: 1024, onConnection: (ws) => rooms.connect(ws) });
  const sweeper = setInterval(() => { for (const room of rooms.sweep()) rooms.broadcast(room); }, 5000);
  sweeper.unref();
  // a taken port: try the next one up (scan more ports at most), unless scan is 0
  return new Promise((resolve, reject) => {
    let tries = 0;
    server.on('error', (e) => {
      if (e.code === 'EADDRINUSE' && port && tries++ < scan) { log(`[chess] port ${port} is taken, trying ${port + 1}`); server.listen(++port); }
      else { clearInterval(sweeper); reject(e); }
    });
    server.listen(port, () => resolve({
      rooms, server, sockets, port: server.address().port,
      close: () => new Promise((done) => { clearInterval(sweeper); for (const c of sockets.conns) c.terminate(); server.close(done); }),
    }));
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT) || 8080;
  // In a container the port is fixed (the host maps it), and the container's own addresses are no use to anyone
  const container = !!process.env.CHESS_CONTAINER;
  createChessServer({ port, scan: container ? 0 : 20, dev: !!process.env.DEV, log: console.log }).then(({ port: p }) => {
    if (container) { console.log(`[chess] listening on ${p} in a container: open the host port mapped to it`); return; }
    console.log(`[chess] http://localhost:${p}`);
    for (const a of lanAddresses(p)) console.log(`[chess] ${a.url}  (${a.name}: phones and tablets on this network)`);
  });
}
