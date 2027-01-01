/**
 * Polish Chińczyk game engine.
 * Pure, deterministic state transitions driven by host-validated actions and CSPRNG dice.
 * Supports:
 *  - Classic 11x11 and Adventure Island 13x13 maps (turbo boosts, portals, golden bonus tiles)
 *  - Stacking multiple own pawns on safe squares
 *  - Rich per-player roll statistics (total rolls, sum, average, sixes, captures, captured)
 */

import {
  COLORS,
  COLOR_META,
  PAWNS_PER_PLAYER,
  getMapConfig,
  getTrackIndex,
} from './boardConfig.js';
import { rollFairDie, secureShuffle } from './rng.js';

export const DEFAULT_OPTIONS = {
  safeSquares: true, // Symmetric safe fields where pawns cannot be captured & own pawns may stack
  randomizeStart: true, // Randomize base colors & starting player on match start
  threeAttemptsFromBase: true, // Classic rule: 3 rolls to get a 6 when locked in base
  mapId: 'classic', // 'classic' | 'adventure'
};

export function createEmptyStats() {
  return {
    rolls: 0,
    rollSum: 0,
    sixes: 0,
    captures: 0,
    captured: 0,
    diceCounts: [0, 0, 0, 0, 0, 0],
  };
}

export function getPlayerAverageRoll(player) {
  const rolls = player?.stats?.rolls || 0;
  if (rolls === 0) return 0;
  const sum = player?.stats?.rollSum || 0;
  return sum / rolls;
}

/**
 * Creates initial lobby/game state.
 */
export function createInitialState(options = {}) {
  return {
    phase: 'lobby', // 'lobby' | 'drawing' | 'playing' | 'finished'
    seq: 0,
    options: { ...DEFAULT_OPTIONS, ...options },
    players: [],
    spectators: [],
    turnOrder: [],
    currentTurnIndex: 0,
    turnPhase: 'awaiting_roll', // 'awaiting_roll' | 'awaiting_move'
    diceValue: null,
    attemptsLeft: 1,
    consecutiveSixes: 0,
    rankings: [],
    diceHistory: [0, 0, 0, 0, 0, 0],
    totalRolls: 0,
    drawResult: null,
    lastEvent: null,
    logs: [],
  };
}

export function createPlayer(id, name, color, isBot = false) {
  return {
    id,
    name: name.trim().slice(0, 18) || 'Gracz',
    color,
    isBot,
    connected: true,
    pawns: Array(PAWNS_PER_PLAYER).fill(-1),
    stats: createEmptyStats(),
  };
}

export function getStateMap(state) {
  return getMapConfig(state?.options?.mapId || 'classic');
}

export function getActivePlayer(state) {
  if (!state.turnOrder.length) return null;
  const id = state.turnOrder[state.currentTurnIndex];
  return state.players.find((p) => p.id === id) || null;
}

export function isPlayerFinished(player, mapId = 'classic') {
  const map = getMapConfig(mapId);
  return player.pawns.every((p) => p >= map.trackLength);
}

/**
 * Checks whether a player is completely locked in base (all pawns either in base -1
 * or packed tightly into the deepest home slots where NO roll 1..5 can move them).
 */
export function isPlayerLockedInBase(player, mapId = 'classic') {
  const map = getMapConfig(mapId);
  const hasBasePawn = player.pawns.some((p) => p === -1);
  if (!hasBasePawn) return false;

  const hasTrackPawn = player.pawns.some((p) => p >= 0 && p < map.trackLength);
  if (hasTrackPawn) return false;

  const homeSet = new Set(player.pawns.filter((p) => p >= map.trackLength));
  for (const pos of homeSet) {
    for (let target = pos + 1; target < map.trackLength + map.homeLength; target++) {
      if (!homeSet.has(target)) {
        return false;
      }
    }
  }
  return true;
}

export function getInitialAttemptsForPlayer(state, player) {
  const mapId = state.options.mapId || 'classic';
  if (state.options.threeAttemptsFromBase && isPlayerLockedInBase(player, mapId)) {
    return 3;
  }
  return 1;
}

