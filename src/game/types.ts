export type AssetTier = 'fhd' | 'hd' | 'sd';

export type ClipMode = 'loop' | 'once' | 'pingpong';

export type ClipKey =
  | 'run'
  | 'jump'
  | 'duck'
  | 'stumble'
  | 'swipe'
  | 'caught'
  | 'caught-hold'
  | 'bear-run';

export interface ClipDef {
  file: string;
  frames: number;
  cols: number;
  fw: number;
  fh: number;
  fps: number;
  loop: boolean;
  mode: ClipMode;
  anchor: [number, number];
  bottoms?: number[];
  pxScale: number;
  hasBear?: boolean;
  next?: {
    clip: ClipKey;
    frame: number;
  };
  suggestedBearScale?: number;
  swipeStart?: { bearFrame: number; bearOffsetX_worldUnits: number };
}

export interface ClipsManifest {
  run: ClipDef;
  jump: ClipDef;
  duck: ClipDef;
  stumble: ClipDef;
  swipe: ClipDef;
  caught: ClipDef;
  'caught-hold': ClipDef;
  'bear-run': ClipDef;
  _note?: string;
}

export type RunnerState =
  | 'RUN'
  | 'JUMP'
  | 'DUCK'
  | 'STUMBLE'
  | 'SWIPE'
  | 'CAUGHT'
  | 'CAUGHT_HOLD';

export type TestBoxHeight = 'low' | 'high';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DustParticle {
  active: boolean;
  kind: 'burst' | 'hoof' | 'grit' | 'mud' | 'splash';
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  radius: number;
  age: number;
  maxAge: number;
}

export interface SpeedStreak {
  x: number;
  prevX: number;
  yFrac: number;
  length: number;
  speedMult: number;
}

export interface TestBox {
  active: boolean;
  kind: TestBoxHeight;
  x: number;
  prevX: number;
  y: number;
  w: number;
  h: number;
}

export interface SimConfig {
  bullHFrac: number;
  yGroundFrac: number;
  jumpRate: number;
  bearScale: number;
  baseScrollSpeedPx: number;
  hitGapCost: number;
}

export interface PerfGateState {
  status: 'measuring' | 'pass' | 'fail';
  elapsedRunSec: number;
  avgFps: number;
  low1Fps: number;
  fallbackApplied: string | null;
  message: string;
}

export interface PerfSnapshot {
  currentFps: number;
  avgFps: number;
  low1Fps: number;
  frameTimeMs: number;
  dpr: number;
  tier: AssetTier;
  tierReason: string;
  residentMB: number;
  residentClipCount: number;
  gate: PerfGateState;
}
