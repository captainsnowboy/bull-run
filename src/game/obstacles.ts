/**
 * Obstacle system & Pattern Director:
 * - Pooled obstacles with ink-outlined comic art (and light rim contrast on dark palettes).
 * - All 24 curated patterns (IDs 0..23) with attached coin arcs, duck strips, zigzags,
 *   9-coin crescent bull-horn coin shows, and rare Gold Bars.
 * - Full anti-frustration Director: target difficulty min(5, 1 + t/22), breather after 5
 *   obstacle patterns, coinShow <= 25%, no same ID 3x, no same type 3x, no back-to-back
 *   Hard (D4/D5), spacing 1.15s -> 0.65s + variance, location multipliers, Mulberry32 PRNG.
 * - Shield / Magnet power-up spawner every 30-40 s in inter-pattern gaps.
 */

import type { PickupKind } from './pickups';

export type ObstacleKind =
  | 'brick1'
  | 'brick2'
  | 'brick3'
  | 'candle'
  | 'bearTrap'
  | 'banner'
  | 'wreckingBall'
  | 'pigeon'
  | 'plane'
  | 'trader';

export type PatternType = 'jump' | 'duck' | 'mixed' | 'rest' | 'coinShow';

export interface Obstacle {
  active: boolean;
  kind: ObstacleKind;
  x: number;
  prevX: number;
  y: number;
  w: number;
  h: number;
  /** Extra leftward speed in world px/s (runners and birds come faster than the road). */
  vx: number;
  phase: number;
  variant: number;
  ropeLen: number;
  hit: boolean;
  /** Close-call tracking: true once obstacle passed behind bull without hitting. */
  cleared: boolean;
  /** Minimum clearance distance (css px) recorded while horizontally overlapping the bull. */
  minClearance: number;
}

export interface Director {
  enabled: boolean;
  time: number;
  timer: number;
  rng: number;
  lastIds: [number, number];
  lastTypes: [PatternType | '', PatternType | ''];
  lastDifficulty: number;
  consecutiveObstaclePatterns: number;
  totalPatterns: number;
  coinShowCount: number;
  spawned: number;
  powerupTimer: number;
  overheadFreqMult: number;
  coinShowWeight: number;
}

export interface PickupSpawner {
  spawnCoin: (x: number, y: number, groupId: number) => void;
  spawnGoldBar: (x: number, y: number) => void;
  spawnPowerup: (kind: Extract<PickupKind, 'shield' | 'magnet'>, x: number, y: number) => void;
  beginGroup: (total: number) => number;
}

export interface ObstacleWorld {
  ws: number; // css px per world px
  groundY: number;
  viewportW: number;
  scrollSpeed: number; // css px/s
  runBodyH: number; // standing hitbox height, css px
  pickups?: PickupSpawner;
}

export function createObstaclePool(n = 18): Obstacle[] {
  const pool: Obstacle[] = [];
  for (let i = 0; i < n; i++) {
    pool.push({
      active: false,
      kind: 'brick1',
      x: 0,
      prevX: 0,
      y: 0,
      w: 0,
      h: 0,
      vx: 0,
      phase: 0,
      variant: 0,
      ropeLen: 0,
      hit: false,
      cleared: false,
      minClearance: Infinity,
    });
  }
  return pool;
}

export function createDirector(seed = 0x1badf00d): Director {
  return {
    enabled: false,
    time: 0,
    timer: 1.6,
    rng: seed >>> 0,
    lastIds: [-1, -1],
    lastTypes: ['', ''],
    lastDifficulty: 0,
    consecutiveObstaclePatterns: 0,
    totalPatterns: 0,
    coinShowCount: 0,
    spawned: 0,
    powerupTimer: 30,
    overheadFreqMult: 1,
    coinShowWeight: 1,
  };
}

export function resetObstacles(
  pool: Obstacle[],
  d: Director,
  seed?: number,
  mods?: { overheadFreqMult?: number; coinShowWeight?: number },
): void {
  for (let i = 0; i < pool.length; i++) {
    pool[i].active = false;
    pool[i].hit = false;
    pool[i].cleared = false;
    pool[i].minClearance = Infinity;
  }
  d.time = 0;
  d.timer = 1.9;
  if (seed !== undefined) d.rng = (seed >>> 0) || 0x1badf00d;
  d.lastIds[0] = -1;
  d.lastIds[1] = -1;
  d.lastTypes[0] = '';
  d.lastTypes[1] = '';
  d.lastDifficulty = 0;
  d.consecutiveObstaclePatterns = 0;
  d.totalPatterns = 0;
  d.coinShowCount = 0;
  d.spawned = 0;
  d.overheadFreqMult = mods?.overheadFreqMult ?? 1;
  d.coinShowWeight = mods?.coinShowWeight ?? 1;
  // First Shield or Magnet arrives between 30 and 40 s
  d.powerupTimer = 30 + rand(d) * 10;
}

