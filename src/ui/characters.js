/**
 * Articulated multi-theme figurines (with jersey/badge numbers 1-4) for Chińczyk.
 * Themes:
 *  - 'mascots' (Maskotki): Sporty articulated animal mascots
 *  - 'heroes'  (Bohaterowie): Fantasy RPG Knight, Wizard, Ranger, Paladin
 *  - 'mecha'   (Mechy): Sci-Fi Astro-Mechs with glowing visors & thrusters
 *  - 'classic' (Klasyk): Glossy 3D-shaded lacquered wooden pawns
 *
 * All articulated characters expose `.char-head`, `.char-arm-l`, `.char-arm-r`,
 * `.char-leg-l`, `.char-leg-r`, `.char-torso` so GSAP can run stride, spin, idle & celebration animations!
 */

import { COLOR_META } from '../engine/boardConfig.js';

export const PIECE_STYLES = [
  { id: 'mascots', label: 'Maskotki', icon: '🦁' },
  { id: 'heroes', label: 'Bohaterowie', icon: '⚔️' },
  { id: 'mecha', label: 'Mechy', icon: '🤖' },
  { id: 'classic', label: 'Klasyk', icon: '♟️' },
];

export function normalizePieceStyle(style) {
  if (style === 'characters') return 'mascots';
  return PIECE_STYLES.some((s) => s.id === style) ? style : 'mascots';
}

export function buildPieceSvg(style, color, num) {
  const normalized = normalizePieceStyle(style);
  switch (normalized) {
    case 'heroes':
      return buildHeroSvg(color, num);
    case 'mecha':
      return buildMechaSvg(color, num);
    case 'classic':
      return buildClassicPawnSvg(color, num);
    case 'mascots':
    default:
      return buildCharacterSvg(color, num);
  }
}

/**
 * Sporty articulated animal mascots (Bull, Penguin, Frog, Duck).
 */
export function buildCharacterSvg(color, num) {
  const m = COLOR_META[color];
  const headMarkup = getMascotHead(color);

  return `
    <svg viewBox="-36 -58 72 80" class="piece-svg char-svg" aria-hidden="true">
      <g class="char-leg-l" style="transform-origin: -8px 2px">
        <rect x="-13" y="0" width="9" height="14" rx="4" fill="#1e293b" />
        <ellipse cx="-10" cy="15" rx="7.2" ry="4.5" fill="#111827" />
        <path d="M -14 14 L -6 14" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" />
      </g>
      <g class="char-leg-r" style="transform-origin: 8px 2px">
        <rect x="4" y="0" width="9" height="14" rx="4" fill="#1e293b" />
        <ellipse cx="10" cy="15" rx="7.2" ry="4.5" fill="#111827" />
        <path d="M 6 14 L 14 14" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" />
      </g>

      <g class="char-arm-l" style="transform-origin: -14px -17px">
        <rect x="-26" y="-20" width="14" height="8.5" rx="4.2" fill="${m.primary}" stroke="${m.dark}" stroke-width="2" />
        <circle cx="-26" cy="-15.8" r="4.6" fill="${getSkinTone(color)}" stroke="#1c1917" stroke-width="1.6" />
      </g>
      <g class="char-arm-r" style="transform-origin: 14px -17px">
        <rect x="12" y="-20" width="14" height="8.5" rx="4.2" fill="${m.primary}" stroke="${m.dark}" stroke-width="2" />
        <circle cx="26" cy="-15.8" r="4.6" fill="${getSkinTone(color)}" stroke="#1c1917" stroke-width="1.6" />
      </g>

      <g class="char-torso">
        <path d="M -16 -22 L 16 -22 L 14 4 L -14 4 Z" fill="${m.primary}" stroke="${m.dark}" stroke-width="2.4" stroke-linejoin="round" />
        <path d="M -13 -19 L -10 1" stroke="#ffffff" stroke-opacity="0.28" stroke-width="3" stroke-linecap="round" />
        <path d="M -7 -22 Q 0 -16.5 7 -22" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" />
        <text x="0" y="-4" text-anchor="middle" fill="#ffffff" stroke="${m.dark}" stroke-width="0.8" font-size="16" font-weight="900" font-family="Space Grotesk, sans-serif">${num}</text>
      </g>

      <g class="char-head" style="transform-origin: 0px -24px">
        ${headMarkup}
      </g>
    </svg>
  `;
}

