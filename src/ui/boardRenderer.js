/**
 * Multi-map Chińczyk Board Renderer (Classic 11x11 & Adventure Island 13x13) with:
 * - Toggleable 2D (top-down) and 3D (tilted slab + upright 3D figurines + 90° board rotation)
 * - 4 figurine themes (Maskotki, Bohaterowie, Mechy, Klasyk) with directional rotation,
 *   3D spin turntable, squash-and-stretch stride hopping & limb articulation
 * - Clean multi-pawn stacking on safe squares (supports 2..12+ pawns per tile!)
 * - Huge capture visual FX: board earthquake shake, radial flash, triple shockwaves,
 *   particle explosion burst, dizzy knockback & 4 animated celebrations!
 * - Adventure map special FX: Turbo Boost (+3), Portal Warp (+5), Golden Bonus Roll!
 */

import gsap from 'gsap';
import {
  COLORS,
  COLOR_META,
  getMapConfig,
  getPawnGridCoord,
  getMovePathCoords,
  getTrackIndex,
} from '../engine/boardConfig.js';
import { secureRandomInt } from '../engine/rng.js';
import { buildPieceSvg, normalizePieceStyle } from './characters.js';
import { sound } from '../audio/soundEffects.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const TILE_SIZE = 100;
const TILT_3D_DEG = 46;

function svgEl(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(node);
  return node;
}

// Micro-offsets (in SVG units) for 1..4 pawns; 5+ pawns use radial ring arrangement
const MULTI_OFFSETS = [
  [{ dx: 0, dy: 0, scale: 1 }],
  [
    { dx: -18, dy: -10, scale: 0.84 },
    { dx: 18, dy: 12, scale: 0.84 },
  ],
  [
    { dx: 0, dy: -18, scale: 0.78 },
    { dx: -19, dy: 14, scale: 0.78 },
    { dx: 19, dy: 14, scale: 0.78 },
  ],
  [
    { dx: -18, dy: -15, scale: 0.74 },
    { dx: 18, dy: -15, scale: 0.74 },
    { dx: -18, dy: 15, scale: 0.74 },
    { dx: 18, dy: 15, scale: 0.74 },
  ],
];

function getStackOffset(index, total) {
  if (total <= 4) {
    return MULTI_OFFSETS[total - 1][index] || { dx: 0, dy: 0, scale: 0.74 };
  }
  // Radial ring for 5..12+ pawns stacked on a safe square!
  const angle = (index / total) * Math.PI * 2 - Math.PI / 2;
  const radius = total <= 6 ? 23 : 26;
  const scale = total <= 6 ? 0.68 : 0.6;
  return {
    dx: Math.cos(angle) * radius,
    dy: Math.sin(angle) * radius,
    scale,
  };
}

export class BoardRenderer {
  constructor(mountEl, { onPawnClick }) {
    this.mountEl = mountEl;
    this.onPawnClick = onPawnClick;

    this.mapId = 'classic';
    this.map = getMapConfig('classic');
    this.is3D = false;
    this.boardRotation = 0; // 0, 90, 180, 270
    this.pieceStyle = 'mascots'; // 'mascots' | 'heroes' | 'mecha' | 'classic'
    this.pawnYawOffset = 0; // user-controlled figurine rotation angle in degrees

    this.planeEl = null;
    this.surfaceEl = null;
    this.svg = null;
    this.safeLayer = null;
    this.previewLayer = null;
    this.piecesLayer = null;
    this.fxLayer = null;
    this.flashOverlay = null;

    this.baseNameTexts = {};
    this.baseGroups = {};
    this.pieceNodes = new Map();
    this.pulseTweens = [];
    this.idleTweens = [];
    this.currentValidMoves = new Map();
    this.lastState = null;
    this.isAnimating = false;

    this._buildScene();
  }

  _viewSize() {
    return this.map.gridSize * TILE_SIZE;
  }

  _gridCenter(row, col) {
    return {
      x: col * TILE_SIZE + TILE_SIZE / 2,
      y: row * TILE_SIZE + TILE_SIZE / 2,
    };
  }

  _toPct(px) {
    return (px / this._viewSize()) * 100;
  }

  _buildScene() {
    this.mountEl.innerHTML = '';
    this.mountEl.classList.toggle('map-adventure', this.mapId === 'adventure');

    const stage = document.createElement('div');
    stage.className = 'board-3d-stage';

    const plane = document.createElement('div');
    plane.className = 'board-3d-plane';
    this.planeEl = plane;

    const floorShadow = document.createElement('div');
    floorShadow.className = 'board-floor-shadow';
    plane.appendChild(floorShadow);

    for (const side of ['bottom', 'top', 'left', 'right']) {
      const edge = document.createElement('div');
      edge.className = `board-slab-edge edge-${side}`;
      plane.appendChild(edge);
    }

    const surface = document.createElement('div');
    surface.className = 'board-surface';
    this.surfaceEl = surface;
    this._buildBoardSvg(surface);
    plane.appendChild(surface);

    this.piecesLayer = document.createElement('div');
    this.piecesLayer.className = 'pieces-3d-layer';
    plane.appendChild(this.piecesLayer);

    this.fxLayer = document.createElement('div');
    this.fxLayer.className = 'board-fx-layer';
    plane.appendChild(this.fxLayer);

    this.flashOverlay = document.createElement('div');
    this.flashOverlay.className = 'board-impact-flash';
    plane.appendChild(this.flashOverlay);

    stage.appendChild(plane);
    this.mountEl.appendChild(stage);

    this.pieceNodes.clear();
    this._applyCamera(false);
  }

  _buildBoardSvg(surface) {
    surface.innerHTML = '';
    this.baseNameTexts = {};
    this.baseGroups = {};

    if (this.mapId === 'adventure') {
      this._buildAdventureSvg(surface);
    } else {
      this._buildClassicSvg(surface);
    }
  }

