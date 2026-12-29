import test from 'node:test';
import assert from 'node:assert/strict';
import { rollFairDie, secureShuffle } from '../src/engine/rng.js';
import {
  COLORS,
  TRACK_COORDS,
  SAFE_TRACK_INDICES,
  getTrackIndex,
} from '../src/engine/boardConfig.js';
import {
  createInitialState,
  addPlayerToLobby,
  startGame,
  getValidMoves,
  performRoll,
  performMove,
  isPlayerLockedInBase,
} from '../src/engine/gameEngine.js';
import { chooseBotMove } from '../src/engine/botAi.js';

test('CSPRNG rollFairDie produces uniform values 1..6', () => {
  const counts = [0, 0, 0, 0, 0, 0];
  const samples = 60000;
  for (let i = 0; i < samples; i++) {
    const r = rollFairDie();
    assert.ok(r >= 1 && r <= 6 && Number.isInteger(r));
    counts[r - 1] += 1;
  }
  const expected = samples / 6;
  // Chi-squared test (5 df, p < 0.001 threshold is 20.515)
  const chi2 = counts.reduce((acc, c) => acc + ((c - expected) ** 2) / expected, 0);
  assert.ok(chi2 < 25, `Chi-squared ${chi2} too high, counts=${counts}`);
});

test('Board geometry has 40 unique track tiles and 4 symmetric safe squares', () => {
  assert.equal(TRACK_COORDS.length, 40);
  const uniqueKeys = new Set(TRACK_COORDS.map(([r, c]) => `${r},${c}`));
  assert.equal(uniqueKeys.size, 40);

  assert.equal(SAFE_TRACK_INDICES.length, 4);
  for (const color of COLORS) {
    // From every color's start, safe squares are at identical relative progress: 8, 18, 28, 38
    const rel = SAFE_TRACK_INDICES.map((idx) => {
      const start = getTrackIndex(color, 0);
      return (idx - start + 40) % 40;
    }).sort((a, b) => a - b);
    assert.deepEqual(rel, [8, 18, 28, 38]);
  }
});

test('Classic 3 attempts in base rule works correctly', () => {
  const state = createInitialState({ safeSquares: true, randomizeStart: false });
  addPlayerToLobby(state, { id: 'p1', name: 'Ala' });
  addPlayerToLobby(state, { id: 'p2', name: 'Bob' });
  startGame(state);

  assert.equal(state.turnOrder[0], 'p1');
  assert.equal(state.attemptsLeft, 3);
  assert.equal(isPlayerLockedInBase(state.players[0]), true);

  // Roll 2 -> still p1's turn, 2 attempts left
  let r = performRoll(state, 'p1', 2);
  assert.equal(r.ok, true);
  assert.equal(r.event.retryInBase, true);
  assert.equal(state.attemptsLeft, 2);
  assert.equal(state.turnOrder[state.currentTurnIndex], 'p1');

  // Roll 4 -> still p1's turn, 1 attempt left
  r = performRoll(state, 'p1', 4);
  assert.equal(r.event.retryInBase, true);
  assert.equal(state.attemptsLeft, 1);

  // Roll 3 -> 3rd fail, turn passes to p2
  r = performRoll(state, 'p1', 3);
  assert.equal(r.event.turnEnded, true);
  assert.equal(state.turnOrder[state.currentTurnIndex], 'p2');
});