/**
 * Fantasy RPG articulated heroes (Knight, Wizard, Ranger, Royal Paladin).
 */
export function buildHeroSvg(color, num) {
  const m = COLOR_META[color];
  const headMarkup = getHeroHead(color);
  const weaponMarkup = getHeroWeapon(color);

  return `
    <svg viewBox="-38 -62 76 84" class="piece-svg char-svg hero-svg" aria-hidden="true">
      <!-- Heroic Flowing Cape -->
      <path d="M -15 -20 Q -23 -2 -18 11 L 18 11 Q 23 -2 15 -20 Z" fill="${m.dark}" opacity="0.88" />

      <!-- Armored Boots -->
      <g class="char-leg-l" style="transform-origin: -8px 2px">
        <rect x="-13" y="0" width="9" height="14" rx="3.5" fill="#475569" stroke="#1e293b" stroke-width="1.6" />
        <ellipse cx="-10" cy="15" rx="7" ry="4.5" fill="#334155" stroke="#0f172a" stroke-width="1.5" />
      </g>
      <g class="char-leg-r" style="transform-origin: 8px 2px">
        <rect x="4" y="0" width="9" height="14" rx="3.5" fill="#475569" stroke="#1e293b" stroke-width="1.6" />
        <ellipse cx="10" cy="15" rx="7" ry="4.5" fill="#334155" stroke="#0f172a" stroke-width="1.5" />
      </g>

      <!-- Left Arm + Shield/Accessory -->
      <g class="char-arm-l" style="transform-origin: -14px -17px">
        <rect x="-25" y="-20" width="13" height="8" rx="4" fill="${m.primary}" stroke="${m.dark}" stroke-width="2" />
        <path d="M -31 -22 L -21 -22 L -21 -12 Q -26 -6 -31 -12 Z" fill="#f8fafc" stroke="${m.dark}" stroke-width="2" stroke-linejoin="round" />
        <circle cx="-26" cy="-16" r="2.6" fill="${m.primary}" />
      </g>

      <!-- Right Arm + Weapon -->
      <g class="char-arm-r" style="transform-origin: 14px -17px">
        <rect x="12" y="-20" width="13" height="8" rx="4" fill="${m.primary}" stroke="${m.dark}" stroke-width="2" />
        ${weaponMarkup}
      </g>

      <!-- Tunic / Breastplate with Crest Number -->
      <g class="char-torso">
        <path d="M -16 -22 L 16 -22 L 14 5 L -14 5 Z" fill="${m.primary}" stroke="${m.dark}" stroke-width="2.4" stroke-linejoin="round" />
        <rect x="-15" y="-2" width="30" height="4.5" rx="1.5" fill="#78350f" />
        <rect x="-4" y="-3" width="8" height="6.5" rx="1.5" fill="#facc15" stroke="#92400e" stroke-width="1.2" />
        <text x="0" y="-6.5" text-anchor="middle" fill="#ffffff" stroke="${m.dark}" stroke-width="0.9" font-size="14.5" font-weight="900" font-family="Space Grotesk, sans-serif">${num}</text>
      </g>

      <!-- Hero Head -->
      <g class="char-head" style="transform-origin: 0px -24px">
        ${headMarkup}
      </g>
    </svg>
  `;
}

/**
 * Sci-Fi Cyber Mechs / Astro-Robots with neon visors & jetpacks.
 */
