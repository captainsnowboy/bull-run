import { MISSION_BONUS_COINS, MISSION_SLOTS, getMission, type MissionStats } from './missions';
import { USE_RUN_HIT_REACTION } from './assets';
import {
  createObstaclePool,
  createDirector,
  resetObstacles,
  spawnIfDue,
  moveObstacles,
  obstacleRect,
  debrisColors,
  isOverheadObstacle,
  type Obstacle,
  type Director,
  type Rect as ObsRect,
  type PickupSpawner,
} from './obstacles';
import {
  allocCoinGroup,
  allocPickup,
  createAfterimagePool,
  createCandlePool,
  createCoinGroupPool,
  createDebrisPool,
  createPickupPool,
  createPopupPool,
  spawnCandleParticle,
  spawnDebrisBurst,
  spawnPopup,
  type CandleParticle,
  type ChargeAfterimage,
  type CoinGroup,
  type DebrisPiece,
  type FloatingPopup,
  type Pickup,
  type PickupKind,
} from './pickups';
import type { UnlockFlags } from './meta';
import type { SoundEvent } from './sound';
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
 * Pure simulation module (zero DOM, zero Canvas, zero React, zero per-frame allocations).
 */

export const FIXED_DT = 1 / 60;
export const MAX_ACCUM_DT = 0.1;
export const MAX_SUBSTEPS = 5;

export const DEFAULT_SIM_CONFIG: SimConfig = {
  bullHFrac: 0.185,
  yGroundFrac: 0.645,
  jumpRate: 1.4,
  bearScale: 1.7,
  baseScrollSpeedPx: 1280,
  hitGapCost: 0.3,
};

/**
 * Smooth speed curve `pace(t)` (continuous, no jumps). Starts at a brisk trot (not a crawl),
 * then builds steadily so players stay engaged:
 *   0   - 1.2 s : 0.50 -> 0.66  (quick ease-in from a standing start)
 *   1.2 - 20 s  : 0.66 -> 0.78  (WARM-UP)
 *   20  - 60 s  : 0.78 -> 0.98  (MEDIUM)
 *   60  - 120 s : 0.98 -> 1.18  (FAST)
 *   120 - 200 s : 1.18 -> 1.35  (ENDGAME, clamped at 1.35)
 */
const PACE_KNOTS_T = [1.2, 20, 60, 120, 200] as const;
const PACE_KNOTS_V = [0.66, 0.78, 0.98, 1.18, 1.35] as const;
const PACE_KNOTS_M = [0.0064, 0.0057, 0.0042, 0.0027, 0.0] as const;

export function computePace(runTimeSec: number): number {
  const t = runTimeSec < 0 ? 0 : runTimeSec;
  if (t <= 1.2) {
    const u = t / 1.2;
    const s = u * u * (3 - 2 * u);
    return 0.5 + 0.16 * s;
  }
  if (t >= 200) return 1.35;
  let i = 0;
  while (i < PACE_KNOTS_T.length - 2 && t > PACE_KNOTS_T[i + 1]) i++;
  const t0 = PACE_KNOTS_T[i];
  const t1 = PACE_KNOTS_T[i + 1];
  const h = t1 - t0;
  const u = (t - t0) / h;
  const u2 = u * u;
  const u3 = u2 * u;
  const v =
    (2 * u3 - 3 * u2 + 1) * PACE_KNOTS_V[i] +
    (u3 - 2 * u2 + u) * h * PACE_KNOTS_M[i] +
    (-2 * u3 + 3 * u2) * PACE_KNOTS_V[i + 1] +
    (u3 - u2) * h * PACE_KNOTS_M[i + 1];
  return v < 0.5 ? 0.5 : v > 1.35 ? 1.35 : v;
}

const JUMP_START_FRAME = 6;

// Timing constants
const DUCK_SQUASH_SEC = 0.07;
const STUMBLE_HIT_STOP_SEC = 0.06;
const STUMBLE_DURATION_SEC = 1.3;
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

// Claw swipe rule
const CLAW_TRIGGER_GAP = 0.3;
/** Bear starts close (visual only), gets poked, then falls back to the real chase gap. */
const POKE_START_VIS = 0.06;
const POKE_TOTAL_SEC = 1.7;
const POKE_AT_SEC = 1.15;
const CLAW_COOLDOWN_SEC = 4.0;
const CLAW_IMPACT_FRAME = 9;
const CLAW_GAP_COST = 0.1;
const CLAW_SPEED_MULT = 0.8;
const CLAW_SPEED_DIP_SEC = 0.5;
const CLAW_SHAKE_SEC = 0.16;
const CLAW_SHAKE_AMP_PX = 6;
const RED_VIGNETTE_SEC = 0.32;

// Caught -> Caught-hold rule
const CAUGHT_HIT_STOP_SEC = 0.06;
const CAUGHT_SHAKE_SEC = 0.15;
const CAUGHT_SHAKE_AMP_PX = 6;
const CAUGHT_SCROLL_EASE_SEC = 0.4;
const CAUGHT_RESTART_TAP_DELAY_SEC = 0.6;

// Chase & scoring constants
const GAP_RECOVERY_DELAY_SEC = 3.0;
const GAP_RECOVERY_PER_SEC = 0.05;
const COIN_GAP_GAIN = 0.02;
const GOLD_BAR_GAP_GAIN = 0.06;
const COMBO_WINDOW_SEC = 1.2;
export const CHARGE_MAX = 12;
/** BULL MARKET: every N coins in one run, 10 s of double coins + a speed surge. */
export const BULL_MARKET_EVERY = 100;
export const BULL_MARKET_SEC = 10;
const BULL_MARKET_SPEED_MULT = 1.12;
/** Gap rewards (the bear visibly falls back on clean play). */
const CLOSE_CALL_GAP_GAIN = 0.04;
const PERFECT_ARC_GAP_GAIN = 0.08;
const AUTO_SAVE_GAP_GAIN = 0.1;
const MISSION_CHECK_SEC = 0.25;
const CHARGE_DURATION_SEC = 3.5;
const CHARGE_SPEED_MULT = 1.2;
const MAGNET_DURATION_SEC = 8.0;
const MAGNET_RADIUS_WORLD = 260;
const SLOW_MO_DURATION_SEC = 0.25;
const SLOW_MO_SCALE = 0.7;

const RESTART_SLIDE_IN_SEC = 0.5;
const CAMERA_BOB_AMP_PX = 2;
const HOOF_STRIKE_THRESHOLD_WORLD = 3;

// Bull framing bounds (V3 distant 3D street camera)
const BULL_MAX_W_FRAC = 0.335; // bull is ~1/3 of the screen width: leaves room for the bigger bear, buildings and obstacles
const PORTRAIT_ANCHOR_X_FRAC = 0.25; // bull sits further left = longer runway to see obstacles coming
const LANDSCAPE_ANCHOR_X_FRAC = 0.22;

// Hitbox & test-box proportions
const HITBOX_WIDTH_FRAC = 0.55;
const HITBOX_RUN_HEIGHT_FRAC = 0.86;
const HITBOX_DUCK_HEIGHT_RATIO = 0.6;

const LOW_BOX_W_WORLD = 30;
const LOW_BOX_H_WORLD = 44;
const HIGH_BOX_W_WORLD = 58;
const HIGH_BOX_BOTTOM_RATIO = 0.68;
const HIGH_BOX_TOP_RATIO = 0.94;

const DUST_POOL_SIZE = 56;
const SPEED_STREAK_COUNT = 5;

export interface SimInput {
  jumpPressed: boolean;
  duckHeld: boolean;
  chargePressed: boolean;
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
  sounds: SoundEvent[];
  soundCount: number;
  comboForSound: number;
}

export function pushSoundEvent(ev: SimStepEvents, sound: SoundEvent): void {
  if (ev.soundCount < ev.sounds.length) {
    ev.sounds[ev.soundCount++] = sound;
  }
}

export interface SimulationState {
  clips: ClipsManifest;
  config: SimConfig;
  viewportW: number;
  viewportH: number;

  runMaxBottomWorld: number;
  stumbleMaxBottomWorld: number;
  jumpMaxLiftWorld: number;

  state: RunnerState;
  activeClip: ClipKey;
  clipTime: number;
  frameIndex: number;

