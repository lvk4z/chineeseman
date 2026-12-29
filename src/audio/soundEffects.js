/**
 * Crisp synthesized tabletop sound effects using Web Audio API.
 * Zero external asset dependencies, works offline & on GitHub Pages.
 */

class SoundManager {
  constructor() {
    this.ctx = null;
    this.muted = this._loadMuted();
  }

  _loadMuted() {
    try {
      return localStorage.getItem('chinczyk_muted') === '1';
    } catch {
      return false;
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    try {
      localStorage.setItem('chinczyk_muted', this.muted ? '1' : '0');
    } catch {
      // ignore
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  _ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _tone({ freq = 440, endFreq = null, type = 'sine', duration = 0.12, gain = 0.12, delay = 0 }) {
    const ctx = this._ensureCtx();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playDiceRoll() {
    const times = [0, 0.055, 0.12, 0.21];
    const freqs = [260, 320, 290, 220];
    times.forEach((t, i) => {
      this._tone({
        freq: freqs[i],
        endFreq: freqs[i] * 0.7,
        type: 'triangle',
        duration: 0.04,
        gain: 0.085,
        delay: t,
      });
    });
  }

  playSixRolled() {
    this._tone({ freq: 523.25, type: 'sine', duration: 0.14, gain: 0.11, delay: 0 });
    this._tone({ freq: 659.25, type: 'sine', duration: 0.14, gain: 0.11, delay: 0.08 });
    this._tone({ freq: 783.99, type: 'triangle', duration: 0.24, gain: 0.12, delay: 0.16 });
  }

  playHop(stepIndex = 0) {
    const base = 340 + stepIndex * 36;
    this._tone({
      freq: base,
      endFreq: base * 1.18,
      type: 'sine',
      duration: 0.065,
      gain: 0.085,
    });
  }

  playCapture() {
    this._tone({ freq: 380, endFreq: 120, type: 'sawtooth', duration: 0.16, gain: 0.1, delay: 0 });
    // Quick celebratory stadium horn / whistle pop
    this._tone({ freq: 587.33, type: 'triangle', duration: 0.11, gain: 0.09, delay: 0.12 });
    this._tone({ freq: 880, type: 'triangle', duration: 0.18, gain: 0.1, delay: 0.22 });
  }

  playSafeLanding() {
    this._tone({ freq: 587.33, type: 'sine', duration: 0.14, gain: 0.09, delay: 0 });
    this._tone({ freq: 880, type: 'sine', duration: 0.22, gain: 0.09, delay: 0.07 });
  }

  playHomeEntry() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this._tone({ freq: f, type: 'triangle', duration: 0.18, gain: 0.11, delay: i * 0.065 });
    });
  }

  playYourTurn() {
    this._tone({ freq: 660, type: 'sine', duration: 0.1, gain: 0.07, delay: 0 });
    this._tone({ freq: 880, type: 'sine', duration: 0.14, gain: 0.07, delay: 0.09 });
  }

  playShuffleTick() {
    this._tone({ freq: 480, endFreq: 320, type: 'triangle', duration: 0.035, gain: 0.06 });
  }

  playVictory() {
    const melody = [
      { f: 523.25, d: 0 },
      { f: 659.25, d: 0.11 },
      { f: 783.99, d: 0.22 },
      { f: 1046.5, d: 0.34 },
      { f: 783.99, d: 0.48 },
      { f: 1046.5, d: 0.6 },
    ];
    melody.forEach((n, idx) => {
      this._tone({
        freq: n.f,
        type: 'triangle',
        duration: idx === melody.length - 1 ? 0.45 : 0.14,
        gain: 0.13,
        delay: n.d,
      });
    });
  }
}

export const sound = new SoundManager();
