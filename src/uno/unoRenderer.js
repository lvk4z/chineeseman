/**
 * Tactile UNO Tabletop Renderer with GSAP animations.
 * Renders crisp tabletop UNO cards, animated directional ring, draw/discard stacks,
 * opponent seats (with live stats & clickable Catch +2!), wild color picker,
 * particle/shake FX on +2/+4/UNO!, and a responsive mobile+laptop player hand.
 */

import gsap from 'gsap';
import { UNO_COLOR_META, getActiveUnoPlayer, getPlayableUnoCards, getTopDiscard } from './unoEngine.js';
import { sound } from '../audio/soundEffects.js';

const COLOR_ORDER = { red: 0, blue: 1, green: 2, yellow: 3, wild: 4 };
const VALUE_ORDER = {
  '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9,
  skip: 10, reverse: 11, draw2: 12, wild: 13, wild4: 14,
};

function getCornerSymbol(value) {
  switch (value) {
    case 'skip': return '⊘';
    case 'reverse': return '⇄';
    case 'draw2': return '+2';
    case 'wild': return 'W';
    case 'wild4': return '+4';
    default: return value;
  }
}

function getCenterGraphic(card) {
  switch (card.value) {
    case 'skip':
      return `<svg viewBox="0 0 48 48" class="uno-card-icon" aria-hidden="true">
        <circle cx="24" cy="24" r="16" fill="none" stroke="currentColor" stroke-width="5.5" />
        <line x1="12" y1="36" x2="36" y2="12" stroke="currentColor" stroke-width="5.5" stroke-linecap="round" />
      </svg>`;
    case 'reverse':
      return `<svg viewBox="0 0 48 48" class="uno-card-icon" aria-hidden="true">
        <path d="M12 20h20l-6-6M36 28H16l6 6" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
      </svg>`;
    case 'draw2':
      return `<span class="uno-card-big-num">+2</span>`;
    case 'wild':
      return `<div class="uno-wild-quad" aria-hidden="true">
        <i class="q-red"></i><i class="q-blue"></i><i class="q-yellow"></i><i class="q-green"></i>
      </div>`;
    case 'wild4':
      return `<div class="uno-wild4-center" aria-hidden="true">
        <div class="uno-wild-quad small"><i class="q-red"></i><i class="q-blue"></i><i class="q-yellow"></i><i class="q-green"></i></div>
        <span class="uno-wild4-txt">+4</span>
      </div>`;
    default:
      return `<span class="uno-card-big-num">${card.value}</span>`;
  }
}

/**
 * Builds a single tactile UNO card DOM element.
 */
export function buildUnoCardEl(card, { playable = false, dimmed = false, isButton = false } = {}) {
  const el = document.createElement(isButton ? 'button' : 'div');
  if (isButton) el.type = 'button';
  el.className = `uno-card uno-c-${card.color}${playable ? ' playable' : ''}${dimmed ? ' dimmed' : ''}`;
  el.dataset.cardId = card.id;

  const corner = getCornerSymbol(card.value);
  el.innerHTML = `
    <span class="uno-card-inner">
      <span class="uno-corner tl">${corner}</span>
      <span class="uno-oval">
        <span class="uno-center">${getCenterGraphic(card)}</span>
      </span>
      <span class="uno-corner br">${corner}</span>
    </span>
  `;
  return el;
}

export class UnoTableRenderer {
  constructor(els, callbacks) {
    this.els = els;
    this.cb = callbacks;
    this.sortHand = true;
    this.pendingWildCardId = null;
    this._bindStaticControls();
  }

