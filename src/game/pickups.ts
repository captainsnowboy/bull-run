/**
 * Pooled pickups (coins, gold bars, shield, magnet), smashed obstacle debris,
 * floating callout popups (CLOSE +25, PERFECT +100, SMASH!), and green candle trail particles.
 * Zero per-frame heap allocations, zero gradients, zero shadowBlur.
 */

export type PickupKind = 'coin' | 'goldBar' | 'shield' | 'magnet';

export interface Pickup {
  active: boolean;
  kind: PickupKind;
  x: number;
  prevX: number;
  y: number;
  prevY: number;
  radius: number;
  phase: number;
  /** Non-zero group ID for 3+ coin arcs/strips to detect Perfect Arc (+100 + slow-mo) */
  groupId: number;
  magnetized: boolean;
}

export interface CoinGroup {
  active: boolean;
  id: number;
  total: number;
  collected: number;
  missed: number;
  resolved: boolean;
}

export interface DebrisPiece {
  active: boolean;
  x: number;
  prevX: number;
  y: number;
  prevY: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  color: string;
  age: number;
  maxAge: number;
}

export interface FloatingPopup {
  active: boolean;
  text: string;
  subtext: string;
  color: string;
  x: number;
  y: number;
  prevY: number;
  age: number;
  maxAge: number;
}

export interface CandleParticle {
  active: boolean;
  x: number;
  prevX: number;
  y: number;
  prevY: number;
  vy: number;
  w: number;
  h: number;
  age: number;
  maxAge: number;
}

export interface ChargeAfterimage {
  active: boolean;
  clip: 'run' | 'jump' | 'duck';
  frame: number;
  x: number;
  age: number;
  maxAge: number;
}

const INK = '#0E0D0C';
const BRONZE = '#C97B1A';
const GOLD = '#F2B24A';
const NEWSPRINT = '#E8DFC9';
const TICKER = '#2FD27A';

export function createPickupPool(n = 48): Pickup[] {
  const pool: Pickup[] = [];
  for (let i = 0; i < n; i++) {
    pool.push({
      active: false,
      kind: 'coin',
      x: 0,
      prevX: 0,
      y: 0,
      prevY: 0,
      radius: 14,
      phase: 0,
      groupId: 0,
      magnetized: false,
    });
  }
  return pool;
}

export function createCoinGroupPool(n = 12): CoinGroup[] {
  const pool: CoinGroup[] = [];
  for (let i = 0; i < n; i++) {
    pool.push({ active: false, id: 0, total: 0, collected: 0, missed: 0, resolved: false });
  }
  return pool;
}

export function createDebrisPool(n = 44): DebrisPiece[] {
  const pool: DebrisPiece[] = [];
  for (let i = 0; i < n; i++) {
    pool.push({
      active: false,
      x: 0,
      prevX: 0,
      y: 0,
      prevY: 0,
      vx: 0,
      vy: 0,
      size: 8,
      rot: 0,
      vrot: 0,
      color: BRONZE,
      age: 0,
      maxAge: 0.65,
    });
  }
  return pool;
}

export function createPopupPool(n = 8): FloatingPopup[] {
  const pool: FloatingPopup[] = [];
  for (let i = 0; i < n; i++) {
    pool.push({
      active: false,
      text: '',
      subtext: '',
      color: GOLD,
      x: 0,
      y: 0,
      prevY: 0,
      age: 0,
      maxAge: 0.9,
    });
  }
  return pool;
}

export function createCandlePool(n = 16): CandleParticle[] {
  const pool: CandleParticle[] = [];
  for (let i = 0; i < n; i++) {
    pool.push({
      active: false,
      x: 0,
      prevX: 0,
      y: 0,
      prevY: 0,
      vy: 0,
      w: 6,
      h: 18,
      age: 0,
      maxAge: 0.6,
    });
  }
  return pool;
}

export function createAfterimagePool(n = 4): ChargeAfterimage[] {
  const pool: ChargeAfterimage[] = [];
  for (let i = 0; i < n; i++) {
    pool.push({
      active: false,
      clip: 'run',
      frame: 0,
      x: 0,
      age: 0,
      maxAge: 0.24,
    });
  }
  return pool;
}

export function allocPickup(pool: Pickup[]): Pickup | null {
  for (let i = 0; i < pool.length; i++) {
    if (!pool[i].active) return pool[i];
  }
  return null;
}

export function allocCoinGroup(pool: CoinGroup[], id: number, total: number): CoinGroup | null {
  for (let i = 0; i < pool.length; i++) {
    if (!pool[i].active) {
      const g = pool[i];
      g.active = true;
      g.id = id;
      g.total = total;
      g.collected = 0;
      g.missed = 0;
      g.resolved = false;
      return g;
    }
  }
  // Recycle oldest resolved slot
  const g = pool[0];
  g.active = true;
  g.id = id;
  g.total = total;
  g.collected = 0;
  g.missed = 0;
  g.resolved = false;
  return g;
}

