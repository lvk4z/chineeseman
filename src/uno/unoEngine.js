/**
 * Pure, deterministic UNO game engine (standard 108-card deck).
 * Uses the same CSPRNG secureShuffle as Chińczyk and supports:
 *  - 2 to 4 players (online or local with bots)
 *  - Stackable +2 / +4 option (house rule) or classic instant penalty
 *  - Classic draw-1 (with immediate play option) or draw-until-match
 *  - Official 2-player Reverse = Skip rule
 *  - UNO! shout & Catch (+2 penalty) mechanic
 *  - Per-player live & post-game statistics + UNO scoring
 */

import { COLORS, COLOR_META } from '../engine/boardConfig.js';
import { secureShuffle } from '../engine/rng.js';

export const UNO_COLORS = COLORS; // ['red', 'blue', 'green', 'yellow']
export const UNO_COLOR_META = COLOR_META;

export const DEFAULT_UNO_OPTIONS = {
  stackDraw: true, // Allow stacking +2 on +2 and +4 on +2/+4
  drawToMatch: false, // False = draw 1 card (can play immediately if matching); True = draw until matching
  unoPenalty: true, // Require shouting UNO! at 1 card or risk +2 Catch penalty
};

export function createEmptyUnoStats() {
  return {
    cardsPlayed: 0,
    cardsDrawn: 0,
    actionsPlayed: 0,
    unoCalls: 0,
    caughtPenalty: 0,
    catchesMade: 0,
  };
}

/**
 * Builds a standard 108-card UNO deck.
 */
export function createStandardDeck() {
  const deck = [];
  let seq = 1;
  const push = (color, value) => {
    deck.push({ id: `u_${seq++}`, color, value });
  };

  for (const color of UNO_COLORS) {
    push(color, '0');
    for (let n = 1; n <= 9; n++) {
      push(color, String(n));
      push(color, String(n));
    }
    for (let k = 0; k < 2; k++) {
      push(color, 'skip');
      push(color, 'reverse');
      push(color, 'draw2');
    }
  }

  for (let k = 0; k < 4; k++) {
    push('wild', 'wild');
    push('wild', 'wild4');
  }

  return deck;
}

export function getCardPoints(card) {
  if (card.color === 'wild') return 50;
  if (card.value === 'skip' || card.value === 'reverse' || card.value === 'draw2') return 20;
  return parseInt(card.value, 10) || 0;
}

export function getHandPoints(hand) {
  return hand.reduce((sum, c) => sum + getCardPoints(c), 0);
}

export function getCardLabel(card) {
  if (!card) return '';
  switch (card.value) {
    case 'skip': return 'Stop';
    case 'reverse': return 'Zmiana';
    case 'draw2': return '+2';
    case 'wild': return 'Kolor';
    case 'wild4': return '+4';
    default: return card.value;
  }
}

export function isActionCard(card) {
  return card.color === 'wild' || card.value === 'skip' || card.value === 'reverse' || card.value === 'draw2';
}

export function createInitialUnoState(options = {}) {
  return {
    game: 'uno',
    phase: 'lobby', // 'lobby' | 'playing' | 'finished'
    seq: 0,
    options: { ...DEFAULT_UNO_OPTIONS, ...options },
    players: [], // { id, name, color, isBot, connected, hand: [], unoSafe: false, unoArmed: false, stats }
    spectators: [],
    turnOrder: [],
    currentTurnIndex: 0,
    direction: 1, // 1 = clockwise, -1 = counter-clockwise
    drawPile: [],
    discardPile: [],
    activeColor: 'red',
    pendingDraw: 0,
    drawnPlayableCardId: null, // set when player drew a playable card and may play it or pass
    rankings: [],
    lastEvent: null,
    logs: [],
  };
}

export function createUnoPlayer(id, name, color, isBot = false) {
  return {
    id,
    name: name.trim().slice(0, 18) || 'Gracz',
    color,
    isBot,
    connected: true,
    hand: [],
    unoSafe: false,
    unoArmed: false,
    stats: createEmptyUnoStats(),
  };
}

