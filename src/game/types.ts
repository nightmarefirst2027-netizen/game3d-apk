/**
 * types.ts — shared types + the DOM UI bridge between the game (src/game) and the React shell (src/pages).
 */

/** Common interface for pooled objects: avoids allocation in the hot loop. */
export interface Poolable {
  alive: boolean;
  reset(): void;
}

export class Pool<T extends Poolable> {
  private items: T[] = [];
  constructor(private factory: () => T, size: number) {
    for (let i = 0; i < size; i++) this.items.push(factory());
  }
  obtain(): T | null {
    for (const it of this.items) {
      if (!it.alive) {
        it.alive = true;
        it.reset();
        return it;
      }
    }
    return null; // pool exhausted: rather spawn nothing than allocate in the hot loop
  }
  each(fn: (it: T) => void): void {
    for (const it of this.items) if (it.alive) fn(it);
  }
  /** Includes dead items — teardown only. */
  eachAll(fn: (it: T) => void): void {
    for (const it of this.items) fn(it);
  }
}

export type GameState = "title" | "playing" | "paused" | "gameover";

export type FloatKind = "score" | "combo" | "star" | "miss";

/**
 * GameUI — the only channel from imperative game code to the React DOM shell.
 * The game calls these on discrete events (never per frame); React renders HUD/overlays.
 */
export interface GameUI {
  /** HUD values after any change (score/combo/hearts/best). */
  onHud(hud: { score: number; combo: number; hearts: number; best: number }): void;
  /** State machine transitions — drives which overlay is visible. */
  onState(state: GameState, info: { score: number; best: number; isNewBest: boolean }): void;
  /** Floating score text at screen coordinates (px). Pooled by the shell. */
  onFloat(x: number, y: number, text: string, kind: FloatKind): void;
  /** Mute toggle happened in game code (keyboard shortcut). */
  onMute(muted: boolean): void;
}

/** Controls the shell exposes to its buttons; implemented by the game session. */
export interface GameControls {
  start(): void;
  pause(): void;
  resume(): void;
  restart(): void;
  quitToTitle(): void;
  toggleMute(): boolean;
}