  // Chase gap (0 = caught, 1 = bear off screen)
  gap: number;
  prevGap: number;
  hitsLanded: number;
  sinceLastHitSec: number;
  bearRunClipTime: number;
  bearRunFrameIndex: number;

  // Gameplay scoring, coins, combo, power-ups
  distanceScore: number;
  coins: number;
  coinScore: number;
  combo: number;
  comboCoins: number;
  comboTimer: number;
  maxCombo: number;
  closeCalls: number;
  perfectArcs: number;
  // BULL MARKET, saves, smashes, slides
  bullMarketTimer: number;
  bullMarketCount: number;
  marketCoinsStart: number;
  nextMarketAt: number;
  smashesThisCharge: number;
  smashesOneCharge: number;
  slides: number;
  saves: number;
  // Visible bear: eased on-screen gap + lunge surge
  bearVis: number;
  prevBearVis: number;
  bearLunge: number;
  /** Opening beat: the bull pokes the bear, the bear flinches back and the chase begins (seconds left). */
  pokeTimer: number;
  // Best distance flag (metres, 0 = none) and missions
  bestDistance: number;
  prevDistanceForFlag: number;
  missionsActive: string[];
  missionsDone: string[];
  missionClock: number;
  chargeMeter: number;
  chargeTimer: number;
  hasShield: boolean;
  magnetTimer: number;
  slowMoTimer: number;
  cameraZoom: number;
  prevCameraZoom: number;
  afterimageCooldown: number;

  // Location & unlocks modifiers
  locationSpeedMult: number;
  bearRegrowthMult: number;
  unlocks: UnlockFlags;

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

  // Claw swipe reaction
  clawCooldownTimer: number;
  swipeImpactFired: boolean;
  swipeSpeedDipTimer: number;
  redVignetteTimer: number;
  prevRedVignetteTimer: number;

  // Caught -> Caught-hold
  caughtHitStopTimer: number;
  caughtScrollTimer: number;
  caughtStartSpeed: number;
  caughtClipStarted: boolean;
  caughtHoldElapsed: number;

  // Restart slide-in
  slideInTimer: number;
  prevSlideInTimer: number;

  // Hoof-strike detector & camera bob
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
  pickups: Pickup[];
  coinGroups: CoinGroup[];
  nextCoinGroupId: number;
  debrisPool: DebrisPiece[];
  popupPool: FloatingPopup[];
  candlePool: CandleParticle[];
  afterimages: ChargeAfterimage[];
  pickupSpawner: PickupSpawner;

  pace: number;
  speedBurstTimer: number;
  surface: 'tar' | 'wet' | 'mud' | 'dust';
  obstacleRect: ObsRect;
  dustPool: DustParticle[];
  dustNextIdx: number;
  speedStreaks: SpeedStreak[];

  rngState: number;
}

