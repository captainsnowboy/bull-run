import {
  createObstaclePool,
  createDirector,
  resetObstacles,
  spawnIfDue,
  moveObstacles,
  obstacleRect,
  type Obstacle,
  type Director,
  type Rect as ObsRect,
} from './obstacles';
import type {
  ClipDef,
  ClipKey,
  ClipsManifest,
  DustParticle,
  Rect,
  RunnerState,
  SimConfig,
  SpeedStreak,
  TestBox,
  TestBoxHeight,
} from './types';

/**
 * Pure Step 1C simulation module.
 * Zero DOM, zero Canvas, zero React, zero per-frame allocations.
 */

export const FIXED_DT = 1 / 60;
export const MAX_ACCUM_DT = 0.1;
export const MAX_SUBSTEPS = 5;

export const DEFAULT_SIM_CONFIG: SimConfig = {
  bullHFrac: 0.33,
  yGroundFrac: 0.84,
  jumpRate: 1.4,
  bearScale: 1.0, // bear-run is built at the same world scale as every bull clip
  baseScrollSpeedPx: 1216,
  hitGapCost: 0.3,
};

// Timing constants (Step 1 + 1B + 1C)
const DUCK_SQUASH_SEC = 0.07; // 70 ms squash on duck entry
const STUMBLE_HIT_STOP_SEC = 0.06; // Step 1C: 60 ms hit-stop on frame 0
const STUMBLE_DURATION_SEC = 1.3; // Step 1C: stumble stretched to ~1.3 s
const STUMBLE_SPEED_MULT = 0.55;
const STUMBLE_HOLD_SEC = 0.9;
const STUMBLE_RECOVER_SEC = 1.2;
const STUMBLE_SHAKE_SEC = 0.16;
const STUMBLE_SHAKE_AMP_PX = 8;
const STUMBLE_WHITE_FLASH_SEC = 0.1;
const STUMBLE_SQUASH_SEC = 0.12;
const STUMBLE_SQUASH_Y = 0.94;
const STUMBLE_NUDGE_FRAC = 0.05;
const STUMBLE_NUDGE_RECOVER_SEC = 1.2;
const STUMBLE_INVULN_SEC = 1.0;

// Step 1C: Claw swipe rule
const CLAW_TRIGGER_GAP = 0.3;
const CLAW_COOLDOWN_SEC = 4.0;
const CLAW_IMPACT_FRAME = 9;
const CLAW_GAP_COST = 0.1;
const CLAW_SPEED_MULT = 0.8;
const CLAW_SPEED_DIP_SEC = 0.5;
const CLAW_SHAKE_SEC = 0.16;
const CLAW_SHAKE_AMP_PX = 6;
const RED_VIGNETTE_SEC = 0.32;

// Step 1C: Caught -> Caught-hold rule
const CAUGHT_HIT_STOP_SEC = 0.06;
const CAUGHT_SHAKE_SEC = 0.15;
const CAUGHT_SHAKE_AMP_PX = 6;
const CAUGHT_SCROLL_EASE_SEC = 0.4;
const CAUGHT_RESTART_TAP_DELAY_SEC = 0.6;

// Chase & running feel
const GAP_RECOVERY_PER_SEC = 0.04;
const RESTART_SLIDE_IN_SEC = 0.5;
const CAMERA_BOB_AMP_PX = 2;
const HOOF_STRIKE_THRESHOLD_WORLD = 3;
const HOOF_PUFF_LIFE_SEC = 0.4;

// Bull framing bounds (portrait-safe width cap + orientation anchor X)
const BULL_MAX_W_FRAC = 0.52;
const PORTRAIT_ANCHOR_X_FRAC = 0.42;
const LANDSCAPE_ANCHOR_X_FRAC = 0.3;

// Hitbox & test-box proportions relative to run clip world dimensions
const HITBOX_WIDTH_FRAC = 0.55;
const HITBOX_RUN_HEIGHT_FRAC = 0.86;
const HITBOX_DUCK_HEIGHT_RATIO = 0.6;

// Test box sizes in run-clip world units (scaled by worldScale)
const LOW_BOX_W_WORLD = 30;
const LOW_BOX_H_WORLD = 44;
const HIGH_BOX_W_WORLD = 58;
const HIGH_BOX_BOTTOM_RATIO = 0.68;
const HIGH_BOX_TOP_RATIO = 0.94;

const DUST_POOL_SIZE = 48;
const SPEED_STREAK_COUNT = 5;

export interface SimInput {
  jumpPressed: boolean;
  duckHeld: boolean;
  restartPressed: boolean;
}

export interface ClipReadyFlags {
  stumble: boolean;
  swipe: boolean;
  caught: boolean;
  caughtHold: boolean;
}

export interface SimStepEvents {
  vibrateMs: number;
}

export interface SimulationState {
  clips: ClipsManifest;
  config: SimConfig;
  viewportW: number;
  viewportH: number;

  // Derived in tier-independent world units from clips.json
  runMaxBottomWorld: number;
  stumbleMaxBottomWorld: number;
  jumpMaxLiftWorld: number;

  state: RunnerState;
  activeClip: ClipKey;
  clipTime: number;
  frameIndex: number;

  // Step 1B / 1C: Chase gap (0 = caught, 1 = bear off screen)
  gap: number;
  prevGap: number;
  hitsLanded: number;
  bearRunClipTime: number;
  bearRunFrameIndex: number;

  // Stumble reaction
  stumbleElapsed: number;
  stumbleClipStarted: boolean;
  speedMultiplier: number;
  stumbleHitStopTimer: number;
  stumbleHoldTimer: number;
  stumbleRecoverTimer: number;
  stumbleSquashTimer: number;
  prevStumbleSquashTimer: number;
  whiteFlashTimer: number;
  prevWhiteFlashTimer: number;
  nudgeTimer: number;
  prevNudgeTimer: number;
  invulnTimer: number;

  // Step 1C: Claw swipe reaction
  clawCooldownTimer: number;
  swipeImpactFired: boolean;
  swipeSpeedDipTimer: number;
  redVignetteTimer: number;
  prevRedVignetteTimer: number;

  // Step 1C: Caught -> Caught-hold
  caughtHitStopTimer: number;
  caughtScrollTimer: number;
  caughtStartSpeed: number;
  caughtClipStarted: boolean;
  caughtHoldElapsed: number;

  // Restart slide-in from left
  slideInTimer: number;
  prevSlideInTimer: number;

  // Hoof-strike dust detector & camera bob
  wasAboveStrike: boolean;
  nextHoofFront: boolean;
  cameraBobY: number;
  prevCameraBobY: number;

  // Duck entry squash
  duckSquashTimer: number;
  prevDuckSquashTimer: number;
  debugForcedDuck: boolean;

  // Camera shake
  shakeTimer: number;
  shakeDuration: number;
  shakeAmp: number;
  shakeSeed: number;

  // Street scrolling
  scrollSpeed: number;
  scrollDistance: number;
  prevScrollDistance: number;

  // Reusable structs & pools (zero allocations per frame)
  hitbox: Rect;
  testBox: TestBox;
  obstacles: Obstacle[];
  director: Director;
  /** run pace 0..1+ multiplier (slow start, accelerating) */
  pace: number;
  surface: 'tar' | 'wet' | 'mud';
  obstacleRect: ObsRect;
  dustPool: DustParticle[];
  dustNextIdx: number;
  speedStreaks: SpeedStreak[];

