/**
 * Wall Street & Dust Road world renderer.
 * Pre-renders seamless parallax layers once per size / env / DPR change; each frame is only
 * a handful of drawImage() calls (no per-frame gradients, shadowBlur, filters, or allocations).
 * No real logos or institution marks: generic signage only.
 */

export type EnvName = 'street' | 'day' | 'dawn' | 'night' | 'storm' | 'mud' | 'dust';
export const ENV_NAMES: readonly EnvName[] = ['street', 'day', 'dawn', 'night', 'storm', 'mud', 'dust'];

export type Surface = 'tar' | 'wet' | 'mud' | 'dust';

/** What the ground is made of: drives hoof dust, impact particles and shadow strength. */
export const SURFACE_OF: Record<EnvName, Surface> = {
  street: 'tar',
  day: 'tar',
  dawn: 'tar',
  night: 'tar',
  storm: 'wet',
  mud: 'mud',
  dust: 'dust',
};

/** Soft shadow tint + opacity per env. */
const SHADOW: Record<EnvName, { rgb: string; a: number; dx: number }> = {
  street: { rgb: '14,13,12', a: 0.44, dx: -0.08 },
  day: { rgb: '15,23,42', a: 0.42, dx: -0.1 },
  dawn: { rgb: '40,20,46', a: 0.4, dx: 0.25 },
  night: { rgb: '4,6,14', a: 0.36, dx: -0.04 },
  storm: { rgb: '10,14,20', a: 0.34, dx: 0 },
  mud: { rgb: '24,14,6', a: 0.54, dx: -0.04 },
  dust: { rgb: '62,36,14', a: 0.42, dx: -0.1 },
};

export interface StreetPalette {
  skyTop: string;
  skyMid: string;
  skyBot: string;
  sun: { x: number; y: number; r: number; core: string; glow: string } | null;
  moon: boolean;
  stars: boolean;
  cloud: string;
  cloudAlpha: number;
  farFillA: string;
  farFillB: string;
  farSide: string;
  farWin: string;
  brickFront: string;
  brickSide: string;
  sandFront: string;
  sandSide: string;
  limeFront: string;
  limeSide: string;
  slateFront: string;
  slateSide: string;
  trimLight: string;
  trimDark: string;
  winOff: string;
  winLit: string;
  litProb: number;
  goldFrame: string;
  awningA: string;
  awningB: string;
  awningStripe: string;
  sidewalk: string;
  sidewalkLine: string;
  curb: string;
  roadTop: string;
  roadBot: string;
  roadSpeck: string;
  dash: string;
  lampGlow: boolean;
  rain: boolean;
  dustHaze: boolean;
  isDark: boolean;
}

const INK = '#0E0D0C';
const BRONZE = '#C97B1A';
const GOLD = '#F2B24A';
const NEWSPRINT = '#E8DFC9';
const STAMP = '#C23B22';
const TICKER = '#2FD27A';

export const PALETTES: Record<EnvName, StreetPalette> = {
  street: {
    skyTop: '#4A9EE3',
    skyMid: '#86C4F2',
    skyBot: '#CBE7FA',
    sun: { x: 0.8, y: 0.16, r: 0.055, core: '#FFF9DF', glow: 'rgba(255,244,200,0.45)' },
    moon: false,
    stars: false,
    cloud: '#FFFFFF',
    cloudAlpha: 0.85,
    farFillA: '#9EB3C8',
    farFillB: '#89A0B8',
    farSide: '#7087A0',
    farWin: '#5C748F',
    brickFront: '#9E472D',
    brickSide: '#6F2F1D',
    sandFront: '#B6956B',
    sandSide: '#876B48',
    limeFront: '#D2C7B2',
    limeSide: '#9F937D',
    slateFront: '#7C8794',
    slateSide: '#555F6B',
    trimLight: '#E3DAC6',
    trimDark: '#574F46',
    winOff: '#25384F',
    winLit: '#93CCF4',
    litProb: 0.27,
    goldFrame: '#DF9B34',
    awningA: '#B83A24',
    awningB: '#1F6B46',
    awningStripe: '#F0E7D4',
    sidewalk: '#BEB9AE',
    sidewalkLine: '#8E887E',
    curb: '#DDD7C9',
    roadTop: '#2E323B',
    roadBot: '#242830',
    roadSpeck: '#454B57',
    dash: '#E8B931',
    lampGlow: false,
    rain: false,
    dustHaze: false,
    isDark: false,
  },
  day: {
    skyTop: '#56A9E8',
    skyMid: '#99CEF5',
    skyBot: '#DFF0FC',
    sun: { x: 0.76, y: 0.18, r: 0.06, core: '#FFFBE6', glow: 'rgba(255,245,205,0.5)' },
    moon: false,
    stars: false,
    cloud: '#FFFFFF',
    cloudAlpha: 0.9,
    farFillA: '#A9BDD0',
    farFillB: '#95ACC2',
    farSide: '#7A91A8',
    farWin: '#637C96',
    brickFront: '#A84E32',
    brickSide: '#763420',
    sandFront: '#C0A076',
    sandSide: '#917450',
    limeFront: '#DDD2BE',
    limeSide: '#ACA08A',
    slateFront: '#8893A0',
    slateSide: '#616B78',
    trimLight: '#EAE2D0',
    trimDark: '#635B50',
    winOff: '#2B415C',
    winLit: '#9AD2F8',
    litProb: 0.28,
    goldFrame: '#E5A43B',
    awningA: '#C23B22',
    awningB: '#267A52',
    awningStripe: '#F4ECDA',
    sidewalk: '#C7C3B9',
    sidewalkLine: '#989389',
    curb: '#E5DFD2',
    roadTop: '#353A44',
    roadBot: '#292D36',
    roadSpeck: '#4E5563',
    dash: '#ECC13D',
    lampGlow: false,
    rain: false,
    dustHaze: false,
    isDark: false,
  },
  dawn: {
    skyTop: '#3E467E',
    skyMid: '#D97E78',
    skyBot: '#FFD494',
    sun: { x: 0.26, y: 0.45, r: 0.075, core: '#FFF0C2', glow: 'rgba(255,184,110,0.58)' },
    moon: false,
    stars: false,
    cloud: '#FFD3C0',
    cloudAlpha: 0.75,
    farFillA: '#8D7694',
    farFillB: '#A38398',
    farSide: '#6A5472',
    farWin: '#554463',
    brickFront: '#8F3F33',
    brickSide: '#612722',
    sandFront: '#B78B70',
    sandSide: '#845E4C',
    limeFront: '#D3B7A4',
    limeSide: '#9B7F70',
    slateFront: '#776D84',
    slateSide: '#51495E',
    trimLight: '#E8CEBA',
    trimDark: '#543F3B',
    winOff: '#292947',
    winLit: '#FFD47F',
    litProb: 0.34,
    goldFrame: '#EB9D38',
    awningA: '#A93828',
    awningB: '#7A4C2A',
    awningStripe: '#F2DCC2',
    sidewalk: '#A9999B',
    sidewalkLine: '#7C6D72',
    curb: '#CCB8B6',
    roadTop: '#332E3B',
    roadBot: '#25212C',
    roadSpeck: '#4A4356',
    dash: '#F2B24A',
    lampGlow: true,
    rain: false,
    dustHaze: false,
    isDark: false,
  },
  night: {
    skyTop: '#070B1E',
    skyMid: '#121B40',
    skyBot: '#212D60',
    sun: null,
    moon: true,
    stars: true,
    cloud: '#2E3D76',
    cloudAlpha: 0.35,
    farFillA: '#172047',
    farFillB: '#1D2856',
    farSide: '#0F1634',
    farWin: '#2A396E',
    brickFront: '#4A2628',
    brickSide: '#2E1619',
    sandFront: '#4E4442',
    sandSide: '#322B2B',
    limeFront: '#53586D',
    limeSide: '#363A4D',
    slateFront: '#36415C',
    slateSide: '#222A3E',
    trimLight: '#767C94',
    trimDark: '#1C2032',
    winOff: '#151E3B',
    winLit: '#FFD878',
    litProb: 0.48,
    goldFrame: '#C9892C',
    awningA: '#6E2420',
    awningB: '#1C4B3B',
    awningStripe: '#B8B09E',
    sidewalk: '#383E52',
    sidewalkLine: '#252A3A',
    curb: '#59617B',
    roadTop: '#1B1F2C',
    roadBot: '#121520',
    roadSpeck: '#2D3347',
    dash: '#E2B442',
    lampGlow: true,
    rain: false,
    dustHaze: false,
    isDark: true,
  },
  storm: {
    skyTop: '#242B34',
    skyMid: '#414B57',
    skyBot: '#6C7785',
    sun: null,
    moon: false,
    stars: false,
    cloud: '#333C48',
    cloudAlpha: 0.9,
    farFillA: '#4E5866',
    farFillB: '#5D6876',
    farSide: '#39424E',
    farWin: '#2B3440',
    brickFront: '#6E392E',
    brickSide: '#4B251E',
    sandFront: '#837460',
    sandSide: '#5E5244',
    limeFront: '#96968E',
    limeSide: '#6D6D66',
    slateFront: '#5B6673',
    slateSide: '#3E4752',
    trimLight: '#B0AFA7',
    trimDark: '#363B42',
    winOff: '#212D3C',
    winLit: '#F7D88A',
    litProb: 0.28,
    goldFrame: '#B88130',
    awningA: '#852D22',
    awningB: '#265441',
    awningStripe: '#C8C3B4',
    sidewalk: '#6E747F',
    sidewalkLine: '#4E545E',
    curb: '#9298A3',
    roadTop: '#252A33',
    roadBot: '#1B1F27',
    roadSpeck: '#3A414E',
    dash: '#C9A84C',
    lampGlow: true,
    rain: true,
    dustHaze: false,
    isDark: true,
  },
  mud: {
    skyTop: '#47433E',
    skyMid: '#7C7466',
    skyBot: '#B8AA90',
    sun: null,
    moon: false,
    stars: false,
    cloud: '#625C52',
    cloudAlpha: 0.88,
    farFillA: '#70685B',
    farFillB: '#867D6C',
    farSide: '#534C42',
    farWin: '#423D34',
    brickFront: '#7D402C',
    brickSide: '#562A1C',
    sandFront: '#967F61',
    sandSide: '#6E5B44',
    limeFront: '#ACA089',
    limeSide: '#7F7562',
    slateFront: '#6C6D68',
    slateSide: '#4C4E4A',
    trimLight: '#C5B89E',
    trimDark: '#473D31',
    winOff: '#2E3436',
    winLit: '#F4D890',
    litProb: 0.16,
    goldFrame: '#BA8130',
    awningA: '#8E3622',
    awningB: '#4B5E36',
    awningStripe: '#D4C7AE',
    sidewalk: '#87755A',
    sidewalkLine: '#63533D',
    curb: '#A49072',
    roadTop: '#5B422E',
    roadBot: '#3E2B1C',
    roadSpeck: '#7A5B3E',
    dash: '#9C8768',
    lampGlow: false,
    rain: true,
    dustHaze: false,
    isDark: false,
  },
  dust: {
    skyTop: '#C58D54',
    skyMid: '#DFB37B',
    skyBot: '#F2D8AB',
    sun: { x: 0.74, y: 0.22, r: 0.08, core: '#FFF6D6', glow: 'rgba(255,222,152,0.62)' },
    moon: false,
    stars: false,
    cloud: '#F5DFBA',
    cloudAlpha: 0.52,
    farFillA: '#BA946A',
    farFillB: '#CCA67C',
    farSide: '#99754F',
    farWin: '#7A5B3C',
    brickFront: '#9E5338',
    brickSide: '#733824',
    sandFront: '#C69D6B',
    sandSide: '#98734A',
    limeFront: '#B79C7C',
    limeSide: '#8A7358',
    slateFront: '#887A6B',
    slateSide: '#63574B',
    trimLight: '#DFC5A0',
    trimDark: '#59422C',
    winOff: '#3A2E25',
    winLit: '#FFE2A6',
    litProb: 0.14,
    goldFrame: '#C97B1A',
    awningA: '#A64628',
    awningB: '#7B5B35',
    awningStripe: '#E8D5B5',
    sidewalk: '#C99F6D',
    sidewalkLine: '#9E764B',
    curb: '#B58957',
    roadTop: '#C59763',
    roadBot: '#A47546',
    roadSpeck: '#DFB684',
    dash: '#8E6238',
    lampGlow: false,
    rain: false,
    dustHaze: true,
    isDark: false,
  },
};