export function spawnPopup(
  pool: FloatingPopup[],
  x: number,
  y: number,
  text: string,
  subtext: string,
  color: string,
): void {
  let slot = pool[0];
  for (let i = 0; i < pool.length; i++) {
    if (!pool[i].active) {
      slot = pool[i];
      break;
    }
    if (pool[i].age > slot.age) slot = pool[i];
  }
  slot.active = true;
  slot.text = text;
  slot.subtext = subtext;
  slot.color = color;
  slot.x = x;
  slot.y = y;
  slot.prevY = y;
  slot.age = 0;
  slot.maxAge = 0.88;
}

export function spawnDebrisBurst(
  pool: DebrisPiece[],
  x: number,
  y: number,
  colors: string[],
  ws: number,
  randFn: () => number,
): void {
  let spawned = 0;
  for (let i = 0; i < pool.length && spawned < 10; i++) {
    const d = pool[i];
    if (d.active) continue;
    d.active = true;
    d.x = x + (randFn() - 0.5) * 24 * ws;
    d.y = y + (randFn() - 0.5) * 24 * ws;
    d.prevX = d.x;
    d.prevY = d.y;
    d.vx = (140 + randFn() * 340) * ws;
    d.vy = -(180 + randFn() * 320) * ws;
    d.size = (7 + randFn() * 11) * ws;
    d.rot = randFn() * Math.PI * 2;
    d.vrot = (randFn() - 0.5) * 16;
    d.color = colors[spawned % colors.length];
    d.age = 0;
    d.maxAge = 0.55 + randFn() * 0.25;
    spawned++;
  }
}

export function spawnCandleParticle(pool: CandleParticle[], x: number, y: number, ws: number, randFn: () => number): void {
  for (let i = 0; i < pool.length; i++) {
    const c = pool[i];
    if (c.active) continue;
    c.active = true;
    c.x = x + (randFn() - 0.5) * 24 * ws;
    c.y = y - (14 + randFn() * 28) * ws;
    c.prevX = c.x;
    c.prevY = c.y;
    c.vy = -(55 + randFn() * 65) * ws;
    c.w = (6 + randFn() * 4) * ws;
    c.h = (16 + randFn() * 14) * ws;
    c.age = 0;
    c.maxAge = 0.52 + randFn() * 0.2;
    return;
  }
}

// ---------------------------------------------------------------------------
// Vector Rendering (ink-outlined, crisp on light and dark palettes)
// ---------------------------------------------------------------------------