/**
 * Computes all legal moves for a given player and dice roll.
 * Allows stacking MULTIPLE own pawns on safe squares when `options.safeSquares` is enabled!
 * Resolves special Adventure map tiles (Turbo Boost +3, Portal +5, Golden Bonus Roll).
 */
export function getValidMoves(state, playerId, diceValue) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || diceValue < 1 || diceValue > 6) return [];

  const map = getStateMap(state);
  const mapId = map.id;
  const moves = [];
  const ownProgressSet = new Set(player.pawns.filter((p) => p >= 0));

  for (let pawnIndex = 0; pawnIndex < player.pawns.length; pawnIndex++) {
    const fromProgress = player.pawns[pawnIndex];
    let rawProgress;

    if (fromProgress === -1) {
      if (diceValue !== 6) continue;
      rawProgress = 0;
    } else {
      rawProgress = fromProgress + diceValue;
      if (rawProgress >= map.trackLength + map.homeLength) continue;
    }

    // Check Adventure map special landing tiles (boost / portal)
    let toProgress = rawProgress;
    let viaProgress = null;
    let specialEffect = null;

    if (rawProgress >= 0 && rawProgress < map.trackLength) {
      const rawTrackIndex = getTrackIndex(player.color, rawProgress, mapId);
      const boostDelta = map.boostTiles[rawTrackIndex] || 0;
      const portalDelta = map.portalTiles[rawTrackIndex] || 0;

      if (boostDelta > 0 && rawProgress + boostDelta < map.trackLength) {
        viaProgress = rawProgress;
        toProgress = rawProgress + boostDelta;
        specialEffect = 'boost';
      } else if (portalDelta > 0 && rawProgress + portalDelta < map.trackLength) {
        viaProgress = rawProgress;
        toProgress = rawProgress + portalDelta;
        specialEffect = 'portal';
      }
    }

    const destTrackIndex = getTrackIndex(player.color, toProgress, mapId);
    const isSafeLanding =
      destTrackIndex !== null &&
      Boolean(state.options.safeSquares) &&
      map.safeIndices.includes(destTrackIndex);

    const isBonusTile =
      destTrackIndex !== null &&
      map.bonusRollIndices.includes(destTrackIndex);

    if (!specialEffect && isBonusTile) {
      specialEffect = 'bonus';
    }

    // Allow stacking own pawns ONLY on safe squares; forbid landing on own pawn elsewhere (regular track or home slots)
    if (ownProgressSet.has(toProgress) && !isSafeLanding) {
      continue;
    }

    // Captures happen only on non-safe track tiles
    const captures = [];
    if (destTrackIndex !== null && !isSafeLanding) {
      for (const other of state.players) {
        if (other.id === player.id) continue;
        for (let oi = 0; oi < other.pawns.length; oi++) {
          const otherTrack = getTrackIndex(other.color, other.pawns[oi], mapId);
          if (otherTrack === destTrackIndex) {
            captures.push({
              playerId: other.id,
              playerName: other.name,
              color: other.color,
              pawnIndex: oi,
              fromProgress: other.pawns[oi],
            });
          }
        }
      }
    }

    moves.push({
      pawnIndex,
      fromProgress,
      viaProgress,
      toProgress,
      trackIndex: destTrackIndex,
      isSpawn: fromProgress === -1,
      isHomeEntry: fromProgress < map.trackLength && toProgress >= map.trackLength,
      isSafeLanding,
      isBonusTile,
      specialEffect,
      captures,
    });
  }

  return moves;
}

/**
 * Adds a player to the lobby (assigning the first free color).
 */
export function addPlayerToLobby(state, { id, name, isBot = false }) {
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

  const takenColors = new Set(state.players.map((p) => p.color));
  const freeColor = COLORS.find((c) => !takenColors.has(c));
  const player = createPlayer(id, name, freeColor, isBot);
  state.players.push(player);
  return { ok: true, role: 'player', player };
}

/**
 * Changes a player's preferred color in lobby (swapping if another player holds it).
 */
export function selectLobbyColor(state, playerId, targetColor) {
  if (state.phase !== 'lobby' || !COLORS.includes(targetColor)) return false;
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.color === targetColor) return false;

  const holder = state.players.find((p) => p.color === targetColor);
  const oldColor = player.color;
  player.color = targetColor;
  if (holder) {
    holder.color = oldColor;
  }
  return true;
}

