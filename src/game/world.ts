/**
 * Wall Street world: pre-rendered, seamless parallax layers (sky, haze skyline, mid towers,
 * Wall St facades, sidewalk props, road) in four palettes. Everything is painted once per
 * size / palette / DPR change; each frame is only a few drawImage() calls (no gradients,
 * no shadowBlur, no filters). No real logos or institution marks: generic signage only.
 */

export type EnvName = 'day' | 'dawn' | 'night' | 'storm' | 'mud';
export const ENV_NAMES: readonly EnvName[] = ['day', 'dawn', 'night', 'storm', 'mud'];

export type Surface = 'tar' | 'wet' | 'mud';
/** What the ground is made of: drives hoof dust, impact particles and shadow strength. */
export const SURFACE_OF: Record<EnvName, Surface> = { day: 'tar', dawn: 'tar', night: 'tar', storm: 'wet', mud: 'mud' };
/** Soft shadow tint + opacity per env (night is faint, mud is dark and wet). */
const SHADOW: Record<EnvName, { rgb: string; a: number; dx: number }> = {
  day: { rgb: '15,23,42', a: 0.4, dx: -0.12 },
  dawn: { rgb: '40,20,50', a: 0.38, dx: 0.3 },
  night: { rgb: '0,0,10', a: 0.32, dx: -0.05 },
  storm: { rgb: '10,14,20', a: 0.3, dx: 0 },
  mud: { rgb: '25,14,6', a: 0.55, dx: -0.04 },
};

interface Palette {
  skyTop: string;
  skyMid: string;
  skyBot: string;
  haze: string;
  sun: { x: number; y: number; r: number; core: string; glow: string } | null;
  moon: boolean;
  stars: boolean;
  cloud: string;
  cloudAlpha: number;
  farTop: string;
  farBot: string;
  midA: string;
  midB: string;
  midEdge: string;
  stoneL: string;
  stoneD: string;
  stoneLine: string;
  glassA: string;
  glassB: string;
  winOff: string;
  winLit: string;
  litProb: number;
  roofAccent: string;
  sidewalk: string;
  sidewalkLine: string;
  curb: string;
  roadTop: string;
  roadBot: string;
  roadSpeck: string;
  dash: string;
  zebra: string;
  tree: string;
  treeD: string;
  lampGlow: boolean;
  rain: boolean;
}

const PALETTES: Record<EnvName, Palette> = {
  day: {
    skyTop: '#5aa9e6', skyMid: '#9fd0f2', skyBot: '#e6f3fb', haze: '#d3e3ef',
    sun: { x: 0.78, y: 0.2, r: 0.07, core: '#fffbe6', glow: 'rgba(255,244,200,0.55)' },
    moon: false, stars: false, cloud: '#ffffff', cloudAlpha: 0.85,
    farTop: '#b9c9d8', farBot: '#d6e2ec',
    midA: '#9aa9b8', midB: '#8796a6', midEdge: '#76859a',
    stoneL: '#d9d2c3', stoneD: '#b4ab98', stoneLine: '#8d8574',
    glassA: '#7fa6c4', glassB: '#4f7694', winOff: '#5f87a6', winLit: '#ffe9a8', litProb: 0.0,
    roofAccent: '#2f7d4f',
    sidewalk: '#c2c3c4', sidewalkLine: '#a2a4a7', curb: '#e1e1e0',
    roadTop: '#464d57', roadBot: '#363c45', roadSpeck: '#59616c', dash: '#e3e7ec', zebra: '#d5dae0',
    tree: '#4e9a52', treeD: '#37783f', lampGlow: false, rain: false,
  },
  dawn: {
    skyTop: '#46508f', skyMid: '#e58f8a', skyBot: '#ffd9a0', haze: '#f0c7b0',
    sun: { x: 0.28, y: 0.62, r: 0.09, core: '#fff1c4', glow: 'rgba(255,190,120,0.6)' },
    moon: false, stars: false, cloud: '#ffd2c2', cloudAlpha: 0.75,
    farTop: '#9a7f9a', farBot: '#e0b4a6',
    midA: '#8a7490', midB: '#76627f', midEdge: '#665370',
    stoneL: '#e0c4b0', stoneD: '#b08f84', stoneLine: '#8a6c66',
    glassA: '#b58aa0', glassB: '#7d5c84', winOff: '#8a6a8c', winLit: '#ffd58a', litProb: 0.12,
    roofAccent: '#c0593f',
    sidewalk: '#b3a7ad', sidewalkLine: '#968a92', curb: '#d6c9cc',
    roadTop: '#4a4553', roadBot: '#38343f', roadSpeck: '#5d5768', dash: '#f1dfd3', zebra: '#e4d3cb',
    tree: '#6b8f58', treeD: '#4d6f45', lampGlow: false, rain: false,
  },
  night: {
    skyTop: '#070b1f', skyMid: '#141d45', skyBot: '#27346b', haze: '#1c2652',
    sun: null, moon: true, stars: true, cloud: '#3a4a86', cloudAlpha: 0.35,
    farTop: '#161e44', farBot: '#222c5c',
    midA: '#1a2250', midB: '#141b40', midEdge: '#0e1431',
    stoneL: '#3a4268', stoneD: '#272e50', stoneLine: '#1a2040',
    glassA: '#26356e', glassB: '#182352', winOff: '#1b2656', winLit: '#ffd777', litProb: 0.5,
    roofAccent: '#26b56a',
    sidewalk: '#3a3f55', sidewalkLine: '#2a2f44', curb: '#5a6180',
    roadTop: '#202433', roadBot: '#161926', roadSpeck: '#2e3347', dash: '#c9d0e8', zebra: '#aab2cf',
    tree: '#1f4a45', treeD: '#143632', lampGlow: true, rain: false,
  },
  storm: {
    skyTop: '#2a313b', skyMid: '#4b5562', skyBot: '#7d8794', haze: '#6b7582',
    sun: null, moon: false, stars: false, cloud: '#39424e', cloudAlpha: 0.9,
    farTop: '#59626e', farBot: '#7b8591',
    midA: '#525c68', midB: '#454e5a', midEdge: '#39414c',
    stoneL: '#a9a8a2', stoneD: '#83827c', stoneLine: '#63625d',
    glassA: '#5d7288', glassB: '#3d5066', winOff: '#43566c', winLit: '#ffe2a0', litProb: 0.18,
    roofAccent: '#3b8a5c',
    sidewalk: '#7f8590', sidewalkLine: '#656b76', curb: '#a3a8b0',
    roadTop: '#2d333d', roadBot: '#222730', roadSpeck: '#3e4551', dash: '#c8ced6', zebra: '#b2b8c0',
    tree: '#3f6a45', treeD: '#2d5034', lampGlow: true, rain: true,
  },
  mud: {
    skyTop: '#4d4a46', skyMid: '#8a8173', skyBot: '#c4b69c', haze: '#a89c86',
    sun: null, moon: false, stars: false, cloud: '#6a645b', cloudAlpha: 0.9,
    farTop: '#7d7568', farBot: '#a39881',
    midA: '#7a6e5e', midB: '#695e50', midEdge: '#574d41',
    stoneL: '#c2b093', stoneD: '#968568', stoneLine: '#6e6049',
    glassA: '#8a8a7a', glassB: '#5f6658', winOff: '#5b6256', winLit: '#ffe2a0', litProb: 0.1,
    roofAccent: '#8c5a2b',
    sidewalk: '#8d7a5e', sidewalkLine: '#6e5d46', curb: '#a99677',
    roadTop: '#5c4330', roadBot: '#3f2c1d', roadSpeck: '#7a5b3f', dash: '#9a8566', zebra: '#8a7656',
    tree: '#58733a', treeD: '#3f5a2b', lampGlow: false, rain: true,
  },
};

