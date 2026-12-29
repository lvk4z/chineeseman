/**
 * Articulated funny mascot footballer figurines (with jersey numbers 1-4)
 * and classic wooden pawns for Chińczyk.
 * Each figurine exposes `.char-head`, `.char-arm-l`, `.char-arm-r`, `.char-leg-l`, `.char-leg-r`
 * so GSAP can animate football goal celebrations on capture!
 */

import { COLOR_META } from '../engine/boardConfig.js';

/**
 * Returns inline SVG markup for a funny mascot character in the given player color & number (1..4).
 */
export function buildCharacterSvg(color, num) {
  const m = COLOR_META[color];
  const headMarkup = getHeadMarkup(color);

  return `
    <svg viewBox="-36 -56 72 78" class="piece-svg char-svg" aria-hidden="true">
      <!-- Legs & football boots -->
      <g class="char-leg-l" style="transform-origin: -8px 2px">
        <rect x="-13" y="0" width="9" height="14" rx="4" fill="#1e293b" />
        <ellipse cx="-10" cy="15" rx="7" ry="4.5" fill="#111827" />
        <path d="M -14 14 L -6 14" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" />
      </g>
      <g class="char-leg-r" style="transform-origin: 8px 2px">
        <rect x="4" y="0" width="9" height="14" rx="4" fill="#1e293b" />
        <ellipse cx="10" cy="15" rx="7" ry="4.5" fill="#111827" />
        <path d="M 6 14 L 14 14" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" />
      </g>

      <!-- Left & Right Arms (articulated at shoulders) -->
      <g class="char-arm-l" style="transform-origin: -14px -17px">
        <rect x="-25" y="-20" width="13" height="8" rx="4" fill="${m.primary}" stroke="${m.dark}" stroke-width="2" />
        <circle cx="-25" cy="-16" r="4.5" fill="${getSkinTone(color)}" stroke="#1c1917" stroke-width="1.6" />
      </g>
      <g class="char-arm-r" style="transform-origin: 14px -17px">
        <rect x="12" y="-20" width="13" height="8" rx="4" fill="${m.primary}" stroke="${m.dark}" stroke-width="2" />
        <circle cx="25" cy="-16" r="4.5" fill="${getSkinTone(color)}" stroke="#1c1917" stroke-width="1.6" />
      </g>

      <!-- Football Jersey Torso with big crisp number 1..4 -->
      <g class="char-torso">
        <path d="M -16 -22 L 16 -22 L 14 4 L -14 4 Z" fill="${m.primary}" stroke="${m.dark}" stroke-width="2.4" stroke-linejoin="round" />
        <!-- Collar stripe -->
        <path d="M -7 -22 Q 0 -17 7 -22" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" />
        <!-- Jersey Number -->
        <text x="0" y="-4" text-anchor="middle" fill="#ffffff" stroke="${m.dark}" stroke-width="0.8" font-size="16" font-weight="900" font-family="Space Grotesk, sans-serif">${num}</text>
      </g>

      <!-- Character Head -->
      <g class="char-head" style="transform-origin: 0px -24px">
        ${headMarkup}
      </g>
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

function getHeadMarkup(color) {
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
      <!-- Cool sunglasses -->
      <rect x="-12" y="-40" width="10" height="6.5" rx="2.5" fill="#0f172a" stroke="#38bdf8" stroke-width="1.4" />
      <rect x="2" y="-40" width="10" height="6.5" rx="2.5" fill="#0f172a" stroke="#38bdf8" stroke-width="1.4" />
      <line x1="-2" y1="-37" x2="2" y2="-37" stroke="#38bdf8" stroke-width="1.8" />
      <!-- Beak -->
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
      <!-- Sport headband -->
      <rect x="-14" y="-40" width="28" height="4.5" rx="2" fill="#ffffff" stroke="#14532d" stroke-width="1.3" />
      <!-- Big goofy smile -->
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
    <!-- Duck bill -->
    <ellipse cx="0" cy="-29.5" rx="8" ry="4.2" fill="#f97316" stroke="#9a3412" stroke-width="1.6" />
    <path d="M -5 -29.5 Q 0 -27 5 -29.5" fill="none" stroke="#7c2d12" stroke-width="1.3" stroke-linecap="round" />
  `;
}

/**
 * Returns inline SVG markup for a clean classic lacquered wooden pawn with number 1..4.
 */
export function buildClassicPawnSvg(color, num) {
  const m = COLOR_META[color];
  return `
    <svg viewBox="-32 -50 64 70" class="piece-svg classic-svg" aria-hidden="true">
      <path d="M -18 14 C -18 0 -10 -7 -8 -14 L 8 -14 C 10 -7 18 0 18 14 C 18 18 -18 18 -18 14 Z"
        fill="${m.primary}" stroke="${m.dark}" stroke-width="2.6" stroke-linejoin="round" />
      <circle cx="0" cy="-22" r="12.5" fill="${m.primary}" stroke="${m.dark}" stroke-width="2.6" />
      <circle cx="-4" cy="-26" r="3.5" fill="#ffffff" opacity="0.55" />
      <text x="0" y="9" text-anchor="middle" fill="#ffffff" font-size="14" font-weight="900" font-family="Space Grotesk, sans-serif">${num}</text>
    </svg>
  `;
}
