/**
 * Classic Polish Chińczyk game engine.
 * Pure, deterministic state transitions driven by host-validated actions and CSPRNG dice.
 */

import {
  COLORS,
  COLOR_META,
  TRACK_LENGTH,
  HOME_LENGTH,
  PAWNS_PER_PLAYER,
  SAFE_TRACK_INDICES,
  getTrackIndex,
} from './boardConfig.js';
import { rollFairDie, secureShuffle } from './rng.js';

export const DEFAULT_OPTIONS = {
  safeSquares: true, // 4 symmetric safe fields (8, 18, 28, 38)
  randomizeStart: true, // Randomize base colors & starting player on match start
  threeAttemptsFromBase: true, // Classic rule: 3 rolls to get a 6 when locked in base
};

/**
 * Creates initial lobby/game state.
 */
export function createInitialState(options = {}) {
  return {
    phase: 'lobby', // 'lobby' | 'drawing' | 'playing' | 'finished'
    seq: 0,
    options: { ...DEFAULT_OPTIONS, ...options },
    players: [], // { id, name, color, isBot, connected, pawns: [-1,-1,-1,-1], stats: { rolls, sixes, captures, captured } }
    spectators: [], // { id, name, connected }
    turnOrder: [], // array of player IDs in clockwise play order starting from randomly chosen first player
    currentTurnIndex: 0,
    turnPhase: 'awaiting_roll', // 'awaiting_roll' | 'awaiting_move'
    diceValue: null,
    attemptsLeft: 1,
    consecutiveSixes: 0,
    rankings: [], // player IDs in order of finishing (1st, 2nd, ...)
    diceHistory: [0, 0, 0, 0, 0, 0], // counts of 1..6 for fairness transparency
    totalRolls: 0,
    drawResult: null, // details of color & position shuffle animation
    lastEvent: null, // last event payload for animations/sound
    logs: [], // recent activity entries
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
    stats: {
      rolls: 0,
      sixes: 0,
      captures: 0,
      captured: 0,
    },
  };
}

export function getActivePlayer(state) {
  if (!state.turnOrder.length) return null;
  const id = state.turnOrder[state.currentTurnIndex];
  return state.players.find((p) => p.id === id) || null;
}

export function isPlayerFinished(player) {
  return player.pawns.every((p) => p >= TRACK_LENGTH);
}

/**
 * Checks whether a player is completely locked in base (all pawns either in base -1
 * or packed tightly into the deepest home slots where NO roll 1..5 can move them).
 * Under classic rules, such a player gets up to 3 attempts to roll a 6.
 */
export function isPlayerLockedInBase(player) {
  const hasBasePawn = player.pawns.some((p) => p === -1);
  if (!hasBasePawn) return false;

  // Any pawn on the main track can potentially move on rolls 1..5
  const hasTrackPawn = player.pawns.some((p) => p >= 0 && p < TRACK_LENGTH);
  if (hasTrackPawn) return false;

  // Remaining non-base pawns are all in home (40..43).
  // Check if any home pawn has an empty slot deeper than it.
  const homeSet = new Set(player.pawns.filter((p) => p >= TRACK_LENGTH));
  for (const pos of homeSet) {
    for (let target = pos + 1; target < TRACK_LENGTH + HOME_LENGTH; target++) {
      if (!homeSet.has(target)) {
        return false; // Can still advance deeper inside home
      }
    }
  }
  return true;
}

export function getInitialAttemptsForPlayer(state, player) {
  if (state.options.threeAttemptsFromBase && isPlayerLockedInBase(player)) {
    return 3;
  }
  return 1;
}

/**
 * Computes all legal moves for a given player and dice roll.
 * Returns array of move descriptors:
 * { pawnIndex, fromProgress, toProgress, trackIndex, isSpawn, isHomeEntry, isSafeLanding, captures: [{ playerId, color, pawnIndex }] }
 */
