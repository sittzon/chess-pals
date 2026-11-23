import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LESSONS, lessonTargets, lessonMove, lessonStuck } from '../shared/lessons.js';
import { sqIndex } from '../shared/chess.js';

const names = (list) => list.map((m) => m.to).sort((a, b) => a - b);

test('each piece moves the way chess says', () => {
  assert.equal(lessonTargets({ 0: 'wr' }, 0).length, 14, 'a rook in the corner reaches 14 squares');
  assert.equal(lessonTargets({ 27: 'wb' }, 27).length, 13, 'a bishop on d4 reaches 13');
  assert.equal(lessonTargets({ 27: 'wq' }, 27).length, 27, 'a queen on d4 reaches 27');
  assert.equal(lessonTargets({ 27: 'wk' }, 27).length, 8);
  assert.deepEqual(names(lessonTargets({ 6: 'wn', 13: 'wp', 14: 'wp', 15: 'wp' }, 6)), [12, 21, 23], 'the knight jumps over its pawns');
  assert.deepEqual(names(lessonTargets({ 12: 'wp' }, 12)), [20, 28], 'one or two steps from the start');
  assert.deepEqual(names(lessonTargets({ 28: 'wp', 35: 'bp', 36: 'bp' }, 28)), [35], 'blocked ahead, takes diagonally');
  assert.deepEqual(names(lessonTargets({ 0: 'wr', 16: 'wp', 2: 'bp' }, 0)), [1, 2, 8], 'own pieces block, black ones can be taken');
});

test('a pawn reaching the far side becomes a queen', () => {
  const { pieces, move } = lessonMove({ [sqIndex('d7')]: 'wp' }, sqIndex('d7'), sqIndex('d8'));
  assert.equal(pieces[sqIndex('d8')], 'wq'); assert.equal(move.promo, 'q');
});

// every lesson can be finished: a search over positions collecting stars
for (const lesson of LESSONS) {
  test(`the ${lesson.id} lesson can be finished`, () => {
    const seen = new Set(), queue = [[lesson.pieces, lesson.piece, lesson.stars]];
    let solved = false;
    while (queue.length && !solved) {
      const [pieces, sq, stars] = queue.shift();
      for (const { to } of lessonTargets(pieces, sq)) {
        const next = lessonMove(pieces, sq, to).pieces, left = stars.filter((s) => s !== to);
        if (!left.length) { solved = true; break; }
        const key = JSON.stringify([next, to, left]);
        if (!seen.has(key)) { seen.add(key); queue.push([next, to, left]); }
      }
    }
    assert.ok(solved);
    assert.equal(lessonStuck(lesson.pieces, lesson.piece, lesson.stars), false, 'not stuck at the start');
  });
}

test('a pawn that walks past a star is stuck', () => {
  const pieces = { [sqIndex('e5')]: 'wp', [sqIndex('d5')]: 'bp' };
  assert.equal(lessonStuck(pieces, sqIndex('e5'), [sqIndex('d5'), sqIndex('d8')]), true);
  assert.equal(lessonStuck({ [sqIndex('e4')]: 'wp' }, sqIndex('e4'), [sqIndex('d8')]), false);
});