  rngState: number;
}

export function clipPxScale(clip: ClipDef): number {
  return clip.pxScale && clip.pxScale > 0 ? clip.pxScale : 1;
}

export function clipWorldW(clip: ClipDef): number {
  return clip.fw / clipPxScale(clip);
}

export function clipWorldH(clip: ClipDef): number {
  return clip.fh / clipPxScale(clip);
}

/**
 * Lift above the ground in tier-independent world pixels: (anchor.y - bottoms[i]) / pxScale.
 */
export function liftAtWorld(clip: ClipDef, frameIndex: number): number {
  const bottoms = clip.bottoms;
  if (!bottoms || bottoms.length === 0) {
    return 0;
  }
  const idx =
    frameIndex < 0 ? 0 : frameIndex >= bottoms.length ? bottoms.length - 1 : frameIndex;
  const lift = (clip.anchor[1] - bottoms[idx]) / clipPxScale(clip);
  return lift > 0 ? lift : 0;
}

/**
 * Exported scaled lift in screen CSS pixels for gameplay collision & telemetry.
 */
export function liftAtScaled(
  clip: ClipDef,
  frameIndex: number,
  worldScale: number,
): number {
  return liftAtWorld(clip, frameIndex) * worldScale;
}

function computeWorldScale(
  clips: ClipsManifest,
  viewportW: number,
  viewportH: number,
  bullHFrac: number,
): number {
  const scaleByHeight = (bullHFrac * viewportH) / clipWorldH(clips.run);
  const scaleByWidth = (BULL_MAX_W_FRAC * viewportW) / clipWorldW(clips.run);
  return Math.min(scaleByHeight, scaleByWidth);
}

export function getDrawScale(sim: SimulationState): number {
  return computeWorldScale(
    sim.clips,
    sim.viewportW,
    sim.viewportH,
    sim.config.bullHFrac,
  );
}

export function getRunDrawWidthCss(sim: SimulationState): number {
  return clipWorldW(sim.clips.run) * getDrawScale(sim);
}

export function getGroundY(sim: SimulationState): number {
  return sim.config.yGroundFrac * sim.viewportH;
}

export function getAnchorX(sim: SimulationState): number {
  const isPortrait = sim.viewportH > sim.viewportW;
  const xFrac = isPortrait ? PORTRAIT_ANCHOR_X_FRAC : LANDSCAPE_ANCHOR_X_FRAC;
  return xFrac * sim.viewportW;
}

/**
 * Effective bull screen anchor X including stumble nudge-back and restart slide-in.
 */
export function getBullAnchorX(sim: SimulationState, alpha = 1): number {
  const baseX = getAnchorX(sim);

  const nudgeT = sim.prevNudgeTimer + (sim.nudgeTimer - sim.prevNudgeTimer) * alpha;
  let nudgeOffset = 0;
  if (nudgeT > 0) {
    const k = nudgeT / STUMBLE_NUDGE_RECOVER_SEC;
    nudgeOffset = -STUMBLE_NUDGE_FRAC * sim.viewportW * (k * k);
  }

  const slideT = sim.prevSlideInTimer + (sim.slideInTimer - sim.prevSlideInTimer) * alpha;
  let slideOffset = 0;
  if (slideT > 0) {
    const k = slideT / RESTART_SLIDE_IN_SEC;
    const bullW = clipWorldW(sim.clips.run) * getDrawScale(sim);
    const startOff = -(baseX + bullW * 0.65);
    slideOffset = startOff * (k * k * k);
  }

  return baseX + nudgeOffset + slideOffset;
}

/**
 * Chasing bear anchor X along the ground line:
 * x = bullAnchorX - bullWidthPx * 0.5 - (gap * bullWidthPx * 1.5)
 */
export function getBearChaseX(sim: SimulationState, alpha = 1): number {
  const bullAnchorX = getBullAnchorX(sim, alpha);
  const ws = getDrawScale(sim);
  const bullWidthPx = clipWorldW(sim.clips.run) * ws;
  const interpGap = sim.prevGap + (sim.gap - sim.prevGap) * alpha;
  // The bear sits at the swipe start offset once inside claw range (gap <= 0.30),
  // so the hand-off to the swipe clip has no position pop.
  const swipeOff = (sim.clips['bear-run'].swipeStart?.bearOffsetX_worldUnits ?? -188) * ws;
  const extra = Math.max(0, interpGap - CLAW_TRIGGER_GAP);
  return bullAnchorX + swipeOff - extra * bullWidthPx * 1.5;
}

/**
 * Bear world scale: bear-run is rendered at the same world scale as the bull clips.
 */
export function getBearWorldScale(sim: SimulationState): number {
  return getDrawScale(sim) * sim.config.bearScale;
}

/**
 * Pingpong frame index helper: 0..N-1..1..0 smoothly.
 */
export function pingPongFrameIndex(frames: number, step: number): number {
  if (frames <= 1) return 0;
  const cycle = 2 * (frames - 1);
  const pos = ((step % cycle) + cycle) % cycle;
  return pos < frames ? pos : cycle - pos;
}

/**
 * Time in seconds until the active test box reaches the bull's hitbox right edge.
 */
export function getTimeToTestBoxSec(sim: SimulationState): number {
  if (!sim.testBox.active || sim.scrollSpeed <= 1) {
    return Infinity;
  }
  const dist = sim.testBox.x - (sim.hitbox.x + sim.hitbox.w);
  if (dist < 0) return 0;
  return dist / sim.scrollSpeed;
}

function nextRand(sim: SimulationState): number {
  let x = sim.rngState | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  sim.rngState = x === 0 ? 0x6d2b79f5 : x;
  return (sim.rngState >>> 0) / 4294967296;
}

function computeMaxBottomWorld(clip: ClipDef): number {
  const px = clipPxScale(clip);
  if (!clip.bottoms || clip.bottoms.length === 0) return clip.anchor[1] / px;
  let maxB = clip.bottoms[0];
  for (let i = 1; i < clip.bottoms.length; i++) {
    if (clip.bottoms[i] > maxB) maxB = clip.bottoms[i];
  }
  return maxB / px;
}

function computeMaxLiftWorld(clip: ClipDef): number {
  const px = clipPxScale(clip);
  if (!clip.bottoms || clip.bottoms.length === 0) return 1;
  let maxL = 1;
  for (let i = 0; i < clip.bottoms.length; i++) {
    const l = (clip.anchor[1] - clip.bottoms[i]) / px;
    if (l > maxL) maxL = l;
  }
  return maxL;
}