  _buildClassicSvg(surface) {
    const map = this.map;
    const size = this._viewSize();
    const svg = svgEl('svg', {
      viewBox: `0 0 ${size} ${size}`,
      class: 'board-svg',
      role: 'img',
      'aria-label': 'Plansza Chińczyk Klasyczna',
    });
    this.svg = svg;

    // Warm matte birch wood plate
    svgEl('rect', { x: 0, y: 0, width: size, height: size, rx: 28, fill: '#F8F4EC' }, svg);
    svgEl(
      'rect',
      {
        x: 14,
        y: 14,
        width: size - 28,
        height: size - 28,
        rx: 22,
        fill: 'none',
        stroke: '#DED6C5',
        'stroke-width': 3,
      },
      svg
    );

    // Subtle track connector line
    const trackPathD =
      map.trackCoords
        .map(([r, c], idx) => {
          const pt = this._gridCenter(r, c);
          return `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`;
        })
        .join(' ') + ' Z';
    svgEl(
      'path',
      {
        d: trackPathD,
        fill: 'none',
        stroke: '#E3DCCD',
        'stroke-width': 12,
        'stroke-linejoin': 'round',
      },
      svg
    );

    // 4 Corner Bases
    const baseBoxes = {
      red: { x: 46, y: 46, labelY: 82 },
      blue: { x: 726, y: 46, labelY: 82 },
      green: { x: 726, y: 726, labelY: 1036 },
      yellow: { x: 46, y: 726, labelY: 1036 },
    };

    for (const color of COLORS) {
      const m = COLOR_META[color];
      const b = baseBoxes[color];
      const g = svgEl('g', { class: `base-zone base-${color}` }, svg);
      this.baseGroups[color] = g;

      svgEl(
        'rect',
        {
          x: b.x,
          y: b.y,
          width: 328,
          height: 328,
          rx: 28,
          fill: m.light,
          'fill-opacity': 0.55,
          stroke: m.primary,
          'stroke-opacity': 0.35,
          'stroke-width': 3,
        },
        g
      );

      const nameText = svgEl(
        'text',
        {
          x: b.x + 164,
          y: b.labelY,
          'text-anchor': 'middle',
          fill: m.dark,
          'font-size': '25',
          'font-weight': '800',
          'font-family': 'Space Grotesk, sans-serif',
        },
        g
      );
      nameText.textContent = m.name;
      this.baseNameTexts[color] = nameText;

      for (const [r, c] of map.baseCoords[color]) {
        const pt = this._gridCenter(r, c);
        svgEl(
          'circle',
          {
            cx: pt.x,
            cy: pt.y,
            r: 36,
            fill: '#FFFFFF',
            stroke: m.primary,
            'stroke-width': 3.5,
          },
          g
        );
      }
    }

    // 40 Classic Track Fields
    const startMap = { 0: 'red', 10: 'blue', 20: 'green', 30: 'yellow' };
    const startArrowRot = { 0: 0, 10: 90, 20: 180, 30: 270 };

    map.trackCoords.forEach(([r, c], idx) => {
      const pt = this._gridCenter(r, c);
      const startColor = startMap[idx];
      const m = startColor ? COLOR_META[startColor] : null;

      svgEl(
        'circle',
        {
          cx: pt.x,
          cy: pt.y,
          r: 35,
          fill: m ? m.primary : '#FFFFFF',
          stroke: m ? m.dark : '#CFC6B4',
          'stroke-width': m ? 3.5 : 3,
        },
        svg
      );

      if (startColor) {
        svgEl(
          'path',
          {
            d: 'M -10 -8 L 12 0 L -10 8 L -5 0 Z',
            fill: '#FFFFFF',
            transform: `translate(${pt.x}, ${pt.y}) rotate(${startArrowRot[idx]})`,
          },
          svg
        );
      }
    });

    // Safe Fields Layer
    this.safeLayer = svgEl('g', { class: 'safe-squares-layer' }, svg);
    for (const idx of map.safeIndices) {
      const [r, c] = map.trackCoords[idx];
      const pt = this._gridCenter(r, c);
      this._drawShieldTile(this.safeLayer, pt.x, pt.y, 35);
    }

    // Home Columns
    for (const color of COLORS) {
      const m = COLOR_META[color];
      map.homeCoords[color].forEach(([r, c], slotIdx) => {
        const pt = this._gridCenter(r, c);
        svgEl(
          'circle',
          {
            cx: pt.x,
            cy: pt.y,
            r: 33,
            fill: m.light,
            stroke: m.primary,
            'stroke-width': 3.5,
          },
          svg
        );
        const num = svgEl(
          'text',
          {
            x: pt.x,
            y: pt.y + 8,
            'text-anchor': 'middle',
            fill: m.dark,
            opacity: 0.48,
            'font-size': '23',
            'font-weight': '800',
            'font-family': 'Space Grotesk, sans-serif',
          },
          svg
        );
        num.textContent = String(slotIdx + 1);
      });
    }

    // Center Medallion
    const center = this._gridCenter(5, 5);
    const med = svgEl('g', { transform: `translate(${center.x}, ${center.y})` }, svg);
    svgEl('circle', { r: 36, fill: '#1C1917', stroke: '#D4CBB8', 'stroke-width': 4 }, med);
    svgEl(
      'path',
      {
        d: 'M 0 -17 L 5 -6 L 17 -4 L 8 4 L 10 16 L 0 10 L -10 16 L -8 4 L -17 -4 L -5 -6 Z',
        fill: '#FACC15',
      },
      med
    );

    this.previewLayer = svgEl('g', { class: 'preview-layer' }, svg);
    surface.appendChild(svg);
  }