const SPAN = 1176; // CSS px; divisible by 98 px dash period so road loops seamlessly
const DASH_PERIOD = 98;
const BILLBOARDS = ['THE BULLS ARE ONCHAIN', 'BUY THE DIP', 'BULL RUN', 'HODL THE LINE'];
const STREET_SIGNS = ['WALL ST', 'BROAD ST', 'BULL ST'];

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
  h: number;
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

function lin(
  c: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  a: string,
  b: string,
): CanvasGradient {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  return g;
}

// ---------------------------------------------------------------------------
// STREET ARCHITECTURE (close-up, ink-outlined Wall Street matching street-3d-*)
// ---------------------------------------------------------------------------

function paintStreetFar(c: CanvasRenderingContext2D, W: number, H: number, p: StreetPalette, seed: number): void {
  const rand = rng(seed);
  // Distant lower city blocks seen through gaps between the huge foreground facades
  const blocks = [
    { x: 18, w: 96, h: 0.72, side: 14 },
    { x: 124, w: 122, h: 0.86, side: 16 },
    { x: 258, w: 108, h: 0.66, side: 14 },
    { x: 382, w: 136, h: 0.8, side: 18 },
    { x: 534, w: 118, h: 0.9, side: 16 },
    { x: 668, w: 130, h: 0.7, side: 16 },
    { x: 814, w: 114, h: 0.84, side: 16 },
    { x: 944, w: 106, h: 0.68, side: 14 },
    { x: 1062, w: 96, h: 0.78, side: 14 },
  ];
  const sx = W / 1176;
  c.lineWidth = 1.6;
  c.strokeStyle = p.isDark ? '#0B0E1D' : 'rgba(14,13,12,0.45)';

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const x = b.x * sx;
    const w = b.w * sx;
    const side = b.side * sx;
    const bh = H * b.h;
    const y = H - bh;

    c.fillStyle = i % 2 === 0 ? p.farFillA : p.farFillB;
    c.fillRect(x, y, w, bh + 2);
    c.strokeRect(x, y, w, bh + 2);

    // 3D side strip
    c.fillStyle = p.farSide;
    c.beginPath();
    c.moveTo(x + w, y);
    c.lineTo(x + w + side, y + 10);
    c.lineTo(x + w + side, H + 2);
    c.lineTo(x + w, H + 2);
    c.closePath();
    c.fill();
    c.stroke();

    // distant window grid
    const cols = Math.max(2, Math.floor((w - 14) / 16));
    const rows = Math.max(3, Math.floor((bh - 18) / 22));
    const gx = (w - 14) / cols;
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < cols; k++) {
        c.fillStyle = rand() < p.litProb * 0.6 ? p.winLit : p.farWin;
        c.fillRect(x + 7 + k * gx, y + 10 + r * 20, Math.max(5, gx - 6), 11);
      }
    }
  }

  // Overhead distant skybridges spanning between blocks
  const bridges = [
    { x0: 244 * sx, x1: 268 * sx, y: H * 0.42 },
    { x0: 650 * sx, x1: 682 * sx, y: H * 0.36 },
    { x0: 928 * sx, x1: 954 * sx, y: H * 0.46 },
  ];
  for (const br of bridges) {
    c.fillStyle = p.farSide;
    c.fillRect(br.x0 - 8, br.y, br.x1 - br.x0 + 16, 18);
    c.strokeRect(br.x0 - 8, br.y, br.x1 - br.x0 + 16, 18);
    c.fillStyle = p.winLit;
    c.globalAlpha = 0.45;
    c.fillRect(br.x0 - 3, br.y + 4, br.x1 - br.x0 + 6, 8);
    c.globalAlpha = 1;
  }
}

function drawInkWindowGrid(
  c: CanvasRenderingContext2D,
  p: StreetPalette,
  rand: () => number,
  x: number,
  y: number,
  w: number,
  h: number,
  cols: number,
  winH: number,
  gapY: number,
  sill: boolean,
): void {
  const padX = 16;
  const availW = Math.max(24, w - padX * 2);
  const gapX = Math.max(10, availW * 0.08);
  const winW = Math.max(14, (availW - gapX * (cols - 1)) / cols);
  const rows = Math.max(1, Math.floor((h - 12) / (winH + gapY)));

  for (let r = 0; r < rows; r++) {
    const wy = y + r * (winH + gapY);
    if (wy + winH > y + h) break;
    for (let k = 0; k < cols; k++) {
      const wx = x + padX + k * (winW + gapX);
      const isLit = rand() < p.litProb;

      // Window frame recess
      c.fillStyle = isLit ? p.winLit : p.winOff;
      c.fillRect(wx, wy, winW, winH);

      // Diagonal glass highlight on sky-lit / dark windows
      c.fillStyle = isLit ? 'rgba(255,255,255,0.28)' : 'rgba(147,204,244,0.12)';
      c.beginPath();
      c.moveTo(wx + 2, wy + 2);
      c.lineTo(wx + winW * 0.58, wy + 2);
      c.lineTo(wx + 2, wy + winH * 0.65);
      c.closePath();
      c.fill();

      // Mullion crossbar
      c.fillStyle = INK;
      c.fillRect(wx, wy + winH * 0.52, winW, 2.2);
      c.fillRect(wx + winW * 0.5 - 1, wy, 2, winH);

      // Crisp 2.4 px ink border
      c.lineWidth = 2.4;
      c.strokeStyle = INK;
      c.strokeRect(wx, wy, winW, winH);

      if (sill) {
        c.fillStyle = p.trimLight;
        c.fillRect(wx - 3, wy + winH, winW + 6, 5);
        c.lineWidth = 2;
        c.strokeRect(wx - 3, wy + winH, winW + 6, 5);
      }
    }
  }
}

