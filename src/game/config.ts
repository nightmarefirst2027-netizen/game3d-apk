/**
 * config.ts — global tuning for Sweet Catch: palette, stage bounds, difficulty curve.
 */

export const PALETTE = {
  skyTop: 0xffd9e8,
  skyMid: 0xe9ddfb,
  skyBottom: 0xfff6e9,
  fog: 0xfff0f6,
  ground: 0xfff8ee,
  stage: 0xd8f0e4,
  stageRing: 0xffb7d5,
  cloud: 0xffffff,
  bunny: 0xfffdfd,
  bunnyInner: 0xffb7d5,
  bunnyBlush: 0xff9ec7,
  bunnyEye: 0x5b4636,
  basket: 0xcdebdd,
  basketRim: 0xffc9dd,
  macaron: 0xff9ec7,
  macaronCream: 0xfff3e2,
  cupcakeWrap: 0xffc9a3,
  frosting: 0xfff0f6,
  cherry: 0xff7b9c,
  donutDough: 0xf2c29b,
  donutFrost: 0xc9b6f5,
  heart: 0xff8fb3,
  star: 0xffd66b,
} as const;

export const STAGE = {
  /** Horizontal travel limit for the bunny (world units). */
  BOUND_X: 4.6,
  /** Sweets spawn within this x range. */
  SPAWN_X: 4.2,
  SPAWN_Y: 7.6,
  /** Miss line: a sweet at or below this height (and not caught) is lost. */
  MISS_Y: 0.32,
  /** Catch window: sweet y between these and |dx| < CATCH_DX counts as caught. */
  CATCH_Y_LOW: 0.5,
  CATCH_Y_HIGH: 1.5,
  CATCH_DX: 0.78,
} as const;

export const TUNE = {
  KEY_SPEED: 9.5,
  POINTER_LERP: 14,
  LIVES: 3,
  RAMP_TIME: 60, // seconds over which difficulty ramps up
  SPAWN_START: 1.05, // seconds between spawns at t=0
  SPAWN_END: 0.55,
  FALL_START: 2.3,
  FALL_END: 4.6,
  MAX_SWEETS: 22,
  COMBO_TIERS: [1, 2, 3, 4, 5], // score multiplier by consecutive catches
  COMBO_WINDOW: 2.2, // seconds to keep a combo alive between catches
} as const;

export const POINTS = {
  macaron: 10,
  donut: 12,
  cupcake: 15,
  heart: 20,
  star: 25,
} as const;

/** Weighted spawn table — must sum to 1. */
export const SPAWN_TABLE: ReadonlyArray<readonly [kind: keyof typeof POINTS, weight: number]> = [
  ["macaron", 0.3],
  ["donut", 0.25],
  ["cupcake", 0.2],
  ["heart", 0.15],
  ["star", 0.1],
];
