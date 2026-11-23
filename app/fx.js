// Particles on a full-screen canvas above the page: confetti, stars, dust puffs and sparkles. The loop runs only
// while something is alive, the canvas follows the device pixel ratio, and reduced motion means fewer, calmer bits.
const TAU = Math.PI * 2;

export class Fx {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d');
    this.parts = []; this.running = false; this.last = 0;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  resize() {
    const d = Math.min(2, devicePixelRatio || 1);
    this.dpr = d;
    this.c.width = Math.round(innerWidth * d); this.c.height = Math.round(innerHeight * d);
  }
  add(p) {
    if (this.parts.length > 900) return;
    this.parts.push(p);
    if (!this.running) { this.running = true; this.last = performance.now(); requestAnimationFrame((t) => this.frame(t)); }
  }
  n(count) { return Math.max(1, Math.round(count * (this.reduced ? 0.3 : 1))); }

  // a ring of little stars (a capture, a promotion)
  stars(x, y, { count = 14, colors = ['#ffd166', '#ff7aa2', '#7bdff2', '#b8f28b'], speed = 260, size = 9 } = {}) {
    for (let i = 0; i < this.n(count); i++) {
      const a = (i / count) * TAU + Math.random() * 0.4, v = speed * (0.55 + Math.random() * 0.6);
      this.add({ kind: 'star', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, g: 380, drag: 2.2, life: 0.75 + Math.random() * 0.35, t: 0, size: size * (0.7 + Math.random() * 0.6), rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 10, color: colors[i % colors.length] });
    }
  }
  // soft puffs where a piece lands
  dust(x, y, w) {
    for (let i = 0; i < this.n(7); i++) {
      const side = i % 2 ? 1 : -1;
      this.add({ kind: 'puff', x: x + side * w * 0.25 * Math.random(), y, vx: side * (40 + Math.random() * 70), vy: -10 - Math.random() * 30, g: 0, drag: 3.2, life: 0.45 + Math.random() * 0.2, t: 0, size: w * (0.06 + Math.random() * 0.05), color: 'rgba(255,255,255,0.85)' });
    }
  }
  // twinkles around a point (selection, hint)
  sparkle(x, y, r = 30, count = 8, color = '#fff6b3') {
    for (let i = 0; i < this.n(count); i++) {
      const a = Math.random() * TAU, d = r * (0.4 + Math.random() * 0.8);
      this.add({ kind: 'twinkle', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: 0, vy: -20 - Math.random() * 20, g: 0, drag: 0, life: 0.5 + Math.random() * 0.4, t: -Math.random() * 0.2, size: 4 + Math.random() * 5, color });
    }
  }
  // a party: confetti from both sides of the screen (or from a point)
  confetti({ x = null, y = null, count = 160 } = {}) {
    const colors = ['#ff5d8f', '#ffd166', '#06d6a0', '#4cc9f0', '#9b5de5', '#ff9f1c', '#ffffff'];
    const W = innerWidth, H = innerHeight;
    for (let i = 0; i < this.n(count); i++) {
      let px = x, py = y, vx, vy;
      if (x === null) {
        const left = i % 2 === 0;
        px = left ? -10 : W + 10; py = H * (0.55 + Math.random() * 0.3);
        vx = (left ? 1 : -1) * (300 + Math.random() * 500); vy = -(550 + Math.random() * 600);
      } else {
        const a = Math.random() * TAU, v = 200 + Math.random() * 500;
        vx = Math.cos(a) * v; vy = Math.sin(a) * v - 400;
      }
      this.add({ kind: 'confetti', x: px, y: py, vx, vy, g: 900, drag: 1.4, life: 2.6 + Math.random() * 1.6, t: -Math.random() * 0.25, w: 7 + Math.random() * 7, h: 4 + Math.random() * 5, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 14, flip: Math.random() * TAU, vf: 6 + Math.random() * 10, color: colors[i % colors.length] });
    }
  }
  // a gentle drizzle of little hearts / stars (a draw, a nice try)
  float(x, y, glyph = '⭐', count = 10) {
    for (let i = 0; i < this.n(count); i++) {
      this.add({ kind: 'glyph', glyph, x: x + (Math.random() - 0.5) * 220, y: y + Math.random() * 40, vx: (Math.random() - 0.5) * 40, vy: -80 - Math.random() * 120, g: 0, drag: 0.4, life: 1.6 + Math.random() * 0.8, t: -Math.random() * 0.6, size: 20 + Math.random() * 18, rot: (Math.random() - 0.5) * 0.6, vr: (Math.random() - 0.5) * 1.2 });
    }
  }

  frame(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    const g = this.g, d = this.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.c.width, this.c.height);
    g.setTransform(d, 0, 0, d, 0, 0);
    const keep = [];
    for (const p of this.parts) {
      p.t += dt;
      if (p.t < 0) { keep.push(p); continue; }
      if (p.t > p.life) continue;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vy = p.vy * k + p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.vr) p.rot += p.vr * dt;
      const u = p.t / p.life;
      keep.push(p);
      g.save();
      g.translate(p.x, p.y);
      if (p.kind === 'confetti') {
        p.flip += p.vf * dt;
        g.rotate(p.rot); g.scale(1, Math.cos(p.flip));
        g.globalAlpha = u > 0.8 ? (1 - u) / 0.2 : 1;
        g.fillStyle = p.color; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        p.vx += Math.sin(p.flip * 0.5) * 30 * dt;   // flutter
      } else if (p.kind === 'star') {
        g.rotate(p.rot); g.globalAlpha = 1 - u * u;
        const s = p.size * (u < 0.15 ? u / 0.15 : 1 - (u - 0.15) * 0.6);
        starPath(g, s); g.fillStyle = p.color; g.fill();
      } else if (p.kind === 'puff') {
        g.globalAlpha = 0.7 * (1 - u);
        g.beginPath(); g.arc(0, 0, p.size * (1 + u * 1.6), 0, TAU); g.fillStyle = p.color; g.fill();
      } else if (p.kind === 'twinkle') {
        const a = Math.sin(u * Math.PI);
        g.globalAlpha = a; g.rotate(u * 2);
        const s = p.size * a;
        g.fillStyle = p.color;
        g.beginPath(); g.moveTo(0, -s); g.quadraticCurveTo(0, 0, s, 0); g.quadraticCurveTo(0, 0, 0, s); g.quadraticCurveTo(0, 0, -s, 0); g.quadraticCurveTo(0, 0, 0, -s); g.fill();
      } else if (p.kind === 'glyph') {
        g.rotate(p.rot); g.globalAlpha = u < 0.15 ? u / 0.15 : 1 - Math.max(0, (u - 0.6) / 0.4);
        g.font = `${p.size}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(p.glyph, 0, 0);
      }
      g.restore();
    }
    this.parts = keep;
    if (keep.length) requestAnimationFrame((t) => this.frame(t));
    else { this.running = false; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.c.width, this.c.height); }
  }
}

function starPath(g, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
    g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  g.closePath();
}
