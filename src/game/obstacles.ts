/**
 * Obstacle system: pooled obstacles, spawn patterns with a difficulty ramp, collision rects and
 * ink-outlined comic art in the BULL ON CANTON house style (ink #0E0D0C, bronze, stamp red, newsprint).
 * Pure module: no imports from the simulation, so there is no circular dependency.
 */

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

export interface Obstacle {
  active: boolean;
  kind: ObstacleKind;
  x: number;
  prevX: number;
  y: number;
  w: number;
  h: number;
  /** extra leftward speed, in world px/s (runners and birds come at you faster than the road) */
  vx: number;
  phase: number;
  variant: number;
  ropeLen: number;
  hit: boolean;
}

export interface Director {
  enabled: boolean;
  time: number;
  timer: number;
  rng: number;
  lastPattern: number;
  spawned: number;
}

export interface ObstacleWorld {
  ws: number; // css px per world px
  groundY: number;
  viewportW: number;
  scrollSpeed: number; // css px/s
  runBodyH: number; // standing hitbox height, css px
}

export function createObstaclePool(n = 14): Obstacle[] {
  const pool: Obstacle[] = [];
  for (let i = 0; i < n; i++) {
    pool.push({ active: false, kind: 'brick1', x: 0, prevX: 0, y: 0, w: 0, h: 0, vx: 0, phase: 0, variant: 0, ropeLen: 0, hit: false });
  }
  return pool;
}

export function createDirector(seed = 0x1badf00d): Director {
  return { enabled: false, time: 0, timer: 1.5, rng: seed >>> 0, lastPattern: -1, spawned: 0 };
}

export function resetObstacles(pool: Obstacle[], d: Director): void {
  for (let i = 0; i < pool.length; i++) pool[i].active = false;
  d.time = 0;
  d.timer = 2.2;
  d.lastPattern = -1;
  d.spawned = 0;
}

function rand(d: Director): number {
  d.rng = (Math.imul(d.rng ^ (d.rng >>> 15), 0x2c1b3c6d) + 0x297a2d39) >>> 0;
  return d.rng / 4294967296;
}

function alloc(pool: Obstacle[]): Obstacle | null {
  for (let i = 0; i < pool.length; i++) if (!pool[i].active) return pool[i];
  return null;
}

/** World-unit sizes (the bull is ~293 x 275 world px; standing top = 236, duck top = 142 above ground). */
const SIZES: Record<ObstacleKind, [number, number]> = {
  // ground obstacles must stay clearable: the jump clip peaks at ~68 world px, so keep them <= ~46 tall
  brick1: [58, 40],
  brick2: [62, 46],
  brick3: [72, 44],
  candle: [46, 66],
  bearTrap: [78, 36],
  banner: [230, 84],
  wreckingBall: [118, 118],
  pigeon: [88, 54],
  plane: [98, 46],
  trader: [62, 90],
};
const OVERHEAD_BOTTOM_WORLD = 178; // clears a ducking bull (142), hits a standing or jumping one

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
  o.w = sw * w.ws;
  o.h = sh * w.ws;
  o.x = w.viewportW + 60 + dx;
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
    o.ropeLen = bottom - o.h / 2 - 0;
    o.y = bottom - o.h;
  } else if (overhead) {
    const lift = opts.lift ?? OVERHEAD_BOTTOM_WORLD + 6;
    o.y = w.groundY - (lift + sh) * w.ws;
  } else {
    o.y = w.groundY - o.h;
  }
  return o;
}

interface Pattern {
  id: number;
  minTime: number;
  weight: number;
  /** returns how long (seconds) the pattern occupies before the next rest gap */
  build: (pool: Obstacle[], w: ObstacleWorld, d: Director) => number;
}

const sp = (w: ObstacleWorld, secs: number) => w.scrollSpeed * secs;

