/**
 * GSAP UI Animations: Start Draw Ceremony, Floating Reactions, Toasts, and Victory Confetti.
 */

import gsap from 'gsap';
import { COLORS, COLOR_META } from '../engine/boardConfig.js';
import { sound } from '../audio/soundEffects.js';

/**
 * Plays an animated roulette draw revealing randomized base colors & starting player order.
 */
export function playStartDrawCeremony(drawResult, { overlayEl, slotsEl, bannerEl }) {
  if (!drawResult || !drawResult.assignments?.length) return Promise.resolve();

  return new Promise((resolve) => {
    overlayEl.classList.remove('hidden');
    bannerEl.textContent = 'Tasowanie baz i kolejności...';
    slotsEl.innerHTML = '';

    const rowEls = drawResult.assignments.map((a) => {
      const row = document.createElement('div');
      row.className = 'draw-slot';
      row.innerHTML = `
        <div class="draw-slot-left">
          <span class="draw-order-num">?</span>
          <span class="draw-player-name"></span>
        </div>
        <span class="draw-color-pill">Losowanie...</span>
      `;
      row.querySelector('.draw-player-name').textContent = a.name;
      slotsEl.appendChild(row);
      return { row, data: a };
    });

    gsap.fromTo(
      overlayEl.querySelector('.draw-card'),
      { scale: 0.88, opacity: 0, y: 20 },
      { scale: 1, opacity: 1, y: 0, duration: 0.3, ease: 'back.out(1.6)' }
    );

    // Quick color roulette cycling effect
    let tick = 0;
    const maxTicks = 10;
    const interval = setInterval(() => {
      tick += 1;
      sound.playShuffleTick();
      rowEls.forEach(({ row }, idx) => {
        const fakeColor = COLORS[(tick + idx) % COLORS.length];
        const meta = COLOR_META[fakeColor];
        const pill = row.querySelector('.draw-color-pill');
        pill.textContent = meta.name;
        pill.style.background = meta.primary;
      });

      if (tick >= maxTicks) {
        clearInterval(interval);

        // Reveal final CSPRNG assignments sequentially with pop
        rowEls.forEach(({ row, data }, idx) => {
          const meta = COLOR_META[data.color];
          const pill = row.querySelector('.draw-color-pill');
          const num = row.querySelector('.draw-order-num');

          setTimeout(() => {
            num.textContent = `${data.order}.`;
            num.style.background = meta.primary;
            num.style.color = '#fff';
            pill.textContent = `Baza: ${meta.name}`;
            pill.style.background = meta.primary;
            row.style.borderColor = meta.primary;

            gsap.fromTo(row, { scale: 0.94 }, { scale: 1, duration: 0.25, ease: 'back.out(2)' });
          }, idx * 140);
        });

        setTimeout(() => {
          const starterMeta = COLOR_META[drawResult.starterColor];
          bannerEl.textContent = `🎲 Zaczyna ${drawResult.starterName} (${starterMeta.name})!`;
          sound.playSixRolled();
          gsap.fromTo(bannerEl, { scale: 0.85, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: 'back.out(2)' });
        }, rowEls.length * 140 + 120);

        setTimeout(() => {
          gsap.to(overlayEl.querySelector('.draw-card'), {
            scale: 0.92,
            opacity: 0,
            duration: 0.26,
            onComplete: () => {
              overlayEl.classList.add('hidden');
              gsap.set(overlayEl.querySelector('.draw-card'), { scale: 1, opacity: 1 });
              resolve();
            },
          });
        }, rowEls.length * 140 + 1350);
      }
    }, 85);
  });
}

/**
 * Spawns a floating emoji reaction bubble rising over the board.
 */
export function spawnFloatingReaction(layerEl, { name, emoji }) {
  const bubble = document.createElement('div');
  bubble.className = 'floating-reaction';
  const leftPercent = 18 + Math.random() * 64;
  bubble.style.left = `${leftPercent}%`;

  const em = document.createElement('span');
  em.className = 'emoji';
  em.textContent = emoji;

  const nm = document.createElement('span');
  nm.textContent = name;

  bubble.appendChild(em);
  bubble.appendChild(nm);
  layerEl.appendChild(bubble);

  gsap.fromTo(
    bubble,
    { xPercent: -50, y: 20, scale: 0.5, opacity: 0 },
    {
      y: -180 - Math.random() * 90,
      scale: 1,
      opacity: 1,
      duration: 0.4,
      ease: 'back.out(1.8)',
      onComplete: () => {
        gsap.to(bubble, {
          y: '-=90',
          opacity: 0,
          duration: 1.2,
          ease: 'power1.out',
          onComplete: () => bubble.remove(),
        });
      },
    }
  );
}

/**
 * Shows a GSAP-animated toast notification.
 */
export function showToast(containerEl, message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  containerEl.appendChild(toast);

  gsap.fromTo(
    toast,
    { y: 20, opacity: 0, scale: 0.94 },
    { y: 0, opacity: 1, scale: 1, duration: 0.28, ease: 'back.out(1.6)' }
  );

  setTimeout(() => {
    gsap.to(toast, {
      y: -10,
      opacity: 0,
      duration: 0.25,
      onComplete: () => toast.remove(),
    });
  }, 3200);
}

/**
 * Launches a lightweight 60fps confetti animation on the victory canvas.
 */
export function launchConfetti(canvasEl) {
  const ctx = canvasEl.getContext('2d');
  if (!ctx) return () => {};

  const resize = () => {
    canvasEl.width = window.innerWidth;
    canvasEl.height = window.innerHeight;
  };
  resize();

  const palette = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#38bdf8', '#a855f7', '#ffffff'];
  const pieces = Array.from({ length: 120 }, () => ({
    x: Math.random() * canvasEl.width,
    y: -20 - Math.random() * canvasEl.height * 0.5,
    w: 7 + Math.random() * 7,
    h: 5 + Math.random() * 5,
    vx: (Math.random() - 0.5) * 4,
    vy: 2.5 + Math.random() * 4.2,
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 0.2,
    color: palette[Math.floor(Math.random() * palette.length)],
  }));

  let rafId = null;
  let running = true;

  const loop = () => {
    if (!running) return;
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    let alive = 0;

    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.04;
      p.rot += p.vrot;

      if (p.y < canvasEl.height + 30) {
        alive += 1;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
    }

    if (alive > 0) {
      rafId = requestAnimationFrame(loop);
    }
  };

  rafId = requestAnimationFrame(loop);

  return () => {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
  };
}
