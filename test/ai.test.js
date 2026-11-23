import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess, sqIndex, sqName } from '../shared/chess.js';
import { think, LEVELS } from '../shared/ai.js';

test('the strong levels find mate in one and win material', () => {
  const owl = LEVELS.findIndex((l) => l.id === 'owl');
  const m = think('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', [], owl);
  assert.equal(sqName(m.from) + sqName(m.to), 'a1a8');
  const q = think('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1', [], owl);
  assert.equal(sqName(q.from) + sqName(q.to), 'd1d5', 'takes a hanging queen');
});

test('every level returns a legal move quickly, and none in a finished game', () => {
  for (let i = 0; i < LEVELS.length; i++) {
    const g = new Chess();
    const t0 = performance.now(), m = think(g.fen(), [], i);
    assert.ok(g.move(m), `${LEVELS[i].id} plays a legal move`);
    assert.ok(performance.now() - t0 < LEVELS[i].time + 600, `${LEVELS[i].id} keeps to its time`);
  }
  assert.equal(think('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', [], 3), null);
});

test('the dragon beats the chick', () => {
  const g = new Chess();
  let seed = 7;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  while (!g.status().over && g.ply < 200) {
    const m = think(g.fen(), [], g.side === 'w' ? 4 : 0, rng);
    g.move(m);
  }
  assert.equal(g.status().result, 'w');
});

test('strengths between levels blend their settings', async () => {
  const { levelParams } = await import('../shared/ai.js');
  assert.deepEqual(levelParams(0), { depth: 1, time: 300, noise: 220, blunder: 0.3 });
  assert.deepEqual(levelParams(4), { depth: 64, time: 2600, noise: 0, blunder: 0 });
  const mid = levelParams(1.5);
  assert.ok(mid.noise < LEVELS[1].noise && mid.noise > LEVELS[2].noise);
  assert.deepEqual(levelParams(-3), levelParams(0)); assert.deepEqual(levelParams(99), levelParams(4));
  assert.ok(new Chess().move(think(new Chess().fen(), [], 2.3)), 'a fractional strength plays a legal move');
});