export function getValidMoves(state, playerId, diceValue) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || diceValue < 1 || diceValue > 6) return [];

  const moves = [];
  const ownProgressSet = new Set(player.pawns.filter((p) => p >= 0));

  for (let pawnIndex = 0; pawnIndex < player.pawns.length; pawnIndex++) {
    const fromProgress = player.pawns[pawnIndex];
    let toProgress;

    if (fromProgress === -1) {
      // Exiting base requires rolling a 6
      if (diceValue !== 6) continue;
      toProgress = 0;
    } else {
      toProgress = fromProgress + diceValue;
      // Cannot overshoot home
      if (toProgress >= TRACK_LENGTH + HOME_LENGTH) continue;
    }

    // Cannot land on your own pawn (neither on track nor in home)
    if (ownProgressSet.has(toProgress)) continue;

    // Determine track index and potential captures
    const destTrackIndex = getTrackIndex(player.color, toProgress);
    const isSafeLanding =
      destTrackIndex !== null &&
      state.options.safeSquares &&
      SAFE_TRACK_INDICES.includes(destTrackIndex);

    const captures = [];
    if (destTrackIndex !== null && !isSafeLanding) {
      for (const other of state.players) {
        if (other.id === player.id) continue;
        for (let oi = 0; oi < other.pawns.length; oi++) {
          const otherTrack = getTrackIndex(other.color, other.pawns[oi]);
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
      toProgress,
      trackIndex: destTrackIndex,
      isSpawn: fromProgress === -1,
      isHomeEntry: fromProgress < TRACK_LENGTH && toProgress >= TRACK_LENGTH,
      isSafeLanding,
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
 * Clockwise order around the board is always preserved (red -> blue -> green -> yellow),
 * starting from a uniformly randomly picked starting player!
 */
export function assignColorsAndOrder(state, { randomizeColors = true, randomizeFirst = true } = {}) {
  const count = state.players.length;
  if (count < 2) return null;

  if (randomizeColors) {
    // Pick colors symmetrically for 2 players? Wait: for 2 players, opposite corners (red+green or blue+yellow)
    // is even more balanced and classic! Or random from all 4 colors? Wait: on a 40-tile circular board,
    // opposite corners are 20 tiles apart (exact symmetry for 2 players!). For 3-4 players, any random subset.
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

  // Sort players clockwise according to board geometry (red -> blue -> green -> yellow)
  const clockwisePlayers = [...state.players].sort(
    (a, b) => COLORS.indexOf(a.color) - COLORS.indexOf(b.color)
  );

  // Pick starting player index in clockwise order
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

  // Reset pawns & stats
  for (const p of state.players) {
    p.pawns = Array(PAWNS_PER_PLAYER).fill(-1);
    p.stats = { rolls: 0, sixes: 0, captures: 0, captured: 0 };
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
  const n = state.turnOrder.length;
  for (let offset = 1; offset <= n; offset++) {
    const nextIdx = (state.currentTurnIndex + offset) % n;
    const nextId = state.turnOrder[nextIdx];
    const nextPlayer = state.players.find((p) => p.id === nextId);
    if (nextPlayer && !isPlayerFinished(nextPlayer)) {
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
 * Optionally accepts `forcedRoll` strictly for deterministic unit tests.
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
  active.stats.rolls += 1;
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

  // No legal moves for this roll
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

  // Turn ends due to no valid moves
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

  if (move.isSpawn) {
    pushLog(state, `${active.name} wprowadził(a) pionek na planszę.`);
  } else if (move.isHomeEntry) {
    pushLog(state, `🏠 ${active.name} wprowadził(a) pionek do domku!`);
  } else if (move.isSafeLanding) {
    pushLog(state, `🛡️ ${active.name} stanął/stanęła na polu bezpiecznym.`);
  }

  // Check if player just finished all 4 pawns
  let playerJustFinished = false;
  if (isPlayerFinished(active) && !state.rankings.includes(active.id)) {
    state.rankings.push(active.id);
    playerJustFinished = true;
    const place = state.rankings.length;
    pushLog(state, `🏆 ${active.name} ukończył(a) grę na ${place}. miejscu!`);
  }

  // Check if match is finished (when n-1 players finished, or 1st player wins in 2p,
  // actually in Chińczyk once only 1 unfinished player remains, assign them last place & end match!)
  const unfinished = state.players.filter((p) => !isPlayerFinished(p));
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
    if (rolledSix && !playerJustFinished) {
      // Bonus roll for rolling 6!
      bonusTurn = true;
      state.turnPhase = 'awaiting_roll';
      state.diceValue = null;
      state.attemptsLeft = getInitialAttemptsForPlayer(state, active);
      nextPlayerId = active.id;
      pushLog(state, `🎲 ${active.name} ma dodatkowy rzut za szóstkę!`);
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
    color: active.color,
    pawnIndex,
    fromProgress: move.fromProgress,
    toProgress: move.toProgress,
    isSpawn: move.isSpawn,
    isHomeEntry: move.isHomeEntry,
    isSafeLanding: move.isSafeLanding,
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
    p.stats = { rolls: 0, sixes: 0, captures: 0, captured: 0 };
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