export function createSimulation(
  clips: ClipsManifest,
  viewportW: number,
  viewportH: number,
  initialConfig?: Partial<SimConfig>,
): SimulationState {
  const vw = Math.max(1, viewportW);
  const vh = Math.max(1, viewportH);

  const dustPool: DustParticle[] = [];
  for (let i = 0; i < DUST_POOL_SIZE; i++) {
    dustPool.push({
      active: false,
      kind: 'burst',
      x: 0,
      y: 0,
      prevX: 0,
      prevY: 0,
      vx: 0,
      vy: 0,
      radius: 0,
      age: 0,
      maxAge: 0.4,
    });
  }

  const streakYFracs = [0.22, 0.36, 0.51, 0.64, 0.74];
  const streakLengths = [72, 118, 86, 134, 96];
  const streakMults = [1.45, 1.8, 1.55, 1.95, 1.65];
  const speedStreaks: SpeedStreak[] = [];
  for (let i = 0; i < SPEED_STREAK_COUNT; i++) {
    const startX = ((i + 0.35) / SPEED_STREAK_COUNT) * (vw + 240);
    speedStreaks.push({
      x: startX,
      prevX: startX,
      yFrac: streakYFracs[i],
      length: streakLengths[i],
      speedMult: streakMults[i],
    });
  }

  const suggestedBear = DEFAULT_SIM_CONFIG.bearScale;
  const config: SimConfig = {
    ...DEFAULT_SIM_CONFIG,
    bearScale: suggestedBear,
    ...initialConfig,
  };

  const sim: SimulationState = {
    clips,
    config,
    viewportW: vw,
    viewportH: vh,

    runMaxBottomWorld: computeMaxBottomWorld(clips.run),
    stumbleMaxBottomWorld: computeMaxBottomWorld(clips.stumble),
    jumpMaxLiftWorld: computeMaxLiftWorld(clips.jump),

    state: 'RUN',
    activeClip: 'run',
    clipTime: 0,
    frameIndex: 0,

    gap: 1.0,
    prevGap: 1.0,
    hitsLanded: 0,
    bearRunClipTime: 0,
    bearRunFrameIndex: 0,

    stumbleElapsed: 0,
    stumbleClipStarted: false,
    speedMultiplier: 1.0,
    stumbleHitStopTimer: 0,
    stumbleHoldTimer: 0,
    stumbleRecoverTimer: 0,
    stumbleSquashTimer: 0,
    prevStumbleSquashTimer: 0,
    whiteFlashTimer: 0,
    prevWhiteFlashTimer: 0,
    nudgeTimer: 0,
    prevNudgeTimer: 0,
    invulnTimer: 0,

    clawCooldownTimer: 0,
    swipeImpactFired: false,
    swipeSpeedDipTimer: 0,
    redVignetteTimer: 0,
    prevRedVignetteTimer: 0,

    caughtHitStopTimer: 0,
    caughtScrollTimer: 0,
    caughtStartSpeed: config.baseScrollSpeedPx,
    caughtClipStarted: false,
    caughtHoldElapsed: 0,

    slideInTimer: 0,
    prevSlideInTimer: 0,

    wasAboveStrike: true,
    nextHoofFront: true,
    cameraBobY: 0,
    prevCameraBobY: 0,

    duckSquashTimer: 0,
    prevDuckSquashTimer: 0,
    debugForcedDuck: false,

    shakeTimer: 0,
    shakeDuration: CAUGHT_SHAKE_SEC,
    shakeAmp: CAUGHT_SHAKE_AMP_PX,
    shakeSeed: 0,

    scrollSpeed: getTargetScrollSpeed(clips, vw, vh, config, 1.0),
    scrollDistance: 0,
    prevScrollDistance: 0,

    hitbox: { x: 0, y: 0, w: 0, h: 0 },
    testBox: {
      active: false,
      kind: 'low',
      x: 0,
      prevX: 0,
      y: 0,
      w: 0,
      h: 0,
    },
    obstacles: createObstaclePool(),
    director: createDirector(),
    pace: 1,
    surface: 'tar',
    obstacleRect: { x: 0, y: 0, w: 0, h: 0 },
    dustPool,
    dustNextIdx: 0,
    speedStreaks,
    rngState: 0x1337c0de,
  };

  updateHitbox(sim);
  return sim;
}

export function replaceClipsManifest(
  sim: SimulationState,
  newClips: ClipsManifest,
): void {
  sim.clips = newClips;
  sim.runMaxBottomWorld = computeMaxBottomWorld(newClips.run);
  sim.stumbleMaxBottomWorld = computeMaxBottomWorld(newClips.stumble);
  sim.jumpMaxLiftWorld = computeMaxLiftWorld(newClips.jump);
  updateHitbox(sim);
  if (sim.testBox.active) {
    recomputeTestBoxVertical(sim);
  }
}

function getTargetScrollSpeed(
  clips: ClipsManifest,
  viewportW: number,
  viewportH: number,
  config: SimConfig,
  speedMultiplier: number,
): number {
  const worldScale = computeWorldScale(clips, viewportW, viewportH, config.bullHFrac);
  return config.baseScrollSpeedPx * worldScale * speedMultiplier;
}

export function resizeSimulation(
  sim: SimulationState,
  viewportW: number,
  viewportH: number,
): void {
  sim.viewportW = Math.max(1, viewportW);
  sim.viewportH = Math.max(1, viewportH);

  if (sim.state !== 'CAUGHT' && sim.state !== 'CAUGHT_HOLD') {
    sim.scrollSpeed = getTargetScrollSpeed(
      sim.clips,
      sim.viewportW,
      sim.viewportH,
      sim.config,
      sim.speedMultiplier,
    );
  }

  if (sim.testBox.active) {
    recomputeTestBoxVertical(sim);
  }
  updateHitbox(sim);
}

function allocDustParticle(sim: SimulationState): DustParticle {
  for (let i = 0; i < sim.dustPool.length; i++) {
    const idx = (sim.dustNextIdx + i) % sim.dustPool.length;
    if (!sim.dustPool[idx].active) {
      sim.dustNextIdx = (idx + 1) % sim.dustPool.length;
      return sim.dustPool[idx];
    }
  }
  const p = sim.dustPool[sim.dustNextIdx];
  sim.dustNextIdx = (sim.dustNextIdx + 1) % sim.dustPool.length;
  return p;
}

function spawnDustBurst(sim: SimulationState, originX: number, originY: number): void {
  const worldScale = getDrawScale(sim);
  const surf = sim.surface;
  // tar: a few grit sparks, no dust cloud. wet: splashes. mud: heavy clods.
  const count = surf === 'tar' ? 7 : surf === 'wet' ? 14 : 16;
  for (let i = 0; i < count; i++) {
    const p = allocDustParticle(sim);
    const angle = Math.PI + (nextRand(sim) - 0.5) * Math.PI * 0.95;
    const speed = (surf === 'tar' ? 120 + nextRand(sim) * 200 : 90 + nextRand(sim) * 260) * worldScale;
    p.active = true;
    p.kind = surf === 'tar' ? 'grit' : surf === 'wet' ? 'splash' : 'mud';
    p.x = originX + (nextRand(sim) - 0.5) * 44 * worldScale;
    p.y = originY - nextRand(sim) * 10 * worldScale;
    p.prevX = p.x;
    p.prevY = p.y;
    p.vx = Math.cos(angle) * speed - 60 * worldScale;
    p.vy = -Math.abs(Math.sin(angle) * speed) - 40 * worldScale;
    p.radius = (surf === 'tar' ? 1.8 + nextRand(sim) * 2.2 : surf === 'wet' ? 2.5 + nextRand(sim) * 3 : 5 + nextRand(sim) * 7) * worldScale;
    p.age = 0;
    p.maxAge = surf === 'tar' ? 0.25 + nextRand(sim) * 0.2 : 0.4 + nextRand(sim) * 0.35;
  }
}