/**
 * Randomizes base colors (optional) and starting turn order using CSPRNG Fisher-Yates shuffle.
 */
export function assignColorsAndOrder(state, { randomizeColors = true, randomizeFirst = true } = {}) {
  const count = state.players.length;
  if (count < 2) return null;

  if (randomizeColors) {
    let availableColors;
    if (count === 2) {
      const pairs = [
        ['red', 'green'],
        ['blue', 'yellow'],
      ];
      const chosenPair = pairs[secureShuffle([0, 1])[0]];
      availableColors = secureShuffle(chosenPair);
    } else {
      availableColors = secureShuffle(COLORS).slice(0, count);
    }

    const shuffledPlayers = secureShuffle(state.players);
    shuffledPlayers.forEach((p, idx) => {
      p.color = availableColors[idx];
    });
  }

  const clockwisePlayers = [...state.players].sort(
    (a, b) => COLORS.indexOf(a.color) - COLORS.indexOf(b.color)
  );

  let startOffset = 0;
  if (randomizeFirst) {
    startOffset = secureShuffle(clockwisePlayers.map((_, i) => i))[0];
  } else if (state.turnOrder.length === clockwisePlayers.length) {
    const existingFirst = clockwisePlayers.findIndex((p) => p.id === state.turnOrder[0]);
    if (existingFirst >= 0) startOffset = existingFirst;
  }

  const ordered = [
    ...clockwisePlayers.slice(startOffset),
    ...clockwisePlayers.slice(0, startOffset),
  ];

  state.turnOrder = ordered.map((p) => p.id);
  state.currentTurnIndex = 0;

  return {
    assignments: ordered.map((p, idx) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      order: idx + 1,
    })),
    starterId: ordered[0].id,
    starterName: ordered[0].name,
    starterColor: ordered[0].color,
  };
}

/**
 * Starts the game from the lobby.
 */
export function startGame(state) {
  if (state.players.length < 2) {
    return { ok: false, error: 'Potrzeba co najmniej 2 graczy.' };
  }

  for (const p of state.players) {
    p.pawns = Array(PAWNS_PER_PLAYER).fill(-1);
    p.stats = createEmptyStats();
  }

  const drawResult = assignColorsAndOrder(state, {
    randomizeColors: state.options.randomizeStart,
    randomizeFirst: state.options.randomizeStart,
  });

  state.rankings = [];
  state.diceHistory = [0, 0, 0, 0, 0, 0];
  state.totalRolls = 0;
  state.diceValue = null;
  state.consecutiveSixes = 0;
  state.turnPhase = 'awaiting_roll';
  state.drawResult = drawResult;
  state.logs = [];

  const firstPlayer = getActivePlayer(state);
  state.attemptsLeft = getInitialAttemptsForPlayer(state, firstPlayer);
  state.phase = 'playing';
  state.seq += 1;

  const starterColorName = COLOR_META[firstPlayer.color].name;
  pushLog(state, `Gra rozpoczęta! Zaczyna ${firstPlayer.name} (${starterColorName}).`);

  state.lastEvent = {
    type: 'GAME_STARTED',
    seq: state.seq,
    drawResult,
    randomized: state.options.randomizeStart,
  };

  return { ok: true, event: state.lastEvent };
}

/**
 * Advances turn to the next unfinished player.
 */
function advanceTurn(state) {
  const mapId = state.options.mapId || 'classic';
  const n = state.turnOrder.length;
  for (let offset = 1; offset <= n; offset++) {
    const nextIdx = (state.currentTurnIndex + offset) % n;
    const nextId = state.turnOrder[nextIdx];
    const nextPlayer = state.players.find((p) => p.id === nextId);
    if (nextPlayer && !isPlayerFinished(nextPlayer, mapId)) {
      state.currentTurnIndex = nextIdx;
      state.turnPhase = 'awaiting_roll';
      state.diceValue = null;
      state.consecutiveSixes = 0;
      state.attemptsLeft = getInitialAttemptsForPlayer(state, nextPlayer);
      return nextPlayer;
    }
  }
  return null;
}