function drawSideFace(
  c: CanvasRenderingContext2D,
  p: StreetPalette,
  rand: () => number,
  x: number,
  topY: number,
  sideW: number,
  H: number,
  fillColor: string,
  skewY = 14,
): void {
  c.fillStyle = fillColor;
  c.beginPath();
  c.moveTo(x, topY);
  c.lineTo(x + sideW, topY + skewY);
  c.lineTo(x + sideW, H + 2);
  c.lineTo(x, H + 2);
  c.closePath();
  c.fill();
  c.lineWidth = 2.6;
  c.strokeStyle = INK;
  c.stroke();

  // Skewed narrow side windows
  const stepY = 58;
  for (let wy = Math.max(16, topY + 28); wy < H - 95; wy += stepY) {
    const ww = Math.max(7, sideW * 0.48);
    const wx = x + sideW * 0.24;
    const wh = 30;
    const s = (skewY / sideW) * ww;
    c.fillStyle = rand() < p.litProb * 0.5 ? p.winLit : p.winOff;
    c.beginPath();
    c.moveTo(wx, wy);
    c.lineTo(wx + ww, wy + s);
    c.lineTo(wx + ww, wy + wh + s);
    c.lineTo(wx, wy + wh);
    c.closePath();
    c.fill();
    c.lineWidth = 1.8;
    c.strokeStyle = INK;
    c.stroke();
  }
}

function drawGoldDoorway(
  c: CanvasRenderingContext2D,
  p: StreetPalette,
  cx: number,
  H: number,
  dw: number,
  dh: number,
): void {
  const x = cx - dw / 2;
  const y = H - dh;
  // Outer bronze/gold architectural frame
  c.fillStyle = p.goldFrame;
  c.fillRect(x - 8, y - 10, dw + 16, dh + 10);
  c.lineWidth = 2.6;
  c.strokeStyle = INK;
  c.strokeRect(x - 8, y - 10, dw + 16, dh + 10);

  // Pediment cap over doorway
  c.fillStyle = p.trimLight;
  c.fillRect(x - 12, y - 16, dw + 24, 7);
  c.strokeRect(x - 12, y - 16, dw + 24, 7);

  // Deep black door recess
  c.fillStyle = INK;
  c.fillRect(x, y, dw, dh);

  // Double door panels + gold handles
  c.strokeStyle = p.goldFrame;
  c.lineWidth = 2;
  c.strokeRect(x + 4, y + 18, dw / 2 - 6, dh - 22);
  c.strokeRect(x + dw / 2 + 2, y + 18, dw / 2 - 6, dh - 22);
  c.fillStyle = GOLD;
  c.fillRect(x + dw / 2 - 6, y + dh * 0.55, 3, 10);
  c.fillRect(x + dw / 2 + 3, y + dh * 0.55, 3, 10);

  // Transom glass above doors
  c.fillStyle = p.winLit;
  c.globalAlpha = p.isDark ? 0.85 : 0.45;
  c.fillRect(x + 4, y + 4, dw - 8, 10);
  c.globalAlpha = 1;
  c.strokeStyle = INK;
  c.lineWidth = 2;
  c.strokeRect(x + 4, y + 4, dw - 8, 10);
}

function drawStripedAwning(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  colorA: string,
  colorB: string,
): void {
  const stripes = Math.max(5, Math.round(w / 14));
  const sw = w / stripes;
  for (let i = 0; i < stripes; i++) {
    c.fillStyle = i % 2 === 0 ? colorA : colorB;
    c.fillRect(x + i * sw, y, sw + 0.5, h);
  }
  // Scalloped lower hem shadow
  c.fillStyle = 'rgba(14,13,12,0.28)';
  c.fillRect(x, y + h, w, 5);
  c.lineWidth = 2.4;
  c.strokeStyle = INK;
  c.strokeRect(x, y, w, h);
  // Subtle vertical stripe lines
  c.lineWidth = 1.2;
  for (let i = 1; i < stripes; i++) {
    c.beginPath();
    c.moveTo(x + i * sw, y);
    c.lineTo(x + i * sw, y + h);
    c.stroke();
  }
}

function drawFireEscape(
  c: CanvasRenderingContext2D,
  x: number,
  yStart: number,
  w: number,
  H: number,
): void {
  c.strokeStyle = INK;
  c.lineWidth = 2.4;
  const levels = 3;
  const stepY = 74;
  for (let i = 0; i < levels; i++) {
    const ly = yStart + i * stepY;
    if (ly > H - 110) break;
    // Balcony railing
    c.strokeRect(x, ly, w, 18);
    for (let rx = x + 10; rx < x + w; rx += 10) {
      c.beginPath();
      c.moveTo(rx, ly);
      c.lineTo(rx, ly + 18);
      c.stroke();
    }
    // Diagonal iron stair down to next balcony
    if (i < levels - 1 && ly + stepY <= H - 110) {
      c.beginPath();
      c.moveTo(x + 8, ly + 18);
      c.lineTo(x + w - 10, ly + stepY);
      c.moveTo(x + 15, ly + 18);
      c.lineTo(x + w - 3, ly + stepY);
      c.stroke();
    }
  }
}

function drawWallSign(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  text: string,
  nightGlow: boolean,
): void {
  const h = 26;
  c.fillStyle = INK;
  c.fillRect(x, y, w, h);
  c.strokeStyle = nightGlow ? GOLD : BRONZE;
  c.lineWidth = 2.4;
  c.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
  c.fillStyle = nightGlow ? TICKER : GOLD;
  c.font = '13px Anton, Impact, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, x + w / 2, y + h / 2 + 1);
}

/**
 * Hero close-up Wall Street facades filling screen height past the top edge.
 * Leaves deliberate gaps so sky + distant building row peek through cleanly.
 */