test('Safe squares prevent capture when enabled, and allow capture when disabled', () => {
  // 1) Enabled
  const safeState = createInitialState({ safeSquares: true, randomizeStart: false });
  addPlayerToLobby(safeState, { id: 'p1', name: 'Red' });
  addPlayerToLobby(safeState, { id: 'p2', name: 'Blue' });
  startGame(safeState);

  // Red is at progress 4 (track 4). Blue is at progress 38 (track (10+38)%40 = 8, which is SAFE!).
  safeState.players[0].pawns[0] = 4;
  safeState.players[1].pawns[0] = 38;

  const rollRes = performRoll(safeState, 'p1', 4);
  assert.equal(rollRes.ok, true);
  assert.equal(rollRes.event.validMoves.length, 1);
  assert.equal(rollRes.event.validMoves[0].isSafeLanding, true);
  assert.equal(rollRes.event.validMoves[0].captures.length, 0);

  const moveRes = performMove(safeState, 'p1', 0);
  assert.equal(moveRes.ok, true);
  assert.equal(safeState.players[0].pawns[0], 8);
  assert.equal(safeState.players[1].pawns[0], 38); // NOT captured!

  // 2) Disabled
  const unsafeState = createInitialState({ safeSquares: false, randomizeStart: false });
  addPlayerToLobby(unsafeState, { id: 'p1', name: 'Red' });
  addPlayerToLobby(unsafeState, { id: 'p2', name: 'Blue' });
  startGame(unsafeState);

  unsafeState.players[0].pawns[0] = 4;
  unsafeState.players[1].pawns[0] = 38; // track 8

  performRoll(unsafeState, 'p1', 4);
  const moveRes2 = performMove(unsafeState, 'p1', 0);
  assert.equal(moveRes2.ok, true);
  assert.equal(moveRes2.event.captures.length, 1);
  assert.equal(unsafeState.players[1].pawns[0], -1); // CAPTURED back to base!
});

test('Rolling 6 spawns pawn and grants bonus roll', () => {
  const state = createInitialState({ safeSquares: true, randomizeStart: false });
  addPlayerToLobby(state, { id: 'p1', name: 'Red' });
  addPlayerToLobby(state, { id: 'p2', name: 'Blue' });
  startGame(state);

  const roll = performRoll(state, 'p1', 6);
  assert.equal(roll.ok, true);
  assert.equal(roll.event.validMoves.length, 4);

  const move = performMove(state, 'p1', 0);
  assert.equal(move.ok, true);
  assert.equal(state.players[0].pawns[0], 0);
  assert.equal(move.event.bonusTurn, true);
  assert.equal(state.turnOrder[state.currentTurnIndex], 'p1');
  assert.equal(state.turnPhase, 'awaiting_roll');
});

test('Cannot overshoot home and exact roll finishes game', () => {
  const state = createInitialState({ safeSquares: true, randomizeStart: false });
  addPlayerToLobby(state, { id: 'p1', name: 'Red' });
  addPlayerToLobby(state, { id: 'p2', name: 'Blue' });
  startGame(state);

  state.players[0].pawns = [43, 42, 41, 38]; // 1 pawn left at progress 38; needs 2 to reach 40!
  const invalidMoves = getValidMoves(state, 'p1', 6); // 38+6 = 44 > 43 -> invalid
  assert.equal(invalidMoves.length, 0);

  const validMoves = getValidMoves(state, 'p1', 2); // 38+2 = 40 -> valid!
  assert.equal(validMoves.length, 1);

  performRoll(state, 'p1', 2);
  const move = performMove(state, 'p1', 3);
  assert.equal(move.event.playerJustFinished, true);
  assert.equal(move.event.matchFinished, true);
  assert.equal(state.phase, 'finished');
  assert.deepEqual(state.rankings, ['p1', 'p2']);
});

test('Bot AI prioritizes capturing opponent pawn', () => {
  const state = createInitialState({ safeSquares: true, randomizeStart: false });
  addPlayerToLobby(state, { id: 'b1', name: 'Bot', isBot: true });
  addPlayerToLobby(state, { id: 'p2', name: 'Human' });
  startGame(state);

  // Bot (red) has pawn 0 at progress 10 (track 10) and pawn 1 at progress 2 (track 2)
  // Human (blue) has pawn 0 at progress 5 (track 15)
  state.players[0].pawns = [10, 2, -1, -1];
  state.players[1].pawns = [5, -1, -1, -1];

  const choice = chooseBotMove(state, 'b1', 5); // pawn 0 moves 10->15 capturing blue!
  assert.equal(choice, 0);
});

test('secureShuffle preserves all items', () => {
  const input = [1, 2, 3, 4, 5, 6];
  const out = secureShuffle(input);
  assert.deepEqual([...out].sort((a, b) => a - b), input);
});