export function buildMechaSvg(color, num) {
  const m = COLOR_META[color];
  const visorColor = color === 'yellow' ? '#38bdf8' : color === 'blue' ? '#fbbf24' : '#38bdf8';

  return `
    <svg viewBox="-38 -60 76 82" class="piece-svg char-svg mecha-svg" aria-hidden="true">
      <!-- Twin Jetpack Thrusters -->
      <g class="char-thruster">
        <rect x="-21" y="-19" width="7" height="16" rx="3" fill="#475569" stroke="#0f172a" stroke-width="1.8" />
        <rect x="14" y="-19" width="7" height="16" rx="3" fill="#475569" stroke="#0f172a" stroke-width="1.8" />
        <polygon points="-20,-2 -15,-2 -17.5,7" fill="#38bdf8" opacity="0.9" />
        <polygon points="15,-2 20,-2 17.5,7" fill="#38bdf8" opacity="0.9" />
      </g>

      <!-- Mecha Piston Legs -->
      <g class="char-leg-l" style="transform-origin: -8px 2px">
        <rect x="-13" y="0" width="9.5" height="13" rx="2.5" fill="#64748b" stroke="#0f172a" stroke-width="1.8" />
        <rect x="-15" y="11" width="13" height="6" rx="2.5" fill="${m.dark}" stroke="#0f172a" stroke-width="1.6" />
      </g>
      <g class="char-leg-r" style="transform-origin: 8px 2px">
        <rect x="3.5" y="0" width="9.5" height="13" rx="2.5" fill="#64748b" stroke="#0f172a" stroke-width="1.8" />
        <rect x="2" y="11" width="13" height="6" rx="2.5" fill="${m.dark}" stroke="#0f172a" stroke-width="1.6" />
      </g>

      <!-- Articulated Robo Arms -->
      <g class="char-arm-l" style="transform-origin: -15px -16px">
        <rect x="-27" y="-20" width="13" height="8" rx="3" fill="#94a3b8" stroke="#0f172a" stroke-width="1.8" />
        <circle cx="-27" cy="-16" r="4.5" fill="${m.primary}" stroke="#0f172a" stroke-width="1.7" />
      </g>
      <g class="char-arm-r" style="transform-origin: 15px -16px">
        <rect x="14" y="-20" width="13" height="8" rx="3" fill="#94a3b8" stroke="#0f172a" stroke-width="1.8" />
        <circle cx="27" cy="-16" r="4.5" fill="${m.primary}" stroke="#0f172a" stroke-width="1.7" />
      </g>

      <!-- Armored Core Chassis -->
      <g class="char-torso">
        <rect x="-16" y="-22" width="32" height="25" rx="6" fill="${m.primary}" stroke="#0f172a" stroke-width="2.3" />
        <rect x="-12" y="-18" width="24" height="17" rx="4" fill="#1e293b" opacity="0.24" />
        <text x="0" y="-4" text-anchor="middle" fill="#ffffff" stroke="#0f172a" stroke-width="0.9" font-size="15.5" font-weight="900" font-family="Space Grotesk, sans-serif">${num}</text>
      </g>

      <!-- Mecha Helmet & Glowing Visor -->
      <g class="char-head" style="transform-origin: 0px -24px">
        <!-- Antenna -->
        <line x1="0" y1="-48" x2="0" y2="-56" stroke="#475569" stroke-width="2.6" stroke-linecap="round" />
        <circle cx="0" cy="-56.5" r="3.4" fill="${visorColor}" stroke="#0f172a" stroke-width="1.4" />
        <!-- Ear pods -->
        <rect x="-18" y="-41" width="5" height="11" rx="2" fill="${m.dark}" stroke="#0f172a" stroke-width="1.6" />
        <rect x="13" y="-41" width="5" height="11" rx="2" fill="${m.dark}" stroke="#0f172a" stroke-width="1.6" />
        <!-- Helmet -->
        <rect x="-15" y="-49" width="30" height="25" rx="9" fill="#e2e8f0" stroke="#0f172a" stroke-width="2.3" />
        <path d="M -11 -49 L 11 -49 L 8 -43 L -8 -43 Z" fill="${m.primary}" />
        <!-- Glowing Visor -->
        <rect x="-11.5" y="-41.5" width="23" height="11" rx="5" fill="#0f172a" />
        <rect x="-9" y="-39" width="18" height="6" rx="3" fill="${visorColor}" />
        <circle cx="-4.5" cy="-36" r="1.8" fill="#ffffff" />
        <circle cx="4.5" cy="-36" r="1.8" fill="#ffffff" />
      </g>
    </svg>
  `;
}

