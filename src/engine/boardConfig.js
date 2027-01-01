/**
 * Chińczyk (Ludo) board configurations & geometry.
 * Supports multiple 100% rotationally symmetric maps:
 *  - 'classic': Traditional 11x11 wooden board (40 track tiles, 4 safe squares)
 *  - 'adventure': Winding 13x13 Adventure Island (48 track tiles, safe sanctuaries, turbo boosts, portals & golden bonus tiles)
 */

export const COLORS = ['red', 'blue', 'green', 'yellow'];

export const COLOR_META = {
  red: {
    id: 'red',
    name: 'Czerwony',
    short: 'CZER',
    primary: '#ef4444',
    dark: '#b91c1c',
    light: '#fee2e2',
    glow: 'rgba(239, 68, 68, 0.45)',
    startIndex: 0,
    corner: 'top-left',
  },
  blue: {
    id: 'blue',
    name: 'Niebieski',
    short: 'NIEB',
    primary: '#3b82f6',
    dark: '#1d4ed8',
    light: '#dbeafe',
    glow: 'rgba(59, 130, 246, 0.45)',
    startIndex: 10,
    corner: 'top-right',
  },
  green: {
    id: 'green',
    name: 'Zielony',
    short: 'ZIEL',
    primary: '#10b981',
    dark: '#047857',
    light: '#d1fae5',
    glow: 'rgba(16, 185, 129, 0.45)',
    startIndex: 20,
    corner: 'bottom-right',
  },
  yellow: {
    id: 'yellow',
    name: 'Żółty',
    short: 'ŻÓŁT',
    primary: '#f59e0b',
    dark: '#b45309',
    light: '#fef3c7',
    glow: 'rgba(245, 158, 11, 0.45)',
    startIndex: 30,
    corner: 'bottom-left',
  },
};

export const TRACK_LENGTH = 40;
export const HOME_LENGTH = 4;
export const PAWNS_PER_PLAYER = 4;

/**
 * Classic 40 clockwise track coordinates as [row, col] in an 11x11 grid (0..10).
 */
export const TRACK_COORDS = [
  // 0..4: Left arm top row (moving right)
  [4, 0], [4, 1], [4, 2], [4, 3], [4, 4],
  // 5..8: Top arm left col (moving up)
  [3, 4], [2, 4], [1, 4], [0, 4],
  // 9: Top center (Blue home entry)
  [0, 5],
  // 10..14: Top arm right col (moving down)
  [0, 6], [1, 6], [2, 6], [3, 6], [4, 6],
  // 15..18: Right arm top row (moving right)
  [4, 7], [4, 8], [4, 9], [4, 10],
  // 19: Right center (Green home entry)
  [5, 10],
  // 20..24: Right arm bottom row (moving left)
  [6, 10], [6, 9], [6, 8], [6, 7], [6, 6],
  // 25..28: Bottom arm right col (moving down)
  [7, 6], [8, 6], [9, 6], [10, 6],
  // 29: Bottom center (Yellow home entry)
  [10, 5],
  // 30..34: Bottom arm left col (moving up)
  [10, 4], [9, 4], [8, 4], [7, 4], [6, 4],
  // 35..38: Left arm bottom row (moving left)
  [6, 3], [6, 2], [6, 1], [6, 0],
  // 39: Left center (Red home entry)
  [5, 0],
];

export const SAFE_TRACK_INDICES = [8, 18, 28, 38];

export const HOME_COORDS = {
  red: [
    [5, 1], [5, 2], [5, 3], [5, 4],
  ],
  blue: [
    [1, 5], [2, 5], [3, 5], [4, 5],
  ],
  green: [
    [5, 9], [5, 8], [5, 7], [5, 6],
  ],
  yellow: [
    [9, 5], [8, 5], [7, 5], [6, 5],
  ],
};

export const BASE_COORDS = {
  red: [
    [1.05, 1.05], [1.05, 2.35],
    [2.35, 1.05], [2.35, 2.35],
  ],
  blue: [
    [1.05, 7.65], [1.05, 8.95],
    [2.35, 7.65], [2.35, 8.95],
  ],
  green: [
    [7.65, 7.65], [7.65, 8.95],
    [8.95, 7.65], [8.95, 8.95],
  ],
  yellow: [
    [7.65, 1.05], [7.65, 2.35],
    [8.95, 1.05], [8.95, 2.35],
  ],
};

/**
 * Generates a 4-fold rotationally symmetric track on an N x N grid
 * by rotating quadrant 0 coordinates clockwise 90° three times: (r, c) -> (c, N - 1 - r).
 */
function buildSymmetricTrack(quadrantCoords, gridSize) {
  const max = gridSize - 1;
  const out = [];
  let current = quadrantCoords.map(([r, c]) => [r, c]);
  for (let q = 0; q < 4; q++) {
    for (const pt of current) out.push(pt);
    current = current.map(([r, c]) => [c, max - r]);
  }
  return out;
}

const ADVENTURE_GRID_SIZE = 13;
const ADVENTURE_QUADRANT = [
  [5, 0], // 0: Start
  [5, 1], // 1
  [5, 2], // 2
  [4, 2], // 3: Turbo +3 -> 6
  [4, 3], // 4
  [4, 4], // 5: Portal +5 -> 10 (Safe Sanctuary)
  [3, 4], // 6
  [2, 4], // 7
  [2, 5], // 8: Golden Bonus Roll
  [1, 5], // 9
  [0, 5], // 10: Safe Sanctuary
  [0, 6], // 11: Next player home entry
];

