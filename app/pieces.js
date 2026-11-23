// The piece set: chunky, rounded, friendly pieces drawn as SVG (sharp at any size), with optional little faces
// that blink now and then. One shared <defs> block holds the gradients; each piece is a small inline SVG.

const INK = { w: '#6b4a33', b: '#14163a' };
const MANE = { w: '#f2b56b', b: '#7f86d6' };
const JEWEL = { w: '#ff5d8f', b: '#ffd166' };

export function defsSVG() {
  return `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <linearGradient id="pc-w" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="#fffefa"/><stop offset="0.6" stop-color="#fbf0db"/><stop offset="1" stop-color="#ecd5ab"/></linearGradient>
    <linearGradient id="pc-b" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="#6870c4"/><stop offset="0.55" stop-color="#3d4290"/><stop offset="1" stop-color="#262a66"/></linearGradient>
    <radialGradient id="pc-blush"><stop offset="0" stop-color="#ff7d9c" stop-opacity="0.75"/><stop offset="1" stop-color="#ff7d9c" stop-opacity="0"/></radialGradient>
  </defs></svg>`;
}

// each piece: its body (drawn in the body colour with the ink outline), shine strokes, extra details, and where its face goes
const SHAPES = {
  p: {
    body: '<path d="M34 80 C35 67 39 59 43 53 L57 53 C61 59 65 67 66 80 Z"/><rect x="33" y="46" width="34" height="10" rx="5"/><circle cx="50" cy="31" r="17.5"/>',
    shine: 'M38 27 Q40 20 46 17.5',
    face: { y: 31, xs: [43.5, 56.5], blush: 38, mouth: 39 },
  },
  r: {
    body: '<path d="M30 80 L34.5 44 H65.5 L70 80 Z"/><path d="M26 22 Q26 18 30 18 H35.5 Q38.5 18 38.5 22 V26.5 H44 V22 Q44 18 48 18 H52 Q56 18 56 22 V26.5 H61.5 V22 Q61.5 18 64.5 18 H70 Q74 18 74 22 V39 Q74 46 67 46 H33 Q26 46 26 39 Z"/>',
    shine: 'M39 51 L37 72',
    face: { y: 58, xs: [43, 57], blush: 64.5, mouth: 65.5 },
  },
  n: {
    body: '<path d="M31 80 C30 67 35 59 44 53 C37 53.5 29 55 24 51 C19 47 19 39.5 24.5 35 C30.5 29.5 36 26 40 19.5 L41.5 9 L49.5 15.5 C64 16.5 75 28 75 46 C75 60 71 70 71 80 Z"/>',
    extra: (c) => `<path d="M53 17.5 C65 22 71 33 71 50" fill="none" stroke="${MANE[c]}" stroke-width="5.5" stroke-linecap="round"/><circle cx="25.5" cy="41" r="2.1" fill="${INK[c]}"/>`,
    shine: 'M36 60 C38 56 41 54 44 53',
    face: { y: 30, xs: [45.5], blush: 39, blushXs: [43], mouth: null, side: true },
  },
  b: {
    body: '<circle cx="50" cy="13.5" r="6"/><path d="M50 19 C62.5 27.5 68 39.5 63.5 51.5 C61.5 56.5 58.5 58.5 58.5 61.5 L66.5 80 H33.5 L41.5 61.5 C41.5 58.5 38.5 56.5 36.5 51.5 C32 39.5 37.5 27.5 50 19 Z"/><rect x="35.5" y="58.5" width="29" height="8.5" rx="4.25"/>',
    extra: (c) => `<path d="M58.5 28.5 L52 37" fill="none" stroke="${INK[c]}" stroke-width="3.4" stroke-linecap="round"/>`,
    shine: 'M41 33 Q43 27.5 47 25',
    face: { y: 44.5, xs: [44, 56], blush: 50.5, mouth: 51 },
  },
  q: {
    body: '<path d="M33 80 C35 67 33 57 26 32 L33.5 46 L38 24.5 L44.5 42 L50 20.5 L55.5 42 L62 24.5 L66.5 46 L74 32 C67 57 65 67 67 80 Z"/><rect x="31" y="65" width="38" height="8" rx="4"/>',
    extra: (c) => [[26, 31], [38, 23.5], [50, 19], [62, 23.5], [74, 31]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i === 2 ? 5.2 : 4.4}" fill="${i === 2 ? JEWEL[c] : `url(#pc-${c})`}" stroke="${INK[c]}" stroke-width="3"/>`).join(''),
    shine: 'M37 50 L38 62',
    face: { y: 52, xs: [44, 56], blush: 58, mouth: 59 },
  },
  k: {
    body: '<path d="M46 7.5 H54 V13.5 H60 V20.5 H54 V27 H46 V20.5 H40 V13.5 H46 Z"/><path d="M33 80 C35 67 32 56 29 42 C40 36 60 36 71 42 C68 56 65 67 67 80 Z"/><path d="M29.5 42 L31.5 27.5 L41 34.5 L50 25.5 L59 34.5 L68.5 27.5 L70.5 42 C60 37.5 40 37.5 29.5 42 Z"/><rect x="31" y="65" width="38" height="8" rx="4"/>',
    extra: (c) => `<circle cx="50" cy="35.5" r="3.4" fill="${JEWEL[c]}" stroke="${INK[c]}" stroke-width="2.4"/>`,
    shine: 'M37 49 L38 61',
    face: { y: 52, xs: [44, 56], blush: 58, mouth: 58.5 },
  },
};

