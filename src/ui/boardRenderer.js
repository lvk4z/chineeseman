/**
 * Clean minimalist 11x11 Chińczyk Board Renderer with:
 * - Toggleable 2D (top-down) and 3D (tilted wooden tabletop slab + upright 3D figurines + 90° board rotation)
 * - Funny articulated footballer character figurines OR classic numbered wooden pawns (1-4)
 * - Snappy GSAP step-by-step hopping & 4 football goal celebrations on capture (SIUUU, Knee Slide, Backflip, Samba)
 */

import gsap from 'gsap';
import {
  COLORS,
  COLOR_META,
  TRACK_COORDS,
  SAFE_TRACK_INDICES,
  HOME_COORDS,
  BASE_COORDS,
  getPawnGridCoord,
  getMovePathCoords,
  getTrackIndex,
} from '../engine/boardConfig.js';
import { secureRandomInt } from '../engine/rng.js';
import { buildCharacterSvg, buildClassicPawnSvg } from './characters.js';
import { sound } from '../audio/soundEffects.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const TILE_SIZE = 100; // 11 * 100 = 1100 viewBox
const TILT_3D_DEG = 46;

function svgEl(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(node);
  return node;
}

function gridCenter(row, col) {
  return {
    x: col * TILE_SIZE + TILE_SIZE / 2,
    y: row * TILE_SIZE + TILE_SIZE / 2,
  };
}

function toPct(px) {
  return (px / 1100) * 100;
}

