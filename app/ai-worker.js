// The computer opponent's thinking, off the main thread so the animations stay smooth.
import { think } from '../shared/ai.js';

self.onmessage = (e) => {
  const { id, fen, moves, level } = e.data;
  let move = null;
  try { move = think(fen, moves, level); } catch (err) { console.error(err); }
  self.postMessage({ id, move });
};