const SPAN = 1176; // css px; multiple of the 98 px lane-dash period so the road tile loops
const DASH_PERIOD = 98;

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function snap(v: number, dpr: number): number {
  return Math.round(v * dpr) / dpr;
}

interface Tile {
  canvas: HTMLCanvasElement;
  h: number; // css height
  dpr: number;
}

function makeTile(
  h: number,
  dpr: number,
  paint: (c: CanvasRenderingContext2D, w: number, h: number) => void,
  ps = 1,
): Tile {
  const canvas = document.createElement('canvas');
  const dp = Math.max(1, Math.min(dpr, 4096 / SPAN));
  canvas.width = Math.round(SPAN * dp);
  canvas.height = Math.max(1, Math.round(h * dp));
  const c = canvas.getContext('2d');
  if (c) {
    c.setTransform(dp * ps, 0, 0, dp * ps, 0, 0);
    paint(c, SPAN / ps, h / ps);
  }
  return { canvas, h, dpr: dp };
}

function lin(c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, a: string, b: string): CanvasGradient {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  return g;
}

/** Fill the span left to right with [min,max] widths; the last item is stretched to fit exactly. */
function partition(rand: () => number, W: number, minW: number, maxW: number, gapMax: number): { x: number; w: number }[] {
  const out: { x: number; w: number }[] = [];
  let cur = 0;
  while (cur < W) {
    let w = minW + rand() * (maxW - minW);
    const gap = rand() * gapMax;
    if (cur + w + gap + minW * 0.7 > W) w = W - cur;
    out.push({ x: cur, w });
    cur += w + (cur + w >= W ? 0 : gap);
  }
  return out;
}

function windows(
  c: CanvasRenderingContext2D, p: Palette, rand: () => number,
  x: number, y: number, w: number, h: number, cw: number, ch: number, gx: number, gy: number,
): void {
  const cols = Math.max(1, Math.floor((w - gx) / (cw + gx)));
  const rows = Math.max(1, Math.floor((h - gy) / (ch + gy)));
  const ox = x + (w - (cols * (cw + gx) - gx)) / 2;
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      c.fillStyle = rand() < p.litProb ? p.winLit : p.winOff;
      c.fillRect(ox + k * (cw + gx), y + gy + r * (ch + gy), cw, ch);
    }
  }
}

function paintFar(c: CanvasRenderingContext2D, W: number, H: number, p: Palette, seed: number): void {
  const rand = rng(seed);
  c.fillStyle = lin(c, 0, 0, 0, H, p.farTop, p.farBot);
  for (const b of partition(rand, W, 40, 110, 6)) {
    const bh = H * (0.35 + rand() * 0.62);
    c.fillRect(b.x, H - bh, b.w, bh + 1);
    if (rand() < 0.35) c.fillRect(b.x + b.w * 0.45, H - bh - 18 - rand() * 18, 3, 40);
    if (rand() < 0.3) c.fillRect(b.x + 6, H - bh - 8, b.w - 12, 9);
  }
  void W;
}