const PATTERNS: Pattern[] = [
  { id: 0, minTime: 0, weight: 3, build: (p, w) => (put(p, w, 'brick1', 0, { variant: 0 }), 0.4) },
  { id: 1, minTime: 0, weight: 3, build: (p, w) => (put(p, w, 'candle', 0), 0.4) },
  { id: 2, minTime: 7, weight: 3, build: (p, w) => (put(p, w, 'banner', 0, { variant: 0 }), 0.5) },
  { id: 3, minTime: 11, weight: 2, build: (p, w) => (put(p, w, 'brick2', 0, { variant: 1 }), 0.4) },
  { id: 4, minTime: 13, weight: 3, build: (p, w, d) => {
      for (let i = 0; i < 3; i++) put(p, w, 'pigeon', sp(w, 0.16) * i + i * 8, { vx: 240, lift: 176 + i * 12 + rand(d) * 14, phase: rand(d) * 6 });
      return 0.7;
    } },
  { id: 5, minTime: 16, weight: 2, build: (p, w) => (put(p, w, 'bearTrap', 0), 0.4) },
  { id: 6, minTime: 19, weight: 3, build: (p, w) => (put(p, w, 'trader', 0, { vx: 250 }), 0.6) },
  { id: 7, minTime: 24, weight: 2, build: (p, w) => (put(p, w, 'brick1', 0), put(p, w, 'brick1', sp(w, 1.05)), 1.3) },
  { id: 8, minTime: 28, weight: 2, build: (p, w) => (put(p, w, 'wreckingBall', 0), 0.6) },
  { id: 9, minTime: 32, weight: 2, build: (p, w, d) => {
      for (let i = 0; i < 3; i++) put(p, w, 'plane', sp(w, 0.2) * i, { vx: 180, variant: 1, lift: 168 + i * 16, phase: rand(d) * 6 });
      return 0.8;
    } },
  { id: 10, minTime: 38, weight: 2, build: (p, w) => (put(p, w, 'brick3', 0, { variant: 2 }), 0.5) },
  { id: 11, minTime: 44, weight: 2, build: (p, w) => (put(p, w, 'candle', 0), put(p, w, 'banner', sp(w, 1.0), { variant: 1 }), 1.5) },
  { id: 12, minTime: 52, weight: 2, build: (p, w, d) => {
      put(p, w, 'trader', 0, { vx: 260 });
      for (let i = 0; i < 2; i++) put(p, w, 'pigeon', sp(w, 1.15) + i * 40, { vx: 240, lift: 178 + i * 14, phase: rand(d) * 6 });
      return 1.6;
    } },
  { id: 13, minTime: 60, weight: 2, build: (p, w) => (put(p, w, 'bearTrap', 0), put(p, w, 'banner', sp(w, 0.85), { variant: 2 }), 1.4) },
  { id: 14, minTime: 70, weight: 1, build: (p, w) => (put(p, w, 'brick1', 0), put(p, w, 'candle', sp(w, 0.95)), put(p, w, 'brick2', sp(w, 1.9), { variant: 1 }), 2.4) },
  { id: 15, minTime: 80, weight: 1, build: (p, w) => (put(p, w, 'trader', 0, { vx: 270 }), put(p, w, 'trader', sp(w, 0.9), { vx: 270 }), 1.6) },
];

