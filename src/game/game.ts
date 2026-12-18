/**
 * game.ts — Sweet Catch orchestrator: owns the state machine, the catcher, spawning,
 * scoring/combo/hearts, feedback (particles, floats, squash, camera shake) and music/SFX.
 * Rendering runs through the fixed-timestep loop; React only hears about discrete events.
 */

import * as THREE from "three";
import { POINTS, STAGE, TUNE } from "./config";
import { GameLoop } from "./engine";
import { Input } from "./input";
import { AudioSystem } from "./audio";
import { ParticleSystem } from "./particles";
import { rollKind, SweetKind, SweetSystem } from "./sweets";
import { GameStateMachine } from "./state";
import { highScore } from "./storage";
import type { GameControls, GameUI } from "./types";
import { buildWorld, World } from "./world";

const BURST_COLOR: Record<SweetKind, number> = {
  macaron: 0xff9ec7,
  donut: 0xc9b6f5,
  cupcake: 0xffc9a3,
  heart: 0xff8fb3,
  star: 0xffd66b,
};

const CAM_BASE = new THREE.Vector3(0, 4.6, 9.6);
const CAM_LOOK = new THREE.Vector3(0, 1.5, 0);

export class SweetCatchGame implements GameControls {
  private world: World;
  private loop: GameLoop;
  private input: Input;
  private audio = new AudioSystem();
  private sweets: SweetSystem;
  private particles = new ParticleSystem();
  private fsm = new GameStateMachine();
  private ui: GameUI;

  private time = 0;
  private playTime = 0;
  private spawnTimer = 0;
  private score = 0;
  private combo = 0;
  private comboTimer = 0;
  private tier = 1;
  private hearts = TUNE.LIVES;
  private best = 0;
  private isNewBest = false;