export function getActiveUnoPlayer(state) {
  if (!state.turnOrder.length) return null;
  const id = state.turnOrder[state.currentTurnIndex];
  return state.players.find((p) => p.id === id) || null;
}

export function getTopDiscard(state) {
  if (!state.discardPile.length) return null;
  return state.discardPile[state.discardPile.length - 1];
}

export function addUnoPlayerToLobby(state, { id, name, isBot = false }) {
  const existing = state.players.find((p) => p.id === id);
  if (existing) {
    existing.name = name.trim().slice(0, 18) || existing.name;
    existing.connected = true;
    return { ok: true, role: 'player', player: existing };
  }

  const existingSpec = state.spectators.find((s) => s.id === id);
  if (existingSpec) {
    existingSpec.name = name.trim().slice(0, 18) || existingSpec.name;
    existingSpec.connected = true;
    return { ok: true, role: 'spectator', spectator: existingSpec };
  }

  if (state.phase !== 'lobby' || state.players.length >= 4) {
    const spec = { id, name: name.trim().slice(0, 18) || 'Widz', connected: true };
    state.spectators.push(spec);
    return { ok: true, role: 'spectator', spectator: spec };
  }

  const taken = new Set(state.players.map((p) => p.color));
  const freeColor = UNO_COLORS.find((c) => !taken.has(c)) || 'red';
  const player = createUnoPlayer(id, name, freeColor, isBot);
  state.players.push(player);
  return { ok: true, role: 'player', player };
}

/**
 * Draws N cards from drawPile, reshuffling discardPile (except top card) if needed.
 */
function drawCardsFromDeck(state, count) {
  const drawn = [];
  for (let i = 0; i < count; i++) {
    if (state.drawPile.length === 0) {
      if (state.discardPile.length <= 1) break;
      const top = state.discardPile.pop();
      state.drawPile = secureShuffle(state.discardPile);
      state.discardPile = [top];
    }
    const card = state.drawPile.pop();
    if (card) drawn.push(card);
  }
  return drawn;
}

/**
 * Checks whether a specific card is currently legal to play.
 */
export function canPlayUnoCard(state, card) {
  if (!card) return false;
  const top = getTopDiscard(state);
  if (!top) return true;

  if (state.pendingDraw > 0) {
    if (!state.options.stackDraw) return false;
    if (top.value === 'draw2') {
      return card.value === 'draw2' || card.value === 'wild4';
    }
    if (top.value === 'wild4') {
      return card.value === 'wild4';
    }
    return false;
  }

  if (card.color === 'wild') return true;
  if (card.color === state.activeColor) return true;
  if (card.value === top.value) return true;
  return false;
}

/**
 * Returns all currently playable cards in the given player's hand.
 */
export function getPlayableUnoCards(state, playerId) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return [];
  if (state.drawnPlayableCardId) {
    const drawnCard = player.hand.find((c) => c.id === state.drawnPlayableCardId);
    return drawnCard && canPlayUnoCard(state, drawnCard) ? [drawnCard] : [];
  }
  return player.hand.filter((c) => canPlayUnoCard(state, c));
}

/**
 * Starts a new UNO match.
 */
export function startUnoGame(state, { forcedDeck = null } = {}) {
  if (state.players.length < 2) {
    return { ok: false, error: 'Potrzeba co najmniej 2 graczy.' };
  }

  const deck = forcedDeck ? [...forcedDeck] : secureShuffle(createStandardDeck());
  state.drawPile = deck;
  state.discardPile = [];
  state.direction = 1;
  state.pendingDraw = 0;
  state.drawnPlayableCardId = null;
  state.rankings = [];
  state.logs = [];

  for (const p of state.players) {
    p.hand = drawCardsFromDeck(state, 7);
    p.unoSafe = false;
    p.unoArmed = false;
    p.stats = createEmptyUnoStats();
  }

  // Flip first non-action number card as starting discard for a fair start
  let starterIdx = state.drawPile.findIndex((c) => c.color !== 'wild' && !isActionCard(c));
  if (starterIdx === -1) starterIdx = state.drawPile.length - 1;
  const [firstCard] = state.drawPile.splice(starterIdx, 1);
  state.discardPile = [firstCard];
  state.activeColor = firstCard.color === 'wild' ? UNO_COLORS[0] : firstCard.color;

  state.turnOrder = state.players.map((p) => p.id);
  state.currentTurnIndex = 0;
  state.phase = 'playing';
  state.seq += 1;

  const firstPlayer = getActiveUnoPlayer(state);
  pushUnoLog(state, `Rozdano po 7 kart! Zaczyna ${firstPlayer.name}.`);

  state.lastEvent = {
    type: 'UNO_STARTED',
    seq: state.seq,
    starterId: firstPlayer.id,
    topCard: firstCard,
  };

  return { ok: true, event: state.lastEvent };
}