/**
 * Glossy 3D-shaded lacquered wooden classic pawn with number 1..4.
 */
export function buildClassicPawnSvg(color, num) {
  const m = COLOR_META[color];
  return `
    <svg viewBox="-32 -52 64 74" class="piece-svg classic-svg" aria-hidden="true">
      <!-- Pedestal base -->
      <ellipse cx="0" cy="15" rx="19" ry="5.5" fill="${m.dark}" />
      <path d="M -18 14 C -18 0 -10 -7 -8 -15 L 8 -15 C 10 -7 18 0 18 14 C 18 18 -18 18 -18 14 Z"
        fill="${m.primary}" stroke="${m.dark}" stroke-width="2.6" stroke-linejoin="round" />
      <!-- Specular body shine -->
      <path d="M -10 10 C -10 2 -6 -5 -5 -12" fill="none" stroke="#ffffff" stroke-opacity="0.4" stroke-width="3" stroke-linecap="round" />
      <!-- Golden collar -->
      <ellipse cx="0" cy="-14.5" rx="9" ry="2.8" fill="#fde047" stroke="${m.dark}" stroke-width="1.5" />
      <!-- Pawn head -->
      <circle cx="0" cy="-25" r="13" fill="${m.primary}" stroke="${m.dark}" stroke-width="2.6" />
      <circle cx="-4.5" cy="-29.5" r="4" fill="#ffffff" opacity="0.58" />
      <text x="0" y="9" text-anchor="middle" fill="#ffffff" stroke="${m.dark}" stroke-width="0.7" font-size="14.5" font-weight="900" font-family="Space Grotesk, sans-serif">${num}</text>
    </svg>
  `;
}

function getSkinTone(color) {
  switch (color) {
    case 'red': return '#f4c29f';
    case 'blue': return '#e2e8f0';
    case 'green': return '#86efac';
    case 'yellow': return '#fde047';
    default: return '#fde68a';
  }
}

function getHeroWeapon(color) {
  if (color === 'red') {
    // Broadsword
    return `
      <line x1="24" y1="-15" x2="29" y2="-38" stroke="#e2e8f0" stroke-width="4" stroke-linecap="round" />
      <line x1="24" y1="-15" x2="29" y2="-38" stroke="#64748b" stroke-width="1.4" stroke-linecap="round" />
      <line x1="20" y1="-18" x2="30" y2="-16" stroke="#facc15" stroke-width="3" stroke-linecap="round" />
    `;
  }
  if (color === 'blue') {
    // Arcane Frost Staff
    return `
      <line x1="25" y1="-4" x2="28" y2="-38" stroke="#78350f" stroke-width="3.2" stroke-linecap="round" />
      <circle cx="28" cy="-41" r="5" fill="#38bdf8" stroke="#0284c7" stroke-width="1.6" />
      <circle cx="26.5" cy="-42.5" r="1.6" fill="#ffffff" />
    `;
  }
  if (color === 'green') {
    // Elven Bow
    return `
      <path d="M 23 -32 Q 34 -18 23 -4" fill="none" stroke="#92400e" stroke-width="3" stroke-linecap="round" />
      <line x1="23" y1="-31" x2="23" y2="-5" stroke="#fef3c7" stroke-width="1.2" />
    `;
  }
  // Yellow: Royal Scepter
  return `
    <line x1="25" y1="-8" x2="28" y2="-36" stroke="#facc15" stroke-width="3.2" stroke-linecap="round" />
    <polygon points="28,-44 33,-36 28,-31 23,-36" fill="#f59e0b" stroke="#92400e" stroke-width="1.4" />
  `;
}