  _bindStaticControls() {
    this.els.drawPileBtn.addEventListener('click', () => {
      this.cb.onDraw?.();
    });

    this.els.callUnoBtn.addEventListener('click', () => {
      this.cb.onCallUno?.();
    });

    this.els.passBtn.addEventListener('click', () => {
      this.cb.onPass?.();
    });

    this.els.sortHandBtn.addEventListener('click', () => {
      this.sortHand = !this.sortHand;
      this.els.sortHandBtn.classList.toggle('active', this.sortHand);
      if (this._lastState) {
        this.render(this._lastState, this._lastMyId, this._lastCanAct);
      }
    });

    this.els.wildPickerModal.querySelectorAll('.wild-color-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const col = btn.dataset.color;
        const cardId = this.pendingWildCardId;
        this.closeWildPicker();
        if (cardId && col) {
          this.cb.onPlayCard?.(cardId, col);
        }
      });
    });

    this.els.wildPickerCancelBtn.addEventListener('click', () => {
      this.closeWildPicker();
    });
  }

  openWildPicker(cardId) {
    this.pendingWildCardId = cardId;
    this.els.wildPickerModal.classList.remove('hidden');
    const card = this.els.wildPickerModal.querySelector('.modal-card');
    if (card) {
      gsap.fromTo(card, { scale: 0.88, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.2, ease: 'back.out(1.8)' });
    }
  }

  closeWildPicker() {
    this.pendingWildCardId = null;
    this.els.wildPickerModal.classList.add('hidden');
  }

  render(state, myId, canAct) {
    this._lastState = state;
    this._lastMyId = myId;
    this._lastCanAct = canAct;

    const active = getActiveUnoPlayer(state);
    const activeMeta = UNO_COLOR_META[state.activeColor] || UNO_COLOR_META.red;
    const me = state.players.find((p) => p.id === myId) || state.players[0];

    // Table active color accent & direction ring
    this.els.tableArena.style.setProperty('--uno-active', activeMeta.primary);
    this.els.tableArena.style.setProperty('--uno-active-glow', activeMeta.glow);
    this.els.dirRing.classList.toggle('ccw', state.direction === -1);
    this.els.dirBadge.textContent = state.direction === 1 ? '↻ Zgodnie z zegarem' : '↺ Odwrotnie';
    this.els.activeColorDot.style.background = activeMeta.primary;
    this.els.activeColorName.textContent = activeMeta.name;

    // Opponents (all players except me, ordered clockwise from my seat)
    this._renderOpponents(state, myId, active);

    // Center Draw Pile
    this.els.deckCountBadge.textContent = String(state.drawPile.length);
    const canDrawNow = canAct && !state.drawnPlayableCardId;
    this.els.drawPileBtn.disabled = !canDrawNow;
    this.els.drawPileBtn.classList.toggle('can-draw', canDrawNow);
    this.els.drawPileBtn.classList.toggle('has-penalty', state.pendingDraw > 0);

    if (state.pendingDraw > 0) {
      this.els.pendingDrawBadge.textContent = `+${state.pendingDraw}`;
      this.els.pendingDrawBadge.classList.remove('hidden');
    } else {
      this.els.pendingDrawBadge.classList.add('hidden');
    }

    // Center Discard Pile (show up to last 3 cards fanned organically)
    this.els.discardStack.innerHTML = '';
    const recent = state.discardPile.slice(-3);
    const rotations = [-8, 6, 0];
    recent.forEach((card, idx) => {
      const cardEl = buildUnoCardEl(card);
      const rot = idx === recent.length - 1 ? 0 : rotations[idx % rotations.length];
      cardEl.style.transform = `rotate(${rot}deg)`;
      cardEl.style.zIndex = String(idx + 1);
      if (idx === recent.length - 1) cardEl.classList.add('top-discard');
      this.els.discardStack.appendChild(cardEl);
    });

    // Prompt & Action Buttons
    const playableCards = canAct && me ? getPlayableUnoCards(state, me.id) : [];
    const playableIds = new Set(playableCards.map((c) => c.id));

    if (state.phase === 'finished') {
      this.els.turnBanner.textContent = 'Partia zakończona!';
    } else if (canAct) {
      if (state.drawnPlayableCardId) {
        this.els.turnBanner.textContent = 'Dobrana karta pasuje! Zagraj ją albo kliknij Pas.';
      } else if (state.pendingDraw > 0) {
        this.els.turnBanner.textContent = playableIds.length
          ? `Kara +${state.pendingDraw}! Dołóż kartę albo dobierz z talii.`
          : `Kara +${state.pendingDraw}! Kliknij talię, żeby dobrać karty.`;
      } else if (playableIds.length > 0) {
        this.els.turnBanner.textContent = 'Twoja tura — zagraj pasującą kartę lub dobierz.';
      } else {
        this.els.turnBanner.textContent = 'Brak pasujących kart — kliknij talię, żeby dobrać.';
      }
    } else {
      this.els.turnBanner.textContent = `Ruch gracza: ${active?.name || '...'}`;
    }

    this.els.turnBanner.classList.toggle('is-mine', canAct);

    // UNO! button (enabled when holding 2 cards un-armed OR 1 card un-safe)
    const canCallUno =
      state.phase === 'playing' &&
      me &&
      ((me.hand.length === 2 && !me.unoArmed && canAct) || (me.hand.length === 1 && !me.unoSafe));
    this.els.callUnoBtn.disabled = !canCallUno;
    this.els.callUnoBtn.classList.toggle('urgent', canCallUno);
    this.els.callUnoBtn.textContent = me?.unoArmed || me?.unoSafe ? '✓ UNO!' : '🔥 UNO!';

    // Pass button
    const showPass = canAct && Boolean(state.drawnPlayableCardId);
    this.els.passBtn.classList.toggle('hidden', !showPass);

    // Sort button state
    this.els.sortHandBtn.classList.toggle('active', this.sortHand);

    // My Hand
    this._renderMyHand(state, me, canAct, playableIds);
  }

  _renderOpponents(state, myId, active) {
    this.els.opponentsRow.innerHTML = '';
    const orderedIds = state.turnOrder.length ? state.turnOrder : state.players.map((p) => p.id);
    const myIdx = orderedIds.indexOf(myId);
    const rotated =
      myIdx >= 0
        ? [...orderedIds.slice(myIdx + 1), ...orderedIds.slice(0, myIdx)]
        : orderedIds.filter((id) => id !== myId);

    for (const pid of rotated) {
      const p = state.players.find((pl) => pl.id === pid);
      if (!p) continue;
      const meta = UNO_COLOR_META[p.color] || UNO_COLOR_META.blue;
      const isTurn = active && active.id === p.id && state.phase === 'playing';
      const isVulnerable = state.phase === 'playing' && state.options.unoPenalty && p.hand.length === 1 && !p.unoSafe;
      const isUnoSafe = p.hand.length === 1 && p.unoSafe;

      const seat = document.createElement('div');
      seat.className = `uno-opponent${isTurn ? ' active-turn' : ''}${isVulnerable ? ' vulnerable' : ''}`;
      seat.style.setProperty('--opp-color', meta.primary);

      const shownBacks = Math.min(p.hand.length, 7);
      const backsHtml = Array.from({ length: shownBacks })
        .map((_, idx) => `<span class="mini-back" style="--i:${idx}"></span>`)
        .join('');

      seat.innerHTML = `
        <div class="opp-head">
          <div class="opp-id">
            <span class="opp-dot" style="background:${meta.primary}"></span>
            <span class="opp-name"></span>
            ${p.isBot ? '<span class="tag bot">BOT</span>' : ''}
            ${!p.connected ? '<span class="tag offline">offline</span>' : ''}
          </div>
          <span class="opp-count ${p.hand.length <= 2 ? 'low' : ''}">${p.hand.length} ${p.hand.length === 1 ? 'karta' : p.hand.length <= 4 ? 'karty' : 'kart'}</span>
        </div>
        <div class="opp-fan-row">
          <div class="opp-mini-fan">${backsHtml}</div>
          <div class="opp-badges">
            ${isUnoSafe ? '<span class="uno-safe-pill">🔥 UNO!</span>' : ''}
          </div>
        </div>
        <div class="opp-stats">
          <span>🃏 ${p.stats?.cardsPlayed || 0}</span>
          <span>📥 ${p.stats?.cardsDrawn || 0}</span>
          <span>⚡ ${p.stats?.actionsPlayed || 0}</span>
        </div>
      `;

      seat.querySelector('.opp-name').textContent = p.name;

      if (isVulnerable) {
        const catchBtn = document.createElement('button');
        catchBtn.type = 'button';
        catchBtn.className = 'catch-uno-btn';
        catchBtn.textContent = '😈 ZŁAP +2!';
        catchBtn.addEventListener('click', () => this.cb.onCatchUno?.(p.id));
        seat.querySelector('.opp-badges').appendChild(catchBtn);
      }

      this.els.opponentsRow.appendChild(seat);
    }
  }

  _renderMyHand(state, me, canAct, playableIds) {
    this.els.myHandRow.innerHTML = '';
    if (!me) return;

    this.els.myHandCount.textContent = `${me.hand.length} ${me.hand.length === 1 ? 'karta' : me.hand.length <= 4 ? 'karty' : 'kart'}`;
    this.els.myHandStats.textContent = `Zagrane: ${me.stats?.cardsPlayed || 0} · Dobrane: ${me.stats?.cardsDrawn || 0} · Akcje: ${me.stats?.actionsPlayed || 0}`;

    let cards = [...me.hand];
    if (this.sortHand) {
      cards.sort((a, b) => {
        const cd = (COLOR_ORDER[a.color] ?? 9) - (COLOR_ORDER[b.color] ?? 9);
        if (cd !== 0) return cd;
        return (VALUE_ORDER[a.value] ?? 99) - (VALUE_ORDER[b.value] ?? 99);
      });
    }

    cards.forEach((card) => {
      const isPlayable = canAct && playableIds.has(card.id);
      const isDimmed = canAct && !isPlayable;
      const cardEl = buildUnoCardEl(card, { playable: isPlayable, dimmed: isDimmed, isButton: true });
      cardEl.disabled = !isPlayable;

      if (isPlayable) {
        cardEl.addEventListener('click', () => {
          if (card.color === 'wild') {
            this.openWildPicker(card.id);
          } else {
            this.cb.onPlayCard?.(card.id, null);
          }
        });
      }

      this.els.myHandRow.appendChild(cardEl);
    });
  }

  /**
   * Plays snappy GSAP animation + sound + callouts for each UNO event!
   */
  animateEvent(event) {
    if (!event) return;

    if (event.type === 'UNO_CARD_PLAYED') {
      const topEl = this.els.discardStack.querySelector('.top-discard');
      if (topEl) {
        gsap.fromTo(
          topEl,
          { scale: 1.32, y: -28, rotation: -14, opacity: 0.4 },
          { scale: 1, y: 0, rotation: 0, opacity: 1, duration: 0.28, ease: 'back.out(1.8)' }
        );
      }

      if (event.effect === 'stack4' || event.effect === 'wild4') {
        sound.playUnoPenalty();
        this._shakeTable();
        this._spawnCenterFx(`🌈 +4! (${UNO_COLOR_META[event.chosenColor].name})`, '#1c1917', ['#ef4444', '#3b82f6', '#10b981', '#f59e0b'], true);
      } else if (event.effect === 'stack2' || event.effect === 'draw2') {
        sound.playUnoPenalty();
        this._shakeTable();
        const label = event.pendingDraw > 0 ? `💥 KUMULACJA +${event.pendingDraw}!` : '💥 +2 KARTY!';
        this._spawnCenterFx(label, '#dc2626', ['#ef4444', '#f97316', '#facc15'], true);
      } else if (event.effect === 'skip') {
        sound.playUnoSkip();
        this._spawnCenterFx(`🚫 STOP! ${event.affectedPlayerName || ''}`, '#dc2626', ['#ef4444', '#ffffff'], false);
      } else if (event.effect === 'reverse' || event.effect === 'reverse_skip') {
        sound.playUnoReverse();
        gsap.fromTo(this.els.dirRing, { scale: 0.85 }, { scale: 1, duration: 0.3, ease: 'back.out(2)' });
        this._spawnCenterFx(
          event.effect === 'reverse_skip' ? '🔄 ZMIANA = RUCH!' : '🔄 ZMIANA KIERUNKU!',
          '#2563eb',
          ['#3b82f6', '#38bdf8', '#ffffff'],
          false
        );
      } else if (event.effect === 'wild') {
        sound.playWildColor();
        const colMeta = UNO_COLOR_META[event.chosenColor] || UNO_COLOR_META.red;
        this._spawnCenterFx(`🌈 ${colMeta.name}!`, colMeta.primary, [colMeta.primary, '#ffffff'], false);
      } else {
        sound.playCardPlay();
      }

      if (event.shoutedUno) {
        sound.playUnoShout();
        this._spawnCenterFx(`🔥 ${event.playerName}: UNO!!`, '#dc2626', ['#facc15', '#ef4444', '#ffffff'], true);
      }
      return;
    }

    if (event.type === 'UNO_DREW_CARDS') {
      if (event.wasPenalty) {
        sound.playUnoPenalty();
        this._shakeTable();
        this._spawnCenterFx(`📥 ${event.playerName} +${event.count} kart!`, '#b91c1c', ['#ef4444', '#facc15'], true);
      } else {
        sound.playCardDraw();
      }
      return;
    }

    if (event.type === 'UNO_SHOUTED') {
      sound.playUnoShout();
      this._shakeTable();
      this._spawnCenterFx(`🔥 ${event.playerName}: UNO!!`, '#dc2626', ['#facc15', '#ef4444', '#ffffff'], true);
      return;
    }

    if (event.type === 'UNO_CAUGHT') {
      sound.playUnoPenalty();
      this._shakeTable();
      this._spawnCenterFx(`😈 ZŁAPANY! ${event.targetName} +2!`, '#7e22ce', ['#a855f7', '#ef4444', '#facc15'], true);
    }
  }

  _shakeTable() {
    const target = this.els.tableArena;
    gsap.killTweensOf(target, 'x,y');
    const tl = gsap.timeline();
    [
      { x: -9, y: -5 },
      { x: 9, y: 5 },
      { x: -6, y: 4 },
      { x: 5, y: -3 },
      { x: 0, y: 0 },
    ].forEach((d, i) => {
      tl.to(target, { x: d.x, y: d.y, duration: 0.045 }, i * 0.045);
    });
  }

  _spawnCenterFx(text, bgColor, palette, big = false) {
    const layer = this.els.fxLayer;
    if (!layer) return;

    const pill = document.createElement('div');
    pill.className = `fx-banner-pill${big ? ' fx-banner-big' : ''}`;
    pill.textContent = text;
    pill.style.left = '50%';
    pill.style.top = '50%';
    pill.style.background = bgColor;
    layer.appendChild(pill);

    gsap.fromTo(
      pill,
      { scale: 0.35, opacity: 0, y: 12 },
      {
        scale: big ? 1.12 : 1,
        opacity: 1,
        y: -26,
        duration: 0.22,
        ease: 'back.out(2)',
        onComplete: () => {
          gsap.to(pill, {
            y: -66,
            opacity: 0,
            duration: 0.35,
            delay: big ? 0.72 : 0.45,
            ease: 'power2.in',
            onComplete: () => pill.remove(),
          });
        },
      }
    );

    const count = big ? 18 : 10;
    for (let i = 0; i < count; i++) {
      const p = document.createElement('div');
      p.className = 'fx-particle';
      p.style.left = '50%';
      p.style.top = '50%';
      const sz = big ? 7 + Math.random() * 7 : 5 + Math.random() * 5;
      p.style.width = `${sz}px`;
      p.style.height = `${sz}px`;
      p.style.background = palette[i % palette.length];
      layer.appendChild(p);

      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const dist = (big ? 64 : 36) + Math.random() * (big ? 74 : 36);
      gsap.fromTo(
        p,
        { x: 0, y: 0, scale: 0.4, opacity: 1 },
        {
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist,
          scale: 0.15,
          opacity: 0,
          duration: 0.45 + Math.random() * 0.3,
          ease: 'power2.out',
          onComplete: () => p.remove(),
        }
      );
    }
  }
}