function stepTurn(state, steps = 1) {
  const n = state.turnOrder.length;
  state.currentTurnIndex = ((state.currentTurnIndex + state.direction * steps) % n + n) % n;
  return getActiveUnoPlayer(state);
}

function finishUnoMatch(state, winner) {
  const others = state.players
    .filter((p) => p.id !== winner.id)
    .sort((a, b) => a.hand.length - b.hand.length || getHandPoints(a.hand) - getHandPoints(b.hand));
  state.rankings = [winner.id, ...others.map((p) => p.id)];
  state.phase = 'finished';
  state.pendingDraw = 0;
  state.drawnPlayableCardId = null;
}

/**
 * Plays a card from the active player's hand.
 */
export function performUnoPlay(state, playerId, cardId, chosenColor = null) {
  if (state.phase !== 'playing') return { ok: false, error: 'Gra nie trwa.' };
  const active = getActiveUnoPlayer(state);
  if (!active || active.id !== playerId) return { ok: false, error: 'To nie jest Twoja tura.' };

  if (state.drawnPlayableCardId && state.drawnPlayableCardId !== cardId) {
    return { ok: false, error: 'Możesz zagrać dobraną kartę lub kliknąć Pas.' };
  }

  const cardIdx = active.hand.findIndex((c) => c.id === cardId);
  if (cardIdx === -1) return { ok: false, error: 'Nie masz tej karty.' };

  const card = active.hand[cardIdx];
  if (!canPlayUnoCard(state, card)) {
    return { ok: false, error: 'Tej karty nie można teraz zagrać.' };
  }

  let nextColor = card.color;
  if (card.color === 'wild') {
    if (!UNO_COLORS.includes(chosenColor)) {
      return { ok: false, error: 'Wybierz kolor dla dzikiej karty.' };
    }
    nextColor = chosenColor;
  }

  // Remove card from hand & place on discard pile
  active.hand.splice(cardIdx, 1);
  state.discardPile.push(card);
  state.activeColor = nextColor;
  state.drawnPlayableCardId = null;

  active.stats.cardsPlayed += 1;
  if (isActionCard(card)) {
    active.stats.actionsPlayed += 1;
  }

  // Update UNO status
  let shoutedUno = false;
  if (active.hand.length === 1) {
    if (active.unoArmed) {
      active.unoSafe = true;
      active.unoArmed = false;
      active.stats.unoCalls += 1;
      shoutedUno = true;
    } else {
      active.unoSafe = false;
    }
  } else {
    active.unoSafe = false;
    active.unoArmed = false;
  }

  // Check win
  if (active.hand.length === 0) {
    finishUnoMatch(state, active);
    state.seq += 1;
    pushUnoLog(state, `🏆 ${active.name} wygrywa partię UNO!`);
    state.lastEvent = {
      type: 'UNO_CARD_PLAYED',
      seq: state.seq,
      playerId,
      playerName: active.name,
      card,
      chosenColor: nextColor,
      effect: 'win',
      shoutedUno,
      matchFinished: true,
      nextPlayerId: null,
    };
    return { ok: true, event: state.lastEvent };
  }

  // Resolve special card effect
  let effect = null;
  let affectedPlayerId = null;
  let affectedPlayerName = null;
  let instantDrawnCount = 0;
  let nextPlayer = null;

  if (card.value === 'skip') {
    effect = 'skip';
    const skipped = getPlayerAtOffset(state, 1);
    affectedPlayerId = skipped?.id || null;
    affectedPlayerName = skipped?.name || null;
    nextPlayer = stepTurn(state, 2);
    pushUnoLog(state, `🚫 ${active.name} blokuje gracza ${affectedPlayerName}!`);
  } else if (card.value === 'reverse') {
    if (state.players.length === 2) {
      effect = 'reverse_skip';
      nextPlayer = stepTurn(state, 2);
      pushUnoLog(state, `🔄 ${active.name} zagrywa Zmianę (w 2 os. = dodatkowy ruch!).`);
    } else {
      effect = 'reverse';
      state.direction *= -1;
      nextPlayer = stepTurn(state, 1);
      pushUnoLog(state, `🔄 ${active.name} zmienia kierunek gry!`);
    }
  } else if (card.value === 'draw2') {
    if (state.options.stackDraw) {
      effect = 'stack2';
      state.pendingDraw += 2;
      nextPlayer = stepTurn(state, 1);
      pushUnoLog(state, `💥 ${active.name} dokłada +2 (pula: +${state.pendingDraw})!`);
    } else {
      effect = 'draw2';
      const victim = getPlayerAtOffset(state, 1);
      if (victim) {
        const dealt = drawCardsFromDeck(state, 2);
        victim.hand.push(...dealt);
        victim.unoSafe = false;
        victim.unoArmed = false;
        victim.stats.cardsDrawn += dealt.length;
        affectedPlayerId = victim.id;
        affectedPlayerName = victim.name;
        instantDrawnCount = dealt.length;
      }
      nextPlayer = stepTurn(state, 2);
      pushUnoLog(state, `💥 ${active.name} rzuca +2 na ${affectedPlayerName}!`);
    }
  } else if (card.value === 'wild4') {
    if (state.options.stackDraw) {
      effect = 'stack4';
      state.pendingDraw += 4;
      nextPlayer = stepTurn(state, 1);
      pushUnoLog(
        state,
        `🌈 ${active.name} rzuca +4 → ${UNO_COLOR_META[nextColor].name} (pula: +${state.pendingDraw})!`
      );
    } else {
      effect = 'wild4';
      const victim = getPlayerAtOffset(state, 1);
      if (victim) {
        const dealt = drawCardsFromDeck(state, 4);
        victim.hand.push(...dealt);
        victim.unoSafe = false;
        victim.unoArmed = false;
        victim.stats.cardsDrawn += dealt.length;
        affectedPlayerId = victim.id;
        affectedPlayerName = victim.name;
        instantDrawnCount = dealt.length;
      }
      nextPlayer = stepTurn(state, 2);
      pushUnoLog(
        state,
        `🌈 ${active.name} rzuca +4 (${UNO_COLOR_META[nextColor].name}) na ${affectedPlayerName}!`
      );
    }
  } else if (card.value === 'wild') {
    effect = 'wild';
    nextPlayer = stepTurn(state, 1);
    pushUnoLog(state, `🌈 ${active.name} zmienia kolor na ${UNO_COLOR_META[nextColor].name}.`);
  } else {
    nextPlayer = stepTurn(state, 1);
  }

  state.seq += 1;
  state.lastEvent = {
    type: 'UNO_CARD_PLAYED',
    seq: state.seq,
    playerId,
    playerName: active.name,
    card,
    chosenColor: nextColor,
    effect,
    pendingDraw: state.pendingDraw,
    affectedPlayerId,
    affectedPlayerName,
    instantDrawnCount,
    shoutedUno,
    matchFinished: false,
    nextPlayerId: nextPlayer?.id || null,
  };

  return { ok: true, event: state.lastEvent };
}