/**
 * Executes a fair dice roll for the active player.
 */
export function performRoll(state, playerId, forcedRoll = null) {
  if (state.phase !== 'playing') return { ok: false, error: 'Gra nie trwa.' };
  if (state.turnPhase !== 'awaiting_roll') return { ok: false, error: 'Najpierw wybierz pionek.' };

  const active = getActivePlayer(state);
  if (!active || active.id !== playerId) {
    return { ok: false, error: 'To nie jest Twoja tura.' };
  }

  const roll = forcedRoll !== null ? forcedRoll : rollFairDie();
  state.diceValue = roll;
  state.totalRolls += 1;
  state.diceHistory[roll - 1] += 1;

  if (!active.stats) active.stats = createEmptyStats();
  if (!Array.isArray(active.stats.diceCounts)) active.stats.diceCounts = [0, 0, 0, 0, 0, 0];
  active.stats.rolls += 1;
  active.stats.rollSum = (active.stats.rollSum || 0) + roll;
  active.stats.diceCounts[roll - 1] += 1;

  if (roll === 6) {
    active.stats.sixes += 1;
    state.consecutiveSixes += 1;
  } else {
    state.consecutiveSixes = 0;
  }

  const validMoves = getValidMoves(state, playerId, roll);
  state.seq += 1;

  if (validMoves.length > 0) {
    state.turnPhase = 'awaiting_move';
    state.attemptsLeft = 0;
    pushLog(state, `${active.name} wyrzucił(a) ${roll}.`);
    state.lastEvent = {
      type: 'DICE_ROLLED',
      seq: state.seq,
      playerId,
      color: active.color,
      roll,
      validMoves,
      turnEnded: false,
      retryInBase: false,
    };
    return { ok: true, event: state.lastEvent };
  }

  if (state.attemptsLeft > 1) {
    state.attemptsLeft -= 1;
    state.turnPhase = 'awaiting_roll';
    pushLog(state, `${active.name} wyrzucił(a) ${roll} (zostały ${state.attemptsLeft} próby na 6).`);
    state.lastEvent = {
      type: 'DICE_ROLLED',
      seq: state.seq,
      playerId,
      color: active.color,
      roll,
      validMoves: [],
      turnEnded: false,
      retryInBase: true,
      attemptsLeft: state.attemptsLeft,
    };
    return { ok: true, event: state.lastEvent };
  }

  pushLog(state, `${active.name} wyrzucił(a) ${roll} — brak ruchu.`);
  const nextPlayer = advanceTurn(state);
  state.lastEvent = {
    type: 'DICE_ROLLED',
    seq: state.seq,
    playerId,
    color: active.color,
    roll,
    validMoves: [],
    turnEnded: true,
    retryInBase: false,
    nextPlayerId: nextPlayer ? nextPlayer.id : null,
  };
  return { ok: true, event: state.lastEvent };
}

/**
 * Executes a validated pawn move for the active player.
 */