function paintStreetNear(c: CanvasRenderingContext2D, W: number, H: number, p: StreetPalette, seed: number): void {
  const rand = rng(seed);
  const sx = W / 1176;

  // Carefully spaced across 1176 with clean sky gap at seam (x=0..18 and x=1154..1176)
  type Recipe = 'brick' | 'classical' | 'sandstone' | 'slate';
  const specs: { x: number; w: number; side: number; recipe: Recipe; topCrop: number; sign?: string }[] = [
    { x: 18, w: 204, side: 26, recipe: 'brick', topCrop: -18, sign: BILLBOARDS[0] },
    { x: 288, w: 222, side: 28, recipe: 'classical', topCrop: -12, sign: BILLBOARDS[2] },
    { x: 576, w: 196, side: 26, recipe: 'sandstone', topCrop: -16, sign: BILLBOARDS[1] },
    { x: 838, w: 256, side: 28, recipe: 'slate', topCrop: -20, sign: BILLBOARDS[3] },
  ];

  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    const x = sp.x * sx;
    const w = sp.w * sx;
    const side = sp.side * sx;
    const topY = sp.topCrop; // negative = rises off top edge of screen!
    const bodyH = H - topY + 2;

    if (sp.recipe === 'brick') {
      // Red brick facade
      c.fillStyle = p.brickFront;
      c.fillRect(x, topY, w, bodyH);
      // Horizontal brick courses (subtle)
      c.fillStyle = 'rgba(14,13,12,0.12)';
      for (let by = Math.max(0, topY); by < H - 88; by += 14) {
        c.fillRect(x + 2, by, w - 4, 1.5);
      }
      // Rusticated stone ground floor
      c.fillStyle = p.limeSide;
      c.fillRect(x, H - 92, w, 94);
      c.lineWidth = 2.6;
      c.strokeStyle = INK;
      c.strokeRect(x, H - 92, w, 94);

      // Ledge cornice above ground floor & mid-floor
      c.fillStyle = p.trimLight;
      c.fillRect(x - 5, H - 100, w + 10, 9);
      c.strokeRect(x - 5, H - 100, w + 10, 9);
      c.fillRect(x - 4, H * 0.42, w + 8, 8);
      c.strokeRect(x - 4, H * 0.42, w + 8, 8);

      // Outline entire facade
      c.lineWidth = 2.8;
      c.strokeStyle = INK;
      c.strokeRect(x, topY, w, bodyH);

      // Side 3D face
      drawSideFace(c, p, rand, x + w, topY, side, H, p.brickSide, 16);

      // Windows above ground floor
      drawInkWindowGrid(c, p, rand, x, 14, w, H - 122, 3, 44, 22, true);

      // Iron fire escape on left half
      drawFireEscape(c, x + 12, Math.max(36, H * 0.24), w * 0.44, H);

      // Ground floor storefront + striped awning + door
      const doorX = x + w * 0.74;
      drawGoldDoorway(c, p, doorX, H, Math.min(46, w * 0.23), 72);
      // Shop window
      const sw = w * 0.46;
      c.fillStyle = p.isDark ? p.winLit : p.winOff;
      c.fillRect(x + 12, H - 68, sw, 56);
      c.fillStyle = 'rgba(255,255,255,0.2)';
      c.beginPath();
      c.moveTo(x + 12, H - 68);
      c.lineTo(x + 12 + sw * 0.5, H - 68);
      c.lineTo(x + 12, H - 20);
      c.closePath();
      c.fill();
      c.lineWidth = 2.4;
      c.strokeStyle = INK;
      c.strokeRect(x + 12, H - 68, sw, 56);
      drawStripedAwning(c, x + 9, H - 84, sw + 6, 18, p.awningA, p.awningStripe);
      if (sp.sign) drawWallSign(c, x + 14, H - 134, Math.min(w - 28, 174), sp.sign, p.isDark);
    } else if (sp.recipe === 'classical') {
      // Limestone classical Wall Street Exchange building with columns & balcony
      c.fillStyle = p.limeFront;
      c.fillRect(x, topY, w, bodyH);
      c.lineWidth = 2.8;
      c.strokeStyle = INK;
      c.strokeRect(x, topY, w, bodyH);
      drawSideFace(c, p, rand, x + w, topY, side, H, p.limeSide, 16);

      // Upper classical windows
      const balconyY = Math.max(H * 0.46, H - 256);
      drawInkWindowGrid(c, p, rand, x, 14, w, balconyY - 34, 4, 42, 20, true);

      // Heavy stone entablature & balcony slab
      c.fillStyle = p.trimLight;
      c.fillRect(x - 7, balconyY - 14, w + 14, 16);
      c.lineWidth = 2.6;
      c.strokeStyle = INK;
      c.strokeRect(x - 7, balconyY - 14, w + 14, 16);
      // Balustrade rail
      c.fillStyle = p.limeSide;
      c.fillRect(x - 3, balconyY - 30, w + 6, 16);
      c.strokeRect(x - 3, balconyY - 30, w + 6, 16);
      for (let bx = x + 10; bx < x + w - 6; bx += 16) {
        c.fillStyle = INK;
        c.fillRect(bx, balconyY - 28, 3, 12);
      }

      // Recessed dark portico behind the columns
      c.fillStyle = p.isDark ? '#1A1E2F' : '#4C4A46';
      c.fillRect(x + 10, balconyY + 2, w - 20, H - balconyY - 14);
      c.strokeRect(x + 10, balconyY + 2, w - 20, H - balconyY - 14);

      // Grand doorway inside portico
      drawGoldDoorway(c, p, x + w / 2, H - 14, Math.min(54, w * 0.28), 78);

      // 4 tall fluted columns
      const colCount = 4;
      const colW = Math.max(15, w * 0.085);
      const spanCols = w - 34 - colW;
      const colH = H - balconyY - 18;
      for (let k = 0; k < colCount; k++) {
        const cx = x + 17 + (spanCols * k) / (colCount - 1);
        c.fillStyle = p.trimLight;
        c.fillRect(cx, balconyY + 4, colW, colH);
        // Right shadow strip on column
        c.fillStyle = p.limeSide;
        c.fillRect(cx + colW * 0.65, balconyY + 4, colW * 0.35, colH);
        // Fluting lines
        c.fillStyle = 'rgba(14,13,12,0.35)';
        c.fillRect(cx + colW * 0.3, balconyY + 12, 1.5, colH - 22);
        c.fillRect(cx + colW * 0.56, balconyY + 12, 1.5, colH - 22);
        c.lineWidth = 2.4;
        c.strokeStyle = INK;
        c.strokeRect(cx, balconyY + 4, colW, colH);
        // Capital & plinth
        c.fillStyle = p.trimLight;
        c.fillRect(cx - 4, balconyY + 2, colW + 8, 8);
        c.strokeRect(cx - 4, balconyY + 2, colW + 8, 8);
        c.fillRect(cx - 3, H - 22, colW + 6, 8);
        c.strokeRect(cx - 3, H - 22, colW + 6, 8);
      }

      // Steps at base
      c.fillStyle = p.trimLight;
      c.fillRect(x - 4, H - 14, w + 8, 8);
      c.strokeRect(x - 4, H - 14, w + 8, 8);
      c.fillStyle = p.limeSide;
      c.fillRect(x - 7, H - 7, w + 14, 7);
      c.strokeRect(x - 7, H - 7, w + 14, 7);

      if (sp.sign) drawWallSign(c, x + w * 0.16, balconyY - 58, w * 0.68, sp.sign, p.isDark);
    } else if (sp.recipe === 'sandstone') {
      // Sandstone bank tower with gold-framed black doorway & bold stone belt courses
      c.fillStyle = p.sandFront;
      c.fillRect(x, topY, w, bodyH);
      c.lineWidth = 2.8;
      c.strokeStyle = INK;
      c.strokeRect(x, topY, w, bodyH);
      drawSideFace(c, p, rand, x + w, topY, side, H, p.sandSide, 16);

      // Belt courses
      const belts = [H * 0.3, H * 0.62, H - 104];
      for (const by of belts) {
        if (by < 10) continue;
        c.fillStyle = p.trimLight;
        c.fillRect(x - 4, by, w + 8, 9);
        c.lineWidth = 2.4;
        c.strokeStyle = INK;
        c.strokeRect(x - 4, by, w + 8, 9);
      }

      // Tall arched/rectangular windows
      drawInkWindowGrid(c, p, rand, x, 16, w, H - 130, 3, 46, 22, true);

      // Ground floor stone trim + grand gold-framed black doorway in center
      c.fillStyle = p.sandSide;
      c.fillRect(x, H - 95, w, 97);
      c.strokeRect(x, H - 95, w, 97);
      drawGoldDoorway(c, p, x + w / 2, H, Math.min(58, w * 0.34), 80);

      // Flanking bronze sconces / small windows
      for (const sideDir of [-1, 1]) {
        const wx = x + w / 2 + sideDir * (w * 0.33) - 12;
        c.fillStyle = p.isDark ? p.winLit : p.winOff;
        c.fillRect(wx, H - 66, 24, 42);
        c.lineWidth = 2.2;
        c.strokeStyle = INK;
        c.strokeRect(wx, H - 66, 24, 42);
      }
      if (sp.sign) drawWallSign(c, x + 16, H - 134, w - 32, sp.sign, p.isDark);
    } else {
      // Cool grey-blue stone commercial building with pilasters, awnings & ticker band
      c.fillStyle = p.slateFront;
      c.fillRect(x, topY, w, bodyH);
      c.lineWidth = 2.8;
      c.strokeStyle = INK;
      c.strokeRect(x, topY, w, bodyH);
      drawSideFace(c, p, rand, x + w, topY, side, H, p.slateSide, 16);

      // Vertical pilasters
      c.fillStyle = p.slateSide;
      for (const px of [x + 6, x + w / 2 - 5, x + w - 16]) {
        c.fillRect(px, topY, 10, H - 98 - topY);
        c.lineWidth = 2;
        c.strokeRect(px, topY, 10, H - 98 - topY);
      }

      // Windows
      drawInkWindowGrid(c, p, rand, x + 6, 16, w - 12, H - 126, 4, 44, 20, false);

      // LED Ticker strip above storefronts
      c.fillStyle = INK;
      c.fillRect(x, H - 114, w, 24);
      c.strokeStyle = BRONZE;
      c.lineWidth = 2;
      c.strokeRect(x + 1, H - 113, w - 2, 22);
      c.fillStyle = TICKER;
      c.font = '12px "IBM Plex Mono", ui-monospace, monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('BULL +42.0%  ·  HODL THE LINE  ·  UP ONLY', x + w / 2, H - 102);

      // Ground floor twin shopfronts with striped awnings + central gold door
      c.fillStyle = p.slateSide;
      c.fillRect(x, H - 90, w, 92);
      c.lineWidth = 2.6;
      c.strokeStyle = INK;
      c.strokeRect(x, H - 90, w, 92);

      const bayW = w * 0.31;
      for (const bx of [x + 10, x + w - 10 - bayW]) {
        c.fillStyle = p.isDark ? p.winLit : p.winOff;
        c.fillRect(bx, H - 66, bayW, 54);
        c.fillStyle = 'rgba(255,255,255,0.2)';
        c.beginPath();
        c.moveTo(bx, H - 66);
        c.lineTo(bx + bayW * 0.45, H - 66);
        c.lineTo(bx, H - 22);
        c.closePath();
        c.fill();
        c.lineWidth = 2.4;
        c.strokeStyle = INK;
        c.strokeRect(bx, H - 66, bayW, 54);
        drawStripedAwning(c, bx - 3, H - 82, bayW + 6, 17, p.awningB, p.awningStripe);
      }
      drawGoldDoorway(c, p, x + w / 2, H, Math.min(46, w * 0.22), 72);
    }
  }
}