  _buildAdventureSvg(surface) {
    const map = this.map;
    const size = this._viewSize(); // 1300
    const svg = svgEl('svg', {
      viewBox: `0 0 ${size} ${size}`,
      class: 'board-svg board-svg-adventure',
      role: 'img',
      'aria-label': 'Plansza Wyspa Przygód',
    });
    this.svg = svg;

    // SVG Gradients for Lagoon Ocean, Island Sand & Lush Jungle
    const defs = svgEl('defs', {}, svg);
    const oceanGrad = svgEl('radialGradient', { id: 'advOcean', cx: '50%', cy: '50%', r: '72%' }, defs);
    svgEl('stop', { offset: '0%', 'stop-color': '#38bdf8' }, oceanGrad);
    svgEl('stop', { offset: '55%', 'stop-color': '#0284c7' }, oceanGrad);
    svgEl('stop', { offset: '100%', 'stop-color': '#0369a1' }, oceanGrad);

    const islandGrad = svgEl('radialGradient', { id: 'advJungle', cx: '50%', cy: '50%', r: '60%' }, defs);
    svgEl('stop', { offset: '0%', 'stop-color': '#86efac' }, islandGrad);
    svgEl('stop', { offset: '65%', 'stop-color': '#4ade80' }, islandGrad);
    svgEl('stop', { offset: '100%', 'stop-color': '#22c55e' }, islandGrad);

    // Deep Turquoise Ocean Base
    svgEl('rect', { x: 0, y: 0, width: size, height: size, rx: 32, fill: 'url(#advOcean)' }, svg);

    // Stylized ocean wave ripples
    const wavePositions = [
      [120, 445], [1180, 445], [120, 860], [1180, 860],
      [445, 110], [855, 110], [445, 1190], [855, 1190],
    ];
    for (const [wx, wy] of wavePositions) {
      svgEl(
        'path',
        {
          d: `M ${wx - 34} ${wy} Q ${wx - 17} ${wy - 10} ${wx} ${wy} T ${wx + 34} ${wy}`,
          fill: 'none',
          stroke: '#bae6fd',
          'stroke-opacity': 0.45,
          'stroke-width': 5,
          'stroke-linecap': 'round',
        },
        svg
      );
    }

    // Golden Sandy Beach Silhouette (cross-star island)
    svgEl(
      'rect',
      {
        x: 34,
        y: 445,
        width: size - 68,
        height: 410,
        rx: 95,
        fill: '#fde68a',
        stroke: '#f59e0b',
        'stroke-opacity': 0.35,
        'stroke-width': 6,
      },
      svg
    );
    svgEl(
      'rect',
      {
        x: 445,
        y: 34,
        width: 410,
        height: size - 68,
        rx: 95,
        fill: '#fde68a',
        stroke: '#f59e0b',
        'stroke-opacity': 0.35,
        'stroke-width': 6,
      },
      svg
    );
    svgEl('circle', { cx: size / 2, cy: size / 2, r: 440, fill: '#fde68a' }, svg);

    // Emerald Jungle Interior
    svgEl('circle', { cx: size / 2, cy: size / 2, r: 392, fill: 'url(#advJungle)' }, svg);
    svgEl('rect', { x: 130, y: 495, width: size - 260, height: 310, rx: 70, fill: '#4ade80' }, svg);
    svgEl('rect', { x: 495, y: 130, width: 310, height: size - 260, rx: 70, fill: '#4ade80' }, svg);

    // Decorative Palm Trees around the jungle bends
    const palmSpots = [
      [355, 420], [945, 420], [355, 880], [945, 880],
      [420, 355], [880, 355], [420, 945], [880, 945],
    ];
    for (const [px, py] of palmSpots) {
      const pg = svgEl('g', { transform: `translate(${px}, ${py})`, opacity: 0.72 }, svg);
      svgEl('circle', { r: 22, fill: '#15803d', opacity: 0.25, cy: 5 }, pg);
      for (let a = 0; a < 360; a += 72) {
        svgEl(
          'ellipse',
          {
            cx: 13,
            cy: 0,
            rx: 15,
            ry: 5.5,
            fill: '#16a34a',
            stroke: '#14532d',
            'stroke-width': 1.4,
            transform: `rotate(${a})`,
          },
          pg
        );
      }
      svgEl('circle', { r: 4.5, fill: '#78350f' }, pg);
    }

    // Winding Wooden Adventure Path Connector
    const trackPathD =
      map.trackCoords
        .map(([r, c], idx) => {
          const pt = this._gridCenter(r, c);
          return `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`;
        })
        .join(' ') + ' Z';
    svgEl(
      'path',
      {
        d: trackPathD,
        fill: 'none',
        stroke: '#92400e',
        'stroke-opacity': 0.5,
        'stroke-width': 24,
        'stroke-linejoin': 'round',
      },
      svg
    );
    svgEl(
      'path',
      {
        d: trackPathD,
        fill: 'none',
        stroke: '#fef3c7',
        'stroke-opacity': 0.75,
        'stroke-width': 12,
        'stroke-dasharray': '14 10',
        'stroke-linejoin': 'round',
      },
      svg
    );

    // Subtle Portal Warp Arcs showing where each portal (+5) teleports!
    for (const [fromIdxStr, delta] of Object.entries(map.portalTiles)) {
      const fromIdx = Number(fromIdxStr);
      const toIdx = (fromIdx + delta) % map.trackLength;
      const p1 = this._gridCenter(...map.trackCoords[fromIdx]);
      const p2 = this._gridCenter(...map.trackCoords[toIdx]);
      const midX = (p1.x + p2.x) / 2 + (size / 2 - (p1.x + p2.x) / 2) * 0.22;
      const midY = (p1.y + p2.y) / 2 + (size / 2 - (p1.y + p2.y) / 2) * 0.22;

      svgEl(
        'path',
        {
          d: `M ${p1.x} ${p1.y} Q ${midX} ${midY} ${p2.x} ${p2.y}`,
          fill: 'none',
          stroke: '#a855f7',
          'stroke-opacity': 0.55,
          'stroke-width': 5,
          'stroke-dasharray': '8 8',
          'stroke-linecap': 'round',
        },
        svg
      );
    }

    // 4 Corner Island Bases
    const baseBoxes = {
      red: { x: 34, y: 34, labelY: 74 },
      blue: { x: 900, y: 34, labelY: 74 },
      green: { x: 900, y: 900, labelY: 1244 },
      yellow: { x: 34, y: 900, labelY: 1244 },
    };

    for (const color of COLORS) {
      const m = COLOR_META[color];
      const b = baseBoxes[color];
      const g = svgEl('g', { class: `base-zone base-${color}` }, svg);
      this.baseGroups[color] = g;

      // Floating island dock
      svgEl(
        'rect',
        {
          x: b.x,
          y: b.y,
          width: 366,
          height: 366,
          rx: 36,
          fill: '#fef9c3',
          stroke: m.primary,
          'stroke-width': 5,
        },
        g
      );
      svgEl(
        'rect',
        {
          x: b.x + 12,
          y: b.y + 12,
          width: 342,
          height: 342,
          rx: 26,
          fill: m.light,
          'fill-opacity': 0.72,
        },
        g
      );

      const nameText = svgEl(
        'text',
        {
          x: b.x + 183,
          y: b.labelY,
          'text-anchor': 'middle',
          fill: m.dark,
          'font-size': '26',
          'font-weight': '800',
          'font-family': 'Space Grotesk, sans-serif',
        },
        g
      );
      nameText.textContent = m.name;
      this.baseNameTexts[color] = nameText;

      for (const [r, c] of map.baseCoords[color]) {
        const pt = this._gridCenter(r, c);
        svgEl(
          'circle',
          {
            cx: pt.x,
            cy: pt.y,
            r: 38,
            fill: '#FFFFFF',
            stroke: m.primary,
            'stroke-width': 4,
          },
          g
        );
      }
    }

    // 48 Adventure Track Fields
    const startMap = { 0: 'red', 12: 'blue', 24: 'green', 36: 'yellow' };
    const startArrowRot = { 0: 0, 12: 90, 24: 180, 36: 270 };

    map.trackCoords.forEach(([r, c], idx) => {
      const pt = this._gridCenter(r, c);
      const startColor = startMap[idx];
      const isBoost = Boolean(map.boostTiles[idx]);
      const isPortal = Boolean(map.portalTiles[idx]);
      const isBonus = map.bonusRollIndices.includes(idx);

      if (startColor) {
        const m = COLOR_META[startColor];
        svgEl(
          'circle',
          { cx: pt.x, cy: pt.y, r: 39, fill: m.primary, stroke: '#ffffff', 'stroke-width': 4 },
          svg
        );
        svgEl(
          'path',
          {
            d: 'M -11 -9 L 14 0 L -11 9 L -5 0 Z',
            fill: '#FFFFFF',
            transform: `translate(${pt.x}, ${pt.y}) rotate(${startArrowRot[idx]})`,
          },
          svg
        );
      } else if (isBoost) {
        // ⚡ Turbo Boost (+3)
        const g = svgEl('g', { transform: `translate(${pt.x}, ${pt.y})` }, svg);
        svgEl('circle', { r: 38, fill: '#fff7ed', stroke: '#f97316', 'stroke-width': 4.5 }, g);
        svgEl('circle', { r: 31, fill: '#ffedd5' }, g);
        svgEl(
          'path',
          {
            d: 'M 3 -20 L -12 2 L -1 2 L -5 20 L 12 -3 L 1 -3 Z',
            fill: '#f97316',
            stroke: '#c2410c',
            'stroke-width': 1.8,
            'stroke-linejoin': 'round',
          },
          g
        );
        const lbl = svgEl(
          'text',
          {
            x: 16,
            y: 26,
            'text-anchor': 'middle',
            fill: '#9a3412',
            'font-size': '15',
            'font-weight': '900',
            'font-family': 'Space Grotesk, sans-serif',
          },
          g
        );
        lbl.textContent = '+3';
      } else if (isPortal) {
        // 🌀 Magic Portal (+5)
        const g = svgEl('g', { transform: `translate(${pt.x}, ${pt.y})` }, svg);
        svgEl('circle', { r: 38, fill: '#f3e8ff', stroke: '#9333ea', 'stroke-width': 4.5 }, g);
        svgEl('circle', { r: 28, fill: '#7e22ce', opacity: 0.18 }, g);
        svgEl(
          'path',
          {
            d: 'M 0 -17 A 17 17 0 1 1 -15 8 A 12 12 0 1 1 8 -9 A 7 7 0 1 1 -4 4',
            fill: 'none',
            stroke: '#7e22ce',
            'stroke-width': 4,
            'stroke-linecap': 'round',
          },
          g
        );
        const lbl = svgEl(
          'text',
          {
            x: 16,
            y: 26,
            'text-anchor': 'middle',
            fill: '#6b21a8',
            'font-size': '15',
            'font-weight': '900',
            'font-family': 'Space Grotesk, sans-serif',
          },
          g
        );
        lbl.textContent = '+5';
      } else if (isBonus) {
        // ⭐ Golden Bonus Roll Tile
        const g = svgEl('g', { transform: `translate(${pt.x}, ${pt.y})` }, svg);
        svgEl('circle', { r: 38, fill: '#fefce8', stroke: '#eab308', 'stroke-width': 4.5 }, g);
        svgEl(
          'path',
          {
            d: 'M 0 -18 L 5.5 -6 L 18 -4.5 L 9 4.5 L 11 17 L 0 11 L -11 17 L -9 4.5 L -18 -4.5 L -5.5 -6 Z',
            fill: '#facc15',
            stroke: '#b45309',
            'stroke-width': 2,
            'stroke-linejoin': 'round',
          },
          g
        );
      } else {
        svgEl(
          'circle',
          {
            cx: pt.x,
            cy: pt.y,
            r: 36,
            fill: '#fffbeb',
            stroke: '#d97706',
            'stroke-opacity': 0.55,
            'stroke-width': 3.5,
          },
          svg
        );
      }
    });

    // Safe Sanctuaries Layer
    this.safeLayer = svgEl('g', { class: 'safe-squares-layer' }, svg);
    for (const idx of map.safeIndices) {
      const [r, c] = map.trackCoords[idx];
      const pt = this._gridCenter(r, c);
      this._drawShieldTile(this.safeLayer, pt.x, pt.y, 38);
    }

    // 4 Home Columns
    for (const color of COLORS) {
      const m = COLOR_META[color];
      map.homeCoords[color].forEach(([r, c], slotIdx) => {
        const pt = this._gridCenter(r, c);
        svgEl(
          'circle',
          {
            cx: pt.x,
            cy: pt.y,
            r: 36,
            fill: m.light,
            stroke: m.primary,
            'stroke-width': 4,
          },
          svg
        );
        const num = svgEl(
          'text',
          {
            x: pt.x,
            y: pt.y + 8,
            'text-anchor': 'middle',
            fill: m.dark,
            opacity: 0.58,
            'font-size': '24',
            'font-weight': '800',
            'font-family': 'Space Grotesk, sans-serif',
          },
          svg
        );
        num.textContent = String(slotIdx + 1);
      });
    }

    // Grand Central Treasure Temple at (6, 6)
    const center = this._gridCenter(6, 6);
    const temple = svgEl('g', { transform: `translate(${center.x}, ${center.y})` }, svg);
    svgEl('circle', { r: 78, fill: '#fef3c7', stroke: '#d97706', 'stroke-width': 5 }, temple);
    svgEl('circle', { r: 58, fill: '#1c1917', stroke: '#facc15', 'stroke-width': 4 }, temple);
    svgEl(
      'path',
      {
        d: 'M 0 -30 L 9 -10 L 30 -7 L 14 7 L 18 28 L 0 18 L -18 28 L -14 7 L -30 -7 L -9 -10 Z',
        fill: '#facc15',
        stroke: '#fef08a',
        'stroke-width': 2,
      },
      temple
    );

    this.previewLayer = svgEl('g', { class: 'preview-layer' }, svg);
    surface.appendChild(svg);
  }