function spawnHoofDustPuff(sim: SimulationState, isFrontHoof: boolean): void {
  const surf = sim.surface;
  if (surf === 'tar') return; // hard road: no dust under the hooves
  const worldScale = getDrawScale(sim);
  const bullW = clipWorldW(sim.clips.run) * worldScale;
  const anchorX = getBullAnchorX(sim, 1);
  const yGround = getGroundY(sim);
  const hoofX = anchorX + (isFrontHoof ? 0.2 : -0.2) * bullW;
  const n = surf === 'mud' ? 3 : 2;

  for (let i = 0; i < n; i++) {
    const p = allocDustParticle(sim);
    p.active = true;
    p.kind = surf === 'mud' ? 'mud' : 'splash';
    p.x = hoofX + (nextRand(sim) - 0.5) * 14 * worldScale;
    p.y = yGround - (1 + nextRand(sim) * 5) * worldScale;
    p.prevX = p.x;
    p.prevY = p.y;
    p.vx = -(sim.scrollSpeed * 0.7 + (40 + nextRand(sim) * 120) * worldScale);
    p.vy = -(110 + nextRand(sim) * (surf === 'mud' ? 260 : 150)) * worldScale;
    p.radius = (surf === 'mud' ? 3.5 + nextRand(sim) * 4.5 : 2 + nextRand(sim) * 2.5) * worldScale;
    p.age = 0;
    p.maxAge = 0.45 + nextRand(sim) * 0.25;
  }
}

function checkHoofStrike(
  sim: SimulationState,
  clip: ClipDef,
  maxBottomWorld: number,
): void {
  const bottoms = clip.bottoms;
  if (!bottoms || bottoms.length === 0) return;
  const idx =
    sim.frameIndex < 0
      ? 0
      : sim.frameIndex >= bottoms.length
        ? bottoms.length - 1
        : sim.frameIndex;
  const bWorld = bottoms[idx] / clipPxScale(clip);
  if (bWorld < maxBottomWorld - HOOF_STRIKE_THRESHOLD_WORLD) {
    sim.wasAboveStrike = true;
  } else if (sim.wasAboveStrike) {
    sim.wasAboveStrike = false;
    spawnHoofDustPuff(sim, sim.nextHoofFront);
    sim.nextHoofFront = !sim.nextHoofFront;
  }
}

export function setGap(sim: SimulationState, value: number): void {
  const clamped = value < 0 ? 0 : value > 1 ? 1 : value;
  sim.gap = clamped;
  sim.prevGap = clamped;
}

export function enterRun(sim: SimulationState, startFrame = 0): void {
  sim.state = 'RUN';
  sim.activeClip = 'run';
  sim.frameIndex = startFrame;
  sim.clipTime = startFrame / sim.clips.run.fps;
  sim.duckSquashTimer = 0;
  sim.prevDuckSquashTimer = 0;
  sim.debugForcedDuck = false;
  sim.wasAboveStrike = true;
  sim.scrollSpeed = getTargetScrollSpeed(
    sim.clips,
    sim.viewportW,
    sim.viewportH,
    sim.config,
    sim.speedMultiplier,
  );
  updateHitbox(sim);
}

export function enterJump(sim: SimulationState): void {
  if (
    sim.state === 'JUMP' ||
    sim.state === 'STUMBLE' ||
    sim.state === 'SWIPE' ||
    sim.state === 'CAUGHT' ||
    sim.state === 'CAUGHT_HOLD'
  ) {
    return;
  }
  sim.state = 'JUMP';
  sim.activeClip = 'jump';
  sim.clipTime = 0;
  sim.frameIndex = 0;
  sim.duckSquashTimer = 0;
  sim.prevDuckSquashTimer = 0;
  sim.debugForcedDuck = false;
  sim.scrollSpeed = getTargetScrollSpeed(
    sim.clips,
    sim.viewportW,
    sim.viewportH,
    sim.config,
    sim.speedMultiplier,
  );
  updateHitbox(sim);
}

export function enterDuck(sim: SimulationState, forcedByDebug = false): void {
  if (
    sim.state === 'STUMBLE' ||
    sim.state === 'SWIPE' ||
    sim.state === 'CAUGHT' ||
    sim.state === 'CAUGHT_HOLD'
  ) {
    return;
  }
  if (sim.state === 'DUCK') {
    if (forcedByDebug) sim.debugForcedDuck = true;
    return;
  }
  sim.state = 'DUCK';
  sim.activeClip = 'duck';
  sim.clipTime = 0;
  sim.frameIndex = 0;
  sim.duckSquashTimer = DUCK_SQUASH_SEC;
  sim.prevDuckSquashTimer = DUCK_SQUASH_SEC;
  sim.debugForcedDuck = forcedByDebug;
  sim.scrollSpeed = getTargetScrollSpeed(
    sim.clips,
    sim.viewportW,
    sim.viewportH,
    sim.config,
    sim.speedMultiplier,
  );
  updateHitbox(sim);
}

/**
 * Step 1C: Obstacle hit -> STUMBLE reaction (non-fatal unless gap reaches 0).
 */
export function triggerStumble(
  sim: SimulationState,
  stumbleClipReady: boolean,
  bypassInvuln = false,
  caughtClipReady = true,
): void {
  if (sim.state === 'CAUGHT' || sim.state === 'CAUGHT_HOLD') {
    return;
  }
  if (!bypassInvuln && sim.invulnTimer > 0) {
    return;
  }

  sim.hitsLanded++;
  sim.gap = Math.max(0, sim.gap - sim.config.hitGapCost);

  if (sim.gap <= 0.0001) {
    sim.gap = 0;
    enterCaught(sim, caughtClipReady);
    return;
  }

  sim.state = 'STUMBLE';
  sim.stumbleElapsed = 0;
  sim.duckSquashTimer = 0;
  sim.prevDuckSquashTimer = 0;
  sim.debugForcedDuck = false;
  sim.wasAboveStrike = true;

  if (stumbleClipReady) {
    sim.activeClip = 'stumble';
    sim.clipTime = 0;
    sim.frameIndex = 0;
    sim.stumbleClipStarted = true;
  } else {
    // Keep drawing run until stumble is ready (never decode during a hit)
    sim.activeClip = 'run';
    sim.stumbleClipStarted = false;
  }

  sim.speedMultiplier = STUMBLE_SPEED_MULT;
  sim.stumbleHitStopTimer = STUMBLE_HIT_STOP_SEC; // 60 ms on frame 0
  sim.stumbleHoldTimer = STUMBLE_HOLD_SEC;
  sim.stumbleRecoverTimer = STUMBLE_RECOVER_SEC;
  sim.stumbleSquashTimer = STUMBLE_SQUASH_SEC;
  sim.prevStumbleSquashTimer = STUMBLE_SQUASH_SEC;
  sim.whiteFlashTimer = STUMBLE_WHITE_FLASH_SEC;
  sim.prevWhiteFlashTimer = STUMBLE_WHITE_FLASH_SEC;
  sim.nudgeTimer = STUMBLE_NUDGE_RECOVER_SEC;
  sim.prevNudgeTimer = STUMBLE_NUDGE_RECOVER_SEC;
  sim.invulnTimer = STUMBLE_INVULN_SEC;

  sim.shakeTimer = STUMBLE_SHAKE_SEC;
  sim.shakeDuration = STUMBLE_SHAKE_SEC;
  sim.shakeAmp = STUMBLE_SHAKE_AMP_PX;

  sim.scrollSpeed = getTargetScrollSpeed(
    sim.clips,
    sim.viewportW,
    sim.viewportH,
    sim.config,
    sim.speedMultiplier,
  );

  spawnDustBurst(sim, getBullAnchorX(sim, 1), getGroundY(sim));
  updateHitbox(sim);
}