// Micro-offsets (in SVG units) when multiple pawns share a safe square
const MULTI_OFFSETS = [
  [{ dx: 0, dy: 0, scale: 1 }],
  [
    { dx: -18, dy: -10, scale: 0.82 },
    { dx: 18, dy: 12, scale: 0.82 },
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

export class BoardRenderer {
  constructor(mountEl, { onPawnClick }) {
    this.mountEl = mountEl;
    this.onPawnClick = onPawnClick;

    this.is3D = false;
    this.boardRotation = 0; // 0, 90, 180, 270
    this.pieceStyle = 'characters'; // 'characters' | 'classic'

    this.planeEl = null;
    this.svg = null;
    this.safeLayer = null;
    this.previewLayer = null;
    this.piecesLayer = null;
    this.fxLayer = null;

    this.baseNameTexts = {};
    this.baseGroups = {};
    this.pieceNodes = new Map(); // `${color}_${pawnIndex}` -> { wrap, shadow, stand, body, ring, keyCap, color, pawnIndex }
    this.pulseTweens = [];
    this.currentValidMoves = new Map();
    this.lastState = null;
    this.isAnimating = false;

    this._buildScene();
  }

  _buildScene() {
    this.mountEl.innerHTML = '';

    const stage = document.createElement('div');
    stage.className = 'board-3d-stage';

    const plane = document.createElement('div');
    plane.className = 'board-3d-plane';
    this.planeEl = plane;

    // 3D wooden slab edges & cast floor shadow
    const floorShadow = document.createElement('div');
    floorShadow.className = 'board-floor-shadow';
    plane.appendChild(floorShadow);

    for (const side of ['bottom', 'top', 'left', 'right']) {
      const edge = document.createElement('div');
      edge.className = `board-slab-edge edge-${side}`;
      plane.appendChild(edge);
    }

    // Minimalist SVG surface
    const svg = svgEl('svg', {
      viewBox: '0 0 1100 1100',
      class: 'board-svg',
      role: 'img',
      'aria-label': 'Plansza Chińczyk',
    });
    this.svg = svg;

    // Warm matte birch wood plate
    svgEl('rect', { x: 0, y: 0, width: 1100, height: 1100, rx: 28, fill: '#F8F4EC' }, svg);
    svgEl(
      'rect',
      {
        x: 14,
        y: 14,
        width: 1072,
        height: 1072,
        rx: 22,
        fill: 'none',
        stroke: '#DED6C5',
        'stroke-width': 3,
      },
      svg
    );

    // Subtle track connector line
    const trackPathD =
      TRACK_COORDS.map(([r, c], idx) => {
        const pt = gridCenter(r, c);
        return `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`;
      }).join(' ') + ' Z';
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

    // 4 Minimalist Corner Bases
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

      for (const [r, c] of BASE_COORDS[color]) {
        const pt = gridCenter(r, c);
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

    // 40 Classic Circular Track Fields
    const startMap = { 0: 'red', 10: 'blue', 20: 'green', 30: 'yellow' };
    const startArrowRot = { 0: 0, 10: 90, 20: 180, 30: 270 };

    TRACK_COORDS.forEach(([r, c], idx) => {
      const pt = gridCenter(r, c);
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

    // 4 Safe Fields Layer
    this.safeLayer = svgEl('g', { class: 'safe-squares-layer' }, svg);
    for (const idx of SAFE_TRACK_INDICES) {
      const [r, c] = TRACK_COORDS[idx];
      const pt = gridCenter(r, c);
      const g = svgEl('g', { transform: `translate(${pt.x}, ${pt.y})` }, this.safeLayer);

      svgEl('circle', { r: 35, fill: '#ECFDF5', stroke: '#16A34A', 'stroke-width': 3.5 }, g);
      svgEl(
        'path',
        {
          d: 'M 0 -17 L 14 -10 L 14 2 C 14 11 7 16 0 19 C -7 16 -14 11 -14 2 L -14 -10 Z',
          fill: '#16A34A',
          'fill-opacity': 0.2,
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
          'stroke-width': 3,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        g
      );
    }

    // 4 Clean Home Columns
    for (const color of COLORS) {
      const m = COLOR_META[color];
      HOME_COORDS[color].forEach(([r, c], slotIdx) => {
        const pt = gridCenter(r, c);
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

    // Minimalist Center Finish Medallion
    const center = gridCenter(5, 5);
    const med = svgEl('g', { transform: `translate(${center.x}, ${center.y})` }, svg);
    svgEl('circle', { r: 36, fill: '#1C1917', stroke: '#D4CBB8', 'stroke-width': 4 }, med);
    const star = svgEl(
      'path',
      {
        d: 'M 0 -17 L 5 -6 L 17 -4 L 8 4 L 10 16 L 0 10 L -10 16 L -8 4 L -17 -4 L -5 -6 Z',
        fill: '#FACC15',
      },
      med
    );
    med.appendChild(star);

    this.previewLayer = svgEl('g', { class: 'preview-layer' }, svg);

    const surface = document.createElement('div');
    surface.className = 'board-surface';
    surface.appendChild(svg);
    plane.appendChild(surface);

    // 3D-Ready Pieces Layer & FX Layer
    this.piecesLayer = document.createElement('div');
    this.piecesLayer.className = 'pieces-3d-layer';
    plane.appendChild(this.piecesLayer);

    this.fxLayer = document.createElement('div');
    this.fxLayer.className = 'board-fx-layer';
    plane.appendChild(this.fxLayer);

    stage.appendChild(plane);
    this.mountEl.appendChild(stage);

    this._applyCamera(false);
  }

  /**
   * Switches between 2D top-down view and 3D isometric wooden slab view.
   */
  set3DMode(enabled, animate = true) {
    this.is3D = Boolean(enabled);
    this.mountEl.classList.toggle('is-3d', this.is3D);
    this._applyCamera(animate);
  }

  /**
   * Rotates board clockwise by 90 degrees (great in 3D mode to bring your base to the front!).
   */
  rotateBoard90() {
    this.boardRotation = (this.boardRotation + 90) % 360;
    this._applyCamera(true);
  }

  /**
   * Switches between funny footballer character figurines ('characters') and classic pawns ('classic').
   */
  setPieceStyle(style) {
    const next = style === 'classic' ? 'classic' : 'characters';
    if (this.pieceStyle === next) return;
    this.pieceStyle = next;
    for (const entry of this.pieceNodes.values()) {
      entry.body.innerHTML = this._buildPieceMarkup(entry.color, entry.pawnIndex + 1);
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

    // Billboard every piece upright so figurines stand vertically on the 3D board facing the viewer!
    for (const entry of this.pieceNodes.values()) {
      gsap.to(entry.stand, {
        rotationZ: -rot,
        rotationX: -tilt,
        duration: dur,
        ease: 'power3.out',
      });
    }
  }

  _buildPieceMarkup(color, num) {
    return this.pieceStyle === 'characters'
      ? buildCharacterSvg(color, num)
      : buildClassicPawnSvg(color, num);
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
    body.innerHTML = this._buildPieceMarkup(color, num);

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

    // Match current 2D/3D billboard angle immediately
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

    return { color, pawnIndex, wrap, ring, shadow, stand, body, keyCap };
  }

  _computeLayouts(state) {
    const tileBuckets = new Map();
    const layouts = new Map();

    for (const player of state.players) {
      player.pawns.forEach((progress, pawnIndex) => {
        const key = `${player.color}_${pawnIndex}`;
        const [r, c] = getPawnGridCoord(player.color, pawnIndex, progress);
        const center = gridCenter(r, c);

        if (progress >= 0 && progress < 40) {
          const trackIdx = getTrackIndex(player.color, progress);
          const bKey = `t_${trackIdx}`;
          if (!tileBuckets.has(bKey)) tileBuckets.set(bKey, []);
          tileBuckets.get(bKey).push({ key, center });
        } else {
          layouts.set(key, { x: center.x, y: center.y, scale: 1 });
        }
      });
    }

    for (const items of tileBuckets.values()) {
      const offsets = MULTI_OFFSETS[Math.min(items.length, 4) - 1];
      items.forEach((item, idx) => {
        const off = offsets[idx] || { dx: 0, dy: 0, scale: 0.74 };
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

    gsap.to(this.safeLayer, {
      opacity: state.options.safeSquares ? 1 : 0,
      duration: 0.25,
      ease: 'power2.out',
    });

    const colorToPlayer = new Map(state.players.map((p) => [p.color, p]));
    for (const color of COLORS) {
      const p = colorToPlayer.get(color);
      this.baseNameTexts[color].textContent = p ? p.name : COLOR_META[color].name;
      this.baseGroups[color].setAttribute('opacity', p ? '1' : '0.35');
    }

    this._syncPieceNodes(state);
    const layouts = this._computeLayouts(state);

    for (const [key, layout] of layouts.entries()) {
      const entry = this.pieceNodes.get(key);
      if (!entry) continue;

      if (animatePositions) {
        gsap.to(entry.wrap, {
          left: `${toPct(layout.x)}%`,
          top: `${toPct(layout.y)}%`,
          scale: layout.scale,
          duration: 0.22,
          ease: 'power2.out',
        });
      } else {
        gsap.set(entry.wrap, {
          left: `${toPct(layout.x)}%`,
          top: `${toPct(layout.y)}%`,
          scale: layout.scale,
        });
      }
      gsap.set(entry.body, { y: 0, x: 0, rotation: 0, scale: 1 });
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
        { opacity: 0.3, scale: 1.24, duration: 0.55, repeat: -1, yoyo: true, ease: 'sine.inOut' }
      );
      const bobTw = gsap.to(entry.body, {
        y: -7,
        duration: 0.42,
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
      gsap.set(entry.body, { y: 0 });
    }
  }

  _showMovePreview(color, pawnIndex, move) {
    this.clearPreview();
    const [r, c] = getPawnGridCoord(color, pawnIndex, move.toProgress);
    const pt = gridCenter(r, c);
    const m = COLOR_META[color];

    const g = svgEl('g', {}, this.previewLayer);
    gsap.set(g, { x: pt.x, y: pt.y });

    const ring = svgEl(
      'circle',
      {
        r: 38,
        fill: move.captures.length ? 'rgba(220, 38, 38, 0.2)' : m.glow,
        stroke: move.captures.length ? '#dc2626' : m.primary,
        'stroke-width': 4,
        'stroke-dasharray': '9 6',
      },
      g
    );
    gsap.to(ring, { rotation: 360, duration: 3, repeat: -1, ease: 'none', svgOrigin: '0 0' });
  }

  clearPreview() {
    this.previewLayer.innerHTML = '';
  }

  /**
   * Fast, snappy step-by-step hopping + hilarious football goal celebration on capture!
   */
  async animateMoveEvent(event, finalState) {
    this._clearPulses();
    this.clearPreview();
    this.isAnimating = true;

    try {
      const key = `${event.color}_${event.pawnIndex}`;
      const entry = this.pieceNodes.get(key);
      if (!entry) {
        this.renderState(finalState);
        return;
      }

      entry.wrap.style.zIndex = '40';

      const steps = getMovePathCoords(event.color, event.pawnIndex, event.fromProgress, event.toProgress);
      const tl = gsap.timeline();

      steps.forEach(([r, c], idx) => {
        const pt = gridCenter(r, c);
        const hopDur = event.isSpawn ? 0.22 : 0.11;
        const t0 = idx * hopDur;

        tl.call(() => sound.playHop(idx), null, t0);

        tl.to(
          entry.wrap,
          {
            left: `${toPct(pt.x)}%`,
            top: `${toPct(pt.y)}%`,
            scale: 1,
            duration: hopDur,
            ease: 'power1.inOut',
          },
          t0
        );

        tl.to(
          entry.body,
          { y: event.isSpawn ? -30 : -20, scale: 1.1, duration: hopDur * 0.5, ease: 'power2.out' },
          t0
        ).to(
          entry.body,
          { y: 0, scale: 1, duration: hopDur * 0.5, ease: 'power2.in' },
          t0 + hopDur * 0.5
        );

        tl.to(
          entry.shadow,
          { scale: 0.65, opacity: 0.16, duration: hopDur * 0.5 },
          t0
        ).to(
          entry.shadow,
          { scale: 1, opacity: 0.34, duration: hopDur * 0.5 },
          t0 + hopDur * 0.5
        );
      });

      await new Promise((resolve) => tl.eventCallback('onComplete', resolve));

      const destCoord = steps[steps.length - 1];
      const destPt = gridCenter(destCoord[0], destCoord[1]);

      if (event.captures && event.captures.length > 0) {
        sound.playCapture();
        this._spawnFxRing(destPt.x, destPt.y, '#dc2626');

        // Run victim knockback AND attacker football goal celebration simultaneously!
        const victimPromises = event.captures.map((cap) => this._animateVictimBackToBase(cap));
        const celebrationPromise = this._animateFootballCelebration(entry, destPt);
        await Promise.all([...victimPromises, celebrationPromise]);
      } else if (event.isHomeEntry) {
        sound.playHomeEntry();
        this._spawnFxRing(destPt.x, destPt.y, '#eab308');
        this._spawnFxBanner(destPt.x, destPt.y, '🏠 DOMEK!', '#ca8a04');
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

  _animateVictimBackToBase(cap) {
    const capKey = `${cap.color}_${cap.pawnIndex}`;
    const capEntry = this.pieceNodes.get(capKey);
    if (!capEntry) return Promise.resolve();

    const [br, bc] = BASE_COORDS[cap.color][cap.pawnIndex];
    const basePt = gridCenter(br, bc);
    capEntry.wrap.style.zIndex = '35';

    return new Promise((resolve) => {
      const tl = gsap.timeline({
        onComplete: () => {
          capEntry.wrap.style.zIndex = '';
          gsap.set(capEntry.body, { rotation: 0, y: 0 });
          resolve();
        },
      });
      tl.to(
        capEntry.wrap,
        {
          left: `${toPct(basePt.x)}%`,
          top: `${toPct(basePt.y)}%`,
          scale: 1,
          duration: 0.42,
          ease: 'power2.inOut',
        },
        0
      )
        .to(capEntry.body, { y: -44, rotation: 360, duration: 0.21, ease: 'power2.out' }, 0)
        .to(capEntry.body, { y: 0, rotation: 720, duration: 0.21, ease: 'bounce.out' }, 0.21);
    });
  }

  /**
   * Plays one of 4 hilarious articulated football goal celebrations (SIUUU, Knee Slide, Backflip, Samba)!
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
      gsap.set(body, { x: 0, y: 0, rotation: 0, scale: 1 });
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
        this._spawnFxBanner(pt.x, pt.y, '⚽ SIUUU!!', '#dc2626');
        tl.to(body, { y: -38, scale: 1.24, rotation: 360, duration: 0.34, ease: 'power2.out' }, 0);
        if (armL && armR) {
          tl.to(armL, { rotation: 65, duration: 0.14 }, 0.12);
          tl.to(armR, { rotation: -65, duration: 0.14 }, 0.12);
        }
        // Power stance landing!
        tl.to(body, { y: 0, scale: 1.18, duration: 0.14, ease: 'power3.in' }, 0.34);
        if (armL && armR) {
          tl.to(armL, { rotation: -50, duration: 0.12, ease: 'back.out(3)' }, 0.44);
          tl.to(armR, { rotation: 50, duration: 0.12, ease: 'back.out(3)' }, 0.44);
        }
        if (legL && legR) {
          tl.to(legL, { rotation: 22, duration: 0.12 }, 0.44);
          tl.to(legR, { rotation: -22, duration: 0.12 }, 0.44);
        }
        tl.to(body, { scale: 1, duration: 0.18 }, 0.62);
      } else if (pick === 'kneeslide') {
        this._spawnFxBanner(pt.x, pt.y, '🔥 WŚLIZG!!', '#ea580c');
        tl.to(body, { x: -12, y: 4, rotation: -24, scale: 1.15, duration: 0.14, ease: 'power2.out' }, 0)
          .to(body, { x: 16, y: 5, rotation: -18, duration: 0.38, ease: 'power2.out' }, 0.14)
          .to(body, { x: 0, y: 0, rotation: 0, scale: 1, duration: 0.22, ease: 'back.out(1.8)' }, 0.54);
        if (armL && armR) {
          tl.to(armL, { rotation: 95, duration: 0.16 }, 0.08);
          tl.to(armR, { rotation: -95, duration: 0.16 }, 0.08);
        }
        if (legL && legR) {
          tl.to(legL, { rotation: 48, duration: 0.16 }, 0.08);
          tl.to(legR, { rotation: 48, duration: 0.16 }, 0.08);
        }
      } else if (pick === 'backflip') {
        this._spawnFxBanner(pt.x, pt.y, '🤸 SALTO!!', '#2563eb');
        tl.to(body, { y: -48, scale: 1.22, duration: 0.26, ease: 'power2.out' }, 0)
          .to(body, { rotation: -360, duration: 0.44, ease: 'power1.inOut' }, 0.04)
          .to(body, { y: 0, scale: 1.12, duration: 0.24, ease: 'bounce.out' }, 0.28)
          .to(body, { scale: 1, duration: 0.16 }, 0.58);
        if (armL && armR) {
          tl.to(armL, { rotation: 110, duration: 0.16 }, 0.48);
          tl.to(armR, { rotation: -110, duration: 0.16 }, 0.48);
        }
      } else {
        // Samba / Griddy dance!
        this._spawnFxBanner(pt.x, pt.y, '🕺 CIESZYNKA!!', '#16a34a');
        tl.to(body, { x: -9, y: -8, rotation: -10, scale: 1.15, duration: 0.12 }, 0)
          .to(body, { x: 9, y: 0, rotation: 10, duration: 0.12 }, 0.12)
          .to(body, { x: -9, y: -8, rotation: -10, duration: 0.12 }, 0.24)
          .to(body, { x: 9, y: 0, rotation: 10, duration: 0.12 }, 0.36)
          .to(body, { x: 0, y: -12, rotation: 0, scale: 1.2, duration: 0.14 }, 0.48)
          .to(body, { y: 0, scale: 1, duration: 0.16 }, 0.62);
        if (armL && armR) {
          tl.to(armL, { rotation: 85, duration: 0.12, yoyo: true, repeat: 4 }, 0);
          tl.to(armR, { rotation: 85, duration: 0.12, yoyo: true, repeat: 4 }, 0);
        }
        if (head) {
          tl.to(head, { rotation: 12, duration: 0.12, yoyo: true, repeat: 4 }, 0);
        }
      }
    });
  }

  _spawnFxRing(x, y, color) {
    const ring = document.createElement('div');
    ring.className = 'fx-shock-ring';
    ring.style.left = `${toPct(x)}%`;
    ring.style.top = `${toPct(y)}%`;
    ring.style.borderColor = color;
    this.fxLayer.appendChild(ring);

    gsap.fromTo(
      ring,
      { scale: 0.3, opacity: 1 },
      {
        scale: 2.2,
        opacity: 0,
        duration: 0.42,
        ease: 'power2.out',
        onComplete: () => ring.remove(),
      }
    );
  }

  _spawnFxBanner(x, y, text, bgColor) {
    const clampedX = Math.max(150, Math.min(950, x));
    const clampedY = Math.max(90, Math.min(980, y));

    const pill = document.createElement('div');
    pill.className = 'fx-banner-pill';
    pill.textContent = text;
    pill.style.left = `${toPct(clampedX)}%`;
    pill.style.top = `${toPct(clampedY)}%`;
    pill.style.background = bgColor;
    this.fxLayer.appendChild(pill);

    gsap.set(pill, {
      rotationZ: -this.boardRotation,
      rotationX: this.is3D ? -TILT_3D_DEG : 0,
    });

    gsap.fromTo(
      pill,
      { scale: 0.4, opacity: 0, y: 0 },
      {
        scale: 1,
        opacity: 1,
        y: -24,
        duration: 0.2,
        ease: 'back.out(2)',
        onComplete: () => {
          gsap.to(pill, {
            y: -58,
            opacity: 0,
            duration: 0.32,
            delay: 0.4,
            ease: 'power2.in',
            onComplete: () => pill.remove(),
          });
        },
      }
    );
  }
}
