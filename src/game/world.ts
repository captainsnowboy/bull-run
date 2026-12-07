/**
 * 3D-style Wall Street & Dust Road world renderer (V3 camera & depth proportions).
 *
 * Vertical back-to-front layers (portrait target: huge cropped buildings 0..57%,
 * far sidewalk ~3%, narrow road lane 7-9% with bull centered on the dashed line,
 * wide near sidewalk 12-15% with perspective stone slabs, dark controls apron below):
 *   1. Sky + sun/moon/stars + clouds
 *   2. Lighter, bluer far skyline row (0.16x)
 *   3. Huge ink-outlined foreground buildings with 3D darker side faces & cornice shadows (0.46x)
 *   4. Far sidewalk + building bases + smaller far props (0.82x)
 *   5. Narrow asphalt/mud/dirt road lane with thin yellow dashed centre line (1.0x)
 *   --- sprites, 3D hurdle obstacles, coins, bear, bull drawn here ---
 *   6. Wide near sidewalk of stone slabs with perspective joints + curb (1.08x) + controls apron
 *   7. Thin foreground props (lamp posts, WALL ST / BROAD ST poles, bollards, hydrants) IN FRONT of bull (1.24x)
 *   8. Weather (rain/lightning or drifting dust haze)
 *
 * All heavy layers are pre-rendered once per size / env / DPR change onto offscreen canvases:
 * zero per-frame gradients, shadowBlur, filters, or heap allocations (55+ FPS).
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
  street: { rgb: '14,13,12', a: 0.46, dx: -0.08 },
  day: { rgb: '15,23,42', a: 0.44, dx: -0.1 },
  dawn: { rgb: '40,20,46', a: 0.42, dx: 0.22 },
  night: { rgb: '4,6,14', a: 0.4, dx: -0.04 },
  storm: { rgb: '10,14,20', a: 0.38, dx: 0 },
  mud: { rgb: '24,14,6', a: 0.54, dx: -0.04 },
  dust: { rgb: '62,36,14', a: 0.44, dx: -0.1 },
};

export interface VerticalBands {
  farSidewalkTop: number;
  farSidewalkH: number;
  roadTop: number;
  roadH: number;
  roadBottom: number;
  nearSidewalkH: number;
  nearSidewalkBottom: number;
  apronTop: number;
}

/**
 * Computes V3 3D-street vertical layout bands anchored around `yGround` (middle of the narrow road lane).
 * Portrait (390x844, yGround ≈ 64%):
 *   - Buildings:     0% -> ~57%
 *   - Far sidewalk:  ~57% -> ~60% (~3%)
 *   - Narrow road:   ~60% -> ~68% (~8% of viewport height)
 *   - Near sidewalk: ~68% -> ~82% (~14% of viewport height, wide stone slabs)
 *   - Controls apron:~82% -> 100%
 */
export function computeVerticalBands(w: number, h: number, yGround: number): VerticalBands {
  const isLandscape = w >= h;
  const roadH = isLandscape
    ? Math.max(32, Math.min(70, Math.round(h * 0.092)))
    : Math.max(42, Math.min(78, Math.round(h * 0.07)));
  const roadTop = Math.round(yGround - roadH * 0.52);
  const roadBottom = roadTop + roadH;

  const farSidewalkH = isLandscape
    ? Math.max(13, Math.min(26, Math.round(h * 0.036)))
    : Math.max(16, Math.min(28, Math.round(h * 0.03)));
  const farSidewalkTop = Math.max(20, roadTop - farSidewalkH);

  const nearSidewalkH = isLandscape
    ? Math.max(42, Math.min(104, Math.round(h * 0.132)))
    : Math.max(60, Math.min(118, Math.round(h * 0.124)));
  const nearSidewalkBottom = Math.min(h, roadBottom + nearSidewalkH);

  return {
    farSidewalkTop,
    farSidewalkH,
    roadTop,
    roadH,
    roadBottom,
    nearSidewalkH: Math.max(12, nearSidewalkBottom - roadBottom),
    nearSidewalkBottom,
    apronTop: nearSidewalkBottom,
  };
}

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
  sidewalkNearTop: string;
  sidewalkNearBot: string;
  sidewalkLine: string;
  curb: string;
  curbDrop: string;
  roadTop: string;
  roadBot: string;
  roadSpeck: string;
  dash: string;
  apronBg: string;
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
    skyTop: '#5AA6EC',
    skyMid: '#7BBBF2',
    skyBot: '#B4DCFA',
    sun: { x: 0.82, y: 0.16, r: 0.052, core: '#FFF9E2', glow: 'rgba(255,246,204,0.44)' },
    moon: false,
    stars: false,
    cloud: '#FFFFFF',
    cloudAlpha: 0.82,
    farFillA: '#9BB9D6',
    farFillB: '#89AACB',
    farSide: '#7294B6',
    farWin: '#6383A6',
    brickFront: '#A4482D',
    brickSide: '#722E1B',
    sandFront: '#B49872',
    sandSide: '#866D4E',
    limeFront: '#CEC5B4',
    limeSide: '#9B917E',
    slateFront: '#8A8F98',
    slateSide: '#636872',
    trimLight: '#DFD6C5',
    trimDark: '#595248',
    winOff: '#273A4E',
    winLit: '#9FD3F8',
    litProb: 0.28,
    goldFrame: '#DF9B34',
    awningA: '#B83A24',
    awningB: '#1F6B46',
    awningStripe: '#F0E7D4',
    sidewalk: '#BEB7A9',
    sidewalkNearTop: '#ABA393',
    sidewalkNearBot: '#948C7C',
    sidewalkLine: '#7E7769',
    curb: '#D7D0C2',
    curbDrop: '#766E60',
    roadTop: '#31363F',
    roadBot: '#252931',
    roadSpeck: '#484E5B',
    dash: '#EBC038',
    apronBg: '#0E0D0C',
    lampGlow: false,
    rain: false,
    dustHaze: false,
    isDark: false,
  },
  day: {
    skyTop: '#56A9E8',
    skyMid: '#94CCF5',
    skyBot: '#D6EDFC',
    sun: { x: 0.76, y: 0.17, r: 0.058, core: '#FFFBE6', glow: 'rgba(255,245,205,0.48)' },
    moon: false,
    stars: false,
    cloud: '#FFFFFF',
    cloudAlpha: 0.88,
    farFillA: '#A5C2DC',
    farFillB: '#92B2CF',
    farSide: '#7899B8',
    farWin: '#6889AA',
    brickFront: '#AD4F33',
    brickSide: '#7A3520',
    sandFront: '#C0A27A',
    sandSide: '#927653',
    limeFront: '#DDD2BE',
    limeSide: '#AAA08A',
    slateFront: '#9098A4',
    slateSide: '#68717E',
    trimLight: '#EAE2D0',
    trimDark: '#635B50',
    winOff: '#2B415C',
    winLit: '#9FD6FA',
    litProb: 0.29,
    goldFrame: '#E5A43B',
    awningA: '#C23B22',
    awningB: '#267A52',
    awningStripe: '#F4ECDA',
    sidewalk: '#C7C1B5',
    sidewalkNearTop: '#B5AEA1',
    sidewalkNearBot: '#9D9689',
    sidewalkLine: '#867F72',
    curb: '#E5DFD2',
    curbDrop: '#817A6D',
    roadTop: '#353A44',
    roadBot: '#292D36',
    roadSpeck: '#4E5563',
    dash: '#F0C43D',
    apronBg: '#0E0D0C',
    lampGlow: false,
    rain: false,
    dustHaze: false,
    isDark: false,
  },
  dawn: {
    skyTop: '#3E467E',
    skyMid: '#D97E78',
    skyBot: '#FFD494',
    sun: { x: 0.24, y: 0.44, r: 0.072, core: '#FFF0C2', glow: 'rgba(255,184,110,0.58)' },
    moon: false,
    stars: false,
    cloud: '#FFD3C0',
    cloudAlpha: 0.74,
    farFillA: '#9483A4',
    farFillB: '#A68FA8',
    farSide: '#705D80',
    farWin: '#5D4C6E',
    brickFront: '#8F3F33',
    brickSide: '#612722',
    sandFront: '#B78B70',
    sandSide: '#845E4C',
    limeFront: '#D3B7A4',
    limeSide: '#9B7F70',
    slateFront: '#7B728A',
    slateSide: '#554E63',
    trimLight: '#E8CEBA',
    trimDark: '#543F3B',
    winOff: '#292947',
    winLit: '#FFD47F',
    litProb: 0.34,
    goldFrame: '#EB9D38',
    awningA: '#A93828',
    awningB: '#7A4C2A',
    awningStripe: '#F2DCC2',
    sidewalk: '#AD9D9E',
    sidewalkNearTop: '#9A8A8D',
    sidewalkNearBot: '#827378',
    sidewalkLine: '#6B5D63',
    curb: '#CCB8B6',
    curbDrop: '#6A5B60',
    roadTop: '#332E3B',
    roadBot: '#25212C',
    roadSpeck: '#4A4356',
    dash: '#F2B24A',
    apronBg: '#0E0D0C',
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
    cloudAlpha: 0.34,
    farFillA: '#1B2752',
    farFillB: '#223166',
    farSide: '#111A3B',
    farWin: '#2E407A',
    brickFront: '#4A2628',
    brickSide: '#2E1619',
    sandFront: '#4E4442',
    sandSide: '#322B2B',
    limeFront: '#53586D',
    limeSide: '#363A4D',
    slateFront: '#384461',
    slateSide: '#232B42',
    trimLight: '#767C94',
    trimDark: '#1C2032',
    winOff: '#151E3B',
    winLit: '#FFD878',
    litProb: 0.48,
    goldFrame: '#C9892C',
    awningA: '#6E2420',
    awningB: '#1C4B3B',
    awningStripe: '#B8B09E',
    sidewalk: '#3A4054',
    sidewalkNearTop: '#2E3446',
    sidewalkNearBot: '#222736',
    sidewalkLine: '#1A1E2B',
    curb: '#5A637D',
    curbDrop: '#171B26',
    roadTop: '#1B1F2C',
    roadBot: '#121520',
    roadSpeck: '#2D3347',
    dash: '#E2B442',
    apronBg: '#0E0D0C',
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
    farFillA: '#556373',
    farFillB: '#657485',
    farSide: '#3F4B59',
    farWin: '#303B47',
    brickFront: '#6E392E',
    brickSide: '#4B251E',
    sandFront: '#837460',
    sandSide: '#5E5244',
    limeFront: '#96968E',
    limeSide: '#6D6D66',
    slateFront: '#5E6A78',
    slateSide: '#404954',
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
    sidewalkNearTop: '#5E646F',
    sidewalkNearBot: '#4C525C',
    sidewalkLine: '#3E434D',
    curb: '#9298A3',
    curbDrop: '#3A3F48',
    roadTop: '#252A33',
    roadBot: '#1B1F27',
    roadSpeck: '#3A414E',
    dash: '#C9A84C',
    apronBg: '#0E0D0C',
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
    farFillA: '#787166',
    farFillB: '#8C8475',
    farSide: '#5A544A',
    farWin: '#474239',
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
    sidewalkNearTop: '#76644B',
    sidewalkNearBot: '#5E4E39',
    sidewalkLine: '#4A3D2C',
    curb: '#A49072',
    curbDrop: '#473928',
    roadTop: '#5B422E',
    roadBot: '#3E2B1C',
    roadSpeck: '#7A5B3E',
    dash: '#9C8768',
    apronBg: '#0E0D0C',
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
    farFillA: '#C29E74',
    farFillB: '#D2AE84',
    farSide: '#9E7B54',
    farWin: '#7E5E3E',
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
    sidewalkNearTop: '#BA8F5D',
    sidewalkNearBot: '#9B7042',
    sidewalkLine: '#7E5831',
    curb: '#D4AC7C',
    curbDrop: '#7A542D',
    roadTop: '#C59763',
    roadBot: '#A47546',
    roadSpeck: '#DFB684',
    dash: '#8E6238',
    apronBg: '#0E0D0C',
    lampGlow: false,
    rain: false,
    dustHaze: true,
    isDark: false,
  },
};