/**
 * Step 1C: Bear claw swipe reaction (hasBear clip, impact at frame 9).
 */
export function triggerSwipe(sim: SimulationState, swipeClipReady: boolean): boolean {
  if (!swipeClipReady) {
    return false;
  }
  if (sim.state === 'CAUGHT' || sim.state === 'CAUGHT_HOLD' || sim.state === 'SWIPE') {
    return false;
  }
  sim.state = 'SWIPE';
  sim.activeClip = 'swipe';
  sim.clipTime = 0;
  sim.frameIndex = 0;
  sim.swipeImpactFired = false;
  sim.clawCooldownTimer = CLAW_COOLDOWN_SEC;
  sim.duckSquashTimer = 0;
  sim.prevDuckSquashTimer = 0;
  sim.debugForcedDuck = false;
  updateHitbox(sim);
  return true;
}

/**
 * Step 1C: CAUGHT reaction when gap hits 0 -> plays caught once (~1.9 s) then caught-hold (pingpong).
 */
export function enterCaught(sim: SimulationState, caughtClipReady = true): void {
  sim.gap = 0;
  sim.prevGap = 0;
  sim.state = 'CAUGHT';
  sim.caughtClipStarted = caughtClipReady;
  sim.activeClip = caughtClipReady ? 'caught' : 'run';
  sim.clipTime = 0;
  sim.frameIndex = 0;

  sim.duckSquashTimer = 0;
  sim.prevDuckSquashTimer = 0;
  sim.stumbleHitStopTimer = 0;
  sim.stumbleHoldTimer = 0;
  sim.stumbleRecoverTimer = 0;
  sim.stumbleSquashTimer = 0;
  sim.prevStumbleSquashTimer = 0;
  sim.whiteFlashTimer = 0;
  sim.prevWhiteFlashTimer = 0;
  sim.swipeSpeedDipTimer = 0;
  sim.nudgeTimer = 0;
  sim.prevNudgeTimer = 0;
  sim.invulnTimer = 0;
  sim.slideInTimer = 0;
  sim.prevSlideInTimer = 0;
  sim.debugForcedDuck = false;
  sim.cameraBobY = 0;
  sim.prevCameraBobY = 0;

  sim.caughtHitStopTimer = CAUGHT_HIT_STOP_SEC;
  sim.caughtScrollTimer = 0;
  sim.caughtStartSpeed = Math.max(
    sim.scrollSpeed,
    getTargetScrollSpeed(sim.clips, sim.viewportW, sim.viewportH, sim.config, 1.0) * 0.5,
  );
  sim.caughtHoldElapsed = 0;

  sim.shakeTimer = CAUGHT_SHAKE_SEC;
  sim.shakeDuration = CAUGHT_SHAKE_SEC;
  sim.shakeAmp = CAUGHT_SHAKE_AMP_PX;

  spawnDustBurst(sim, getAnchorX(sim), getGroundY(sim));
  updateHitbox(sim);
}

function enterCaughtHold(sim: SimulationState, caughtHoldReady: boolean): void {
  sim.state = 'CAUGHT_HOLD';
  sim.scrollSpeed = 0;
  sim.cameraBobY = 0;
  sim.prevCameraBobY = 0;
  sim.caughtHoldElapsed = 0;
  if (caughtHoldReady) {
    sim.activeClip = 'caught-hold';
    sim.clipTime = 0;
    sim.frameIndex = 0;
  } else {
    // Stay on last caught frame until caught-hold resolves
    sim.activeClip = 'caught';
    sim.frameIndex = sim.clips.caught.frames - 1;
  }
  updateHitbox(sim);
}

/**
 * Restart returns to RUN with gap = 1 and slides the bull in from the left in 0.5 s.
 */
export function restartRun(sim: SimulationState): void {
  sim.testBox.active = false;
  resetObstacles(sim.obstacles, sim.director);
  sim.shakeTimer = 0;
  sim.gap = 1.0;
  sim.prevGap = 1.0;
  sim.hitsLanded = 0;
  sim.speedMultiplier = 1.0;
  sim.stumbleElapsed = 0;
  sim.stumbleClipStarted = false;
  sim.stumbleHitStopTimer = 0;
  sim.stumbleHoldTimer = 0;
  sim.stumbleRecoverTimer = 0;
  sim.stumbleSquashTimer = 0;
  sim.prevStumbleSquashTimer = 0;
  sim.whiteFlashTimer = 0;
  sim.prevWhiteFlashTimer = 0;
  sim.nudgeTimer = 0;
  sim.prevNudgeTimer = 0;
  sim.invulnTimer = 0;
  sim.clawCooldownTimer = 0;
  sim.swipeImpactFired = false;
  sim.swipeSpeedDipTimer = 0;
  sim.redVignetteTimer = 0;
  sim.prevRedVignetteTimer = 0;
  sim.caughtHitStopTimer = 0;
  sim.caughtHoldElapsed = 0;
  sim.cameraBobY = 0;
  sim.prevCameraBobY = 0;
  sim.slideInTimer = RESTART_SLIDE_IN_SEC;
  sim.prevSlideInTimer = RESTART_SLIDE_IN_SEC;

  for (let i = 0; i < sim.dustPool.length; i++) {
    sim.dustPool[i].active = false;
  }
  enterRun(sim, 0);
}

export function spawnTestBox(sim: SimulationState, kind: TestBoxHeight): void {
  if (sim.state === 'CAUGHT' || sim.state === 'CAUGHT_HOLD') {
    restartRun(sim);
  }
  sim.testBox.active = true;
  sim.testBox.kind = kind;
  recomputeTestBoxVertical(sim);
  const minSpawnX = getAnchorX(sim) + 760 * getDrawScale(sim);
  sim.testBox.x = Math.max(sim.viewportW + 32, minSpawnX);
  sim.testBox.prevX = sim.testBox.x;
}

function recomputeTestBoxVertical(sim: SimulationState): void {
  const worldScale = getDrawScale(sim);
  const yGround = getGroundY(sim);
  const runBodyH = clipWorldH(sim.clips.run) * HITBOX_RUN_HEIGHT_FRAC * worldScale;

  if (sim.testBox.kind === 'low') {
    sim.testBox.w = LOW_BOX_W_WORLD * worldScale;
    sim.testBox.h = LOW_BOX_H_WORLD * worldScale;
    sim.testBox.y = yGround - sim.testBox.h;
  } else {
    sim.testBox.w = HIGH_BOX_W_WORLD * worldScale;
    const bottomY = yGround - runBodyH * HIGH_BOX_BOTTOM_RATIO;
    const topY = yGround - runBodyH * HIGH_BOX_TOP_RATIO;
    sim.testBox.h = Math.max(18, bottomY - topY);
    sim.testBox.y = topY;
  }
}