  private catcherX = 0;
  private squash = 0;
  private hop = 0;
  private shake = 0;
  private disposed = false;
  private projectScratch = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, ui: GameUI) {
    this.ui = ui;
    this.best = highScore.get();
    this.world = buildWorld(canvas);
    this.world.scene.add(this.particles.points);
    this.sweets = new SweetSystem(TUNE.MAX_SWEETS);
    this.world.scene.add(this.sweets.root);
    this.input = new Input(canvas);

    this.fsm.onChange((s) => this.onStateChange(s));
    this.seedTitleDecorations();

    this.loop = new GameLoop({
      update: (dt) => this.update(dt),
      render: () => this.render(),
    });
    this.loop.start();

    window.__gameProbe = () => ({
      x: this.catcherX,
      y: this.world.bunny.position.y,
      z: this.world.bunny.position.z,
    });
    window.__GAME_READY__ = true;
    this.pushHud();
    this.ui.onState("title", { score: 0, best: this.best, isNewBest: false });
  }

  // ---- GameControls (shell buttons) ----------------------------------------

  start(): void {
    if (!this.fsm.is("title")) return;
    this.audio.sfx("start");
    this.beginRun();
  }

  pause(): void {
    if (!this.fsm.is("playing")) return;
    this.audio.sfx("ui");
    this.fsm.transition("paused");
  }

  resume(): void {
    if (!this.fsm.is("paused")) return;
    this.audio.sfx("ui");
    this.fsm.transition("playing");
  }

  restart(): void {
    if (!this.fsm.is("gameover", "paused", "playing")) return;
    this.audio.sfx("start");
    this.beginRun();
  }

  quitToTitle(): void {
    if (this.fsm.is("title")) return;
    this.audio.sfx("ui");
    this.fsm.transition("title");
    this.sweets.clear();
    this.seedTitleDecorations();
    this.catcherX = 0;
    this.pushHud();
  }

  toggleMute(): boolean {
    const muted = this.audio.toggleMute();
    this.ui.onMute(muted);
    return muted;
  }

  // ---- state machine --------------------------------------------------------

  private onStateChange(s: string): void {
    if (s === "playing") this.audio.startMusic();
    if (s === "gameover") {
      this.audio.stopMusic();
      this.audio.sfx("gameover");
    }
    this.ui.onState(this.fsm.state, {
      score: this.score,
      best: this.best,
      isNewBest: this.isNewBest,
    });
  }

  private beginRun(): void {
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.tier = 1;
    this.hearts = TUNE.LIVES;
    this.isNewBest = false;
    this.playTime = 0;
    this.spawnTimer = 0.6;
    this.catcherX = 0;
    this.sweets.clear();
    this.fsm.transition("playing");
    this.pushHud();
  }

  private seedTitleDecorations(): void {
    const kinds: SweetKind[] = ["macaron", "donut", "cupcake", "heart", "star", "macaron", "heart", "donut"];
    for (let i = 0; i < kinds.length; i++) {
      const x = -5 + (i / (kinds.length - 1)) * 10 + (Math.random() - 0.5);
      const y = 2.2 + Math.random() * 3.4;
      this.sweets.spawn(kinds[i], 0, x, y);
    }
  }

  private pushHud(): void {
    this.ui.onHud({ score: this.score, combo: this.tier, hearts: this.hearts, best: this.best });
  }

  // ---- per-frame ------------------------------------------------------------

  private update(dt: number): void {
    this.time += dt;

    // global keys
    if (this.input.consumeAction("KeyM")) this.toggleMute();
    if (this.input.consumeAction("Space")) {
      if (this.fsm.is("title")) this.start();
      else if (this.fsm.is("gameover")) this.restart();
    }
    if (this.input.consumeAction("Escape") || this.input.consumeAction("KeyP")) {
      if (this.fsm.is("playing")) this.fsm.transition("paused");
      else if (this.fsm.is("paused")) this.fsm.transition("playing");
    }

    if (this.fsm.is("playing")) this.updatePlaying(dt);
    else if (this.fsm.is("title", "gameover")) this.sweets.idleFloat(dt, this.time);
    else if (this.fsm.is("paused")) {
      // frozen world; still allow nothing — full stop is the clearest pause
    }

    this.particles.update(dt);
    this.world.updateAmbient(this.fsm.is("paused") ? 0 : dt, this.time);
    this.updateBunny(dt);
  }

  private updatePlaying(dt: number): void {
    this.playTime += dt;
    const ramp = Math.min(1, this.playTime / TUNE.RAMP_TIME);
    const fallSpeed = TUNE.FALL_START + (TUNE.FALL_END - TUNE.FALL_START) * ramp;
    const spawnEvery = TUNE.SPAWN_START + (TUNE.SPAWN_END - TUNE.SPAWN_START) * ramp;

    // steering: keys win while held; pointer otherwise
    if (this.input.moveX !== 0) {
      this.catcherX += this.input.moveX * TUNE.KEY_SPEED * dt;
      this.input.pointerNX = null; // release pointer lock-in so keys and mouse don't fight
    } else if (this.input.pointerNX !== null) {
      const target = this.input.pointerNX * STAGE.BOUND_X * 1.25;
      this.catcherX += (target - this.catcherX) * Math.min(1, TUNE.POINTER_LERP * dt);
    }
    this.catcherX = Math.max(-STAGE.BOUND_X, Math.min(STAGE.BOUND_X, this.catcherX));

    // spawning
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = spawnEvery * (0.85 + Math.random() * 0.3);
      this.sweets.spawn(rollKind(), fallSpeed * (0.9 + Math.random() * 0.25));
    }

    // combo decay
    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
        this.setTier(1);
      }
    }

    const { caught, missed } = this.sweets.update(dt, this.time, this.catcherX);
    for (const e of caught) this.onCatch(e.kind, e.x, e.y);
    for (const e of missed) this.onMiss(e.kind, e.x);
  }

  private setTier(t: number): void {
    if (t === this.tier) return;
    this.tier = t;
    this.audio.setComboTier(t);
    this.pushHud();
  }

  private onCatch(kind: SweetKind, x: number, y: number): void {
    this.combo += 1;
    this.comboTimer = TUNE.COMBO_WINDOW;
    const newTier = Math.min(TUNE.COMBO_TIERS.length, 1 + Math.floor(this.combo / 4));
    const tierUp = newTier > this.tier;
    this.setTier(newTier);

    const gained = POINTS[kind] * this.tier;
    this.score += gained;
    this.pushHud();

    this.particles.burst(x, y, 0, BURST_COLOR[kind], kind === "star" ? 26 : 14, 2.2);
    this.squash = 0.22;
    this.hop = 1;
    this.audio.sfx(kind === "star" ? "star" : tierUp ? "combo" : "catch");
    this.floatAt(x, y, `+${gained}`, kind === "star" ? "star" : "score");
    if (tierUp) this.floatAt(x, y + 0.7, `Sweet x${this.tier}!`, "combo");
  }

  private onMiss(kind: SweetKind, x: number): void {
    if (kind === "star") {
      // golden stars are a bonus — missing one costs nothing
      this.particles.burst(x, 0.4, 0, 0xfff0f6, 8, 1.2);
      return;
    }
    this.combo = 0;
    this.setTier(1);
    this.hearts -= 1;
    this.shake = 0.3;
    this.audio.sfx("miss");
    this.particles.burst(x, 0.5, 0, 0xcfc3de, 16, 1.6);
    this.floatAt(x, 0.9, "Oops…", "miss");
    this.pushHud();
    if (this.hearts <= 0) {
      this.isNewBest = this.score > this.best;
      if (this.isNewBest) {
        this.best = this.score;
        highScore.set(this.best);
      }
      this.fsm.transition("gameover");
    }
  }

  private floatAt(worldX: number, worldY: number, text: string, kind: Parameters<GameUI["onFloat"]>[3]): void {
    this.projectScratch.set(worldX, worldY, 0).project(this.world.camera);
    const sx = (this.projectScratch.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-this.projectScratch.y * 0.5 + 0.5) * window.innerHeight;
    this.ui.onFloat(sx, sy, text, kind);
  }

  private updateBunny(dt: number): void {
    const bunny = this.world.bunny;
    bunny.position.x = this.catcherX;
    // idle bob
    const bob = this.fsm.is("playing") ? Math.abs(Math.sin(this.time * 6)) * 0.06 : Math.sin(this.time * 2) * 0.04;
    bunny.position.y = bob + this.hop * 0.18;
    // lean into movement
    const lean = this.input.moveX !== 0 ? this.input.moveX * 0.12 : 0;
    bunny.rotation.z += (lean - bunny.rotation.z) * Math.min(1, 10 * dt);
    // squash & stretch on catch
    this.squash = Math.max(0, this.squash - dt * 1.6);
    this.hop = Math.max(0, this.hop - dt * 3.2);
    const squashY = 1 - this.squash * 0.5;
    const squashXZ = 1 + this.squash * 0.35;
    bunny.scale.set(squashXZ, squashY, squashXZ);
  }

  private render(): void {
    const cam = this.world.camera;
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - 0.016);
      const m = this.shake * 0.35;
      cam.position.set(
        CAM_BASE.x + (Math.random() - 0.5) * m,
        CAM_BASE.y + (Math.random() - 0.5) * m,
        CAM_BASE.z,
      );
    } else {
      cam.position.copy(CAM_BASE);
    }
    cam.lookAt(CAM_LOOK);
    this.world.renderer.render(this.world.scene, cam);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loop.stop();
    this.input.dispose();
    this.audio.dispose();
    this.sweets.dispose();
    this.particles.dispose();
    this.world.dispose();
    delete window.__gameProbe;
    window.__GAME_READY__ = false;
  }
}