function paintStreetProps(c: CanvasRenderingContext2D, W: number, H: number, p: StreetPalette, seed: number): void {
  const rand = rng(seed);
  const sidewalkH = Math.max(18, H * 0.2);
  const topY = H - sidewalkH;
  const baseY = H - sidewalkH * 0.36;

  // Wide sidewalk band with crisp ink-outlined joints and bold curb
  c.fillStyle = p.sidewalk;
  c.fillRect(0, topY, W, sidewalkH);
  c.fillStyle = p.sidewalkLine;
  c.fillRect(0, topY, W, 2.5);
  for (let x = 0; x < W; x += 84) {
    c.fillRect(x, topY, 2, sidewalkH - 6);
  }
  // Curb top highlight + crisp ink edge
  c.fillStyle = p.curb;
  c.fillRect(0, H - 7, W, 5);
  c.fillStyle = INK;
  c.fillRect(0, H - 2.5, W, 2.5);
  c.fillRect(0, H - 7.5, W, 1.5);

  const items = ['lamp', 'hydrant', 'sign', 'newsbox', 'lamp', 'bin', 'sign', 'hydrant', 'lamp', 'mailbox'] as const;
  let signIdx = 0;
  for (let i = 0; i < items.length; i++) {
    const x = ((i + 0.35 + rand() * 0.3) / items.length) * W;
    const k = items[i];
    c.strokeStyle = INK;
    c.lineWidth = 2.2;

    if (k === 'lamp') {
      // Ornate black iron lamp post with bronze base collar & cream lantern
      const postH = Math.min(H - 22, 134);
      // Base pedestal
      c.fillStyle = '#252930';
      c.fillRect(x - 6, baseY - 22, 12, 22);
      c.strokeRect(x - 6, baseY - 22, 12, 22);
      // Bronze collar
      c.fillStyle = BRONZE;
      c.fillRect(x - 7, baseY - 26, 14, 5);
      c.strokeRect(x - 7, baseY - 26, 14, 5);
      // Post shaft
      c.fillStyle = '#252930';
      c.fillRect(x - 3, baseY - postH, 6, postH - 26);
      c.strokeRect(x - 3, baseY - postH, 6, postH - 26);
      // Lantern head
      const ly = baseY - postH;
      c.fillStyle = p.lampGlow ? '#FFF1AD' : NEWSPRINT;
      c.beginPath();
      c.moveTo(x - 9, ly - 16);
      c.lineTo(x + 9, ly - 16);
      c.lineTo(x + 6, ly);
      c.lineTo(x - 6, ly);
      c.closePath();
      c.fill();
      c.stroke();
      // Lantern cap
      c.fillStyle = '#252930';
      c.beginPath();
      c.moveTo(x - 11, ly - 16);
      c.lineTo(x, ly - 25);
      c.lineTo(x + 11, ly - 16);
      c.closePath();
      c.fill();
      c.stroke();

      if (p.lampGlow) {
        const g = c.createRadialGradient(x, ly - 8, 4, x, ly - 8, 72);
        g.addColorStop(0, 'rgba(255,224,132,0.52)');
        g.addColorStop(1, 'rgba(255,224,132,0)');
        c.fillStyle = g;
        c.fillRect(x - 72, ly - 80, 144, 152);
      }
    } else if (k === 'sign') {
      const label = STREET_SIGNS[signIdx++ % STREET_SIGNS.length];
      const postH = Math.min(H - 26, 108);
      c.fillStyle = '#333942';
      c.fillRect(x - 2.5, baseY - postH, 5, postH);
      c.strokeRect(x - 2.5, baseY - postH, 5, postH);
      // Green NYC street sign blade
      const sw = 76;
      const sh = 24;
      const sy = baseY - postH - 18;
      c.fillStyle = '#1B6B45';
      c.fillRect(x - sw / 2, sy, sw, sh);
      c.lineWidth = 2.4;
      c.strokeStyle = INK;
      c.strokeRect(x - sw / 2, sy, sw, sh);
      c.strokeStyle = '#F5F7F2';
      c.lineWidth = 1.4;
      c.strokeRect(x - sw / 2 + 3, sy + 3, sw - 6, sh - 6);
      c.fillStyle = '#F5F7F2';
      c.font = 'bold 12px "IBM Plex Mono", ui-monospace, monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(label, x, sy + sh / 2 + 0.5);
    } else if (k === 'hydrant') {
      // Crisp ink-outlined red hydrant
      c.fillStyle = STAMP;
      c.fillRect(x - 7, baseY - 26, 14, 26);
      c.strokeRect(x - 7, baseY - 26, 14, 26);
      c.fillRect(x - 11, baseY - 19, 22, 6);
      c.strokeRect(x - 11, baseY - 19, 22, 6);
      c.beginPath();
      c.arc(x, baseY - 26, 7.5, Math.PI, 0);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = GOLD;
      c.fillRect(x - 2.5, baseY - 36, 5, 4);
      c.strokeRect(x - 2.5, baseY - 36, 5, 4);
    } else if (k === 'newsbox') {
      c.fillStyle = '#25384F';
      c.fillRect(x - 11, baseY - 34, 22, 34);
      c.strokeRect(x - 11, baseY - 34, 22, 34);
      c.fillStyle = NEWSPRINT;
      c.fillRect(x - 8, baseY - 30, 16, 13);
      c.strokeRect(x - 8, baseY - 30, 16, 13);
      c.fillStyle = BRONZE;
      c.fillRect(x - 8, baseY - 13, 16, 5);
    } else if (k === 'mailbox') {
      c.fillStyle = '#2A4E7A';
      c.fillRect(x - 10, baseY - 30, 20, 30);
      c.strokeRect(x - 10, baseY - 30, 20, 30);
      c.beginPath();
      c.arc(x, baseY - 30, 10, Math.PI, 0);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = INK;
      c.fillRect(x - 6, baseY - 25, 12, 3);
    } else {
      // Green iron trash bin
      c.fillStyle = '#2D5944';
      c.fillRect(x - 10, baseY - 30, 20, 30);
      c.strokeRect(x - 10, baseY - 30, 20, 30);
      c.fillStyle = '#1E3F30';
      c.fillRect(x - 12, baseY - 34, 24, 6);
      c.strokeRect(x - 12, baseY - 34, 24, 6);
    }
  }
}

function paintStreetRoad(c: CanvasRenderingContext2D, W: number, H: number, p: StreetPalette, seed: number): void {
  const rand = rng(seed);
  c.fillStyle = lin(c, 0, 0, 0, H, p.roadTop, p.roadBot);
  c.fillRect(0, 0, W, H);

  // Subtle grit speckle
  c.fillStyle = p.roadSpeck;
  c.globalAlpha = 0.45;
  for (let i = 0; i < 480; i++) {
    c.fillRect(rand() * W, rand() * H, 1.5 + rand() * 2, 1.2);
  }
  c.globalAlpha = 1;

  // Curb shadow along top edge
  c.fillStyle = 'rgba(14,13,12,0.42)';
  c.fillRect(0, 0, W, 4);

  // Yellow dashed centerline (divides SPAN cleanly -> zero seam)
  const laneY = Math.min(H * 0.42, 42);
  for (let x = 0; x < W; x += DASH_PERIOD) {
    c.fillStyle = INK;
    c.fillRect(x + 20, laneY - 1, 56, 8);
    c.fillStyle = p.dash;
    c.fillRect(x + 22, laneY, 52, 6);
  }

  // Subtle asphalt patch + manhole cover
  c.fillStyle = 'rgba(14,13,12,0.22)';
  c.fillRect(286, laneY + 15, 76, 11);
  c.beginPath();
  c.ellipse(672, laneY + 19, 17, 5.5, 0, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.12)';
  c.lineWidth = 1.2;
  c.stroke();

  // Subtle wet road sheen on storm
  if (p.rain) {
    c.fillStyle = 'rgba(180,210,235,0.08)';
    for (let i = 0; i < 8; i++) {
      c.fillRect((i * 157 + 20) % W, laneY + 10 + (i % 3) * 14, 90, 4);
    }
  }
}

