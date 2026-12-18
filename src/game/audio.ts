/**
 * audio.ts — Web Audio synthesized SFX + a soft pastel lullaby loop with a combo-driven
 * sparkle layer. No audio asset files — everything is synthesized at runtime.
 */

export type SfxId = "catch" | "star" | "miss" | "ui" | "start" | "gameover" | "combo";

const MUTE_KEY = "game.muted";

// localStorage can throw (storage disabled, private mode, iframe) — never fail because of that
function readMuted(): boolean {
  try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; }
}
function writeMuted(v: boolean): void {
  try { localStorage.setItem(MUTE_KEY, v ? "1" : "0"); } catch { /* in-memory flag still works */ }
}

const NOTE = {
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880.0, C6: 1046.5, E6: 1318.5, G6: 1568.0,
};

// I–vi–IV–V in C, one chord per bar at 92bpm
const CHORDS: Array<readonly [number, number, number]> = [
  [NOTE.C4, NOTE.E4, NOTE.G4],
  [NOTE.A4 * 0.5, NOTE.C4, NOTE.E4],
  [NOTE.F4, NOTE.A4, NOTE.C5],
  [NOTE.G4, NOTE.B4, NOTE.D5],
];
const MELODY = [NOTE.E5, NOTE.G5, NOTE.A5, NOTE.G5, NOTE.E5, NOTE.C6, NOTE.A5, NOTE.G5];
const BAR = 60 / 92 * 4;

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private disposed = false;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private barIndex = 0;
  private comboTier = 0;
  muted = false;

  // browsers require a first user interaction before the AudioContext can start
  private readonly unlock = () => {
    this.ensureCtx();
    this.detachUnlock();
  };

  constructor() {
    this.muted = readMuted();
    window.addEventListener("pointerdown", this.unlock);
    window.addEventListener("keydown", this.unlock);
  }

  private detachUnlock(): void {
    window.removeEventListener("pointerdown", this.unlock);
    window.removeEventListener("keydown", this.unlock);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.detachUnlock();
    this.stopMusic();
    this.master?.disconnect();
    this.master = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx.state !== "closed") void ctx.close();
  }

  private ensureCtx(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    writeMuted(this.muted);
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  /** 0..4 — drives how bright the music's sparkle layer is. */
  setComboTier(tier: number): void {
    this.comboTier = Math.max(0, Math.min(4, tier));
  }

  private tone(
    freq: number, dur: number, gain: number, type: OscillatorType,
    when = 0, slideTo?: number,
  ): void {
    if (this.disposed || this.muted || !this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + dur);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(env).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  sfx(id: SfxId): void {
    if (this.disposed || this.muted) return;
    this.ensureCtx();
    switch (id) {
      case "catch":
        this.tone(NOTE.E5, 0.1, 0.16, "triangle", 0, NOTE.G5);
        this.tone(NOTE.C6, 0.14, 0.1, "sine", 0.05);
        break;
      case "combo":
        this.tone(NOTE.G5, 0.09, 0.14, "triangle");
        this.tone(NOTE.A5, 0.09, 0.14, "triangle", 0.07);
        this.tone(NOTE.C6, 0.16, 0.16, "triangle", 0.14);
        break;
      case "star":
        this.tone(NOTE.C6, 0.1, 0.15, "sine");
        this.tone(NOTE.E6, 0.1, 0.15, "sine", 0.08);
        this.tone(NOTE.G6, 0.22, 0.14, "sine", 0.16);
        break;
      case "miss":
        this.tone(200, 0.22, 0.2, "sine", 0, 90);
        break;
      case "ui":
        this.tone(660, 0.06, 0.12, "sine", 0, 760);
        break;
      case "start":
        this.tone(NOTE.C5, 0.1, 0.14, "triangle");
        this.tone(NOTE.E5, 0.1, 0.14, "triangle", 0.09);
        this.tone(NOTE.G5, 0.2, 0.16, "triangle", 0.18);
        break;
      case "gameover":
        this.tone(NOTE.G5, 0.18, 0.14, "sine");
        this.tone(NOTE.E5, 0.18, 0.14, "sine", 0.16);
        this.tone(NOTE.C5, 0.34, 0.16, "sine", 0.32);
        break;
    }
  }

  /** Soft lullaby: warm pad chords + a plucked pentatonic melody; a sparkle layer joins at high combos. */
  startMusic(): void {
    if (this.disposed || this.musicTimer) return;
    this.ensureCtx();
    const scheduleBar = () => {
      if (this.disposed || !this.ctx) return;
      const bar = this.barIndex++;
      const chord = CHORDS[bar % CHORDS.length];
      // pad: soft detuned triangles per chord tone
      for (const f of chord) {
        this.tone(f, BAR * 0.96, 0.028, "triangle");
        this.tone(f * 1.005, BAR * 0.96, 0.02, "sine");
      }
      // melody: one pluck per half bar
      const n1 = MELODY[(bar * 2) % MELODY.length];
      const n2 = MELODY[(bar * 2 + 1) % MELODY.length];
      this.tone(n1, 0.5, 0.05, "sine");
      this.tone(n2, 0.5, 0.045, "sine", BAR / 2);
      // sparkle layer scales with combo
      if (this.comboTier >= 2) {
        this.tone(n1 * 2, 0.3, 0.02 + this.comboTier * 0.006, "sine", BAR / 4);
        this.tone(n2 * 2, 0.3, 0.02 + this.comboTier * 0.006, "sine", (BAR * 3) / 4);
      }
    };
    scheduleBar();
    this.musicTimer = setInterval(scheduleBar, BAR * 1000);
  }

  stopMusic(): void {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
  }
}
