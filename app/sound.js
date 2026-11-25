// Sound effects synthesised on fieldkit's AudioCore: no audio files, so nothing to download and it works offline.
// Soft wooden taps for moves, a bubbly pop for captures, chimes for check, and little tunes for the end of a game.
import { AudioCore } from '../fieldkit/audio/core.js';

const NOTE = (n) => 440 * 2 ** ((n - 69) / 12);   // MIDI note -> Hz

export class Sound extends AudioCore {
  constructor() { super({ maxVoices: { placed: 8, flat: 24 }, voiceHold: 900 }); this.on = true; }
  ready() { if (this.revGain) this.revGain.gain.value = 0.18; }
  unlock() { this.init(); }
  setOn(on) { this.on = on; }
  c(gain) { if (!this.on) return null; this.init(); return this._chain(null, gain); }

  // a little melody: notes [midi, start beat, length beats], a voice type, and the beat length
  tune(notes, { type = 'triangle', beat = 0.12, gain = 0.32 } = {}) {
    const c = this.c(gain); if (!c) return;
    for (const [n, at, len = 1] of notes) {
      const when = c.when + at * beat, f = NOTE(n);
      this._tone(c.out, when, len * beat * 1.6, f, f, 0.55, type);
      this._tone(c.out, when, len * beat * 1.2, f * 2, f * 2, 0.12, 'sine');   // a bit of sparkle on top
    }
  }

  // wood on wood: a short filtered knock with a low body
  move() {
    const c = this.c(0.55); if (!c) return;
    const pitch = 0.92 + Math.random() * 0.16;
    this._noise(c.out, c.when, 0.07, { type: 'bandpass', freq: 1300 * pitch, q: 2.2, gain: 0.9, decay: 0.06 });
    this._tone(c.out, c.when, 0.11, 260 * pitch, 150 * pitch, 0.7, 'sine');
  }
  lift() { const c = this.c(0.16); if (c) this._tone(c.out, c.when, 0.07, 520, 760, 0.5, 'sine'); }
  select() { const c = this.c(0.18); if (c) this._tone(c.out, c.when, 0.09, 700, 980, 0.6, 'sine'); }
  capture() {
    const c = this.c(0.5); if (!c) return;
    this._noise(c.out, c.when, 0.06, { type: 'bandpass', freq: 1700, q: 1.6, gain: 0.8, decay: 0.05 });
    this._tone(c.out, c.when, 0.12, 300, 160, 0.6, 'sine');
    this._tone(c.out, c.when + 0.05, 0.16, 520, 1400, 0.45, 'triangle');   // the bubbly "pop"
  }
  castle() { this.move(); setTimeout(() => this.move(), 110); }
  check() { this.tune([[76, 0, 1], [83, 1, 2]], { beat: 0.09, gain: 0.3 }); }
  promote() { this.tune([[72, 0], [76, 1], [79, 2], [84, 3, 3]], { beat: 0.07, gain: 0.3 }); }
  illegal() { const c = this.c(0.3); if (c) { this._tone(c.out, c.when, 0.12, 220, 160, 0.6, 'sine'); this._tone(c.out, c.when + 0.1, 0.14, 180, 120, 0.5, 'sine'); } }
  tap() { const c = this.c(0.14); if (c) this._tone(c.out, c.when, 0.05, 880, 660, 0.5, 'sine'); }
  pop() { const c = this.c(0.3); if (c) this._tone(c.out, c.when, 0.12, 400, 1200, 0.5, 'sine'); }
  win() { this.tune([[72, 0], [76, 1], [79, 2], [84, 3, 2], [79, 5], [84, 6, 4]], { beat: 0.13, gain: 0.34 }); }
  lose() { this.tune([[72, 0, 2], [69, 2, 2], [67, 4, 2], [72, 6, 4]], { type: 'sine', beat: 0.14, gain: 0.3 }); }
  draw() { this.tune([[67, 0, 2], [72, 2, 2], [71, 4, 4]], { type: 'sine', beat: 0.14, gain: 0.3 }); }
  start() { this.tune([[67, 0], [72, 1], [76, 2, 2]], { beat: 0.08, gain: 0.26 }); }
}