/** Deterministic Mulberry32 PRNG step (also used for Daily Runs). */
export function rand(d: Director): number {
  d.rng = (d.rng + 0x6d2b79f5) >>> 0;
  let t = d.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function alloc(pool: Obstacle[]): Obstacle | null {
  for (let i = 0; i < pool.length; i++) if (!pool[i].active) return pool[i];
  return null;
}

/** World-unit sizes (bull is ~293 x 275 world px; standing top = 236, duck top = 142 above ground). */
const SIZES: Record<ObstacleKind, [number, number]> = {
  // Ground obstacles clearable cleanly over the jump clip peak (~68 world px)
  brick1: [58, 40],
  brick2: [62, 46],
  brick3: [72, 46],
  candle: [46, 62],
  bearTrap: [78, 36],
  banner: [220, 82],
  wreckingBall: [112, 112],
  pigeon: [84, 52],
  plane: [94, 44],
  trader: [62, 88],
};
const OVERHEAD_BOTTOM_WORLD = 178; // clears ducking bull (142), hits standing or jumping one

function put(
  pool: Obstacle[],
  w: ObstacleWorld,
  kind: ObstacleKind,
  dx: number,
  opts: { lift?: number; vx?: number; variant?: number; phase?: number } = {},
): Obstacle | null {
  const o = alloc(pool);
  if (!o) return null;
  const [sw, sh] = SIZES[kind];
  o.active = true;
  o.kind = kind;
  o.hit = false;
  o.cleared = false;
  o.minClearance = Infinity;
  o.w = sw * w.ws;
  o.h = sh * w.ws;
  o.x = w.viewportW + 64 + dx;
  o.prevX = o.x;
  o.vx = opts.vx ?? 0;
  o.variant = opts.variant ?? 0;
  o.phase = opts.phase ?? 0;
  o.ropeLen = 0;
  const overhead = kind === 'banner' || kind === 'pigeon' || kind === 'plane' || kind === 'wreckingBall';
  if (kind === 'banner') {
    o.y = w.groundY - (OVERHEAD_BOTTOM_WORLD + sh) * w.ws;
  } else if (kind === 'wreckingBall') {
    const bottom = w.groundY - OVERHEAD_BOTTOM_WORLD * w.ws;
    o.ropeLen = Math.max(40, bottom - o.h / 2);
    o.y = bottom - o.h;
  } else if (overhead) {
    const lift = opts.lift ?? OVERHEAD_BOTTOM_WORLD + 6;
    o.y = w.groundY - (lift + sh) * w.ws;
  } else {
    o.y = w.groundY - o.h;
  }
  return o;
}

// ---------------------------------------------------------------------------
// Coin path helpers (aligned cleanly to bull jump/duck/run heights)
// ---------------------------------------------------------------------------

function spawnArc(w: ObstacleWorld, centerDx: number, count: number, spanWorld: number, peakWorld: number): void {
  const pk = w.pickups;
  if (!pk || count <= 0) return;
  const gid = count >= 3 ? pk.beginGroup(count) : 0;
  const baseX = w.viewportW + 64 + centerDx;
  const baseH = 92; // runnable/low jump height
  for (let i = 0; i < count; i++) {
    const u = count === 1 ? 0.5 : i / (count - 1);
    const x = baseX + (u - 0.5) * spanWorld * w.ws;
    const parabola = 4 * u * (1 - u);
    const y = w.groundY - (baseH + parabola * peakWorld) * w.ws;
    pk.spawnCoin(x, y, gid);
  }
}

function spawnLowStrip(w: ObstacleWorld, startDx: number, count: number, stepWorld = 64, heightWorld = 66): void {
  const pk = w.pickups;
  if (!pk || count <= 0) return;
  const gid = count >= 3 ? pk.beginGroup(count) : 0;
  const baseX = w.viewportW + 64 + startDx;
  const y = w.groundY - heightWorld * w.ws;
  for (let i = 0; i < count; i++) {
    pk.spawnCoin(baseX + i * stepWorld * w.ws, y, gid);
  }
}

function spawnZigzag(w: ObstacleWorld, startDx: number, count: number, stepWorld = 72): void {
  const pk = w.pickups;
  if (!pk || count <= 0) return;
  const gid = count >= 3 ? pk.beginGroup(count) : 0;
  const baseX = w.viewportW + 64 + startDx;
  for (let i = 0; i < count; i++) {
    const high = i % 2 === 1;
    const y = w.groundY - (high ? 185 : 88) * w.ws;
    pk.spawnCoin(baseX + i * stepWorld * w.ws, y, gid);
  }
}

/** 9-coin upward bull-horn crescent (signature reward show!). */
function spawnBullHornShow(w: ObstacleWorld, startDx: number): void {
  const pk = w.pickups;
  if (!pk) return;
  const count = 9;
  const gid = pk.beginGroup(count);
  const baseX = w.viewportW + 64 + startDx;
  const spanW = 460 * w.ws;
  for (let i = 0; i < count; i++) {
    const u = i / (count - 1); // 0..1
    const horn = (u - 0.5) * 2; // -1..1 -> high at tips, low in middle (bull horns!)
    const hWorld = 90 + horn * horn * 125;
    pk.spawnCoin(baseX + u * spanW, w.groundY - hWorld * w.ws, gid);
  }
}

function spawnGold(w: ObstacleWorld, dx: number, heightWorld = 165): void {
  const pk = w.pickups;
  if (!pk) return;
  pk.spawnGoldBar(w.viewportW + 64 + dx, w.groundY - heightWorld * w.ws);
}

// ---------------------------------------------------------------------------
// 24 Curated Patterns (IDs 0..23 matching BULL_RUN_CLASSIC_GAME_GUIDE.md §5)
// ---------------------------------------------------------------------------

interface Pattern {
  id: number;
  difficulty: 1 | 2 | 3 | 4 | 5;
  type: PatternType;
  weight: number;
  build: (pool: Obstacle[], w: ObstacleWorld, d: Director) => number;
}

const sp = (w: ObstacleWorld, secs: number) => Math.max(120 * w.ws, w.scrollSpeed * secs);

const PATTERNS: readonly Pattern[] = [
  // 0: Single low brick wall + 5-coin arc (D1, jump)
  {
    id: 0, difficulty: 1, type: 'jump', weight: 3,
    build: (p, w) => {
      const o = put(p, w, 'brick1', 0, { variant: 0 });
      spawnArc(w, (o ? o.w * 0.5 : 30 * w.ws), 5, 220, 125);
      return 0.45;
    },
  },
  // 1: Single red candle + 5-coin arc (D1, jump)
  {
    id: 1, difficulty: 1, type: 'jump', weight: 3,
    build: (p, w) => {
      const o = put(p, w, 'candle', 0);
      spawnArc(w, (o ? o.w * 0.5 : 24 * w.ws), 5, 210, 130);
      return 0.45;
    },
  },
  // 2: Single hanging banner + 5-coin duck strip (D1, duck)
  {
    id: 2, difficulty: 1, type: 'duck', weight: 3,
    build: (p, w, d) => {
      put(p, w, 'banner', 0, { variant: Math.floor(rand(d) * 3) });
      spawnLowStrip(w, -10 * w.ws, 5, 58, 66);
      return 0.55;
    },
  },
  // 3: Single medium brick + 5-coin arc (D1, jump)
  {
    id: 3, difficulty: 1, type: 'jump', weight: 2.5,
    build: (p, w) => {
      const o = put(p, w, 'brick2', 0, { variant: 1 });
      spawnArc(w, (o ? o.w * 0.5 : 31 * w.ws), 5, 230, 132);
      return 0.48;
    },
  },
  // 4: 4-coin flat ground strip (D1, rest)
  {
    id: 4, difficulty: 1, type: 'rest', weight: 2,
    build: (_p, w) => {
      spawnLowStrip(w, 20 * w.ws, 4, 68, 86);
      return 0.5;
    },
  },
  // 5: 2-pigeon flock + 5-coin duck strip (D2, duck)
  {
    id: 5, difficulty: 2, type: 'duck', weight: 2.6,
    build: (p, w, d) => {
      for (let i = 0; i < 2; i++) {
        put(p, w, 'pigeon', sp(w, 0.17) * i, { vx: 210, lift: 178 + i * 14, phase: rand(d) * 6 });
      }
      spawnLowStrip(w, -12 * w.ws, 5, 56, 64);
      return 0.65;
    },
  },
  // 6: Bear trap + 5-coin arc (D2, jump)
  {
    id: 6, difficulty: 2, type: 'jump', weight: 2.5,
    build: (p, w) => {
      const o = put(p, w, 'bearTrap', 0);
      spawnArc(w, (o ? o.w * 0.5 : 39 * w.ws), 5, 230, 128);
      return 0.48;
    },
  },
  // 7: 2 low bricks (0.85s apart) + coin arc over each (D2, jump)
  {
    id: 7, difficulty: 2, type: 'jump', weight: 2.4,
    build: (p, w) => {
      const gap = sp(w, 0.85);
      const o1 = put(p, w, 'brick1', 0);
      const o2 = put(p, w, 'brick1', gap);
      spawnArc(w, o1 ? o1.w * 0.5 : 29 * w.ws, 4, 190, 122);
      spawnArc(w, gap + (o2 ? o2.w * 0.5 : 29 * w.ws), 4, 190, 122);
      return 1.25;
    },
  },
  // 8: Running trader + 5-coin arc (D2, jump)
  {
    id: 8, difficulty: 2, type: 'jump', weight: 2.4,
    build: (p, w) => {
      put(p, w, 'trader', 0, { vx: 220 });
      spawnArc(w, -18 * w.ws, 5, 210, 134);
      return 0.6;
    },
  },
  // 9: 6-coin zigzag + 25% Gold Bar (D2, coinShow)
  {
    id: 9, difficulty: 2, type: 'coinShow', weight: 1.8,
    build: (_p, w, d) => {
      spawnZigzag(w, 20 * w.ws, 6, 70);
      if (rand(d) < 0.25) {
        spawnGold(w, 20 * w.ws + 6 * 70 * w.ws, 160);
      }
      return 0.85;
    },
  },
  // 10: Candle -> 0.88s -> Banner (jump then duck) (D3, mixed)
  {
    id: 10, difficulty: 3, type: 'mixed', weight: 2.3,
    build: (p, w, d) => {
      const gap = sp(w, 0.88);
      const c = put(p, w, 'candle', 0);
      put(p, w, 'banner', gap, { variant: Math.floor(rand(d) * 3) });
      spawnArc(w, c ? c.w * 0.5 : 23 * w.ws, 4, 190, 128);
      spawnLowStrip(w, gap, 4, 58, 66);
      return 1.38;
    },
  },
  // 11: Banner -> 0.85s -> Medium brick (duck then jump) (D3, mixed)
  {
    id: 11, difficulty: 3, type: 'mixed', weight: 2.3,
    build: (p, w, d) => {
      const gap = sp(w, 0.85);
      put(p, w, 'banner', 0, { variant: Math.floor(rand(d) * 3) });
      const b = put(p, w, 'brick2', gap);
      spawnLowStrip(w, 0, 4, 56, 66);
      spawnArc(w, gap + (b ? b.w * 0.5 : 31 * w.ws), 4, 200, 130);
      return 1.35;
    },
  },
  // 12: Swinging wrecking ball + 5-coin duck strip (D3, duck)
  {
    id: 12, difficulty: 3, type: 'duck', weight: 2.2,
    build: (p, w) => {
      put(p, w, 'wreckingBall', 0);
      spawnLowStrip(w, -20 * w.ws, 5, 52, 64);
      return 0.65;
    },
  },
  // 13: 2-plane formation + 5-coin duck strip (D3, duck)
  {
    id: 13, difficulty: 3, type: 'duck', weight: 2.2,
    build: (p, w, d) => {
      for (let i = 0; i < 2; i++) {
        put(p, w, 'plane', sp(w, 0.2) * i, { vx: 170, variant: 1, lift: 176 + i * 16, phase: rand(d) * 6 });
      }
      spawnLowStrip(w, -10 * w.ws, 5, 58, 64);
      return 0.72;
    },
  },
  // 14: 2 candles (0.78s apart) + arcs (D3, jump)
  {
    id: 14, difficulty: 3, type: 'jump', weight: 2.1,
    build: (p, w) => {
      const gap = sp(w, 0.78);
      const c1 = put(p, w, 'candle', 0);
      const c2 = put(p, w, 'candle', gap);
      spawnArc(w, c1 ? c1.w * 0.5 : 23 * w.ws, 4, 185, 130);
      spawnArc(w, gap + (c2 ? c2.w * 0.5 : 23 * w.ws), 4, 185, 130);
      return 1.2;
    },
  },
  // 15: Tall brick + 5-coin arc (D3, jump)
  {
    id: 15, difficulty: 3, type: 'jump', weight: 2.1,
    build: (p, w) => {
      const b = put(p, w, 'brick3', 0, { variant: 2 });
      spawnArc(w, b ? b.w * 0.5 : 36 * w.ws, 5, 240, 140);
      return 0.55;
    },
  },
  // 16: 9-coin crescent bull-horn show (D3, coinShow)
  {
    id: 16, difficulty: 3, type: 'coinShow', weight: 1.9,
    build: (_p, w) => {
      spawnBullHornShow(w, 16 * w.ws);
      return 0.95;
    },
  },
  // 17: Low brick -> 0.78s -> Candle -> 0.78s -> Medium brick (D4, jump)
  {
    id: 17, difficulty: 4, type: 'jump', weight: 1.9,
    build: (p, w) => {
      const g1 = sp(w, 0.78);
      const g2 = sp(w, 1.56);
      const o1 = put(p, w, 'brick1', 0);
      const o2 = put(p, w, 'candle', g1);
      const o3 = put(p, w, 'brick2', g2);
      spawnArc(w, o1 ? o1.w * 0.5 : 29 * w.ws, 3, 150, 122);
      spawnArc(w, g1 + (o2 ? o2.w * 0.5 : 23 * w.ws), 3, 150, 130);
      spawnArc(w, g2 + (o3 ? o3.w * 0.5 : 31 * w.ws), 3, 150, 130);
      return 1.95;
    },
  },
  // 18: Bear trap -> 0.80s -> Banner -> 0.80s -> Trader (D4, mixed)
  {
    id: 18, difficulty: 4, type: 'mixed', weight: 1.9,
    build: (p, w, d) => {
      const g1 = sp(w, 0.8);
      const g2 = sp(w, 1.65);
      const t = put(p, w, 'bearTrap', 0);
      put(p, w, 'banner', g1, { variant: Math.floor(rand(d) * 3) });
      put(p, w, 'trader', g2, { vx: 230 });
      spawnArc(w, t ? t.w * 0.5 : 39 * w.ws, 4, 180, 128);
      spawnLowStrip(w, g1, 4, 56, 64);
      return 2.05;
    },
  },
  // 19: Gold Bar flanked by 3+3 coins (D4, coinShow)
  {
    id: 19, difficulty: 4, type: 'coinShow', weight: 1.6,
    build: (_p, w) => {
      spawnLowStrip(w, 0, 3, 62, 118);
      spawnGold(w, 224 * w.ws, 178);
      spawnLowStrip(w, 290 * w.ws, 3, 62, 118);
      return 0.92;
    },
  },
  // 20: 3-pigeon flock -> 0.82s -> Bear trap (D4, mixed)
  {
    id: 20, difficulty: 4, type: 'mixed', weight: 1.9,
    build: (p, w, d) => {
      for (let i = 0; i < 3; i++) {
        put(p, w, 'pigeon', sp(w, 0.14) * i, { vx: 225, lift: 178 + i * 11, phase: rand(d) * 6 });
      }
      const g1 = sp(w, 0.92);
      const trap = put(p, w, 'bearTrap', g1);
      spawnLowStrip(w, -6 * w.ws, 4, 56, 64);
      spawnArc(w, g1 + (trap ? trap.w * 0.5 : 39 * w.ws), 4, 195, 130);
      return 1.45;
    },
  },
  // 21: Wrecking ball -> 0.85s -> Tall brick (D5, mixed)
  {
    id: 21, difficulty: 5, type: 'mixed', weight: 1.7,
    build: (p, w) => {
      put(p, w, 'wreckingBall', 0);
      const g1 = sp(w, 0.85);
      const b = put(p, w, 'brick3', g1, { variant: 2 });
      spawnLowStrip(w, -16 * w.ws, 4, 52, 64);
      spawnArc(w, g1 + (b ? b.w * 0.5 : 36 * w.ws), 5, 220, 140);
      return 1.38;
    },
  },
  // 22: 2 traders (0.75s apart) + high coin arcs (D5, jump)
  {
    id: 22, difficulty: 5, type: 'jump', weight: 1.7,
    build: (p, w) => {
      const g1 = sp(w, 0.78);
      put(p, w, 'trader', 0, { vx: 250 });
      put(p, w, 'trader', g1, { vx: 250 });
      spawnArc(w, -10 * w.ws, 4, 180, 138);
      spawnArc(w, g1 - 10 * w.ws, 4, 180, 138);
      return 1.35;
    },
  },
  // 23: Bear trap -> 0.75s -> 3-plane -> 0.75s -> Candle (D5, mixed)
  {
    id: 23, difficulty: 5, type: 'mixed', weight: 1.6,
    build: (p, w, d) => {
      const g1 = sp(w, 0.82);
      const g2 = sp(w, 1.72);
      const t = put(p, w, 'bearTrap', 0);
      for (let i = 0; i < 3; i++) {
        put(p, w, 'plane', g1 + sp(w, 0.14) * i, { vx: 185, variant: 1, lift: 176 + i * 12, phase: rand(d) * 6 });
      }
      const c = put(p, w, 'candle', g2);
      spawnArc(w, t ? t.w * 0.5 : 39 * w.ws, 3, 170, 128);
      spawnLowStrip(w, g1, 4, 56, 64);
      spawnArc(w, g2 + (c ? c.w * 0.5 : 23 * w.ws), 4, 185, 132);
      return 2.15;
    },
  },
];

export function spawnIfDue(pool: Obstacle[], d: Director, w: ObstacleWorld, dt: number): void {
  if (!d.enabled) return;
  d.time += dt;
  d.timer -= dt;
  d.powerupTimer -= dt;
  if (d.timer > 0) return;

  // Target difficulty ramps smoothly from 1 to 5 over ~88 s: min(5, 1 + t / 22)
  const targetD = Math.min(5, 1 + d.time / 22);
  const maxAllowedD = Math.min(5, Math.ceil(targetD + 0.35));
  const mustBreather = d.consecutiveObstaclePatterns >= 5;
  const coinShowRatio = d.totalPatterns > 0 ? d.coinShowCount / d.totalPatterns : 0;
  const allowCoinShow = mustBreather || coinShowRatio < 0.25;
  const disallowHard = d.lastDifficulty >= 4;

  // Compute weighted eligibility
  let totalWeight = 0;
  const eligible: { pat: Pattern; w: number }[] = [];

  for (let i = 0; i < PATTERNS.length; i++) {
    const pat = PATTERNS[i];
    if (pat.difficulty > maxAllowedD) continue;
    if (mustBreather && pat.type !== 'rest' && pat.type !== 'coinShow') continue;
    if (!mustBreather && pat.type === 'coinShow' && !allowCoinShow) continue;
    if (disallowHard && pat.difficulty >= 4) continue;
    // Never same pattern ID 3 times in a row
    if (d.lastIds[0] === pat.id && d.lastIds[1] === pat.id) continue;
    // Never same pattern type 3 times in a row (unless breather forced)
    if (!mustBreather && d.lastTypes[0] === pat.type && d.lastTypes[1] === pat.type) continue;

    // Smooth proximity weighting toward targetD
    const dist = Math.abs(pat.difficulty - targetD);
    let wt = pat.weight / (1 + dist * 0.65);
    // Avoid immediate exact repeat where possible
    if (d.lastIds[0] === pat.id) wt *= 0.25;
    // Apply location modifiers
    if (pat.type === 'duck' || pat.type === 'mixed') wt *= d.overheadFreqMult;
    if (pat.type === 'coinShow') wt *= d.coinShowWeight;

    eligible.push({ pat, w: wt });
    totalWeight += wt;
  }

  let pick: Pattern = PATTERNS[0];
  if (eligible.length > 0 && totalWeight > 0) {
    let r = rand(d) * totalWeight;
    pick = eligible[eligible.length - 1].pat;
    for (let i = 0; i < eligible.length; i++) {
      r -= eligible[i].w;
      if (r <= 0) {
        pick = eligible[i].pat;
        break;
      }
    }
  }

  const dur = pick.build(pool, w, d);

  // Record anti-frustration history
  d.lastIds[1] = d.lastIds[0];
  d.lastIds[0] = pick.id;
  d.lastTypes[1] = d.lastTypes[0];
  d.lastTypes[0] = pick.type;
  d.lastDifficulty = pick.difficulty;
  d.totalPatterns++;
  d.spawned++;
  if (pick.type === 'rest' || pick.type === 'coinShow') {
    d.consecutiveObstaclePatterns = 0;
    if (pick.type === 'coinShow') d.coinShowCount++;
  } else {
    d.consecutiveObstaclePatterns++;
  }

  // Inter-pattern spacing tightens 1.15 s -> 0.65 s + 0.08..0.32 s variance
  const ramp = Math.min(1, d.time / 95);
  const baseRest = 1.15 - 0.5 * ramp;
  const variance = 0.08 + rand(d) * 0.24;
  const rest = baseRest + variance;
  d.timer = dur + rest;

  // Power-up spawner: Shield or Magnet (50/50) every 30-40 s placed in the safe gap after pattern
  if (d.powerupTimer <= 0 && w.pickups) {
    const kind = rand(d) < 0.5 ? 'shield' : 'magnet';
    const px = w.viewportW + 64 + sp(w, dur + rest * 0.45);
    const py = w.groundY - 125 * w.ws;
    w.pickups.spawnPowerup(kind, px, py);
    d.powerupTimer = 30 + rand(d) * 10;
  }
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Collision rect (css px). Birds and runners are forgiving. */
export function obstacleRect(o: Obstacle, ws: number, out: Rect): Rect {
  switch (o.kind) {
    case 'wreckingBall': {
      const ang = Math.sin(o.phase) * 0.26;
      const cx = o.x + o.w / 2 + Math.sin(ang) * o.ropeLen * 0.45;
      const r = o.w * 0.38;
      out.x = cx - r;
      out.w = r * 2;
      out.y = o.y + o.h * 0.12;
      out.h = o.h * 0.78;
      return out;
    }
    case 'candle':
      out.x = o.x + o.w * 0.1;
      out.w = o.w * 0.8;
      out.y = o.y + o.h * 0.28;
      out.h = o.h * 0.7;
      return out;
    case 'pigeon':
    case 'plane':
      out.x = o.x + o.w * 0.14;
      out.w = o.w * 0.72;
      out.y = o.y + o.h * 0.12;
      out.h = o.h * 0.76;
      return out;
    case 'trader':
      // Legs and briefcase only: the bull hurdles the trader cleanly
      out.x = o.x + o.w * 0.2;
      out.w = o.w * 0.6;
      out.y = o.y + o.h * 0.56;
      out.h = o.h * 0.44;
      return out;
    default:
      out.x = o.x + o.w * 0.08;
      out.w = o.w * 0.84;
      out.y = o.y + o.h * 0.06;
      out.h = o.h * 0.94;
      return out;
  }
  void ws;
}

export function moveObstacles(pool: Obstacle[], dt: number, scrollSpeed: number, ws: number): void {
  for (let i = 0; i < pool.length; i++) {
    const o = pool[i];
    if (!o.active) continue;
    o.prevX = o.x;
    o.x -= (scrollSpeed + o.vx * ws) * dt;
    o.phase += dt * (o.kind === 'wreckingBall' ? 2.4 : o.kind === 'trader' ? 17 : 13);
    if (o.x + o.w < -160 * Math.max(0.4, ws)) o.active = false;
  }
}

// ---------------------------------------------------------------------------------------------
// Art (all vector, no gradients / blur): ink outline, flat fills, light contrast rim on dark
// palettes so every obstacle stays crystal-clear on night & storm.
// ---------------------------------------------------------------------------------------------

const INK = '#0E0D0C';
const CREAM = '#E8DFC9';
const STAMP = '#C23B22';
const BRONZE = '#C97B1A';
const GOLD = '#F2B24A';

function inkW(ws: number): number {
  return Math.max(2, 3.2 * ws);
}

function drawBricks(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  if (isDark) {
    ctx.strokeStyle = 'rgba(232,223,201,0.55)';
    ctx.lineWidth = inkW(ws) + 2.5;
    ctx.strokeRect(o.x, o.y, o.w, o.h);
  }
  const rows = o.kind === 'brick1' ? 3 : o.kind === 'brick2' ? 4 : 5;
  const rh = o.h / rows;
  const lw = inkW(ws) * 0.8;
  ctx.lineWidth = lw;
  ctx.lineJoin = 'miter';
  for (let r = 0; r < rows; r++) {
    const y = o.y + o.h - (r + 1) * rh;
    const offset = r % 2 === 0;
    const segs = offset ? [0.5, 0.5] : [0.26, 0.5, 0.24];
    let cx = o.x;
    for (let k = 0; k < segs.length; k++) {
      const sw = o.w * segs[k];
      const tone = (r + k) % 3;
      ctx.fillStyle = tone === 0 ? '#C04E30' : tone === 1 ? '#A63E24' : '#CE5C34';
      ctx.fillRect(cx, y, sw, rh);
      ctx.fillStyle = 'rgba(255,214,170,0.38)';
      ctx.fillRect(cx, y, sw, Math.max(1.5, rh * 0.16));
      ctx.fillStyle = 'rgba(40,10,6,0.28)';
      ctx.fillRect(cx, y + rh * 0.8, sw, rh * 0.2);
      ctx.strokeStyle = INK;
      ctx.strokeRect(cx, y, sw, rh);
      cx += sw;
    }
  }
  ctx.lineWidth = inkW(ws);
  ctx.strokeStyle = INK;
  ctx.strokeRect(o.x, o.y, o.w, o.h);
}

function drawCandle(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const wickW = Math.max(5, 7 * ws);
  const cx = o.x + o.w / 2;
  const wickTop = o.h * 0.2;
  const bodyTop = o.y + wickTop;
  const bodyH = o.h - wickTop - o.h * 0.04;
  if (isDark) {
    ctx.strokeStyle = 'rgba(242,178,74,0.5)';
    ctx.lineWidth = inkW(ws) + 2.5;
    ctx.strokeRect(o.x, bodyTop, o.w, bodyH);
  }
  ctx.lineWidth = inkW(ws);
  ctx.strokeStyle = INK;
  ctx.fillStyle = CREAM;
  ctx.fillRect(cx - wickW / 2, o.y - o.h * 0.1, wickW, o.h * 1.14);
  ctx.strokeRect(cx - wickW / 2, o.y - o.h * 0.1, wickW, o.h * 1.14);
  ctx.fillStyle = STAMP;
  ctx.fillRect(o.x, bodyTop, o.w, bodyH);
  ctx.fillStyle = '#8f2716';
  ctx.fillRect(o.x + o.w * 0.66, bodyTop, o.w * 0.34, bodyH);
  ctx.fillStyle = 'rgba(255,190,170,0.55)';
  ctx.fillRect(o.x + o.w * 0.12, bodyTop + 4 * ws, o.w * 0.14, bodyH - 8 * ws);
  ctx.strokeRect(o.x, bodyTop, o.w, bodyH);
  const ay = bodyTop + bodyH * 0.5;
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(cx - o.w * 0.26, ay - 6 * ws);
  ctx.lineTo(cx + o.w * 0.26, ay - 6 * ws);
  ctx.lineTo(cx, ay + 9 * ws);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = inkW(ws) * 0.6;
  ctx.stroke();
}

function drawTrap(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  ctx.lineWidth = inkW(ws);
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  const baseH = o.h * 0.42;
  const by = o.y + o.h - baseH;
  if (isDark) {
    ctx.strokeStyle = 'rgba(232,223,201,0.5)';
    ctx.lineWidth = inkW(ws) + 2;
    ctx.strokeRect(o.x, by, o.w, baseH);
    ctx.strokeStyle = INK;
    ctx.lineWidth = inkW(ws);
  }
  ctx.fillStyle = '#555E68';
  ctx.fillRect(o.x, by, o.w, baseH);
  ctx.fillStyle = '#2F363D';
  ctx.fillRect(o.x + o.w * 0.7, by, o.w * 0.3, baseH);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(o.x + 3, by + 2, o.w * 0.5, 3 * ws);
  ctx.strokeRect(o.x, by, o.w, baseH);
  const teeth = 6;
  const tw = (o.w - 6 * ws) / teeth;
  ctx.fillStyle = CREAM;
  for (let t = 0; t < teeth; t++) {
    const tx = o.x + 3 * ws + t * tw;
    ctx.beginPath();
    ctx.moveTo(tx, by);
    ctx.lineTo(tx + tw * 0.5, o.y);
    ctx.lineTo(tx + tw, by);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.strokeStyle = BRONZE;
  ctx.lineWidth = Math.max(2, 2.2 * ws);
  ctx.beginPath();
  ctx.moveTo(o.x + o.w * 0.5, o.y + o.h);
  ctx.lineTo(o.x + o.w * 0.5 + o.w * 0.2, o.y + o.h - baseH * 0.6);
  ctx.stroke();
}

const BANNER_TEXT = ['SELL', 'BEAR MKT', 'DUMP'];

function drawBanner(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  ctx.lineWidth = inkW(ws);
  ctx.strokeStyle = INK;
  ctx.lineCap = 'round';
  const links = [o.x + o.w * 0.14, o.x + o.w * 0.86];
  for (const lx of links) {
    ctx.beginPath();
    ctx.moveTo(lx, -10);
    ctx.lineTo(lx, o.y + 2);
    ctx.stroke();
  }
  ctx.strokeStyle = BRONZE;
  ctx.lineWidth = Math.max(1.5, 1.8 * ws);
  ctx.setLineDash([5 * ws, 5 * ws]);
  for (const lx of links) {
    ctx.beginPath();
    ctx.moveTo(lx, -10);
    ctx.lineTo(lx, o.y + 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';

  if (isDark) {
    ctx.strokeStyle = 'rgba(242,178,74,0.65)';
    ctx.lineWidth = inkW(ws) + 2.5;
    ctx.strokeRect(o.x, o.y, o.w, o.h);
  }
  ctx.lineWidth = inkW(ws);
  ctx.strokeStyle = INK;
  ctx.fillStyle = '#171513';
  ctx.fillRect(o.x, o.y, o.w, o.h);
  ctx.fillStyle = STAMP;
  ctx.fillRect(o.x, o.y, o.w, o.h * 0.26);
  ctx.fillStyle = '#0E0D0C';
  ctx.fillRect(o.x + o.w * 0.84, o.y + o.h * 0.26, o.w * 0.16, o.h * 0.74);
  ctx.strokeRect(o.x, o.y, o.w, o.h);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = Math.max(1.5, 2 * ws);
  ctx.strokeRect(o.x + 5 * ws, o.y + 5 * ws, o.w - 10 * ws, o.h - 10 * ws);
  ctx.fillStyle = CREAM;
  ctx.font = `${Math.round(o.h * 0.52)}px Anton, Impact, 'Arial Narrow Bold', sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(BANNER_TEXT[o.variant % BANNER_TEXT.length], o.x + o.w * 0.45, o.y + o.h * 0.6);
  ctx.fillStyle = GOLD;
  for (const lx of links) {
    ctx.beginPath();
    ctx.arc(lx, o.y + 5 * ws, 2.4 * ws, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBall(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const ang = Math.sin(o.phase) * 0.26;
  const ax = o.x + o.w / 2;
  const cx = ax + Math.sin(ang) * o.ropeLen * 0.45;
  const cy = o.y + o.h / 2;
  const r = o.w * 0.5;
  ctx.strokeStyle = INK;
  ctx.lineWidth = inkW(ws) * 1.2;
  ctx.beginPath();
  ctx.moveTo(ax, -10);
  ctx.lineTo(cx, cy - r * 0.8);
  ctx.stroke();
  ctx.strokeStyle = BRONZE;
  ctx.lineWidth = Math.max(1.5, 2 * ws);
  ctx.setLineDash([6 * ws, 5 * ws]);
  ctx.beginPath();
  ctx.moveTo(ax, -10);
  ctx.lineTo(cx, cy - r * 0.8);
  ctx.stroke();
  ctx.setLineDash([]);

  if (isDark) {
    ctx.strokeStyle = 'rgba(232,223,201,0.55)';
    ctx.lineWidth = inkW(ws) + 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#424952';
  ctx.strokeStyle = INK;
  ctx.lineWidth = inkW(ws);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#232930';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.9, -0.6, 1.9);
  ctx.lineTo(cx, cy);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.32)';
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.35, cy - r * 0.4, r * 0.22, r * 0.12, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.fillRect(cx - 4 * ws, cy - r - 6 * ws, 8 * ws, 8 * ws);
  ctx.strokeRect(cx - 4 * ws, cy - r - 6 * ws, 8 * ws, 8 * ws);
}

function drawPigeon(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const cx = o.x + o.w * 0.5;
  const cy = o.y + o.h * 0.55;
  const s = o.w / 52;
  const flap = Math.sin(o.phase);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.lineWidth = inkW(ws) / s;
  ctx.strokeStyle = isDark ? CREAM : INK;
  ctx.lineJoin = 'round';
  ctx.fillStyle = '#7d8793';
  ctx.beginPath();
  ctx.moveTo(-4, -2);
  ctx.lineTo(8 + flap * 4, -22 - flap * 12);
  ctx.lineTo(18, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#6b7480';
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(30, -3);
  ctx.lineTo(28, 7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#a4adb7';
  ctx.beginPath();
  ctx.ellipse(2, 2, 19, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#c4ccd4';
  ctx.beginPath();
  ctx.ellipse(-2, 5, 12, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5fa39a';
  ctx.beginPath();
  ctx.ellipse(-14, -2, 6, 5, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#a4adb7';
  ctx.beginPath();
  ctx.arc(-20, -5, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#E3A33B';
  ctx.beginPath();
  ctx.moveTo(-26, -5);
  ctx.lineTo(-33, -3);
  ctx.lineTo(-26, -2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(-22, -6.5, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b4bdc7';
  ctx.beginPath();
  ctx.moveTo(-6, 0);
  ctx.lineTo(10 - flap * 3, 20 * (flap > 0 ? 0.6 : 1) + flap * -14 - 4);
  ctx.lineTo(22, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawPlane(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number): void {
  const bob = Math.sin(o.phase * 0.5) * 3 * ws;
  const x = o.x;
  const y = o.y + bob;
  ctx.lineWidth = inkW(ws) * 0.8;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(x, y + o.h * 0.5);
  ctx.lineTo(x + o.w, y);
  ctx.lineTo(x + o.w * 0.82, y + o.h);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#B8AF99';
  ctx.beginPath();
  ctx.moveTo(x, y + o.h * 0.5);
  ctx.lineTo(x + o.w * 0.82, y + o.h);
  ctx.lineTo(x + o.w * 0.9, y + o.h * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = STAMP;
  ctx.lineWidth = Math.max(1, 1.4 * ws);
  ctx.beginPath();
  ctx.moveTo(x + o.w * 0.3, y + o.h * 0.5);
  ctx.lineTo(x + o.w * 0.82, y + o.h * 0.2);
  ctx.stroke();
}

function drawTrader(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const s = o.h / 100;
  const cx = o.x + o.w / 2;
  const gy = o.y + o.h;
  const lift = Math.abs(Math.cos(o.phase)) * 5 * s;
  ctx.save();
  ctx.translate(cx, gy - lift);
  ctx.scale(-s, s);
  ctx.lineWidth = inkW(ws) / s;
  ctx.strokeStyle = isDark ? CREAM : INK;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const leg = (ph: number, col: string) => {
    const a = Math.sin(ph) * 0.9;
    const kx = Math.sin(a) * 22;
    const ky = -26 + Math.abs(Math.cos(a)) * 4;
    ctx.strokeStyle = isDark ? CREAM : INK;
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(0, -42);
    ctx.lineTo(kx, ky);
    ctx.lineTo(kx + (ph > 0 ? 8 : 14) * (a > 0 ? 1 : 0.5), a > 0 ? -4 : -2);
    ctx.stroke();
    ctx.strokeStyle = col;
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(0, -42);
    ctx.lineTo(kx, ky);
    ctx.lineTo(kx + (ph > 0 ? 8 : 14) * (a > 0 ? 1 : 0.5), a > 0 ? -4 : -2);
    ctx.stroke();
    ctx.fillStyle = '#1b1612';
    ctx.beginPath();
    ctx.ellipse(kx + 12, a > 0 ? -2 : -1, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  leg(o.phase + Math.PI, '#2b3957');
  ctx.lineWidth = 2.5;
  ctx.fillStyle = CREAM;
  ctx.strokeStyle = INK;
  for (let i = 0; i < 3; i++) {
    const px = -26 - i * 14 + Math.sin(o.phase * 0.7 + i) * 4;
    const py = -78 + i * 16 + Math.cos(o.phase * 0.5 + i) * 5;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.sin(o.phase * 0.6 + i * 2) * 0.7);
    ctx.fillRect(-7, -5, 14, 10);
    ctx.strokeRect(-7, -5, 14, 10);
    ctx.restore();
  }
  ctx.lineWidth = 3.4;
  ctx.strokeStyle = isDark ? CREAM : INK;
  ctx.fillStyle = '#344769';
  ctx.beginPath();
  ctx.moveTo(-12, -44);
  ctx.lineTo(12, -44);
  ctx.lineTo(15, -80);
  ctx.lineTo(-9, -82);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(-3, -80);
  ctx.lineTo(9, -80);
  ctx.lineTo(7, -58);
  ctx.lineTo(-1, -58);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = STAMP;
  ctx.beginPath();
  ctx.moveTo(2, -79);
  ctx.lineTo(6, -77);
  ctx.lineTo(5, -62);
  ctx.lineTo(2, -64);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#E8C7A0';
  ctx.beginPath();
  ctx.arc(3, -91, 10.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#2a1c12';
  ctx.beginPath();
  ctx.arc(2, -95, 10.5, Math.PI * 1.05, Math.PI * 1.95);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(8, -91, 1.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(10, -86, 3, 1.4, 0, 0, Math.PI * 2);
  ctx.fill();
  const arm = (ph: number) => {
    const a = Math.sin(ph) * 0.8;
    const hx = 6 + Math.sin(a) * 20;
    const hy = -62 + Math.abs(Math.cos(a)) * -6;
    ctx.strokeStyle = isDark ? CREAM : INK;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(2, -76);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.strokeStyle = '#344769';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(2, -76);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    return [hx, hy] as const;
  };
  const [bx, by] = arm(o.phase);
  ctx.fillStyle = '#8d5729';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.fillRect(bx - 4, by - 2, 20, 15);
  ctx.strokeRect(bx - 4, by - 2, 20, 15);
  leg(o.phase, '#344769');
  ctx.restore();
}

export function drawObstacle(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark = false): void {
  switch (o.kind) {
    case 'brick1':
    case 'brick2':
    case 'brick3':
      drawBricks(ctx, o, ws, isDark);
      break;
    case 'candle':
      drawCandle(ctx, o, ws, isDark);
      break;
    case 'bearTrap':
      drawTrap(ctx, o, ws, isDark);
      break;
    case 'banner':
      drawBanner(ctx, o, ws, isDark);
      break;
    case 'wreckingBall':
      drawBall(ctx, o, ws, isDark);
      break;
    case 'pigeon':
      drawPigeon(ctx, o, ws, isDark);
      break;
    case 'plane':
      drawPlane(ctx, o, ws);
      break;
    case 'trader':
      drawTrader(ctx, o, ws, isDark);
      break;
  }
}

/** Debris colours when an obstacle is smashed. */
export function debrisColors(kind: ObstacleKind): string[] {
  switch (kind) {
    case 'brick1':
    case 'brick2':
    case 'brick3':
      return ['#B5472B', '#942919', '#C4552F', '#0E0D0C'];
    case 'candle':
      return [STAMP, '#8f2716', CREAM];
    case 'pigeon':
      return ['#9aa3ad', '#e8e8e8', '#7d8793'];
    case 'plane':
      return [CREAM, '#B8AF99'];
    case 'trader':
      return [CREAM, '#2b3a55', '#E8C7A0'];
    case 'banner':
      return ['#171513', STAMP, GOLD];
    default:
      return ['#4D555E', CREAM, '#2F363D'];
  }
}
