/**
 * V3 3D-Street Obstacle System & Pattern Director:
 * - Pooled obstacles: solid 3D ground hurdles (barricade, jersey barriers, traffic cones,
 *   wooden crates, fallen red candle, bear trap, 3D brick walls, running trader) and real
 *   hanging overhead street hazards (traffic light on span wire, swinging shop sign,
 *   crane steel I-beam, bunting banner, hanging scaffold, street banner, wrecking ball).
 * - Pigeons and paper planes are completely removed.
 * - Every obstacle uses crisp #0E0D0C ink outlines + subtle cream rim highlight so it pops
 *   on day, dawn, night, storm, mud, and dust palettes with zero per-frame gradients or blur.
 * - 24 curated patterns (IDs 0..23) paced by the long smooth speed curve:
 *   D1 (0-25 s) = simple single obstacles with generous gaps; D2-D3 (25-70 s) = combos;
 *   D4-D5 (70 s+) = tighter multi-part combos.
 */

import type { PickupKind } from './pickups';

export type ObstacleKind =
  | 'barricade'
  | 'jersey'
  | 'cones'
  | 'crates'
  | 'candle'
  | 'bearTrap'
  | 'brick1'
  | 'brick2'
  | 'trader'
  | 'trafficLight'
  | 'shopSign'
  | 'craneBeam'
  | 'bunting'
  | 'scaffold'
  | 'banner'
  | 'wreckingBall';

export type PatternType = 'jump' | 'duck' | 'mixed' | 'rest' | 'coinShow';

export function isOverheadObstacle(kind: ObstacleKind): boolean {
  return (
    kind === 'trafficLight' ||
    kind === 'shopSign' ||
    kind === 'craneBeam' ||
    kind === 'bunting' ||
    kind === 'scaffold' ||
    kind === 'banner' ||
    kind === 'wreckingBall'
  );
}

export interface Obstacle {
  active: boolean;
  kind: ObstacleKind;
  x: number;
  prevX: number;
  y: number;
  w: number;
  h: number;
  /** Extra leftward speed in world px/s (running trader comes faster than road). */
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
  postHitQuietTimer: number;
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
  pace: number; // current smooth pace multiplier (0.20..1.30)
  runBodyH: number; // standing hitbox height, css px
  pickups?: PickupSpawner;
}