export function spawnIfDue(pool: Obstacle[], d: Director, w: ObstacleWorld, dt: number): void {
  if (!d.enabled) return;
  d.time += dt;
  d.timer -= dt;
  if (d.timer > 0) return;
  let total = 0;
  for (const p of PATTERNS) if (d.time >= p.minTime && p.id !== d.lastPattern) total += p.weight;
  let r = rand(d) * total;
  let pick: Pattern = PATTERNS[0];
  for (const p of PATTERNS) {
    if (d.time < p.minTime || p.id === d.lastPattern) continue;
    r -= p.weight;
    if (r <= 0) {
      pick = p;
      break;
    }
  }
  const dur = pick.build(pool, w, d);
  d.lastPattern = pick.id;
  d.spawned++;
  // rest gap shrinks with time, never below 0.85 s
  const rest = Math.max(0.85, 1.9 - d.time / 95) + rand(d) * 0.55;
  d.timer = dur + rest;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Collision rect (css px). Birds and runners are a little forgiving. */
export function obstacleRect(o: Obstacle, ws: number, out: Rect): Rect {
  switch (o.kind) {
    case 'wreckingBall': {
      const ang = Math.sin(o.phase) * 0.26;
      const cx = o.x + o.w / 2 + Math.sin(ang) * o.ropeLen * 0.45;
      const r = o.w * 0.4;
      out.x = cx - r;
      out.w = r * 2;
      out.y = o.y + o.h * 0.1;
      out.h = o.h * 0.8;
      return out;
    }
    case 'candle':
      out.x = o.x + o.w * 0.08;
      out.w = o.w * 0.84;
      out.y = o.y + o.h * 0.3;
      out.h = o.h * 0.68;
      return out;
    case 'pigeon':
    case 'plane':
      out.x = o.x + o.w * 0.12;
      out.w = o.w * 0.76;
      out.y = o.y + o.h * 0.1;
      out.h = o.h * 0.8;
      return out;
    case 'trader':
      // legs and briefcase only: the bull hurdles the runner
      out.x = o.x + o.w * 0.2;
      out.w = o.w * 0.6;
      out.y = o.y + o.h * 0.56;
      out.h = o.h * 0.44;
      return out;
    default:
      out.x = o.x + o.w * 0.06;
      out.w = o.w * 0.88;
      out.y = o.y + o.h * 0.04;
      out.h = o.h * 0.96;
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
// Art (all vector, no gradients / blur): ink outline, flat fills, one highlight and one shade.
// ---------------------------------------------------------------------------------------------

const INK = '#0E0D0C';
const CREAM = '#E8DFC9';
const STAMP = '#C23B22';
const BRONZE = '#C97B1A';
const GOLD = '#F2B24A';

function inkW(ws: number): number {
  return Math.max(2, 3.2 * ws);
}

function drawBricks(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number): void {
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
      ctx.fillStyle = tone === 0 ? '#B5472B' : tone === 1 ? '#9C3A22' : '#C4552F';
      ctx.fillRect(cx, y, sw, rh);
      // top light, bottom shade
      ctx.fillStyle = 'rgba(255,214,170,0.35)';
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

function drawCandle(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number): void {
  const wickW = Math.max(5, 7 * ws);
  const cx = o.x + o.w / 2;
  const wickTop = o.h * 0.2;
  const bodyTop = o.y + wickTop;
  const bodyH = o.h - wickTop - o.h * 0.04;
  ctx.lineWidth = inkW(ws);
  ctx.strokeStyle = INK;
  ctx.fillStyle = CREAM;
  ctx.fillRect(cx - wickW / 2, o.y - o.h * 0.1, wickW, o.h * 1.14);
  ctx.strokeRect(cx - wickW / 2, o.y - o.h * 0.1, wickW, o.h * 1.14);
  ctx.fillStyle = STAMP;
  ctx.fillRect(o.x, bodyTop, o.w, bodyH);
  ctx.fillStyle = '#8f2716';
  ctx.fillRect(o.x + o.w * 0.66, bodyTop, o.w * 0.34, bodyH);
  ctx.fillStyle = 'rgba(255,190,170,0.5)';
  ctx.fillRect(o.x + o.w * 0.12, bodyTop + 4 * ws, o.w * 0.14, bodyH - 8 * ws);
  ctx.strokeRect(o.x, bodyTop, o.w, bodyH);
  // down arrow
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

function drawTrap(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number): void {
  ctx.lineWidth = inkW(ws);
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  const baseH = o.h * 0.42;
  const by = o.y + o.h - baseH;
  ctx.fillStyle = '#4D555E';
  ctx.fillRect(o.x, by, o.w, baseH);
  ctx.fillStyle = '#2F363D';
  ctx.fillRect(o.x + o.w * 0.7, by, o.w * 0.3, baseH);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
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
  // spring + chain
  ctx.strokeStyle = BRONZE;
  ctx.lineWidth = Math.max(2, 2.2 * ws);
  ctx.beginPath();
  ctx.moveTo(o.x + o.w * 0.5, o.y + o.h);
  ctx.lineTo(o.x + o.w * 0.5 + o.w * 0.2, o.y + o.h - baseH * 0.6);
  ctx.stroke();
}

const BANNER_TEXT = ['SELL', 'BEAR MKT', 'DUMP'];

function drawBanner(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number): void {
  ctx.lineWidth = inkW(ws);
  ctx.strokeStyle = INK;
  ctx.lineCap = 'round';
  // chains up to the top of the screen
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
  ctx.lineWidth = inkW(ws);
  ctx.strokeStyle = INK;
  ctx.fillStyle = '#171513';
  ctx.fillRect(o.x, o.y, o.w, o.h);
  ctx.fillStyle = STAMP;
  ctx.fillRect(o.x, o.y, o.w, o.h * 0.26);
  ctx.fillStyle = '#0E0D0C';
  ctx.fillRect(o.x + o.w * 0.84, o.y + o.h * 0.26, o.w * 0.16, o.h * 0.74);
  ctx.strokeRect(o.x, o.y, o.w, o.h);
  ctx.strokeStyle = BRONZE;
  ctx.lineWidth = Math.max(1.5, 2 * ws);
  ctx.strokeRect(o.x + 5 * ws, o.y + 5 * ws, o.w - 10 * ws, o.h - 10 * ws);
  ctx.fillStyle = CREAM;
  ctx.font = `${Math.round(o.h * 0.52)}px Anton, Impact, 'Arial Narrow Bold', sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(BANNER_TEXT[o.variant % BANNER_TEXT.length], o.x + o.w * 0.45, o.y + o.h * 0.6);
  // rivets
  ctx.fillStyle = GOLD;
  for (const lx of links) {
    ctx.beginPath();
    ctx.arc(lx, o.y + 5 * ws, 2.4 * ws, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBall(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number): void {
  const ang = Math.sin(o.phase) * 0.26;
  const ax = o.x + o.w / 2;
  const cx = ax + Math.sin(ang) * o.ropeLen * 0.45;
  const cy = o.y + o.h / 2 + (1 - Math.cos(ang)) * 0;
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
  ctx.fillStyle = '#383E46';
  ctx.strokeStyle = INK;
  ctx.lineWidth = inkW(ws);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1E2329';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.9, -0.6, 1.9);
  ctx.lineTo(cx, cy);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.35, cy - r * 0.4, r * 0.22, r * 0.12, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  // hook
  ctx.fillStyle = GOLD;
  ctx.fillRect(cx - 4 * ws, cy - r - 6 * ws, 8 * ws, 8 * ws);
  ctx.strokeRect(cx - 4 * ws, cy - r - 6 * ws, 8 * ws, 8 * ws);
}

function drawPigeon(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number): void {
  const cx = o.x + o.w * 0.5;
  const cy = o.y + o.h * 0.55;
  const s = o.w / 52;
  const flap = Math.sin(o.phase);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.lineWidth = inkW(ws) / s;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  // far wing
  ctx.fillStyle = '#7d8793';
  ctx.beginPath();
  ctx.moveTo(-4, -2);
  ctx.lineTo(8 + flap * 4, -22 - flap * 12);
  ctx.lineTo(18, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // tail
  ctx.fillStyle = '#6b7480';
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(30, -3);
  ctx.lineTo(28, 7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // body
  ctx.fillStyle = '#9aa3ad';
  ctx.beginPath();
  ctx.ellipse(2, 2, 19, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#b8c0c8';
  ctx.beginPath();
  ctx.ellipse(-2, 5, 12, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // neck sheen + head
  ctx.fillStyle = '#5fa39a';
  ctx.beginPath();
  ctx.ellipse(-14, -2, 6, 5, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#9aa3ad';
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
  // near wing
  ctx.fillStyle = '#aab3bd';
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

function drawTrader(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number): void {
  const s = o.h / 100;
  const cx = o.x + o.w / 2;
  const gy = o.y + o.h;
  const stride = Math.sin(o.phase);
  const lift = Math.abs(Math.cos(o.phase)) * 5 * s;
  ctx.save();
  ctx.translate(cx, gy - lift);
  ctx.scale(-s, s); // facing left, toward the bull
  ctx.lineWidth = inkW(ws) / s;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const leg = (ph: number, col: string) => {
    const a = Math.sin(ph) * 0.9;
    const kx = Math.sin(a) * 22;
    const ky = -26 + Math.abs(Math.cos(a)) * 4;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 11 / 1;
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
  leg(o.phase + Math.PI, '#222c42');
  // flying papers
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
  // torso
  ctx.lineWidth = 3.4;
  ctx.fillStyle = '#2b3a55';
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
  // head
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
  // arms + briefcase
  const arm = (ph: number) => {
    const a = Math.sin(ph) * 0.8;
    const hx = 6 + Math.sin(a) * 20;
    const hy = -62 + Math.abs(Math.cos(a)) * -6;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(2, -76);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.strokeStyle = '#2b3a55';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(2, -76);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    return [hx, hy] as const;
  };
  const [bx, by] = arm(o.phase);
  ctx.fillStyle = '#7a4a22';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.fillRect(bx - 4, by - 2, 20, 15);
  ctx.strokeRect(bx - 4, by - 2, 20, 15);
  leg(o.phase, '#2b3a55');
  void stride;
  ctx.restore();
}

export function drawObstacle(ctx: CanvasRenderingContext2D, o: Obstacle, ws: number): void {
  switch (o.kind) {
    case 'brick1':
    case 'brick2':
    case 'brick3':
      drawBricks(ctx, o, ws);
      break;
    case 'candle':
      drawCandle(ctx, o, ws);
      break;
    case 'bearTrap':
      drawTrap(ctx, o, ws);
      break;
    case 'banner':
      drawBanner(ctx, o, ws);
      break;
    case 'wreckingBall':
      drawBall(ctx, o, ws);
      break;
    case 'pigeon':
      drawPigeon(ctx, o, ws);
      break;
    case 'plane':
      drawPlane(ctx, o, ws);
      break;
    case 'trader':
      drawTrader(ctx, o, ws);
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