const ADVENTURE_TRACK_COORDS = buildSymmetricTrack(ADVENTURE_QUADRANT, ADVENTURE_GRID_SIZE);

export const MAPS = {
  classic: {
    id: 'classic',
    name: 'Klasyczna',
    shortName: 'Klasyczna',
    description: 'Tradycyjna drewniana plansza 11×11 (40 pól) i 4 tarcze bezpieczeństwa.',
    gridSize: 11,
    trackLength: 40,
    homeLength: HOME_LENGTH,
    startIndices: { red: 0, blue: 10, green: 20, yellow: 30 },
    trackCoords: TRACK_COORDS,
    safeIndices: SAFE_TRACK_INDICES,
    boostTiles: {},
    portalTiles: {},
    bonusRollIndices: [],
    homeCoords: HOME_COORDS,
    baseCoords: BASE_COORDS,
  },
  adventure: {
    id: 'adventure',
    name: 'Wyspa Przygód',
    shortName: 'Wyspa Przygód',
    description: 'Kręta wyspa 13×13 (48 pól) z polami ⚡ Turbo (+3), 🌀 Portal (+5) i ⭐ Dodatkowy rzut!',
    gridSize: ADVENTURE_GRID_SIZE,
    trackLength: 48,
    homeLength: HOME_LENGTH,
    startIndices: { red: 0, blue: 12, green: 24, yellow: 36 },
    trackCoords: ADVENTURE_TRACK_COORDS,
    safeIndices: [10, 22, 34, 46],
    boostTiles: { 3: 3, 15: 3, 27: 3, 39: 3 },
    portalTiles: { 5: 5, 17: 5, 29: 5, 41: 5 },
    bonusRollIndices: [8, 20, 32, 44],
    homeCoords: {
      red: [[6, 1], [6, 2], [6, 3], [6, 4]],
      blue: [[1, 6], [2, 6], [3, 6], [4, 6]],
      green: [[6, 11], [6, 10], [6, 9], [6, 8]],
      yellow: [[11, 6], [10, 6], [9, 6], [8, 6]],
    },
    baseCoords: {
      red: [
        [0.97, 0.97], [0.97, 2.37],
        [2.37, 0.97], [2.37, 2.37],
      ],
      blue: [
        [0.97, 9.63], [0.97, 11.03],
        [2.37, 9.63], [2.37, 11.03],
      ],
      green: [
        [9.63, 9.63], [9.63, 11.03],
        [11.03, 9.63], [11.03, 11.03],
      ],
      yellow: [
        [9.63, 0.97], [9.63, 2.37],
        [11.03, 0.97], [11.03, 2.37],
      ],
    },
  },
};

export const MAP_IDS = Object.keys(MAPS);

export function getMapConfig(mapId = 'classic') {
  return MAPS[mapId] || MAPS.classic;
}

/**
 * Converts a player's color + pawn progress (0..trackLength-1) to global track index.
 * Returns null if pawn is in base (-1) or home (trackLength..trackLength+3).
 */
export function getTrackIndex(color, progress, mapId = 'classic') {
  const map = getMapConfig(mapId);
  if (progress < 0 || progress >= map.trackLength) return null;
  return (map.startIndices[color] + progress) % map.trackLength;
}

/**
 * Returns [row, col] coordinate for a pawn given its color, pawnIndex (0..3), progress, and mapId.
 */
export function getPawnGridCoord(color, pawnIndex, progress, mapId = 'classic') {
  const map = getMapConfig(mapId);
  if (progress === -1) {
    return map.baseCoords[color][pawnIndex];
  }
  if (progress >= 0 && progress < map.trackLength) {
    const idx = getTrackIndex(color, progress, mapId);
    return map.trackCoords[idx];
  }
  const homeSlot = progress - map.trackLength;
  if (homeSlot >= 0 && homeSlot < map.homeLength) {
    return map.homeCoords[color][homeSlot];
  }
  throw new RangeError(`Invalid pawn progress ${progress} for map ${map.id}`);
}

/**
 * Returns array of [row, col] steps from fromProgress to toProgress (inclusive of destination, excluding start).
 */
export function getMovePathCoords(color, pawnIndex, fromProgress, toProgress, mapId = 'classic') {
  if (fromProgress === -1 && toProgress === 0) {
    return [getPawnGridCoord(color, pawnIndex, 0, mapId)];
  }
  const steps = [];
  for (let p = fromProgress + 1; p <= toProgress; p++) {
    steps.push(getPawnGridCoord(color, pawnIndex, p, mapId));
  }
  return steps;
}

export const FUN_POLISH_NICKS = [
  'KrólSzóstek',
  'SzybkiLis',
  'ZłotyPionek',
  'SprytnyBóbr',
  'MistrzPlanszy',
  'TwardyOrzech',
  'Szczęściarz',
  'NocnyWilk',
  'Błyskawica',
  'ZbijaczPro',
  'CichyTygrys',
  'KosmicznyKot',
  'PanKostka',
  'Rakieta',
  'SmokPlanszowy',
  'WesołyŻółw',
];