function paintMid(c: CanvasRenderingContext2D, W: number, H: number, p: Palette, seed: number): void {
  const rand = rng(seed);
  for (const b of partition(rand, W, 70, 150, 10)) {
    const bh = H * (0.3 + rand() * 0.66);
    const y = H - bh;
    c.fillStyle = lin(c, b.x, 0, b.x + b.w, 0, p.midA, p.midB);
    c.fillRect(b.x, y, b.w, bh + 1);
    c.fillStyle = p.midEdge;
    c.fillRect(b.x + b.w - 3, y, 3, bh + 1);
    c.fillRect(b.x, y, b.w, 3);
    windows(c, p, rand, b.x + 5, y + 6, b.w - 10, bh - 8, 6, 8, 5, 6);
    if (rand() < 0.4) {
      c.fillStyle = p.midEdge;
      c.fillRect(b.x + b.w / 2 - 1, y - 22, 2, 22);
    }
  }
  void W;
}

function column(c: CanvasRenderingContext2D, p: Palette, x: number, y: number, w: number, h: number): void {
  c.fillStyle = lin(c, x, 0, x + w, 0, p.stoneL, p.stoneD);
  c.fillRect(x, y, w, h);
  c.fillStyle = p.stoneLine;
  c.fillRect(x - 2, y, w + 4, 4);
  c.fillRect(x - 2, y + h - 5, w + 4, 5);
  c.globalAlpha = 0.35;
  c.fillRect(x + w * 0.3, y + 4, 1.2, h - 9);
  c.fillRect(x + w * 0.62, y + 4, 1.2, h - 9);
  c.globalAlpha = 1;
}

function pennant(c: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  c.fillStyle = '#8a8f98';
  c.fillRect(x, y, 2, 34);
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x + 2, y + 1);
  c.lineTo(x + 24, y + 7);
  c.lineTo(x + 2, y + 15);
  c.closePath();
  c.fill();
}

function storefront(c: CanvasRenderingContext2D, p: Palette, rand: () => number, x: number, w: number, H: number): void {
  const fh = 58;
  const y = H - fh;
  c.fillStyle = p.stoneD;
  c.fillRect(x, y, w, fh);
  c.fillStyle = p.stoneLine;
  c.fillRect(x, y, w, 3);
  const bays = Math.max(2, Math.floor(w / 64));
  const bw = (w - 8) / bays;
  const awn = [p.roofAccent, '#c23b22', '#c97b1a', '#2c5c8a'][Math.floor(rand() * 4)];
  for (let i = 0; i < bays; i++) {
    const bx = x + 4 + i * bw;
    c.fillStyle = p.litProb > 0.3 ? p.winLit : p.winOff;
    c.fillRect(bx + 4, y + 20, bw - 8, fh - 20);
    c.fillStyle = 'rgba(255,255,255,0.18)';
    c.beginPath();
    c.moveTo(bx + 4, y + 20);
    c.lineTo(bx + 4 + (bw - 8) * 0.45, y + 20);
    c.lineTo(bx + 4, y + fh);
    c.closePath();
    c.fill();
    c.fillStyle = p.stoneLine;
    c.fillRect(bx + bw / 2 - 1, y + 20, 2, fh - 20);
    // striped awning
    const ay = y + 8;
    for (let k = 0; k < 6; k++) {
      c.fillStyle = k % 2 ? '#f1ead8' : awn;
      c.fillRect(bx + 2 + (k * (bw - 4)) / 6, ay, (bw - 4) / 6 + 0.6, 12);
    }
    c.fillStyle = 'rgba(0,0,0,0.25)';
    c.fillRect(bx + 2, ay + 12, bw - 4, 3);
  }
}

function cornice(c: CanvasRenderingContext2D, p: Palette, x: number, y: number, w: number): void {
  c.fillStyle = p.stoneL;
  c.fillRect(x - 4, y - 7, w + 8, 7);
  c.fillStyle = p.stoneLine;
  c.fillRect(x - 4, y - 1, w + 8, 2);
  c.globalAlpha = 0.6;
  for (let k = x; k < x + w; k += 9) c.fillRect(k, y - 7, 3, 4);
  c.globalAlpha = 1;
}

function roofBillboard(c: CanvasRenderingContext2D, p: Palette, x: number, y: number, w: number, text: string): void {
  const bw = Math.min(w - 8, 150);
  const bx = x + (w - bw) / 2;
  c.fillStyle = '#2f3540';
  c.fillRect(bx + 10, y - 22, 3, 22);
  c.fillRect(bx + bw - 13, y - 22, 3, 22);
  c.fillStyle = '#0E0D0C';
  c.fillRect(bx, y - 52, bw, 32);
  c.strokeStyle = '#C97B1A';
  c.lineWidth = 2;
  c.strokeRect(bx + 2, y - 50, bw - 4, 28);
  c.fillStyle = '#F2B24A';
  c.font = '15px Anton, Impact, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, bx + bw / 2, y - 35);
  c.fillStyle = '#2FD27A';
  c.fillRect(bx + 8, y - 28, bw * 0.34, 2);
  c.fillStyle = '#C23B22';
  c.fillRect(bx + bw * 0.5, y - 28, bw * 0.4, 2);
}

