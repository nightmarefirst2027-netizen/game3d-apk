/**
 * input.ts — keyboard + pointer control for the catcher.
 *
 * Control mapping (fixed — sync scripts/verify-game.mjs when changing):
 *   A / ArrowLeft  = move left  (moveX = -1)
 *   D / ArrowRight = move right (moveX = +1)
 *   Mouse / touch horizontal position = steer the catcher directly
 *   Space = start / restart · Esc or P = pause/resume · M = mute
 */

export class Input {
  /** Normalized horizontal axis: -1 left … +1 right. */
  moveX = 0;
  /** Pointer horizontal position normalized: -1 … +1 across the viewport (null until first move). */
  pointerNX: number | null = null;
  /** True while any pointer (mouse button or touch) is actively steering. */
  pointerActive = false;
  /** Instantaneous actions (true on the frame the key is pressed; auto-cleared once consumed). */
  readonly actions = new Set<string>();
  private held = new Set<string>();
  private steerTouchId: number | null = null;

  private unsubscribe: Array<() => void> = [];

  constructor(private target: HTMLElement = document.body) {
    const on = <T extends Event>(
      el: Window | Document | HTMLElement,
      type: string,
      fn: (e: T) => void,
      opts?: AddEventListenerOptions,
    ) => {
      const handler = fn as EventListener;
      el.addEventListener(type, handler, opts);
      this.unsubscribe.push(() => el.removeEventListener(type, handler, opts));
    };

    on<KeyboardEvent>(window, "keydown", (e) => {
      if (e.repeat) return;
      if (e.code === "KeyA" || e.code === "ArrowLeft") this.held.add(e.code);
      if (e.code === "KeyD" || e.code === "ArrowRight") this.held.add(e.code);
      this.actions.add(e.code);
      this.recomputeAxis();
      // keep Space/arrows from scrolling the page while playing
      if (["Space", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.code)) e.preventDefault();
    });
    on<KeyboardEvent>(window, "keyup", (e) => {
      this.held.delete(e.code);
      this.recomputeAxis();
    });
    on(window, "blur", () => this.resetAll());
    on(document, "visibilitychange", () => { if (document.hidden) this.resetAll(); });

    on<MouseEvent>(window, "mousemove", (e) => {
      if (e.buttons > 0) {
        this.pointerNX = (e.clientX / window.innerWidth) * 2 - 1;
        this.pointerActive = true;
      }
    });
    on<MouseEvent>(target, "mousedown", (e) => {
      this.pointerNX = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointerActive = true;
    });
    on<TouchEvent>(target, "touchstart", (e) => {
      const t = e.changedTouches[0];
      if (t && this.steerTouchId === null) {
        this.steerTouchId = t.identifier;
        this.pointerNX = (t.clientX / window.innerWidth) * 2 - 1;
        this.pointerActive = true;
      }
    }, { passive: true });
    on<TouchEvent>(target, "touchmove", (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.steerTouchId) {
          this.pointerNX = (t.clientX / window.innerWidth) * 2 - 1;
          this.pointerActive = true;
        }
      }
    }, { passive: true });
    const endTouch = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.steerTouchId) {
          this.steerTouchId = null;
          this.pointerActive = false;
        }
      }
    };
    on<TouchEvent>(target, "touchend", endTouch, { passive: true });
    on<TouchEvent>(target, "touchcancel", endTouch, { passive: true });
    on<MouseEvent>(window, "mouseup", () => { this.pointerActive = false; });
  }

  dispose(): void {
    for (const off of this.unsubscribe) off();
    this.unsubscribe = [];
    this.actions.clear();
    this.resetAll();
  }

  private resetAll(): void {
    this.held.clear();
    this.steerTouchId = null;
    this.pointerActive = false;
    this.recomputeAxis();
  }

  private recomputeAxis(): void {
    let x = 0;
    for (const code of this.held) {
      if (code === "KeyA" || code === "ArrowLeft") x -= 1;
      if (code === "KeyD" || code === "ArrowRight") x += 1;
    }
    this.moveX = Math.max(-1, Math.min(1, x));
  }

  /** Consume an instantaneous action: was this key pressed since the last consume. */
  consumeAction(code: string): boolean {
    const has = this.actions.has(code);
    if (has) this.actions.delete(code);
    return has;
  }
}