function getHeroHead(color) {
  if (color === 'red') {
    // Plumed Steel Knight Helmet
    return `
      <path d="M -2 -56 Q 12 -60 15 -45 Q 6 -48 -2 -47 Z" fill="#ef4444" stroke="#991b1b" stroke-width="1.8" />
      <rect x="-14" y="-48" width="28" height="24" rx="11" fill="#cbd5e1" stroke="#334155" stroke-width="2.2" />
      <rect x="-10" y="-39" width="20" height="6.5" rx="3" fill="#0f172a" />
      <circle cx="-4.5" cy="-35.8" r="1.9" fill="#facc15" />
      <circle cx="4.5" cy="-35.8" r="1.9" fill="#facc15" />
      <line x1="0" y1="-32" x2="0" y2="-25" stroke="#475569" stroke-width="2" />
    `;
  }
  if (color === 'blue') {
    // Starry Pointed Wizard Hat + Glowing Eyes
    return `
      <circle cx="0" cy="-34" r="13.5" fill="#fde68a" stroke="#78350f" stroke-width="2" />
      <path d="M -11 -30 Q 0 -17 11 -30 L 8 -23 Q 0 -19 -8 -23 Z" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.3" />
      <circle cx="-4.5" cy="-36" r="2.3" fill="#0284c7" />
      <circle cx="4.5" cy="-36" r="2.3" fill="#0284c7" />
      <ellipse cx="0" cy="-42" rx="19" ry="5" fill="#1d4ed8" stroke="#0f172a" stroke-width="1.8" />
      <path d="M -13 -42 L 2 -62 L 13 -42 Z" fill="#2563eb" stroke="#0f172a" stroke-width="2" stroke-linejoin="round" />
      <circle cx="1" cy="-50" r="2.2" fill="#fde047" />
    `;
  }
  if (color === 'green') {
    // Hooded Forest Ranger
    return `
      <path d="M -16 -34 C -16 -52 16 -52 16 -34 L 14 -22 L -14 -22 Z" fill="#047857" stroke="#064e3b" stroke-width="2.2" />
      <circle cx="0" cy="-34" r="11.5" fill="#fde68a" stroke="#064e3b" stroke-width="1.6" />
      <path d="M -12 -39 Q 0 -46 12 -39 L 12 -46 Q 0 -52 -12 -46 Z" fill="#10b981" />
      <circle cx="-4.2" cy="-35" r="2.2" fill="#111827" />
      <circle cx="4.2" cy="-35" r="2.2" fill="#111827" />
      <path d="M -4 -29 Q 0 -26.5 4 -29" fill="none" stroke="#78350f" stroke-width="1.8" stroke-linecap="round" />
      <path d="M 10 -47 L 19 -54 L 15 -43 Z" fill="#facc15" stroke="#92400e" stroke-width="1.3" />
    `;
  }
  // Yellow: Golden Crown Paladin
  return `
    <circle cx="0" cy="-34" r="14" fill="#fde68a" stroke="#92400e" stroke-width="2.1" />
    <circle cx="-5" cy="-36" r="2.4" fill="#111827" />
    <circle cx="5" cy="-36" r="2.4" fill="#111827" />
    <path d="M -5 -29 Q 0 -25 5 -29" fill="none" stroke="#92400e" stroke-width="2" stroke-linecap="round" />
    <polygon points="-13,-44 -11,-57 -4,-49 0,-59 4,-49 11,-57 13,-44" fill="#facc15" stroke="#92400e" stroke-width="1.9" stroke-linejoin="round" />
    <circle cx="0" cy="-48" r="2" fill="#ef4444" />
  `;
}

