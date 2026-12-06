/**
 * Audio engine for BULL RUN.
 * - Unlocks and loads audio ONLY after the first user tap/gesture.
 * - Plays real bull samples from public/assets/audio/ (bull-grunt.mp3, snort-1..3.mp3).
 * - Synthesizes lightweight Web Audio cues for coins, combos, charge, shield, magnet, smash, UI.
 * - Respects mute toggle persisted in bulloncanton_play_muted.
 */

import { loadMuted, saveMuted } from './meta';

export type SoundEvent =
  | 'jump'
  | 'duck'
  | 'coin'
  | 'goldBar'
  | 'combo'
  | 'hit'
  | 'shieldBreak'
  | 'smash'
  | 'charge'
  | 'pickup'
  | 'closeCall'
  | 'perfectArc'
  | 'growl'
  | 'caught'
  | 'ui';

const SAMPLE_URLS = {
  grunt: 'assets/audio/bull-grunt.mp3',
  snort1: 'assets/audio/snort-1.mp3',
  snort2: 'assets/audio/snort-2.mp3',
  snort3: 'assets/audio/snort-3.mp3',
} as const;

type SampleKey = keyof typeof SAMPLE_URLS;

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private buffers: Partial<Record<SampleKey, AudioBuffer>> = {};
  private loadingStarted = false;
  private muted: boolean;
  private snortIdx = 0;

  constructor() {
    this.muted = loadMuted();
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean): void {
    this.muted = next;
    saveMuted(next);
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.unlock();
      this.play('ui');
    }
    return this.muted;
  }

  /** Must be called inside a user gesture handler (pointerdown / keydown / click). */
  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (!this.loadingStarted) {
      this.loadingStarted = true;
      void this.preloadSamples();
    }
  }

  private async preloadSamples(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;
    const entries = Object.entries(SAMPLE_URLS) as [SampleKey, string][];
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          const buf = await ctx.decodeAudioData(arr);
          this.buffers[key] = buf;
        } catch {
          // Audio is non-critical; gracefully fall back to synth
        }
      }),
    );
  }

  private playBuffer(key: SampleKey, volume: number, rate = 1): boolean {
    const ctx = this.ctx;
    const buf = this.buffers[key];
    if (!ctx || !buf || ctx.state !== 'running') return false;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      const gain = ctx.createGain();
      gain.gain.value = volume;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
      return true;
    } catch {
      return false;
    }
  }

  private playSnort(volume: number, rate: number): boolean {
    const keys: SampleKey[] = ['snort1', 'snort2', 'snort3'];
    const k = keys[this.snortIdx++ % keys.length];
    return this.playBuffer(k, volume, rate) || this.playBuffer('grunt', volume * 0.7, rate);
  }

  private tone(
    freq0: number,
    freq1: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    delay = 0,
  ): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    try {
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq0, t0);
      if (freq1 !== freq0) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq1), t0 + dur);
      }
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch {
      // ignore oscillator errors
    }
  }

  play(ev: SoundEvent, combo = 1): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;

    switch (ev) {
      case 'jump':
        if (!this.playSnort(0.32, 1.08)) {
          this.tone(190, 390, 0.12, 'triangle', 0.14);
        } else {
          this.tone(210, 360, 0.09, 'triangle', 0.07);
        }
        break;
      case 'duck':
        this.tone(240, 130, 0.08, 'sine', 0.08);
        break;
      case 'coin': {
        const pitch = 1 + Math.min(4, Math.max(0, combo - 1)) * 0.09;
        this.tone(740 * pitch, 1080 * pitch, 0.08, 'triangle', 0.12);
        break;
      }
      case 'goldBar':
        this.tone(660, 880, 0.09, 'triangle', 0.15, 0);
        this.tone(880, 1320, 0.16, 'triangle', 0.16, 0.07);
        break;
      case 'combo':
        this.tone(523, 784, 0.11, 'triangle', 0.14, 0);
        this.tone(784, 1046, 0.15, 'triangle', 0.15, 0.08);
        break;
      case 'hit':
        this.playBuffer('grunt', 0.55, 0.92);
        this.tone(150, 48, 0.22, 'sawtooth', 0.18);
        break;
      case 'shieldBreak':
        this.tone(620, 220, 0.18, 'triangle', 0.16);
        this.tone(920, 480, 0.14, 'sine', 0.1, 0.03);
        break;
      case 'smash':
        this.playSnort(0.35, 0.85);
        this.tone(180, 62, 0.15, 'square', 0.14);
        break;
      case 'charge':
        this.playBuffer('grunt', 0.52, 1.18);
        this.tone(260, 780, 0.24, 'sawtooth', 0.13);
        this.tone(520, 1040, 0.22, 'triangle', 0.12, 0.06);
        break;
      case 'pickup':
        this.tone(440, 660, 0.09, 'sine', 0.13, 0);
        this.tone(660, 990, 0.14, 'triangle', 0.14, 0.06);
        break;
      case 'closeCall':
        this.tone(880, 1180, 0.09, 'sine', 0.1);
        break;
      case 'perfectArc':
        this.tone(587, 880, 0.1, 'triangle', 0.14, 0);
        this.tone(880, 1175, 0.14, 'triangle', 0.14, 0.07);
        this.tone(1175, 1760, 0.18, 'sine', 0.13, 0.14);
        break;
      case 'growl':
        this.playBuffer('grunt', 0.55, 0.68);
        this.tone(110, 64, 0.28, 'sawtooth', 0.12);
        break;
      case 'caught':
        this.playBuffer('grunt', 0.65, 0.62);
        this.tone(170, 52, 0.38, 'sawtooth', 0.18);
        break;
      case 'ui':
        this.tone(520, 660, 0.055, 'triangle', 0.09);
        break;
    }
  }
}
