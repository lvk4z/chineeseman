/**
 * Crisp 11x11 Classic Chińczyk SVG Board Renderer with GSAP Animations.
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
import { sound } from '../audio/soundEffects.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const TILE_SIZE = 100; // 11 * 100 = 1100 viewBox

function el(tag, attrs = {}, parent = null) {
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

// Micro-offsets when multiple pawns occupy the same safe tile
const MULTI_OFFSETS = [
  { dx: 0, dy: 0, scale: 1 },
  [
    { dx: -17, dy: -12, scale: 0.8 },
    { dx: 17, dy: 12, scale: 0.8 },
  ],
  [
    { dx: 0, dy: -18, scale: 0.76 },
    { dx: -19, dy: 14, scale: 0.76 },
    { dx: 19, dy: 14, scale: 0.76 },
  ],
  [
    { dx: -17, dy: -16, scale: 0.72 },
    { dx: 17, dy: -16, scale: 0.72 },
    { dx: -17, dy: 16, scale: 0.72 },
    { dx: 17, dy: 16, scale: 0.72 },
  ],
];

export class BoardRenderer {
  constructor(mountEl, { onPawnClick }) {
    this.mountEl = mountEl;
    this.onPawnClick = onPawnClick;
    this.svg = null;
    this.safeLayer = null;
    this.previewLayer = null;
    this.pawnsLayer = null;
    this.effectsLayer = null;
    this.baseNameTexts = {};
    this.baseCards = {};
    this.pawnNodes = new Map(); // key: `${color}_${pawnIndex}` -> { group, body, shadow, ring }
    this.pulseTweens = [];
    this.currentValidMoves = new Map(); // key -> move descriptor
    this.isAnimating = false;

    this._buildBoard();
  }

  _buildBoard() {
    this.mountEl.innerHTML = '';
    const svg = el('svg', {
      viewBox: '0 0 1100 1100',
      class: 'board-svg',
      role: 'img',
      'aria-label': 'Plansza gry Chińczyk',
    });
    this.svg = svg;

    // Defs: gradients & shadows
    const defs = el('defs', {}, svg);

    // Board warm ivory background gradient
    const bgGrad = el('linearGradient', { id: 'boardBg', x1: '0%', y1: '0%', x2: '100%', y2: '100%' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#fbf8f1' }, bgGrad);
    el('stop', { offset: '100%', 'stop-color': '#efe8da' }, bgGrad);

    // Soft drop shadow for tiles/pawns
    const pawnShadowFilter = el('filter', { id: 'tileShadow', x: '-15%', y: '-15%', width: '130%', height: '130%' }, defs);
    el('feDropShadow', { dx: '0', dy: '3', stdDeviation: '2.5', 'flood-color': '#0f172a', 'flood-opacity': '0.12' }, pawnShadowFilter);

    // Per-color 3D pawn gradients
    for (const color of COLORS) {
      const m = COLOR_META[color];
      const grad = el('radialGradient', { id: `pawnGrad_${color}`, cx: '35%', cy: '28%', r: '70%' }, defs);
      el('stop', { offset: '0%', 'stop-color': '#ffffff', 'stop-opacity': '0.55' }, grad);
      el('stop', { offset: '28%', 'stop-color': m.primary }, grad);
      el('stop', { offset: '100%', 'stop-color': m.dark }, grad);
    }

    // Main board plate
    el('rect', { x: 0, y: 0, width: 1100, height: 1100, rx: 32, fill: 'url(#boardBg)' }, svg);

    // Subtle decorative frame line
    el(
      'rect',
      {
        x: 16,
        y: 16,
        width: 1068,
        height: 1068,
        rx: 24,
        fill: 'none',
        stroke: 'rgba(15, 23, 42, 0.08)',
        'stroke-width': 3,
      },
      svg
    );

    // 4 Corner Base Cards (4x4 corners)
    const baseBoxes = {
      red: { x: 34, y: 34, labelY: 78 },
      blue: { x: 716, y: 34, labelY: 78 },
      green: { x: 716, y: 716, labelY: 1044 },
      yellow: { x: 34, y: 716, labelY: 1044 },
    };

    for (const color of COLORS) {
      const meta = COLOR_META[color];
      const b = baseBoxes[color];
      const g = el('g', { class: `base-card base-${color}` }, svg);
      this.baseCards[color] = g;

      el(
        'rect',
        {
          x: b.x,
          y: b.y,
          width: 350,
          height: 350,
          rx: 34,
          fill: meta.light,
          stroke: meta.primary,
          'stroke-width': 5,
          filter: 'url(#tileShadow)',
        },
        g
      );

      // Corner player nameplate text
      const nameText = el(
        'text',
        {
          x: b.x + 175,
          y: b.labelY,
          'text-anchor': 'middle',
          fill: meta.dark,
          'font-size': '26',
          'font-weight': '800',
          'font-family': 'Space Grotesk, sans-serif',
          'letter-spacing': '0.03em',
        },
        g
      );
      nameText.textContent = meta.name;
      this.baseNameTexts[color] = nameText;

      // 4 circular pawn docks inside base
      for (const [r, c] of BASE_COORDS[color]) {
        const pt = gridCenter(r, c);
        el(
          'circle',
          {
            cx: pt.x,
            cy: pt.y,
            r: 40,
            fill: '#ffffff',
            stroke: meta.primary,
            'stroke-width': 4,
            'stroke-opacity': 0.55,
          },
          g
        );
        el(
          'circle',
          {
            cx: pt.x,
            cy: pt.y,
            r: 26,
            fill: meta.light,
            opacity: 0.65,
          },
          g
        );
      }
    }

    // Connecting subtle track path line behind tiles
    const trackPathD =
      TRACK_COORDS.map(([r, c], idx) => {
        const pt = gridCenter(r, c);
        return `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`;
      }).join(' ') + ' Z';
    el(
      'path',
      {
        d: trackPathD,
        fill: 'none',
        stroke: 'rgba(15, 23, 42, 0.09)',
        'stroke-width': 18,
        'stroke-linejoin': 'round',
      },
      svg
    );

    // Render 40 Track Tiles
    const startMap = { 0: 'red', 10: 'blue', 20: 'green', 30: 'yellow' };
    const startArrowRot = { 0: 0, 10: 90, 20: 180, 30: 270 };

    TRACK_COORDS.forEach(([r, c], idx) => {
      const pt = gridCenter(r, c);
      const startColor = startMap[idx];
      const meta = startColor ? COLOR_META[startColor] : null;

      // Tile circle/rounded square
      el(
        'rect',
        {
          x: pt.x - 41,
          y: pt.y - 41,
          width: 82,
          height: 82,
          rx: 22,
          fill: meta ? meta.primary : '#ffffff',
          stroke: meta ? meta.dark : '#d6cfc2',
          'stroke-width': meta ? 4 : 3,
          filter: 'url(#tileShadow)',
        },
        svg
      );

      // Inner ring for classic tactile feel
      el(
        'circle',
        {
          cx: pt.x,
          cy: pt.y,
          r: 28,
          fill: 'none',
          stroke: meta ? 'rgba(255,255,255,0.4)' : 'rgba(15, 23, 42, 0.06)',
          'stroke-width': 2.5,
        },
        svg
      );

      // Start tile directional arrow
      if (startColor) {
        const rot = startArrowRot[idx];
        el(
          'path',
          {
            d: 'M -12 -10 L 14 0 L -12 10 L -6 0 Z',
            fill: '#ffffff',
            opacity: 0.92,
            transform: `translate(${pt.x}, ${pt.y}) rotate(${rot})`,
          },
          svg
        );
      }
    });

    // Safe Squares Layer (toggled dynamically based on options.safeSquares)
    this.safeLayer = el('g', { class: 'safe-squares-layer' }, svg);
    for (const idx of SAFE_TRACK_INDICES) {
      const [r, c] = TRACK_COORDS[idx];
      const pt = gridCenter(r, c);
      const g = el('g', { class: 'safe-tile-badge', transform: `translate(${pt.x}, ${pt.y})` }, this.safeLayer);

      // Soft emerald/gold highlight tile overlay
      el('rect', {
        x: -39,
        y: -39,
        width: 78,
        height: 78,
        rx: 20,
        fill: '#ecfdf5',
        stroke: '#10b981',
        'stroke-width': 4,
      }, g);

      // Shield icon
      el(
        'path',
        {
          d: 'M 0 -22 L 18 -14 L 18 2 C 18 14 9 21 0 25 C -9 21 -18 14 -18 2 L -18 -14 Z',
          fill: '#10b981',
          opacity: 0.22,
          stroke: '#059669',
          'stroke-width': 3.2,
          'stroke-linejoin': 'round',
        },
        g
      );
      // Checkmark / star dot inside shield
      el(
        'path',
        {
          d: 'M -7 0 L -2 6 L 9 -6',
          fill: 'none',
          stroke: '#047857',
          'stroke-width': 3.6,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        g
      );
    }

    // 4 Colored Home Columns
    for (const color of COLORS) {
      const meta = COLOR_META[color];
      HOME_COORDS[color].forEach(([r, c], slotIdx) => {
        const pt = gridCenter(r, c);
        el(
          'rect',
          {
            x: pt.x - 39,
            y: pt.y - 39,
            width: 78,
            height: 78,
            rx: 20,
            fill: meta.light,
            stroke: meta.primary,
            'stroke-width': 3.5,
          },
          svg
        );
        const num = el(
          'text',
          {
            x: pt.x,
            y: pt.y + 8,
            'text-anchor': 'middle',
            fill: meta.dark,
            opacity: 0.45,
            'font-size': '26',
            'font-weight': '800',
            'font-family': 'Space Grotesk, sans-serif',
          },
          svg
        );
        num.textContent = String(slotIdx + 1);
      });
    }

    // Center Finish Medallion (5,5)
    const center = gridCenter(5, 5);
    const med = el('g', { transform: `translate(${center.x}, ${center.y})` }, svg);
    el('circle', { r: 44, fill: '#0f172a', stroke: '#f59e0b', 'stroke-width': 5 }, med);
    // 4 tiny colored petals
    const petals = [
      { c: COLOR_META.red.primary, a: 180 },
      { c: COLOR_META.blue.primary, a: 270 },
      { c: COLOR_META.green.primary, a: 0 },
      { c: COLOR_META.yellow.primary, a: 90 },
    ];
    petals.forEach(({ c, a }) => {
      el('circle', { cx: 24, cy: 0, r: 7, fill: c, transform: `rotate(${a})` }, med);
    });
    const crown = el(
      'text',
      {
        x: 0,
        y: 10,
        'text-anchor': 'middle',
        'font-size': '30',
      },
      med
    );
    crown.textContent = '👑';

    // Dynamic Layers (order matters: preview -> pawns -> effects)
    this.previewLayer = el('g', { class: 'preview-layer' }, svg);
    this.pawnsLayer = el('g', { class: 'pawns-layer' }, svg);
    this.effectsLayer = el('g', { class: 'effects-layer' }, svg);

    this.mountEl.appendChild(svg);
  }

  /**
   * Ensures SVG pawn nodes exist for active players in state, removing unused colors.
   */
  _syncPawnNodes(state) {
    const activeColors = new Set(state.players.map((p) => p.color));

    // Remove pawns of inactive colors
    for (const [key, entry] of this.pawnNodes.entries()) {
      if (!activeColors.has(entry.color)) {
        entry.group.remove();
        this.pawnNodes.delete(key);
      }
    }

    // Create missing pawns
    for (const player of state.players) {
      for (let i = 0; i < player.pawns.length; i++) {
        const key = `${player.color}_${i}`;
        if (!this.pawnNodes.has(key)) {
          const entry = this._createPawnNode(player.color, i);
          this.pawnNodes.set(key, entry);
        }
      }
    }
  }

  _createPawnNode(color, pawnIndex) {
    const meta = COLOR_META[color];
    const group = el('g', { class: 'pawn-group', 'data-color': color, 'data-index': pawnIndex }, this.pawnsLayer);

    // Selection halo ring (shown when playable)
    const ring = el(
      'circle',
      {
        class: 'pawn-ring',
        cx: 0,
        cy: 0,
        r: 36,
        fill: meta.glow,
        stroke: '#ffffff',
        'stroke-width': 4,
        opacity: 0,
      },
      group
    );

    // Ground shadow
    const shadow = el(
      'ellipse',
      {
        class: 'pawn-shadow',
        cx: 0,
        cy: 22,
        rx: 24,
        ry: 10,
        fill: 'rgba(15, 23, 42, 0.3)',
      },
      group
    );

    // Animated inner pawn body (so vertical hop doesn't conflict with group x/y)
    const body = el('g', { class: 'pawn-body' }, group);

    // Sculpted pawn base + torso
    el(
      'path',
      {
        d: 'M -22 20 C -22 4 -12 -4 -10 -12 L 10 -12 C 12 -4 22 4 22 20 C 22 25 -22 25 -22 20 Z',
        fill: `url(#pawnGrad_${color})`,
        stroke: meta.dark,
        'stroke-width': 3,
        'stroke-linejoin': 'round',
      },
      body
    );

    // Rim highlight on collar
    el('ellipse', { cx: 0, cy: 19, rx: 17, ry: 4.5, fill: 'rgba(255,255,255,0.28)' }, body);

    // Pawn spherical head
    el(
      'circle',
      {
        cx: 0,
        cy: -18,
        r: 15,
        fill: `url(#pawnGrad_${color})`,
        stroke: meta.dark,
        'stroke-width': 3,
      },
      body
    );

    // Crisp glossy specular dot on head
    el('circle', { cx: -5, cy: -23, r: 4.5, fill: '#ffffff', opacity: 0.65 }, body);

    // Invisible generous hit area for easy mobile tapping
    el('circle', { cx: 0, cy: 0, r: 44, fill: 'transparent' }, group);

    const key = `${color}_${pawnIndex}`;
    group.addEventListener('click', () => {
      if (this.currentValidMoves.has(key) && !this.isAnimating) {
        this.clearPreview();
        this.onPawnClick?.(pawnIndex);
      }
    });

    group.addEventListener('mouseenter', () => {
      const move = this.currentValidMoves.get(key);
      if (move && !this.isAnimating) {
        this._showMovePreview(color, pawnIndex, move);
      }
    });

    group.addEventListener('mouseleave', () => {
      this.clearPreview();
    });

    return { color, pawnIndex, group, body, shadow, ring };
  }

  /**
   * Computes exact SVG coordinates (including multi-pawn micro-offsets on shared safe tiles).
   */
  _computeAllPawnLayouts(state) {
    const tileBuckets = new Map(); // `track_${idx}` -> array of { key, color, pawnIndex, progress }
    const layouts = new Map();

    for (const player of state.players) {
      player.pawns.forEach((progress, pawnIndex) => {
        const key = `${player.color}_${pawnIndex}`;
        const [r, c] = getPawnGridCoord(player.color, pawnIndex, progress);
        const center = gridCenter(r, c);

        if (progress >= 0 && progress < 40) {
          const trackIdx = getTrackIndex(player.color, progress);
          const bucketKey = `t_${trackIdx}`;
          if (!tileBuckets.has(bucketKey)) tileBuckets.set(bucketKey, []);
          tileBuckets.get(bucketKey).push({ key, center });
        } else {
          layouts.set(key, { x: center.x, y: center.y, scale: 1 });
        }
      });
    }

    for (const items of tileBuckets.values()) {
      if (items.length === 1) {
        layouts.set(items[0].key, { x: items[0].center.x, y: items[0].center.y, scale: 1 });
      } else {
        const offsets = MULTI_OFFSETS[Math.min(items.length, 4) - 1];
        items.forEach((item, idx) => {
          const off = offsets[idx] || { dx: 0, dy: 0, scale: 0.72 };
          layouts.set(item.key, {
            x: item.center.x + off.dx,
            y: item.center.y + off.dy,
            scale: off.scale,
          });
        });
      }
    }

    return layouts;
  }

  /**
   * Updates board metadata, safe squares visibility, and snaps/glides pawns to current state.
   */
  renderState(state, { animatePositions = false } = {}) {
    // Update safe squares visibility
    const showSafe = Boolean(state.options.safeSquares);
    gsap.to(this.safeLayer, {
      opacity: showSafe ? 1 : 0,
      duration: 0.35,
      ease: 'power2.out',
    });

    // Update corner player labels & dim unused bases
    const colorToPlayer = new Map(state.players.map((p) => [p.color, p]));
    for (const color of COLORS) {
      const p = colorToPlayer.get(color);
      const label = this.baseNameTexts[color];
      const card = this.baseCards[color];
      if (p) {
        label.textContent = p.name;
        card.setAttribute('opacity', '1');
      } else {
        label.textContent = COLOR_META[color].name;
        card.setAttribute('opacity', '0.45');
      }
    }

    this._syncPawnNodes(state);
    const layouts = this._computeAllPawnLayouts(state);

    for (const [key, layout] of layouts.entries()) {
      const entry = this.pawnNodes.get(key);
      if (!entry) continue;
      if (animatePositions) {
        gsap.to(entry.group, {
          x: layout.x,
          y: layout.y,
          scale: layout.scale,
          duration: 0.32,
          ease: 'power2.out',
        });
      } else {
        gsap.set(entry.group, { x: layout.x, y: layout.y, scale: layout.scale });
      }
      gsap.set(entry.body, { y: 0, scale: 1 });
      gsap.set(entry.shadow, { scale: 1, opacity: 1 });
    }
  }

  /**
   * Highlights playable pawns with pulsing GSAP selection rings.
   */
  setPlayableMoves(color, validMoves = []) {
    this._clearPulses();
    this.clearPreview();
    this.currentValidMoves.clear();

    for (const entry of this.pawnNodes.values()) {
      entry.group.classList.remove('playable');
      gsap.set(entry.ring, { opacity: 0, scale: 1 });
    }

    if (!color || !validMoves.length) return;

    for (const move of validMoves) {
      const key = `${color}_${move.pawnIndex}`;
      const entry = this.pawnNodes.get(key);
      if (!entry) continue;
      this.currentValidMoves.set(key, move);
      entry.group.classList.add('playable');
      // Bring playable pawn to top of SVG z-order
      this.pawnsLayer.appendChild(entry.group);

      const tw = gsap.fromTo(
        entry.ring,
        { opacity: 0.9, scale: 0.92 },
        {
          opacity: 0.35,
          scale: 1.25,
          duration: 0.72,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut',
        }
      );
      this.pulseTweens.push(tw);

      const bounceTw = gsap.to(entry.body, {
        y: -7,
        duration: 0.55,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      });
      this.pulseTweens.push(bounceTw);
    }
  }

  _clearPulses() {
    for (const tw of this.pulseTweens) {
      tw.kill();
    }
    this.pulseTweens = [];
    for (const entry of this.pawnNodes.values()) {
      gsap.set(entry.body, { y: 0 });
    }
  }

  _showMovePreview(color, pawnIndex, move) {
    this.clearPreview();
    const [r, c] = getPawnGridCoord(color, pawnIndex, move.toProgress);
    const pt = gridCenter(r, c);
    const meta = COLOR_META[color];

    const g = el('g', {}, this.previewLayer);
    gsap.set(g, { x: pt.x, y: pt.y });
    const ring = el(
      'circle',
      {
        r: 36,
        fill: move.captures.length ? 'rgba(239, 68, 68, 0.25)' : meta.glow,
        stroke: move.captures.length ? '#ef4444' : meta.primary,
        'stroke-width': 4.5,
        'stroke-dasharray': '10 6',
      },
      g
    );

    gsap.to(ring, { rotation: 360, duration: 4, repeat: -1, ease: 'none', svgOrigin: '0 0' });

    if (move.captures.length || move.isSafeLanding || move.isHomeEntry) {
      const badge = el(
        'text',
        {
          x: 0,
          y: 10,
          'text-anchor': 'middle',
          'font-size': '28',
        },
        g
      );
      badge.textContent = move.captures.length ? '💥' : move.isHomeEntry ? '🏠' : '🛡️';
    }
  }

  clearPreview() {
    this.previewLayer.innerHTML = '';
  }

  /**
   * Animates a pawn hopping step-by-step along its path, plus any capture / home / safe effects!
   */
  async animateMoveEvent(event, finalState) {
    this._clearPulses();
    this.clearPreview();
    this.isAnimating = true;

    try {
      const key = `${event.color}_${event.pawnIndex}`;
      const entry = this.pawnNodes.get(key);
      if (!entry) {
        this.renderState(finalState);
        return;
      }

      // Bring moving pawn above all others
      this.pawnsLayer.appendChild(entry.group);

      const steps = getMovePathCoords(event.color, event.pawnIndex, event.fromProgress, event.toProgress);
      const tl = gsap.timeline();

      steps.forEach(([r, c], idx) => {
        const pt = gridCenter(r, c);
        const hopDur = event.isSpawn ? 0.36 : 0.19;
        const startTime = idx * hopDur;

        tl.call(() => sound.playHop(idx), null, startTime);

        tl.to(
          entry.group,
          {
            x: pt.x,
            y: pt.y,
            scale: 1,
            duration: hopDur,
            ease: 'power1.inOut',
          },
          startTime
        );

        // Parabolic vertical hop on body + shadow squash
        tl.to(
          entry.body,
          {
            y: event.isSpawn ? -44 : -28,
            scale: 1.12,
            duration: hopDur * 0.5,
            ease: 'power2.out',
          },
          startTime
        ).to(
          entry.body,
          {
            y: 0,
            scale: 1,
            duration: hopDur * 0.5,
            ease: 'power2.in',
          },
          startTime + hopDur * 0.5
        );

        tl.to(
          entry.shadow,
          {
            scale: 0.65,
            opacity: 0.18,
            duration: hopDur * 0.5,
            ease: 'power2.out',
          },
          startTime
        ).to(
          entry.shadow,
          {
            scale: 1,
            opacity: 0.3,
            duration: hopDur * 0.5,
            ease: 'power2.in',
          },
          startTime + hopDur * 0.5
        );
      });

      await new Promise((resolve) => tl.eventCallback('onComplete', resolve));

      const destCoord = steps[steps.length - 1];
      const destPt = gridCenter(destCoord[0], destCoord[1]);

      // Handle capture dramatic animation!
      if (event.captures && event.captures.length > 0) {
        sound.playCapture();
        this._spawnShockwave(destPt.x, destPt.y, '#ef4444');
        this._spawnCallout(destPt.x, destPt.y - 36, '💥 ZBICIE!', '#ef4444');
        this._shakeBoard();

        const capPromises = event.captures.map((cap) => {
          const capKey = `${cap.color}_${cap.pawnIndex}`;
          const capEntry = this.pawnNodes.get(capKey);
          if (!capEntry) return Promise.resolve();
          this.pawnsLayer.appendChild(capEntry.group);
          const [br, bc] = BASE_COORDS[cap.color][cap.pawnIndex];
          const basePt = gridCenter(br, bc);

          return new Promise((resolve) => {
            const capTl = gsap.timeline({ onComplete: resolve });
            capTl
              .to(capEntry.group, {
                x: basePt.x,
                y: basePt.y,
                scale: 1,
                duration: 0.55,
                ease: 'power2.inOut',
              })
              .to(
                capEntry.body,
                {
                  y: -65,
                  rotation: 360,
                  duration: 0.27,
                  ease: 'power2.out',
                  transformOrigin: '50% 50%',
                },
                0
              )
              .to(
                capEntry.body,
                {
                  y: 0,
                  rotation: 720,
                  duration: 0.28,
                  ease: 'bounce.out',
                  transformOrigin: '50% 50%',
                },
                0.27
              )
              .set(capEntry.body, { rotation: 0 });
          });
        });

        await Promise.all(capPromises);
      } else if (event.isHomeEntry) {
        sound.playHomeEntry();
        this._spawnShockwave(destPt.x, destPt.y, '#f59e0b');
        this._spawnCallout(destPt.x, destPt.y - 36, '🏠 W DOMKU!', '#f59e0b');
      } else if (event.isSafeLanding) {
        sound.playSafeLanding();
        this._spawnShockwave(destPt.x, destPt.y, '#10b981');
        this._spawnCallout(destPt.x, destPt.y - 34, '🛡️ BEZPIECZNE', '#10b981');
      }

      // Smoothly settle final multi-pawn offsets (e.g., on shared safe squares)
      this.renderState(finalState, { animatePositions: true });
    } finally {
      this.isAnimating = false;
    }
  }

  _shakeBoard() {
    gsap.fromTo(
      this.svg,
      { x: -6 },
      { x: 0, duration: 0.35, ease: 'elastic.out(1, 0.22)' }
    );
  }

  _spawnShockwave(x, y, color) {
    const circle = el(
      'circle',
      {
        cx: x,
        cy: y,
        r: 16,
        fill: 'none',
        stroke: color,
        'stroke-width': 8,
        opacity: 0.95,
      },
      this.effectsLayer
    );

    gsap.to(circle, {
      attr: { r: 86, 'stroke-width': 1 },
      opacity: 0,
      duration: 0.55,
      ease: 'power2.out',
      onComplete: () => circle.remove(),
    });
  }

  _spawnCallout(x, y, label, bgColor) {
    const clampedX = Math.max(120, Math.min(980, x));
    const clampedY = Math.max(70, Math.min(1020, y));

    const g = el('g', {}, this.effectsLayer);
    gsap.set(g, { x: clampedX, y: clampedY, transformOrigin: '50% 50%' });
    el(
      'rect',
      {
        x: -102,
        y: -26,
        width: 204,
        height: 44,
        rx: 22,
        fill: bgColor,
        stroke: '#ffffff',
        'stroke-width': 3,
      },
      g
    );
    const txt = el(
      'text',
      {
        x: 0,
        y: 5,
        'text-anchor': 'middle',
        fill: '#ffffff',
        'font-size': '22',
        'font-weight': '800',
        'font-family': 'Space Grotesk, sans-serif',
      },
      g
    );
    txt.textContent = label;

    gsap.fromTo(
      g,
      { scale: 0.4, opacity: 0 },
      {
        scale: 1,
        opacity: 1,
        duration: 0.26,
        ease: 'back.out(2)',
        onComplete: () => {
          gsap.to(g, {
            y: clampedY - 52,
            opacity: 0,
            duration: 0.55,
            delay: 0.45,
            ease: 'power2.in',
            onComplete: () => g.remove(),
          });
        },
      }
    );
  }
}