function paintMudRoad(c: CanvasRenderingContext2D, W: number, H: number, p: StreetPalette, seed: number): void {
  const rand = rng(seed);
  c.fillStyle = lin(c, 0, 0, 0, H, p.roadTop, p.roadBot);
  c.fillRect(0, 0, W, H);
  for (let i = 0; i < 240; i++) {
    c.fillStyle = rand() < 0.5 ? 'rgba(120,88,58,0.35)' : 'rgba(30,18,10,0.3)';
    const ex = rand() * W;
    const ey = rand() * H;
    const rx = 6 + rand() * 26;
    const ry = 1.5 + rand() * 4;
    c.beginPath();
    c.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2);
    c.fill();
    if (ex - rx < 0) {
      c.beginPath();
      c.ellipse(ex + W, ey, rx, ry, 0, 0, Math.PI * 2);
      c.fill();
    } else if (ex + rx > W) {
      c.beginPath();
      c.ellipse(ex - W, ey, rx, ry, 0, 0, Math.PI * 2);
      c.fill();
    }
  }
  const ruts = [H * 0.28, H * 0.58];
  for (const ry of ruts) {
    c.fillStyle = 'rgba(25,14,7,0.5)';
    c.fillRect(0, ry, W, 6);
    c.fillStyle = 'rgba(160,125,90,0.28)';
    c.fillRect(0, ry + 6, W, 2);
    c.fillStyle = 'rgba(255,255,255,0.1)';
    c.fillRect(0, ry + 1, W, 1.2);
  }
  const puddles = [180, 470, 760, 1020];
  puddles.forEach((px, i) => {
    const py = H * (0.32 + (i % 2) * 0.28) + 4;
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
  for (let i = 0; i < 65; i++) {
    c.fillStyle = rand() < 0.5 ? '#8f836f' : '#5d5242';
    c.fillRect(rand() * W, rand() * H, 2 + rand() * 3, 2);
  }
  c.fillStyle = 'rgba(0,0,0,0.3)';
  c.fillRect(0, 0, W, 3);
  c.fillStyle = '#6b4b32';
  for (const x of [330, 340]) c.fillRect(x, 4, 7, H - 4);
}

// ---------------------------------------------------------------------------
// DUST ENVIRONMENT (warm tan dirt road, tyre tracks, warehouses, fence, barrels)
// ---------------------------------------------------------------------------

function paintDustFar(c: CanvasRenderingContext2D, W: number, H: number, p: StreetPalette, seed: number): void {
  const rand = rng(seed);
  // Distant warm dusty ridge line (seamless at x=0 and x=W)
  c.fillStyle = p.farFillB;
  c.beginPath();
  c.moveTo(0, H);
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * W;
    const wave = Math.sin((i / steps) * Math.PI * 4) * 16 + Math.cos((i / steps) * Math.PI * 2) * 12;
    c.lineTo(x, H * 0.58 + wave);
  }
  c.lineTo(W, H);
  c.closePath();
  c.fill();

  // Distant industrial silos & water tower silhouettes
  c.fillStyle = p.farFillA;
  c.strokeStyle = 'rgba(70,46,24,0.35)';
  c.lineWidth = 1.5;
  const sx = W / 1176;
  // Water tower
  const wx = 260 * sx;
  const wy = H * 0.34;
  c.fillRect(wx, wy, 38 * sx, 28);
  c.beginPath();
  c.moveTo(wx - 4, wy);
  c.lineTo(wx + 19 * sx, wy - 14);
  c.lineTo(wx + 42 * sx, wy);
  c.closePath();
  c.fill();
  c.strokeRect(wx + 5, wy + 28, 3, H - wy);
  c.strokeRect(wx + 30 * sx, wy + 28, 3, H - wy);

  // Twin grain silos
  const gx = 780 * sx;
  for (let k = 0; k < 2; k++) {
    const x = gx + k * 42 * sx;
    c.fillRect(x, H * 0.3, 34 * sx, H * 0.7);
    c.beginPath();
    c.arc(x + 17 * sx, H * 0.3, 17 * sx, Math.PI, 0);
    c.fill();
  }

  // Low distant depot silhouettes
  for (const b of [
    { x: 50, w: 140, h: 0.34 },
    { x: 430, w: 170, h: 0.38 },
    { x: 960, w: 160, h: 0.32 },
  ]) {
    c.fillStyle = p.farSide;
    c.fillRect(b.x * sx, H * (1 - b.h), b.w * sx, H * b.h + 2);
  }
  void rand;
}

function paintDustNear(c: CanvasRenderingContext2D, W: number, H: number, p: StreetPalette, seed: number): void {
  const rand = rng(seed);
  const sx = W / 1176;
  // Low brick & corrugated warehouses spaced cleanly across 1176
  const depots: { x: number; w: number; h: number; kind: 'brick' | 'tin' | 'barn'; label?: string }[] = [
    { x: 24, w: 230, h: 0.56, kind: 'brick', label: 'BULL RUN DEPOT' },
    { x: 332, w: 210, h: 0.46, kind: 'tin' },
    { x: 616, w: 248, h: 0.58, kind: 'barn', label: 'BUY THE DIP' },
    { x: 924, w: 214, h: 0.48, kind: 'brick' },
  ];

  for (const d of depots) {
    const x = d.x * sx;
    const w = d.w * sx;
    const bh = Math.max(110, H * d.h);
    const y = H - bh;
    const sideW = 20 * sx;

    if (d.kind === 'brick') {
      c.fillStyle = p.brickFront;
      c.fillRect(x, y, w, bh + 2);
      // Subtle weathered brick bands
      c.fillStyle = 'rgba(14,13,12,0.1)';
      for (let by = y + 12; by < H; by += 14) c.fillRect(x + 2, by, w - 4, 1.5);
      // Flat parapet roof trim
      c.fillStyle = p.trimLight;
      c.fillRect(x - 4, y - 6, w + 8, 8);
      c.lineWidth = 2.6;
      c.strokeStyle = INK;
      c.strokeRect(x, y, w, bh + 2);
      c.strokeRect(x - 4, y - 6, w + 8, 8);
      drawSideFace(c, p, rand, x + w, y, sideW, H, p.brickSide, 10);

      // Wide warehouse roller loading door
      const dw = w * 0.4;
      const dh = Math.min(76, bh * 0.48);
      const dx = x + w * 0.12;
      c.fillStyle = '#5E5348';
      c.fillRect(dx, H - dh, dw, dh);
      for (let ry = H - dh + 9; ry < H; ry += 9) {
        c.fillStyle = 'rgba(14,13,12,0.35)';
        c.fillRect(dx, ry, dw, 1.6);
      }
      c.strokeRect(dx, H - dh, dw, dh);

      // Upper dusty warehouse clerestory windows
      drawInkWindowGrid(c, p, rand, x, y + 18, w, bh * 0.34, 4, 24, 12, false);
    } else if (d.kind === 'tin') {
      // Corrugated metal hangar with sawtooth/pitched roof
      c.fillStyle = p.slateFront;
      c.beginPath();
      c.moveTo(x, H + 2);
      c.lineTo(x, y + 26);
      c.lineTo(x + w / 2, y - 14);
      c.lineTo(x + w, y + 26);
      c.lineTo(x + w, H + 2);
      c.closePath();
      c.fill();
      c.lineWidth = 2.6;
      c.strokeStyle = INK;
      c.stroke();

      // Vertical corrugated ribs
      c.strokeStyle = 'rgba(14,13,12,0.22)';
      c.lineWidth = 1.4;
      for (let rx = x + 12; rx < x + w - 4; rx += 12) {
        c.beginPath();
        c.moveTo(rx, y + 28);
        c.lineTo(rx, H);
        c.stroke();
      }
      // Side face
      c.strokeStyle = INK;
      c.lineWidth = 2.4;
      drawSideFace(c, p, rand, x + w, y + 26, sideW, H, p.slateSide, 10);

      // Corrugated sliding door
      const dw = w * 0.44;
      const dh = Math.min(74, bh * 0.5);
      c.fillStyle = p.sandSide;
      c.fillRect(x + (w - dw) / 2, H - dh, dw, dh);
      c.strokeRect(x + (w - dw) / 2, H - dh, dw, dh);
      // Cross brace
      c.beginPath();
      c.moveTo(x + (w - dw) / 2, H - dh);
      c.lineTo(x + (w + dw) / 2, H);
      c.moveTo(x + (w + dw) / 2, H - dh);
      c.lineTo(x + (w - dw) / 2, H);
      c.stroke();
    } else {
      // Timber & stucco rodeo/supply warehouse
      c.fillStyle = p.sandFront;
      c.fillRect(x, y + 18, w, bh - 16);
      // Sloped gable roof
      c.fillStyle = '#733D26';
      c.beginPath();
      c.moveTo(x - 10, y + 22);
      c.lineTo(x + w / 2, y - 20);
      c.lineTo(x + w + 10, y + 22);
      c.closePath();
      c.fill();
      c.lineWidth = 2.6;
      c.strokeStyle = INK;
      c.stroke();
      c.strokeRect(x, y + 18, w, bh - 16);
      drawSideFace(c, p, rand, x + w, y + 22, sideW, H, p.sandSide, 10);

      // Timber beams & dusty windows
      drawInkWindowGrid(c, p, rand, x + 8, y + 34, w - 16, bh * 0.36, 3, 28, 12, true);
      // Loading dock bay
      c.fillStyle = '#4B3624';
      c.fillRect(x + w * 0.28, H - 68, w * 0.44, 68);
      c.strokeRect(x + w * 0.28, H - 68, w * 0.44, 68);
    }

    if (d.label) {
      drawWallSign(c, x + w * 0.16, y + 26, Math.min(w * 0.68, 160), d.label, false);
    }
  }
}