  _drawShieldTile(parent, x, y, radius) {
    const g = svgEl('g', { transform: `translate(${x}, ${y})` }, parent);
    svgEl('circle', { r: radius, fill: '#ECFDF5', stroke: '#16A34A', 'stroke-width': 4 }, g);
    svgEl(
      'path',
      {
        d: 'M 0 -18 L 15 -11 L 15 2 C 15 11.5 7.5 17 0 20 C -7.5 17 -15 11.5 -15 2 L -15 -11 Z',
        fill: '#16A34A',
        'fill-opacity': 0.22,
        stroke: '#15803D',
        'stroke-width': 2.8,
        'stroke-linejoin': 'round',
      },
      g
    );
    svgEl(
      'path',
      {
        d: 'M -5 0 L -1 4.5 L 6.5 -4.5',
        fill: 'none',
        stroke: '#15803D',
        'stroke-width': 3.2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      g
    );
  }

  setMap(mapId) {
    const nextId = mapId === 'adventure' ? 'adventure' : 'classic';
    if (this.mapId === nextId) return;
    this.mapId = nextId;
    this.map = getMapConfig(nextId);
    this._clearPulses();
    this._clearIdleTweens();
    this._buildScene();
  }

  set3DMode(enabled, animate = true) {
    this.is3D = Boolean(enabled);
    this.mountEl.classList.toggle('is-3d', this.is3D);
    this._applyCamera(animate);
  }

  rotateBoard90() {
    this.boardRotation = (this.boardRotation + 90) % 360;
    this._applyCamera(true);
  }

  /**
   * Rotates all figurines smoothly by 90° (or plays a full 360° showcase spin!)
   */
  spinFigurines360() {
    this.pawnYawOffset = (this.pawnYawOffset + 360) % 360;
    let idx = 0;
    for (const entry of this.pieceNodes.values()) {
      const delay = (idx % 8) * 0.035;
      idx += 1;
      gsap.fromTo(
        entry.body,
        { rotationY: 0 },
        {
          rotationY: 360,
          duration: 0.62,
          delay,
          ease: 'back.out(1.2)',
          onComplete: () => gsap.set(entry.body, { rotationY: 0 }),
        }
      );
      gsap.fromTo(
        entry.body,
        { y: 0 },
        {
          y: -14,
          duration: 0.28,
          delay,
          yoyo: true,
          repeat: 1,
          ease: 'power2.out',
        }
      );
    }
  }

  setPieceStyle(style) {
    const next = normalizePieceStyle(style);
    if (this.pieceStyle === next) return;
    this.pieceStyle = next;
    for (const entry of this.pieceNodes.values()) {
      entry.body.innerHTML = buildPieceSvg(this.pieceStyle, entry.color, entry.pawnIndex + 1);
      gsap.fromTo(
        entry.body,
        { scale: 0.65, rotationY: -180 },
        { scale: 1, rotationY: 0, duration: 0.38, ease: 'back.out(1.6)' }
      );
    }
  }

  _applyCamera(animate = true) {
    const tilt = this.is3D ? TILT_3D_DEG : 0;
    const rot = this.boardRotation;
    const scale = this.is3D ? 0.88 : 1;
    const yShift = this.is3D ? -14 : 0;
    const dur = animate ? 0.45 : 0;

    gsap.to(this.planeEl, {
      rotationX: tilt,
      rotationZ: rot,
      scale,
      y: yShift,
      duration: dur,
      ease: 'power3.out',
    });

    for (const entry of this.pieceNodes.values()) {
      gsap.to(entry.stand, {
        rotationZ: -rot,
        rotationX: -tilt,
        duration: dur,
        ease: 'power3.out',
      });
    }
  }

  _syncPieceNodes(state) {
    const activeColors = new Set(state.players.map((p) => p.color));

    for (const [key, entry] of this.pieceNodes.entries()) {
      if (!activeColors.has(entry.color)) {
        entry.wrap.remove();
        this.pieceNodes.delete(key);
      }
    }

    for (const player of state.players) {
      for (let i = 0; i < player.pawns.length; i++) {
        const key = `${player.color}_${i}`;
        if (!this.pieceNodes.has(key)) {
          const entry = this._createPieceNode(player.color, i);
          this.pieceNodes.set(key, entry);
        }
      }
    }
  }

  _createPieceNode(color, pawnIndex) {
    const m = COLOR_META[color];
    const num = pawnIndex + 1;

    const wrap = document.createElement('div');
    wrap.className = `piece-wrap piece-${color}`;
    wrap.dataset.color = color;
    wrap.dataset.index = String(pawnIndex);

    const ring = document.createElement('div');
    ring.className = 'piece-select-ring';
    ring.style.borderColor = m.primary;
    ring.style.boxShadow = `0 0 0 3px ${m.glow}`;

    const shadow = document.createElement('div');
    shadow.className = 'piece-shadow';

    const stand = document.createElement('div');
    stand.className = 'piece-stand';

    const body = document.createElement('div');
    body.className = 'piece-body';
    body.innerHTML = buildPieceSvg(this.pieceStyle, color, num);

    const keyCap = document.createElement('span');
    keyCap.className = 'piece-key-cap';
    keyCap.textContent = String(num);
    keyCap.style.background = m.dark;

    stand.appendChild(body);
    stand.appendChild(keyCap);

    wrap.appendChild(ring);
    wrap.appendChild(shadow);
    wrap.appendChild(stand);
    this.piecesLayer.appendChild(wrap);

    gsap.set(stand, {
      rotationZ: -this.boardRotation,
      rotationX: this.is3D ? -TILT_3D_DEG : 0,
    });

    const key = `${color}_${pawnIndex}`;
    wrap.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.currentValidMoves.has(key) && !this.isAnimating) {
        this.clearPreview();
        this.onPawnClick?.(pawnIndex);
      }
    });

    wrap.addEventListener('mouseenter', () => {
      const move = this.currentValidMoves.get(key);
      if (move && !this.isAnimating) {
        this._showMovePreview(color, pawnIndex, move);
      }
    });

    wrap.addEventListener('mouseleave', () => {
      this.clearPreview();
    });

    return { color, pawnIndex, wrap, ring, shadow, stand, body, keyCap, facingDir: 1 };
  }

  _computeLayouts(state) {
    const mapId = this.mapId;
    const trackLen = this.map.trackLength;
    const tileBuckets = new Map();
    const layouts = new Map();

    for (const player of state.players) {
      player.pawns.forEach((progress, pawnIndex) => {
        const key = `${player.color}_${pawnIndex}`;
        const [r, c] = getPawnGridCoord(player.color, pawnIndex, progress, mapId);
        const center = this._gridCenter(r, c);

        if (progress >= 0 && progress < trackLen) {
          const trackIdx = getTrackIndex(player.color, progress, mapId);
          const bKey = `t_${trackIdx}`;
          if (!tileBuckets.has(bKey)) tileBuckets.set(bKey, []);
          tileBuckets.get(bKey).push({ key, center });
        } else {
          layouts.set(key, { x: center.x, y: center.y, scale: 1 });
        }
      });
    }

    for (const items of tileBuckets.values()) {
      items.forEach((item, idx) => {
        const off = getStackOffset(idx, items.length);
        layouts.set(item.key, {
          x: item.center.x + off.dx,
          y: item.center.y + off.dy,
          scale: off.scale,
        });
      });
    }

    return layouts;
  }

  renderState(state, { animatePositions = false } = {}) {
    this.lastState = state;
    const targetMapId = state?.options?.mapId || 'classic';
    if (targetMapId !== this.mapId) {
      this.setMap(targetMapId);
    }

    gsap.to(this.safeLayer, {
      opacity: state.options.safeSquares ? 1 : 0,
      duration: 0.25,
      ease: 'power2.out',
    });

    const colorToPlayer = new Map(state.players.map((p) => [p.color, p]));
    for (const color of COLORS) {
      const p = colorToPlayer.get(color);
      if (this.baseNameTexts[color]) {
        this.baseNameTexts[color].textContent = p ? p.name : COLOR_META[color].name;
      }
      if (this.baseGroups[color]) {
        this.baseGroups[color].setAttribute('opacity', p ? '1' : '0.35');
      }
    }

    this._syncPieceNodes(state);
    const layouts = this._computeLayouts(state);

    for (const [key, layout] of layouts.entries()) {
      const entry = this.pieceNodes.get(key);
      if (!entry) continue;

      if (animatePositions) {
        gsap.to(entry.wrap, {
          left: `${this._toPct(layout.x)}%`,
          top: `${this._toPct(layout.y)}%`,
          scale: layout.scale,
          duration: 0.22,
          ease: 'power2.out',
        });
      } else {
        gsap.set(entry.wrap, {
          left: `${this._toPct(layout.x)}%`,
          top: `${this._toPct(layout.y)}%`,
          scale: layout.scale,
        });
      }
      gsap.set(entry.body, { y: 0, x: 0, rotation: 0, scaleY: 1, scaleX: entry.facingDir || 1 });
      gsap.set(entry.shadow, { scale: 1, opacity: 0.34 });
    }
  }

  setPlayableMoves(color, validMoves = []) {
    this._clearPulses();
    this.clearPreview();
    this.currentValidMoves.clear();

    for (const entry of this.pieceNodes.values()) {
      entry.wrap.classList.remove('playable');
      gsap.set(entry.ring, { opacity: 0, scale: 0.9 });
    }

    if (!color || !validMoves.length) return;

    for (const move of validMoves) {
      const key = `${color}_${move.pawnIndex}`;
      const entry = this.pieceNodes.get(key);
      if (!entry) continue;
      this.currentValidMoves.set(key, move);
      entry.wrap.classList.add('playable');

      const ringTw = gsap.fromTo(
        entry.ring,
        { opacity: 0.95, scale: 0.88 },
        { opacity: 0.3, scale: 1.28, duration: 0.52, repeat: -1, yoyo: true, ease: 'sine.inOut' }
      );
      const bobTw = gsap.to(entry.body, {
        y: -8,
        rotation: 4,
        duration: 0.4,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      });
      this.pulseTweens.push(ringTw, bobTw);
    }
  }

  _clearPulses() {
    for (const tw of this.pulseTweens) tw.kill();
    this.pulseTweens = [];
    for (const entry of this.pieceNodes.values()) {
      gsap.set(entry.body, { y: 0, rotation: 0 });
    }
  }

  _clearIdleTweens() {
    for (const tw of this.idleTweens) tw.kill();
    this.idleTweens = [];
  }

  _showMovePreview(color, pawnIndex, move) {
    this.clearPreview();
    const mapId = this.mapId;
    const [r, c] = getPawnGridCoord(color, pawnIndex, move.toProgress, mapId);
    const pt = this._gridCenter(r, c);
    const m = COLOR_META[color];

    // If Adventure special boost/portal, also draw an arc from the trigger tile to destination!
    if (move.viaProgress !== null && move.viaProgress !== undefined) {
      const [vr, vc] = getPawnGridCoord(color, pawnIndex, move.viaProgress, mapId);
      const vpt = this._gridCenter(vr, vc);
      const strokeColor = move.specialEffect === 'portal' ? '#9333ea' : '#f97316';

      svgEl(
        'circle',
        {
          cx: vpt.x,
          cy: vpt.y,
          r: 40,
          fill: 'none',
          stroke: strokeColor,
          'stroke-width': 4,
          'stroke-dasharray': '7 5',
        },
        this.previewLayer
      );

      const midX = (vpt.x + pt.x) / 2;
      const midY = (vpt.y + pt.y) / 2 - 42;
      svgEl(
        'path',
        {
          d: `M ${vpt.x} ${vpt.y} Q ${midX} ${midY} ${pt.x} ${pt.y}`,
          fill: 'none',
          stroke: strokeColor,
          'stroke-width': 5,
          'stroke-dasharray': '10 6',
          'stroke-linecap': 'round',
        },
        this.previewLayer
      );
    }

    const g = svgEl('g', {}, this.previewLayer);
    gsap.set(g, { x: pt.x, y: pt.y });

    const ringColor = move.captures.length
      ? '#dc2626'
      : move.specialEffect === 'portal'
      ? '#9333ea'
      : move.specialEffect === 'boost'
      ? '#f97316'
      : m.primary;

    const ring = svgEl(
      'circle',
      {
        r: 40,
        fill: move.captures.length ? 'rgba(220, 38, 38, 0.24)' : m.glow,
        stroke: ringColor,
        'stroke-width': 4.5,
        'stroke-dasharray': '9 6',
      },
      g
    );
    gsap.to(ring, { rotation: 360, duration: 2.6, repeat: -1, ease: 'none', svgOrigin: '0 0' });
  }

  clearPreview() {
    if (this.previewLayer) this.previewLayer.innerHTML = '';
  }

  /**
   * Computes screen-space horizontal facing direction (-1 left, +1 right) for a step,
   * taking current boardRotation into account!
   */
  _computeFacingDir(fromPt, toPt) {
    const dx = toPt.x - fromPt.x;
    const dy = toPt.y - fromPt.y;
    const rad = (this.boardRotation * Math.PI) / 180;
    const screenDx = dx * Math.cos(rad) - dy * Math.sin(rad);
    if (Math.abs(screenDx) < 2) return null;
    return screenDx >= 0 ? 1 : -1;
  }

  /**
   * Step-by-step articulated hopping with directional rotation, squash-and-stretch,
   * Adventure map boost/portal FX, and BIG capture explosion + board shake + celebration!
   */
  async animateMoveEvent(event, finalState) {
    this._clearPulses();
    this.clearPreview();
    this.isAnimating = true;

    try {
      const targetMapId = finalState?.options?.mapId || this.mapId;
      if (targetMapId !== this.mapId) {
        this.setMap(targetMapId);
        this.renderState(finalState, { animatePositions: false });
        return;
      }

      const key = `${event.color}_${event.pawnIndex}`;
      const entry = this.pieceNodes.get(key);
      if (!entry) {
        this.renderState(finalState);
        return;
      }

      entry.wrap.style.zIndex = '45';
      const mapId = this.mapId;

      const hasSpecialJump = event.viaProgress !== null && event.viaProgress !== undefined;
      const walkTarget = hasSpecialJump ? event.viaProgress : event.toProgress;
      const walkSteps = getMovePathCoords(event.color, event.pawnIndex, event.fromProgress, walkTarget, mapId);

      // Starting coordinate for facing calculation
      let prevPt = this._gridCenter(...getPawnGridCoord(event.color, event.pawnIndex, event.fromProgress, mapId));

      const armL = entry.body.querySelector('.char-arm-l');
      const armR = entry.body.querySelector('.char-arm-r');
      const legL = entry.body.querySelector('.char-leg-l');
      const legR = entry.body.querySelector('.char-leg-r');

      const tl = gsap.timeline();

      walkSteps.forEach(([r, c], idx) => {
        const pt = this._gridCenter(r, c);
        const hopDur = event.isSpawn ? 0.28 : 0.115;
        const t0 = idx * hopDur;
        const dir = this._computeFacingDir(prevPt, pt);
        if (dir !== null) entry.facingDir = dir;
        const facing = entry.facingDir || 1;
        const strideSign = idx % 2 === 0 ? 1 : -1;

        tl.call(() => sound.playHop(idx), null, t0);

        tl.to(
          entry.wrap,
          {
            left: `${this._toPct(pt.x)}%`,
            top: `${this._toPct(pt.y)}%`,
            scale: 1,
            duration: hopDur,
            ease: 'power1.inOut',
          },
          t0
        );

        // Directional facing & heroic spin on spawn + squash/stretch hop!
        if (event.isSpawn) {
          tl.fromTo(
            entry.body,
            { y: 0, rotationY: 0, scaleX: facing, scaleY: 1 },
            {
              y: -38,
              rotationY: 360,
              scaleX: facing * 1.15,
              scaleY: 1.18,
              duration: hopDur * 0.55,
              ease: 'power2.out',
            },
            t0
          ).to(
            entry.body,
            {
              y: 0,
              scaleX: facing * 1.14,
              scaleY: 0.86,
              duration: hopDur * 0.3,
              ease: 'power3.in',
            },
            t0 + hopDur * 0.55
          ).to(
            entry.body,
            { scaleX: facing, scaleY: 1, rotationY: 0, duration: hopDur * 0.15 },
            t0 + hopDur * 0.85
          );
        } else {
          tl.to(
            entry.body,
            {
              y: -22,
              rotation: facing * 8,
              scaleX: facing * 0.92,
              scaleY: 1.14,
              duration: hopDur * 0.48,
              ease: 'power2.out',
            },
            t0
          ).to(
            entry.body,
            {
              y: 0,
              rotation: 0,
              scaleX: facing * 1.08,
              scaleY: 0.9,
              duration: hopDur * 0.38,
              ease: 'power2.in',
            },
            t0 + hopDur * 0.48
          ).to(
            entry.body,
            { scaleX: facing, scaleY: 1, duration: hopDur * 0.14 },
            t0 + hopDur * 0.86
          );
        }

        // Articulated running stride for legs & arms
        if (legL && legR) {
          tl.to(legL, { rotation: 26 * strideSign, duration: hopDur * 0.5 }, t0)
            .to(legL, { rotation: 0, duration: hopDur * 0.5 }, t0 + hopDur * 0.5);
          tl.to(legR, { rotation: -26 * strideSign, duration: hopDur * 0.5 }, t0)
            .to(legR, { rotation: 0, duration: hopDur * 0.5 }, t0 + hopDur * 0.5);
        }
        if (armL && armR) {
          tl.to(armL, { rotation: -28 * strideSign, duration: hopDur * 0.5 }, t0)
            .to(armL, { rotation: 0, duration: hopDur * 0.5 }, t0 + hopDur * 0.5);
          tl.to(armR, { rotation: 28 * strideSign, duration: hopDur * 0.5 }, t0)
            .to(armR, { rotation: 0, duration: hopDur * 0.5 }, t0 + hopDur * 0.5);
        }

        tl.to(entry.shadow, { scale: 0.62, opacity: 0.14, duration: hopDur * 0.5 }, t0)
          .to(entry.shadow, { scale: 1, opacity: 0.34, duration: hopDur * 0.5 }, t0 + hopDur * 0.5);

        prevPt = pt;
      });

      await new Promise((resolve) => tl.eventCallback('onComplete', resolve));

      // Handle Adventure Map special jumps (Turbo Boost +3 or Portal Warp +5)
      if (hasSpecialJump) {
        const destCoord = getPawnGridCoord(event.color, event.pawnIndex, event.toProgress, mapId);
        const destPt = this._gridCenter(destCoord[0], destCoord[1]);

        if (event.specialEffect === 'boost') {
          await this._animateTurboBoost(entry, event, prevPt);
        } else if (event.specialEffect === 'portal') {
          await this._animatePortalWarp(entry, prevPt, destPt);
        }
      }

      const finalCoord = getPawnGridCoord(event.color, event.pawnIndex, event.toProgress, mapId);
      const destPt = this._gridCenter(finalCoord[0], finalCoord[1]);

      if (event.captures && event.captures.length > 0) {
        sound.playCapture();
        this._triggerEpicCaptureFX(destPt, event);

        const victimPromises = event.captures.map((cap) => this._animateVictimBackToBase(cap));
        const celebrationPromise = this._animateFootballCelebration(entry, destPt);
        await Promise.all([...victimPromises, celebrationPromise]);
      } else if (event.isHomeEntry) {
        sound.playHomeEntry();
        this._spawnFxRing(destPt.x, destPt.y, '#eab308');
        this._spawnParticleBurst(destPt.x, destPt.y, ['#facc15', '#fde047', '#ffffff'], 14);
        this._spawnFxBanner(destPt.x, destPt.y, '🏠 DOMEK!', '#ca8a04');
      } else if (event.isBonusTile) {
        sound.playBonusTile();
        this._spawnFxRing(destPt.x, destPt.y, '#eab308');
        this._spawnParticleBurst(destPt.x, destPt.y, ['#facc15', '#fb923c', '#ffffff'], 14);
        this._spawnFxBanner(destPt.x, destPt.y, '⭐ +1 RZUT!', '#d97706');
      } else if (event.isSafeLanding) {
        sound.playSafeLanding();
        this._spawnFxRing(destPt.x, destPt.y, '#16a34a');
      }

      entry.wrap.style.zIndex = '';
      this.renderState(finalState, { animatePositions: true });
    } finally {
      this.isAnimating = false;
    }
  }

  async _animateTurboBoost(entry, event, startPt) {
    sound.playBoost();
    this._spawnFxRing(startPt.x, startPt.y, '#f97316');
    this._spawnParticleBurst(startPt.x, startPt.y, ['#f97316', '#facc15', '#ffffff'], 14);
    this._spawnFxBanner(startPt.x, startPt.y, '⚡ TURBO +3!', '#ea580c');

    const boostSteps = getMovePathCoords(event.color, event.pawnIndex, event.viaProgress, event.toProgress, this.mapId);
    const tl = gsap.timeline();
    let prevPt = startPt;

    boostSteps.forEach(([r, c], idx) => {
      const pt = this._gridCenter(r, c);
      const dir = this._computeFacingDir(prevPt, pt);
      if (dir !== null) entry.facingDir = dir;
      const facing = entry.facingDir || 1;
      const dur = 0.085;
      const t0 = idx * dur;

      tl.to(
        entry.wrap,
        {
          left: `${this._toPct(pt.x)}%`,
          top: `${this._toPct(pt.y)}%`,
          duration: dur,
          ease: 'power2.out',
        },
        t0
      );
      tl.to(
        entry.body,
        { y: -26, rotation: facing * 18, scaleX: facing * 1.15, scaleY: 0.92, duration: dur * 0.5 },
        t0
      ).to(
        entry.body,
        { y: 0, rotation: 0, scaleX: facing, scaleY: 1, duration: dur * 0.5 },
        t0 + dur * 0.5
      );
      prevPt = pt;
    });

    await new Promise((resolve) => tl.eventCallback('onComplete', resolve));
  }

  async _animatePortalWarp(entry, fromPt, toPt) {
    sound.playPortal();
    this._spawnFxRing(fromPt.x, fromPt.y, '#9333ea');
    this._spawnParticleBurst(fromPt.x, fromPt.y, ['#a855f7', '#38bdf8', '#f0abfc'], 16);
    this._spawnFxBanner(fromPt.x, fromPt.y, '🌀 PORTAL +5!', '#7e22ce');

    await new Promise((resolve) => {
      const tl = gsap.timeline({ onComplete: resolve });
      // Spin & shrink into vortex
      tl.to(entry.body, {
        scale: 0.08,
        rotation: 540,
        rotationY: 360,
        opacity: 0.2,
        duration: 0.24,
        ease: 'power2.in',
      });
      // Teleport position
      tl.set(entry.wrap, {
        left: `${this._toPct(toPt.x)}%`,
        top: `${this._toPct(toPt.y)}%`,
      });
      tl.call(() => {
        this._spawnFxRing(toPt.x, toPt.y, '#a855f7');
        this._spawnParticleBurst(toPt.x, toPt.y, ['#a855f7', '#38bdf8', '#ffffff'], 16);
      });
      // Pop out of destination portal
      tl.to(entry.body, {
        scale: 1,
        scaleX: entry.facingDir || 1,
        rotation: 0,
        rotationY: 0,
        opacity: 1,
        duration: 0.28,
        ease: 'back.out(2)',
      });
    });
  }

  /**
   * HUGE epic visual effects on capture:
   * - Damped board earthquake shake
   * - Radial impact flash overlay
   * - Triple staggered shockwave rings
   * - 24-particle explosive spark & comic burst
   * - Big comic KO banner!
   */
  _triggerEpicCaptureFX(pt, event) {
    const attackerMeta = COLOR_META[event.color] || COLOR_META.red;

    // 1. Heavy Board / Screen Shake!
    const shakeTarget = this.mountEl.parentElement || this.mountEl;
    gsap.killTweensOf(shakeTarget, 'x,y');
    const shakeTl = gsap.timeline();
    const deltas = [
      { x: -12, y: -8 },
      { x: 11, y: 7 },
      { x: -9, y: 6 },
      { x: 8, y: -5 },
      { x: -5, y: 4 },
      { x: 3, y: -2 },
      { x: 0, y: 0 },
    ];
    deltas.forEach((d, i) => {
      shakeTl.to(shakeTarget, { x: d.x, y: d.y, duration: 0.042, ease: 'power1.inOut' }, i * 0.042);
    });

    // 2. Radial Impact Flash centered on capture tile
    if (this.flashOverlay) {
      const px = `${this._toPct(pt.x)}%`;
      const py = `${this._toPct(pt.y)}%`;
      this.flashOverlay.style.background = `radial-gradient(circle at ${px} ${py}, rgba(255,255,255,0.92) 0%, ${attackerMeta.glow} 28%, rgba(220,38,38,0.22) 56%, transparent 78%)`;
      gsap.fromTo(
        this.flashOverlay,
        { opacity: 0.95 },
        { opacity: 0, duration: 0.52, ease: 'power2.out' }
      );
    }

    // 3. Triple staggered shockwaves
    this._spawnFxRing(pt.x, pt.y, '#ffffff', 2.4, 0);
    this._spawnFxRing(pt.x, pt.y, '#f97316', 3.1, 0.06);
    this._spawnFxRing(pt.x, pt.y, attackerMeta.primary, 3.8, 0.12);

    // 4. Giant Explosion Particle Burst (sparks + stars + comic shards)
    this._spawnParticleBurst(
      pt.x,
      pt.y,
      [attackerMeta.primary, '#facc15', '#f97316', '#ef4444', '#ffffff'],
      24,
      true
    );

    // 5. Dramatic KO callout with victim name
    const victimName = event.captures[0]?.playerName;
    const subLabel = victimName ? `💥 ZBICIE! ${victimName} → BAZA` : '💥 ZBICIE!!';
    this._spawnFxBanner(pt.x, pt.y - 34, subLabel, '#1c1917', true);
  }

  _animateVictimBackToBase(cap) {
    const capKey = `${cap.color}_${cap.pawnIndex}`;
    const capEntry = this.pieceNodes.get(capKey);
    if (!capEntry) return Promise.resolve();

    const [br, bc] = this.map.baseCoords[cap.color][cap.pawnIndex];
    const basePt = this._gridCenter(br, bc);
    capEntry.wrap.style.zIndex = '40';

    // Spawn dizzy star callout at victim launch
    const [vr, vc] = getPawnGridCoord(cap.color, cap.pawnIndex, cap.fromProgress, this.mapId);
    const launchPt = this._gridCenter(vr, vc);
    this._spawnFxBanner(launchPt.x + 35, launchPt.y + 20, '💫 KO!', COLOR_META[cap.color].dark);

    return new Promise((resolve) => {
      const tl = gsap.timeline({
        onComplete: () => {
          capEntry.wrap.style.zIndex = '';
          gsap.set(capEntry.body, { rotation: 0, rotationY: 0, y: 0, scale: 1 });
          this._spawnParticleBurst(basePt.x, basePt.y, ['#e7e5e4', '#d6d3d1', '#ffffff'], 8);
          resolve();
        },
      });
      tl.to(
        capEntry.wrap,
        {
          left: `${this._toPct(basePt.x)}%`,
          top: `${this._toPct(basePt.y)}%`,
          scale: 1,
          duration: 0.56,
          ease: 'power2.inOut',
        },
        0
      )
        .to(capEntry.body, { y: -74, rotation: 540, scale: 1.25, duration: 0.28, ease: 'power2.out' }, 0)
        .to(capEntry.body, { y: 0, rotation: 1080, scale: 1, duration: 0.28, ease: 'bounce.out' }, 0.28);
    });
  }

  /**
   * Plays one of 4 hilarious articulated celebrations (SIUUU, Wślizg, Salto, Cieszynka)!
   */
  _animateFootballCelebration(entry, pt) {
    const celebrations = ['siuuu', 'kneeslide', 'backflip', 'samba'];
    const pick = celebrations[secureRandomInt(0, celebrations.length - 1)];

    const body = entry.body;
    const armL = body.querySelector('.char-arm-l');
    const armR = body.querySelector('.char-arm-r');
    const legL = body.querySelector('.char-leg-l');
    const legR = body.querySelector('.char-leg-r');
    const head = body.querySelector('.char-head');

    const resetLimbs = () => {
      gsap.set(body, { x: 0, y: 0, rotation: 0, rotationY: 0, scale: 1, scaleX: entry.facingDir || 1 });
      [armL, armR, legL, legR, head].filter(Boolean).forEach((part) => {
        gsap.set(part, { rotation: 0, y: 0, x: 0 });
      });
    };

    return new Promise((resolve) => {
      const tl = gsap.timeline({
        onComplete: () => {
          resetLimbs();
          resolve();
        },
      });

      if (pick === 'siuuu') {
        this._spawnFxBanner(pt.x, pt.y + 18, '⚽ SIUUU!!', '#dc2626');
        tl.to(body, { y: -44, scale: 1.32, rotation: 360, duration: 0.36, ease: 'power2.out' }, 0);
        if (armL && armR) {
          tl.to(armL, { rotation: 70, duration: 0.14 }, 0.12);
          tl.to(armR, { rotation: -70, duration: 0.14 }, 0.12);
        }
        tl.to(body, { y: 0, scale: 1.24, duration: 0.14, ease: 'power3.in' }, 0.36);
        if (armL && armR) {
          tl.to(armL, { rotation: -55, duration: 0.12, ease: 'back.out(3)' }, 0.46);
          tl.to(armR, { rotation: 55, duration: 0.12, ease: 'back.out(3)' }, 0.46);
        }
        if (legL && legR) {
          tl.to(legL, { rotation: 24, duration: 0.12 }, 0.46);
          tl.to(legR, { rotation: -24, duration: 0.12 }, 0.46);
        }
        tl.to(body, { scale: 1, duration: 0.2 }, 0.66);
      } else if (pick === 'kneeslide') {
        this._spawnFxBanner(pt.x, pt.y + 18, '🔥 WŚLIZG!!', '#ea580c');
        tl.to(body, { x: -14, y: 4, rotation: -26, scale: 1.22, duration: 0.15, ease: 'power2.out' }, 0)
          .to(body, { x: 18, y: 5, rotation: -18, duration: 0.4, ease: 'power2.out' }, 0.15)
          .to(body, { x: 0, y: 0, rotation: 0, scale: 1, duration: 0.24, ease: 'back.out(1.8)' }, 0.56);
        if (armL && armR) {
          tl.to(armL, { rotation: 95, duration: 0.16 }, 0.08);
          tl.to(armR, { rotation: -95, duration: 0.16 }, 0.08);
        }
        if (legL && legR) {
          tl.to(legL, { rotation: 48, duration: 0.16 }, 0.08);
          tl.to(legR, { rotation: 48, duration: 0.16 }, 0.08);
        }
      } else if (pick === 'backflip') {
        this._spawnFxBanner(pt.x, pt.y + 18, '🤸 SALTO!!', '#2563eb');
        tl.to(body, { y: -56, scale: 1.28, duration: 0.28, ease: 'power2.out' }, 0)
          .to(body, { rotation: -360, duration: 0.46, ease: 'power1.inOut' }, 0.04)
          .to(body, { y: 0, scale: 1.15, duration: 0.26, ease: 'bounce.out' }, 0.3)
          .to(body, { scale: 1, duration: 0.18 }, 0.62);
        if (armL && armR) {
          tl.to(armL, { rotation: 110, duration: 0.16 }, 0.5);
          tl.to(armR, { rotation: -110, duration: 0.16 }, 0.5);
        }
      } else {
        this._spawnFxBanner(pt.x, pt.y + 18, '🕺 CIESZYNKA!!', '#16a34a');
        tl.to(body, { x: -10, y: -10, rotation: -12, scale: 1.2, duration: 0.12 }, 0)
          .to(body, { x: 10, y: 0, rotation: 12, duration: 0.12 }, 0.12)
          .to(body, { x: -10, y: -10, rotation: -12, duration: 0.12 }, 0.24)
          .to(body, { x: 10, y: 0, rotation: 12, duration: 0.12 }, 0.36)
          .to(body, { x: 0, y: -16, rotation: 0, scale: 1.25, duration: 0.14 }, 0.48)
          .to(body, { y: 0, scale: 1, duration: 0.18 }, 0.64);
        if (armL && armR) {
          tl.to(armL, { rotation: 85, duration: 0.12, yoyo: true, repeat: 4 }, 0);
          tl.to(armR, { rotation: 85, duration: 0.12, yoyo: true, repeat: 4 }, 0);
        }
        if (head) {
          tl.to(head, { rotation: 14, duration: 0.12, yoyo: true, repeat: 4 }, 0);
        }
      }
    });
  }

  _spawnFxRing(x, y, color, maxScale = 2.4, delay = 0) {
    const ring = document.createElement('div');
    ring.className = 'fx-shock-ring';
    ring.style.left = `${this._toPct(x)}%`;
    ring.style.top = `${this._toPct(y)}%`;
    ring.style.borderColor = color;
    this.fxLayer.appendChild(ring);

    gsap.fromTo(
      ring,
      { scale: 0.25, opacity: 1 },
      {
        scale: maxScale,
        opacity: 0,
        duration: 0.48,
        delay,
        ease: 'power2.out',
        onComplete: () => ring.remove(),
      }
    );
  }

  _spawnParticleBurst(x, y, palette, count = 18, big = false) {
    const symbols = ['✦', '★', '💥', '⚡'];
    const leftPct = this._toPct(x);
    const topPct = this._toPct(y);

    for (let i = 0; i < count; i++) {
      const p = document.createElement('div');
      const isSymbol = big && i < 6;
      p.className = isSymbol ? 'fx-particle fx-particle-sym' : 'fx-particle';
      p.style.left = `${leftPct}%`;
      p.style.top = `${topPct}%`;

      const col = palette[i % palette.length];
      if (isSymbol) {
        p.textContent = symbols[i % symbols.length];
        p.style.color = col;
      } else {
        const sz = big ? 7 + Math.random() * 8 : 5 + Math.random() * 6;
        p.style.width = `${sz}px`;
        p.style.height = `${sz}px`;
        p.style.background = col;
      }

      this.fxLayer.appendChild(p);

      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const dist = (big ? 58 : 34) + Math.random() * (big ? 78 : 44);
      const dx = Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist;
      const dur = 0.42 + Math.random() * 0.34;

      gsap.set(p, {
        rotationZ: -this.boardRotation,
        rotationX: this.is3D ? -TILT_3D_DEG : 0,
      });

      gsap.fromTo(
        p,
        { x: 0, y: 0, scale: 0.4, opacity: 1 },
        {
          x: dx,
          y: dy,
          scale: isSymbol ? 1.3 : 0.2,
          rotation: (Math.random() - 0.5) * 420,
          opacity: 0,
          duration: dur,
          ease: 'power2.out',
          onComplete: () => p.remove(),
        }
      );
    }
  }

  _spawnFxBanner(x, y, text, bgColor, isLarge = false) {
    const size = this._viewSize();
    const clampedX = Math.max(170, Math.min(size - 170, x));
    const clampedY = Math.max(100, Math.min(size - 100, y));

    const pill = document.createElement('div');
    pill.className = `fx-banner-pill ${isLarge ? 'fx-banner-big' : ''}`;
    pill.textContent = text;
    pill.style.left = `${this._toPct(clampedX)}%`;
    pill.style.top = `${this._toPct(clampedY)}%`;
    pill.style.background = bgColor;
    this.fxLayer.appendChild(pill);

    gsap.set(pill, {
      rotationZ: -this.boardRotation,
      rotationX: this.is3D ? -TILT_3D_DEG : 0,
    });

    gsap.fromTo(
      pill,
      { scale: 0.3, opacity: 0, y: 0 },
      {
        scale: isLarge ? 1.12 : 1,
        opacity: 1,
        y: -26,
        duration: 0.22,
        ease: 'back.out(2.2)',
        onComplete: () => {
          gsap.to(pill, {
            y: -68,
            opacity: 0,
            duration: 0.38,
            delay: isLarge ? 0.65 : 0.42,
            ease: 'power2.in',
            onComplete: () => pill.remove(),
          });
        },
      }
    );
  }
}