function getPlayerAtOffset(state, offset) {
  const n = state.turnOrder.length;
  if (!n) return null;
  const idx = ((state.currentTurnIndex + state.direction * offset) % n + n) % n;
  const pid = state.turnOrder[idx];
  return state.players.find((p) => p.id === pid) || null;
}

/**
 * Active player draws from the deck (either taking pending +2/+4 penalty, or normal draw).
 */
export function performUnoDraw(state, playerId) {
  if (state.phase !== 'playing') return { ok: false, error: 'Gra nie trwa.' };
  const active = getActiveUnoPlayer(state);
  if (!active || active.id !== playerId) return { ok: false, error: 'To nie jest Twoja tura.' };
  if (state.drawnPlayableCardId) return { ok: false, error: 'Zagraj dobraną kartę lub kliknij Pas.' };

  // Case 1: Taking stacked penalty (+2/+4/...)
  if (state.pendingDraw > 0) {
    const penaltyCount = state.pendingDraw;
    const dealt = drawCardsFromDeck(state, penaltyCount);
    active.hand.push(...dealt);
    active.unoSafe = false;
    active.unoArmed = false;
    active.stats.cardsDrawn += dealt.length;
    state.pendingDraw = 0;

    const nextPlayer = stepTurn(state, 1);
    state.seq += 1;
    pushUnoLog(state, `📥 ${active.name} dobiera karę +${dealt.length} kart.`);
    state.lastEvent = {
      type: 'UNO_DREW_CARDS',
      seq: state.seq,
      playerId,
      playerName: active.name,
      count: dealt.length,
      wasPenalty: true,
      canPlayDrawn: false,
      turnEnded: true,
      nextPlayerId: nextPlayer?.id || null,
    };
    return { ok: true, event: state.lastEvent };
  }

  // Case 2: Normal draw (1 card or draw-until-match)
  const dealt = [];
  if (state.options.drawToMatch) {
    for (let guard = 0; guard < 12; guard++) {
      const [c] = drawCardsFromDeck(state, 1);
      if (!c) break;
      dealt.push(c);
      if (canPlayUnoCard(state, c)) break;
    }
  } else {
    const [c] = drawCardsFromDeck(state, 1);
    if (c) dealt.push(c);
  }

  if (!dealt.length) {
    const nextPlayer = stepTurn(state, 1);
    state.seq += 1;
    state.lastEvent = {
      type: 'UNO_DREW_CARDS',
      seq: state.seq,
      playerId,
      playerName: active.name,
      count: 0,
      wasPenalty: false,
      canPlayDrawn: false,
      turnEnded: true,
      nextPlayerId: nextPlayer?.id || null,
    };
    return { ok: true, event: state.lastEvent };
  }

  active.hand.push(...dealt);
  active.unoSafe = false;
  active.unoArmed = false;
  active.stats.cardsDrawn += dealt.length;

  const lastDrawn = dealt[dealt.length - 1];
  const canPlayDrawn = canPlayUnoCard(state, lastDrawn);

  if (canPlayDrawn) {
    state.drawnPlayableCardId = lastDrawn.id;
    state.seq += 1;
    pushUnoLog(state, `🃏 ${active.name} dobrał(a) ${dealt.length} kartę — pasuje!`);
    state.lastEvent = {
      type: 'UNO_DREW_CARDS',
      seq: state.seq,
      playerId,
      playerName: active.name,
      count: dealt.length,
      wasPenalty: false,
      canPlayDrawn: true,
      turnEnded: false,
      nextPlayerId: active.id,
    };
    return { ok: true, event: state.lastEvent };
  }

  const nextPlayer = stepTurn(state, 1);
  state.seq += 1;
  pushUnoLog(state, `🃏 ${active.name} dobrał(a) kartę i kończy turę.`);
  state.lastEvent = {
    type: 'UNO_DREW_CARDS',
    seq: state.seq,
    playerId,
    playerName: active.name,
    count: dealt.length,
    wasPenalty: false,
    canPlayDrawn: false,
    turnEnded: true,
    nextPlayerId: nextPlayer?.id || null,
  };
  return { ok: true, event: state.lastEvent };
}