export function performMove(state, playerId, pawnIndex) {
  if (state.phase !== 'playing') return { ok: false, error: 'Gra nie trwa.' };
  if (state.turnPhase !== 'awaiting_move') return { ok: false, error: 'Najpierw rzuć kostką.' };

  const active = getActivePlayer(state);
  if (!active || active.id !== playerId) {
    return { ok: false, error: 'To nie jest Twoja tura.' };
  }

  const validMoves = getValidMoves(state, playerId, state.diceValue);
  const move = validMoves.find((m) => m.pawnIndex === pawnIndex);
  if (!move) {
    return { ok: false, error: 'Nieprawidłowy ruch pionkiem.' };
  }

  const mapId = state.options.mapId || 'classic';
  const rolledSix = state.diceValue === 6;

  // Apply move
  active.pawns[pawnIndex] = move.toProgress;

  // Apply captures
  for (const cap of move.captures) {
    const victim = state.players.find((p) => p.id === cap.playerId);
    if (victim) {
      victim.pawns[cap.pawnIndex] = -1;
      victim.stats.captured += 1;
      active.stats.captures += 1;
      pushLog(state, `💥 ${active.name} zbił(a) pionek gracza ${victim.name}!`);
    }
  }

  if (move.specialEffect === 'boost') {
    pushLog(state, `⚡ ${active.name} odpalił(a) TURBO (+3 pola)!`);
  } else if (move.specialEffect === 'portal') {
    pushLog(state, `🌀 ${active.name} wskoczył(a) w PORTAL (+5 pól)!`);
  } else if (move.isBonusTile) {
    pushLog(state, `⭐ ${active.name} zdobywa dodatkowy rzut ze Złotego Pola!`);
  } else if (move.isSpawn) {
    pushLog(state, `${active.name} wprowadził(a) pionek na planszę.`);
  } else if (move.isHomeEntry) {
    pushLog(state, `🏠 ${active.name} wprowadził(a) pionek do domku!`);
  } else if (move.isSafeLanding) {
    pushLog(state, `🛡️ ${active.name} stanął/stanęła na polu bezpiecznym.`);
  }

  let playerJustFinished = false;
  if (isPlayerFinished(active, mapId) && !state.rankings.includes(active.id)) {
    state.rankings.push(active.id);
    playerJustFinished = true;
    const place = state.rankings.length;
    pushLog(state, `🏆 ${active.name} ukończył(a) grę na ${place}. miejscu!`);
  }

  const unfinished = state.players.filter((p) => !isPlayerFinished(p, mapId));
  let matchFinished = false;
  if (unfinished.length <= 1) {
    if (unfinished.length === 1 && !state.rankings.includes(unfinished[0].id)) {
      state.rankings.push(unfinished[0].id);
    }
    state.phase = 'finished';
    state.turnPhase = 'awaiting_roll';
    state.diceValue = null;
    matchFinished = true;
  }

  let bonusTurn = false;
  let nextPlayerId = null;

  if (!matchFinished) {
    if ((rolledSix || move.isBonusTile) && !playerJustFinished) {
      bonusTurn = true;
      state.turnPhase = 'awaiting_roll';
      state.diceValue = null;
      state.attemptsLeft = getInitialAttemptsForPlayer(state, active);
      nextPlayerId = active.id;
      pushLog(
        state,
        rolledSix
          ? `🎲 ${active.name} ma dodatkowy rzut za szóstkę!`
          : `⭐ ${active.name} ma dodatkowy rzut za Złote Pole!`
      );
    } else {
      const next = advanceTurn(state);
      nextPlayerId = next ? next.id : null;
    }
  }

  state.seq += 1;
  state.lastEvent = {
    type: 'PAWN_MOVED',
    seq: state.seq,
    playerId,
    playerName: active.name,
    color: active.color,
    pawnIndex,
    fromProgress: move.fromProgress,
    viaProgress: move.viaProgress,
    toProgress: move.toProgress,
    isSpawn: move.isSpawn,
    isHomeEntry: move.isHomeEntry,
    isSafeLanding: move.isSafeLanding,
    isBonusTile: move.isBonusTile,
    specialEffect: move.specialEffect,
    captures: move.captures,
    bonusTurn,
    playerJustFinished,
    matchFinished,
    nextPlayerId,
  };

  return { ok: true, event: state.lastEvent };
}

/**
 * Resets match back to lobby keeping connected players and options.
 */
export function resetToLobby(state) {
  state.phase = 'lobby';
  state.turnOrder = [];
  state.currentTurnIndex = 0;
  state.turnPhase = 'awaiting_roll';
  state.diceValue = null;
  state.attemptsLeft = 1;
  state.consecutiveSixes = 0;
  state.rankings = [];
  state.drawResult = null;
  for (const p of state.players) {
    p.pawns = Array(PAWNS_PER_PLAYER).fill(-1);
    p.stats = createEmptyStats();
  }
  state.seq += 1;
  state.lastEvent = { type: 'RETURNED_TO_LOBBY', seq: state.seq };
  return state.lastEvent;
}

function pushLog(state, text) {
  state.logs.unshift({
    id: `${Date.now()}_${state.seq}_${state.logs.length}`,
    text,
    time: new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  });
  if (state.logs.length > 30) {
    state.logs.length = 30;
  }
}