function face(c, f) {
  const ink = INK[c];
  const eye = (x) => c === 'w'
    ? `<ellipse cx="${x}" cy="${f.y}" rx="2.9" ry="3.6" fill="${ink}"/><circle cx="${x + 0.9}" cy="${f.y - 1.3}" r="1.05" fill="#fff"/>`
    : `<ellipse cx="${x}" cy="${f.y}" rx="3.6" ry="4.2" fill="#fff"/><ellipse cx="${x + 0.3}" cy="${f.y + 0.4}" rx="2.2" ry="2.7" fill="${ink}"/><circle cx="${x + 1}" cy="${f.y - 0.6}" r="0.85" fill="#fff"/>`;
  const blushXs = f.blushXs || [f.xs[0] - 5.5, f.xs[1] + 5.5];
  const blush = blushXs.map((x) => `<ellipse cx="${x}" cy="${f.blush}" rx="4.6" ry="3" fill="url(#pc-blush)"/>`).join('');
  const mouth = f.mouth ? `<path d="M46.5 ${f.mouth} Q50 ${f.mouth + 3.2} 53.5 ${f.mouth}" fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/>` : '';
  return `<g class="face">${blush}<g class="eyes">${f.xs.map(eye).join('')}</g>${mouth}</g>`;
}

const cache = new Map();
// the markup of one piece: color 'w' | 'b', type 'p' | 'n' | 'b' | 'r' | 'q' | 'k'
export function pieceSVG(color, type, { faces = true } = {}) {
  const key = color + type + (faces ? 1 : 0);
  if (cache.has(key)) return cache.get(key);
  const s = SHAPES[type], ink = INK[color];
  const svg = `<svg viewBox="0 0 100 100" class="pc pc-${color}" aria-hidden="true">
    <g fill="url(#pc-${color})" stroke="${ink}" stroke-width="3.6" stroke-linejoin="round">${s.body}<rect x="19.5" y="76.5" width="61" height="13" rx="6.5"/></g>
    ${s.extra ? s.extra(color) : ''}
    <path d="${s.shine}" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" opacity="${color === 'w' ? 0.95 : 0.32}"/>
    <path d="M27 80.5 H40" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity="${color === 'w' ? 0.9 : 0.28}"/>
    ${faces ? face(color, s.face) : ''}
  </svg>`;
  cache.set(key, svg);
  return svg;
}