function scaffold(c: CanvasRenderingContext2D, x: number, w: number, y: number, H: number): void {
  c.strokeStyle = '#2f3540';
  c.lineWidth = 2;
  c.globalAlpha = 0.85;
  const lvls = 4;
  for (let k = 0; k <= lvls; k++) {
    const ly = y + ((H - 60 - y) * k) / lvls;
    c.beginPath();
    c.moveTo(x, ly);
    c.lineTo(x + w, ly);
    c.stroke();
  }
  for (let k = 0; k <= 3; k++) {
    c.beginPath();
    c.moveTo(x + (w * k) / 3, y);
    c.lineTo(x + (w * k) / 3, H - 60);
    c.stroke();
  }
  c.globalAlpha = 0.5;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x + w / 3, y + (H - 60 - y) / lvls);
  c.moveTo(x + w / 3, y);
  c.lineTo(x + (2 * w) / 3, y + (H - 60 - y) / lvls);
  c.stroke();
  c.globalAlpha = 1;
}

const BILLBOARDS = ['THE BULLS ARE ONCHAIN', 'BUY THE DIP', 'BULL RUN', 'HODL THE LINE'];

function paintNear(c: CanvasRenderingContext2D, W: number, H: number, p: Palette, seed: number): void {
  const rand = rng(seed);
  const items = partition(rand, W, 150, 300, 14);
  let templeDone = false;
  items.forEach((b, i) => {
    const kind = !templeDone && b.w > 190 && i > 0 ? 'temple' : (['tower', 'glass', 'tower', 'clock'] as const)[Math.floor(rand() * 4)];
    if (kind === 'temple') templeDone = true;
    const x = b.x;
    const w = b.w;
    if (kind === 'temple') {
      const bh = H * 0.5;
      const y = H - bh;
      // steps
      c.fillStyle = p.stoneD;
      c.fillRect(x - 6, H - 12, w + 12, 12);
      c.fillStyle = p.stoneL;
      c.fillRect(x - 2, H - 22, w + 4, 10);
      // body + columns
      c.fillStyle = lin(c, 0, y + 40, 0, H, p.stoneL, p.stoneD);
      c.fillRect(x, y + 34, w, bh - 54);
      const n = Math.max(4, Math.floor(w / 36));
      const cw = 12;
      const gap = (w - 24 - n * cw) / (n - 1);
      for (let k = 0; k < n; k++) column(c, p, x + 12 + k * (cw + gap), y + 44, cw, bh - 76);
      // entablature + pediment
      c.fillStyle = p.stoneL;
      c.fillRect(x - 4, y + 22, w + 8, 14);
      c.fillStyle = p.stoneLine;
      c.fillRect(x - 4, y + 34, w + 8, 3);
      c.fillStyle = lin(c, 0, y - 22, 0, y + 22, p.stoneL, p.stoneD);
      c.beginPath();
      c.moveTo(x - 6, y + 22);
      c.lineTo(x + w / 2, y - 22);
      c.lineTo(x + w + 6, y + 22);
      c.closePath();
      c.fill();
      c.strokeStyle = p.stoneLine;
      c.lineWidth = 2;
      c.stroke();
      c.fillStyle = p.stoneD;
      c.beginPath();
      c.moveTo(x + w * 0.2, y + 18);
      c.lineTo(x + w / 2, y - 9);
      c.lineTo(x + w * 0.8, y + 18);
      c.closePath();
      c.fill();
      pennant(c, x + 6, y - 44, p.roofAccent);
      pennant(c, x + w - 8, y - 44, p.roofAccent);
      // door
      c.fillStyle = p.stoneLine;
      c.fillRect(x + w / 2 - 14, H - 62, 28, 40);
    } else if (kind === 'tower') {
      const tiers = 2 + Math.floor(rand() * 2);
      let tw = w;
      let ty = H;
      let tx = x;
      for (let t = 0; t < tiers; t++) {
        const th = H * (0.2 + rand() * 0.2) * (t === 0 ? 1.2 : 1);
        c.fillStyle = lin(c, tx, 0, tx + tw, 0, p.stoneL, p.stoneD);
        c.fillRect(tx, ty - th, tw, th + 1);
        c.fillStyle = p.stoneLine;
        c.fillRect(tx, ty - th, tw, 3);
        // piers
        c.globalAlpha = 0.4;
        for (let k = 1; k < Math.floor(tw / 22); k++) c.fillRect(tx + k * 22, ty - th + 3, 1.4, th - 3);
        c.globalAlpha = 1;
        windows(c, p, rand, tx + 4, ty - th + 6, tw - 8, th - 8, 8, 11, 6, 8);
        ty -= th;
        const shrink = 18 + rand() * 20;
        tx += shrink / 2;
        tw -= shrink;
        if (tw < 50) break;
      }
      storefront(c, p, rand, x, w, H);
      if (rand() < 0.3) scaffold(c, x + 4, Math.min(70, w * 0.4), H - H * 0.5, H);
      cornice(c, p, tx, ty, tw);
      c.fillStyle = p.roofAccent;
      c.beginPath();
      c.moveTo(tx, ty);
      c.lineTo(tx + tw / 2, ty - 26);
      c.lineTo(tx + tw, ty);
      c.closePath();
      c.fill();
      c.fillStyle = p.stoneLine;
      c.fillRect(tx + tw / 2 - 1, ty - 52, 2, 28);
    } else if (kind === 'glass') {
      const bh = H * (0.5 + rand() * 0.45);
      const y = H - bh;
      c.fillStyle = lin(c, x, y, x + w, H, p.glassA, p.glassB);
      c.fillRect(x, y, w, bh + 1);
      windows(c, p, rand, x + 3, y + 6, w - 6, bh - 8, 14, 16, 4, 5);
      c.fillStyle = 'rgba(255,255,255,0.16)';
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + w * 0.55, y);
      c.lineTo(x + w * 0.1, y + bh);
      c.lineTo(x, y + bh);
      c.closePath();
      c.fill();
      c.fillStyle = p.stoneLine;
      c.fillRect(x, y, w, 4);
      cornice(c, p, x, y, w);
      roofBillboard(c, p, x, y - 7, w, BILLBOARDS[Math.floor(rand() * BILLBOARDS.length)]);
      storefront(c, p, rand, x, w, H);
    } else {
      const bh = H * (0.62 + rand() * 0.3);
      const y = H - bh;
      const cw = Math.min(w, 110);
      const cx = x + (w - cw) / 2;
      c.fillStyle = lin(c, cx, 0, cx + cw, 0, p.stoneL, p.stoneD);
      c.fillRect(cx, y, cw, bh + 1);
      c.fillStyle = p.stoneLine;
      c.fillRect(cx - 3, y, cw + 6, 6);
      c.fillStyle = '#f3efe2';
      c.beginPath();
      c.arc(cx + cw / 2, y + 40, 24, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = p.stoneLine;
      c.lineWidth = 3;
      c.stroke();
      c.beginPath();
      c.moveTo(cx + cw / 2, y + 40);
      c.lineTo(cx + cw / 2, y + 26);
      c.moveTo(cx + cw / 2, y + 40);
      c.lineTo(cx + cw / 2 + 10, y + 44);
      c.lineWidth = 2.2;
      c.stroke();
      windows(c, p, rand, cx + 6, y + 76, cw - 12, bh - 130, 10, 14, 8, 10);
      storefront(c, p, rand, cx, cw, H);
      c.fillStyle = p.roofAccent;
      c.beginPath();
      c.moveTo(cx - 4, y);
      c.lineTo(cx + cw / 2, y - 52);
      c.lineTo(cx + cw + 4, y);
      c.closePath();
      c.fill();
    }
  });
  void W;
}

