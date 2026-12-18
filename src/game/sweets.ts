/**
 * sweets.ts — the falling treats. Five kinds (macaron, donut, cupcake, heart, golden star),
 * each assembled once from parametric geometry and shared across the pool. Sweets fall with a
 * gentle lateral sway, spin, and report catches/misses to the game.
 */

import * as THREE from "three";
import { PALETTE, POINTS, SPAWN_TABLE, STAGE } from "./config";
import type { Poolable } from "./types";

export type SweetKind = keyof typeof POINTS;

export interface SweetEvent {
  kind: SweetKind;
  x: number;
  y: number;
}

const KIND_COLOR: Record<SweetKind, number> = {
  macaron: PALETTE.macaron,
  donut: PALETTE.donutFrost,
  cupcake: PALETTE.frosting,
  heart: PALETTE.heart,
  star: PALETTE.star,
};

function starShape(): THREE.Shape {
  const s = new THREE.Shape();
  const spikes = 5;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? 0.5 : 0.22;
    const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

function heartShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, -0.42);
  s.bezierCurveTo(-0.55, -0.05, -0.5, 0.35, -0.24, 0.38);
  s.bezierCurveTo(-0.1, 0.4, 0, 0.3, 0, 0.18);
  s.bezierCurveTo(0, 0.3, 0.1, 0.4, 0.24, 0.38);
  s.bezierCurveTo(0.5, 0.35, 0.55, -0.05, 0, -0.42);
  return s;
}

type SweetFactory = () => THREE.Group;

function macaron(): THREE.Group {
  const g = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: PALETTE.macaron, roughness: 0.8 });
  const creamMat = new THREE.MeshStandardMaterial({ color: PALETTE.macaronCream, roughness: 0.9 });
  const shellGeo = new THREE.CylinderGeometry(0.42, 0.46, 0.16, 20);
  const top = new THREE.Mesh(shellGeo, shellMat);
  top.position.y = 0.14;
  const bottom = new THREE.Mesh(shellGeo, shellMat);
  bottom.position.y = -0.14;
  const cream = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.12, 20), creamMat);
  g.add(top, bottom, cream);
  return g;
}

function donut(): THREE.Group {
  const g = new THREE.Group();
  const dough = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.17, 14, 24),
    new THREE.MeshStandardMaterial({ color: PALETTE.donutDough, roughness: 0.9 }),
  );
  const frost = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.12, 12, 24),
    new THREE.MeshStandardMaterial({ color: PALETTE.donutFrost, roughness: 0.7 }),
  );
  frost.position.z = 0.06;
  g.add(dough, frost);
  return g;
}

function cupcake(): THREE.Group {
  const g = new THREE.Group();
  const wrap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.44, 0.3, 0.42, 14),
    new THREE.MeshStandardMaterial({ color: PALETTE.cupcakeWrap, roughness: 0.85, flatShading: true }),
  );
  wrap.position.y = -0.16;
  const frost = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 18, 12),
    new THREE.MeshStandardMaterial({ color: PALETTE.frosting, roughness: 0.75 }),
  );
  frost.scale.set(1, 0.72, 1);
  frost.position.y = 0.18;
  const cherry = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 12, 10),
    new THREE.MeshStandardMaterial({ color: PALETTE.cherry, roughness: 0.4 }),
  );
  cherry.position.y = 0.52;
  g.add(wrap, frost, cherry);
  return g;
}

