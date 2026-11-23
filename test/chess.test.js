import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess, START_FEN, sqIndex } from '../shared/chess.js';

const mv = (g, a, b, promo) => g.move({ from: sqIndex(a), to: sqIndex(b), promo });

// perft counts from the Chess Programming Wiki: every rule (castling, en passant, promotion, pins, checks) at once
const PERFT = [
  [START_FEN, [20, 400, 8902, 197281]],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
];
for (const [fen, counts] of PERFT) {
  test(`perft ${fen.split(' ')[0]}`, () => {
    const g = new Chess(fen);
    counts.forEach((n, i) => assert.equal(g.perft(i + 1), n, `depth ${i + 1}`));
    assert.equal(g.fen(), fen, 'make/unmake restores the position');
  });
}

test('FEN round trip and move counters', () => {
  const g = new Chess();
  mv(g, 'e2', 'e4'); mv(g, 'c7', 'c5'); mv(g, 'g1', 'f3');
  assert.equal(g.fen(), 'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2');
  g.undo(); g.undo(); g.undo();
  assert.equal(g.fen(), START_FEN);
});

test('SAN, check and checkmate (fool\'s mate)', () => {
  const g = new Chess();
  assert.equal(mv(g, 'f2', 'f3').san, 'f3');
  mv(g, 'e7', 'e5'); mv(g, 'g2', 'g4');
  const m = mv(g, 'd8', 'h4');
  assert.equal(m.san, 'Qh4#');
  assert.deepEqual(g.status(), { over: true, result: 'b', reason: 'checkmate' });
  assert.equal(g.checkSquare(), sqIndex('e1'));
});

test('illegal moves are refused', () => {
  const g = new Chess();
  assert.equal(mv(g, 'e2', 'e5'), null);
  assert.equal(mv(g, 'e1', 'e2'), null);
  assert.equal(mv(g, 'e7', 'e5'), null, 'not black\'s turn');
});

test('castling, en passant and promotion', () => {
  const g = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.equal(mv(g, 'e1', 'g1').san, 'O-O');
  assert.equal(g.pieceAt(sqIndex('f1')).type, 'r');
  assert.equal(mv(g, 'e8', 'c8').san, 'O-O-O');
  assert.equal(g.pieceAt(sqIndex('d8')).type, 'r');

  const e = new Chess('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
  const ep = mv(e, 'e5', 'd6');
  assert.ok(ep.ep); assert.equal(ep.san, 'exd6');
  assert.equal(e.pieceAt(sqIndex('d5')), null);

  const p = new Chess('8/4P3/8/8/8/8/k7/4K3 w - - 0 1');
  assert.ok(p.isPromotion(sqIndex('e7'), sqIndex('e8')));
  const pr = mv(p, 'e7', 'e8', 'n');
  assert.equal(pr.san, 'e8=N');
  assert.equal(p.pieceAt(sqIndex('e8')).type, 'n');
});

test('draws: stalemate, insufficient material, threefold repetition, fifty moves', () => {
  assert.equal(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').status().reason, 'stalemate');
  assert.equal(new Chess('8/8/4k3/8/8/2B5/4K3/8 w - - 0 1').status().reason, 'material');
  assert.equal(new Chess('8/8/4k3/8/8/2B1B3/4K3/8 w - - 0 1').status().reason, 'material', 'bishops on one colour');
  assert.equal(new Chess('8/8/4k3/8/8/2BB4/4K3/8 w - - 0 1').status().over, false);
  const g = new Chess();
  for (let i = 0; i < 2; i++) { mv(g, 'g1', 'f3'); mv(g, 'g8', 'f6'); mv(g, 'f3', 'g1'); mv(g, 'f6', 'g8'); }
  assert.equal(g.status().reason, 'repetition');
  assert.equal(new Chess('8/8/4k3/8/8/8/4K2R/8 w - - 100 80').status().reason, 'fifty');
});

test('captured pieces from the material on the board', () => {
  const g = new Chess();
  mv(g, 'e2', 'e4'); mv(g, 'd7', 'd5'); mv(g, 'e4', 'd5');
  assert.deepEqual(g.captured(), { w: [], b: ['p'] });
});