const SPAN = 1176; // CSS px; divisible by 84 & 98 px periods so every layer loops seamlessly
const DASH_PERIOD = 84;
const BILLBOARDS = ['BULL RUN', 'BUY THE DIP', 'HODL THE LINE', 'UP ONLY'];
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
// STREET ARCHITECTURE (V3 3D camera: huge cropped buildings, 3D side faces,
// cornice/balcony shadows, lighter bluer far row)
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
      const dress = rand(); // what dresses this window: blind / curtain / AC unit / plant box / nothing

      // Stone lintel + soft shadow on the wall above the window
      if (sill) {
        c.fillStyle = 'rgba(14,13,12,0.16)';
        c.fillRect(wx - 4, wy - 7, winW + 8, 9);
        c.fillStyle = p.trimLight;
        c.fillRect(wx - 4, wy - 8, winW + 8, 7);
        c.lineWidth = 1.8;
        c.strokeStyle = INK;
        c.strokeRect(wx - 4, wy - 8, winW + 8, 7);
        // keystone
        c.fillStyle = p.limeSide;
        c.fillRect(wx + winW / 2 - 3, wy - 8, 6, 7);
        c.strokeRect(wx + winW / 2 - 3, wy - 8, 6, 7);
      }

      // Glass: lit = warm interior glow, off = sky reflection gradient
      if (isLit) {
        c.fillStyle = lin(c, 0, wy, 0, wy + winH, p.winLit, 'rgba(255,205,120,0.92)');
      } else {
        c.fillStyle = lin(c, 0, wy, 0, wy + winH, p.winOff, 'rgba(26,40,60,0.98)');
      }
      c.fillRect(wx, wy, winW, winH);

      // Interior depth: dark inner top shadow (window is recessed in the wall)
      c.fillStyle = 'rgba(14,13,12,0.30)';
      c.fillRect(wx, wy, winW, Math.max(3, winH * 0.1));
      c.fillRect(wx, wy, Math.max(2, winW * 0.07), winH);

      // Interior dressing
      if (dress < 0.28) {
        // half-drawn blind
        c.fillStyle = isLit ? 'rgba(244,232,200,0.92)' : 'rgba(190,200,214,0.55)';
        c.fillRect(wx, wy, winW, winH * (0.25 + rand() * 0.3));
        c.fillStyle = 'rgba(14,13,12,0.18)';
        for (let ly = wy + 3; ly < wy + winH * 0.4; ly += 3) c.fillRect(wx, ly, winW, 0.8);
      } else if (dress < 0.42) {
        // curtains
        c.fillStyle = isLit ? 'rgba(210,90,60,0.75)' : 'rgba(120,60,50,0.55)';
        c.fillRect(wx, wy, winW * 0.28, winH);
        c.fillRect(wx + winW * 0.72, wy, winW * 0.28, winH);
      }

      // Diagonal glass highlight
      c.fillStyle = isLit ? 'rgba(255,255,255,0.25)' : 'rgba(147,204,244,0.16)';
      c.beginPath();
      c.moveTo(wx + 2, wy + 2);
      c.lineTo(wx + winW * 0.6, wy + 2);
      c.lineTo(wx + 2, wy + winH * 0.7);
      c.closePath();
      c.fill();

      // Mullions (cross + extra sash line)
      c.fillStyle = INK;
      c.fillRect(wx, wy + winH * 0.5 - 1, winW, 2.4);
      c.fillRect(wx + winW * 0.5 - 1, wy, 2.2, winH);

      // Crisp ink border + inner cream frame line
      c.lineWidth = 2.6;
      c.strokeStyle = INK;
      c.strokeRect(wx, wy, winW, winH);
      c.lineWidth = 1;
      c.strokeStyle = 'rgba(232,223,201,0.45)';
      c.strokeRect(wx + 2.2, wy + 2.2, winW - 4.4, winH - 4.4);

      if (sill) {
        c.fillStyle = p.trimLight;
        c.fillRect(wx - 5, wy + winH, winW + 10, 6);
        c.lineWidth = 2;
        c.strokeStyle = INK;
        c.strokeRect(wx - 5, wy + winH, winW + 10, 6);
        c.fillStyle = 'rgba(14,13,12,0.2)';
        c.fillRect(wx - 5, wy + winH + 6, winW + 10, 4);
      }

      // Window-hung extras (small, sparse)
      if (dress > 0.9 && sill) {
        // AC unit
        c.fillStyle = '#B9BEC4';
        c.fillRect(wx + winW * 0.18, wy + winH * 0.58, winW * 0.64, winH * 0.34);
        c.lineWidth = 1.8;
        c.strokeStyle = INK;
        c.strokeRect(wx + winW * 0.18, wy + winH * 0.58, winW * 0.64, winH * 0.34);
        c.fillStyle = INK;
        for (let gx = 0; gx < 4; gx++) c.fillRect(wx + winW * 0.24 + gx * winW * 0.13, wy + winH * 0.66, 2, winH * 0.18);
      } else if (dress > 0.8 && sill) {
        // flower box
        c.fillStyle = '#6B4A2B';
        c.fillRect(wx - 2, wy + winH - 5, winW + 4, 9);
        c.lineWidth = 1.6;
        c.strokeStyle = INK;
        c.strokeRect(wx - 2, wy + winH - 5, winW + 4, 9);
        c.fillStyle = '#2E8A4A';
        for (let fx = 0; fx < 6; fx++) {
          c.beginPath();
          c.arc(wx + 2 + fx * (winW / 5.5), wy + winH - 6, 3.2, 0, Math.PI * 2);
          c.fill();
        }
        c.fillStyle = '#E8573A';
        c.fillRect(wx + winW * 0.3, wy + winH - 10, 3, 3);
        c.fillRect(wx + winW * 0.7, wy + winH - 9, 3, 3);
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
  // THREE big hero facades per tile (each ~330 css px wide) so one building fills most of a phone screen.
  const specs: { x: number; w: number; side: number; recipe: Recipe; topCrop: number; sign?: string }[] = [
    { x: 14, w: 330, side: 28, recipe: 'brick', topCrop: -40, sign: BILLBOARDS[0] },
    { x: 384, w: 330, side: 28, recipe: 'classical', topCrop: -30, sign: BILLBOARDS[2] },
    { x: 756, w: 336, side: 28, recipe: 'slate', topCrop: -40, sign: BILLBOARDS[3] },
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
      // Staggered brick courses with mortar joints
      c.fillStyle = 'rgba(14,13,12,0.14)';
      let rowI = 0;
      for (let by = Math.max(0, topY); by < H - 88; by += 9, rowI++) {
        c.fillRect(x + 2, by, w - 4, 1);
        const off = rowI % 2 === 0 ? 0 : 9;
        for (let bx = x + 4 + off; bx < x + w - 4; bx += 18) c.fillRect(bx, by, 1, 9);
      }
      // a few darker/lighter bricks for age
      for (let n = 0; n < 90; n++) {
        c.fillStyle = rand() < 0.5 ? 'rgba(14,13,12,0.10)' : 'rgba(255,200,150,0.10)';
        c.fillRect(x + 4 + rand() * (w - 22), Math.max(0, topY) + rand() * (H - 130), 16, 8);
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
      // Ashlar stone blocks
      c.fillStyle = 'rgba(14,13,12,0.10)';
      for (let by = Math.max(0, topY), r2 = 0; by < H - 20; by += 22, r2++) {
        c.fillRect(x + 2, by, w - 4, 1.2);
        for (let bx = x + 10 + (r2 % 2) * 30; bx < x + w - 6; bx += 60) c.fillRect(bx, by, 1.2, 22);
      }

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

    finishFacade(c, p, rand, x, w, side, topY, H, sp.recipe);
  }
}

/** Shared cinematic finish: lighting gradient, ambient occlusion, dentil cornices, wall lamps, drain pipe, posters. */
function finishFacade(
  c: CanvasRenderingContext2D,
  p: StreetPalette,
  rand: () => number,
  x: number,
  w: number,
  side: number,
  topY: number,
  H: number,
  recipe: string,
): void {
  const top = Math.max(0, topY);
  // Light falls off from the sunny top-right to the shaded street level
  const g = c.createLinearGradient(0, top, 0, H);
  g.addColorStop(0, p.isDark ? 'rgba(120,150,210,0.10)' : 'rgba(255,238,200,0.16)');
  g.addColorStop(0.55, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(14,13,12,0.26)');
  c.fillStyle = g;
  c.fillRect(x, top, w, H - top);
  // Ambient occlusion down the left edge (where the neighbouring building shades it)
  const ao = c.createLinearGradient(x, 0, x + 26, 0);
  ao.addColorStop(0, 'rgba(14,13,12,0.24)');
  ao.addColorStop(1, 'rgba(14,13,12,0)');
  c.fillStyle = ao;
  c.fillRect(x, top, 26, H - top);

  // Dentil cornice bands (belt courses with little teeth + a shadow under them)
  const bands = recipe === 'classical' ? [H * 0.2] : [H * 0.2, H * 0.52];
  for (const by of bands) {
    if (by < top + 14) continue;
    c.fillStyle = p.trimLight;
    c.fillRect(x - 6, by, w + 12, 7);
    c.lineWidth = 2.2;
    c.strokeStyle = INK;
    c.strokeRect(x - 6, by, w + 12, 7);
    c.fillStyle = 'rgba(14,13,12,0.55)';
    for (let dx = x - 2; dx < x + w + 2; dx += 9) c.fillRect(dx, by + 7, 4.5, 5);
    c.fillStyle = 'rgba(14,13,12,0.22)';
    c.fillRect(x - 6, by + 12, w + 12, 7);
  }

  // Drain pipe down the right edge of the facade
  c.fillStyle = '#5A5F66';
  c.fillRect(x + w - 9, top, 5, H - top - 6);
  c.lineWidth = 1.6;
  c.strokeStyle = INK;
  c.strokeRect(x + w - 9, top, 5, H - top - 6);
  for (let by = top + 30; by < H - 40; by += 70) c.fillRect(x + w - 11, by, 9, 4);

  // Little wall lanterns beside the ground-floor entrance + a paper poster
  const ly = H - 102;
  for (const lx of [x + 16, x + w - 24]) {
    c.fillStyle = '#23272E';
    c.fillRect(lx - 1.5, ly, 3, 10);
    c.fillStyle = p.lampGlow ? '#FFF1AD' : '#E8DFC9';
    c.fillRect(lx - 5, ly + 8, 10, 12);
    c.lineWidth = 1.8;
    c.strokeStyle = INK;
    c.strokeRect(lx - 5, ly + 8, 10, 12);
    if (p.lampGlow) {
      const lg = c.createRadialGradient(lx, ly + 14, 2, lx, ly + 14, 34);
      lg.addColorStop(0, 'rgba(255,214,128,0.5)');
      lg.addColorStop(1, 'rgba(255,214,128,0)');
      c.fillStyle = lg;
      c.fillRect(lx - 34, ly - 20, 68, 68);
    }
  }
  if (rand() < 0.8 && recipe !== 'classical') {
    const px = x + w * (0.3 + rand() * 0.3);
    c.fillStyle = rand() < 0.5 ? '#F2E6B8' : '#E8D2C0';
    c.fillRect(px, H - 170, 18, 24);
    c.lineWidth = 1.5;
    c.strokeStyle = INK;
    c.strokeRect(px, H - 170, 18, 24);
    c.fillStyle = 'rgba(14,13,12,0.6)';
    c.fillRect(px + 3, H - 164, 12, 2);
    c.fillRect(px + 3, H - 159, 9, 2);
    c.fillRect(px + 3, H - 154, 11, 2);
  }
  // Base grime where wall meets pavement
  c.fillStyle = 'rgba(14,13,12,0.18)';
  c.fillRect(x, H - 14, w + side, 14);
}

function paintStreetFarSidewalk(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  sidewalkH: number,
  p: StreetPalette,
  seed: number,
): void {
  const rand = rng(seed);
  const topY = H - sidewalkH;
  const curbH = Math.max(4, Math.round(sidewalkH * 0.28));
  const baseY = topY + (sidewalkH - curbH) * 0.72;

  // Far concrete sidewalk surface
  c.fillStyle = p.sidewalk;
  c.fillRect(0, topY, W, sidewalkH - curbH);
  // Subtle slab joints
  c.strokeStyle = p.sidewalkLine;
  c.lineWidth = 1.4;
  for (let x = 0; x < W; x += 84) {
    c.beginPath();
    c.moveTo(x, topY);
    c.lineTo(x - 6, topY + sidewalkH - curbH);
    c.stroke();
  }
  // Building base shadow along top edge
  c.fillStyle = 'rgba(14,13,12,0.22)';
  c.fillRect(0, topY, W, 3);

  // Far curb edge separating far sidewalk from road lane
  c.fillStyle = p.curb;
  c.fillRect(0, H - curbH, W, curbH);
  c.fillStyle = INK;
  c.fillRect(0, H - curbH, W, 1.5);
  c.fillRect(0, H - 1.8, W, 1.8);

  // Smaller-scale far props (0.72x size vs foreground props for crisp depth cue!)
  // Minimal street dressing (like the reference recording): ONE lamp, ONE sign, a hydrant and a bin per tile
  const items = ['hydrant', 'sign', 'newsbox', 'lamp'] as const;
  const slotX = [0.12, 0.34, 0.6, 0.84];
  let signIdx = 0;
  for (let i = 0; i < items.length; i++) {
    const x = (slotX[i] + rand() * 0.04) * W;
    const k = items[i];
    c.strokeStyle = INK;
    c.lineWidth = 1.8;

    if (k === 'lamp') {
      const postH = Math.min(H - sidewalkH - 14, 96);
      c.fillStyle = '#252930';
      c.fillRect(x - 4, baseY - 14, 8, 14);
      c.strokeRect(x - 4, baseY - 14, 8, 14);
      c.fillRect(x - 2, baseY - postH, 4, postH - 14);
      c.strokeRect(x - 2, baseY - postH, 4, postH - 14);
      const ly = baseY - postH;
      c.fillStyle = p.lampGlow ? '#FFF1AD' : NEWSPRINT;
      c.fillRect(x - 5.5, ly - 11, 11, 11);
      c.strokeRect(x - 5.5, ly - 11, 11, 11);
      c.fillStyle = '#252930';
      c.beginPath();
      c.moveTo(x - 7.5, ly - 11);
      c.lineTo(x, ly - 17);
      c.lineTo(x + 7.5, ly - 11);
      c.closePath();
      c.fill();
      c.stroke();

      if (p.lampGlow) {
        const g = c.createRadialGradient(x, ly - 6, 3, x, ly - 6, 52);
        g.addColorStop(0, 'rgba(255,220,130,0.46)');
        g.addColorStop(1, 'rgba(255,220,130,0)');
        c.fillStyle = g;
        c.fillRect(x - 52, ly - 58, 104, 110);
      }
    } else if (k === 'sign') {
      const label = STREET_SIGNS[signIdx++ % STREET_SIGNS.length];
      const postH = Math.min(H - sidewalkH - 18, 76);
      c.fillStyle = '#333942';
      c.fillRect(x - 2, baseY - postH, 4, postH);
      c.strokeRect(x - 2, baseY - postH, 4, postH);
      const sw = 58;
      const sh = 18;
      const sy = baseY - postH - 12;
      c.fillStyle = '#1B6B45';
      c.fillRect(x - sw / 2, sy, sw, sh);
      c.strokeRect(x - sw / 2, sy, sw, sh);
      c.strokeStyle = '#F5F7F2';
      c.lineWidth = 1;
      c.strokeRect(x - sw / 2 + 2.5, sy + 2.5, sw - 5, sh - 5);
      c.fillStyle = '#F5F7F2';
      c.font = 'bold 9px "IBM Plex Mono", ui-monospace, monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(label, x, sy + sh / 2 + 0.5);
    } else if (k === 'hydrant') {
      c.fillStyle = STAMP;
      c.fillRect(x - 5.5, baseY - 20, 11, 20);
      c.strokeRect(x - 5.5, baseY - 20, 11, 20);
      c.fillRect(x - 8.5, baseY - 15, 17, 4.5);
      c.strokeRect(x - 8.5, baseY - 15, 17, 4.5);
      c.beginPath();
      c.arc(x, baseY - 20, 5.8, Math.PI, 0);
      c.closePath();
      c.fill();
      c.stroke();
    } else if (k === 'newsbox') {
      c.fillStyle = '#25384F';
      c.fillRect(x - 8.5, baseY - 26, 17, 26);
      c.strokeRect(x - 8.5, baseY - 26, 17, 26);
      c.fillStyle = NEWSPRINT;
      c.fillRect(x - 6, baseY - 22, 12, 10);
      c.strokeRect(x - 6, baseY - 22, 12, 10);
    } else {
      c.fillStyle = '#2D5944';
      c.fillRect(x - 8, baseY - 22, 16, 22);
      c.strokeRect(x - 8, baseY - 22, 16, 22);
      c.fillStyle = '#1E3F30';
      c.fillRect(x - 9.5, baseY - 26, 19, 4.5);
      c.strokeRect(x - 9.5, baseY - 26, 19, 4.5);
    }
  }
}

/**
 * Narrow 3D road lane (7-9% of viewport height) with thin crisp yellow dashed centre line.
 */
function paintStreetRoad(c: CanvasRenderingContext2D, W: number, H: number, p: StreetPalette, seed: number): void {
  const rand = rng(seed);
  c.fillStyle = lin(c, 0, 0, 0, H, p.roadTop, p.roadBot);
  c.fillRect(0, 0, W, H);

  // Fine asphalt aggregate
  c.fillStyle = p.roadSpeck;
  c.globalAlpha = 0.4;
  for (let i = 0; i < 360; i++) {
    c.fillRect(rand() * W, rand() * H, 1.4 + rand() * 1.6, 1.1);
  }
  c.globalAlpha = 1;

  // Far curb drop shadow along top edge of road
  c.fillStyle = 'rgba(14,13,12,0.44)';
  c.fillRect(0, 0, W, 4);

  // Subtle shoulder edge line near bottom curb
  c.fillStyle = 'rgba(232,223,201,0.12)';
  c.fillRect(0, H - 3.5, W, 1.5);

  // Thin yellow dashed centre line (cleanly divides SPAN = 1176 = 14 * 84)
  const laneY = Math.round(H * 0.52);
  const dashH = Math.max(2.5, Math.min(4.2, H * 0.068));
  for (let x = 0; x < W; x += DASH_PERIOD) {
    c.fillStyle = 'rgba(14,13,12,0.65)';
    c.fillRect(x + 17, laneY - 0.8, 46, dashH + 1.6);
    c.fillStyle = p.dash;
    c.fillRect(x + 18, laneY, 44, dashH);
  }

  // Subtle road patch & manhole cover
  c.fillStyle = 'rgba(14,13,12,0.22)';
  c.fillRect(280, laneY + dashH + 5, 64, 7);
  c.beginPath();
  c.ellipse(736, laneY + dashH + 7, 14, 3.6, 0, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.12)';
  c.lineWidth = 1;
  c.stroke();

  if (p.rain) {
    c.fillStyle = 'rgba(180,210,235,0.1)';
    for (let i = 0; i < 8; i++) {
      c.fillRect((i * 151 + 18) % W, laneY + 6 + (i % 2) * 8, 76, 3);
    }
  }
}

function paintMudRoad(c: CanvasRenderingContext2D, W: number, H: number, p: StreetPalette, seed: number): void {
  const rand = rng(seed);
  c.fillStyle = lin(c, 0, 0, 0, H, p.roadTop, p.roadBot);
  c.fillRect(0, 0, W, H);
  for (let i = 0; i < 180; i++) {
    c.fillStyle = rand() < 0.5 ? 'rgba(120,88,58,0.35)' : 'rgba(30,18,10,0.3)';
    const ex = rand() * W;
    const ey = rand() * H;
    const rx = 6 + rand() * 22;
    const ry = 1.5 + rand() * 3.5;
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
  const ruts = [H * 0.34, H * 0.66];
  for (const ry of ruts) {
    c.fillStyle = 'rgba(25,14,7,0.48)';
    c.fillRect(0, ry, W, 5);
    c.fillStyle = 'rgba(160,125,90,0.28)';
    c.fillRect(0, ry + 5, W, 1.8);
  }
  const puddles = [180, 470, 760, 1020];
  puddles.forEach((px, i) => {
    const py = H * (0.36 + (i % 2) * 0.28);
    const rx = 38 + rand() * 20;
    c.fillStyle = 'rgba(20,12,6,0.52)';
    c.beginPath();
    c.ellipse(px, py, rx + 3, 6.5, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = p.skyBot;
    c.globalAlpha = 0.52;
    c.beginPath();
    c.ellipse(px, py - 0.5, rx, 5, 0, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;
  });
  c.fillStyle = 'rgba(0,0,0,0.35)';
  c.fillRect(0, 0, W, 3);
}

/**
 * Wide NEAR sidewalk (12-15% of viewport height) drawn IN FRONT of the road.
 * Stone slabs with perspective joints, bevelled near curb at top, darker vertical slab edge at bottom.
 */
function paintNearSidewalk(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  p: StreetPalette,
  isDust: boolean,
  seed: number,
): void {
  const rand = rng(seed);
  const curbLipH = Math.max(5, Math.round(H * 0.085));
  const dropEdgeH = Math.max(10, Math.round(H * 0.19));
  const walkTop = curbLipH;
  const walkH = Math.max(8, H - curbLipH - dropEdgeH);

  // 1. Bevelled near curb along roadBottom
  c.fillStyle = p.curb;
  c.fillRect(0, 0, W, curbLipH);
  c.fillStyle = INK;
  c.fillRect(0, 0, W, 2);
  c.fillStyle = 'rgba(255,255,255,0.24)';
  c.fillRect(0, 2, W, 1.5);

  // 2. Wide stone/concrete slab top surface
  c.fillStyle = lin(c, 0, walkTop, 0, walkTop + walkH, p.sidewalkNearTop, p.sidewalkNearBot);
  c.fillRect(0, walkTop, W, walkH);

  if (isDust) {
    // Packed sandy shoulder with gravel & subtle grass tufts
    for (let i = 0; i < 140; i++) {
      c.fillStyle = rand() < 0.5 ? 'rgba(242,212,164,0.28)' : 'rgba(92,58,28,0.22)';
      const ex = rand() * W;
      const ey = walkTop + rand() * walkH;
      c.fillRect(ex, ey, 6 + rand() * 14, 2);
    }
  } else {
    // Alternating subtle slab shades + angled perspective expansion joints
    const slabPeriod = 147; // divides 1176 cleanly (8 slabs per tile)
    for (let i = 0; i < 8; i++) {
      const x0 = i * slabPeriod;
      if (i % 2 === 1) {
        c.fillStyle = 'rgba(14,13,12,0.04)';
        c.beginPath();
        c.moveTo(x0, walkTop);
        c.lineTo(x0 + slabPeriod, walkTop);
        c.lineTo(x0 + slabPeriod - 18, walkTop + walkH);
        c.lineTo(x0 - 18, walkTop + walkH);
        c.closePath();
        c.fill();
      }
    }

    // Horizontal mid-walkway stone course line
    const midY = walkTop + walkH * 0.52;
    c.fillStyle = p.sidewalkLine;
    c.globalAlpha = 0.52;
    c.fillRect(0, midY, W, 1.6);
    c.fillStyle = 'rgba(255,255,255,0.16)';
    c.fillRect(0, midY + 1.6, W, 1.2);
    c.globalAlpha = 1;

    // Angled perspective joints across sidewalk (seamlessly wrapped!)
    c.strokeStyle = p.sidewalkLine;
    c.lineWidth = 2;
    for (let x = 0; x <= W + slabPeriod; x += slabPeriod) {
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, curbLipH);
      c.lineTo(x - 18, walkTop + walkH);
      c.stroke();
      // Subtle highlight beside joint
      c.strokeStyle = 'rgba(255,255,255,0.14)';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x + 2, walkTop);
      c.lineTo(x - 16, walkTop + walkH);
      c.stroke();
      c.strokeStyle = p.sidewalkLine;
      c.lineWidth = 2;
    }
  }

  // 3. Darker vertical stone drop edge along bottom of near sidewalk (matching TARGET!)
  const dropY = walkTop + walkH;
  c.fillStyle = p.curbDrop;
  c.fillRect(0, dropY, W, dropEdgeH);
  c.fillStyle = 'rgba(14,13,12,0.32)';
  c.fillRect(0, dropY, W, 3);
  c.fillStyle = INK;
  c.fillRect(0, H - 2.5, W, 2.5);
}

/**
 * Thin FOREGROUND props standing on the near sidewalk, drawn IN FRONT of the bull
 * at 1.24x scroll speed so poles/hydrants/bollards visibly pass over the bull!
 */
function paintForegroundProps(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  p: StreetPalette,
  isDust: boolean,
): void {
  const baseY = H - 6;
  c.strokeStyle = INK;
  c.lineJoin = 'miter';

  if (isDust) {
    // Rustic wooden fence posts & weathered signpost on near verge
    const posts = [
      { x: 156, kind: 'post' as const },
      { x: 540, kind: 'sign' as const },
      { x: 960, kind: 'barrel' as const },
    ];
    for (const item of posts) {
      const x = (item.x / 1176) * W;
      c.lineWidth = 2.4;
      if (item.kind === 'post') {
        c.fillStyle = '#6E4929';
        c.fillRect(x - 5, baseY - 68, 10, 68);
        c.strokeRect(x - 5, baseY - 68, 10, 68);
      } else if (item.kind === 'sign') {
        c.fillStyle = '#5D3C20';
        c.fillRect(x - 3.5, baseY - 126, 7, 126);
        c.strokeRect(x - 3.5, baseY - 126, 7, 126);
        c.fillStyle = NEWSPRINT;
        c.fillRect(x - 38, baseY - 146, 76, 22);
        c.strokeRect(x - 38, baseY - 146, 76, 22);
        c.fillStyle = INK;
        c.font = 'bold 11px "IBM Plex Mono", ui-monospace, monospace';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('DUST RD', x, baseY - 135);
      } else {
        c.fillStyle = '#A84828';
        c.fillRect(x - 13, baseY - 38, 26, 38);
        c.strokeRect(x - 13, baseY - 38, 26, 38);
        c.fillStyle = INK;
        c.fillRect(x - 13, baseY - 26, 26, 2.5);
        c.fillRect(x - 13, baseY - 12, 26, 2.5);
      }
    }
    return;
  }

  // Sparse, slender street furniture so foreground depth pops WITHOUT hiding obstacles!
  // Only LOW props pass in front of the bull (tall poles/lamps used to cover it and hide obstacles).
  const items: { x: number; kind: 'sign' | 'bollard' | 'lamp' | 'hydrant'; label?: string }[] = [
    { x: 330, kind: 'bollard' },
    { x: 1010, kind: 'hydrant' },
  ];

  for (const item of items) {
    const x = (item.x / 1176) * W;
    c.strokeStyle = INK;
    c.lineWidth = 2.4;

    // Ground contact shadow on near sidewalk
    c.fillStyle = 'rgba(14,13,12,0.34)';
    c.beginPath();
    c.ellipse(x, baseY + 1, item.kind === 'bollard' ? 11 : 14, 3.5, 0, 0, Math.PI * 2);
    c.fill();

    if (item.kind === 'sign') {
      // Tall slim NYC street-sign pole (sweeps dramatically in front of the bull!)
      const postH = Math.min(H - 36, 152);
      c.fillStyle = '#1B1E24';
      c.fillRect(x - 6, baseY - 16, 12, 16);
      c.strokeRect(x - 6, baseY - 16, 12, 16);
      c.fillRect(x - 3, baseY - postH, 6, postH - 16);
      c.strokeRect(x - 3, baseY - postH, 6, postH - 16);

      // Green NYC blade sign with crisp white inner border
      const sw = 82;
      const sh = 24;
      const sy = baseY - postH - 16;
      c.fillStyle = '#17643F';
      c.fillRect(x - sw / 2, sy, sw, sh);
      c.strokeRect(x - sw / 2, sy, sw, sh);
      c.strokeStyle = '#F5F7F2';
      c.lineWidth = 1.4;
      c.strokeRect(x - sw / 2 + 3, sy + 3, sw - 6, sh - 6);
      c.fillStyle = '#F5F7F2';
      c.font = 'bold 12px "IBM Plex Mono", ui-monospace, monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(item.label ?? 'WALL ST', x, sy + sh / 2 + 0.5);
    } else if (item.kind === 'bollard') {
      // Sleek black bollard with bright yellow safety collar (from street-3d-layout-2.png!)
      const bh = 42;
      c.fillStyle = '#1C2026';
      c.fillRect(x - 6.5, baseY - bh, 13, bh);
      c.fillStyle = '#383F4B';
      c.fillRect(x - 4.5, baseY - bh + 2, 3, bh - 4);
      c.fillStyle = GOLD;
      c.fillRect(x - 6.5, baseY - bh + 7, 13, 7);
      c.strokeRect(x - 6.5, baseY - bh, 13, bh);
      // Rounded top cap
      c.fillStyle = '#1C2026';
      c.beginPath();
      c.arc(x, baseY - bh, 6.5, Math.PI, 0);
      c.closePath();
      c.fill();
      c.stroke();
    } else if (item.kind === 'lamp') {
      // Tall thin Victorian iron lamp post
      const postH = Math.min(H - 36, 186);
      c.fillStyle = '#1D2128';
      c.fillRect(x - 7, baseY - 22, 14, 22);
      c.strokeRect(x - 7, baseY - 22, 14, 22);
      c.fillStyle = BRONZE;
      c.fillRect(x - 8, baseY - 27, 16, 5);
      c.strokeRect(x - 8, baseY - 27, 16, 5);
      c.fillStyle = '#1D2128';
      c.fillRect(x - 3, baseY - postH, 6, postH - 27);
      c.strokeRect(x - 3, baseY - postH, 6, postH - 27);
      const ly = baseY - postH;
      c.fillStyle = p.lampGlow ? '#FFF1AD' : NEWSPRINT;
      c.beginPath();
      c.moveTo(x - 9, ly - 17);
      c.lineTo(x + 9, ly - 17);
      c.lineTo(x + 6, ly);
      c.lineTo(x - 6, ly);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = '#1D2128';
      c.beginPath();
      c.moveTo(x - 11, ly - 17);
      c.lineTo(x, ly - 26);
      c.lineTo(x + 11, ly - 17);
      c.closePath();
      c.fill();
      c.stroke();
      if (p.lampGlow) {
        const g = c.createRadialGradient(x, ly - 8, 4, x, ly - 8, 66);
        g.addColorStop(0, 'rgba(255,214,128,0.48)');
        g.addColorStop(1, 'rgba(255,214,128,0)');
        c.fillStyle = g;
        c.fillRect(x - 66, ly - 74, 132, 138);
      }
    } else {
      // Foreground red fire hydrant (larger than far sidewalk hydrant!)
      c.fillStyle = STAMP;
      c.fillRect(x - 8.5, baseY - 30, 17, 30);
      c.strokeRect(x - 8.5, baseY - 30, 17, 30);
      c.fillRect(x - 13, baseY - 22, 26, 7);
      c.strokeRect(x - 13, baseY - 22, 26, 7);
      c.beginPath();
      c.arc(x, baseY - 30, 8.8, Math.PI, 0);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = GOLD;
      c.fillRect(x - 3, baseY - 42, 6, 4.5);
      c.strokeRect(x - 3, baseY - 42, 6, 4.5);
    }
  }
}

// ---------------------------------------------------------------------------
// DUST ENVIRONMENT (warm tan dirt road, tyre tracks, warehouses, fence, barrels)
// ---------------------------------------------------------------------------

function paintDustFar(c: CanvasRenderingContext2D, W: number, H: number, p: StreetPalette, seed: number): void {
  const rand = rng(seed);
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

  c.fillStyle = p.farFillA;
  c.strokeStyle = 'rgba(70,46,24,0.35)';
  c.lineWidth = 1.5;
  const sx = W / 1176;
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

  const gx = 780 * sx;
  for (let k = 0; k < 2; k++) {
    const x = gx + k * 42 * sx;
    c.fillRect(x, H * 0.3, 34 * sx, H * 0.7);
    c.beginPath();
    c.arc(x + 17 * sx, H * 0.3, 17 * sx, Math.PI, 0);
    c.fill();
  }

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
  const depots: { x: number; w: number; h: number; kind: 'brick' | 'tin' | 'barn'; label?: string }[] = [
    { x: 24, w: 230, h: 0.58, kind: 'brick', label: 'BULL RUN DEPOT' },
    { x: 332, w: 210, h: 0.48, kind: 'tin' },
    { x: 616, w: 248, h: 0.6, kind: 'barn', label: 'BUY THE DIP' },
    { x: 924, w: 214, h: 0.5, kind: 'brick' },
  ];

  for (const d of depots) {
    const x = d.x * sx;
    const w = d.w * sx;
    const bh = Math.max(110, H * d.h);
    const y = H - bh;
    const sideW = 22 * sx;

    if (d.kind === 'brick') {
      c.fillStyle = p.brickFront;
      c.fillRect(x, y, w, bh + 2);
      c.fillStyle = 'rgba(14,13,12,0.1)';
      for (let by = y + 12; by < H; by += 14) c.fillRect(x + 2, by, w - 4, 1.5);
      c.fillStyle = p.trimLight;
      c.fillRect(x - 4, y - 6, w + 8, 8);
      c.lineWidth = 2.6;
      c.strokeStyle = INK;
      c.strokeRect(x, y, w, bh + 2);
      c.strokeRect(x - 4, y - 6, w + 8, 8);
      drawSideFace(c, p, rand, x + w, y, sideW, H, p.brickSide, 10);

      const dw = w * 0.4;
      const dh = Math.min(72, bh * 0.48);
      const dx = x + w * 0.12;
      c.fillStyle = '#5E5348';
      c.fillRect(dx, H - dh, dw, dh);
      for (let ry = H - dh + 9; ry < H; ry += 9) {
        c.fillStyle = 'rgba(14,13,12,0.35)';
        c.fillRect(dx, ry, dw, 1.6);
      }
      c.strokeRect(dx, H - dh, dw, dh);
      drawInkWindowGrid(c, p, rand, x, y + 18, w, bh * 0.34, 4, 24, 12, false);
    } else if (d.kind === 'tin') {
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

      c.strokeStyle = 'rgba(14,13,12,0.22)';
      c.lineWidth = 1.4;
      for (let rx = x + 12; rx < x + w - 4; rx += 12) {
        c.beginPath();
        c.moveTo(rx, y + 28);
        c.lineTo(rx, H);
        c.stroke();
      }
      c.strokeStyle = INK;
      c.lineWidth = 2.4;
      drawSideFace(c, p, rand, x + w, y + 26, sideW, H, p.slateSide, 10);

      const dw = w * 0.44;
      const dh = Math.min(70, bh * 0.5);
      c.fillStyle = p.sandSide;
      c.fillRect(x + (w - dw) / 2, H - dh, dw, dh);
      c.strokeRect(x + (w - dw) / 2, H - dh, dw, dh);
      c.beginPath();
      c.moveTo(x + (w - dw) / 2, H - dh);
      c.lineTo(x + (w + dw) / 2, H);
      c.moveTo(x + (w + dw) / 2, H - dh);
      c.lineTo(x + (w - dw) / 2, H);
      c.stroke();
    } else {
      c.fillStyle = p.sandFront;
      c.fillRect(x, y + 18, w, bh - 16);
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
      drawInkWindowGrid(c, p, rand, x + 8, y + 34, w - 16, bh * 0.36, 3, 28, 12, true);
      c.fillStyle = '#4B3624';
      c.fillRect(x + w * 0.28, H - 64, w * 0.44, 64);
      c.strokeRect(x + w * 0.28, H - 64, w * 0.44, 64);
    }

    if (d.label) {
      drawWallSign(c, x + w * 0.16, y + 26, Math.min(w * 0.68, 160), d.label, false);
    }
  }
}

function paintDustFarVerge(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  vergeH: number,
  p: StreetPalette,
  seed: number,
): void {
  const rand = rng(seed);
  const topY = H - vergeH;
  const baseY = H - vergeH * 0.32;

  c.fillStyle = p.sidewalk;
  c.fillRect(0, topY, W, vergeH);
  c.fillStyle = p.curb;
  c.fillRect(0, H - 4, W, 4);
  c.strokeStyle = '#7E6538';
  c.lineWidth = 1.6;
  for (let i = 0; i < 24; i++) {
    const tx = rand() * W;
    const ty = topY + 2 + rand() * 5;
    c.beginPath();
    c.moveTo(tx, ty);
    c.lineTo(tx - 3, ty - 6);
    c.moveTo(tx, ty);
    c.lineTo(tx + 1, ty - 8);
    c.moveTo(tx, ty);
    c.lineTo(tx + 4, ty - 5);
    c.stroke();
  }

  const fenceSegs = [
    { x0: 40, x1: 310 },
    { x0: 455, x1: 720 },
    { x0: 845, x1: 1110 },
  ];
  const sx = W / 1176;
  c.strokeStyle = INK;
  c.lineWidth = 1.8;
  for (const seg of fenceSegs) {
    const x0 = seg.x0 * sx;
    const x1 = seg.x1 * sx;
    c.fillStyle = '#8F633B';
    c.fillRect(x0, baseY - 28, x1 - x0, 5);
    c.strokeRect(x0, baseY - 28, x1 - x0, 5);
    c.fillRect(x0, baseY - 16, x1 - x0, 5);
    c.strokeRect(x0, baseY - 16, x1 - x0, 5);
    for (let px = x0; px <= x1 + 1; px += 52 * sx) {
      c.fillStyle = '#734C2B';
      c.fillRect(px - 3.5, baseY - 36, 7, 36);
      c.strokeRect(px - 3.5, baseY - 36, 7, 36);
    }
  }

  const barrelSpots = [350, 380, 760, 790, 1138];
  for (let i = 0; i < barrelSpots.length; i++) {
    const bx = barrelSpots[i] * sx;
    const bh = 26;
    const bw = 18;
    c.fillStyle = i % 2 === 0 ? '#A84828' : '#8C6233';
    c.fillRect(bx - bw / 2, baseY - bh, bw, bh);
    c.strokeRect(bx - bw / 2, baseY - bh, bw, bh);
    c.fillStyle = INK;
    c.fillRect(bx - bw / 2, baseY - bh + 8, bw, 2);
    c.fillRect(bx - bw / 2, baseY - bh + 18, bw, 2);
  }
}

function paintDustRoad(c: CanvasRenderingContext2D, W: number, H: number, p: StreetPalette, seed: number): void {
  const rand = rng(seed);
  c.fillStyle = lin(c, 0, 0, 0, H, p.roadTop, p.roadBot);
  c.fillRect(0, 0, W, H);

  for (let i = 0; i < 140; i++) {
    c.fillStyle = rand() < 0.5 ? 'rgba(235,196,142,0.32)' : 'rgba(122,78,38,0.24)';
    const ex = rand() * W;
    const ey = rand() * H;
    const rx = 8 + rand() * 24;
    const ry = 1.6 + rand() * 3.2;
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

  const tracks = [H * 0.32, H * 0.66];
  for (const ty of tracks) {
    c.fillStyle = 'rgba(116,74,36,0.44)';
    c.fillRect(0, ty, W, 7);
    c.fillStyle = 'rgba(242,208,158,0.28)';
    c.fillRect(0, ty - 1.5, W, 1.5);
    c.fillRect(0, ty + 7, W, 1.5);
  }

  for (let i = 0; i < 90; i++) {
    c.fillStyle = rand() < 0.5 ? '#8B623B' : '#DFBC8C';
    const ex = rand() * W;
    const ey = rand() * H;
    const r = 1.2 + rand() * 2;
    c.beginPath();
    c.ellipse(ex, ey, r * 1.3, r * 0.75, 0, 0, Math.PI * 2);
    c.fill();
  }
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
  private farProps: Tile | null = null;
  private road: Tile | null = null;
  private nearSidewalk: Tile | null = null;
  private fgProps: Tile | null = null;
  private bands: VerticalBands = {
    farSidewalkTop: 480,
    farSidewalkH: 26,
    roadTop: 506,
    roadH: 68,
    roadBottom: 574,
    nearSidewalkH: 114,
    nearSidewalkBottom: 688,
    apronTop: 688,
  };
  private cachedG = 0;
  private flash = 0;
  private nextFlash = 3;
  private cine: HTMLCanvasElement | null = null;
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

  getBands(): VerticalBands {
    return this.bands;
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

  /** Soft contact shadow (pre-rendered, single drawImage). liftNorm 0..1 shrinks and fades it. */
  drawShadow(ctx: CanvasRenderingContext2D, centerX: number, yGround: number, baseWidth: number, liftNorm: number): void {
    const sh = SHADOW[this.env];
    const k = 1 - liftNorm * 0.6;
    const a = 1 - liftNorm * 0.85;
    if (a <= 0.02) return;
    const wd = Math.max(8, baseWidth * 1.15 * k);
    const hd = Math.max(3, wd * 0.24);
    ctx.globalAlpha = a;
    ctx.drawImage(this.getShadowSprite(), centerX - wd / 2 + sh.dx * wd, yGround - hd * 0.42, wd, hd);
    ctx.globalAlpha = 1;
  }

  private build(w: number, h: number, yGround: number, dpr: number): void {
    const p = PALETTES[this.env];
    const bands = computeVerticalBands(w, h, yGround);
    this.bands = bands;
    const horizonY = bands.roadTop;
    const dFar = Math.min(dpr, 2);
    const dNear = Math.min(dpr, 4096 / SPAN);

    // 1. Sky
    const sc = Math.min(dpr, 1.5);
    const sky = document.createElement('canvas');
    sky.width = Math.max(1, Math.round(w * sc));
    sky.height = Math.max(1, Math.round(horizonY * sc) + 2);
    const s = sky.getContext('2d');
    if (s) {
      s.setTransform(sc, 0, 0, sc, 0, 0);
      const g = s.createLinearGradient(0, 0, 0, horizonY);
      g.addColorStop(0, p.skyTop);
      g.addColorStop(0.58, p.skyMid);
      g.addColorStop(1, p.skyBot);
      s.fillStyle = g;
      s.fillRect(0, 0, w, horizonY + 2);

      if (p.sun) {
        const cx = p.sun.x * w;
        const cy = p.sun.y * horizonY;
        const r = p.sun.r * Math.min(w, horizonY) * 1.4;
        const glow = s.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 4.6);
        glow.addColorStop(0, p.sun.glow);
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        s.fillStyle = glow;
        s.fillRect(0, 0, w, horizonY + 2);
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
          s.fillRect(r() * w, r() * horizonY * 0.65, sz, sz);
        }
        s.globalAlpha = 1;
      }
      if (p.moon) {
        const cx = w * 0.79;
        const cy = horizonY * 0.17;
        const mr = Math.min(w, horizonY) * 0.055;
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

    this.clouds = makeTile(Math.max(40, horizonY * 0.32), dFar, (c, W, H) => {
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

    // Scale architecture proportionally so buildings fill 0..farSidewalkTop cleanly on phones & desktops
    const ps = Math.min(1.15, Math.max(0.5, Math.min(yGround / 620, 0.42 + w / 1280)));
    const isDust = this.env === 'dust';

    if (isDust) {
      this.far = makeTile(Math.max(60, bands.farSidewalkTop * 0.68), dFar, (c, W, H) => paintDustFar(c, W, H, p, 11), ps);
      this.near = makeTile(Math.max(90, bands.farSidewalkTop * 0.82), dNear, (c, W, H) => paintDustNear(c, W, H, p, 47), Math.min(1.45, ps * 1.3));
      this.farProps = makeTile(
        Math.max(80 * ps, bands.farSidewalkH + 46 * ps),
        dNear,
        (c, W, H) => paintDustFarVerge(c, W, H, bands.farSidewalkH / ps, p, 5),
        ps,
      );
      this.road = makeTile(Math.max(20, bands.roadH), dNear, (c, W, H) => paintDustRoad(c, W, H, p, 9));
    } else {
      this.far = makeTile(Math.max(80, bands.farSidewalkTop * 0.88), dFar, (c, W, H) => paintStreetFar(c, W, H, p, 19), ps);
      // Huge foreground facades reaching all the way above the top of the screen
      this.near = makeTile(Math.max(120, bands.farSidewalkTop + 4), dNear, (c, W, H) => paintStreetNear(c, W, H, p, 47), Math.min(1.5, ps * 1.32));
      this.farProps = makeTile(
        Math.max(118 * ps, bands.farSidewalkH + 104 * ps),
        dNear,
        (c, W, H) => paintStreetFarSidewalk(c, W, H, bands.farSidewalkH / ps, p, 5),
        ps,
      );
      this.road = makeTile(
        Math.max(20, bands.roadH),
        dNear,
        (c, W, H) => (this.env === 'mud' ? paintMudRoad(c, W, H, p, 9) : paintStreetRoad(c, W, H, p, 9)),
      );
    }

    // Wide near sidewalk (drawn in drawForeground after bull/bear/obstacles!)
    this.nearSidewalk = makeTile(
      Math.max(24, bands.nearSidewalkH),
      dNear,
      (c, W, H) => paintNearSidewalk(c, W, H, p, isDust, 13),
    );

    // Thin foreground props on near sidewalk (drawn IN FRONT of the bull at 1.24x speed!)
    const fgPs = Math.min(1.05, Math.max(0.56, ps * 0.96));
    this.fgProps = makeTile(
      Math.max(150 * fgPs, bands.roadH + 130 * fgPs),
      dNear,
      (c, W, H) => paintForegroundProps(c, W, H, p, isDust),
      fgPs,
    );

    this.buildCinematic(w, h, bands);

    this.cachedG = yGround;
    this.key = `${this.env}|${Math.round(w)}|${Math.round(h)}|${Math.round(yGround)}|${dpr}`;
  }

  /**
   * One pre-rendered full-screen film layer: warm/cool grade, drifting-light shafts between the buildings,
   * a soft vignette and a darker top edge. Drawn with a single drawImage per frame (no gradients at runtime).
   */
  private buildCinematic(w: number, h: number, bands: VerticalBands): void {
    const sc = 0.5; // low-res is fine for soft light; upscaled with smoothing
    const cv = document.createElement('canvas');
    cv.width = Math.max(2, Math.round(w * sc));
    cv.height = Math.max(2, Math.round(h * sc));
    const c = cv.getContext('2d');
    if (!c) return;
    c.scale(sc, sc);
    const p = PALETTES[this.env];
    const night = p.isDark;
    const warm = this.env === 'street' || this.env === 'day' || this.env === 'dawn' || this.env === 'dust';

    // 1. colour grade
    c.fillStyle = night ? 'rgba(40,70,140,0.10)' : warm ? 'rgba(255,170,90,0.07)' : 'rgba(110,130,160,0.10)';
    c.fillRect(0, 0, w, h);

    // 2. light shafts slanting down from the upper right (sun / street glow)
    if (!this.env.match(/storm|mud/)) {
      const shafts = [
        { x: 0.82, wd: 0.1, a: 0.16 },
        { x: 0.55, wd: 0.07, a: 0.11 },
        { x: 0.24, wd: 0.09, a: 0.09 },
      ];
      for (const sh of shafts) {
        const x0 = sh.x * w;
        const x1 = x0 + sh.wd * w;
        const slant = 0.38 * bands.farSidewalkTop;
        const g = c.createLinearGradient(x0, 0, x0 - slant, bands.farSidewalkTop);
        const col = night ? '170,200,255' : '255,232,170';
        g.addColorStop(0, `rgba(${col},${night ? sh.a * 0.7 : sh.a})`);
        g.addColorStop(1, `rgba(${col},0)`);
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(x0, 0);
        c.lineTo(x1, 0);
        c.lineTo(x1 - slant, bands.farSidewalkTop);
        c.lineTo(x0 - slant, bands.farSidewalkTop);
        c.closePath();
        c.fill();
      }
    }

    // 3. top darkening (like a cinema frame) + vignette
    const tg = c.createLinearGradient(0, 0, 0, h * 0.2);
    tg.addColorStop(0, 'rgba(8,8,12,0.34)');
    tg.addColorStop(1, 'rgba(8,8,12,0)');
    c.fillStyle = tg;
    c.fillRect(0, 0, w, h * 0.2);
    const vg = c.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.32, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
    vg.addColorStop(0, 'rgba(8,8,12,0)');
    vg.addColorStop(1, night ? 'rgba(4,4,10,0.55)' : 'rgba(8,8,12,0.4)');
    c.fillStyle = vg;
    c.fillRect(0, 0, w, h);
    this.cine = cv;
  }

  /** Cinematic film layer; call after the foreground world and before HUD-like overlays. */
  drawCinematic(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    if (!this.cine) return;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.cine, 0, 0, w, h);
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

  /**
   * Draws all layers BEHIND the bull/bear/obstacles:
   * sky -> clouds -> far skyline -> huge buildings -> far sidewalk + far props -> narrow road lane.
   */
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
    if (!this.sky || !this.far || !this.near || !this.farProps || !this.road || !this.clouds) return;

    const b = this.bands;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    ctx.fillStyle = p.skyBot;
    ctx.fillRect(-16, -16, w + 32, b.roadTop + 20);
    ctx.drawImage(this.sky, 0, 0, w, b.roadTop + 2);
    ctx.globalAlpha = 1;

    this.strip(ctx, this.clouds, scroll * 0.025 + timeSec * 4.5, w, b.farSidewalkTop * 0.44, dpr, false);
    this.strip(ctx, this.far, scroll * 0.16, w, b.farSidewalkTop + 2, dpr, false);
    this.strip(ctx, this.near, scroll * 0.46, w, b.farSidewalkTop + 1, dpr, true);
    this.strip(ctx, this.farProps, scroll * 0.82, w, b.roadTop + 1, dpr, true);
    this.strip(ctx, this.road, scroll, w, b.roadBottom, dpr, true);
  }

  /**
   * Draws all layers IN FRONT of the bull/bear/obstacles:
   * wide near sidewalk (stone slabs + curb, 1.08x) -> dark controls apron -> thin foreground props (1.24x).
   */
  drawForeground(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    scroll: number,
    dpr: number,
  ): void {
    const p = PALETTES[this.env];
    if (!this.nearSidewalk || !this.fgProps) return;
    const b = this.bands;

    // 1. Wide near sidewalk of stone slabs in front of the road
    this.strip(ctx, this.nearSidewalk, scroll * 1.08, w, b.nearSidewalkBottom, dpr, true);

    // 2. Clean grounded dark controls deck apron below near sidewalk
    if (b.apronTop < h + 20) {
      ctx.fillStyle = p.apronBg;
      ctx.fillRect(-20, b.apronTop - 1, w + 40, h - b.apronTop + 28);
      // Subtle top bronze hairline separating sidewalk drop-edge from dark controls deck
      ctx.fillStyle = 'rgba(201,123,26,0.32)';
      ctx.fillRect(-20, b.apronTop, w + 40, 1.5);
    }

    // 3. Thin foreground props anchored on the near sidewalk (just behind the curb edge)
    //    moving faster (1.24x) so lamp posts, sign poles & bollards sweep IN FRONT of the bull!
    const fgBaseY = Math.round(b.roadBottom + Math.min(26, b.nearSidewalkH * 0.28));
    this.strip(ctx, this.fgProps, scroll * 1.24, w, fgBaseY, dpr, true);
  }

  /** Screen-space weather (rain + lightning on storm/mud; warm drifting dust haze on dust). Call after foreground. */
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
 * (used on the Start screen Location Picker cards & Share Card fallback).
 */
export function drawEnvPreview(canvas: HTMLCanvasElement, env: EnvName): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const p = PALETTES[env];
  const roadTop = Math.round(h * 0.64);
  const roadH = Math.max(10, Math.round(h * 0.14));
  const roadBot = roadTop + roadH;

  // Sky
  const sg = ctx.createLinearGradient(0, 0, 0, roadTop);
  sg.addColorStop(0, p.skyTop);
  sg.addColorStop(0.6, p.skyMid);
  sg.addColorStop(1, p.skyBot);
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, w, roadTop);

  if (p.sun) {
    ctx.fillStyle = p.sun.core;
    ctx.beginPath();
    ctx.arc(w * p.sun.x, roadTop * p.sun.y + 6, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  if (p.moon) {
    ctx.fillStyle = '#F2F5FF';
    ctx.beginPath();
    ctx.arc(w * 0.8, 14, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }

  if (env === 'dust') {
    ctx.fillStyle = p.farFillA;
    ctx.fillRect(0, roadTop - 16, w, 16);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    const boxes = [
      { x: 6, w: 38, h: 26, c: p.brickFront },
      { x: 54, w: 42, h: 22, c: p.slateFront },
      { x: 106, w: 46, h: 28, c: p.sandFront },
    ];
    for (const b of boxes) {
      ctx.fillStyle = b.c;
      ctx.fillRect(b.x, roadTop - b.h, b.w, b.h);
      ctx.strokeRect(b.x, roadTop - b.h, b.w, b.h);
    }
    ctx.fillStyle = p.roadTop;
    ctx.fillRect(0, roadTop, w, roadH);
    ctx.fillStyle = p.sidewalkNearTop;
    ctx.fillRect(0, roadBot, w, h - roadBot);
  } else {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    const cols = [
      { x: 4, w: 34, c: p.sandFront, s: p.sandSide },
      { x: 46, w: 38, c: p.slateFront, s: p.slateSide },
      { x: 92, w: 34, c: p.brickFront, s: p.brickSide },
      { x: 132, w: 30, c: p.limeFront, s: p.limeSide },
    ];
    for (const b of cols) {
      ctx.fillStyle = b.c;
      ctx.fillRect(b.x, -2, b.w, roadTop);
      ctx.strokeRect(b.x, -2, b.w, roadTop);
      ctx.fillStyle = b.s;
      ctx.fillRect(b.x + b.w, 2, 5, roadTop - 4);
      for (let r = 0; r < 3; r++) {
        for (let k = 0; k < 2; k++) {
          ctx.fillStyle = (r + k) % 3 === 0 ? p.winLit : p.winOff;
          ctx.fillRect(b.x + 5 + k * 12, 6 + r * 12, 8, 8);
        }
      }
    }
    // Far sidewalk, narrow road, wide near sidewalk
    ctx.fillStyle = p.sidewalk;
    ctx.fillRect(0, roadTop - 4, w, 4);
    ctx.fillStyle = p.roadTop;
    ctx.fillRect(0, roadTop, w, roadH);
    if (env === 'mud') {
      ctx.fillStyle = 'rgba(25,14,7,0.45)';
      ctx.fillRect(0, roadTop + 4, w, 2.5);
    } else {
      ctx.fillStyle = p.dash;
      for (let x = 8; x < w; x += 24) ctx.fillRect(x, roadTop + roadH * 0.45, 12, 2);
    }
    ctx.fillStyle = p.sidewalkNearTop;
    ctx.fillRect(0, roadBot, w, h - roadBot);
    ctx.fillStyle = p.curb;
    ctx.fillRect(0, roadBot, w, 2);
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
