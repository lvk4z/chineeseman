/**
 * Snappy 3D CSS Cube Dice animated with GSAP (~0.32s fast roll).
 */

import gsap from 'gsap';
import { sound } from '../audio/soundEffects.js';

const FACE_ROTATIONS = {
  1: { x: 0, y: 0 },
  2: { x: 0, y: -90 },
  3: { x: -90, y: 0 },
  4: { x: 90, y: 0 },
  5: { x: 0, y: 90 },
  6: { x: 0, y: 180 },
};

export class Dice3D {
  constructor(cubeEl, sceneEl) {
    this.cubeEl = cubeEl;
    this.sceneEl = sceneEl;
    this.currentX = -16;
    this.currentY = 20;
    this.tl = null;
  }

  /**
   * Fast, snappy 3D tumble (~0.32s total) landing cleanly on `value` (1..6).
   */
  rollTo(value) {
    const target = FACE_ROTATIONS[value] || FACE_ROTATIONS[1];

    const nextX = Math.ceil(this.currentX / 360) * 360 + 360 + target.x;
    const nextY = Math.ceil(this.currentY / 360) * 360 + 360 + target.y;

    this.currentX = nextX;
    this.currentY = nextY;

    if (this.tl) {
      this.tl.kill();
    }

    this.cubeEl.classList.remove('rolled-six');
    sound.playDiceRoll();

    return new Promise((resolve) => {
      const tl = gsap.timeline({
        onComplete: () => {
          if (value === 6) {
            this.cubeEl.classList.add('rolled-six');
            sound.playSixRolled();
            gsap.fromTo(
              this.sceneEl,
              { scale: 1 },
              { scale: 1.12, duration: 0.1, yoyo: true, repeat: 1, ease: 'power2.out' }
            );
          }
          resolve();
        },
      });

      this.tl = tl;

      tl.to(
        this.sceneEl,
        { y: -12, scale: 1.12, duration: 0.14, ease: 'power2.out' },
        0
      )
        .to(
          this.sceneEl,
          { y: 0, scale: 1, duration: 0.18, ease: 'power2.in' },
          0.14
        )
        .to(
          this.cubeEl,
          {
            rotationX: nextX,
            rotationY: nextY,
            duration: 0.32,
            ease: 'power3.out',
          },
          0
        );
    });
  }

  setStatic(value) {
    const target = FACE_ROTATIONS[value] || { x: -16, y: 20 };
    this.currentX = target.x;
    this.currentY = target.y;
    this.cubeEl.classList.toggle('rolled-six', value === 6);
    gsap.set(this.cubeEl, { rotationX: target.x, rotationY: target.y });
    gsap.set(this.sceneEl, { y: 0, scale: 1 });
  }
}
