import { MoveEvent } from '../engine/types.ts';

/**
 * Zero-dependency Web Audio API procedural sound effects synthesizer.
 */
export class AudioSynth {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playStep(): void {
    this.tone(240, 150, 0.055, 'triangle', 0.06);
  }

  playGlide(): void {
    // Crisp airy directional boost whoosh
    this.tone(320, 580, 0.11, 'sine', 0.09);
    this.tone(480, 740, 0.09, 'triangle', 0.05, 0.025);
  }

  playPush(): void {
    this.tone(165, 92, 0.095, 'triangle', 0.13);
    this.tone(110, 75, 0.08, 'sine', 0.09, 0.015);
  }

  playDrop(): void {
    // Resonant plunk + water chime
    this.tone(220, 95, 0.14, 'sine', 0.16);
    this.tone(360, 560, 0.16, 'sine', 0.1, 0.04);
  }

  playRotate(): void {
    // Mechanical wooden/brass ratchet click
    this.tone(340, 220, 0.055, 'triangle', 0.11);
    this.tone(480, 390, 0.065, 'sine', 0.09, 0.045);
  }

  playLinkedRotate(): void {
    // Harmonic double-gear chime for synchronized linked turnstiles
    this.tone(360, 240, 0.055, 'triangle', 0.1);
    this.tone(540, 440, 0.07, 'sine', 0.09, 0.035);
    this.tone(680, 580, 0.08, 'sine', 0.07, 0.07);
  }

  playBump(): void {
    this.tone(120, 72, 0.07, 'sine', 0.09);
  }

  playUndo(): void {
    this.tone(420, 290, 0.075, 'sine', 0.08);
  }

  playSwitch(): void {
    this.tone(380, 540, 0.075, 'triangle', 0.09);
  }

  playExit(): void {
    this.tone(440, 440, 0.12, 'triangle', 0.1, 0);
    this.tone(554.37, 554.37, 0.14, 'triangle', 0.1, 0.06);
    this.tone(659.25, 659.25, 0.2, 'sine', 0.11, 0.12);
  }

  playWin(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.tone(n, n, 0.22 + idx * 0.04, 'triangle', 0.11, idx * 0.075);
    });
  }

  /**
   * Dispatch appropriate procedural SFX for a batch of move events.
   */
  playEvents(events: readonly MoveEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'level_won') {
        this.playWin();
        return;
      }
    }
    const rotateCount = events.filter((e) => e.type === 'turnstile_rotate').length;
    let playedPrimary = false;
    for (const ev of events) {
      if (ev.type === 'player_exit') {
        this.playExit();
        playedPrimary = true;
      } else if (ev.type === 'block_drop') {
        this.playDrop();
        playedPrimary = true;
      } else if (ev.type === 'turnstile_rotate' && !playedPrimary) {
        if (rotateCount > 1) this.playLinkedRotate();
        else this.playRotate();
        playedPrimary = true;
      } else if (ev.type === 'block_push' && !playedPrimary) {
        this.playPush();
        playedPrimary = true;
      } else if (ev.type === 'player_bump') {
        this.playBump();
        playedPrimary = true;
      }
    }
    const hasGlide = events.some(
      (e) =>
        (e.type === 'player_move' || e.type === 'block_push') &&
        Boolean(e.glidedTiles && e.glidedTiles.length > 0),
    );
    if (!playedPrimary && hasGlide) {
      this.playGlide();
    } else if (!playedPrimary && events.some((e) => e.type === 'player_move')) {
      this.playStep();
    }
  }
}