function paintDustProps(c: CanvasRenderingContext2D, W: number, H: number, p: StreetPalette, seed: number): void {
  const rand = rng(seed);
  const vergeH = Math.max(14, H * 0.16);
  const topY = H - vergeH;
  const baseY = H - vergeH * 0.35;

  // Sandy dusty roadside verge (no paved curb)
  c.fillStyle = p.sidewalk;
  c.fillRect(0, topY, W, vergeH);
  c.fillStyle = p.curb;
  c.fillRect(0, H - 5, W, 5);
  // Subtle dry grass tufts along the verge edge
  c.strokeStyle = '#7E6538';
  c.lineWidth = 1.8;
  for (let i = 0; i < 28; i++) {
    const tx = rand() * W;
    const ty = topY + 3 + rand() * 6;
    c.beginPath();
    c.moveTo(tx, ty);
    c.lineTo(tx - 3, ty - 7);
    c.moveTo(tx, ty);
    c.lineTo(tx + 1, ty - 9);
    c.moveTo(tx, ty);
    c.lineTo(tx + 4, ty - 6);
    c.stroke();
  }

  // Wooden post-and-rail fence segments
  const fenceSegs = [
    { x0: 40, x1: 310 },
    { x0: 455, x1: 720 },
    { x0: 845, x1: 1110 },
  ];
  const sx = W / 1176;
  c.strokeStyle = INK;
  c.lineWidth = 2;
  for (const seg of fenceSegs) {
    const x0 = seg.x0 * sx;
    const x1 = seg.x1 * sx;
    // Two horizontal wooden rails
    c.fillStyle = '#8F633B';
    c.fillRect(x0, baseY - 34, x1 - x0, 6);
    c.strokeRect(x0, baseY - 34, x1 - x0, 6);
    c.fillRect(x0, baseY - 19, x1 - x0, 6);
    c.strokeRect(x0, baseY - 19, x1 - x0, 6);
    // Vertical posts
    for (let px = x0; px <= x1 + 1; px += 52 * sx) {
      c.fillStyle = '#734C2B';
      c.fillRect(px - 4, baseY - 44, 8, 44);
      c.strokeRect(px - 4, baseY - 44, 8, 44);
    }
  }

  // Rust/bronze oil barrels & wooden crates clustered in the gaps
  const barrelSpots = [345, 376, 756, 786, 1138];
  for (let i = 0; i < barrelSpots.length; i++) {
    const bx = barrelSpots[i] * sx;
    const bh = 32;
    const bw = 22;
    c.fillStyle = i % 2 === 0 ? '#A84828' : '#8C6233';
    c.fillRect(bx - bw / 2, baseY - bh, bw, bh);
    c.strokeRect(bx - bw / 2, baseY - bh, bw, bh);
    // Barrel ribs
    c.fillStyle = INK;
    c.fillRect(bx - bw / 2, baseY - bh + 9, bw, 2.2);
    c.fillRect(bx - bw / 2, baseY - bh + 21, bw, 2.2);
    // Top rim highlight
    c.fillStyle = GOLD;
    c.fillRect(bx - bw / 2 + 2, baseY - bh + 1, bw - 4, 3);
  }

  // Wooden crates + rustic signpost
  const crateX = 412 * sx;
  c.fillStyle = '#9C7346';
  c.fillRect(crateX - 15, baseY - 28, 30, 28);
  c.strokeRect(crateX - 15, baseY - 28, 30, 28);
  c.beginPath();
  c.moveTo(crateX - 15, baseY - 28);
  c.lineTo(crateX + 15, baseY);
  c.stroke();

  const signX = 816 * sx;
  c.fillStyle = '#6B4828';
  c.fillRect(signX - 3, baseY - 76, 6, 76);
  c.strokeRect(signX - 3, baseY - 76, 6, 76);
  c.fillStyle = NEWSPRINT;
  c.fillRect(signX - 34, baseY - 94, 68, 22);
  c.strokeRect(signX - 34, baseY - 94, 68, 22);
  c.fillStyle = INK;
  c.font = 'bold 11px "IBM Plex Mono", ui-monospace, monospace';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('DUST RD', signX, baseY - 83);
}

function paintDustRoad(c: CanvasRenderingContext2D, W: number, H: number, p: StreetPalette, seed: number): void {
  const rand = rng(seed);
  c.fillStyle = lin(c, 0, 0, 0, H, p.roadTop, p.roadBot);
  c.fillRect(0, 0, W, H);

  // Soft packed-earth patches (wrapped at horizontal tile edges for zero seam)
  for (let i = 0; i < 180; i++) {
    c.fillStyle = rand() < 0.5 ? 'rgba(235,196,142,0.32)' : 'rgba(122,78,38,0.24)';
    const ex = rand() * W;
    const ey = rand() * H;
    const rx = 8 + rand() * 30;
    const ry = 2 + rand() * 4;
    c.beginPath();
    c.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2);
    c.fill();
    if (ex - rx < 0) {
      c.beginPath();
      c.ellipse(ex + W, ey, rx, ry, 0, 0, Math.PI * 2);
      c.fill();
    } else if (ex + rx > W) {
      c.beginPath();
      c.ellipse(ex - W, ey, rx, ry, 0, 0, Math.PI * 2);
      c.fill();
    }
  }

  // Twin continuous worn tyre tracks (seamless horizontal bands)
  const tracks = [H * 0.27, H * 0.58];
  for (const ty of tracks) {
    c.fillStyle = 'rgba(116,74,36,0.44)';
    c.fillRect(0, ty, W, 10);
    c.fillStyle = 'rgba(242,208,158,0.28)';
    c.fillRect(0, ty - 2, W, 2);
    c.fillRect(0, ty + 10, W, 2);
  }

  // Scattered pebbles and dry stones (wrapped at edges)
  for (let i = 0; i < 120; i++) {
    c.fillStyle = rand() < 0.5 ? '#8B623B' : '#DFBC8C';
    const ex = rand() * W;
    const ey = rand() * H;
    const r = 1.5 + rand() * 2.5;
    const rx = r * 1.3;
    const ry = r * 0.75;
    c.beginPath();
    c.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2);
    c.fill();
    if (ex - rx < 0) {
      c.beginPath();
      c.ellipse(ex + W, ey, rx, ry, 0, 0, Math.PI * 2);
      c.fill();
    } else if (ex + rx > W) {
      c.beginPath();
      c.ellipse(ex - W, ey, rx, ry, 0, 0, Math.PI * 2);
      c.fill();
    }
  }

  // Subtle shoulder shadow at top edge
  c.fillStyle = 'rgba(84,52,24,0.25)';
  c.fillRect(0, 0, W, 3);
}

// ---------------------------------------------------------------------------
// WORLD RENDERER
// ---------------------------------------------------------------------------

export class WorldRenderer {
  private env: EnvName = 'street';
  private key = '';
  private sky: HTMLCanvasElement | null = null;
  private clouds: Tile | null = null;
  private far: Tile | null = null;
  private near: Tile | null = null;
  private props: Tile | null = null;
  private road: Tile | null = null;
  private cachedG = 0;
  private flash = 0;
  private nextFlash = 3;
  private shadowCanvas: HTMLCanvasElement | null = null;
  private shadowEnv: EnvName | null = null;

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

