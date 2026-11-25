// The online game's client, on fieldkit's Connection (reconnect with backoff, resume by token, ping/pong). No DOM
// here: the page and the headless server test both use it.
//   handlers: state(room), emote({ color, emote }), kicked(reason), status(state, attempt), welcome(w)
import { Connection } from '../fieldkit/client/connection.js';
import { Writer } from '../fieldkit/wire/codec.js';
import { C, S, INTENT, KICK_NAME, EMOTES, hello, readWelcome, readState, moveMsg } from '../shared/protocol.js';

export class ChessNet extends Connection {
  constructor(handlers, opts = {}) {
    super(handlers, { types: { welcome: S.WELCOME, snapshot: S.SNAPSHOT, delta: S.DELTA, pong: S.PONG }, tickMs: 1000, snapshotEvery: 1, tokenKey: 'chesspals.token', ...opts });
    this.intent = INTENT.RESUME; this.code = ''; this.adj = 0; this.animal = 0;
    this.room = null;
  }
  // start a session: { intent: 'create' | 'join' | 'quick' | 'resume', code, adj, animal, token }
  start({ intent, code = '', adj = 0, animal = 0, token = null }) {
    this.close();
    this.intent = INTENT[intent.toUpperCase()];
    this.code = code; this.adj = adj; this.animal = animal; this.room = null;
    if (token !== null) this.token = token;
    else if (this.intent !== INTENT.RESUME) this.token = '';   // a new game, not the old seat
    this.connect('');
  }
  hello() { return hello({ token: this.token, intent: this.intent, code: this.code, adj: this.adj, animal: this.animal }); }
  readWelcome(r) {
    const w = readWelcome(r);
    this.code = w.code;
    this.intent = INTENT.RESUME;   // from now on a reconnect only ever goes back to this seat
    return w;
  }
  ackMessage(tick) { return new Writer(5).u8(C.ACK).u32(tick).bytes(); }
  pingMessage() { return new Writer(9).u8(C.PING).f64(performance.now()).bytes(); }
  message(type, r) {
    if (type === S.STATE) { this.room = readState(r); this.h.state?.(this.room); }
    else if (type === S.EMOTE) { const color = r.u8() ? 'b' : 'w', idx = r.u8(); this.h.emote?.({ color, emote: EMOTES[idx] ?? '' }); }
    else if (type === S.KICK) { const reason = KICK_NAME[r.u8()] || 'bad'; this.fail(); this.h.kicked?.(reason); }
  }
  sendMove(ply, m) { return this.send(moveMsg(ply, m)); }
  resign() { return this.send(new Uint8Array([C.RESIGN])); }
  rematch() { return this.send(new Uint8Array([C.REMATCH])); }
  emote(i) { return this.send(new Uint8Array([C.EMOTE, i])); }
  leave() { this.send(new Uint8Array([C.LEAVE])); this.token = ''; this.fail(); }   // (a close after a send still delivers it)
}