export function createObstaclePool(n = 20): Obstacle[] {
  const pool: Obstacle[] = [];
  for (let i = 0; i < n; i++) {
    pool.push({
      active: false,
      kind: 'barricade',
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
    timer: 2.2,
    postHitQuietTimer: 0,
    rng: seed >>> 0,
    lastIds: [-1, -1],
    lastTypes: ['', ''],
    lastDifficulty: 0,
    consecutiveObstaclePatterns: 0,
    totalPatterns: 0,
    coinShowCount: 0,
    spawned: 0,
    powerupTimer: 32,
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
  // Nothing spawns in the first ~2.2 s so the player settles into the street
  d.timer = 2.2;
  d.postHitQuietTimer = 0;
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

/**
 * World-unit sizes (bull is ~293 x 275 world px; standing hitbox top = 236.5,
 * ducking hitbox top = 141.9, jump lift peak = 69 world px).
 * All ground hurdles are <= 46 world px tall and <= 90 wide for clean, fair leaps.
 * All hanging overhead hazards sit at OVERHEAD_BOTTOM_WORLD = 162 so ducking clears
 * cleanly (142 < 162) while standing/jumping hits cleanly (236 > 162).
 */
const SIZES: Record<ObstacleKind, [number, number]> = {
  // Ground hurdles
  barricade: [86, 44],
  jersey: [88, 44],
  cones: [84, 42],
  crates: [82, 44],
  candle: [54, 46],
  bearTrap: [78, 36],
  brick1: [68, 38],
  brick2: [74, 45],
  trader: [62, 86],

  // Hanging overhead hazards
  trafficLight: [96, 86],
  shopSign: [154, 78],
  craneBeam: [196, 68],
  bunting: [188, 72],
  scaffold: [192, 66],
  banner: [184, 74],
  wreckingBall: [96, 96],
};

export const OVERHEAD_BOTTOM_WORLD = 162;

function put(
  pool: Obstacle[],
  w: ObstacleWorld,
  kind: ObstacleKind,
  dx: number,
  opts: { vx?: number; variant?: number; phase?: number } = {},
): Obstacle | null {
  // no human runners: a stack of crates stands in for the old trader
  if (kind === 'trader') {
    kind = 'crates';
    opts = { ...opts, vx: 0 };
  }
  const o = alloc(pool);
  if (!o) return null;
  const [sw, sh] = SIZES[kind];
  const overhead = isOverheadObstacle(kind);
  // Spawn overhead hazards slightly further off-screen right so the ~0.8 s edge warning leads cleanly
  const leadPad = overhead
    ? Math.max(76, Math.min(w.viewportW * 0.42, w.scrollSpeed * 0.28))
    : 64;

  o.active = true;
  o.kind = kind;
  o.hit = false;
  o.cleared = false;
  o.minClearance = Infinity;
  o.w = sw * w.ws;
  o.h = sh * w.ws;
  o.x = w.viewportW + leadPad + dx;
  o.prevX = o.x;
  o.vx = opts.vx ?? 0;
  o.variant = opts.variant ?? 0;
  o.phase = opts.phase ?? 0;
  o.ropeLen = 0;

  if (overhead) {
    const bottom = w.groundY - OVERHEAD_BOTTOM_WORLD * w.ws;
    o.y = bottom - o.h;
    if (kind === 'wreckingBall') {
      o.ropeLen = Math.max(40, bottom - o.h * 0.5);
    }
  } else {
    o.y = w.groundY - o.h;
  }
  return o;
}

// ---------------------------------------------------------------------------
// Coin path helpers — positioned cleanly ABOVE ground hurdles (never hiding them)
// ---------------------------------------------------------------------------

function spawnArc(
  w: ObstacleWorld,
  centerDx: number,
  count: number,
  spanWorld: number,
  peakWorld: number,
): void {
  const pk = w.pickups;
  if (!pk || count <= 0) return;
  const gid = count >= 3 ? pk.beginGroup(count) : 0;
  const baseX = w.viewportW + 64 + centerDx;
  const baseH = 108; // safely clears 46 world px hurdle height so coins never overlap obstacles
  for (let i = 0; i < count; i++) {
    const u = count === 1 ? 0.5 : i / (count - 1);
    const x = baseX + (u - 0.5) * spanWorld * w.ws;
    const parabola = 4 * u * (1 - u);
    const y = w.groundY - (baseH + parabola * peakWorld) * w.ws;
    pk.spawnCoin(x, y, gid);
  }
}

function spawnLowStrip(
  w: ObstacleWorld,
  startDx: number,
  count: number,
  stepWorld = 64,
  heightWorld = 66,
): void {
  const pk = w.pickups;
  if (!pk || count <= 0) return;
  const gid = count >= 3 ? pk.beginGroup(count) : 0;
  const baseX = w.viewportW + 64 + startDx;
  const y = w.groundY - heightWorld * w.ws;
  for (let i = 0; i < count; i++) {
    pk.spawnCoin(baseX + i * stepWorld * w.ws, y, gid);
  }
}

function spawnZigzag(w: ObstacleWorld, startDx: number, count: number, stepWorld = 74): void {
  const pk = w.pickups;
  if (!pk || count <= 0) return;
  const gid = count >= 3 ? pk.beginGroup(count) : 0;
  const baseX = w.viewportW + 64 + startDx;
  for (let i = 0; i < count; i++) {
    const high = i % 2 === 1;
    const y = w.groundY - (high ? 186 : 92) * w.ws;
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
    const u = i / (count - 1);
    const horn = (u - 0.5) * 2;
    const hWorld = 96 + horn * horn * 120;
    pk.spawnCoin(baseX + u * spanW, w.groundY - hWorld * w.ws, gid);
  }
}

function spawnGold(w: ObstacleWorld, dx: number, heightWorld = 168): void {
  const pk = w.pickups;
  if (!pk) return;
  pk.spawnGoldBar(w.viewportW + 64 + dx, w.groundY - heightWorld * w.ws);
}

// ---------------------------------------------------------------------------
// 24 Curated Patterns (IDs 0..23)
// D1 (0-25 s): simple single hurdles / single hanging hazards
// D2-D3 (25-70 s): combos unlock
// D4-D5 (70 s+): tighter 2- and 3-obstacle sequences
// ---------------------------------------------------------------------------

interface Pattern {
  id: number;
  difficulty: 1 | 2 | 3 | 4 | 5;
  type: PatternType;
  weight: number;
  build: (pool: Obstacle[], w: ObstacleWorld, d: Director) => number;
}

/** Fair spacing scaled by scroll speed so road-distance gaps stay jumpable across paces. */
const sp = (w: ObstacleWorld, secs: number) => Math.max(210 * w.ws, w.scrollSpeed * secs);

const PATTERNS: readonly Pattern[] = [
  // 0: Single red/white street barricade + 5-coin arc (D1, jump)
  {
    id: 0,
    difficulty: 1,
    type: 'jump',
    weight: 3.4,
    build: (p, w) => {
      const o = put(p, w, 'barricade', 0);
      spawnArc(w, o ? o.w * 0.5 : 43 * w.ws, 5, 240, 108);
      return 0.48;
    },
  },
  // 1: Row of 3 orange traffic cones + 5-coin arc (D1, jump)
  {
    id: 1,
    difficulty: 1,
    type: 'jump',
    weight: 3.0,
    build: (p, w) => {
      const o = put(p, w, 'cones', 0);
      spawnArc(w, o ? o.w * 0.5 : 42 * w.ws, 5, 235, 106);
      return 0.48;
    },
  },
  // 2: Hanging traffic light on span wire + 5-coin duck strip (D1, duck)
  {
    id: 2,
    difficulty: 1,
    type: 'duck',
    weight: 3.0,
    build: (p, w) => {
      const o = put(p, w, 'trafficLight', 0);
      const offset = o ? o.x - (w.viewportW + 64) : 0;
      spawnLowStrip(w, offset - 35 * w.ws, 5, 58, 64);
      return 0.62;
    },
  },
  // 3: Concrete jersey barrier + 5-coin arc (D1, jump)
  {
    id: 3,
    difficulty: 1,
    type: 'jump',
    weight: 2.8,
    build: (p, w) => {
      const o = put(p, w, 'jersey', 0);
      spawnArc(w, o ? o.w * 0.5 : 44 * w.ws, 5, 245, 110);
      return 0.5;
    },
  },
  // 4: 4-coin flat ground strip breather (D1, rest)
  {
    id: 4,
    difficulty: 1,
    type: 'rest',
    weight: 2.0,
    build: (_p, w) => {
      spawnLowStrip(w, 20 * w.ws, 4, 72, 88);
      return 0.52;
    },
  },
  // 5: Swinging shop sign + 5-coin duck strip (D1, duck)
  {
    id: 5,
    difficulty: 1,
    type: 'duck',
    weight: 2.6,
    build: (p, w, d) => {
      const o = put(p, w, 'shopSign', 0, { variant: Math.floor(rand(d) * 3) });
      const offset = o ? o.x - (w.viewportW + 64) : 0;
      spawnLowStrip(w, offset - 10 * w.ws, 5, 58, 64);
      return 0.65;
    },
  },
  // 6: Wooden street crates + 5-coin arc (D1, jump)
  {
    id: 6,
    difficulty: 1,
    type: 'jump',
    weight: 2.6,
    build: (p, w) => {
      const o = put(p, w, 'crates', 0);
      spawnArc(w, o ? o.w * 0.5 : 41 * w.ws, 5, 235, 110);
      return 0.48;
    },
  },
  // 7: 2 barricades / cones (0.95 s apart) + coin arc over each (D2, jump)
  {
    id: 7,
    difficulty: 2,
    type: 'jump',
    weight: 2.5,
    build: (p, w) => {
      const gap = sp(w, 0.95);
      const o1 = put(p, w, 'barricade', 0);
      const o2 = put(p, w, 'cones', gap);
      spawnArc(w, o1 ? o1.w * 0.5 : 43 * w.ws, 4, 200, 108);
      spawnArc(w, gap + (o2 ? o2.w * 0.5 : 42 * w.ws), 4, 200, 108);
      return 1.38;
    },
  },
  // 8: Running Wall St trader + 5-coin arc (D2, jump)
  {
    id: 8,
    difficulty: 2,
    type: 'jump',
    weight: 2.4,
    build: (p, w) => {
      put(p, w, 'trader', 0, { vx: 210 });
      spawnArc(w, -16 * w.ws, 5, 220, 120);
      return 0.62;
    },
  },
  // 9: 6-coin zigzag + 25% Gold Bar (D2, coinShow)
  {
    id: 9,
    difficulty: 2,
    type: 'coinShow',
    weight: 1.8,
    build: (_p, w, d) => {
      spawnZigzag(w, 20 * w.ws, 6, 72);
      if (rand(d) < 0.25) {
        spawnGold(w, 20 * w.ws + 6 * 72 * w.ws, 162);
      }
      return 0.88;
    },
  },
  // 10: Red candle -> 0.92 s -> Hanging banner (jump then duck) (D2, mixed)
  {
    id: 10,
    difficulty: 2,
    type: 'mixed',
    weight: 2.4,
    build: (p, w, d) => {
      const gap = sp(w, 0.92);
      const c = put(p, w, 'candle', 0);
      const b = put(p, w, 'banner', gap, { variant: Math.floor(rand(d) * 3) });
      spawnArc(w, c ? c.w * 0.5 : 27 * w.ws, 4, 195, 112);
      const bOff = b ? b.x - (w.viewportW + 64) : gap;
      spawnLowStrip(w, bOff, 4, 58, 64);
      return 1.48;
    },
  },
  // 11: Street bunting -> 0.92 s -> Jersey barrier (duck then jump) (D3, mixed)
  {
    id: 11,
    difficulty: 3,
    type: 'mixed',
    weight: 2.3,
    build: (p, w) => {
      const gap = sp(w, 0.95);
      const bn = put(p, w, 'bunting', 0);
      const j = put(p, w, 'jersey', gap);
      const bnOff = bn ? bn.x - (w.viewportW + 64) : 0;
      spawnLowStrip(w, bnOff, 4, 58, 64);
      spawnArc(w, gap + (j ? j.w * 0.5 : 44 * w.ws), 4, 205, 112);
      return 1.48;
    },
  },
  // 12: Swinging wrecking ball + 5-coin duck strip (D3, duck)
  {
    id: 12,
    difficulty: 3,
    type: 'duck',
    weight: 2.2,
    build: (p, w) => {
      const o = put(p, w, 'wreckingBall', 0);
      const off = o ? o.x - (w.viewportW + 64) : 0;
      spawnLowStrip(w, off - 20 * w.ws, 5, 54, 64);
      return 0.72;
    },
  },
  // 13: Crane steel I-beam + 5-coin duck strip (D2, duck)
  {
    id: 13,
    difficulty: 2,
    type: 'duck',
    weight: 2.5,
    build: (p, w) => {
      const o = put(p, w, 'craneBeam', 0);
      const off = o ? o.x - (w.viewportW + 64) : 0;
      spawnLowStrip(w, off, 5, 58, 64);
      return 0.72;
    },
  },
  // 14: 2 candles / bricks (0.85 s apart) + arcs (D3, jump)
  {
    id: 14,
    difficulty: 3,
    type: 'jump',
    weight: 2.1,
    build: (p, w) => {
      const gap = sp(w, 0.85);
      const c1 = put(p, w, 'candle', 0);
      const c2 = put(p, w, 'brick2', gap);
      spawnArc(w, c1 ? c1.w * 0.5 : 27 * w.ws, 4, 195, 114);
      spawnArc(w, gap + (c2 ? c2.w * 0.5 : 37 * w.ws), 4, 195, 114);
      return 1.3;
    },
  },
  // 15: Hanging scaffold plank + 5-coin duck strip (D3, duck)
  {
    id: 15,
    difficulty: 3,
    type: 'duck',
    weight: 2.3,
    build: (p, w) => {
      const o = put(p, w, 'scaffold', 0);
      const off = o ? o.x - (w.viewportW + 64) : 0;
      spawnLowStrip(w, off, 5, 58, 64);
      return 0.7;
    },
  },
  // 16: 9-coin crescent bull-horn show (D3, coinShow)
  {
    id: 16,
    difficulty: 3,
    type: 'coinShow',
    weight: 1.9,
    build: (_p, w) => {
      spawnBullHornShow(w, 16 * w.ws);
      return 0.98;
    },
  },
  // 17: Barricade -> 0.84 s -> Candle -> 0.84 s -> Crates (D4, jump)
  {
    id: 17,
    difficulty: 4,
    type: 'jump',
    weight: 1.9,
    build: (p, w) => {
      const g1 = sp(w, 0.84);
      const g2 = sp(w, 1.68);
      const o1 = put(p, w, 'barricade', 0);
      const o2 = put(p, w, 'candle', g1);
      const o3 = put(p, w, 'crates', g2);
      spawnArc(w, o1 ? o1.w * 0.5 : 43 * w.ws, 3, 170, 108);
      spawnArc(w, g1 + (o2 ? o2.w * 0.5 : 27 * w.ws), 3, 170, 114);
      spawnArc(w, g2 + (o3 ? o3.w * 0.5 : 41 * w.ws), 3, 170, 110);
      return 2.08;
    },
  },
  // 18: Bear trap -> 0.88 s -> Hanging crane beam -> 0.92 s -> Trader (D4, mixed)
  {
    id: 18,
    difficulty: 4,
    type: 'mixed',
    weight: 1.9,
    build: (p, w) => {
      const g1 = sp(w, 0.88);
      const g2 = sp(w, 1.85);
      const t = put(p, w, 'bearTrap', 0);
      const cb = put(p, w, 'craneBeam', g1);
      put(p, w, 'trader', g2, { vx: 225 });
      spawnArc(w, t ? t.w * 0.5 : 39 * w.ws, 4, 190, 110);
      const cbOff = cb ? cb.x - (w.viewportW + 64) : g1;
      spawnLowStrip(w, cbOff, 4, 58, 64);
      return 2.2;
    },
  },
  // 19: Gold Bar flanked by 3+3 coins (D4, coinShow)
  {
    id: 19,
    difficulty: 4,
    type: 'coinShow',
    weight: 1.6,
    build: (_p, w) => {
      spawnLowStrip(w, 0, 3, 64, 118);
      spawnGold(w, 228 * w.ws, 176);
      spawnLowStrip(w, 296 * w.ws, 3, 64, 118);
      return 0.95;
    },
  },
  // 20: Traffic light -> 0.90 s -> Bear trap (D4, mixed)
  {
    id: 20,
    difficulty: 4,
    type: 'mixed',
    weight: 1.9,
    build: (p, w) => {
      const tl = put(p, w, 'trafficLight', 0);
      const g1 = sp(w, 0.96);
      const trap = put(p, w, 'bearTrap', g1);
      const tlOff = tl ? tl.x - (w.viewportW + 64) : 0;
      spawnLowStrip(w, tlOff - 20 * w.ws, 4, 56, 64);
      spawnArc(w, g1 + (trap ? trap.w * 0.5 : 39 * w.ws), 4, 200, 112);
      return 1.5;
    },
  },
  // 21: Wrecking ball -> 0.92 s -> Jersey barrier (D5, mixed)
  {
    id: 21,
    difficulty: 5,
    type: 'mixed',
    weight: 1.7,
    build: (p, w) => {
      const wb = put(p, w, 'wreckingBall', 0);
      const g1 = sp(w, 0.96);
      const b = put(p, w, 'jersey', g1);
      const wbOff = wb ? wb.x - (w.viewportW + 64) : 0;
      spawnLowStrip(w, wbOff - 16 * w.ws, 4, 54, 64);
      spawnArc(w, g1 + (b ? b.w * 0.5 : 44 * w.ws), 5, 220, 114);
      return 1.5;
    },
  },
  // 22: 2 running traders (0.85 s apart) + coin arcs (D5, jump)
  {
    id: 22,
    difficulty: 5,
    type: 'jump',
    weight: 1.7,
    build: (p, w) => {
      const g1 = sp(w, 0.85);
      put(p, w, 'trader', 0, { vx: 240 });
      put(p, w, 'trader', g1, { vx: 240 });
      spawnArc(w, -10 * w.ws, 4, 190, 122);
      spawnArc(w, g1 - 10 * w.ws, 4, 190, 122);
      return 1.45;
    },
  },
  // 23: Brick hurdle -> 0.88 s -> Hanging scaffold -> 0.90 s -> Barricade (D5, mixed)
  {
    id: 23,
    difficulty: 5,
    type: 'mixed',
    weight: 1.6,
    build: (p, w) => {
      const g1 = sp(w, 0.88);
      const g2 = sp(w, 1.88);
      const b1 = put(p, w, 'brick1', 0);
      const sc = put(p, w, 'scaffold', g1);
      const bar = put(p, w, 'barricade', g2);
      spawnArc(w, b1 ? b1.w * 0.5 : 34 * w.ws, 3, 175, 110);
      const scOff = sc ? sc.x - (w.viewportW + 64) : g1;
      spawnLowStrip(w, scOff, 4, 58, 64);
      spawnArc(w, g2 + (bar ? bar.w * 0.5 : 43 * w.ws), 4, 200, 112);
      return 2.28;
    },
  },
];

export function spawnIfDue(pool: Obstacle[], d: Director, w: ObstacleWorld, dt: number): void {
  if (!d.enabled) return;
  d.time += dt;
  d.powerupTimer -= dt;
  if (d.postHitQuietTimer > 0) {
    d.postHitQuietTimer = Math.max(0, d.postHitQuietTimer - dt);
    return;
  }
  d.timer -= dt;
  if (d.timer > 0) return;

  // V3 pacing bands:
  // 0-25 s: D1 only (simple single obstacles, generous spacing)
  // 25-70 s: D2-D3 combos unlock smoothly
  // 70-130 s+: D4-D5 unlock smoothly
  let targetD: number;
  let maxAllowedD: number;
  if (d.time < 25) {
    targetD = 1;
    maxAllowedD = 1;
  } else if (d.time < 70) {
    const u = (d.time - 25) / 45;
    targetD = 1.6 + u * 1.6; // 1.6 -> 3.2
    maxAllowedD = d.time < 42 ? 2 : 3;
  } else {
    const u = Math.min(1, (d.time - 70) / 60);
    targetD = 3.2 + u * 1.8; // 3.2 -> 5.0
    maxAllowedD = d.time < 95 ? 4 : 5;
  }

  const mustBreather = d.consecutiveObstaclePatterns >= 5;
  const coinShowRatio = d.totalPatterns > 0 ? d.coinShowCount / d.totalPatterns : 0;
  const allowCoinShow = mustBreather || coinShowRatio < 0.25;
  const disallowHard = d.lastDifficulty >= 4;

  let totalWeight = 0;
  const eligible: { pat: Pattern; w: number }[] = [];

  for (let i = 0; i < PATTERNS.length; i++) {
    const pat = PATTERNS[i];
    if (pat.difficulty > maxAllowedD) continue;
    if (mustBreather && pat.type !== 'rest' && pat.type !== 'coinShow') continue;
    if (!mustBreather && pat.type === 'coinShow' && !allowCoinShow) continue;
    if (disallowHard && pat.difficulty >= 4) continue;
    if (d.lastIds[0] === pat.id && d.lastIds[1] === pat.id) continue;
    if (!mustBreather && d.lastTypes[0] === pat.type && d.lastTypes[1] === pat.type) continue;

    const dist = Math.abs(pat.difficulty - targetD);
    let wt = pat.weight / (1 + dist * 0.65);
    if (d.lastIds[0] === pat.id) wt *= 0.25;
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

  // Inter-pattern spacing in seconds shrinks smoothly as pace increases so road-distance gaps stay fair
  const safePace = Math.max(0.38, Math.min(1.35, w.pace || 0.45));
  const baseRest = Math.max(0.62, Math.min(2.05, 1.05 / Math.pow(safePace, 0.62)));
  const variance = 0.08 + rand(d) * 0.22;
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

/** Forgiving collision rect (css px) aligned with visible hurdle/hanging hazard geometry. */
export function obstacleRect(o: Obstacle, ws: number, out: Rect): Rect {
  switch (o.kind) {
    case 'wreckingBall': {
      const ang = Math.sin(o.phase) * 0.24;
      const cx = o.x + o.w / 2 + Math.sin(ang) * o.ropeLen * 0.42;
      const r = o.w * 0.36;
      out.x = cx - r;
      out.w = r * 2;
      out.y = o.y + o.h * 0.14;
      out.h = o.h * 0.76;
      return out;
    }
    case 'candle':
      out.x = o.x + o.w * 0.12;
      out.w = o.w * 0.76;
      out.y = o.y + o.h * 0.2;
      out.h = o.h * 0.78;
      return out;
    case 'cones':
      out.x = o.x + o.w * 0.1;
      out.w = o.w * 0.8;
      out.y = o.y + o.h * 0.16;
      out.h = o.h * 0.84;
      return out;
    case 'trader':
      // Lower legs & briefcase only: the bull hurdles cleanly over the trader
      out.x = o.x + o.w * 0.22;
      out.w = o.w * 0.56;
      out.y = o.y + o.h * 0.54;
      out.h = o.h * 0.46;
      return out;
    case 'trafficLight':
    case 'shopSign':
    case 'craneBeam':
    case 'bunting':
    case 'scaffold':
    case 'banner':
      out.x = o.x + o.w * 0.08;
      out.w = o.w * 0.84;
      out.y = o.y + o.h * 0.1;
      out.h = o.h * 0.88;
      return out;
    default:
      out.x = o.x + o.w * 0.09;
      out.w = o.w * 0.82;
      out.y = o.y + o.h * 0.12;
      out.h = o.h * 0.88;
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
    o.phase += dt * (o.kind === 'wreckingBall' ? 2.4 : o.kind === 'trader' ? 16 : 4.2);
    if (o.x + o.w < -200 * Math.max(0.4, ws)) o.active = false;
  }
}

// ---------------------------------------------------------------------------------------------
// Vector 3D Hurdle & Hanging Hazard Art (zero gradients / blur):
// Solid 3D top/front/darker side faces, saturated fills, thick #0E0D0C ink outline,
// subtle #E8DFC9 cream rim highlight so every obstacle pops cleanly on every palette.
// ---------------------------------------------------------------------------------------------

const INK = '#0E0D0C';
const CREAM = '#E8DFC9';
const STAMP = '#C23B22';
const BRONZE = '#C97B1A';
const GOLD = '#F2B24A';
const TICKER = '#2FD27A';

function inkW(ws: number): number {
  return Math.max(2, 3.6 * ws);
}

/** Red/white diagonal-striped A-frame street barricade with two glowing amber warning lamps (matches TARGET). */
function drawBarricade(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const lw = inkW(ws);
  const dx = Math.max(5, o.w * 0.12); // 3D receding depth offset
  const dy = Math.max(3, o.h * 0.14);
  const boardH = o.h * 0.56;
  const boardY = o.y + o.h * 0.16;

  // Back A-frame struts (3D depth)
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(2.5, 4.2 * ws);
  ctx.beginPath();
  ctx.moveTo(o.x + o.w * 0.18 + dx, boardY - dy);
  ctx.lineTo(o.x + o.w * 0.12 + dx, o.y + o.h - dy * 0.5);
  ctx.moveTo(o.x + o.w * 0.82 + dx, boardY - dy);
  ctx.lineTo(o.x + o.w * 0.88 + dx, o.y + o.h - dy * 0.5);
  ctx.stroke();

  // Front metal legs
  ctx.fillStyle = '#3B424C';
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  const legW = Math.max(4, o.w * 0.085);
  ctx.fillRect(o.x + o.w * 0.12, boardY + boardH - 2, legW, o.y + o.h - (boardY + boardH) + 2);
  ctx.strokeRect(o.x + o.w * 0.12, boardY + boardH - 2, legW, o.y + o.h - (boardY + boardH) + 2);
  ctx.fillRect(o.x + o.w * 0.88 - legW, boardY + boardH - 2, legW, o.y + o.h - (boardY + boardH) + 2);
  ctx.strokeRect(o.x + o.w * 0.88 - legW, boardY + boardH - 2, legW, o.y + o.h - (boardY + boardH) + 2);

  // Subtle cream rim behind main board on dark palettes
  if (isDark) {
    ctx.strokeStyle = 'rgba(232,223,201,0.75)';
    ctx.lineWidth = lw + 2.5;
    ctx.strokeRect(o.x, boardY, o.w, boardH);
  }

  // 3D top face of board
  ctx.fillStyle = '#F7F3EA';
  ctx.beginPath();
  ctx.moveTo(o.x, boardY);
  ctx.lineTo(o.x + dx, boardY - dy);
  ctx.lineTo(o.x + o.w + dx, boardY - dy);
  ctx.lineTo(o.x + o.w, boardY);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw * 0.85;
  ctx.stroke();

  // 3D darker right side face
  ctx.fillStyle = '#8F2616';
  ctx.beginPath();
  ctx.moveTo(o.x + o.w, boardY);
  ctx.lineTo(o.x + o.w + dx, boardY - dy);
  ctx.lineTo(o.x + o.w + dx, boardY + boardH - dy);
  ctx.lineTo(o.x + o.w, boardY + boardH);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Front face clipped for crisp diagonal red/white hazard stripes
  ctx.save();
  ctx.beginPath();
  ctx.rect(o.x, boardY, o.w, boardH);
  ctx.clip();
  ctx.fillStyle = '#F6F2E9';
  ctx.fillRect(o.x, boardY, o.w, boardH);
  ctx.fillStyle = '#D93422';
  const stripeW = Math.max(8, o.w * 0.16);
  for (let sx = -boardH; sx < o.w + boardH; sx += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(o.x + sx, boardY);
    ctx.lineTo(o.x + sx + stripeW, boardY);
    ctx.lineTo(o.x + sx + stripeW - boardH * 0.65, boardY + boardH);
    ctx.lineTo(o.x + sx - boardH * 0.65, boardY + boardH);
    ctx.closePath();
    ctx.fill();
  }
  // Thin cream top highlight rim
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fillRect(o.x, boardY, o.w, Math.max(1.5, 2.5 * ws));
  ctx.restore();

  // Thick ink outline around front board
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.strokeRect(o.x, boardY, o.w, boardH);

  // Two amber warning lamps on top!
  const lampR = Math.max(3.5, o.h * 0.16);
  const blink = 0.72 + 0.28 * Math.sin(o.phase * 2.5);
  const lampXs = [o.x + o.w * 0.2, o.x + o.w * 0.8];
  for (const lx of lampXs) {
    const ly = boardY - lampR * 0.9;
    // Soft glow disc (solid alpha, zero shadowBlur)
    ctx.fillStyle = `rgba(242,178,74,${0.32 * blink})`;
    ctx.beginPath();
    ctx.arc(lx, ly, lampR * 1.9, 0, Math.PI * 2);
    ctx.fill();
    // Lamp housing & amber lens
    ctx.fillStyle = '#2B3038';
    ctx.fillRect(lx - lampR * 0.7, boardY - lampR * 0.45, lampR * 1.4, lampR * 0.6);
    ctx.fillStyle = blink > 0.82 ? '#FFE066' : GOLD;
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.5, lw * 0.75);
    ctx.beginPath();
    ctx.arc(lx, ly, lampR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

/** 3D sloped concrete Jersey barrier with orange hazard stripe. */
function drawJersey(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const lw = inkW(ws);
  const dx = Math.max(6, o.w * 0.14);
  const dy = Math.max(4, o.h * 0.18);

  // Cream readability rim on dark palettes
  if (isDark) {
    ctx.strokeStyle = 'rgba(232,223,201,0.7)';
    ctx.lineWidth = lw + 2;
    ctx.beginPath();
    ctx.moveTo(o.x + o.w * 0.12, o.y);
    ctx.lineTo(o.x + o.w * 0.88, o.y);
    ctx.lineTo(o.x + o.w, o.y + o.h);
    ctx.lineTo(o.x, o.y + o.h);
    ctx.closePath();
    ctx.stroke();
  }

  // 3D Top concrete face
  ctx.fillStyle = '#FFE2B8';
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.moveTo(o.x + o.w * 0.12, o.y);
  ctx.lineTo(o.x + o.w * 0.12 + dx, o.y - dy);
  ctx.lineTo(o.x + o.w * 0.88 + dx, o.y - dy);
  ctx.lineTo(o.x + o.w * 0.88, o.y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 3D Darker receding right side face
  ctx.fillStyle = '#A8400F';
  ctx.beginPath();
  ctx.moveTo(o.x + o.w * 0.88, o.y);
  ctx.lineTo(o.x + o.w * 0.88 + dx, o.y - dy);
  ctx.lineTo(o.x + o.w + dx, o.y + o.h - dy);
  ctx.lineTo(o.x + o.w, o.y + o.h);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Main front sloped concrete face
  ctx.fillStyle = '#F26A1B';
  ctx.beginPath();
  ctx.moveTo(o.x + o.w * 0.12, o.y);
  ctx.lineTo(o.x + o.w * 0.88, o.y);
  ctx.lineTo(o.x + o.w, o.y + o.h);
  ctx.lineTo(o.x, o.y + o.h);
  ctx.closePath();
  ctx.fill();

  // Lower toe bevel shade
  ctx.fillStyle = '#C94E10';
  ctx.fillRect(o.x + o.w * 0.04, o.y + o.h * 0.72, o.w * 0.92, o.h * 0.28);

  // High-visibility orange & white reflector band across center
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(o.x + o.w * 0.14, o.y + o.h * 0.22, o.w * 0.72, o.h * 0.26);
  ctx.fillStyle = '#E8321C';
  ctx.fillRect(o.x + o.w * 0.14, o.y + o.h * 0.22, o.w * 0.18, o.h * 0.26);
  ctx.fillRect(o.x + o.w * 0.5, o.y + o.h * 0.22, o.w * 0.18, o.h * 0.26);

  // Thin cream top rim highlight
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(o.x + o.w * 0.14, o.y + 1, o.w * 0.72, Math.max(1.5, 2.4 * ws));

  // Crisp ink outline
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.moveTo(o.x + o.w * 0.12, o.y);
  ctx.lineTo(o.x + o.w * 0.88, o.y);
  ctx.lineTo(o.x + o.w, o.y + o.h);
  ctx.lineTo(o.x, o.y + o.h);
  ctx.closePath();
  ctx.stroke();
}

/** Staggered row of 3 bright orange traffic cones with weighted bases and reflective collars. */
function drawCones(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const lw = Math.max(1.8, inkW(ws) * 0.85);
  const cones = [
    { cx: o.x + o.w * 0.22, by: o.y + o.h - 2 * ws, scale: 0.92 },
    { cx: o.x + o.w * 0.52, by: o.y + o.h, scale: 1.0 },
    { cx: o.x + o.w * 0.82, by: o.y + o.h - 1 * ws, scale: 0.95 },
  ];

  for (const c of cones) {
    const cw = o.w * 0.34 * c.scale;
    const ch = o.h * c.scale;
    const topY = c.by - ch;
    const baseH = ch * 0.2;

    if (isDark) {
      ctx.strokeStyle = 'rgba(232,223,201,0.65)';
      ctx.lineWidth = lw + 2;
      ctx.beginPath();
      ctx.moveTo(c.cx - cw * 0.16, topY);
      ctx.lineTo(c.cx + cw * 0.16, topY);
      ctx.lineTo(c.cx + cw * 0.42, c.by - baseH);
      ctx.lineTo(c.cx - cw * 0.42, c.by - baseH);
      ctx.closePath();
      ctx.stroke();
    }

    // Weighted dark rubber base (3D)
    ctx.fillStyle = '#252930';
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.fillRect(c.cx - cw * 0.52, c.by - baseH, cw * 1.04, baseH);
    ctx.strokeRect(c.cx - cw * 0.52, c.by - baseH, cw * 1.04, baseH);

    // Bright orange cone body
    ctx.fillStyle = '#F25C19';
    ctx.beginPath();
    ctx.moveTo(c.cx - cw * 0.15, topY);
    ctx.lineTo(c.cx + cw * 0.15, topY);
    ctx.lineTo(c.cx + cw * 0.4, c.by - baseH);
    ctx.lineTo(c.cx - cw * 0.4, c.by - baseH);
    ctx.closePath();
    ctx.fill();

    // Darker right shade for 3D volume
    ctx.fillStyle = '#B8380A';
    ctx.beginPath();
    ctx.moveTo(c.cx + cw * 0.04, topY);
    ctx.lineTo(c.cx + cw * 0.15, topY);
    ctx.lineTo(c.cx + cw * 0.4, c.by - baseH);
    ctx.lineTo(c.cx + cw * 0.14, c.by - baseH);
    ctx.closePath();
    ctx.fill();

    // Reflective cream/white collar stripe
    ctx.fillStyle = '#FAF6EC';
    ctx.beginPath();
    ctx.moveTo(c.cx - cw * 0.24, topY + ch * 0.28);
    ctx.lineTo(c.cx + cw * 0.24, topY + ch * 0.28);
    ctx.lineTo(c.cx + cw * 0.3, topY + ch * 0.48);
    ctx.lineTo(c.cx - cw * 0.3, topY + ch * 0.48);
    ctx.closePath();
    ctx.fill();

    // Ink outline
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(c.cx - cw * 0.15, topY);
    ctx.lineTo(c.cx + cw * 0.15, topY);
    ctx.lineTo(c.cx + cw * 0.4, c.by - baseH);
    ctx.lineTo(c.cx - cw * 0.4, c.by - baseH);
    ctx.closePath();
    ctx.stroke();
  }
}

/** 3D wooden street pallet & crate hurdle with diagonal cross-brace and cream rim. */
function drawCrates(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const lw = inkW(ws);
  const dx = Math.max(6, o.w * 0.14);
  const dy = Math.max(4, o.h * 0.18);

  if (isDark) {
    ctx.strokeStyle = 'rgba(232,223,201,0.72)';
    ctx.lineWidth = lw + 2;
    ctx.strokeRect(o.x, o.y, o.w, o.h);
  }

  // 3D Top wooden face
  ctx.fillStyle = '#FFE680';
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.moveTo(o.x, o.y);
  ctx.lineTo(o.x + dx, o.y - dy);
  ctx.lineTo(o.x + o.w + dx, o.y - dy);
  ctx.lineTo(o.x + o.w, o.y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 3D Darker receding side face
  ctx.fillStyle = '#A87400';
  ctx.beginPath();
  ctx.moveTo(o.x + o.w, o.y);
  ctx.lineTo(o.x + o.w + dx, o.y - dy);
  ctx.lineTo(o.x + o.w + dx, o.y + o.h - dy);
  ctx.lineTo(o.x + o.w, o.y + o.h);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Front crate face
  ctx.fillStyle = '#FFC21A';
  ctx.fillRect(o.x, o.y, o.w, o.h);

  // Horizontal plank seams
  ctx.strokeStyle = '#7A5200';
  ctx.lineWidth = Math.max(1.2, 1.8 * ws);
  ctx.beginPath();
  ctx.moveTo(o.x, o.y + o.h * 0.34);
  ctx.lineTo(o.x + o.w, o.y + o.h * 0.34);
  ctx.moveTo(o.x, o.y + o.h * 0.68);
  ctx.lineTo(o.x + o.w, o.y + o.h * 0.68);
  ctx.stroke();

  // Diagonal timber brace
  ctx.strokeStyle = '#E39A00';
  ctx.lineWidth = Math.max(3, 5 * ws);
  ctx.beginPath();
  ctx.moveTo(o.x + o.w * 0.12, o.y + o.h * 0.86);
  ctx.lineTo(o.x + o.w * 0.88, o.y + o.h * 0.14);
  ctx.stroke();

  // Inner frame + cream highlight edge
  ctx.strokeStyle = '#FFF3B0';
  ctx.lineWidth = Math.max(1.5, 2.2 * ws);
  ctx.strokeRect(o.x + 3 * ws, o.y + 3 * ws, o.w - 6 * ws, o.h - 6 * ws);

  // Thick ink outline
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.strokeRect(o.x, o.y, o.w, o.h);
}

/** 3D Brick wall hurdle with visible top coping slab and darker side face. */
function drawBricks(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const lw = inkW(ws);
  const dx = Math.max(5, o.w * 0.13);
  const dy = Math.max(4, o.h * 0.18);

  if (isDark) {
    ctx.strokeStyle = 'rgba(232,223,201,0.72)';
    ctx.lineWidth = lw + 2;
    ctx.strokeRect(o.x, o.y, o.w, o.h);
  }

  // 3D Stone coping top face
  ctx.fillStyle = '#D9CFC0';
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw * 0.9;
  ctx.beginPath();
  ctx.moveTo(o.x, o.y);
  ctx.lineTo(o.x + dx, o.y - dy);
  ctx.lineTo(o.x + o.w + dx, o.y - dy);
  ctx.lineTo(o.x + o.w, o.y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 3D Darker receding right brick face
  ctx.fillStyle = '#752A18';
  ctx.beginPath();
  ctx.moveTo(o.x + o.w, o.y);
  ctx.lineTo(o.x + o.w + dx, o.y - dy);
  ctx.lineTo(o.x + o.w + dx, o.y + o.h - dy);
  ctx.lineTo(o.x + o.w, o.y + o.h);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Front brick courses
  const rows = o.kind === 'brick1' ? 3 : 4;
  const rh = o.h / rows;
  ctx.lineWidth = Math.max(1.2, lw * 0.65);
  for (let r = 0; r < rows; r++) {
    const y = o.y + o.h - (r + 1) * rh;
    const segs = r % 2 === 0 ? [0.5, 0.5] : [0.26, 0.48, 0.26];
    let cx = o.x;
    for (let k = 0; k < segs.length; k++) {
      const sw = o.w * segs[k];
      const tone = (r + k) % 3;
      ctx.fillStyle = tone === 0 ? '#C94E2E' : tone === 1 ? '#AD3E22' : '#D95F36';
      ctx.fillRect(cx, y, sw, rh);
      ctx.fillStyle = 'rgba(255,220,180,0.35)';
      ctx.fillRect(cx, y, sw, Math.max(1.2, rh * 0.16));
      ctx.strokeStyle = INK;
      ctx.strokeRect(cx, y, sw, rh);
      cx += sw;
    }
  }
  ctx.lineWidth = lw;
  ctx.strokeStyle = INK;
  ctx.strokeRect(o.x, o.y, o.w, o.h);
}

/** 3D Red Market Candle hurdle (squat & readable, <= 46 world px tall). */
function drawCandle(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const lw = inkW(ws);
  const dx = Math.max(5, o.w * 0.16);
  const dy = Math.max(4, o.h * 0.16);
  const wickW = Math.max(4, 6 * ws);
  const cx = o.x + o.w / 2;
  const bodyTop = o.y + o.h * 0.16;
  const bodyH = o.h * 0.84;

  if (isDark) {
    ctx.strokeStyle = 'rgba(242,178,74,0.72)';
    ctx.lineWidth = lw + 2;
    ctx.strokeRect(o.x, bodyTop, o.w, bodyH);
  }

  // Cream candle wick
  ctx.lineWidth = lw * 0.85;
  ctx.strokeStyle = INK;
  ctx.fillStyle = CREAM;
  ctx.fillRect(cx - wickW / 2, o.y - o.h * 0.16, wickW, o.h * 0.36);
  ctx.strokeRect(cx - wickW / 2, o.y - o.h * 0.16, wickW, o.h * 0.36);

  // 3D Top bevel
  ctx.fillStyle = '#EB5D44';
  ctx.beginPath();
  ctx.moveTo(o.x, bodyTop);
  ctx.lineTo(o.x + dx, bodyTop - dy);
  ctx.lineTo(o.x + o.w + dx, bodyTop - dy);
  ctx.lineTo(o.x + o.w, bodyTop);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 3D Darker side face
  ctx.fillStyle = '#7E1E10';
  ctx.beginPath();
  ctx.moveTo(o.x + o.w, bodyTop);
  ctx.lineTo(o.x + o.w + dx, bodyTop - dy);
  ctx.lineTo(o.x + o.w + dx, bodyTop + bodyH - dy);
  ctx.lineTo(o.x + o.w, bodyTop + bodyH);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Front red body
  ctx.fillStyle = STAMP;
  ctx.fillRect(o.x, bodyTop, o.w, bodyH);
  ctx.fillStyle = 'rgba(255,210,190,0.5)';
  ctx.fillRect(o.x + o.w * 0.1, bodyTop + 3 * ws, o.w * 0.14, bodyH - 6 * ws);
  ctx.lineWidth = lw;
  ctx.strokeStyle = INK;
  ctx.strokeRect(o.x, bodyTop, o.w, bodyH);

  // Cream downward arrow emblem
  const ay = bodyTop + bodyH * 0.52;
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(cx - o.w * 0.24, ay - 5 * ws);
  ctx.lineTo(cx + o.w * 0.24, ay - 5 * ws);
  ctx.lineTo(cx, ay + 8 * ws);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, lw * 0.55);
  ctx.stroke();
}

/** 3D Steel Bear Trap hurdle with gleaming cream teeth. */
function drawTrap(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const lw = inkW(ws);
  ctx.lineWidth = lw;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  const baseH = o.h * 0.44;
  const by = o.y + o.h - baseH;
  const dx = Math.max(5, o.w * 0.1);
  const dy = Math.max(3, o.h * 0.16);

  if (isDark) {
    ctx.strokeStyle = 'rgba(232,223,201,0.72)';
    ctx.lineWidth = lw + 2;
    ctx.strokeRect(o.x, by, o.w, baseH);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
  }

  // 3D Top steel plate
  ctx.fillStyle = '#F0F3F6';
  ctx.beginPath();
  ctx.moveTo(o.x, by);
  ctx.lineTo(o.x + dx, by - dy);
  ctx.lineTo(o.x + o.w + dx, by - dy);
  ctx.lineTo(o.x + o.w, by);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Front steel base
  ctx.fillStyle = '#D9361F';
  ctx.fillRect(o.x, by, o.w, baseH);
  ctx.fillStyle = '#8F1F10';
  ctx.fillRect(o.x + o.w * 0.72, by, o.w * 0.28, baseH);
  ctx.strokeRect(o.x, by, o.w, baseH);

  // Gleaming steel teeth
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

  // Bronze pressure pan center
  ctx.fillStyle = BRONZE;
  ctx.fillRect(o.x + o.w * 0.36, by + baseH * 0.2, o.w * 0.28, baseH * 0.55);
  ctx.strokeRect(o.x + o.w * 0.36, by + baseH * 0.2, o.w * 0.28, baseH * 0.55);
}

// ---------------------------------------------------------------------------
// Hanging Overhead Street Hazards (every one hangs visibly from cables/chains/brackets up off-screen)
// ---------------------------------------------------------------------------

/** Helper: draw dual suspension cables / chains running all the way up off-screen (-18 px). */
function drawSuspensionCables(
  ctx: CanvasRenderingContext2D,
  xs: readonly number[],
  attachY: number,
  ws: number,
  style: 'steel' | 'chain' = 'steel',
): void {
  const lw = Math.max(2, 3.2 * ws);
  ctx.lineCap = 'butt';
  for (const x of xs) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw + 1.5;
    ctx.beginPath();
    ctx.moveTo(x, -18);
    ctx.lineTo(x, attachY);
    ctx.stroke();

    ctx.strokeStyle = style === 'chain' ? BRONZE : '#9BA6B4';
    ctx.lineWidth = Math.max(1.5, lw * 0.6);
    if (style === 'chain') ctx.setLineDash([5 * ws, 4 * ws]);
    ctx.beginPath();
    ctx.moveTo(x, -18);
    ctx.lineTo(x, attachY);
    ctx.stroke();
    if (style === 'chain') ctx.setLineDash([]);
  }
}

/** Hanging NYC traffic light suspended from an overhead span wire + vertical tie cables. */
function drawTrafficLight(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const lw = inkW(ws);
  const cx = o.x + o.w * 0.5;
  const boxW = o.w * 0.44;
  const boxX = cx - boxW * 0.5;
  const dx = Math.max(5, boxW * 0.22);
  const dy = Math.max(4, o.h * 0.08);

  // Overhead span wire angling up off-screen + vertical hanger rod
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(2.5, 3.8 * ws);
  ctx.beginPath();
  ctx.moveTo(cx - o.w * 0.75, -18);
  ctx.lineTo(cx, o.y - 6 * ws);
  ctx.lineTo(cx + o.w * 0.75, -18);
  ctx.moveTo(cx, -18);
  ctx.lineTo(cx, o.y + 2);
  ctx.stroke();

  if (isDark) {
    ctx.strokeStyle = 'rgba(242,178,74,0.75)';
    ctx.lineWidth = lw + 2;
    ctx.strokeRect(boxX, o.y, boxW, o.h);
  }

  // 3D Darker yellow side face of NYC signal housing
  ctx.fillStyle = '#B87C12';
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw * 0.9;
  ctx.beginPath();
  ctx.moveTo(boxX + boxW, o.y);
  ctx.lineTo(boxX + boxW + dx, o.y - dy);
  ctx.lineTo(boxX + boxW + dx, o.y + o.h - dy);
  ctx.lineTo(boxX + boxW, o.y + o.h);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Main NYC yellow signal box
  ctx.fillStyle = '#E8A822';
  ctx.fillRect(boxX, o.y, boxW, o.h);
  ctx.fillStyle = '#20242A';
  ctx.fillRect(boxX + boxW * 0.14, o.y + o.h * 0.08, boxW * 0.72, o.h * 0.84);
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.strokeRect(boxX, o.y, boxW, o.h);

  // Three traffic lenses (pulsing red active!)
  const r = Math.max(3.5, boxW * 0.24);
  const pulse = 0.75 + 0.25 * Math.sin(o.phase * 2.2);
  const ys = [o.y + o.h * 0.24, o.y + o.h * 0.5, o.y + o.h * 0.76];
  const cols = ['#FF3B24', '#F2B24A', '#244A34'];
  for (let i = 0; i < 3; i++) {
    if (i === 0) {
      ctx.fillStyle = `rgba(255,59,36,${0.34 * pulse})`;
      ctx.beginPath();
      ctx.arc(cx, ys[i], r * 1.85, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = cols[i];
    ctx.beginPath();
    ctx.arc(cx, ys[i], r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.2, lw * 0.55);
    ctx.stroke();
  }
}

const SHOP_SIGN_TEXT = ['EXCHANGE', 'BROKER', 'SHORT'];

/** Swinging Wall Street hanging shop sign on twin wrought-iron chains up off-screen. */
function drawShopSign(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const lw = inkW(ws);
  const sway = Math.sin(o.phase * 0.8) * 3 * ws;
  const x = o.x + sway;
  const dx = Math.max(5, o.w * 0.05);
  const dy = Math.max(3, o.h * 0.08);

  // Hanging iron chains + top mounting bar
  drawSuspensionCables(ctx, [x + o.w * 0.16, x + o.w * 0.84], o.y + 4 * ws, ws, 'chain');

  // Top iron cross-bracket
  ctx.fillStyle = '#2B3038';
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.fillRect(x - 6 * ws, o.y - 7 * ws, o.w + 12 * ws, 8 * ws);
  ctx.strokeRect(x - 6 * ws, o.y - 7 * ws, o.w + 12 * ws, 8 * ws);

  if (isDark) {
    ctx.strokeStyle = 'rgba(242,178,74,0.75)';
    ctx.lineWidth = lw + 2;
    ctx.strokeRect(x, o.y, o.w, o.h);
  }

  // 3D Side board thickness
  ctx.fillStyle = '#5E3814';
  ctx.beginPath();
  ctx.moveTo(x + o.w, o.y);
  ctx.lineTo(x + o.w + dx, o.y - dy);
  ctx.lineTo(x + o.w + dx, o.y + o.h - dy);
  ctx.lineTo(x + o.w, o.y + o.h);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Painted emerald/bronze shop board
  ctx.fillStyle = '#1B3A2C';
  ctx.fillRect(x, o.y, o.w, o.h);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = Math.max(1.5, 2.2 * ws);
  ctx.strokeRect(x + 5 * ws, o.y + 5 * ws, o.w - 10 * ws, o.h - 10 * ws);

  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.strokeRect(x, o.y, o.w, o.h);

  ctx.fillStyle = CREAM;
  ctx.font = `${Math.max(12, Math.round(o.h * 0.44))}px Anton, Impact, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(SHOP_SIGN_TEXT[o.variant % SHOP_SIGN_TEXT.length], x + o.w * 0.5, o.y + o.h * 0.54);
}

/** Heavy steel crane I-beam / girder hanging from a yellow crane hook & dual cables up off-screen. */
function drawCraneBeam(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const lw = inkW(ws);
  const cx = o.x + o.w * 0.5;
  const hookY = o.y - 26 * ws;
  const dx = Math.max(6, o.w * 0.045);
  const dy = Math.max(4, o.h * 0.12);

  // Main crane cable down to hook block
  drawSuspensionCables(ctx, [cx - 5 * ws, cx + 5 * ws], hookY, ws, 'steel');

  // Yellow & black striped crane hook pulley block
  const blkW = 28 * ws;
  const blkH = 22 * ws;
  ctx.fillStyle = GOLD;
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw * 0.85;
  ctx.fillRect(cx - blkW * 0.5, hookY - blkH * 0.5, blkW, blkH);
  ctx.strokeRect(cx - blkW * 0.5, hookY - blkH * 0.5, blkW, blkH);

  // Angled sling cables from hook to steel I-beam
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(2, 3.2 * ws);
  ctx.beginPath();
  ctx.moveTo(cx, hookY + blkH * 0.5);
  ctx.lineTo(o.x + o.w * 0.2, o.y + 4 * ws);
  ctx.moveTo(cx, hookY + blkH * 0.5);
  ctx.lineTo(o.x + o.w * 0.8, o.y + 4 * ws);
  ctx.stroke();

  if (isDark) {
    ctx.strokeStyle = 'rgba(242,178,74,0.75)';
    ctx.lineWidth = lw + 2;
    ctx.strokeRect(o.x, o.y, o.w, o.h);
  }

  // 3D Top flange face
  ctx.fillStyle = '#E06024';
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.moveTo(o.x, o.y);
  ctx.lineTo(o.x + dx, o.y - dy);
  ctx.lineTo(o.x + o.w + dx, o.y - dy);
  ctx.lineTo(o.x + o.w, o.y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 3D End-cap face (darker steel)
  ctx.fillStyle = '#6E2610';
  ctx.beginPath();
  ctx.moveTo(o.x + o.w, o.y);
  ctx.lineTo(o.x + o.w + dx, o.y - dy);
  ctx.lineTo(o.x + o.w + dx, o.y + o.h - dy);
  ctx.lineTo(o.x + o.w, o.y + o.h);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Front painted rust-orange steel I-beam (top flange, recessed dark web, bottom flange)
  const flangeH = o.h * 0.24;
  ctx.fillStyle = '#C9471A';
  ctx.fillRect(o.x, o.y, o.w, o.h);
  ctx.fillStyle = '#8F2E10';
  ctx.fillRect(o.x, o.y + flangeH, o.w, o.h - flangeH * 2);

  // Hazard warning end bands (yellow/ink)
  ctx.fillStyle = GOLD;
  ctx.fillRect(o.x + 2, o.y + flangeH, o.w * 0.12, o.h - flangeH * 2);
  ctx.fillRect(o.x + o.w * 0.88 - 2, o.y + flangeH, o.w * 0.12, o.h - flangeH * 2);

  // Rivets along web
  ctx.fillStyle = CREAM;
  for (let i = 0; i < 6; i++) {
    const rx = o.x + o.w * (0.2 + i * 0.12);
    ctx.fillRect(rx - 1.5 * ws, o.y + o.h * 0.46, 3 * ws, 3 * ws);
  }

  // Thick ink outline + flange lines
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.strokeRect(o.x, o.y, o.w, o.h);
  ctx.beginPath();
  ctx.moveTo(o.x, o.y + flangeH);
  ctx.lineTo(o.x + o.w, o.y + flangeH);
  ctx.moveTo(o.x, o.y + o.h - flangeH);
  ctx.lineTo(o.x + o.w, o.y + o.h - flangeH);
  ctx.stroke();
}

/** Street bunting flags & taut red/gold banner suspended from overhead guide ropes. */
function drawBunting(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const lw = inkW(ws);
  drawSuspensionCables(ctx, [o.x + o.w * 0.08, o.x + o.w * 0.92], o.y + 4 * ws, ws, 'steel');

  // Top taut rope
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(2.5, 3.6 * ws);
  ctx.beginPath();
  ctx.moveTo(o.x, o.y + 3 * ws);
  ctx.lineTo(o.x + o.w, o.y + 3 * ws);
  ctx.stroke();

  // Pennant triangles hanging across top half
  const flags = 7;
  const fw = o.w / flags;
  const fh = o.h * 0.56;
  const cols = [STAMP, GOLD, CREAM, TICKER];
  for (let i = 0; i < flags; i++) {
    const fx = o.x + i * fw;
    const flutter = Math.sin(o.phase * 2.2 + i * 0.9) * 3 * ws;
    ctx.fillStyle = cols[i % cols.length];
    ctx.beginPath();
    ctx.moveTo(fx + 1, o.y + 3 * ws);
    ctx.lineTo(fx + fw - 1, o.y + 3 * ws);
    ctx.lineTo(fx + fw * 0.5 + flutter, o.y + fh);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.5, lw * 0.65);
    ctx.stroke();
  }

  // Lower solid warning streamer band so duck clearance boundary is unmistakable
  const bandY = o.y + o.h * 0.52;
  const bandH = o.h * 0.48;
  if (isDark) {
    ctx.strokeStyle = 'rgba(242,178,74,0.75)';
    ctx.lineWidth = lw + 2;
    ctx.strokeRect(o.x + 4 * ws, bandY, o.w - 8 * ws, bandH);
  }
  ctx.fillStyle = '#181614';
  ctx.fillRect(o.x + 4 * ws, bandY, o.w - 8 * ws, bandH);
  ctx.fillStyle = STAMP;
  ctx.fillRect(o.x + 4 * ws, bandY, o.w - 8 * ws, bandH * 0.26);
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.strokeRect(o.x + 4 * ws, bandY, o.w - 8 * ws, bandH);

  ctx.fillStyle = GOLD;
  ctx.font = `${Math.max(11, Math.round(bandH * 0.58))}px Anton, Impact, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DUCK LOW', o.x + o.w * 0.5, bandY + bandH * 0.64);
}

/** Hanging window-washer / construction scaffold plank + steel rail on twin cables. */
function drawScaffold(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const lw = inkW(ws);
  const dx = Math.max(5, o.w * 0.04);
  const dy = Math.max(3, o.h * 0.12);
  const plankH = o.h * 0.34;
  const plankY = o.y + o.h - plankH;

  // Twin steel suspension cables from off-screen top down to scaffold stirrups
  drawSuspensionCables(ctx, [o.x + o.w * 0.1, o.x + o.w * 0.9], plankY + plankH, ws, 'steel');

  // Steel safety rail above plank
  ctx.strokeStyle = isDark ? CREAM : '#3A424D';
  ctx.lineWidth = Math.max(2.5, 4 * ws);
  ctx.beginPath();
  ctx.moveTo(o.x + o.w * 0.08, o.y + o.h * 0.18);
  ctx.lineTo(o.x + o.w * 0.92, o.y + o.h * 0.18);
  ctx.moveTo(o.x + o.w * 0.08, o.y + o.h * 0.44);
  ctx.lineTo(o.x + o.w * 0.92, o.y + o.h * 0.44);
  ctx.stroke();

  // Vertical rail posts
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  for (const frac of [0.1, 0.5, 0.9]) {
    const px = o.x + o.w * frac;
    ctx.beginPath();
    ctx.moveTo(px, o.y + o.h * 0.14);
    ctx.lineTo(px, plankY);
    ctx.stroke();
  }

  // Yellow hoist motors on left/right
  ctx.fillStyle = GOLD;
  ctx.fillRect(o.x + o.w * 0.06, plankY - 14 * ws, 16 * ws, 14 * ws);
  ctx.strokeRect(o.x + o.w * 0.06, plankY - 14 * ws, 16 * ws, 14 * ws);
  ctx.fillRect(o.x + o.w * 0.94 - 16 * ws, plankY - 14 * ws, 16 * ws, 14 * ws);
  ctx.strokeRect(o.x + o.w * 0.94 - 16 * ws, plankY - 14 * ws, 16 * ws, 14 * ws);

  if (isDark) {
    ctx.strokeStyle = 'rgba(232,223,201,0.75)';
    ctx.lineWidth = lw + 2;
    ctx.strokeRect(o.x, plankY, o.w, plankH);
  }

  // 3D Wooden scaffold deck top face
  ctx.fillStyle = '#D9A55A';
  ctx.beginPath();
  ctx.moveTo(o.x, plankY);
  ctx.lineTo(o.x + dx, plankY - dy);
  ctx.lineTo(o.x + o.w + dx, plankY - dy);
  ctx.lineTo(o.x + o.w, plankY);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Front aluminum/wood plank face with warning toe-board
  ctx.fillStyle = '#B87C38';
  ctx.fillRect(o.x, plankY, o.w, plankH);
  ctx.fillStyle = STAMP;
  ctx.fillRect(o.x, plankY + plankH * 0.65, o.w, plankH * 0.35);
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.strokeRect(o.x, plankY, o.w, plankH);
}

const BANNER_TEXT = ['SELL', 'BEAR MKT', 'DUMP'];

function drawBanner(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const lw = inkW(ws);
  const links = [o.x + o.w * 0.14, o.x + o.w * 0.86];
  drawSuspensionCables(ctx, links, o.y + 2, ws, 'chain');

  if (isDark) {
    ctx.strokeStyle = 'rgba(242,178,74,0.75)';
    ctx.lineWidth = lw + 2.5;
    ctx.strokeRect(o.x, o.y, o.w, o.h);
  }

  ctx.lineWidth = lw;
  ctx.strokeStyle = INK;
  ctx.fillStyle = '#171513';
  ctx.fillRect(o.x, o.y, o.w, o.h);
  ctx.fillStyle = STAMP;
  ctx.fillRect(o.x, o.y, o.w, o.h * 0.26);
  ctx.fillStyle = '#0E0D0C';
  ctx.fillRect(o.x + o.w * 0.86, o.y + o.h * 0.26, o.w * 0.14, o.h * 0.74);
  ctx.strokeRect(o.x, o.y, o.w, o.h);

  ctx.strokeStyle = GOLD;
  ctx.lineWidth = Math.max(1.5, 2 * ws);
  ctx.strokeRect(o.x + 5 * ws, o.y + 5 * ws, o.w - 10 * ws, o.h - 10 * ws);

  ctx.fillStyle = CREAM;
  ctx.font = `${Math.max(13, Math.round(o.h * 0.5))}px Anton, Impact, 'Arial Narrow Bold', sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(BANNER_TEXT[o.variant % BANNER_TEXT.length], o.x + o.w * 0.46, o.y + o.h * 0.62);

  ctx.fillStyle = GOLD;
  for (const lx of links) {
    ctx.beginPath();
    ctx.arc(lx, o.y + 5 * ws, Math.max(2, 2.4 * ws), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBall(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const lw = inkW(ws);
  const ang = Math.sin(o.phase) * 0.24;
  const ax = o.x + o.w / 2;
  const cx = ax + Math.sin(ang) * o.ropeLen * 0.42;
  const cy = o.y + o.h / 2;
  const r = o.w * 0.48;

  ctx.strokeStyle = INK;
  ctx.lineWidth = lw * 1.25;
  ctx.beginPath();
  ctx.moveTo(ax, -18);
  ctx.lineTo(cx, cy - r * 0.8);
  ctx.stroke();

  ctx.strokeStyle = BRONZE;
  ctx.lineWidth = Math.max(1.6, 2.2 * ws);
  ctx.setLineDash([6 * ws, 5 * ws]);
  ctx.beginPath();
  ctx.moveTo(ax, -18);
  ctx.lineTo(cx, cy - r * 0.8);
  ctx.stroke();
  ctx.setLineDash([]);

  if (isDark) {
    ctx.strokeStyle = 'rgba(232,223,201,0.7)';
    ctx.lineWidth = lw + 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = '#474F59';
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#232930';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.9, -0.6, 1.9);
  ctx.lineTo(cx, cy);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.34, cy - r * 0.38, r * 0.22, r * 0.12, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = GOLD;
  ctx.fillRect(cx - 4 * ws, cy - r - 6 * ws, 8 * ws, 8 * ws);
  ctx.strokeRect(cx - 4 * ws, cy - r - 6 * ws, 8 * ws, 8 * ws);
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

/** Ground hurdles are DRAWN this much larger than their hitbox so they read instantly (hitbox unchanged). */
export const GROUND_VISUAL_SCALE = 1.22;

/**
 * One hazard language for every obstacle: a dark ink floor decal ringed in danger red, plus a bobbing red
 * warning chevron over ground hazards. The ink disc keeps hazards readable on bright pavement and the red
 * ring keeps them readable on dark asphalt, so no obstacle can blend into the street palette.
 */
function drawVisibilityPad(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number, isDark: boolean): void {
  const overhead = isOverheadObstacle(o.kind);
  const gy = overhead ? o.y + o.h + OVERHEAD_BOTTOM_WORLD * ws : o.y + o.h;
  const cx = o.x + o.w * 0.5;
  const pulse = 0.5 + 0.5 * Math.sin(o.phase * 3.2);
  const rx = o.w * (overhead ? 0.56 : 0.74) * (overhead ? 1 : GROUND_VISUAL_SCALE);
  const ry = Math.max(4, (overhead ? 11 : 9) * ws);
  ctx.save();
  // dark ink disc
  ctx.beginPath();
  ctx.ellipse(cx, gy + ry * 0.15, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(14,13,12,0.62)';
  ctx.fill();
  // red inner glow
  ctx.beginPath();
  ctx.ellipse(cx, gy + ry * 0.15, rx * 0.82, ry * 0.72, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(226,48,32,${(isDark ? 0.34 : 0.3) + 0.16 * pulse})`;
  ctx.fill();
  // danger-red ring (dashed for overhead so it reads as "duck under")
  ctx.beginPath();
  ctx.ellipse(cx, gy + ry * 0.15, rx, ry, 0, 0, Math.PI * 2);
  ctx.lineWidth = Math.max(1.8, 2.4 * ws);
  ctx.strokeStyle = `rgba(240,70,48,${0.85 + 0.15 * pulse})`;
  ctx.setLineDash(overhead ? [6 * ws + 2, 5 * ws + 2] : []);
  ctx.stroke();
  ctx.setLineDash([]);

  if (!overhead) {
    // bobbing warning chevron above the hurdle
    const top = o.y - (o.h * (GROUND_VISUAL_SCALE - 1)) - 12 * ws - 4 * ws * pulse;
    const cw = Math.max(6, 8 * ws);
    ctx.beginPath();
    ctx.moveTo(cx - cw, top - cw * 0.9);
    ctx.lineTo(cx + cw, top - cw * 0.9);
    ctx.lineTo(cx, top + cw * 0.55);
    ctx.closePath();
    ctx.fillStyle = '#E8321C';
    ctx.fill();
    ctx.lineWidth = Math.max(1.4, 2 * ws);
    ctx.strokeStyle = INK;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

export function drawObstacle(
  ctx: CanvasRenderingContext2D,
  o: Obstacle,
  ws: number,
  isDark = false,
): void {
  const overhead = isOverheadObstacle(o.kind);
  drawVisibilityPad(ctx, o, ws, isDark);
  if (!overhead) {
    const cx = o.x + o.w * 0.5;
    const by = o.y + o.h;
    ctx.save();
    ctx.translate(cx, by);
    ctx.scale(GROUND_VISUAL_SCALE, GROUND_VISUAL_SCALE);
    ctx.translate(-cx, -by);
    drawObstacleBody(ctx, o, ws, isDark);
    ctx.restore();
    return;
  }
  drawObstacleBody(ctx, o, ws, isDark);
}

function drawObstacleBody(
  ctx: CanvasRenderingContext2D,
  o: Obstacle,
  ws: number,
  isDark: boolean,
): void {
  switch (o.kind) {
    case 'barricade':
      drawBarricade(ctx, o, ws, isDark);
      break;
    case 'jersey':
      drawJersey(ctx, o, ws, isDark);
      break;
    case 'cones':
      drawCones(ctx, o, ws, isDark);
      break;
    case 'crates':
      drawCrates(ctx, o, ws, isDark);
      break;
    case 'brick1':
    case 'brick2':
      drawBricks(ctx, o, ws, isDark);
      break;
    case 'candle':
      drawCandle(ctx, o, ws, isDark);
      break;
    case 'bearTrap':
      drawTrap(ctx, o, ws, isDark);
      break;
    case 'trader':
      drawTrader(ctx, o, ws, isDark);
      break;
    case 'trafficLight':
      drawTrafficLight(ctx, o, ws, isDark);
      break;
    case 'shopSign':
      drawShopSign(ctx, o, ws, isDark);
      break;
    case 'craneBeam':
      drawCraneBeam(ctx, o, ws, isDark);
      break;
    case 'bunting':
      drawBunting(ctx, o, ws, isDark);
      break;
    case 'scaffold':
      drawScaffold(ctx, o, ws, isDark);
      break;
    case 'banner':
      drawBanner(ctx, o, ws, isDark);
      break;
    case 'wreckingBall':
      drawBall(ctx, o, ws, isDark);
      break;
  }
}

/** Debris colours when an obstacle is smashed. */
export function debrisColors(kind: ObstacleKind): string[] {
  switch (kind) {
    case 'barricade':
      return ['#D93422', '#F6F2E9', GOLD, INK];
    case 'jersey':
      return ['#B5B0A4', '#8F8A7F', '#E85D22', '#F7F3EA'];
    case 'cones':
      return ['#F25C19', '#FAF6EC', '#252930'];
    case 'crates':
      return ['#BE813A', '#D99E52', '#7A4C1F', INK];
    case 'brick1':
    case 'brick2':
      return ['#C94E2E', '#AD3E22', '#D9CFC0', INK];
    case 'candle':
      return [STAMP, '#7E1E10', CREAM];
    case 'trader':
      return [CREAM, '#344769', '#E8C7A0'];
    case 'trafficLight':
      return ['#E8A822', '#FF3B24', '#20242A', GOLD];
    case 'shopSign':
      return ['#1B3A2C', GOLD, CREAM];
    case 'craneBeam':
      return ['#C9471A', GOLD, '#6E2610', INK];
    case 'bunting':
      return [STAMP, GOLD, CREAM, TICKER];
    case 'scaffold':
      return ['#B87C38', GOLD, STAMP, '#3A424D'];
    case 'banner':
      return ['#171513', STAMP, GOLD];
    default:
      return ['#4D555E', CREAM, '#2F363D'];
  }
}
