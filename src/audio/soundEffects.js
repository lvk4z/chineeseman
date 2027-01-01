/**
 * Synthesized tabletop sound effects & cozy procedural background music using Web Audio API.
 * Features:
 * - Zero external asset dependencies (works offline & on GitHub Pages)
 * - Punchy multi-layered capture SFX (sub-bass impact + explosion noise + slide knockback + fanfare)
 * - Special Adventure map SFX (Turbo boost, Portal warp, Golden Bonus tile)
 * - Toggleable cozy background music loop with map-aware themes ('classic' lo-fi marimba & 'adventure' tropical kalimba)
 */

class SoundManager {
  constructor() {
    this.ctx = null;
    this.muted = this._loadBool('chinczyk_muted', false);
    this.musicEnabled = this._loadBool('chinczyk_music', false);
    this.musicVolume = 0.28;
    this.musicTheme = 'classic'; // 'classic' | 'adventure'

    this._musicMaster = null;
    this._musicTimer = null;
    this._musicStep = 0;
    this._noiseBuffer = null;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          this._stopMusicLoop();
        } else if (this.musicEnabled && !this.muted) {
          this._startMusicLoop();
        }
      });

      // Auto-unlock Web Audio on first user gesture if music is enabled
      const unlock = () => {
        if (this.musicEnabled && !this.muted) {
          this._ensureCtx(true);
          this._startMusicLoop();
        }
      };
      document.addEventListener('pointerdown', unlock, { passive: true });
      document.addEventListener('keydown', unlock, { passive: true });
    }
  }

  _loadBool(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v === '1';
    } catch {
      return fallback;
    }
  }

  _saveBool(key, val) {
    try {
      localStorage.setItem(key, val ? '1' : '0');
    } catch {
      // ignore
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this._saveBool('chinczyk_muted', this.muted);
    if (this.muted) {
      this._stopMusicLoop();
    } else if (this.musicEnabled) {
      this._startMusicLoop();
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = Boolean(enabled);
    this._saveBool('chinczyk_music', this.musicEnabled);
    if (this.musicEnabled) {
      // If user explicitly turns on music while SFX are muted, unmute audio context for music
      if (this.muted) {
        this.muted = false;
        this._saveBool('chinczyk_muted', false);
      }
      this._ensureCtx(true);
      this._startMusicLoop();
    } else {
      this._stopMusicLoop();
    }
  }

  toggleMusic() {
    this.setMusicEnabled(!this.musicEnabled);
    return this.musicEnabled;
  }

  setMusicTheme(theme) {
    const next = theme === 'adventure' ? 'adventure' : 'classic';
    if (this.musicTheme === next) return;
    this.musicTheme = next;
    if (this._musicTimer) {
      this._stopMusicLoop();
      this._startMusicLoop();
    }
  }

  _ensureCtx(forceForMusic = false) {
    if (this.muted && !forceForMusic) return null;
    if (typeof window === 'undefined') return null;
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

  _getNoiseBuffer(ctx) {
    if (this._noiseBuffer && this._noiseBuffer.sampleRate === ctx.sampleRate) {
      return this._noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this._noiseBuffer = buffer;
    return buffer;
  }

  _tone({
    freq = 440,
    endFreq = null,
    type = 'sine',
    duration = 0.12,
    gain = 0.12,
    delay = 0,
    dest = null,
    attack = 0.01,
  }) {
    const ctx = this._ensureCtx(Boolean(dest));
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
    g.gain.linearRampToValueAtTime(gain, now + Math.min(attack, duration * 0.4));
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(g);
    g.connect(dest || ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  _noiseBurst({ duration = 0.22, gain = 0.16, delay = 0, filterFreq = 900, filterEndFreq = 220, q = 1.2 }) {
    const ctx = this._ensureCtx();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this._getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(q, now);
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, filterEndFreq), now + duration);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.03);
  }

  // ==================== BACKGROUND MUSIC ENGINE ====================

  _ensureMusicBus(ctx) {
    if (this._musicMaster) return this._musicMaster;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1750;
    filter.Q.value = 0.6;

    const gain = ctx.createGain();
    gain.gain.value = this.musicVolume;

    filter.connect(gain);
    gain.connect(ctx.destination);
    this._musicMaster = { input: filter, gain };
    return this._musicMaster;
  }

  _startMusicLoop() {
    if (this._musicTimer || !this.musicEnabled || this.muted) return;
    const ctx = this._ensureCtx(true);
    if (!ctx) return;

    const stepMs = this.musicTheme === 'adventure' ? 265 : 295; // ~113 BPM vs ~101 BPM eighth notes
    this._tickMusic();
    this._musicTimer = setInterval(() => this._tickMusic(), stepMs);
  }

  _stopMusicLoop() {
    if (this._musicTimer) {
      clearInterval(this._musicTimer);
      this._musicTimer = null;
    }
  }

  _tickMusic() {
    if (!this.musicEnabled || this.muted) {
      this._stopMusicLoop();
      return;
    }
    const ctx = this._ensureCtx(true);
    if (!ctx || ctx.state !== 'running') return;

    const bus = this._ensureMusicBus(ctx);
    const step = this._musicStep % 32;
    this._musicStep = (this._musicStep + 1) % 32;

    if (this.musicTheme === 'adventure') {
      this._playAdventureMusicStep(step, bus.input);
    } else {
      this._playClassicMusicStep(step, bus.input);
    }
  }

  _playClassicMusicStep(step, dest) {
    // Cozy tabletop Rhodes chords + marimba melody (Cmaj7 -> Am7 -> Fmaj7 -> G6)
    const chords = [
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 392.0],  // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 329.63], // G6
    ];
    const bass = [130.81, 110.0, 87.31, 98.0];
    const melody = [
      523.25, 0, 659.25, 587.33, 523.25, 0, 392.0, 0,
      440.0, 0, 523.25, 659.25, 587.33, 0, 523.25, 0,
      349.23, 0, 440.0, 523.25, 659.25, 0, 587.33, 523.25,
      392.0, 0, 493.88, 587.33, 523.25, 0, 0, 0,
    ];

    const bar = Math.floor(step / 8);
    const beat = step % 8;

    // Warm Rhodes pad on bar start
    if (beat === 0) {
      chords[bar].forEach((freq) => {
        this._tone({
          freq,
          type: 'sine',
          duration: 1.85,
          gain: 0.042,
          attack: 0.09,
          dest,
        });
      });
    }

    // Gentle wooden bass pulse on beats 0 and 4
    if (beat === 0 || beat === 4) {
      this._tone({
        freq: beat === 0 ? bass[bar] : bass[bar] * 1.5,
        type: 'triangle',
        duration: 0.38,
        gain: 0.095,
        attack: 0.015,
        dest,
      });
    }

    // Marimba pluck melody
    const melFreq = melody[step];
    if (melFreq > 0) {
      this._tone({
        freq: melFreq,
        type: 'triangle',
        duration: 0.28,
        gain: 0.075,
        attack: 0.008,
        dest,
      });
    }
  }

  _playAdventureMusicStep(step, dest) {
    // Upbeat tropical island kalimba / steel-drum groove (Fmaj7 -> G6 -> Em7 -> Am7)
    const chords = [
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 329.63], // G6
      [164.81, 196.0, 246.94, 293.66], // Em7
      [220.0, 261.63, 329.63, 392.0],  // Am7
    ];
    const bass = [87.31, 98.0, 82.41, 110.0];
    const melody = [
      523.25, 0, 659.25, 0, 783.99, 659.25, 523.25, 0,
      587.33, 0, 783.99, 659.25, 587.33, 0, 493.88, 0,
      659.25, 0, 783.99, 0, 987.77, 783.99, 659.25, 587.33,
      523.25, 587.33, 659.25, 0, 440.0, 0, 523.25, 0,
    ];

    const bar = Math.floor(step / 8);
    const beat = step % 8;

    if (beat === 0 || beat === 3 || beat === 6) {
      chords[bar].forEach((freq) => {
        this._tone({
          freq,
          type: 'sine',
          duration: 0.42,
          gain: 0.036,
          attack: 0.02,
          dest,
        });
      });
    }

    // Syncopated island bass
    if (beat === 0 || beat === 3 || beat === 5) {
      this._tone({
        freq: beat === 5 ? bass[bar] * 1.5 : bass[bar],
        type: 'triangle',
        duration: 0.28,
        gain: 0.11,
        attack: 0.01,
        dest,
      });
    }

    // Bright kalimba / steel-pan melody
    const melFreq = melody[step];
    if (melFreq > 0) {
      this._tone({
        freq: melFreq,
        type: 'sine',
        duration: 0.24,
        gain: 0.082,
        attack: 0.006,
        dest,
      });
      // Harmonic shimmer overtone
      this._tone({
        freq: melFreq * 2,
        type: 'sine',
        duration: 0.11,
        gain: 0.022,
        attack: 0.005,
        dest,
      });
    }
  }

  // ==================== SOUND EFFECTS ====================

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
    this._tone({ freq: 523.25, type: 'sine', duration: 0.14, gain: 0.12, delay: 0 });
    this._tone({ freq: 659.25, type: 'sine', duration: 0.14, gain: 0.12, delay: 0.075 });
    this._tone({ freq: 783.99, type: 'triangle', duration: 0.26, gain: 0.13, delay: 0.15 });
  }

  playHop(stepIndex = 0) {
    const base = 340 + stepIndex * 34;
    this._tone({
      freq: base,
      endFreq: base * 1.18,
      type: 'sine',
      duration: 0.065,
      gain: 0.085,
    });
  }

  /**
   * BIG dramatic multi-layered capture audio:
   * 1. Deep sub-bass KO punch
   * 2. Explosive crunch noise burst
   * 3. Comic falling whistle for knocked-out pawn
   * 4. Celebratory stadium horn chord!
   */
  playCapture() {
    // 1. Sub-bass impact punch
    this._tone({
      freq: 185,
      endFreq: 36,
      type: 'sine',
      duration: 0.32,
      gain: 0.34,
      delay: 0,
      attack: 0.005,
    });
    this._tone({
      freq: 290,
      endFreq: 68,
      type: 'sawtooth',
      duration: 0.2,
      gain: 0.15,
      delay: 0,
      attack: 0.005,
    });

    // 2. Explosive crack & rumble noise
    this._noiseBurst({
      duration: 0.28,
      gain: 0.22,
      delay: 0,
      filterFreq: 1400,
      filterEndFreq: 180,
      q: 0.9,
    });

    // 3. Flying victim comic whistle down
    this._tone({
      freq: 920,
      endFreq: 210,
      type: 'sine',
      duration: 0.36,
      gain: 0.11,
      delay: 0.09,
    });

    // 4. Stadium brass celebratory fanfare!
    this._tone({ freq: 523.25, type: 'sawtooth', duration: 0.13, gain: 0.085, delay: 0.18 });
    this._tone({ freq: 659.25, type: 'sawtooth', duration: 0.13, gain: 0.09, delay: 0.29 });
    this._tone({ freq: 783.99, type: 'triangle', duration: 0.28, gain: 0.14, delay: 0.4 });
    this._tone({ freq: 1046.5, type: 'triangle', duration: 0.34, gain: 0.13, delay: 0.42 });
  }

  playBoost() {
    this._tone({ freq: 260, endFreq: 980, type: 'sawtooth', duration: 0.26, gain: 0.11, delay: 0 });
    this._tone({ freq: 520, endFreq: 1320, type: 'triangle', duration: 0.22, gain: 0.1, delay: 0.06 });
    this._noiseBurst({ duration: 0.18, gain: 0.09, delay: 0.02, filterFreq: 2200, filterEndFreq: 600, q: 1.8 });
  }

  playPortal() {
    const notes = [440, 554.37, 659.25, 880, 1108.73, 1318.51];
    notes.forEach((f, i) => {
      this._tone({
        freq: f,
        endFreq: f * 1.12,
        type: 'sine',
        duration: 0.16,
        gain: 0.095,
        delay: i * 0.042,
      });
    });
  }

  playBonusTile() {
    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((f, i) => {
      this._tone({
        freq: f,
        type: 'triangle',
        duration: 0.18,
        gain: 0.12,
        delay: i * 0.055,
      });
    });
  }

  playSafeLanding() {
    this._tone({ freq: 587.33, type: 'sine', duration: 0.14, gain: 0.09, delay: 0 });
    this._tone({ freq: 880, type: 'sine', duration: 0.22, gain: 0.09, delay: 0.07 });
  }

  playHomeEntry() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this._tone({ freq: f, type: 'triangle', duration: 0.18, gain: 0.12, delay: i * 0.065 });
    });
  }

  playYourTurn() {
    this._tone({ freq: 660, type: 'sine', duration: 0.1, gain: 0.075, delay: 0 });
    this._tone({ freq: 880, type: 'sine', duration: 0.14, gain: 0.075, delay: 0.09 });
  }

  playShuffleTick() {
    this._tone({ freq: 480, endFreq: 320, type: 'triangle', duration: 0.035, gain: 0.06 });
  }

  // ==================== UNO CARD SFX ====================

  playCardPlay() {
    this._noiseBurst({
      duration: 0.06,
      gain: 0.09,
      delay: 0,
      filterFreq: 1800,
      filterEndFreq: 650,
      q: 1.4,
    });
    this._tone({ freq: 420, endFreq: 560, type: 'triangle', duration: 0.075, gain: 0.085, delay: 0.01 });
  }

  playCardDraw() {
    this._noiseBurst({
      duration: 0.085,
      gain: 0.07,
      delay: 0,
      filterFreq: 2400,
      filterEndFreq: 1100,
      q: 1.8,
    });
    this._tone({ freq: 310, endFreq: 250, type: 'sine', duration: 0.055, gain: 0.055, delay: 0.01 });
  }

  playUnoReverse() {
    this._tone({ freq: 330, endFreq: 660, type: 'triangle', duration: 0.14, gain: 0.1, delay: 0 });
    this._tone({ freq: 660, endFreq: 440, type: 'triangle', duration: 0.14, gain: 0.09, delay: 0.1 });
  }

  playUnoSkip() {
    this._tone({ freq: 440, endFreq: 260, type: 'sawtooth', duration: 0.14, gain: 0.09, delay: 0 });
    this._tone({ freq: 260, endFreq: 180, type: 'triangle', duration: 0.15, gain: 0.1, delay: 0.09 });
  }

  playWildColor() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this._tone({ freq: f, type: 'sine', duration: 0.16, gain: 0.1, delay: i * 0.045 });
    });
  }

  playUnoShout() {
    this._tone({ freq: 587.33, type: 'sawtooth', duration: 0.12, gain: 0.095, delay: 0 });
    this._tone({ freq: 880, type: 'triangle', duration: 0.16, gain: 0.13, delay: 0.09 });
    this._tone({ freq: 1174.66, type: 'triangle', duration: 0.28, gain: 0.14, delay: 0.19 });
  }

  playUnoPenalty() {
    this._tone({ freq: 190, endFreq: 55, type: 'sine', duration: 0.28, gain: 0.24, delay: 0, attack: 0.006 });
    this._noiseBurst({ duration: 0.22, gain: 0.16, delay: 0, filterFreq: 1200, filterEndFreq: 220, q: 1.0 });
    this._tone({ freq: 392, endFreq: 311, type: 'sawtooth', duration: 0.15, gain: 0.09, delay: 0.08 });
    this._tone({ freq: 311, endFreq: 233, type: 'sawtooth', duration: 0.22, gain: 0.1, delay: 0.2 });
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
        duration: idx === melody.length - 1 ? 0.48 : 0.14,
        gain: 0.14,
        delay: n.d,
      });
    });
  }
}

export const sound = new SoundManager();