export function getTotalScore(sim: SimulationState): number {
  return Math.floor(
    sim.distanceScore + sim.coinScore + sim.closeCalls * 25 + sim.perfectArcs * 100,
  );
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

export function liftAtWorld(clip: ClipDef, frameIndex: number): number {
  const bottoms = clip.bottoms;
  if (!bottoms || bottoms.length === 0) return 0;
  const idx =
    frameIndex < 0 ? 0 : frameIndex >= bottoms.length ? bottoms.length - 1 : frameIndex;
  const lift = (clip.anchor[1] - bottoms[idx]) / clipPxScale(clip);
  return lift > 0 ? lift : 0;
}

export function liftAtScaled(clip: ClipDef, frameIndex: number, worldScale: number): number {
  return liftAtWorld(clip, frameIndex) * worldScale;
}

function computeWorldScale(
  clips: ClipsManifest,
  viewportW: number,
  viewportH: number,
  bullHFrac: number,
): number {
  // Portrait uses exact bullHFrac (~11-13% of height); wide landscape gently lifts to stay crisp
  let effectiveHFrac = bullHFrac;
  if (viewportW >= viewportH && viewportH > 0) {
    const aspect = viewportW / viewportH;
    effectiveHFrac = Math.min(0.22, Math.max(bullHFrac, bullHFrac * (1 + Math.max(0, aspect - 1) * 0.45)));
  }
  const scaleByHeight = (effectiveHFrac * viewportH) / clipWorldH(clips.run);
  const scaleByWidth = (BULL_MAX_W_FRAC * viewportW) / clipWorldW(clips.run);
  return Math.min(scaleByHeight, scaleByWidth);
}

export function getDrawScale(sim: SimulationState): number {
  return computeWorldScale(sim.clips, sim.viewportW, sim.viewportH, sim.config.bullHFrac);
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

export function getBearChaseX(sim: SimulationState, alpha = 1): number {
  const bullAnchorX = getBullAnchorX(sim, alpha);
  const ws = getDrawScale(sim);
  const bullWidthPx = clipWorldW(sim.clips.run) * ws;
  const interpGap = sim.prevBearVis + (sim.bearVis - sim.prevBearVis) * alpha;
  const swipeOff = (sim.clips['bear-run'].swipeStart?.bearOffsetX_worldUnits ?? -188) * ws;
  const extra = Math.max(0, interpGap - CLAW_TRIGGER_GAP);
  // A bigger bear grows around its centre, so shift it back to keep its front edge where the 1x bear's was
  const growShift = 0.34 * clipWorldW(sim.clips['bear-run']) * ws * Math.max(0, sim.config.bearScale - 1);
  // Lunge: on a stumble the bear surges toward the bull, then settles back to its new gap
  const lungeShift = sim.bearLunge * bullWidthPx * 0.38;
  return bullAnchorX + swipeOff - extra * bullWidthPx * 1.5 - growShift + lungeShift;
}

export function getBearWorldScale(sim: SimulationState): number {
  return getDrawScale(sim) * sim.config.bearScale;
}

export function pingPongFrameIndex(frames: number, step: number): number {
  if (frames <= 1) return 0;
  const cycle = 2 * (frames - 1);
  const pos = ((step % cycle) + cycle) % cycle;
  return pos < frames ? pos : cycle - pos;
}

export function getTimeToTestBoxSec(sim: SimulationState): number {
  if (!sim.testBox.active || sim.scrollSpeed <= 1) return Infinity;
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

  const streakYFracs = [0.2, 0.34, 0.49, 0.62, 0.72];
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

  const config: SimConfig = { ...DEFAULT_SIM_CONFIG, ...initialConfig };
  const pickups = createPickupPool();
  const coinGroups = createCoinGroupPool();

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
    sinceLastHitSec: 5.0,
    bearRunClipTime: 0,
    bearRunFrameIndex: 0,

    distanceScore: 0,
    coins: 0,
    coinScore: 0,
    combo: 1,
    comboCoins: 0,
    comboTimer: 0,
    maxCombo: 1,
    closeCalls: 0,
    perfectArcs: 0,
    bullMarketTimer: 0,
    bullMarketCount: 0,
    marketCoinsStart: 0,
    nextMarketAt: BULL_MARKET_EVERY,
    smashesThisCharge: 0,
    smashesOneCharge: 0,
    slides: 0,
    saves: 0,
    bearVis: 1,
    prevBearVis: 1,
    bearLunge: 0,
    pokeTimer: 0,
    bestDistance: 0,
    prevDistanceForFlag: 0,
    missionsActive: [],
    missionsDone: [],
    missionClock: 0,
    chargeMeter: 0,
    chargeTimer: 0,
    hasShield: false,
    magnetTimer: 0,
    slowMoTimer: 0,
    cameraZoom: 1,
    prevCameraZoom: 1,
    afterimageCooldown: 0,

    locationSpeedMult: 1,
    bearRegrowthMult: 1,
    unlocks: {
      bronzeDust: false,
      candleTrail: false,
      chargeBurst: false,
      creamOutline: false,
      bronzeStreak: false,
    },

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
    testBox: { active: false, kind: 'low', x: 0, prevX: 0, y: 0, w: 0, h: 0 },
    obstacles: createObstaclePool(),
    director: createDirector(),
    pickups,
    coinGroups,
    nextCoinGroupId: 1,
    debrisPool: createDebrisPool(),
    popupPool: createPopupPool(),
    candlePool: createCandlePool(),
    afterimages: createAfterimagePool(),
    pickupSpawner: null as unknown as PickupSpawner,

    pace: 0.66,
    speedBurstTimer: 0,
    surface: 'tar',
    obstacleRect: { x: 0, y: 0, w: 0, h: 0 },
    dustPool,
    dustNextIdx: 0,
    speedStreaks,
    rngState: 0x1337c0de,
  };

  sim.pickupSpawner = {
    beginGroup: (total: number) => {
      const id = sim.nextCoinGroupId++;
      allocCoinGroup(sim.coinGroups, id, total);
      return id;
    },
    spawnCoin: (x: number, y: number, groupId: number) => {
      const p = allocPickup(sim.pickups);
      if (!p) return;
      const ws = getDrawScale(sim);
      p.active = true;
      p.kind = 'coin';
      p.x = x;
      p.prevX = x;
      p.y = y;
      p.prevY = y;
      p.radius = Math.max(10, 20 * ws);
      p.phase = x * 0.02;
      p.groupId = groupId;
      p.magnetized = false;
    },
    spawnGoldBar: (x: number, y: number) => {
      const p = allocPickup(sim.pickups);
      if (!p) return;
      const ws = getDrawScale(sim);
      p.active = true;
      p.kind = 'goldBar';
      p.x = x;
      p.prevX = x;
      p.y = y;
      p.prevY = y;
      p.radius = Math.max(12, 22 * ws);
      p.phase = 0;
      p.groupId = 0;
      p.magnetized = false;
    },
    spawnPowerup: (kind: Extract<PickupKind, 'shield' | 'magnet'>, x: number, y: number) => {
      const p = allocPickup(sim.pickups);
      if (!p) return;
      const ws = getDrawScale(sim);
      p.active = true;
      p.kind = kind;
      p.x = x;
      p.prevX = x;
      p.y = y;
      p.prevY = y;
      p.radius = Math.max(14, 24 * ws);
      p.phase = 0;
      p.groupId = 0;
      p.magnetized = false;
    },
  };

  updateHitbox(sim);
  return sim;
}

export function replaceClipsManifest(sim: SimulationState, newClips: ClipsManifest): void {
  sim.clips = newClips;
  sim.runMaxBottomWorld = computeMaxBottomWorld(newClips.run);
  sim.stumbleMaxBottomWorld = computeMaxBottomWorld(newClips.stumble);
  sim.jumpMaxLiftWorld = computeMaxLiftWorld(newClips.jump);
  updateHitbox(sim);
  if (sim.testBox.active) recomputeTestBoxVertical(sim);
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

export function resizeSimulation(sim: SimulationState, viewportW: number, viewportH: number): void {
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
  if (sim.testBox.active) recomputeTestBoxVertical(sim);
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
  // tar: grit sparks; wet: splashes; mud: clods; dust: billowing tan dust cloud!
  const count = surf === 'tar' ? 7 : surf === 'wet' ? 14 : surf === 'dust' ? 18 : 16;
  for (let i = 0; i < count; i++) {
    const p = allocDustParticle(sim);
    const angle = Math.PI + (nextRand(sim) - 0.5) * Math.PI * 0.95;
    const speed =
      (surf === 'tar' ? 120 + nextRand(sim) * 200 : surf === 'dust' ? 80 + nextRand(sim) * 220 : 90 + nextRand(sim) * 260) *
      worldScale;
    p.active = true;
    p.kind = surf === 'tar' ? 'grit' : surf === 'wet' ? 'splash' : surf === 'dust' ? 'burst' : 'mud';
    p.x = originX + (nextRand(sim) - 0.5) * 44 * worldScale;
    p.y = originY - nextRand(sim) * 12 * worldScale;
    p.prevX = p.x;
    p.prevY = p.y;
    p.vx = Math.cos(angle) * speed - 60 * worldScale;
    p.vy = -Math.abs(Math.sin(angle) * speed) - (surf === 'dust' ? 28 : 40) * worldScale;
    p.radius =
      (surf === 'tar'
        ? 1.8 + nextRand(sim) * 2.2
        : surf === 'wet'
          ? 2.5 + nextRand(sim) * 3
          : surf === 'dust'
            ? 8 + nextRand(sim) * 12
            : 5 + nextRand(sim) * 7) * worldScale;
    p.age = 0;
    p.maxAge =
      surf === 'tar' ? 0.25 + nextRand(sim) * 0.2 : surf === 'dust' ? 0.52 + nextRand(sim) * 0.35 : 0.4 + nextRand(sim) * 0.35;
  }
}

function spawnHoofDustPuff(sim: SimulationState, isFrontHoof: boolean): void {
  const surf = sim.surface;
  const worldScale = getDrawScale(sim);
  const bullW = clipWorldW(sim.clips.run) * worldScale;
  const anchorX = getBullAnchorX(sim, 1);
  const yGround = getGroundY(sim);
  const hoofX = anchorX + (isFrontHoof ? 0.2 : -0.2) * bullW;

  // 1,800-pt unlock: Green candle trail rises softly behind hooves
  if (sim.unlocks.candleTrail && sim.director.enabled && nextRand(sim) < 0.6) {
    spawnCandleParticle(sim.candlePool, anchorX - bullW * 0.26, yGround, worldScale, () => nextRand(sim));
  }

  // Hard tar road NEVER emits hoof dust!
  if (surf === 'tar') return;

  if (surf === 'dust') {
    // Soft tan circular dust clouds (ONLY on 'dust' surface!)
    for (let i = 0; i < 3; i++) {
      const p = allocDustParticle(sim);
      p.active = true;
      p.kind = 'hoof';
      p.x = hoofX + (nextRand(sim) - 0.5) * 18 * worldScale;
      p.y = yGround - (2 + nextRand(sim) * 8) * worldScale;
      p.prevX = p.x;
      p.prevY = p.y;
      p.vx = -(20 + nextRand(sim) * 70) * worldScale;
      p.vy = -(48 + nextRand(sim) * 68) * worldScale;
      p.radius = (8 + nextRand(sim) * 9) * worldScale;
      p.age = 0;
      p.maxAge = 0.42 + nextRand(sim) * 0.22;
    }
    return;
  }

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

function checkHoofStrike(sim: SimulationState, clip: ClipDef, maxBottomWorld: number): void {
  const bottoms = clip.bottoms;
  if (!bottoms || bottoms.length === 0) return;
  const idx =
    sim.frameIndex < 0 ? 0 : sim.frameIndex >= bottoms.length ? bottoms.length - 1 : sim.frameIndex;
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

export function enterJump(sim: SimulationState): boolean {
  if (
    sim.state === 'JUMP' ||
    sim.state === 'STUMBLE' ||
    sim.state === 'SWIPE' ||
    sim.state === 'CAUGHT' ||
    sim.state === 'CAUGHT_HOLD'
  ) {
    return false;
  }
  sim.state = 'JUMP';
  sim.activeClip = 'jump';
  // skip most of the clip's wind-up so the bull reacts instantly (take-off at frame 9)
  sim.frameIndex = JUMP_START_FRAME;
  sim.clipTime = (JUMP_START_FRAME + 0.01) / (sim.clips.jump.fps * sim.config.jumpRate);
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
  return true;
}

export function enterDuck(sim: SimulationState, forcedByDebug = false): boolean {
  if (
    sim.state === 'STUMBLE' ||
    sim.state === 'SWIPE' ||
    sim.state === 'CAUGHT' ||
    sim.state === 'CAUGHT_HOLD'
  ) {
    return false;
  }
  if (sim.state === 'DUCK') {
    if (forcedByDebug) sim.debugForcedDuck = true;
    return false;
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
  return true;
}

export function triggerCharge(sim: SimulationState, eventsOut?: SimStepEvents): boolean {
  const playing = sim.state === 'RUN' || sim.state === 'JUMP' || sim.state === 'DUCK';
  if (!playing || sim.chargeMeter < CHARGE_MAX || sim.chargeTimer > 0) return false;

  sim.chargeMeter = 0;
  sim.smashesThisCharge = 0;
  sim.chargeTimer = CHARGE_DURATION_SEC;
  sim.shakeTimer = 0.14;
  sim.shakeDuration = 0.14;
  sim.shakeAmp = 5;
  sim.gap = Math.min(1, sim.gap + 0.12);

  const ws = getDrawScale(sim);
  const bx = getBullAnchorX(sim, 1);
  const by = getGroundY(sim) - 165 * ws;
  spawnPopup(sim.popupPool, bx, by, 'CHARGE!', 'SMASH EVERYTHING', '#F2B24A');

  // 4,000-pt unlock: radial arc of 12 bonus coins ahead on Charge activation!
  if (sim.unlocks.chargeBurst) {
    for (let i = 0; i < 12; i++) {
      const u = i / 11;
      const cx = bx + (220 + i * 54) * ws;
      const cy = getGroundY(sim) - (78 + Math.sin(u * Math.PI) * 115) * ws;
      sim.pickupSpawner.spawnCoin(cx, cy, 0);
    }
  }

  if (eventsOut) {
    eventsOut.vibrateMs = 55;
    pushSoundEvent(eventsOut, 'charge');
  }
  return true;
}

export function triggerStumble(
  sim: SimulationState,
  stumbleClipReady: boolean,
  bypassInvuln = false,
  caughtClipReady = true,
  eventsOut?: SimStepEvents,
): void {
  if (sim.state === 'CAUGHT' || sim.state === 'CAUGHT_HOLD') return;
  if (!bypassInvuln && sim.invulnTimer > 0) return;

  sim.hitsLanded++;
  sim.sinceLastHitSec = 0;
  // Reset combo on unshielded hit
  sim.combo = 1;
  sim.comboCoins = 0;
  sim.comboTimer = 0;

  sim.gap = Math.max(0, sim.gap - sim.config.hitGapCost);
  sim.bearLunge = 1;

  if (sim.gap <= 0.0001) {
    sim.gap = 0;
    enterCaught(sim, caughtClipReady, eventsOut);
    return;
  }

  sim.state = 'STUMBLE';
  sim.stumbleElapsed = 0;
  sim.duckSquashTimer = 0;
  sim.prevDuckSquashTimer = 0;
  sim.debugForcedDuck = false;
  sim.wasAboveStrike = true;
  // Brief post-hit quiet period so the next obstacle never punishes mid-stumble
  sim.director.postHitQuietTimer = Math.max(sim.director.postHitQuietTimer, 1.4);

  const useRunFallback = USE_RUN_HIT_REACTION && sim.surface !== 'dust';
  if (!useRunFallback && stumbleClipReady) {
    sim.activeClip = 'stumble';
    sim.clipTime = 0;
    sim.frameIndex = 0;
    sim.stumbleClipStarted = true;
  } else {
    sim.activeClip = 'run';
    sim.stumbleClipStarted = false;
  }

  sim.speedMultiplier = useRunFallback ? 0.45 : STUMBLE_SPEED_MULT;
  sim.stumbleHitStopTimer = STUMBLE_HIT_STOP_SEC;
  sim.stumbleHoldTimer = useRunFallback ? 0.45 : STUMBLE_HOLD_SEC;
  sim.stumbleRecoverTimer = useRunFallback ? 0.55 : STUMBLE_RECOVER_SEC;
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
  if (eventsOut) {
    eventsOut.vibrateMs = 60;
    pushSoundEvent(eventsOut, 'hit');
  }
  updateHitbox(sim);
}

export function triggerSwipe(sim: SimulationState, swipeClipReady: boolean, eventsOut?: SimStepEvents): boolean {
  if (!swipeClipReady) return false;
  if (sim.state === 'CAUGHT' || sim.state === 'CAUGHT_HOLD' || sim.state === 'SWIPE') return false;
  sim.state = 'SWIPE';
  sim.activeClip = 'swipe';
  sim.clipTime = 0;
  sim.frameIndex = 0;
  sim.swipeImpactFired = false;
  sim.clawCooldownTimer = CLAW_COOLDOWN_SEC;
  sim.duckSquashTimer = 0;
  sim.prevDuckSquashTimer = 0;
  sim.debugForcedDuck = false;
  if (eventsOut) pushSoundEvent(eventsOut, 'growl');
  updateHitbox(sim);
  return true;
}

export function enterCaught(sim: SimulationState, caughtClipReady = true, eventsOut?: SimStepEvents): void {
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
  sim.chargeTimer = 0;
  sim.magnetTimer = 0;
  sim.slowMoTimer = 0;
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
  if (eventsOut) {
    eventsOut.vibrateMs = 110;
    pushSoundEvent(eventsOut, 'caught');
  }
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
    sim.activeClip = 'caught';
    sim.frameIndex = sim.clips.caught.frames - 1;
  }
  updateHitbox(sim);
}

export function restartRun(
  sim: SimulationState,
  opts?: {
    seed?: number;
    speedMult?: number;
    bearRegrowthMult?: number;
    overheadFreqMult?: number;
    coinShowWeight?: number;
  },
): void {
  sim.testBox.active = false;
  resetObstacles(sim.obstacles, sim.director, opts?.seed, {
    overheadFreqMult: opts?.overheadFreqMult,
    coinShowWeight: opts?.coinShowWeight,
  });
  sim.locationSpeedMult = opts?.speedMult ?? sim.locationSpeedMult;
  sim.bearRegrowthMult = opts?.bearRegrowthMult ?? sim.bearRegrowthMult;

  for (let i = 0; i < sim.pickups.length; i++) sim.pickups[i].active = false;
  for (let i = 0; i < sim.coinGroups.length; i++) sim.coinGroups[i].active = false;
  for (let i = 0; i < sim.debrisPool.length; i++) sim.debrisPool[i].active = false;
  for (let i = 0; i < sim.popupPool.length; i++) sim.popupPool[i].active = false;
  for (let i = 0; i < sim.candlePool.length; i++) sim.candlePool[i].active = false;
  for (let i = 0; i < sim.afterimages.length; i++) sim.afterimages[i].active = false;
  sim.nextCoinGroupId = 1;

  sim.distanceScore = 0;
  sim.coins = 0;
  sim.coinScore = 0;
  sim.combo = 1;
  sim.comboCoins = 0;
  sim.comboTimer = 0;
  sim.maxCombo = 1;
  sim.closeCalls = 0;
  sim.perfectArcs = 0;
  sim.bullMarketTimer = 0;
  sim.bullMarketCount = 0;
  sim.marketCoinsStart = 0;
  sim.nextMarketAt = BULL_MARKET_EVERY;
  sim.smashesThisCharge = 0;
  sim.smashesOneCharge = 0;
  sim.slides = 0;
  sim.saves = 0;
  // Run opens with the bear right on the bull's heels; the poke then sends it back into chase range
  sim.bearVis = POKE_START_VIS;
  sim.prevBearVis = POKE_START_VIS;
  sim.bearLunge = 0;
  sim.pokeTimer = POKE_TOTAL_SEC;
  sim.prevDistanceForFlag = 0;
  sim.missionsDone = [];
  sim.missionClock = 0;
  sim.chargeMeter = 0;
  sim.chargeTimer = 0;
  sim.hasShield = false;
  sim.magnetTimer = 0;
  sim.slowMoTimer = 0;
  sim.cameraZoom = 1;
  sim.prevCameraZoom = 1;
  sim.afterimageCooldown = 0;

  sim.shakeTimer = 0;
  sim.gap = 1.0;
  sim.prevGap = 1.0;
  sim.hitsLanded = 0;
  sim.sinceLastHitSec = 5.0;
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
  sim.speedBurstTimer = 0;

  for (let i = 0; i < sim.dustPool.length; i++) sim.dustPool[i].active = false;
  enterRun(sim, 0);
}

export function spawnTestBox(sim: SimulationState, kind: TestBoxHeight): void {
  if (sim.state === 'CAUGHT' || sim.state === 'CAUGHT_HOLD') restartRun(sim);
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

  let w = clipWorldW(sim.clips.run) * HITBOX_WIDTH_FRAC * worldScale;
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
    if (sim.frameIndex >= 8) w *= 0.5; // airborne: only the underside matters, keeps hurdles fairly clearable
  }

  sim.hitbox.x = xA - w * 0.5;
  sim.hitbox.y = bottomY - h;
  sim.hitbox.w = w;
  sim.hitbox.h = h;
}

function rectsOverlap(a: Rect, b: TestBox): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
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
    const t = sim.prevDuckSquashTimer + (sim.duckSquashTimer - sim.prevDuckSquashTimer) * alpha;
    if (t > 0) {
      const k = t / DUCK_SQUASH_SEC;
      const eased = k * k;
      sx *= 1 + 0.1 * eased;
      sy *= 1 - 0.14 * eased;
    }
  }

  const st =
    sim.prevStumbleSquashTimer + (sim.stumbleSquashTimer - sim.prevStumbleSquashTimer) * alpha;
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
  const t = sim.prevWhiteFlashTimer + (sim.whiteFlashTimer - sim.prevWhiteFlashTimer) * alpha;
  if (t <= 0) return 0;
  return Math.min(1, t / STUMBLE_WHITE_FLASH_SEC);
}

export function getRedVignetteAlpha(sim: SimulationState, alpha: number): number {
  const t = sim.prevRedVignetteTimer + (sim.redVignetteTimer - sim.prevRedVignetteTimer) * alpha;
  if (t <= 0) return 0;
  const k = t / RED_VIGNETTE_SEC;
  return Math.min(1, k * 0.85);
}

export function shouldHideSeparateBear(sim: SimulationState): boolean {
  const activeDef = sim.clips[sim.activeClip];
  if (activeDef?.hasBear) return true;
  return sim.state === 'CAUGHT' || sim.state === 'CAUGHT_HOLD';
}

function awardCoinValue(
  sim: SimulationState,
  value: number,
  isGoldBar: boolean,
  eventsOut: SimStepEvents,
): void {
  if (sim.bullMarketTimer > 0) value *= 2; // BULL MARKET: every coin (and gold bar) is worth double
  sim.coins += value;
  sim.comboTimer = COMBO_WINDOW_SEC;
  const prevCombo = sim.combo;
  sim.comboCoins += value;
  const nextCombo = Math.min(5, 1 + Math.floor(sim.comboCoins / 5));
  if (nextCombo > sim.combo) {
    sim.combo = nextCombo;
    if (sim.combo > sim.maxCombo) sim.maxCombo = sim.combo;
  }
  sim.coinScore += value * sim.combo;

  if (sim.chargeTimer <= 0) {
    sim.chargeMeter = Math.min(CHARGE_MAX, sim.chargeMeter + value);
  }

  sim.gap = Math.min(1, sim.gap + (isGoldBar ? GOLD_BAR_GAP_GAIN : COIN_GAP_GAIN));
  eventsOut.comboForSound = sim.combo;

  // BULL MARKET trigger
  if (sim.bullMarketTimer <= 0 && sim.coins >= sim.nextMarketAt) {
    sim.bullMarketTimer = BULL_MARKET_SEC;
    sim.bullMarketCount++;
    sim.marketCoinsStart = sim.coins;
    sim.nextMarketAt = sim.coins + BULL_MARKET_EVERY;
    const ws = getDrawScale(sim);
    spawnPopup(sim.popupPool, getBullAnchorX(sim, 1), getGroundY(sim) - 190 * ws, 'BULL MARKET!', '10 S · DOUBLE COINS', '#F2B24A');
    sim.shakeTimer = 0.2;
    sim.shakeDuration = 0.2;
    sim.shakeAmp = 4;
    pushSoundEvent(eventsOut, 'goldBar');
  }

  if (isGoldBar) {
    pushSoundEvent(eventsOut, 'goldBar');
  } else if (sim.combo > prevCombo) {
    pushSoundEvent(eventsOut, 'combo');
  } else {
    pushSoundEvent(eventsOut, 'coin');
  }
}

function findCoinGroup(sim: SimulationState, groupId: number): CoinGroup | null {
  if (groupId <= 0) return null;
  for (let i = 0; i < sim.coinGroups.length; i++) {
    const g = sim.coinGroups[i];
    if (g.active && g.id === groupId) return g;
  }
  return null;
}

/**
 * Advance simulation by one fixed timestep dt (1/60 s).
 */
function checkMissions(sim: SimulationState): void {
  if (sim.missionsActive.length === 0) return;
  if (sim.state === 'CAUGHT' || sim.state === 'CAUGHT_HOLD') return;
  const stats: MissionStats = {
    coins: sim.coins,
    closeCalls: sim.closeCalls,
    perfectArcs: sim.perfectArcs,
    secNoHit: sim.hitsLanded === 0 ? sim.director.time : sim.sinceLastHitSec,
    distance: sim.distanceScore,
    score: getTotalScore(sim),
    smashesOneCharge: sim.smashesOneCharge,
    slides: sim.slides,
    markets: sim.bullMarketCount,
    saves: sim.saves,
  };
  for (let i = 0; i < sim.missionsActive.length && i < MISSION_SLOTS; i++) {
    const id = sim.missionsActive[i];
    if (sim.missionsDone.indexOf(id) >= 0) continue;
    const m = getMission(id);
    if (!m) continue;
    if (m.value(stats) >= m.target) {
      sim.missionsDone.push(id);
      sim.coins += MISSION_BONUS_COINS;
      sim.coinScore += MISSION_BONUS_COINS;
      const ws = getDrawScale(sim);
      spawnPopup(
        sim.popupPool,
        getBullAnchorX(sim, 1),
        getGroundY(sim) - 215 * ws,
        'MISSION DONE',
        `${m.short} · +${MISSION_BONUS_COINS}`,
        '#2FD27A',
      );
    }
  }
}

export function stepSimulation(
  sim: SimulationState,
  input: SimInput,
  clipReady: ClipReadyFlags,
  eventsOut: SimStepEvents,
  rawDt: number = FIXED_DT,
): void {
  eventsOut.vibrateMs = 0;
  eventsOut.soundCount = 0;
  eventsOut.comboForSound = sim.combo;

  // Brief slow-mo on Perfect Arc (0.25 s at 0.7x)
  let dt = rawDt;
  if (sim.slowMoTimer > 0) {
    sim.slowMoTimer = Math.max(0, sim.slowMoTimer - rawDt);
    dt = rawDt * SLOW_MO_SCALE;
  }

  // Save previous values for interpolation
  sim.prevDistanceForFlag = sim.distanceScore;
  sim.prevScrollDistance = sim.scrollDistance;
  sim.prevDuckSquashTimer = sim.duckSquashTimer;
  sim.prevStumbleSquashTimer = sim.stumbleSquashTimer;
  sim.prevWhiteFlashTimer = sim.whiteFlashTimer;
  sim.prevRedVignetteTimer = sim.redVignetteTimer;
  sim.prevNudgeTimer = sim.nudgeTimer;
  sim.prevSlideInTimer = sim.slideInTimer;
  sim.prevGap = sim.gap;
  sim.prevCameraBobY = sim.cameraBobY;
  sim.prevCameraZoom = sim.cameraZoom;

  // Smooth camera zoom (1.08x during Charge)
  const targetZoom = sim.chargeTimer > 0 ? 1.08 : 1.0;
  sim.cameraZoom += (targetZoom - sim.cameraZoom) * Math.min(1, dt * 8);

  if (sim.shakeTimer > 0) {
    sim.shakeTimer = Math.max(0, sim.shakeTimer - dt);
    sim.shakeSeed += dt * 60;
  }
  if (sim.whiteFlashTimer > 0) sim.whiteFlashTimer = Math.max(0, sim.whiteFlashTimer - dt);
  if (sim.stumbleSquashTimer > 0) sim.stumbleSquashTimer = Math.max(0, sim.stumbleSquashTimer - dt);
  if (sim.redVignetteTimer > 0) sim.redVignetteTimer = Math.max(0, sim.redVignetteTimer - dt);

  // 60 ms stumble hit-stop freeze on frame 0
  if (sim.stumbleHitStopTimer > 0) {
    sim.stumbleHitStopTimer = Math.max(0, sim.stumbleHitStopTimer - dt);
    syncFrozenPrevPositions(sim);
    return;
  }

  if (sim.invulnTimer > 0) sim.invulnTimer = Math.max(0, sim.invulnTimer - dt);
  if (sim.clawCooldownTimer > 0) sim.clawCooldownTimer = Math.max(0, sim.clawCooldownTimer - dt);
  if (sim.nudgeTimer > 0) sim.nudgeTimer = Math.max(0, sim.nudgeTimer - dt);
  if (sim.slideInTimer > 0) sim.slideInTimer = Math.max(0, sim.slideInTimer - dt);
  if (sim.swipeSpeedDipTimer > 0) sim.swipeSpeedDipTimer = Math.max(0, sim.swipeSpeedDipTimer - dt);
  if (sim.chargeTimer > 0) sim.chargeTimer = Math.max(0, sim.chargeTimer - dt);
  if (sim.magnetTimer > 0) sim.magnetTimer = Math.max(0, sim.magnetTimer - dt);
  if (sim.speedBurstTimer > 0) sim.speedBurstTimer = Math.max(0, sim.speedBurstTimer - dt);
  if (sim.bullMarketTimer > 0) {
    sim.bullMarketTimer = Math.max(0, sim.bullMarketTimer - dt);
    if (sim.bullMarketTimer === 0) {
      const ws = getDrawScale(sim);
      spawnPopup(
        sim.popupPool,
        getBullAnchorX(sim, 1),
        getGroundY(sim) - 190 * ws,
        'MARKET CLOSED',
        `+${sim.coins - sim.marketCoinsStart} COINS`,
        '#F2B24A',
      );
    }
  }

  // Visible bear: it surges at you when you slip (fast) and falls back when you play clean (slow)
  sim.prevBearVis = sim.bearVis;
  if (sim.bearLunge > 0) sim.bearLunge = Math.max(0, sim.bearLunge - dt / 0.4);
  if (sim.pokeTimer > 0) {
    const before = sim.pokeTimer;
    sim.pokeTimer = Math.max(0, sim.pokeTimer - dt);
    if (before > POKE_AT_SEC) {
      // Waiting on the bear's heels: breathing room, with a small snap-at-you pulse
      sim.bearVis = POKE_START_VIS + 0.015 * Math.sin((POKE_TOTAL_SEC - before) * 14);
      // keep the bear up on the bull's heels, fully on screen, until the poke
      sim.bearLunge = 0.8 + 0.2 * Math.sin((POKE_TOTAL_SEC - before) * 12);
    }
    if (before > POKE_AT_SEC && sim.pokeTimer <= POKE_AT_SEC) {
      // THE POKE: the bull jabs the bear, who flinches back and starts to chase
      const ws = getDrawScale(sim);
      sim.shakeTimer = Math.max(sim.shakeTimer, 0.2);
      sim.bearVis = POKE_START_VIS;
      sim.prevBearVis = POKE_START_VIS;
      spawnPopup(sim.popupPool, getBullAnchorX(sim, 1), getGroundY(sim) - 270 * ws, 'POKE!', 'THE BEAR IS ANGRY', '#C23B22');
    }
  }
  if (sim.pokeTimer > POKE_AT_SEC) {
    // hold (skip the easing below)
  } else {
    const diff = sim.gap - sim.bearVis;
    const rate = diff < 0 ? 9 : 2.4;
    sim.bearVis += diff * Math.min(1, dt * rate);
    if (Math.abs(sim.gap - sim.bearVis) < 0.0005) sim.bearVis = sim.gap;
  }

  // Passing your best distance: the flag goes behind you and the run celebrates once
  if (sim.bestDistance > 20 && sim.distanceScore >= sim.bestDistance) {
    const ws = getDrawScale(sim);
    spawnPopup(sim.popupPool, getBullAnchorX(sim, 1), getGroundY(sim) - 200 * ws, 'BEST DISTANCE!', 'YOU BEAT YOUR FLAG', '#2FD27A');
    sim.bestDistance = -sim.bestDistance;
  }

  // Missions (checked 4x per second)
  sim.missionClock += dt;
  if (sim.missionClock >= MISSION_CHECK_SEC) {
    sim.missionClock = 0;
    checkMissions(sim);
  }

  // Combo decay window (1.2 s)
  if (sim.comboTimer > 0) {
    sim.comboTimer = Math.max(0, sim.comboTimer - dt);
    if (sim.comboTimer === 0) {
      sim.combo = 1;
      sim.comboCoins = 0;
    }
  }

  // Trigger Charge when full and requested
  if (input.chargePressed) {
    triggerCharge(sim, eventsOut);
  }

  // Speed multiplier from stumble + claw swipe + Charge + pace + location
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
  const chargeMult = sim.chargeTimer > 0 ? CHARGE_SPEED_MULT : 1.0;
  const marketMult = sim.bullMarketTimer > 0 ? BULL_MARKET_SPEED_MULT : 1.0;
  sim.speedMultiplier =
    Math.min(stumbleMult, swipeMult) * sim.pace * chargeMult * marketMult * sim.locationSpeedMult;

  const inPlayState =
    sim.state === 'RUN' ||
    sim.state === 'JUMP' ||
    sim.state === 'DUCK' ||
    sim.state === 'STUMBLE' ||
    sim.state === 'SWIPE';

  if (inPlayState) {
    const bearRunClip = sim.clips['bear-run'];
    sim.bearRunClipTime += dt * Math.max(0.35, sim.speedMultiplier);
    sim.bearRunFrameIndex = Math.floor(sim.bearRunClipTime * bearRunClip.fps) % bearRunClip.frames;
    sim.sinceLastHitSec += dt;

    // Passive gap recovery after 3.0 s without a hit (+0.05/s * bearRegrowthMult)
    if (
      (sim.state === 'RUN' || sim.state === 'JUMP' || sim.state === 'DUCK') &&
      sim.sinceLastHitSec >= GAP_RECOVERY_DELAY_SEC &&
      sim.stumbleHoldTimer <= 0 &&
      sim.swipeSpeedDipTimer <= 0 &&
      sim.gap < 1.0 &&
      !(
        sim.gap <= CLAW_TRIGGER_GAP &&
        sim.gap > 0 &&
        sim.clawCooldownTimer <= 0 &&
        sim.invulnTimer <= 0 &&
        sim.chargeTimer <= 0
      )
    ) {
      sim.gap = Math.min(1.0, sim.gap + GAP_RECOVERY_PER_SEC * sim.bearRegrowthMult * dt);
    }
  }

  // Claw swipe rule (disabled during Charge)
  if (
    (sim.state === 'RUN' || sim.state === 'JUMP' || sim.state === 'DUCK') &&
    sim.chargeTimer <= 0 &&
    sim.gap <= CLAW_TRIGGER_GAP &&
    sim.gap > 0 &&
    sim.invulnTimer <= 0 &&
    sim.clawCooldownTimer <= 0 &&
    clipReady.swipe &&
    sim.bearRunFrameIndex === (sim.clips['bear-run'].swipeStart?.bearFrame ?? sim.bearRunFrameIndex)
  ) {
    triggerSwipe(sim, true, eventsOut);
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
        if (enterJump(sim)) pushSoundEvent(eventsOut, 'jump');
      } else if (input.duckHeld) {
        if (enterDuck(sim, false)) pushSoundEvent(eventsOut, 'duck');
      } else {
        const clip = sim.clips.run;
        sim.clipTime += dt * sim.speedMultiplier;
        sim.frameIndex = Math.floor(sim.clipTime * clip.fps) % clip.frames;
        checkHoofStrike(sim, clip, sim.runMaxBottomWorld);
        const stridePhase = ((sim.clipTime * clip.fps) / clip.frames) * Math.PI * 4;
        sim.cameraBobY = Math.sin(stridePhase) * CAMERA_BOB_AMP_PX * Math.min(1.2, sim.speedMultiplier);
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
      sim.clipTime += dt * Math.max(0.85, Math.min(1.25, sim.speedMultiplier));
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
      if (sim.duckSquashTimer > 0) sim.duckSquashTimer = Math.max(0, sim.duckSquashTimer - dt);
      if (input.jumpPressed) {
        if (enterJump(sim)) pushSoundEvent(eventsOut, 'jump');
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
      const useRunFallback = USE_RUN_HIT_REACTION && sim.surface !== 'dust';
      if (!useRunFallback && !sim.stumbleClipStarted && clipReady.stumble) {
        sim.stumbleClipStarted = true;
        sim.activeClip = 'stumble';
        sim.clipTime = 0;
        sim.frameIndex = 0;
        sim.wasAboveStrike = true;
      }
      if (sim.stumbleClipStarted) {
        const stumbleClip = sim.clips.stumble;
        const fpsOverride = stumbleClip.frames / STUMBLE_DURATION_SEC;
        sim.clipTime += dt;
        const idx = Math.floor(sim.clipTime * fpsOverride);
        if (idx >= stumbleClip.frames) {
          enterRun(sim, stumbleClip.next?.frame ?? 0);
        } else {
          sim.frameIndex = idx;
          checkHoofStrike(sim, stumbleClip, sim.stumbleMaxBottomWorld);
        }
      } else {
        const runClip = sim.clips.run;
        sim.activeClip = 'run';
        sim.clipTime += dt * (useRunFallback ? 0.45 : sim.speedMultiplier);
        sim.frameIndex = Math.floor(sim.clipTime * runClip.fps) % runClip.frames;
        checkHoofStrike(sim, runClip, sim.runMaxBottomWorld);
        const dur = useRunFallback ? 0.45 : STUMBLE_DURATION_SEC;
        if (sim.stumbleElapsed >= dur) enterRun(sim, 0);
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
        pushSoundEvent(eventsOut, 'hit');
        sim.shakeTimer = CLAW_SHAKE_SEC;
        sim.shakeDuration = CLAW_SHAKE_SEC;
        sim.shakeAmp = CLAW_SHAKE_AMP_PX;
        sim.redVignetteTimer = RED_VIGNETTE_SEC;
        sim.prevRedVignetteTimer = RED_VIGNETTE_SEC;
        sim.gap = Math.max(0, sim.gap - CLAW_GAP_COST);
        sim.swipeSpeedDipTimer = CLAW_SPEED_DIP_SEC;
        sim.sinceLastHitSec = 0;
        spawnDustBurst(sim, getBullAnchorX(sim, 1) - 18 * getDrawScale(sim), getGroundY(sim));
      }

      if (idx >= swipeClip.frames) {
        if (sim.gap <= 0.0001) {
          enterCaught(sim, clipReady.caught, eventsOut);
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
      sim.caughtScrollTimer = Math.min(CAUGHT_SCROLL_EASE_SEC, sim.caughtScrollTimer + dt);
      const easeFrac = sim.caughtScrollTimer / CAUGHT_SCROLL_EASE_SEC;
      const inv = 1 - easeFrac;
      sim.scrollSpeed = sim.caughtStartSpeed * inv * inv;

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

  // Advance street scroll & distance score (during active run)
  const worldScale = getDrawScale(sim);
  const yGround = getGroundY(sim);
  const scrollStep = sim.scrollSpeed * dt;
  sim.scrollDistance += scrollStep;
  if (sim.director.enabled && inPlayState) {
    sim.distanceScore += scrollStep / Math.max(1, worldScale * 22);
  }

  // Update Charge afterimages
  if (sim.chargeTimer > 0 && (sim.state === 'RUN' || sim.state === 'JUMP' || sim.state === 'DUCK')) {
    sim.afterimageCooldown -= dt;
    if (sim.afterimageCooldown <= 0) {
      sim.afterimageCooldown = 0.055;
      let slot = sim.afterimages[0];
      for (let i = 0; i < sim.afterimages.length; i++) {
        if (!sim.afterimages[i].active) {
          slot = sim.afterimages[i];
          break;
        }
        if (sim.afterimages[i].age > slot.age) slot = sim.afterimages[i];
      }
      slot.active = true;
      slot.clip = sim.activeClip === 'jump' ? 'jump' : sim.activeClip === 'duck' ? 'duck' : 'run';
      slot.frame = sim.frameIndex;
      slot.x = getBullAnchorX(sim, 1);
      slot.age = 0;
      slot.maxAge = 0.22;
    }
  }
  for (let i = 0; i < sim.afterimages.length; i++) {
    const a = sim.afterimages[i];
    if (!a.active) continue;
    a.age += dt;
    a.x -= sim.scrollSpeed * 0.45 * dt;
    if (a.age >= a.maxAge) a.active = false;
  }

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

  // Update dust particles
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
      p.x += (p.vx - sim.scrollSpeed * 0.85) * dt;
      p.y += p.vy * dt;
      p.vy *= 0.93;
    } else if (p.kind === 'burst') {
      p.x += (p.vx - sim.scrollSpeed * 0.35) * dt;
      p.y += p.vy * dt;
      p.vy += gravity * 0.25 * dt;
      p.vx *= 0.96;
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

  // Update debris pieces
  for (let i = 0; i < sim.debrisPool.length; i++) {
    const d = sim.debrisPool[i];
    if (!d.active) continue;
    d.prevX = d.x;
    d.prevY = d.y;
    d.age += dt;
    if (d.age >= d.maxAge) {
      d.active = false;
      continue;
    }
    d.vy += gravity * 1.15 * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.rot += d.vrot * dt;
  }

  // Update green candle particles
  for (let i = 0; i < sim.candlePool.length; i++) {
    const c = sim.candlePool[i];
    if (!c.active) continue;
    c.prevX = c.x;
    c.prevY = c.y;
    c.age += dt;
    if (c.age >= c.maxAge) {
      c.active = false;
      continue;
    }
    c.x -= sim.scrollSpeed * 0.5 * dt;
    c.y += c.vy * dt;
  }

  // Update floating popups
  for (let i = 0; i < sim.popupPool.length; i++) {
    const pop = sim.popupPool[i];
    if (!pop.active) continue;
    pop.prevY = pop.y;
    pop.age += dt;
    pop.y -= 52 * worldScale * dt;
    if (pop.age >= pop.maxAge) pop.active = false;
  }

  // Update hitbox
  updateHitbox(sim);

  // Move test box & check collision
  if (sim.testBox.active) {
    sim.testBox.prevX = sim.testBox.x;
    sim.testBox.x -= sim.scrollSpeed * dt;
    recomputeTestBoxVertical(sim);

    if (
      (sim.state === 'RUN' || sim.state === 'JUMP' || sim.state === 'DUCK' || sim.state === 'SWIPE') &&
      sim.invulnTimer <= 0 &&
      rectsOverlap(sim.hitbox, sim.testBox)
    ) {
      triggerStumble(sim, clipReady.stumble, false, clipReady.caught, eventsOut);
    } else if (sim.testBox.x + sim.testBox.w < -40) {
      sim.testBox.active = false;
    }
  }

  // Pattern Director: spawn obstacles, coins, Gold Bars, Shield/Magnet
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
        pace: sim.pace,
        runBodyH: clipWorldH(sim.clips.run) * HITBOX_RUN_HEIGHT_FRAC * worldScale,
        pickups: sim.pickupSpawner,
      },
      dt,
    );
  }

  // Move pickups + Magnet pull + pickup collection
  const hb = sim.hitbox;
  const bullCx = hb.x + hb.w * 0.5;
  const bullCy = hb.y + hb.h * 0.5;
  const magnetR = MAGNET_RADIUS_WORLD * worldScale;
  const pickupPad = 14 * worldScale;

  for (let i = 0; i < sim.pickups.length; i++) {
    const p = sim.pickups[i];
    if (!p.active) continue;
    p.prevX = p.x;
    p.prevY = p.y;
    p.phase += dt * 6.5;

    // Magnet pulls coins & Gold Bars within radius
    if (sim.magnetTimer > 0 && (p.kind === 'coin' || p.kind === 'goldBar') && playing) {
      const dx = bullCx - p.x;
      const dy = bullCy - p.y;
      const distSq = dx * dx + dy * dy;
      if (p.magnetized || distSq < magnetR * magnetR) {
        p.magnetized = true;
        const dist = Math.max(1, Math.sqrt(distSq));
        const pullSpeed = (sim.scrollSpeed * 1.4 + 420 * worldScale);
        p.x += (dx / dist) * pullSpeed * dt;
        p.y += (dy / dist) * pullSpeed * dt;
      } else {
        p.x -= sim.scrollSpeed * dt;
      }
    } else {
      p.x -= sim.scrollSpeed * dt;
    }

    // Check collection overlap with bull hitbox
    if (playing) {
      const r = p.radius + pickupPad;
      if (
        p.x + r > hb.x &&
        p.x - r < hb.x + hb.w &&
        p.y + r > hb.y &&
        p.y - r < hb.y + hb.h
      ) {
        p.active = false;
        if (p.kind === 'coin') {
          awardCoinValue(sim, 1, false, eventsOut);
          if (p.groupId > 0) {
            const grp = findCoinGroup(sim, p.groupId);
            if (grp && !grp.resolved) {
              grp.collected++;
              if (grp.collected >= grp.total && grp.missed === 0) {
                grp.resolved = true;
                grp.active = false;
                sim.perfectArcs++;
                sim.gap = Math.min(1, sim.gap + PERFECT_ARC_GAP_GAIN);
                sim.slowMoTimer = SLOW_MO_DURATION_SEC;
                spawnPopup(sim.popupPool, bullCx, hb.y - 12 * worldScale, 'PERFECT!', '+100', '#2FD27A');
                pushSoundEvent(eventsOut, 'perfectArc');
              }
            }
          }
        } else if (p.kind === 'goldBar') {
          awardCoinValue(sim, 10, true, eventsOut);
          spawnPopup(sim.popupPool, bullCx, hb.y - 16 * worldScale, 'GOLD BAR!', '+10 COINS', '#F2B24A');
        } else if (p.kind === 'shield') {
          sim.hasShield = true;
          spawnPopup(sim.popupPool, bullCx, hb.y - 16 * worldScale, 'SHIELD!', 'ABSORBS 1 HIT', '#F2B24A');
          pushSoundEvent(eventsOut, 'pickup');
        } else if (p.kind === 'magnet') {
          sim.magnetTimer = MAGNET_DURATION_SEC;
          spawnPopup(sim.popupPool, bullCx, hb.y - 16 * worldScale, 'MAGNET!', '8S COIN PULL', '#2FD27A');
          pushSoundEvent(eventsOut, 'pickup');
        }
        continue;
      }
    }

    // Off-screen left -> missed
    if (p.x < -80 * Math.max(0.4, worldScale)) {
      if (p.kind === 'coin' && p.groupId > 0) {
        const grp = findCoinGroup(sim, p.groupId);
        if (grp) {
          grp.missed++;
          if (grp.collected + grp.missed >= grp.total) {
            grp.resolved = true;
            grp.active = false;
          }
        }
      }
      p.active = false;
    }
  }

  // Move obstacles, track close calls, and resolve collisions (Charge > Shield > Stumble)
  moveObstacles(sim.obstacles, dt, sim.scrollSpeed, worldScale);
  const closeCallMaxPx = 28 * worldScale;

  if (playing) {
    for (let i = 0; i < sim.obstacles.length; i++) {
      const o = sim.obstacles[i];
      if (!o.active || o.hit) continue;
      const r = obstacleRect(o, worldScale, sim.obstacleRect);

      const overlaps =
        hb.x < r.x + r.w && hb.x + hb.w > r.x && hb.y < r.y + r.h && hb.y + hb.h > r.y;

      if (overlaps) {
        if (sim.chargeTimer > 0) {
          // Charge smashes every obstacle into flying debris with zero damage/combo loss!
          o.hit = true;
          o.active = false;
          spawnDebrisBurst(sim.debrisPool, r.x + r.w * 0.5, r.y + r.h * 0.5, debrisColors(o.kind), worldScale, () =>
            nextRand(sim),
          );
          sim.shakeTimer = 0.1;
          sim.shakeDuration = 0.1;
          sim.shakeAmp = 5;
          sim.smashesThisCharge++;
          if (sim.smashesThisCharge > sim.smashesOneCharge) sim.smashesOneCharge = sim.smashesThisCharge;
          spawnPopup(sim.popupPool, r.x + r.w * 0.5, r.y - 10 * worldScale, 'SMASH!', '', '#F2B24A');
          pushSoundEvent(eventsOut, 'smash');
          eventsOut.vibrateMs = 35;
          continue;
        }

        if (sim.invulnTimer > 0) continue;

        if (sim.hasShield) {
          // Shield absorbs 1 hit cleanly, no gap loss, no combo loss!
          sim.hasShield = false;
          sim.invulnTimer = 0.65;
          o.hit = true;
          o.active = false;
          spawnDebrisBurst(sim.debrisPool, r.x + r.w * 0.5, r.y + r.h * 0.5, debrisColors(o.kind), worldScale, () =>
            nextRand(sim),
          );
          sim.shakeTimer = 0.12;
          sim.shakeDuration = 0.12;
          sim.shakeAmp = 5;
          spawnPopup(sim.popupPool, bullCx, hb.y - 14 * worldScale, 'SHIELDED!', 'NO DAMAGE', '#F2B24A');
          pushSoundEvent(eventsOut, 'shieldBreak');
          eventsOut.vibrateMs = 45;
          break;
        }

        // CHARGE auto-save: a FULL ring is a life. The ring is spent, the obstacle is smashed, the run goes on.
        if (sim.chargeMeter >= CHARGE_MAX && sim.chargeTimer <= 0) {
          sim.chargeMeter = 0;
          sim.invulnTimer = 0.7;
          sim.saves++;
          sim.gap = Math.min(1, sim.gap + AUTO_SAVE_GAP_GAIN);
          o.hit = true;
          o.active = false;
          spawnDebrisBurst(sim.debrisPool, r.x + r.w * 0.5, r.y + r.h * 0.5, debrisColors(o.kind), worldScale, () =>
            nextRand(sim),
          );
          sim.shakeTimer = 0.16;
          sim.shakeDuration = 0.16;
          sim.shakeAmp = 6;
          sim.whiteFlashTimer = 0.12;
          sim.prevWhiteFlashTimer = 0.12;
          spawnPopup(sim.popupPool, bullCx, hb.y - 14 * worldScale, 'SAVED!', 'CHARGE SPENT', '#F2B24A');
          pushSoundEvent(eventsOut, 'shieldBreak');
          eventsOut.vibrateMs = 50;
          break;
        }

        // Normal hit -> stumble
        o.hit = true;
        o.active = false;
        spawnDebrisBurst(sim.debrisPool, r.x + r.w * 0.5, r.y + r.h * 0.5, debrisColors(o.kind), worldScale, () =>
          nextRand(sim),
        );
        spawnDustBurst(sim, r.x + r.w * 0.5, r.y + r.h);
        triggerStumble(sim, clipReady.stumble, false, clipReady.caught, eventsOut);
        break;
      }

      // Track vertical clearance while horizontally passing the bull for Close Call (+25)
      if (!o.cleared) {
        const horizOverlap = hb.x < r.x + r.w && hb.x + hb.w > r.x;
        if (horizOverlap) {
          let vertGap = Infinity;
          if (hb.y + hb.h <= r.y) {
            vertGap = r.y - (hb.y + hb.h); // jumped right over
          } else if (r.y + r.h <= hb.y) {
            vertGap = hb.y - (r.y + r.h); // ducked right under
          }
          if (vertGap >= 0 && vertGap < o.minClearance) {
            o.minClearance = vertGap;
          }
        } else if (r.x + r.w < hb.x) {
          o.cleared = true;
          if (isOverheadObstacle(o.kind) && o.minClearance < Infinity) sim.slides++;
          if (o.minClearance <= closeCallMaxPx && sim.chargeTimer <= 0) {
            sim.closeCalls++;
            sim.gap = Math.min(1, sim.gap + CLOSE_CALL_GAP_GAIN);
            spawnPopup(sim.popupPool, bullCx, hb.y - 14 * worldScale, 'CLOSE!', '+25', '#F2B24A');
            pushSoundEvent(eventsOut, 'closeCall');
          }
        }
      }
    }
  }
}

function syncFrozenPrevPositions(sim: SimulationState): void {
  for (let i = 0; i < sim.speedStreaks.length; i++) sim.speedStreaks[i].prevX = sim.speedStreaks[i].x;
  if (sim.testBox.active) sim.testBox.prevX = sim.testBox.x;
  for (let i = 0; i < sim.obstacles.length; i++) sim.obstacles[i].prevX = sim.obstacles[i].x;
  for (let i = 0; i < sim.pickups.length; i++) {
    if (!sim.pickups[i].active) continue;
    sim.pickups[i].prevX = sim.pickups[i].x;
    sim.pickups[i].prevY = sim.pickups[i].y;
  }
  for (let i = 0; i < sim.dustPool.length; i++) {
    const p = sim.dustPool[i];
    if (!p.active) continue;
    p.prevX = p.x;
    p.prevY = p.y;
  }
  for (let i = 0; i < sim.debrisPool.length; i++) {
    const d = sim.debrisPool[i];
    if (!d.active) continue;
    d.prevX = d.x;
    d.prevY = d.y;
  }
}