export function drawPickup(
  ctx: CanvasRenderingContext2D,
  p: Pickup,
  ix: number,
  iy: number,
  ws: number,
  isDark: boolean,
): void {
  const r = p.radius;
  const lw = Math.max(1.8, 2.6 * ws);

  if (p.kind === 'coin') {
    const spin = Math.cos(p.phase);
    const rx = Math.max(r * 0.28, Math.abs(spin) * r);
    const bob = Math.sin(p.phase * 1.4) * 2.5 * ws;
    const cy = iy + bob;

    // Subtle readability rim on dark palettes
    if (isDark) {
      ctx.fillStyle = 'rgba(242,178,74,0.24)';
      ctx.beginPath();
      ctx.arc(ix, cy, r * 1.28, 0, Math.PI * 2);
      ctx.fill();
    }

    // Coin body
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.ellipse(ix, cy, rx, r, 0, 0, Math.PI * 2);
    ctx.fill();
    // Inner bronze bevel
    ctx.fillStyle = BRONZE;
    ctx.beginPath();
    ctx.ellipse(ix + rx * 0.14, cy, rx * 0.72, r * 0.74, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.ellipse(ix - rx * 0.04, cy, rx * 0.62, r * 0.66, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bull-horn crescent emblem when face is visible
    if (rx > r * 0.52) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(1.5, 2.2 * ws);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ix, cy - r * 0.08, r * 0.34, 0.22 * Math.PI, 0.78 * Math.PI);
      ctx.stroke();
      ctx.lineCap = 'butt';
    }

    // Crisp ink outline
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.ellipse(ix, cy, rx, r, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Specular spark dot
    ctx.fillStyle = NEWSPRINT;
    ctx.beginPath();
    ctx.arc(ix - rx * 0.32, cy - r * 0.34, Math.max(1.5, r * 0.14), 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (p.kind === 'goldBar') {
    const bob = Math.sin(p.phase * 1.6) * 3 * ws;
    const cy = iy + bob;
    const bw = r * 2.2;
    const bh = r * 1.3;

    // Bright halo so rare gold bar is unmistakable
    ctx.fillStyle = isDark ? 'rgba(242,178,74,0.32)' : 'rgba(242,178,74,0.24)';
    ctx.beginPath();
    ctx.ellipse(ix, cy, bw * 0.72, bh * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();

    // Trapezoid bullion ingot
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(ix - bw * 0.38, cy - bh * 0.5);
    ctx.lineTo(ix + bw * 0.38, cy - bh * 0.5);
    ctx.lineTo(ix + bw * 0.5, cy + bh * 0.5);
    ctx.lineTo(ix - bw * 0.5, cy + bh * 0.5);
    ctx.closePath();
    ctx.fill();

    // Top bevel highlight + right shade
    ctx.fillStyle = NEWSPRINT;
    ctx.beginPath();
    ctx.moveTo(ix - bw * 0.34, cy - bh * 0.42);
    ctx.lineTo(ix + bw * 0.34, cy - bh * 0.42);
    ctx.lineTo(ix + bw * 0.28, cy - bh * 0.14);
    ctx.lineTo(ix - bw * 0.28, cy - bh * 0.14);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = BRONZE;
    ctx.beginPath();
    ctx.moveTo(ix + bw * 0.2, cy - bh * 0.5);
    ctx.lineTo(ix + bw * 0.38, cy - bh * 0.5);
    ctx.lineTo(ix + bw * 0.5, cy + bh * 0.5);
    ctx.lineTo(ix + bw * 0.26, cy + bh * 0.5);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(ix - bw * 0.38, cy - bh * 0.5);
    ctx.lineTo(ix + bw * 0.38, cy - bh * 0.5);
    ctx.lineTo(ix + bw * 0.5, cy + bh * 0.5);
    ctx.lineTo(ix - bw * 0.5, cy + bh * 0.5);
    ctx.closePath();
    ctx.stroke();

    // Stamp "10"
    ctx.fillStyle = INK;
    ctx.font = `bold ${Math.max(9, Math.round(bh * 0.52))}px Anton, Impact, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('10', ix, cy + bh * 0.14);
    return;
  }

  if (p.kind === 'shield') {
    const bob = Math.sin(p.phase * 1.8) * 4 * ws;
    const cy = iy + bob;
    const pulse = 1 + Math.sin(p.phase * 3) * 0.08;
    const sr = r * 1.25 * pulse;

    // Gold badge halo
    ctx.fillStyle = 'rgba(242,178,74,0.32)';
    ctx.beginPath();
    ctx.arc(ix, cy, sr * 1.28, 0, Math.PI * 2);
    ctx.fill();

    // Heraldic shield silhouette
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(ix, cy - sr);
    ctx.lineTo(ix + sr * 0.84, cy - sr * 0.64);
    ctx.lineTo(ix + sr * 0.72, cy + sr * 0.25);
    ctx.lineTo(ix, cy + sr);
    ctx.lineTo(ix - sr * 0.72, cy + sr * 0.25);
    ctx.lineTo(ix - sr * 0.84, cy - sr * 0.64);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = BRONZE;
    ctx.beginPath();
    ctx.moveTo(ix, cy - sr * 0.74);
    ctx.lineTo(ix + sr * 0.56, cy - sr * 0.46);
    ctx.lineTo(ix + sr * 0.48, cy + sr * 0.16);
    ctx.lineTo(ix, cy + sr * 0.72);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(ix, cy - sr);
    ctx.lineTo(ix + sr * 0.84, cy - sr * 0.64);
    ctx.lineTo(ix + sr * 0.72, cy + sr * 0.25);
    ctx.lineTo(ix, cy + sr);
    ctx.lineTo(ix - sr * 0.72, cy + sr * 0.25);
    ctx.lineTo(ix - sr * 0.84, cy - sr * 0.64);
    ctx.closePath();
    ctx.stroke();
    return;
  }

  // Magnet (U-shaped ticker-green magnet)
  const bob = Math.sin(p.phase * 1.8) * 4 * ws;
  const cy = iy + bob;
  const mr = r * 1.2;

  ctx.fillStyle = 'rgba(47,210,122,0.28)';
  ctx.beginPath();
  ctx.arc(ix, cy, mr * 1.32, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = INK;
  ctx.lineWidth = mr * 0.68;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.arc(ix, cy + mr * 0.08, mr * 0.56, Math.PI, 0, false);
  ctx.moveTo(ix - mr * 0.56, cy + mr * 0.08);
  ctx.lineTo(ix - mr * 0.56, cy + mr * 0.72);
  ctx.moveTo(ix + mr * 0.56, cy + mr * 0.08);
  ctx.lineTo(ix + mr * 0.56, cy + mr * 0.72);
  ctx.stroke();

  ctx.strokeStyle = TICKER;
  ctx.lineWidth = mr * 0.42;
  ctx.beginPath();
  ctx.arc(ix, cy + mr * 0.08, mr * 0.56, Math.PI, 0, false);
  ctx.moveTo(ix - mr * 0.56, cy + mr * 0.08);
  ctx.lineTo(ix - mr * 0.56, cy + mr * 0.5);
  ctx.moveTo(ix + mr * 0.56, cy + mr * 0.08);
  ctx.lineTo(ix + mr * 0.56, cy + mr * 0.5);
  ctx.stroke();

  // Magnet silver/cream poles
  ctx.fillStyle = NEWSPRINT;
  ctx.fillRect(ix - mr * 0.78, cy + mr * 0.46, mr * 0.44, mr * 0.28);
  ctx.fillRect(ix + mr * 0.34, cy + mr * 0.46, mr * 0.44, mr * 0.28);
}

export function drawDebris(
  ctx: CanvasRenderingContext2D,
  pool: DebrisPiece[],
  alpha: number,
  ws: number,
): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.5, 2 * ws);
  for (let i = 0; i < pool.length; i++) {
    const d = pool[i];
    if (!d.active) continue;
    const t = d.age / d.maxAge;
    const op = t < 0.65 ? 1 : (1 - t) / 0.35;
    if (op <= 0.02) continue;
    const x = d.prevX + (d.x - d.prevX) * alpha;
    const y = d.prevY + (d.y - d.prevY) * alpha;
    ctx.save();
    ctx.globalAlpha = op;
    ctx.translate(x, y);
    ctx.rotate(d.rot);
    ctx.fillStyle = d.color;
    ctx.fillRect(-d.size * 0.5, -d.size * 0.4, d.size, d.size * 0.8);
    ctx.strokeRect(-d.size * 0.5, -d.size * 0.4, d.size, d.size * 0.8);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

export function drawCandleTrail(
  ctx: CanvasRenderingContext2D,
  pool: CandleParticle[],
  alpha: number,
  ws: number,
): void {
  const lw = Math.max(1.2, 1.8 * ws);
  for (let i = 0; i < pool.length; i++) {
    const c = pool[i];
    if (!c.active) continue;
    const t = c.age / c.maxAge;
    const op = (1 - t) * 0.85;
    if (op <= 0.02) continue;
    const x = c.prevX + (c.x - c.prevX) * alpha;
    const y = c.prevY + (c.y - c.prevY) * alpha;
    ctx.globalAlpha = op;
    // Wick
    ctx.strokeStyle = NEWSPRINT;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(x, y - c.h * 0.72);
    ctx.lineTo(x, y + c.h * 0.72);
    ctx.stroke();
    // Green candle body
    ctx.fillStyle = TICKER;
    ctx.fillRect(x - c.w * 0.5, y - c.h * 0.5, c.w, c.h);
    ctx.strokeStyle = INK;
    ctx.strokeRect(x - c.w * 0.5, y - c.h * 0.5, c.w, c.h);
  }
  ctx.globalAlpha = 1;
}

export function drawPopups(
  ctx: CanvasRenderingContext2D,
  pool: FloatingPopup[],
  alpha: number,
  ws: number,
): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < pool.length; i++) {
    const p = pool[i];
    if (!p.active) continue;
    const t = p.age / p.maxAge;
    const op = t < 0.65 ? 1 : (1 - t) / 0.35;
    if (op <= 0.02) continue;
    const y = p.prevY + (p.y - p.prevY) * alpha;
    const scale = t < 0.14 ? 0.7 + (t / 0.14) * 0.42 : 1.0 + Math.max(0, 0.12 - (t - 0.14) * 0.4);
    ctx.save();
    ctx.globalAlpha = op;
    ctx.translate(p.x, y);
    ctx.scale(scale, scale);

    const fontPx = Math.max(15, Math.round(24 * ws));
    ctx.font = `${fontPx}px Anton, Impact, sans-serif`;
    ctx.lineWidth = Math.max(3, 4.5 * ws);
    ctx.strokeStyle = INK;
    ctx.strokeText(p.text, 0, 0);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, 0, 0);

    if (p.subtext) {
      const subPx = Math.max(10, Math.round(12 * ws));
      ctx.font = `600 ${subPx}px "IBM Plex Mono", ui-monospace, monospace`;
      ctx.lineWidth = Math.max(2.5, 3.5 * ws);
      ctx.strokeText(p.subtext, 0, fontPx * 0.75);
      ctx.fillStyle = NEWSPRINT;
      ctx.fillText(p.subtext, 0, fontPx * 0.75);
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