function extruded(kind: "heart" | "star"): THREE.Group {
  const shape = kind === "heart" ? heartShape() : starShape();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 });
  geo.center();
  const color = KIND_COLOR[kind];
  const mat = new THREE.MeshStandardMaterial({
    color, roughness: 0.45,
    emissive: kind === "star" ? color : 0x000000,
    emissiveIntensity: kind === "star" ? 0.35 : 0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  const g = new THREE.Group();
  g.add(mesh);
  return g;
}

const FACTORIES: Record<SweetKind, SweetFactory> = {
  macaron,
  donut,
  cupcake,
  heart: () => extruded("heart"),
  star: () => extruded("star"),
};

class Sweet implements Poolable {
  alive = false;
  kind: SweetKind = "macaron";
  vy = 0;
  swayPhase = 0;
  swayAmp = 0;
  spin = 0;
  group: THREE.Group;
  constructor() {
    this.group = new THREE.Group();
    this.group.visible = false;
  }
  reset(): void {
    this.group.visible = true;
  }
  release(): void {
    this.alive = false;
    this.group.visible = false;
  }
}

export class SweetSystem {
  readonly root = new THREE.Group();
  private pool: Sweet[] = [];
  private disposables: Array<{ dispose(): void }> = [];

  constructor(private maxCount: number) {
    this.root.name = "sweets";
    for (let i = 0; i < maxCount; i++) {
      const s = new Sweet();
      // build one real model per kind on first use, then clone materials/geometry are shared
      s.group.userData.models = {} as Record<SweetKind, THREE.Group>;
      this.pool.push(s);
      this.root.add(s.group);
    }
  }

  /** Lazily build (once), attach and toggle the model for a kind onto a pooled sweet. */
  private modelFor(s: Sweet, kind: SweetKind): void {
    const models = s.group.userData.models as Record<string, THREE.Group | undefined>;
    if (!models[kind]) {
      const m = FACTORIES[kind]();
      m.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          this.disposables.push(o.geometry);
          const mat = o.material;
          if (Array.isArray(mat)) this.disposables.push(...mat); else this.disposables.push(mat);
        }
      });
      s.group.add(m); // every built model stays attached; visibility selects the active one
      models[kind] = m;
    }
    for (const k of Object.keys(models)) {
      if (models[k]) models[k]!.visible = k === kind;
    }
  }

  /** Spawn one sweet; no-op when the pool is exhausted. Pass x/y to place it (title decoration). */
  spawn(kind: SweetKind, vy: number, x?: number, y?: number): void {
    const s = this.pool.find((p) => !p.alive);
    if (!s) return;
    s.alive = true;
    s.reset();
    s.kind = kind;
    s.vy = vy;
    s.swayPhase = Math.random() * Math.PI * 2;
    s.swayAmp = 0.25 + Math.random() * 0.35;
    s.spin = (0.6 + Math.random() * 1.2) * (Math.random() < 0.5 ? -1 : 1);
    const px = x ?? (Math.random() * 2 - 1) * STAGE.SPAWN_X;
    const py = y ?? STAGE.SPAWN_Y + Math.random() * 1.2;
    s.group.position.set(px, py, 0);
    s.group.rotation.set(0, Math.random() * Math.PI * 2, 0);
    this.modelFor(s, kind);
  }

  /** Advance all sweets. Returns events for the frame (reused arrays — consume immediately). */
  update(dt: number, t: number, catcherX: number): { caught: SweetEvent[]; missed: SweetEvent[] } {
    const caught: SweetEvent[] = [];
    const missed: SweetEvent[] = [];
    for (const s of this.pool) {
      if (!s.alive) continue;
      s.group.position.y -= s.vy * dt;
      s.group.position.x += Math.sin(t * 2 + s.swayPhase) * s.swayAmp * dt;
      const dx = s.group.position.x - catcherX;
      const y = s.group.position.y;
      if (y >= STAGE.CATCH_Y_LOW && y <= STAGE.CATCH_Y_HIGH && Math.abs(dx) <= STAGE.CATCH_DX) {
        caught.push({ kind: s.kind, x: s.group.position.x, y });
        s.release();
      } else if (y <= STAGE.MISS_Y) {
        missed.push({ kind: s.kind, x: s.group.position.x, y });
        s.release();
      }
    }
    return { caught, missed };
  }

  idleFloat(dt: number, t: number): void {
    // gentle decorative bobbing while on the title screen
    for (const s of this.pool) {
      if (!s.alive) continue;
      s.group.position.y += Math.sin(t + s.swayPhase) * dt * 0.3;
      s.group.rotation.y += s.spin * dt * 0.3;
    }
  }

  clear(): void {
    for (const s of this.pool) s.release();
  }

  count(): number {
    return this.pool.reduce((n, s) => n + (s.alive ? 1 : 0), 0);
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.root.removeFromParent();
  }
}

export function rollKind(): SweetKind {
  let r = Math.random();
  for (const [kind, weight] of SPAWN_TABLE) {
    r -= weight;
    if (r <= 0) return kind;
  }
  return "macaron";
}