  isDarkPalette(): boolean {
    return PALETTES[this.env].isDark;
  }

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
    sky.width = Math.max(1, Math.round(w * sc));
    sky.height = Math.max(1, Math.round(yGround * sc) + 2);
    const s = sky.getContext('2d');
    if (s) {
      s.setTransform(sc, 0, 0, sc, 0, 0);
      const g = s.createLinearGradient(0, 0, 0, yGround);
      g.addColorStop(0, p.skyTop);
      g.addColorStop(0.58, p.skyMid);
      g.addColorStop(1, p.skyBot);
      s.fillStyle = g;
      s.fillRect(0, 0, w, yGround + 2);

      if (p.sun) {
        const cx = p.sun.x * w;
        const cy = p.sun.y * yGround;
        const r = p.sun.r * Math.min(w, yGround) * 1.45;
        const glow = s.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 4.8);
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
        for (let i = 0; i < 85; i++) {
          s.globalAlpha = 0.35 + r() * 0.6;
          s.fillStyle = '#ffffff';
          const sz = r() < 0.16 ? 2 : 1;
          s.fillRect(r() * w, r() * yGround * 0.62, sz, sz);
        }
        s.globalAlpha = 1;
      }
      if (p.moon) {
        const cx = w * 0.79;
        const cy = yGround * 0.17;
        const mr = Math.min(w, yGround) * 0.055;
        const mg = s.createRadialGradient(cx, cy, mr * 0.5, cx, cy, mr * 4.5);
        mg.addColorStop(0, 'rgba(210,225,255,0.35)');
        mg.addColorStop(1, 'rgba(210,225,255,0)');
        s.fillStyle = mg;
        s.fillRect(cx - mr * 4.5, cy - mr * 4.5, mr * 9, mr * 9);
        s.fillStyle = '#f2f5ff';
        s.beginPath();
        s.arc(cx, cy, mr, 0, Math.PI * 2);
        s.fill();
      }
    }
    this.sky = sky;

    this.clouds = makeTile(Math.max(40, yGround * 0.32), dFar, (c, W, H) => {
      const r = rng(31);
      c.globalAlpha = p.cloudAlpha * 0.85;
      for (let i = 0; i < 5; i++) {
        const cx = ((i + r() * 0.6) / 5) * W;
        const cy = H * (0.28 + r() * 0.5);
        const sz = 16 + r() * 18;
        for (let j = 0; j < 5; j++) {
          c.fillStyle = p.cloud;
          c.beginPath();
          c.ellipse(
            cx + (j - 2) * sz * 0.55,
            cy + (j % 2) * 4,
            sz * (0.7 + r() * 0.3),
            sz * 0.38,
            0,
            0,
            Math.PI * 2,
          );
          c.fill();
        }
      }
      c.globalAlpha = 1;
    });

    const ps = Math.min(1.15, Math.max(0.5, Math.min(yGround / 620, 0.42 + w / 1280)));
    const isDust = this.env === 'dust';

    if (isDust) {
      this.far = makeTile(Math.max(60, yGround * 0.65), dFar, (c, W, H) => paintDustFar(c, W, H, p, 11), ps);
      this.near = makeTile(Math.max(90, yGround * 0.62), dNear, (c, W, H) => paintDustNear(c, W, H, p, 47), ps);
      this.props = makeTile(Math.max(120 * ps, yGround * 0.22), dNear, (c, W, H) => paintDustProps(c, W, H, p, 5), ps);
      this.road = makeTile(Math.max(12, h - yGround + 8), dNear, (c, W, H) => paintDustRoad(c, W, H, p, 9));
    } else {
      // Street family: foreground buildings fill the entire height past the top of the screen!
      this.far = makeTile(Math.max(80, yGround * 0.84), dFar, (c, W, H) => paintStreetFar(c, W, H, p, 19), ps);
      this.near = makeTile(Math.max(120, yGround + 4), dNear, (c, W, H) => paintStreetNear(c, W, H, p, 47), ps);
      this.props = makeTile(Math.max(148 * ps, yGround * 0.24), dNear, (c, W, H) => paintStreetProps(c, W, H, p, 5), ps);
      this.road = makeTile(
        Math.max(12, h - yGround + 8),
        dNear,
        (c, W, H) => (this.env === 'mud' ? paintMudRoad(c, W, H, p, 9) : paintStreetRoad(c, W, H, p, 9)),
      );
    }

    this.cachedG = yGround;
    this.key = `${this.env}|${Math.round(w)}|${Math.round(h)}|${Math.round(yGround)}|${dpr}`;
  }

  private strip(
    ctx: CanvasRenderingContext2D,
    t: Tile,
    scroll: number,
    w: number,
    bottomY: number,
    dpr: number,
    crisp: boolean,
  ): void {
    const off = ((scroll % SPAN) + SPAN) % SPAN;
    const y = crisp ? snap(bottomY - t.h, dpr) : bottomY - t.h;
    const dp = t.dpr;
    const sh = t.canvas.height;
    ctx.imageSmoothingEnabled = !crisp;

    let dx = 0;
    let srcOff = off;
    while (dx < w) {
      const availCss = SPAN - srcOff;
      const drawCss = Math.min(availCss, w - dx);
      const sx = srcOff * dp;
      const sw = drawCss * dp;
      const dx0 = crisp ? snap(dx, dpr) : dx;
      const dx1 = crisp ? snap(dx + drawCss, dpr) : dx + drawCss;
      ctx.drawImage(
        t.canvas,
        sx,
        0,
        sw,
        sh,
        dx0,
        y,
        dx1 - dx0,
        t.h,
      );
      dx += drawCss;
      srcOff = 0;
    }
    ctx.imageSmoothingEnabled = true;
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
    if (!this.sky || !this.far || !this.near || !this.props || !this.road || !this.clouds) return;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    ctx.fillStyle = p.skyBot;
    ctx.fillRect(-16, -16, w + 32, yGround + 20);
    ctx.drawImage(this.sky, 0, 0, w, yGround + 2);
    ctx.globalAlpha = 1;

    this.strip(ctx, this.clouds, scroll * 0.03 + timeSec * 5, w, yGround * 0.44, dpr, false);
    this.strip(ctx, this.far, scroll * 0.18, w, yGround - 4, dpr, false);
    this.strip(ctx, this.near, scroll * 0.48, w, yGround - 12, dpr, true);
    this.strip(ctx, this.road, scroll, w, yGround + this.road.h - 4, dpr, true);
    this.strip(ctx, this.props, scroll * 0.8, w, yGround, dpr, true);

    const roadBottom = yGround + this.road.h - 4;
    if (roadBottom < h + 20) {
      ctx.fillStyle = p.roadBot;
      ctx.fillRect(-16, roadBottom - 1, w + 32, h - roadBottom + 24);
    }
  }

  /** Screen-space weather (rain + lightning on storm/mud; warm drifting dust haze on dust). Call after sprites. */
  drawWeather(ctx: CanvasRenderingContext2D, w: number, h: number, scroll: number, timeSec: number, dt: number): void {
    const p = PALETTES[this.env];
    if (p.rain) {
      ctx.strokeStyle = 'rgba(210,225,240,0.48)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      const n = 68;
      for (let i = 0; i < n; i++) {
        const sx = (i * 97.3 + scroll * 0.3) % (w + 80);
        const sy = ((i * 53.7 + timeSec * 900) % (h + 60)) - 30;
        ctx.moveTo(w - sx, sy);
        ctx.lineTo(w - sx - 5, sy + 16);
      }
      ctx.stroke();

      if (this.env === 'storm') {
        this.nextFlash -= dt;
        if (this.nextFlash <= 0) {
          this.flash = 0.45;
          this.nextFlash = 4 + ((timeSec * 7.31) % 5);
        }
        if (this.flash > 0.01) {
          ctx.globalAlpha = this.flash * 0.45;
          ctx.fillStyle = '#e8f0ff';
          ctx.fillRect(0, 0, w, h);
          ctx.globalAlpha = 1;
          this.flash *= 0.86;
        }
      }
    } else if (p.dustHaze) {
      // Lightweight warm drifting dust motes & wind bands (zero allocations)
      ctx.fillStyle = '#F3D8AC';
      ctx.globalAlpha = 0.16;
      for (let i = 0; i < 6; i++) {
        const bx = w - ((scroll * 0.55 + timeSec * 90 + i * 240) % (w + 260));
        const by = h * (0.28 + (i % 4) * 0.15) + Math.sin(timeSec * 1.4 + i) * 10;
        ctx.fillRect(bx, by, 140 + (i % 3) * 40, 3);
      }
      ctx.globalAlpha = 0.28;
      for (let i = 0; i < 18; i++) {
        const mx = w - ((scroll * 0.72 + timeSec * 110 + i * 73.1) % (w + 32));
        const my = ((i * 47.9 + Math.sin(timeSec * 2 + i) * 14) % (h * 0.82)) + h * 0.08;
        const r = 1.6 + (i % 3) * 0.8;
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  getCachedGround(): number {
    return this.cachedG;
  }
}

/**
 * Renders a crisp static miniature preview of any location into a small canvas
 * (used on the Start screen Location Picker cards).
 */
export function drawEnvPreview(canvas: HTMLCanvasElement, env: EnvName): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const p = PALETTES[env];
  const groundY = Math.round(h * 0.72);

  // Sky
  const sg = ctx.createLinearGradient(0, 0, 0, groundY);
  sg.addColorStop(0, p.skyTop);
  sg.addColorStop(0.6, p.skyMid);
  sg.addColorStop(1, p.skyBot);
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, w, groundY);

  if (p.sun) {
    ctx.fillStyle = p.sun.core;
    ctx.beginPath();
    ctx.arc(w * p.sun.x, groundY * p.sun.y + 6, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  if (p.moon) {
    ctx.fillStyle = '#F2F5FF';
    ctx.beginPath();
    ctx.arc(w * 0.8, 15, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  if (env === 'dust') {
    // Low dust warehouses + wooden fence + dirt road
    ctx.fillStyle = p.farFillA;
    ctx.fillRect(0, groundY - 18, w, 18);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    const boxes = [
      { x: 6, w: 38, h: 28, c: p.brickFront },
      { x: 54, w: 42, h: 24, c: p.slateFront },
      { x: 106, w: 46, h: 30, c: p.sandFront },
    ];
    for (const b of boxes) {
      ctx.fillStyle = b.c;
      ctx.fillRect(b.x, groundY - b.h, b.w, b.h);
      ctx.strokeRect(b.x, groundY - b.h, b.w, b.h);
    }
    // Dirt road + tyre tracks
    ctx.fillStyle = p.roadTop;
    ctx.fillRect(0, groundY, w, h - groundY);
    ctx.fillStyle = 'rgba(116,74,36,0.45)';
    ctx.fillRect(0, groundY + 7, w, 3);
    ctx.fillRect(0, groundY + 15, w, 3);
  } else {
    // Tall Wall Street ink-outlined facades
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    const cols = [
      { x: 4, w: 34, c: p.brickFront, s: p.brickSide },
      { x: 46, w: 38, c: p.limeFront, s: p.limeSide },
      { x: 92, w: 34, c: p.sandFront, s: p.sandSide },
      { x: 132, w: 30, c: p.slateFront, s: p.slateSide },
    ];
    for (const b of cols) {
      ctx.fillStyle = b.c;
      ctx.fillRect(b.x, -2, b.w, groundY + 2);
      ctx.strokeRect(b.x, -2, b.w, groundY + 2);
      ctx.fillStyle = b.s;
      ctx.fillRect(b.x + b.w, 2, 5, groundY - 2);
      for (let r = 0; r < 4; r++) {
        for (let k = 0; k < 2; k++) {
          ctx.fillStyle = (r + k) % 3 === 0 ? p.winLit : p.winOff;
          ctx.fillRect(b.x + 5 + k * 12, 6 + r * 12, 8, 8);
        }
      }
    }
    // Sidewalk + road + dashes
    ctx.fillStyle = p.sidewalk;
    ctx.fillRect(0, groundY - 5, w, 5);
    ctx.fillStyle = p.roadTop;
    ctx.fillRect(0, groundY, w, h - groundY);
    if (env === 'mud') {
      ctx.fillStyle = 'rgba(25,14,7,0.45)';
      ctx.fillRect(0, groundY + 7, w, 3);
    } else {
      ctx.fillStyle = p.dash;
      for (let x = 8; x < w; x += 26) ctx.fillRect(x, groundY + 10, 14, 2.5);
    }
    if (p.rain) {
      ctx.strokeStyle = 'rgba(210,225,240,0.55)';
      ctx.lineWidth = 1;
      for (let x = 10; x < w; x += 18) {
        ctx.beginPath();
        ctx.moveTo(x, 4);
        ctx.lineTo(x - 4, 18);
        ctx.stroke();
      }
    }
  }
}
