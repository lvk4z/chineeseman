/**
 * Smart, fair Bot AI for UNO.
 * Plays strictly legal moves from its hand, stacks +2/+4 when possible,
 * attacks opponents low on cards, and picks its dominant color for Wild cards.
 */

import { UNO_COLORS, getPlayableUnoCards, getCardPoints } from './unoEngine.js';

/**
 * Picks the most frequent non-wild color in the bot's hand.
 */
function pickBestWildColor(hand, excludeCardId) {
  const counts = { red: 0, blue: 0, green: 0, yellow: 0 };
  for (const c of hand) {
    if (c.id === excludeCardId || c.color === 'wild') continue;
    if (counts[c.color] !== undefined) counts[c.color] += 1;
  }
  let best = UNO_COLORS[0];
  let bestVal = -1;
  for (const col of UNO_COLORS) {
    if (counts[col] > bestVal) {
      bestVal = counts[col];
      best = col;
    }
  }
  return best;
}

/**
 * Returns { action: 'play', cardId, chosenColor } or { action: 'draw' }.
 */
export function chooseUnoBotAction(state, playerId) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return { action: 'draw' };

  const playable = getPlayableUnoCards(state, playerId);
  if (!playable.length) {
    return { action: 'draw' };
  }

  // Check if next opponent is dangerous (<= 2 cards)
  const n = state.turnOrder.length;
  const nextIdx = ((state.currentTurnIndex + state.direction) % n + n) % n;
  const nextPlayer = state.players.find((p) => p.id === state.turnOrder[nextIdx]);
  const nextIsCloseToWin = nextPlayer && nextPlayer.hand.length <= 2;

  let bestCard = playable[0];
  let bestScore = -Infinity;

  for (const card of playable) {
    let score = 0;

    // 1. Under penalty stack: prefer +2 over +4 to save wild4!
    if (state.pendingDraw > 0) {
      score += card.value === 'draw2' ? 120 : 90;
    } else {
      // Save wild cards unless needed or attacking a near-winner
      if (card.color === 'wild') {
        score += card.value === 'wild4' ? (nextIsCloseToWin ? 70 : -35) : -20;
      } else {
        score += 30;
        // Prefer cards in our most abundant color
        const sameColorCount = player.hand.filter((c) => c.color === card.color).length;
        score += sameColorCount * 4;
      }

      // Attack next player if they're close to winning!
      if (nextIsCloseToWin) {
        if (card.value === 'draw2') score += 65;
        else if (card.value === 'skip') score += 55;
        else if (card.value === 'reverse') score += 45;
      }

      // Shed higher point cards first when safe
      score += getCardPoints(card) * 0.5;
    }

    if (score > bestScore) {
      bestScore = score;
      bestCard = card;
    }
  }

  const chosenColor = bestCard.color === 'wild' ? pickBestWildColor(player.hand, bestCard.id) : null;
  return {
    action: 'play',
    cardId: bestCard.id,
    chosenColor,
  };
}