function getMascotHead(color) {
  if (color === 'red') {
    // Cheeky Bull Striker
    return `
      <path d="M -13 -43 Q -22 -52 -15 -54 Q -10 -50 -7 -44" fill="#fef3c7" stroke="#78350f" stroke-width="2" />
      <path d="M 13 -43 Q 22 -52 15 -54 Q 10 -50 7 -44" fill="#fef3c7" stroke="#78350f" stroke-width="2" />
      <circle cx="0" cy="-35" r="15" fill="#b45309" stroke="#451a03" stroke-width="2.2" />
      <ellipse cx="0" cy="-29" rx="10" ry="6.5" fill="#fed7aa" stroke="#78350f" stroke-width="1.6" />
      <circle cx="-3.5" cy="-29.5" r="1.6" fill="#451a03" />
      <circle cx="3.5" cy="-29.5" r="1.6" fill="#451a03" />
      <circle cx="-5.5" cy="-38" r="2.6" fill="#ffffff" />
      <circle cx="5.5" cy="-38" r="2.6" fill="#ffffff" />
      <circle cx="-5" cy="-38" r="1.4" fill="#111827" />
      <circle cx="5" cy="-38" r="1.4" fill="#111827" />
      <path d="M -9 -43 L -3 -40 M 9 -43 L 3 -40" stroke="#451a03" stroke-width="2.2" stroke-linecap="round" />
    `;
  }
  if (color === 'blue') {
    // Cool Shades Penguin
    return `
      <circle cx="0" cy="-35" r="15" fill="#1e293b" stroke="#0f172a" stroke-width="2.2" />
      <ellipse cx="0" cy="-31" rx="11" ry="9" fill="#f8fafc" />
      <rect x="-12" y="-40" width="10" height="6.5" rx="2.5" fill="#0f172a" stroke="#38bdf8" stroke-width="1.4" />
      <rect x="2" y="-40" width="10" height="6.5" rx="2.5" fill="#0f172a" stroke="#38bdf8" stroke-width="1.4" />
      <line x1="-2" y1="-37" x2="2" y2="-37" stroke="#38bdf8" stroke-width="1.8" />
      <polygon points="-5,-31 5,-31 0,-25" fill="#f97316" stroke="#9a3412" stroke-width="1.4" stroke-linejoin="round" />
    `;
  }
  if (color === 'green') {
    // Goofy Headband Frog
    return `
      <circle cx="-9" cy="-46" r="6.5" fill="#4ade80" stroke="#14532d" stroke-width="2" />
      <circle cx="9" cy="-46" r="6.5" fill="#4ade80" stroke="#14532d" stroke-width="2" />
      <circle cx="-9" cy="-46" r="3" fill="#ffffff" />
      <circle cx="9" cy="-46" r="3" fill="#ffffff" />
      <circle cx="-8.5" cy="-46" r="1.5" fill="#111827" />
      <circle cx="9.5" cy="-46" r="1.5" fill="#111827" />
      <ellipse cx="0" cy="-34" rx="15.5" ry="12.5" fill="#4ade80" stroke="#14532d" stroke-width="2.2" />
      <rect x="-14" y="-40" width="28" height="4.5" rx="2" fill="#ffffff" stroke="#14532d" stroke-width="1.3" />
      <path d="M -8 -30 Q 0 -24 8 -30" fill="none" stroke="#14532d" stroke-width="2.2" stroke-linecap="round" />
      <circle cx="-10" cy="-31" r="2.2" fill="#f43f5e" opacity="0.45" />
      <circle cx="10" cy="-31" r="2.2" fill="#f43f5e" opacity="0.45" />
    `;
  }
  // Yellow: Spiky Hair Duck Star
  return `
    <path d="M -5 -48 L -2 -55 L 2 -49 L 6 -54 L 7 -47" fill="#f59e0b" stroke="#92400e" stroke-width="1.8" stroke-linejoin="round" />
    <circle cx="0" cy="-35" r="15" fill="#fde047" stroke="#a16207" stroke-width="2.2" />
    <circle cx="-5.5" cy="-38" r="2.6" fill="#111827" />
    <circle cx="5.5" cy="-38" r="2.6" fill="#111827" />
    <circle cx="-4.8" cy="-39" r="0.9" fill="#ffffff" />
    <circle cx="6.2" cy="-39" r="0.9" fill="#ffffff" />
    <ellipse cx="0" cy="-29.5" rx="8" ry="4.2" fill="#f97316" stroke="#9a3412" stroke-width="1.6" />
    <path d="M -5 -29.5 Q 0 -27 5 -29.5" fill="none" stroke="#7c2d12" stroke-width="1.3" stroke-linecap="round" />
  `;
}