export function updateHitbox(sim: SimulationState): void {
  const worldScale = getDrawScale(sim);
  const xA = getBullAnchorX(sim, 1);
  const yGround = getGroundY(sim);

  const w = clipWorldW(sim.clips.run) * HITBOX_WIDTH_FRAC * worldScale;
  const fullH = clipWorldH(sim.clips.run) * HITBOX_RUN_HEIGHT_FRAC * worldScale;

  let h = fullH;
  let bottomY = yGround;

  if (sim.state === 'DUCK') {
    h = fullH * HITBOX_DUCK_HEIGHT_RATIO;
    bottomY = yGround;
  } else if (sim.state === 'JUMP') {
    const liftPx = liftAtScaled(sim.clips.jump, sim.frameIndex, worldScale);
    h = fullH;
    bottomY = yGround - liftPx;
  }

  sim.hitbox.x = xA - w * 0.5;
  sim.hitbox.y = bottomY - h;
  sim.hitbox.w = w;
  sim.hitbox.h = h;
}

function rectsOverlap(a: Rect, b: TestBox): boolean {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

export function computeCameraOffset(
  sim: SimulationState,
  alpha: number,
  out: { x: number; y: number },
): void {
  let sx = 0;
  let sy = 0;
  if (sim.shakeTimer > 0 && sim.shakeDuration > 0) {
    const intensity = sim.shakeTimer / sim.shakeDuration;
    const amp = sim.shakeAmp * intensity;
    sx = Math.sin(sim.shakeSeed * 67.3) * amp;
    sy = Math.cos(sim.shakeSeed * 91.7) * amp;
  }
  const bobY = sim.prevCameraBobY + (sim.cameraBobY - sim.prevCameraBobY) * alpha;
  out.x = sx;
  out.y = sy + bobY;
}

export function computeBullSquash(
  sim: SimulationState,
  alpha: number,
  out: { sx: number; sy: number },
): void {
  let sx = 1;
  let sy = 1;

  if (sim.state === 'DUCK') {
    const t =
      sim.prevDuckSquashTimer + (sim.duckSquashTimer - sim.prevDuckSquashTimer) * alpha;
    if (t > 0) {
      const k = t / DUCK_SQUASH_SEC;
      const eased = k * k;
      sx *= 1 + 0.1 * eased;
      sy *= 1 - 0.14 * eased;
    }
  }

  const st =
    sim.prevStumbleSquashTimer +
    (sim.stumbleSquashTimer - sim.prevStumbleSquashTimer) * alpha;
  if (st > 0) {
    const k = st / STUMBLE_SQUASH_SEC;
    const eased = k * k;
    sx *= 1 + (1 - STUMBLE_SQUASH_Y) * 0.7 * eased;
    sy *= 1 - (1 - STUMBLE_SQUASH_Y) * eased;
  }

  out.sx = sx;
  out.sy = sy;
}

export function getWhiteFlashAlpha(sim: SimulationState, alpha: number): number {
  const t =
    sim.prevWhiteFlashTimer + (sim.whiteFlashTimer - sim.prevWhiteFlashTimer) * alpha;
  if (t <= 0) return 0;
  return Math.min(1, t / STUMBLE_WHITE_FLASH_SEC);
}

export function getRedVignetteAlpha(sim: SimulationState, alpha: number): number {
  const t =
    sim.prevRedVignetteTimer + (sim.redVignetteTimer - sim.prevRedVignetteTimer) * alpha;
  if (t <= 0) return 0;
  const k = t / RED_VIGNETTE_SEC;
  return Math.min(1, k * 0.85);
}

/**
 * Returns true if the current active clip already contains the bear (hide separate bear-run sheet).
 */
export function shouldHideSeparateBear(sim: SimulationState): boolean {
  const activeDef = sim.clips[sim.activeClip];
  if (activeDef?.hasBear) {
    return true;
  }
  return sim.state === 'CAUGHT' || sim.state === 'CAUGHT_HOLD';
}

/**
 * Advance simulation by one fixed timestep dt (1/60 s).
 */
export function stepSimulation(
  sim: SimulationState,
  input: SimInput,
  clipReady: ClipReadyFlags,
  eventsOut: SimStepEvents,
  dt: number = FIXED_DT,
): void {
  eventsOut.vibrateMs = 0;

  // Save previous values for interpolation
  sim.prevScrollDistance = sim.scrollDistance;
  sim.prevDuckSquashTimer = sim.duckSquashTimer;
  sim.prevStumbleSquashTimer = sim.stumbleSquashTimer;
  sim.prevWhiteFlashTimer = sim.whiteFlashTimer;
  sim.prevRedVignetteTimer = sim.redVignetteTimer;
  sim.prevNudgeTimer = sim.nudgeTimer;
  sim.prevSlideInTimer = sim.slideInTimer;
  sim.prevGap = sim.gap;
  sim.prevCameraBobY = sim.cameraBobY;

  // Update shake, flash, squash, and vignette timers
  if (sim.shakeTimer > 0) {
    sim.shakeTimer = Math.max(0, sim.shakeTimer - dt);
    sim.shakeSeed += dt * 60;
  }
  if (sim.whiteFlashTimer > 0) {
    sim.whiteFlashTimer = Math.max(0, sim.whiteFlashTimer - dt);
  }
  if (sim.stumbleSquashTimer > 0) {
    sim.stumbleSquashTimer = Math.max(0, sim.stumbleSquashTimer - dt);
  }
  if (sim.redVignetteTimer > 0) {
    sim.redVignetteTimer = Math.max(0, sim.redVignetteTimer - dt);
  }

  // Handle 60 ms stumble hit-stop freeze on frame 0
  if (sim.stumbleHitStopTimer > 0) {
    sim.stumbleHitStopTimer = Math.max(0, sim.stumbleHitStopTimer - dt);
    syncFrozenPrevPositions(sim);
    return;
  }

  // Timers
  if (sim.invulnTimer > 0) {
    sim.invulnTimer = Math.max(0, sim.invulnTimer - dt);
  }
  if (sim.clawCooldownTimer > 0) {
    sim.clawCooldownTimer = Math.max(0, sim.clawCooldownTimer - dt);
  }
  if (sim.nudgeTimer > 0) {
    sim.nudgeTimer = Math.max(0, sim.nudgeTimer - dt);
  }
  if (sim.slideInTimer > 0) {
    sim.slideInTimer = Math.max(0, sim.slideInTimer - dt);
  }
  if (sim.swipeSpeedDipTimer > 0) {
    sim.swipeSpeedDipTimer = Math.max(0, sim.swipeSpeedDipTimer - dt);
  }

  // Compute speed multiplier from stumble + claw swipe dip
  let stumbleMult = 1.0;
  if (sim.stumbleHoldTimer > 0) {
    sim.stumbleHoldTimer = Math.max(0, sim.stumbleHoldTimer - dt);
    stumbleMult = STUMBLE_SPEED_MULT;
  } else if (sim.stumbleRecoverTimer > 0) {
    sim.stumbleRecoverTimer = Math.max(0, sim.stumbleRecoverTimer - dt);
    const p = 1 - sim.stumbleRecoverTimer / STUMBLE_RECOVER_SEC;
    const eased = 1 - (1 - p) * (1 - p);
    stumbleMult = STUMBLE_SPEED_MULT + (1 - STUMBLE_SPEED_MULT) * eased;
  }
  const swipeMult = sim.swipeSpeedDipTimer > 0 ? CLAW_SPEED_MULT : 1.0;
  sim.speedMultiplier = Math.min(stumbleMult, swipeMult) * sim.pace;

  // Advance bear-run chase clip & clean-running gap recovery
  const inPlayState =
    sim.state === 'RUN' ||
    sim.state === 'JUMP' ||
    sim.state === 'DUCK' ||
    sim.state === 'STUMBLE' ||
    sim.state === 'SWIPE';
  if (inPlayState) {
    const bearRunClip = sim.clips['bear-run'];
    sim.bearRunClipTime += dt;
    sim.bearRunFrameIndex =
      Math.floor(sim.bearRunClipTime * bearRunClip.fps) % bearRunClip.frames;

    if (
      (sim.state === 'RUN' || sim.state === 'JUMP' || sim.state === 'DUCK') &&
      sim.stumbleHoldTimer <= 0 &&
      sim.swipeSpeedDipTimer <= 0 &&
      sim.gap < 1.0 &&
      // hold the gap while a claw swipe is waiting for the matching bear frame
      !(sim.gap <= CLAW_TRIGGER_GAP && sim.gap > 0 && sim.clawCooldownTimer <= 0 && sim.invulnTimer <= 0)
    ) {
      sim.gap = Math.min(1.0, sim.gap + GAP_RECOVERY_PER_SEC * dt);
    }
  }

  // Check Step 1C CLAWS rule: gap <= 0.30, not invulnerable, no claw event in last 4 s
  if (
    (sim.state === 'RUN' || sim.state === 'JUMP' || sim.state === 'DUCK') &&
    sim.gap <= CLAW_TRIGGER_GAP &&
    sim.gap > 0 &&
    sim.invulnTimer <= 0 &&
    sim.clawCooldownTimer <= 0 &&
    clipReady.swipe &&
    sim.bearRunFrameIndex === (sim.clips['bear-run'].swipeStart?.bearFrame ?? sim.bearRunFrameIndex)
  ) {
    triggerSwipe(sim, true);
  }

  // State machine
  switch (sim.state) {
    case 'RUN': {
      sim.scrollSpeed = getTargetScrollSpeed(
        sim.clips,
        sim.viewportW,
        sim.viewportH,
        sim.config,
        sim.speedMultiplier,
      );
      if (input.restartPressed) {
        restartRun(sim);
      } else if (input.jumpPressed) {
        enterJump(sim);
      } else if (input.duckHeld) {
        enterDuck(sim, false);
      } else {
        const clip = sim.clips.run;
        sim.clipTime += dt * sim.speedMultiplier;
        sim.frameIndex = Math.floor(sim.clipTime * clip.fps) % clip.frames;

        checkHoofStrike(sim, clip, sim.runMaxBottomWorld);

        const stridePhase = ((sim.clipTime * clip.fps) / clip.frames) * Math.PI * 4;
        sim.cameraBobY = Math.sin(stridePhase) * CAMERA_BOB_AMP_PX * sim.speedMultiplier;
      }
      break;
    }

    case 'JUMP': {
      sim.scrollSpeed = getTargetScrollSpeed(
        sim.clips,
        sim.viewportW,
        sim.viewportH,
        sim.config,
        sim.speedMultiplier,
      );
      sim.cameraBobY *= 0.8;
      if (input.restartPressed) {
        restartRun(sim);
        break;
      }
      const clip = sim.clips.jump;
      const effectiveFps = clip.fps * sim.config.jumpRate;
      // jump time follows world speed so the air window covers the same road distance at any pace
      sim.clipTime += dt * Math.max(0.4, Math.min(1, sim.speedMultiplier));
      const idx = Math.floor(sim.clipTime * effectiveFps);
      if (idx >= clip.frames) {
        if (input.duckHeld) {
          enterDuck(sim, false);
        } else {
          enterRun(sim, 0);
        }
      } else {
        sim.frameIndex = idx;
      }
      break;
    }

    case 'DUCK': {
      sim.scrollSpeed = getTargetScrollSpeed(
        sim.clips,
        sim.viewportW,
        sim.viewportH,
        sim.config,
        sim.speedMultiplier,
      );
      sim.cameraBobY *= 0.8;
      if (input.restartPressed) {
        restartRun(sim);
        break;
      }
      if (sim.duckSquashTimer > 0) {
        sim.duckSquashTimer = Math.max(0, sim.duckSquashTimer - dt);
      }
      if (input.jumpPressed) {
        enterJump(sim);
      } else if (!input.duckHeld && !sim.debugForcedDuck) {
        enterRun(sim, 0);
      } else {
        const clip = sim.clips.duck;
        sim.clipTime += dt * sim.speedMultiplier;
        sim.frameIndex = Math.floor(sim.clipTime * clip.fps) % clip.frames;
      }
      break;
    }

    case 'STUMBLE': {
      sim.scrollSpeed = getTargetScrollSpeed(
        sim.clips,
        sim.viewportW,
        sim.viewportH,
        sim.config,
        sim.speedMultiplier,
      );
      sim.cameraBobY *= 0.8;
      if (input.restartPressed) {
        restartRun(sim);
        break;
      }

      sim.stumbleElapsed += dt;

      // If stumble bitmap becomes ready mid-stumble, switch into it immediately
      if (!sim.stumbleClipStarted && clipReady.stumble) {
        sim.stumbleClipStarted = true;
        sim.activeClip = 'stumble';
        sim.clipTime = 0;
        sim.frameIndex = 0;
        sim.wasAboveStrike = true;
      }

      if (sim.stumbleClipStarted) {
        const stumbleClip = sim.clips.stumble;
        const fpsOverride = stumbleClip.frames / STUMBLE_DURATION_SEC; // stretched to ~1.3 s
        sim.clipTime += dt;
        const idx = Math.floor(sim.clipTime * fpsOverride);
        if (idx >= stumbleClip.frames) {
          const nextFrame = stumbleClip.next?.frame ?? 0;
          enterRun(sim, nextFrame);
        } else {
          sim.frameIndex = idx;
          checkHoofStrike(sim, stumbleClip, sim.stumbleMaxBottomWorld);
        }
      } else {
        // Fallback while stumble sheet is not loaded/present: keep drawing run cleanly
        const runClip = sim.clips.run;
        sim.activeClip = 'run';
        sim.clipTime += dt * sim.speedMultiplier;
        sim.frameIndex = Math.floor(sim.clipTime * runClip.fps) % runClip.frames;
        checkHoofStrike(sim, runClip, sim.runMaxBottomWorld);
        if (sim.stumbleElapsed >= STUMBLE_DURATION_SEC) {
          enterRun(sim, 0);
        }
      }
      break;
    }

    case 'SWIPE': {
      sim.scrollSpeed = getTargetScrollSpeed(
        sim.clips,
        sim.viewportW,
        sim.viewportH,
        sim.config,
        sim.speedMultiplier,
      );
      sim.cameraBobY *= 0.8;
      if (input.restartPressed) {
        restartRun(sim);
        break;
      }

      const swipeClip = sim.clips.swipe;
      sim.clipTime += dt;
      const idx = Math.floor(sim.clipTime * swipeClip.fps);

      if (!sim.swipeImpactFired && idx >= CLAW_IMPACT_FRAME) {
        sim.swipeImpactFired = true;
        eventsOut.vibrateMs = 80;
        sim.shakeTimer = CLAW_SHAKE_SEC;
        sim.shakeDuration = CLAW_SHAKE_SEC;
        sim.shakeAmp = CLAW_SHAKE_AMP_PX;
        sim.redVignetteTimer = RED_VIGNETTE_SEC;
        sim.prevRedVignetteTimer = RED_VIGNETTE_SEC;
        sim.gap = Math.max(0, sim.gap - CLAW_GAP_COST);
        sim.swipeSpeedDipTimer = CLAW_SPEED_DIP_SEC;
      }

      if (idx >= swipeClip.frames) {
        if (sim.gap <= 0.0001) {
          enterCaught(sim, clipReady.caught);
        } else {
          enterRun(sim, 0);
        }
      } else {
        sim.frameIndex = idx;
      }
      break;
    }

    case 'CAUGHT': {
      sim.cameraBobY = 0;
      if (input.restartPressed) {
        restartRun(sim);
        break;
      }

      // Ease street scroll to 0 over 0.4 s
      sim.caughtScrollTimer = Math.min(CAUGHT_SCROLL_EASE_SEC, sim.caughtScrollTimer + dt);
      const easeFrac = sim.caughtScrollTimer / CAUGHT_SCROLL_EASE_SEC;
      const inv = 1 - easeFrac;
      sim.scrollSpeed = sim.caughtStartSpeed * inv * inv;

      // If caught clip resolves mid-wait, start it immediately
      if (!sim.caughtClipStarted && clipReady.caught) {
        sim.caughtClipStarted = true;
        sim.activeClip = 'caught';
        sim.clipTime = 0;
        sim.frameIndex = 0;
      }

      if (sim.caughtHitStopTimer > 0) {
        sim.caughtHitStopTimer = Math.max(0, sim.caughtHitStopTimer - dt);
        sim.frameIndex = 0;
        break;
      }

      if (sim.caughtClipStarted) {
        const caughtClip = sim.clips.caught;
        sim.clipTime += dt;
        const idx = Math.floor(sim.clipTime * caughtClip.fps);
        if (idx >= caughtClip.frames) {
          enterCaughtHold(sim, clipReady.caughtHold);
        } else {
          sim.frameIndex = idx;
        }
      } else {
        // Keep drawing run gently until caught bitmap is ready
        const runClip = sim.clips.run;
        sim.clipTime += dt * 0.5;
        sim.frameIndex = Math.floor(sim.clipTime * runClip.fps) % runClip.frames;
      }
      break;
    }

    case 'CAUGHT_HOLD': {
      sim.scrollSpeed = 0;
      sim.cameraBobY = 0;
      sim.caughtHoldElapsed += dt;

      if (input.restartPressed) {
        restartRun(sim);
        break;
      }

      // Tap after 0.6 s restarts instantly
      if (input.jumpPressed && sim.caughtHoldElapsed >= CAUGHT_RESTART_TAP_DELAY_SEC) {
        restartRun(sim);
        break;
      }

      if (clipReady.caughtHold) {
        const holdClip = sim.clips['caught-hold'];
        if (sim.activeClip !== 'caught-hold') {
          sim.activeClip = 'caught-hold';
          sim.clipTime = 0;
          sim.frameIndex = 0;
        }
        sim.clipTime += dt;
        const step = Math.floor(sim.clipTime * holdClip.fps);
        sim.frameIndex = pingPongFrameIndex(holdClip.frames, step);
      }
      break;
    }
  }

  // Advance street scroll
  sim.scrollDistance += sim.scrollSpeed * dt;

  // Update speed streaks
  for (let i = 0; i < sim.speedStreaks.length; i++) {
    const s = sim.speedStreaks[i];
    s.prevX = s.x;
    s.x -= sim.scrollSpeed * s.speedMult * dt;
    if (s.x + s.length < -40) {
      s.x = sim.viewportW + 40 + nextRand(sim) * 260;
      s.prevX = s.x;
    }
  }

  // Update pooled dust particles
  const worldScale = getDrawScale(sim);
  const yGround = getGroundY(sim);
  const gravity = 820 * worldScale;
  for (let i = 0; i < sim.dustPool.length; i++) {
    const p = sim.dustPool[i];
    if (!p.active) continue;
    p.prevX = p.x;
    p.prevY = p.y;
    p.age += dt;
    if (p.age >= p.maxAge) {
      p.active = false;
      continue;
    }
    if (p.kind === 'hoof') {
      p.x += (p.vx - sim.scrollSpeed) * dt;
      p.y += p.vy * dt;
      p.vy *= 0.94;
    } else {
      p.vy += gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.y > yGround) {
        p.y = yGround;
        p.vy *= -0.25;
        p.vx *= 0.7;
      }
    }
  }

  // Update hitbox
  updateHitbox(sim);

  // Move test box and check collision
  if (sim.testBox.active) {
    sim.testBox.prevX = sim.testBox.x;
    sim.testBox.x -= sim.scrollSpeed * dt;
    recomputeTestBoxVertical(sim);

    if (
      (sim.state === 'RUN' ||
        sim.state === 'JUMP' ||
        sim.state === 'DUCK' ||
        sim.state === 'SWIPE') &&
      sim.invulnTimer <= 0 &&
      rectsOverlap(sim.hitbox, sim.testBox)
    ) {
      triggerStumble(sim, clipReady.stumble, false, clipReady.caught);
    } else if (sim.testBox.x + sim.testBox.w < -40) {
      sim.testBox.active = false;
    }
  }

  // Pooled obstacles: spawn (when the director is on), move, collide once per obstacle
  const playing =
    sim.state === 'RUN' || sim.state === 'JUMP' || sim.state === 'DUCK' || sim.state === 'SWIPE';
  if (playing) {
    spawnIfDue(
      sim.obstacles,
      sim.director,
      {
        ws: worldScale,
        groundY: yGround,
        viewportW: sim.viewportW,
        scrollSpeed: sim.scrollSpeed,
        runBodyH: clipWorldH(sim.clips.run) * HITBOX_RUN_HEIGHT_FRAC * worldScale,
      },
      dt,
    );
  }
  moveObstacles(sim.obstacles, dt, sim.scrollSpeed, worldScale);
  if (playing && sim.invulnTimer <= 0) {
    const hb = sim.hitbox;
    for (let i = 0; i < sim.obstacles.length; i++) {
      const o = sim.obstacles[i];
      if (!o.active || o.hit) continue;
      const r = obstacleRect(o, worldScale, sim.obstacleRect);
      if (hb.x < r.x + r.w && hb.x + hb.w > r.x && hb.y < r.y + r.h && hb.y + hb.h > r.y) {
        o.hit = true;
        o.active = false; // smashed
        spawnDustBurst(sim, r.x + r.w / 2, r.y + r.h);
        triggerStumble(sim, clipReady.stumble, false, clipReady.caught);
        break;
      }
    }
  }
}

function syncFrozenPrevPositions(sim: SimulationState): void {
  for (let i = 0; i < sim.speedStreaks.length; i++) {
    sim.speedStreaks[i].prevX = sim.speedStreaks[i].x;
  }
  if (sim.testBox.active) {
    sim.testBox.prevX = sim.testBox.x;
  }
  for (let i = 0; i < sim.obstacles.length; i++) sim.obstacles[i].prevX = sim.obstacles[i].x;
  for (let i = 0; i < sim.dustPool.length; i++) {
    const p = sim.dustPool[i];
    if (!p.active) continue;
    p.prevX = p.x;
    p.prevY = p.y;
  }
}