/**
 * Active player passes after drawing a playable card.
 */
export function performUnoPass(state, playerId) {
  if (state.phase !== 'playing') return { ok: false, error: 'Gra nie trwa.' };
  const active = getActiveUnoPlayer(state);
  if (!active || active.id !== playerId) return { ok: false, error: 'To nie jest Twoja tura.' };
  if (!state.drawnPlayableCardId) return { ok: false, error: 'Najpierw dobierz kartę.' };

  state.drawnPlayableCardId = null;
  const nextPlayer = stepTurn(state, 1);
  state.seq += 1;
  state.lastEvent = {
    type: 'UNO_PASSED',
    seq: state.seq,
    playerId,
    playerName: active.name,
    nextPlayerId: nextPlayer?.id || null,
  };
  return { ok: true, event: state.lastEvent };
}

/**
 * Player calls UNO! (either when holding 2 cards right before playing, or holding 1 card).
 */
export function performCallUno(state, playerId) {
  if (state.phase !== 'playing') return { ok: false, error: 'Gra nie trwa.' };
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: 'Nie znaleziono gracza.' };

  if (player.hand.length === 2) {
    if (player.unoArmed) return { ok: false, error: 'UNO już aktywowane.' };
    player.unoArmed = true;
    state.seq += 1;
    pushUnoLog(state, `🔥 ${player.name} krzyczy UNO!`);
    state.lastEvent = {
      type: 'UNO_SHOUTED',
      seq: state.seq,
      playerId,
      playerName: player.name,
    };
    return { ok: true, event: state.lastEvent };
  }

  if (player.hand.length === 1 && !player.unoSafe) {
    player.unoSafe = true;
    player.stats.unoCalls += 1;
    state.seq += 1;
    pushUnoLog(state, `🔥 ${player.name} krzyczy UNO!`);
    state.lastEvent = {
      type: 'UNO_SHOUTED',
      seq: state.seq,
      playerId,
      playerName: player.name,
    };
    return { ok: true, event: state.lastEvent };
  }

  return { ok: false, error: 'UNO możesz krzyknąć przy 1 lub 2 kartach.' };
}

