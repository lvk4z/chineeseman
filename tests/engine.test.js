import test from 'node:test';
import assert from 'node:assert/strict';
import { rollFairDie, secureShuffle } from '../src/engine/rng.js';
import {
  COLORS,
  MAPS,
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
  getPlayerAverageRoll,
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
  const chi2 = counts.reduce((acc, c) => acc + ((c - expected) ** 2) / expected, 0);
  assert.ok(chi2 < 25, `Chi-squared ${chi2} too high, counts=${counts}`);
});

test('Classic board geometry has 40 unique track tiles and 4 symmetric safe squares', () => {
  assert.equal(TRACK_COORDS.length, 40);
  const uniqueKeys = new Set(TRACK_COORDS.map(([r, c]) => `${r},${c}`));
  assert.equal(uniqueKeys.size, 40);

  assert.equal(SAFE_TRACK_INDICES.length, 4);
  for (const color of COLORS) {
    const rel = SAFE_TRACK_INDICES.map((idx) => {
      const start = getTrackIndex(color, 0, 'classic');
      return (idx - start + 40) % 40;
    }).sort((a, b) => a - b);
    assert.deepEqual(rel, [8, 18, 28, 38]);
  }
});

test('Adventure map has 48 unique connected track tiles, no home overlaps, and 4-fold symmetry', () => {
  const adv = MAPS.adventure;
  assert.equal(adv.trackCoords.length, 48);
  const trackKeys = new Set(adv.trackCoords.map(([r, c]) => `${r},${c}`));
  assert.equal(trackKeys.size, 48);

  // Adjacent track tiles must be Manhattan distance 1
  for (let i = 0; i < 48; i++) {
    const [r1, c1] = adv.trackCoords[i];
    const [r2, c2] = adv.trackCoords[(i + 1) % 48];
    assert.equal(Math.abs(r1 - r2) + Math.abs(c1 - c2), 1, `Track break between ${i} and ${(i + 1) % 48}`);
  }

  // Home slots must not overlap track
  for (const color of COLORS) {
    for (const [r, c] of adv.homeCoords[color]) {
      assert.ok(!trackKeys.has(`${r},${c}`), `Home slot ${r},${c} overlaps track`);
    }
    const start = getTrackIndex(color, 0, 'adventure');
    const relSafe = adv.safeIndices.map((idx) => (idx - start + 48) % 48).sort((a, b) => a - b);
    assert.deepEqual(relSafe, [10, 22, 34, 46]);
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

  let r = performRoll(state, 'p1', 2);
  assert.equal(r.ok, true);
  assert.equal(r.event.retryInBase, true);
  assert.equal(state.attemptsLeft, 2);

  r = performRoll(state, 'p1', 4);
  assert.equal(r.event.retryInBase, true);
  assert.equal(state.attemptsLeft, 1);

  r = performRoll(state, 'p1', 3);
  assert.equal(r.event.turnEnded, true);
  assert.equal(state.turnOrder[state.currentTurnIndex], 'p2');
});

test('Per-player stats track roll count, roll sum, and average roll accurately', () => {
  const state = createInitialState({ safeSquares: true, randomizeStart: false });
  addPlayerToLobby(state, { id: 'p1', name: 'Ala' });
  addPlayerToLobby(state, { id: 'p2', name: 'Bob' });
  startGame(state);

  assert.equal(getPlayerAverageRoll(state.players[0]), 0);

  performRoll(state, 'p1', 2); // retry 1
  performRoll(state, 'p1', 5); // retry 2
  performRoll(state, 'p1', 6); // spawns!
  performMove(state, 'p1', 0); // bonus roll
  performRoll(state, 'p1', 3);

  const p1 = state.players[0];
  assert.equal(p1.stats.rolls, 4);
  assert.equal(p1.stats.rollSum, 16);
  assert.equal(p1.stats.sixes, 1);
  assert.equal(getPlayerAverageRoll(p1), 4.0);
});

test('Multiple own pawns CAN stack on safe squares, but NOT on regular tiles or home slots', () => {
  // 1) Safe squares enabled -> stacking own pawns on safe square (progress 8 for Red) IS allowed!
  const state = createInitialState({ safeSquares: true, randomizeStart: false });
  addPlayerToLobby(state, { id: 'p1', name: 'Red' });
  addPlayerToLobby(state, { id: 'p2', name: 'Blue' });
  startGame(state);

  // Red pawn 0 already on safe square 8; pawn 1 at progress 4 -> roll 4 lands on 8!
  // Also Red pawn 2 at progress 5, pawn 3 at progress 1 -> roll 4 would land on regular tile 5 (blocked!)
  state.players[0].pawns = [8, 4, 5, 1];

  const moves = getValidMoves(state, 'p1', 4);
  const pawnIndices = moves.map((m) => m.pawnIndex);
  assert.ok(pawnIndices.includes(1), 'Pawn 1 should be allowed to stack on own Pawn 0 at safe square 8');
  assert.ok(!pawnIndices.includes(3), 'Pawn 3 must NOT stack on own Pawn 2 at regular square 5');

  performRoll(state, 'p1', 4);
  const res = performMove(state, 'p1', 1);
  assert.equal(res.ok, true);
  assert.equal(state.players[0].pawns[0], 8);
  assert.equal(state.players[0].pawns[1], 8);

  // 2) Safe squares disabled -> stacking own pawns on tile 8 is NOT allowed
  const unsafeState = createInitialState({ safeSquares: false, randomizeStart: false });
  addPlayerToLobby(unsafeState, { id: 'p1', name: 'Red' });
  addPlayerToLobby(unsafeState, { id: 'p2', name: 'Blue' });
  startGame(unsafeState);
  unsafeState.players[0].pawns = [8, 4, -1, -1];
  const unsafeMoves = getValidMoves(unsafeState, 'p1', 4);
  assert.ok(!unsafeMoves.some((m) => m.pawnIndex === 1), 'Cannot stack own pawns when safeSquares is disabled');

  // 3) Home slots -> stacking own pawns is NEVER allowed
  state.players[0].pawns = [41, 39, -1, -1];
  const homeMoves = getValidMoves(state, 'p1', 2); // 39+2 = 41 (already occupied by pawn 0)
  assert.ok(!homeMoves.some((m) => m.pawnIndex === 1), 'Cannot stack own pawns in home column');
});

test('Safe squares prevent capture when enabled, and allow capture when disabled', () => {
  const safeState = createInitialState({ safeSquares: true, randomizeStart: false });
  addPlayerToLobby(safeState, { id: 'p1', name: 'Red' });
  addPlayerToLobby(safeState, { id: 'p2', name: 'Blue' });
  startGame(safeState);

  safeState.players[0].pawns[0] = 4;
  safeState.players[1].pawns[0] = 38; // track 8 (SAFE)

  const rollRes = performRoll(safeState, 'p1', 4);
  assert.equal(rollRes.ok, true);
  assert.equal(rollRes.event.validMoves[0].isSafeLanding, true);
  assert.equal(rollRes.event.validMoves[0].captures.length, 0);

  const moveRes = performMove(safeState, 'p1', 0);
  assert.equal(moveRes.ok, true);
  assert.equal(safeState.players[0].pawns[0], 8);
  assert.equal(safeState.players[1].pawns[0], 38);

  const unsafeState = createInitialState({ safeSquares: false, randomizeStart: false });
  addPlayerToLobby(unsafeState, { id: 'p1', name: 'Red' });
  addPlayerToLobby(unsafeState, { id: 'p2', name: 'Blue' });
  startGame(unsafeState);

  unsafeState.players[0].pawns[0] = 4;
  unsafeState.players[1].pawns[0] = 38;

  performRoll(unsafeState, 'p1', 4);
  const moveRes2 = performMove(unsafeState, 'p1', 0);
  assert.equal(moveRes2.ok, true);
  assert.equal(moveRes2.event.captures.length, 1);
  assert.equal(unsafeState.players[1].pawns[0], -1);
});

test('Adventure map special tiles: Turbo Boost (+3), Portal (+5), and Golden Bonus Roll', () => {
  const state = createInitialState({ safeSquares: true, randomizeStart: false, mapId: 'adventure' });
  addPlayerToLobby(state, { id: 'p1', name: 'Red' });
  addPlayerToLobby(state, { id: 'p2', name: 'Blue' });
  startGame(state);

  // 1) Turbo Boost at track 3 -> jumps to 6!
  state.players[0].pawns = [0, -1, -1, -1];
  performRoll(state, 'p1', 3);
  const boostRes = performMove(state, 'p1', 0);
  assert.equal(boostRes.ok, true);
  assert.equal(boostRes.event.specialEffect, 'boost');
  assert.equal(boostRes.event.viaProgress, 3);
  assert.equal(boostRes.event.toProgress, 6);
  assert.equal(state.players[0].pawns[0], 6);

  // Advance p2's turn quickly
  state.players[1].pawns = [0, -1, -1, -1];
  performRoll(state, 'p2', 1);
  performMove(state, 'p2', 0);

  // 2) Golden Bonus Roll at track 8 -> gives bonusTurn!
  performRoll(state, 'p1', 2); // 6 -> 8
  const bonusRes = performMove(state, 'p1', 0);
  assert.equal(bonusRes.ok, true);
  assert.equal(bonusRes.event.isBonusTile, true);
  assert.equal(bonusRes.event.bonusTurn, true);
  assert.equal(state.turnOrder[state.currentTurnIndex], 'p1');

  // 3) Portal at track 5 -> warps +5 to Safe Sanctuary 10 (even if another own pawn is already at 10!)
  state.players[0].pawns = [10, 1, -1, -1];
  performRoll(state, 'p1', 4); // pawn 1: 1 + 4 = 5 (Portal!) -> warps to 10 (Safe Sanctuary, stacking with pawn 0!)
  const portalRes = performMove(state, 'p1', 1);
  assert.equal(portalRes.ok, true);
  assert.equal(portalRes.event.specialEffect, 'portal');
  assert.equal(portalRes.event.viaProgress, 5);
  assert.equal(portalRes.event.toProgress, 10);
  assert.equal(state.players[0].pawns[0], 10);
  assert.equal(state.players[0].pawns[1], 10);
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

  state.players[0].pawns = [43, 42, 41, 38];
  const invalidMoves = getValidMoves(state, 'p1', 6);
  assert.equal(invalidMoves.length, 0);

  const validMoves = getValidMoves(state, 'p1', 2);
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

  state.players[0].pawns = [10, 2, -1, -1];
  state.players[1].pawns = [5, -1, -1, -1];

  const choice = chooseBotMove(state, 'b1', 5);
  assert.equal(choice, 0);
});

test('secureShuffle preserves all items', () => {
  const input = [1, 2, 3, 4, 5, 6];
  const out = secureShuffle(input);
  assert.deepEqual([...out].sort((a, b) => a - b), input);
});
