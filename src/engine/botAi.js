/**
 * Fair, strategic Bot AI for Chińczyk.
 * Uses the exact same host CSPRNG dice rolls; chooses the best legal move
 * across both Classic and Adventure Island maps.
 */

import { getMapConfig, getTrackIndex } from './boardConfig.js';
import { getValidMoves } from './gameEngine.js';

/**
 * Counts how many opponent pawns are 1..6 steps behind a given track index.
 */
function countThreatsBehind(state, playerId, trackIndex) {
  if (trackIndex === null) return 0;
  const map = getMapConfig(state.options?.mapId || 'classic');
  if (state.options.safeSquares && map.safeIndices.includes(trackIndex)) {
    return 0;
  }
  let threats = 0;
  for (const other of state.players) {
    if (other.id === playerId) continue;
    for (const p of other.pawns) {
      if (p < 0 || p >= map.trackLength) continue;
      const otherTrack = getTrackIndex(other.color, p, map.id);
      const dist = (trackIndex - otherTrack + map.trackLength) % map.trackLength;
      if (dist >= 1 && dist <= 6) {
        threats += 1;
      }
    }
  }
  return threats;
}

/**
 * Picks the highest-scoring legal pawn index for a bot.
 */
export function chooseBotMove(state, playerId, diceValue) {
  const moves = getValidMoves(state, playerId, diceValue);
  if (!moves.length) return null;
  if (moves.length === 1) return moves[0].pawnIndex;

  const map = getMapConfig(state.options?.mapId || 'classic');
  const player = state.players.find((p) => p.id === playerId);
  let bestMove = moves[0];
  let bestScore = -Infinity;

  for (const move of moves) {
    let score = 0;

    // 1. Capturing opponent is super valuable
    if (move.captures.length > 0) {
      score += 125 * move.captures.length;
    }

    // 2. Entering home column (permanently safe!)
    if (move.isHomeEntry) {
      score += 95;
    }

    // 3. Spawning a new pawn from base
    if (move.isSpawn) {
      score += 75;
    }

    // 4. Special Adventure tiles (Portal +5, Turbo +3, Bonus Roll)
    if (move.specialEffect === 'portal') {
      score += 70;
    } else if (move.specialEffect === 'boost') {
      score += 48;
    }
    if (move.isBonusTile) {
      score += 60;
    }

    // 5. Landing on a safe square
    if (move.isSafeLanding) {
      score += 52;
    }

    // 6. Threat delta: reward escaping danger, penalize walking into danger
    const oldTrack = getTrackIndex(player.color, move.fromProgress, map.id);
    const oldThreats = countThreatsBehind(state, playerId, oldTrack);
    const newThreats = countThreatsBehind(state, playerId, move.trackIndex);
    score += (oldThreats - newThreats) * 30;

    // 7. Moving deeper inside home to clear earlier slots
    if (move.fromProgress >= map.trackLength) {
      score += 20 + move.toProgress;
    } else {
      score += move.toProgress * 0.8;
    }

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return bestMove.pawnIndex;
}