/**
 * Catches a player who dropped to 1 card without shouting UNO! (+2 penalty cards).
 */
export function performCatchUno(state, catcherId, targetId) {
  if (state.phase !== 'playing' || !state.options.unoPenalty) {
    return { ok: false, error: 'Kara UNO jest wyłączona.' };
  }
  if (catcherId === targetId) return { ok: false, error: 'Nie możesz złapać samego siebie.' };

  const catcher = state.players.find((p) => p.id === catcherId);
  const target = state.players.find((p) => p.id === targetId);
  if (!catcher || !target) return { ok: false, error: 'Nie znaleziono gracza.' };

  if (target.hand.length !== 1 || target.unoSafe) {
    return { ok: false, error: 'Ten gracz jest bezpieczny.' };
  }

  const penalty = drawCardsFromDeck(state, 2);
  target.hand.push(...penalty);
  target.unoSafe = false;
  target.unoArmed = false;
  target.stats.cardsDrawn += penalty.length;
  target.stats.caughtPenalty += 1;
  catcher.stats.catchesMade += 1;

  state.seq += 1;
  pushUnoLog(state, `😈 ${catcher.name} złapał(a) ${target.name} bez UNO! (+2 karty)`);
  state.lastEvent = {
    type: 'UNO_CAUGHT',
    seq: state.seq,
    catcherId,
    catcherName: catcher.name,
    targetId,
    targetName: target.name,
    count: penalty.length,
  };
  return { ok: true, event: state.lastEvent };
}

export function resetUnoToLobby(state) {
  state.phase = 'lobby';
  state.turnOrder = [];
  state.currentTurnIndex = 0;
  state.direction = 1;
  state.drawPile = [];
  state.discardPile = [];
  state.pendingDraw = 0;
  state.drawnPlayableCardId = null;
  state.rankings = [];
  for (const p of state.players) {
    p.hand = [];
    p.unoSafe = false;
    p.unoArmed = false;
    p.stats = createEmptyUnoStats();
  }
  state.seq += 1;
  state.lastEvent = { type: 'UNO_RETURNED_TO_LOBBY', seq: state.seq };
  return state.lastEvent;
}

function pushUnoLog(state, text) {
  state.logs.unshift({
    id: `${Date.now()}_${state.seq}_${state.logs.length}`,
    text,
    time: new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  });
  if (state.logs.length > 25) state.logs.length = 25;
}
