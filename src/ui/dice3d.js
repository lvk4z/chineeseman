/**
 * 3D CSS Cube Dice animated with GSAP timelines.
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
    this.currentX = -18;
    this.currentY = 22;
    this.spinCount = 0;
    this.tl = null;
  }

  /**
   * Animates a 3D tumble ending cleanly on `value` (1..6).
   * Returns a Promise that resolves when the landing animation completes.
   */
  rollTo(value) {
    const target = FACE_ROTATIONS[value] || FACE_ROTATIONS[1];
    this.spinCount += 1;

    // Guarantee at least 2 full rotations each roll so consecutive identical values still tumble dramatically
    const extraX = 360 * 2;
    const extraY = 360 * 2;
    const nextX = Math.ceil(this.currentX / 360) * 360 + extraX + target.x;
    const nextY = Math.ceil(this.currentY / 360) * 360 + extraY + target.y;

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
              { scale: 1.14, duration: 0.16, yoyo: true, repeat: 1, ease: 'power2.out' }
            );
          }
          resolve();
        },
      });

      this.tl = tl;

      // Lift & scale up during tumble, then land with elastic bounce
      tl.to(
        this.sceneEl,
        {
          y: -18,
          scale: 1.16,
          duration: 0.28,
          ease: 'power2.out',
        },
        0
      )
        .to(
          this.sceneEl,
          {
            y: 0,
            scale: 1,
            duration: 0.34,
            ease: 'bounce.out',
          },
          0.28
        )
        .to(
          this.cubeEl,
          {
            rotationX: nextX,
            rotationY: nextY,
            duration: 0.62,
            ease: 'power3.out',
          },
          0
        );
    });
  }

  setStatic(value) {
    const target = FACE_ROTATIONS[value] || { x: -18, y: 22 };
    this.currentX = target.x;
    this.currentY = target.y;
    this.cubeEl.classList.toggle('rolled-six', value === 6);
    gsap.set(this.cubeEl, { rotationX: target.x, rotationY: target.y });
    gsap.set(this.sceneEl, { y: 0, scale: 1 });
  }
}
