/**
 * boot.ts — mount/unmount contract with the React shell (src/pages/Home.tsx):
 *   startGame(canvas, ui)  creates the game session and returns the shell-facing controls
 *   stopGame()             tears everything down
 * Calling startGame twice is safe: the previous session is stopped first (React StrictMode
 * double-mount in dev never leaves two renderers alive).
 */

import { SweetCatchGame } from "./game";
import type { GameControls, GameUI } from "./types";

declare global {
  interface Window {
    /** Catcher-coordinate probe — scripts/verify-game.mjs asserts direction mapping through it. */
    __gameProbe?: () => { x: number; y: number; z: number };
    /** Readiness signal — the self-check waits for it before screenshotting. */
    __GAME_READY__?: boolean;
  }
}

let session: SweetCatchGame | null = null;

export function startGame(canvas: HTMLCanvasElement, ui: GameUI): GameControls {
  stopGame();
  session = new SweetCatchGame(canvas, ui);
  return session;
}

export function stopGame(): void {
  session?.dispose();
  session = null;
}