function paintProps(c: CanvasRenderingContext2D, W: number, H: number, p: Palette, seed: number): void {
  const rand = rng(seed);
  const band = Math.max(12, H * 0.16);
  const baseY = H - band * 0.42; // feet of the props
  // sidewalk
  c.fillStyle = p.sidewalk;
  c.fillRect(0, H - band, W, band);
  c.fillStyle = p.sidewalkLine;
  for (let x = 0; x < W; x += 84) c.fillRect(x, H - band, 1.5, band);
  c.fillRect(0, H - band, W, 2);
  c.fillStyle = p.curb;
  c.fillRect(0, H - 4, W, 4);

  const kinds = ['lamp', 'tree', 'hydrant', 'sign', 'bin', 'tree', 'lamp', 'light', 'bench', 'tree'] as const;
  const slots = kinds.length;
  for (let i = 0; i < slots; i++) {
    const x = ((i + 0.3 + rand() * 0.4) / slots) * W;
    const k = kinds[i];
    if (k === 'lamp') {
      c.fillStyle = '#2f3540';
      c.fillRect(x - 2, baseY - 112, 4, 112);
      c.fillRect(x - 2, baseY - 112, 26, 3);
      c.fillStyle = p.lampGlow ? '#fff2b8' : '#e8ecf0';
      c.fillRect(x + 18, baseY - 112, 10, 6);
      if (p.lampGlow) {
        const g = c.createRadialGradient(x + 23, baseY - 108, 2, x + 23, baseY - 108, 70);
        g.addColorStop(0, 'rgba(255,230,150,0.55)');
        g.addColorStop(1, 'rgba(255,230,150,0)');
        c.fillStyle = g;
        c.fillRect(x - 50, baseY - 180, 150, 180);
      }
    } else if (k === 'tree') {
      c.fillStyle = '#4a3b2f';
      c.fillRect(x - 3, baseY - 54, 6, 54);
      const r0 = 26 + rand() * 8;
      for (let j = 0; j < 5; j++) {
        c.fillStyle = j % 2 ? p.tree : p.treeD;
        c.beginPath();
        c.arc(x + (j - 2) * 11 + rand() * 4, baseY - 66 - (j % 2) * 9, r0 * (0.7 + rand() * 0.3), 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = '#3b3f48';
      c.fillRect(x - 12, baseY - 6, 24, 6);
    } else if (k === 'hydrant') {
      c.fillStyle = '#c93a32';
      c.fillRect(x - 6, baseY - 26, 12, 26);
      c.fillRect(x - 9, baseY - 18, 18, 6);
      c.beginPath();
      c.arc(x, baseY - 28, 7, Math.PI, 0);
      c.fill();
    } else if (k === 'sign') {
      c.fillStyle = '#2f3540';
      c.fillRect(x - 2, baseY - 96, 4, 96);
      c.fillStyle = '#1f6b46';
      c.fillRect(x - 36, baseY - 116, 72, 22);
      c.strokeStyle = '#f4f7f2';
      c.lineWidth = 1.5;
      c.strokeRect(x - 34, baseY - 114, 68, 18);
      c.fillStyle = '#f4f7f2';
      c.font = 'bold 13px ui-sans-serif, system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('WALL ST', x, baseY - 104);
    } else if (k === 'bin') {
      c.fillStyle = '#3d6b55';
      c.fillRect(x - 9, baseY - 28, 18, 28);
      c.fillStyle = '#2e5442';
      c.fillRect(x - 11, baseY - 31, 22, 5);
    } else if (k === 'light') {
      c.fillStyle = '#2f3540';
      c.fillRect(x - 2, baseY - 100, 4, 100);
      c.fillRect(x - 8, baseY - 118, 16, 34);
      const cols = ['#d93b3b', '#e6b52c', '#38b56b'];
      for (let j = 0; j < 3; j++) {
        c.fillStyle = j === 2 ? cols[2] : '#4a2a2a';
        c.beginPath();
        c.arc(x, baseY - 110 + j * 11, 4, 0, Math.PI * 2);
        c.fill();
      }
    } else {
      c.fillStyle = '#6b4b32';
      c.fillRect(x - 20, baseY - 20, 40, 5);
      c.fillRect(x - 20, baseY - 32, 40, 4);
      c.fillStyle = '#2f3540';
      c.fillRect(x - 18, baseY - 15, 3, 15);
      c.fillRect(x + 15, baseY - 15, 3, 15);
    }
  }
}

function paintMudRoad(c: CanvasRenderingContext2D, W: number, H: number, p: Palette, seed: number): void {
  const rand = rng(seed);
  c.fillStyle = lin(c, 0, 0, 0, H, p.roadTop, p.roadBot);
  c.fillRect(0, 0, W, H);
  // clumps of lighter and darker earth
  for (let i = 0; i < 260; i++) {
    c.fillStyle = rand() < 0.5 ? 'rgba(120,88,58,0.35)' : 'rgba(30,18,10,0.3)';
    const w = 6 + rand() * 26;
    c.beginPath();
    c.ellipse(rand() * W, rand() * H, w, 1.5 + rand() * 4, 0, 0, Math.PI * 2);
    c.fill();
  }
  // wheel ruts (full width, so the tile loops)
  const ruts = [H * 0.3, H * 0.62];
  for (const ry of ruts) {
    c.fillStyle = 'rgba(25,14,7,0.5)';
    c.fillRect(0, ry, W, 6);
    c.fillStyle = 'rgba(160,125,90,0.28)';
    c.fillRect(0, ry + 6, W, 2);
    c.fillStyle = 'rgba(255,255,255,0.1)';
    c.fillRect(0, ry + 1, W, 1.2);
  }
  // puddles with a sky sheen
  const puddles = [180, 470, 760, 1020];
  puddles.forEach((px, i) => {
    const py = H * (0.34 + (i % 2) * 0.3) + 4;
    const rx = 44 + rand() * 24;
    c.fillStyle = 'rgba(20,12,6,0.55)';
    c.beginPath();
    c.ellipse(px, py, rx + 4, 8.5, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = p.skyBot;
    c.globalAlpha = 0.55;
    c.beginPath();
    c.ellipse(px, py - 0.5, rx, 6.5, 0, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 0.5;
    c.fillStyle = '#ffffff';
    c.fillRect(px - rx * 0.5, py - 3, rx * 0.5, 1.4);
    c.globalAlpha = 1;
  });
  // stones
  for (let i = 0; i < 70; i++) {
    c.fillStyle = rand() < 0.5 ? '#8f836f' : '#5d5242';
    c.fillRect(rand() * W, rand() * H, 2 + rand() * 3, 2);
  }
  c.fillStyle = 'rgba(0,0,0,0.3)';
  c.fillRect(0, 0, W, 3);
  // a few wooden planks across the mud
  c.fillStyle = '#6b4b32';
  for (const x of [330, 340]) c.fillRect(x, 4, 7, H - 4);
}

function paintRoad(c: CanvasRenderingContext2D, W: number, H: number, p: Palette, seed: number, mud = false): void {
  if (mud) {
    paintMudRoad(c, W, H, p, seed);
    return;
  }
  const rand = rng(seed);
  c.fillStyle = lin(c, 0, 0, 0, H, p.roadTop, p.roadBot);
  c.fillRect(0, 0, W, H);
  c.fillStyle = p.roadSpeck;
  c.globalAlpha = 0.5;
  for (let i = 0; i < 520; i++) c.fillRect(rand() * W, rand() * H, 1 + rand() * 2, 1);
  c.globalAlpha = 1;
  // edge line under the curb
  c.fillStyle = 'rgba(0,0,0,0.28)';
  c.fillRect(0, 0, W, 3);
  // lane dashes (period divides the span)
  const laneY = Math.min(H * 0.46, 52);
  c.fillStyle = p.dash;
  for (let x = 0; x < W; x += DASH_PERIOD) if (x + 22 < 800 || x + 22 > 960) c.fillRect(x + 22, laneY, 54, 5);
  // zebra crossing
  c.fillStyle = p.zebra;
  c.globalAlpha = 0.9;
  for (let k = 0; k < 7; k++) c.fillRect(820 + k * 18, 6, 9, H - 6);
  c.globalAlpha = 1;
  // patch + manhole
  c.fillStyle = 'rgba(0,0,0,0.16)';
  c.fillRect(300, laneY + 14, 70, 10);
  c.beginPath();
  c.ellipse(560, laneY + 22, 16, 5, 0, 0, Math.PI * 2);
  c.fill();
}

export class WorldRenderer {
  private env: EnvName = 'day';
  private key = '';
  private sky: HTMLCanvasElement | null = null;
  private clouds: Tile | null = null;
  private far: Tile | null = null;
  private mid: Tile | null = null;
  private near: Tile | null = null;
  private props: Tile | null = null;
  private road: Tile | null = null;
  private cachedH = 0;
  private cachedG = 0;
  private cachedW = 0;
  private flash = 0;
  private nextFlash = 3;

  setEnv(env: EnvName): void {
    if (env !== this.env) {
      this.env = env;
      this.key = '';
    }
  }

  getEnv(): EnvName {
    return this.env;
  }

  getSurface(): Surface {
    return SURFACE_OF[this.env];
  }

  private shadowCanvas: HTMLCanvasElement | null = null;
  private shadowEnv: EnvName | null = null;

  private getShadowSprite(): HTMLCanvasElement {
    if (this.shadowCanvas && this.shadowEnv === this.env) return this.shadowCanvas;
    const sh = SHADOW[this.env];
    const cv = this.shadowCanvas ?? document.createElement('canvas');
    cv.width = 192;
    cv.height = 48;
    const c = cv.getContext('2d');
    if (c) {
      c.clearRect(0, 0, 192, 48);
      c.save();
      c.translate(96, 24);
      c.scale(1, 0.25);
      const g = c.createRadialGradient(0, 0, 4, 0, 0, 94);
      g.addColorStop(0, `rgba(${sh.rgb},${sh.a})`);
      g.addColorStop(0.55, `rgba(${sh.rgb},${sh.a * 0.55})`);
      g.addColorStop(1, `rgba(${sh.rgb},0)`);
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, 0, 94, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    this.shadowCanvas = cv;
    this.shadowEnv = this.env;
    return cv;
  }

  /** Soft contact shadow (pre-rendered, a single drawImage). liftNorm 0..1 shrinks and fades it. */
  drawShadow(ctx: CanvasRenderingContext2D, centerX: number, yGround: number, baseWidth: number, liftNorm: number): void {
    const sh = SHADOW[this.env];
    const k = 1 - liftNorm * 0.6;
    const a = 1 - liftNorm * 0.85;
    if (a <= 0.02) return;
    const wd = Math.max(8, baseWidth * 1.15 * k);
    const hd = Math.max(3, wd * 0.25);
    ctx.globalAlpha = a;
    ctx.drawImage(this.getShadowSprite(), centerX - wd / 2 + sh.dx * wd, yGround - hd * 0.42, wd, hd);
    ctx.globalAlpha = 1;
  }

  private build(w: number, h: number, yGround: number, dpr: number): void {
    const p = PALETTES[this.env];
    const dFar = Math.min(dpr, 2);
    const dNear = Math.min(dpr, 4096 / SPAN);

    // Sky (full screen, soft: rendered at <= 1.5x)
    const sc = Math.min(dpr, 1.5);
    const sky = document.createElement('canvas');
    sky.width = Math.round(w * sc);
    sky.height = Math.round(yGround * sc) + 2;
    const s = sky.getContext('2d');
    if (s) {
      s.setTransform(sc, 0, 0, sc, 0, 0);
      const g = s.createLinearGradient(0, 0, 0, yGround);
      g.addColorStop(0, p.skyTop);
      g.addColorStop(0.55, p.skyMid);
      g.addColorStop(1, p.skyBot);
      s.fillStyle = g;
      s.fillRect(0, 0, w, yGround + 2);
      if (p.sun) {
        const cx = p.sun.x * w;
        const cy = p.sun.y * yGround;
        const r = p.sun.r * Math.min(w, yGround) * 1.6;
        const glow = s.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 5);
        glow.addColorStop(0, p.sun.glow);
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        s.fillStyle = glow;
        s.fillRect(0, 0, w, yGround + 2);
        s.fillStyle = p.sun.core;
        s.beginPath();
        s.arc(cx, cy, r, 0, Math.PI * 2);
        s.fill();
      }
      if (p.stars) {
        const r = rng(77);
        for (let i = 0; i < 90; i++) {
          s.globalAlpha = 0.35 + r() * 0.6;
          s.fillStyle = '#ffffff';
          const sz = r() < 0.15 ? 2 : 1;
          s.fillRect(r() * w, r() * yGround * 0.6, sz, sz);
        }
        s.globalAlpha = 1;
      }
      if (p.moon) {
        const cx = w * 0.8;
        const cy = yGround * 0.17;
        const mr = Math.min(w, yGround) * 0.055;
        const mg = s.createRadialGradient(cx, cy, mr * 0.5, cx, cy, mr * 5);
        mg.addColorStop(0, 'rgba(210,225,255,0.35)');
        mg.addColorStop(1, 'rgba(210,225,255,0)');
        s.fillStyle = mg;
        s.fillRect(cx - mr * 5, cy - mr * 5, mr * 10, mr * 10);
        s.fillStyle = '#f2f5ff';
        s.beginPath();
        s.arc(cx, cy, mr, 0, Math.PI * 2);
        s.fill();
        s.fillStyle = 'rgba(160,175,215,0.5)';
        s.beginPath();
        s.arc(cx - mr * 0.3, cy - mr * 0.15, mr * 0.2, 0, Math.PI * 2);
        s.arc(cx + mr * 0.25, cy + mr * 0.3, mr * 0.14, 0, Math.PI * 2);
        s.fill();
      }
    }
    this.sky = sky;

    this.clouds = makeTile(yGround * 0.34, dFar, (c, W, H) => {
      const r = rng(31);
      c.globalAlpha = p.cloudAlpha * 0.85;
      for (let i = 0; i < 5; i++) {
        const cx = ((i + r() * 0.6) / 5) * W;
        const cy = H * (0.25 + r() * 0.55);
        const sz = 16 + r() * 18;
        for (let j = 0; j < 5; j++) {
          c.fillStyle = p.cloud;
          c.beginPath();
          c.ellipse(cx + (j - 2) * sz * 0.55, cy + (j % 2) * 4, sz * (0.7 + r() * 0.3), sz * 0.38, 0, 0, Math.PI * 2);
          c.fill();
        }
      }
      c.globalAlpha = 1;
    });
    const ps = Math.min(1.2, Math.max(0.45, Math.min(yGround / 700, 0.35 + w / 1400))); // design-space scale (art drawn for ~700 px)
    this.far = makeTile(yGround * 0.66, dFar, (c, W, H) => paintFar(c, W, H, p, 11), ps);
    this.mid = makeTile(yGround * 0.6, dFar, (c, W, H) => paintMid(c, W, H, p, 23), ps);
    this.near = makeTile(yGround * 0.58, dNear, (c, W, H) => paintNear(c, W, H, p, 47), ps);
    this.props = makeTile(Math.max(150 * ps, yGround * 0.2), dNear, (c, W, H) => paintProps(c, W, H, p, 5), ps);
    this.road = makeTile(Math.max(8, h - yGround + 4), dNear, (c, W, H) => paintRoad(c, W, H, p, 9, this.env === 'mud'));
    this.cachedH = h;
    this.cachedG = yGround;
    this.cachedW = w;
    this.key = `${this.env}|${Math.round(w)}|${Math.round(h)}|${Math.round(yGround)}|${dpr}`;
  }

  private strip(ctx: CanvasRenderingContext2D, t: Tile, scroll: number, w: number, bottomY: number, dpr: number, crisp: boolean): void {
    const off = ((scroll % SPAN) + SPAN) % SPAN;
    const y = crisp ? snap(bottomY - t.h, dpr) : bottomY - t.h;
    for (let x = -off; x < w; x += SPAN) {
      ctx.drawImage(t.canvas, crisp ? snap(x, dpr) : x, y, SPAN, t.h);
    }
  }

  draw(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    yGround: number,
    scroll: number,
    dpr: number,
    timeSec: number,
  ): void {
    const k = `${this.env}|${Math.round(w)}|${Math.round(h)}|${Math.round(yGround)}|${dpr}`;
    if (k !== this.key) this.build(w, h, yGround, dpr);
    const p = PALETTES[this.env];
    const sky = this.sky;
    if (!sky || !this.far || !this.mid || !this.near || !this.props || !this.road || !this.clouds) return;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    ctx.fillStyle = p.skyBot;
    ctx.fillRect(-16, -16, w + 32, yGround + 20);
    ctx.drawImage(sky, 0, 0, w, yGround + 2);
    ctx.globalAlpha = 1;
    this.strip(ctx, this.clouds, scroll * 0.03 + timeSec * 6, w, yGround * 0.5, dpr, false);
    this.strip(ctx, this.far, scroll * 0.08, w, yGround - 4, dpr, false);
    this.strip(ctx, this.mid, scroll * 0.2, w, yGround - 2, dpr, false);
    this.strip(ctx, this.near, scroll * 0.42, w, yGround - 2, dpr, true);
    this.strip(ctx, this.road, scroll, w, yGround + this.road.h - 4, dpr, true);
    this.strip(ctx, this.props, scroll * 0.8, w, yGround, dpr, true);
    // fill any remainder below the road tile
    const roadBottom = yGround + this.road.h - 4;
    if (roadBottom < h + 20) {
      ctx.fillStyle = p.roadBot;
      ctx.fillRect(-16, roadBottom - 1, w + 32, h - roadBottom + 24);
    }
  }

  /** Screen-space weather (rain + lightning). Call after sprites. */
  drawWeather(ctx: CanvasRenderingContext2D, w: number, h: number, scroll: number, timeSec: number, dt: number): void {
    if (!PALETTES[this.env].rain) return;
    ctx.strokeStyle = 'rgba(210,225,240,0.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    const n = 70;
    for (let i = 0; i < n; i++) {
      const sx = (i * 97.3 + scroll * 0.3) % (w + 80);
      const sy = ((i * 53.7 + timeSec * 900) % (h + 60)) - 30;
      ctx.moveTo(w - sx, sy);
      ctx.lineTo(w - sx - 5, sy + 16);
    }
    ctx.stroke();
    this.nextFlash -= dt;
    if (this.nextFlash <= 0) {
      this.flash = 0.5;
      this.nextFlash = 4 + (timeSec * 7.31) % 5;
    }
    if (this.flash > 0.01) {
      ctx.globalAlpha = this.flash * 0.5;
      ctx.fillStyle = '#e8f0ff';
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
      this.flash *= 0.86;
    }
  }

  /** Day/dawn lets the tile heights follow the sprite ground line; exposed for debug. */
  getCachedGround(): number {
    return this.cachedG;
  }
}
