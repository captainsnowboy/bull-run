/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { ControlsDeck } from './components/ControlsDeck';
import { DebugPanel, type DebugAction } from './components/DebugPanel';
import { Hud, type RunResultSummary } from './components/Hud';
import { StartScreen } from './components/StartScreen';
import {
  AssetManager,
  chooseDesiredTier,
  getTierQueryOverride,
  lowerTier,
} from './game/assets';
import {
  computeUnlocks,
  getDailySeed,
  getLocationDef,
  loadBestScore,
  loadDailyBest,
  loadHasFirstJumped,
  loadSavedLocation,
  loadWeeklyState,
  markFirstJumped,
  recordWeeklyScore,
  saveBestScore,
  saveDailyBest,
  saveLocation,
  type WeeklyChallengeInfo,
} from './game/meta';
import { PerfTracker } from './game/perf';
import { loadBestDistance, loadMissions, rotateMissions, saveBestDistance } from './game/missions';
import { RunnerRenderer } from './game/renderer';
import {
  computePace,
  createSimulation,
  DEFAULT_SIM_CONFIG,
  enterCaught,
  enterDuck,
  enterJump,
  enterRun,
  FIXED_DT,
  getAnchorX,
  getDrawScale,
  getRunDrawWidthCss,
  getTotalScore,
  liftAtScaled,
  MAX_ACCUM_DT,
  MAX_SUBSTEPS,
  replaceClipsManifest,
  resizeSimulation,
  restartRun,
  setGap,
  spawnTestBox,
  stepSimulation,
  triggerStumble,
  triggerSwipe,
  type ClipReadyFlags,
  type SimInput,
  type SimStepEvents,
  type SimulationState,
} from './game/simulation';
import { SoundEngine, type SoundEvent } from './game/sound';
import type {
  AssetTier,
  PerfSnapshot,
  RunnerState,
  SimConfig,
  TestBoxHeight,
} from './game/types';
import { ENV_NAMES, type EnvName } from './game/world';

function isDebugParamEnabled(): boolean {
  const params = new URLSearchParams(window.location.search);
  const dbg = params.get('debug');
  return dbg === '1' || dbg === 'perf' || dbg === 'true';
}

function getEnvQueryParam(): EnvName | null {
  const raw = new URLSearchParams(window.location.search).get('env');
  if (raw && (ENV_NAMES as readonly string[]).includes(raw)) {
    return raw as EnvName;
  }
  return null;
}

const INITIAL_PERF: PerfSnapshot = {
  currentFps: 0,
  avgFps: 0,
  low1Fps: 0,
  frameTimeMs: 16.7,
  dpr: 1,
  tier: 'sd',
  tierReason: 'sd',
  residentMB: 0,
  residentClipCount: 0,
  gate: {
    status: 'measuring',
    elapsedRunSec: 0,
    avgFps: 0,
    low1Fps: 0,
    fallbackApplied: null,
    message: 'Measuring 10.0s in RUN...',
  },
};

/** Named difficulty band for the results screen (matches the pace curve). */
function getBandName(runSec: number): string {
  if (runSec >= 120) return 'ENDGAME';
  if (runSec >= 60) return 'FAST';
  if (runSec >= 20) return 'MEDIUM';
  return 'WARM-UP';
}

export default function App() {
  const containerRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<SimulationState | null>(null);
  const assetsRef = useRef<AssetManager | null>(null);
  const perfRef = useRef<PerfTracker>(new PerfTracker());
  const soundRef = useRef<SoundEngine | null>(null);
  if (!soundRef.current) {
    soundRef.current = new SoundEngine();
  }

  const dprCapRef = useRef<number>(3);
  const dprUsedRef = useRef<number>(1);
  const maxTierRef = useRef<AssetTier | null>(null);
  const rendererRef = useRef<RunnerRenderer | null>(null);
  const envQueryRef = useRef<EnvName | null>(getEnvQueryParam());
  const tierOverrideRef = useRef(getTierQueryOverride());

  const [selectedEnv, setSelectedEnv] = useState<EnvName>(() => {
    return envQueryRef.current ?? loadSavedLocation();
  });
  const selectedEnvRef = useRef<EnvName>(selectedEnv);
  selectedEnvRef.current = selectedEnv;

  const [dailyMode, setDailyMode] = useState(false);
  const dailyModeRef = useRef(false);
  dailyModeRef.current = dailyMode;

  const [muted, setMuted] = useState<boolean>(() => soundRef.current?.isMuted() ?? false);
  const [weekly, setWeekly] = useState<WeeklyChallengeInfo>(() => loadWeeklyState());
  const [missions, setMissions] = useState<string[]>(() => loadMissions());
  const missionsRef = useRef<string[]>(missions);
  const attemptRef = useRef(0);
  const [dailyBest, setDailyBest] = useState<number>(() => loadDailyBest(selectedEnv));
  const hasFirstJumpedRef = useRef<boolean>(loadHasFirstJumped());

  const snapshotCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef<'ready' | 'playing'>('ready');
  const pausedRef = useRef(false);
  const gameRef = useRef({
    runTime: 0,
    best: loadBestScore(),
    finalized: false,
    prevState: 'RUN' as RunnerState,
    baseSpeed: 0,
    introUntil: 0,
    paceMilestone: 0,
    fasterCueUntil: 0,
  });

  const [ui, setUi] = useState<{
    phase: 'ready' | 'playing';
    paused: boolean;
    score: number;
    best: number;
    coins: number;
    combo: number;
    chargeMeter: number;
    chargeActive: boolean;
    chargeRatio: number;
    hasShield: boolean;
    magnetSec: number;
    fasterCueActive: boolean;
    marketSec: number;
    attempt: number;
    introActive: boolean;
    showFirstJumpHint: boolean;
    result: RunResultSummary | null;
  }>({
    phase: 'ready',
    paused: false,
    score: 0,
    best: gameRef.current.best,
    coins: 0,
    combo: 1,
    chargeMeter: 0,
    chargeActive: false,
    chargeRatio: 0,
    hasShield: false,
    magnetSec: 0,
    fasterCueActive: false,
    marketSec: 0,
    attempt: 0,
    introActive: false,
    showFirstJumpHint: false,
    result: null,
  });

  const inputStateRef = useRef({
    jumpQueued: false,
    chargeQueued: false,
    restartQueued: false,
    keyDuckHeld: false,
    deckDuckHeld: false,
    pointerDuckHeld: false,
    activePointerId: null as number | null,
    pointerStartY: 0,
    pointerSwipeTriggered: false,
  });

  const renderOptsRef = useRef({
    showAnchorAndGround: false,
    showHitbox: false,
  });

  const debugEnabledRef = useRef<boolean>(isDebugParamEnabled());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState<boolean>(() => debugEnabledRef.current);
  const [config, setConfig] = useState<SimConfig>({ ...DEFAULT_SIM_CONFIG });
  const [showAnchorAndGround, setShowAnchorAndGround] = useState(false);
  const [showHitbox, setShowHitbox] = useState(false);
  const [testBoxHeight, setTestBoxHeight] = useState<TestBoxHeight>('low');
  const [perf, setPerf] = useState<PerfSnapshot>(INITIAL_PERF);
  const [hudState, setHudState] = useState<{
    state: RunnerState;
    frameIndex: number;
    liftPx: number;
    drawScale: number;
    anchorX: number;
    gap: number;
    pace: number;
    speedMultiplier: number;
    clawCooldown: number;
    stumbleMissing: boolean;
    showGameOverPanel: boolean;
    canTapRestart: boolean;
  }>({
    state: 'RUN',
    frameIndex: 0,
    liftPx: 0,
    drawScale: 1,
    anchorX: 0,
    gap: 1,
    pace: 0.42,
    speedMultiplier: 0.42,
    clawCooldown: 0,
    stumbleMissing: false,
    showGameOverPanel: false,
    canTapRestart: false,
  });

  useEffect(() => {
    renderOptsRef.current.showAnchorAndGround = showAnchorAndGround;
    renderOptsRef.current.showHitbox = showHitbox;
  }, [showAnchorAndGround, showHitbox]);

  const applyCanvasSize = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas) return;

    const cssW = Math.max(1, Math.round(container ? container.clientWidth : window.innerWidth));
    const cssH = Math.max(1, Math.round(container ? container.clientHeight : window.innerHeight));
    const dprUsed = Math.min(window.devicePixelRatio || 1, dprCapRef.current);
    dprUsedRef.current = dprUsed;

    canvas.width = Math.round(cssW * dprUsed);
    canvas.height = Math.round(cssH * dprUsed);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dprUsed, 0, 0, dprUsed, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'medium';
    }

    perfRef.current.setDpr(dprUsed);

    const sim = simRef.current;
    if (sim) {
      resizeSimulation(sim, cssW, cssH);
      const assets = assetsRef.current;
      if (assets) {
        const wantPx = getRunDrawWidthCss(sim) * dprUsed;
        const desired = chooseDesiredTier(wantPx, tierOverrideRef.current, maxTierRef.current);
        if (desired.tier !== assets.tier) {
          void assets.switchTier(desired.tier, desired.reason).then((switched) => {
            if (switched && simRef.current) {
              replaceClipsManifest(simRef.current, assets.clips);
              perfRef.current.setTierInfo(assets.tier, assets.tierReason);
            }
          });
        }
      }
    }
  }, []);

  const beginRunInternal = useCallback((env: EnvName, isDaily: boolean) => {
    const sim = simRef.current;
    if (!sim) return;
    soundRef.current?.unlock();
    soundRef.current?.play('ui');

    const loc = getLocationDef(env);
    const seed = isDaily
      ? getDailySeed(env)
      : ((Math.random() * 4294967295) >>> 0) || 0x1badf00d;

    rendererRef.current?.setEnv(env);
    perfRef.current.markChange();
    sim.unlocks = computeUnlocks(gameRef.current.best);
    restartRun(sim, {
      seed,
      speedMult: loc.speedMult,
      bearRegrowthMult: loc.bearRegrowthMult,
      overheadFreqMult: loc.overheadFreqMult,
      coinShowWeight: loc.coinShowWeight,
    });

    const g = gameRef.current;
    if (g.baseSpeed === 0) g.baseSpeed = DEFAULT_SIM_CONFIG.baseScrollSpeedPx;
    sim.config.baseScrollSpeedPx = g.baseSpeed;
    g.runTime = 0;
    g.paceMilestone = 0;
    g.fasterCueUntil = 0;
    sim.pace = computePace(0);

    const skip = Number(new URLSearchParams(window.location.search).get('skip') || 0);
    if (skip > 0) {
      sim.director.time = skip;
      g.runTime = skip;
      sim.pace = computePace(skip);
      g.paceMilestone = skip >= 130 ? 3 : skip >= 70 ? 2 : skip >= 25 ? 1 : 0;
    }

    // Missions, best-distance flag, attempt counter
    sim.missionsActive = missionsRef.current.slice();
    sim.missionsDone = [];
    sim.bestDistance = loadBestDistance();
    attemptRef.current += 1;

    g.finalized = false;
    g.prevState = 'RUN';
    g.introUntil = performance.now() + 1600;
    pausedRef.current = false;
    phaseRef.current = 'playing';

    setUi((u) => ({
      ...u,
      phase: 'playing',
      paused: false,
      score: 0,
      coins: 0,
      combo: 1,
      chargeMeter: 0,
      chargeActive: false,
      chargeRatio: 0,
      hasShield: false,
      magnetSec: 0,
      fasterCueActive: false,
      marketSec: 0,
      attempt: attemptRef.current,
      introActive: true,
      showFirstJumpHint: !hasFirstJumpedRef.current,
      result: null,
    }));
  }, []);

  const startRun = useCallback(() => {
    beginRunInternal(selectedEnvRef.current, dailyModeRef.current);
  }, [beginRunInternal]);

  const handleSelectEnv = useCallback((env: EnvName) => {
    soundRef.current?.unlock();
    soundRef.current?.play('ui');
    setSelectedEnv(env);
    selectedEnvRef.current = env;
    saveLocation(env);
    setDailyBest(loadDailyBest(env));
    rendererRef.current?.setEnv(env);
  }, []);

  const handleToggleDaily = useCallback(() => {
    soundRef.current?.unlock();
    soundRef.current?.play('ui');
    setDailyMode((v) => !v);
  }, []);

  const handleToggleMute = useCallback(() => {
    const next = soundRef.current?.toggleMute() ?? false;
    setMuted(next);
  }, []);

  const togglePause = useCallback(() => {
    if (phaseRef.current !== 'playing') return;
    if (simRef.current && (simRef.current.state === 'CAUGHT' || simRef.current.state === 'CAUGHT_HOLD')) {
      return;
    }
    soundRef.current?.unlock();
    soundRef.current?.play('ui');
    pausedRef.current = !pausedRef.current;
    inputStateRef.current.pointerDuckHeld = false;
    inputStateRef.current.keyDuckHeld = false;
    inputStateRef.current.deckDuckHeld = false;
    setUi((u) => ({ ...u, paused: pausedRef.current }));
  }, []);

  const handleQuitToStart = useCallback(() => {
    soundRef.current?.unlock();
    soundRef.current?.play('ui');
    const sim = simRef.current;
    attemptRef.current = 0;
    pausedRef.current = false;
    phaseRef.current = 'ready';
    inputStateRef.current.pointerDuckHeld = false;
    inputStateRef.current.keyDuckHeld = false;
    inputStateRef.current.deckDuckHeld = false;
    if (sim) {
      restartRun(sim);
      sim.director.enabled = false;
      sim.pace = computePace(0);
      sim.locationSpeedMult = 1;
    }
    setUi((u) => ({
      ...u,
      phase: 'ready',
      paused: false,
      result: null,
      fasterCueActive: false,
      introActive: false,
      showFirstJumpHint: false,
    }));
  }, []);

  const queueJump = useCallback(() => {
    soundRef.current?.unlock();
    if (!hasFirstJumpedRef.current) {
      hasFirstJumpedRef.current = true;
      markFirstJumped();
    }
    inputStateRef.current.jumpQueued = true;
  }, []);

  const queueCharge = useCallback(() => {
    soundRef.current?.unlock();
    inputStateRef.current.chargeQueued = true;
  }, []);

  const setDeckDodge = useCallback((held: boolean) => {
    soundRef.current?.unlock();
    inputStateRef.current.deckDuckHeld = held;
  }, []);

  // Load assets and run 60 Hz fixed-timestep loop
  useEffect(() => {
    let cancelled = false;
    let rafId = 0;

    const assets = new AssetManager();
    assetsRef.current = assets;
    assets.onDecoded = () => perfRef.current.markChange();

    const initW = Math.max(
      1,
      containerRef.current ? containerRef.current.clientWidth : window.innerWidth,
    );
    const initH = Math.max(
      1,
      containerRef.current ? containerRef.current.clientHeight : window.innerHeight,
    );
    const initDpr = Math.min(window.devicePixelRatio || 1, dprCapRef.current);
    const estRunW = Math.min(0.335 * initW, DEFAULT_SIM_CONFIG.bullHFrac * initH * (293 / 275));
    const initialTierChoice = chooseDesiredTier(estRunW * initDpr, tierOverrideRef.current, null);

    assets
      .init(initialTierChoice.tier, initialTierChoice.reason)
      .then(() => {
        if (cancelled) {
          assets.dispose();
          return;
        }

        const sim = createSimulation(assets.clips, initW, initH, DEFAULT_SIM_CONFIG);
        sim.unlocks = computeUnlocks(gameRef.current.best);
        simRef.current = sim;
        setConfig({ ...sim.config });

        perfRef.current.setTierInfo(assets.tier, assets.tierReason);

        const renderer = new RunnerRenderer(assets);
        rendererRef.current = renderer;
        renderer.setEnv(selectedEnvRef.current);
        applyCanvasSize();
        setLoading(false);

        const ctx = canvasRef.current?.getContext('2d') ?? null;

        const stepInput: SimInput = {
          jumpPressed: false,
          duckHeld: false,
          chargePressed: false,
          restartPressed: false,
        };
        const clipReady: ClipReadyFlags = {
          stumble: false,
          swipe: false,
          caught: false,
          caughtHold: false,
        };
        const stepEvents: SimStepEvents = {
          vibrateMs: 0,
          sounds: new Array<SoundEvent>(8),
          soundCount: 0,
          comboForSound: 1,
        };

        let lastTime = performance.now();
        let accumulator = 0;
        let lastUiSync = lastTime;

        const loop = (now: number) => {
          if (cancelled) return;
          rafId = requestAnimationFrame(loop);

          const rawDtMs = now - lastTime;
          lastTime = now;

          if (rawDtMs > 0) {
            const action = perfRef.current.recordFrame(
              rawDtMs,
              sim.state,
              assets.tier,
              dprCapRef.current,
            );
            if (action === 'fallback_tier') {
              const lower = lowerTier(assets.tier) ?? 'sd';
              maxTierRef.current = lower;
              void assets.switchTier(lower, 'gate fallback').then((switched) => {
                if (switched && simRef.current) {
                  replaceClipsManifest(simRef.current, assets.clips);
                  perfRef.current.setTierInfo(assets.tier, assets.tierReason);
                  perfRef.current.markChange();
                }
              });
            } else if (action === 'lower_dpr') {
              dprCapRef.current = dprCapRef.current > 2.01 ? 2 : 1.5;
              applyCanvasSize();
              perfRef.current.markChange();
            }
          }

          // Preload reaction clips without blocking initial paint
          assets.prefetch('stumble');
          assets.prefetch('swipe');
          if (
            assets.tier !== 'fhd' ||
            sim.gap < 0.45 ||
            sim.hitsLanded >= 1 ||
            sim.state === 'CAUGHT' ||
            sim.state === 'CAUGHT_HOLD'
          ) {
            assets.prefetch('caught');
            assets.prefetch('caught-hold');
          } else if (sim.gap >= 0.6 && sim.hitsLanded < 1) {
            assets.release('caught');
            assets.release('caught-hold');
          }

          clipReady.stumble = assets.isLoaded('stumble');
          clipReady.swipe = assets.isLoaded('swipe');
          clipReady.caught = assets.isLoaded('caught');
          clipReady.caughtHold = assets.isLoaded('caught-hold');

          const paused = pausedRef.current;
          const clampedDtSec = paused ? 0 : Math.min(rawDtMs / 1000, MAX_ACCUM_DT);
          accumulator += clampedDtSec;

          const g = gameRef.current;
          if (g.baseSpeed === 0) g.baseSpeed = sim.config.baseScrollSpeedPx;
          const st = sim.state;
          if ((g.prevState === 'CAUGHT' || g.prevState === 'CAUGHT_HOLD') && st === 'RUN') {
            g.runTime = 0;
            g.paceMilestone = 0;
            g.fasterCueUntil = 0;
            g.finalized = false;
            sim.config.baseScrollSpeedPx = g.baseSpeed;
            setUi((u) => ({ ...u, result: null, score: 0, fasterCueActive: false }));
          }
          g.prevState = st;

          if (phaseRef.current === 'playing' && !paused) {
            const inPlay =
              st === 'RUN' || st === 'JUMP' || st === 'DUCK' || st === 'STUMBLE' || st === 'SWIPE';
            if (inPlay) {
              g.runTime += clampedDtSec;
              sim.config.baseScrollSpeedPx = g.baseSpeed;
              sim.pace = computePace(g.runTime);
              sim.director.enabled = true;

              // Subtle green FASTER cue + brief speed-line burst at 25 s, 70 s, 130 s (no interruption)
              const nextMilestone =
                g.runTime >= 130 ? 3 : g.runTime >= 70 ? 2 : g.runTime >= 25 ? 1 : 0;
              if (nextMilestone > g.paceMilestone) {
                g.paceMilestone = nextMilestone;
                g.fasterCueUntil = now + 1850;
                sim.speedBurstTimer = 1.25;
              }
            }
          } else {
            sim.director.enabled = false;
            sim.pace = computePace(0);
          }

          const inp = inputStateRef.current;
          let steps = 0;
          while (accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
            stepInput.jumpPressed = inp.jumpQueued;
            stepInput.chargePressed = inp.chargeQueued;
            stepInput.restartPressed = inp.restartQueued;
            stepInput.duckHeld = inp.keyDuckHeld || inp.deckDuckHeld || inp.pointerDuckHeld;
            inp.jumpQueued = false;
            inp.chargeQueued = false;
            inp.restartQueued = false;

            stepSimulation(sim, stepInput, clipReady, stepEvents, FIXED_DT);

            for (let s = 0; s < stepEvents.soundCount; s++) {
              soundRef.current?.play(stepEvents.sounds[s], stepEvents.comboForSound);
            }
            if (stepEvents.vibrateMs > 0) {
              try {
                if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                  navigator.vibrate(stepEvents.vibrateMs);
                }
              } catch {
                // ignore unsupported vibration
              }
            }

            accumulator -= FIXED_DT;
            steps++;
          }
          if (steps === MAX_SUBSTEPS && accumulator > FIXED_DT) {
            accumulator = 0;
          }

          const alpha = accumulator / FIXED_DT;
          if (ctx) {
            renderer.render(ctx, sim, alpha, dprUsedRef.current, renderOptsRef.current);
          }

          // Throttle React HUD sync (~8 Hz)
          if (now - lastUiSync >= 120) {
            lastUiSync = now;
            if (debugEnabledRef.current) {
              const resStats = assets.getResidentStats();
              perfRef.current.setResidentStats(resStats.residentMB, resStats.residentClipCount);
              perfRef.current.setTierInfo(assets.tier, assets.tierReason);
              setPerf(perfRef.current.getSnapshot());
            }

            const drawScale = getDrawScale(sim);
            const anchorX = getAnchorX(sim);
            const liftPx =
              sim.state === 'JUMP' ? liftAtScaled(sim.clips.jump, sim.frameIndex, drawScale) : 0;
            const totalScore = getTotalScore(sim);

            if (sim.state === 'CAUGHT_HOLD' && !g.finalized && phaseRef.current === 'playing') {
              g.finalized = true;
              // Capture a live snapshot of the game canvas for the Share Card
              const srcCanvas = canvasRef.current;
              if (srcCanvas && srcCanvas.width > 0 && srcCanvas.height > 0) {
                let snap = snapshotCanvasRef.current;
                if (!snap) {
                  snap = document.createElement('canvas');
                  snapshotCanvasRef.current = snap;
                }
                const targetW = Math.min(900, srcCanvas.width);
                const targetH = Math.max(1, Math.round((srcCanvas.height / srcCanvas.width) * targetW));
                snap.width = targetW;
                snap.height = targetH;
                const sctx = snap.getContext('2d');
                if (sctx) {
                  sctx.drawImage(srcCanvas, 0, 0, targetW, targetH);
                }
              }

              const isNewBest = totalScore > g.best;
              if (isNewBest) {
                g.best = totalScore;
                saveBestScore(g.best);
                sim.unlocks = computeUnlocks(g.best);
              }
              if (dailyModeRef.current) {
                saveDailyBest(selectedEnvRef.current, totalScore);
                setDailyBest(loadDailyBest(selectedEnvRef.current));
              }
              const wk = recordWeeklyScore(totalScore);
              setWeekly(wk.info);

              const resultSummary: RunResultSummary = {
                score: totalScore,
                best: g.best,
                isNewBest,
                weeklyBeaten: wk.info.completed,
                newlyBeatenWeekly: wk.newlyBeaten,
                distanceScore: sim.distanceScore,
                coinScore: sim.coinScore,
                coins: sim.coins,
                maxCombo: sim.maxCombo,
                closeCalls: sim.closeCalls,
                perfectArcs: sim.perfectArcs,
                env: selectedEnvRef.current,
                isDaily: dailyModeRef.current,
                missionsDone: sim.missionsDone.slice(),
                attempt: attemptRef.current,
                saves: sim.saves,
                markets: sim.bullMarketCount,
                bestDistanceBeaten: saveBestDistance(sim.distanceScore),
                band: getBandName(g.runTime),
              };
              const nextMissions = rotateMissions(missionsRef.current, sim.missionsDone);
              missionsRef.current = nextMissions;
              setMissions(nextMissions);
              setUi((u) => ({
                ...u,
                score: totalScore,
                best: g.best,
                fasterCueActive: false,
                result: resultSummary,
              }));
            }

            setUi((u) => {
              const introActive = g.introUntil > now;
              const fasterCueActive = g.fasterCueUntil > now && sim.state !== 'CAUGHT' && sim.state !== 'CAUGHT_HOLD';
              const showFirstJumpHint = !hasFirstJumpedRef.current && g.runTime > 0.3 && g.runTime < 12;
              const chargeActive = sim.chargeTimer > 0;
              const chargeRatio = chargeActive ? Math.min(1, sim.chargeTimer / 3.5) : 0;
              if (
                u.score === totalScore &&
                u.best === g.best &&
                u.coins === sim.coins &&
                u.combo === sim.combo &&
                u.chargeMeter === sim.chargeMeter &&
                u.chargeActive === chargeActive &&
                Math.abs(u.chargeRatio - chargeRatio) < 0.04 &&
                u.hasShield === sim.hasShield &&
                Math.ceil(u.magnetSec) === Math.ceil(sim.magnetTimer) &&
                u.paused === pausedRef.current &&
                u.fasterCueActive === fasterCueActive &&
                Math.ceil(u.marketSec) === Math.ceil(sim.bullMarketTimer) &&
                u.introActive === introActive &&
                u.showFirstJumpHint === showFirstJumpHint
              ) {
                return u;
              }
              return {
                ...u,
                score: totalScore,
                best: g.best,
                coins: sim.coins,
                combo: sim.combo,
                chargeMeter: sim.chargeMeter,
                chargeActive,
                chargeRatio,
                hasShield: sim.hasShield,
                magnetSec: sim.magnetTimer,
                paused: pausedRef.current,
                fasterCueActive,
                marketSec: sim.bullMarketTimer,
                introActive,
                showFirstJumpHint,
              };
            });

            setHudState({
              state: sim.state,
              frameIndex: sim.frameIndex,
              liftPx,
              drawScale,
              anchorX,
              gap: sim.gap,
              pace: sim.pace,
              speedMultiplier: sim.speedMultiplier,
              clawCooldown: sim.clawCooldownTimer,
              stumbleMissing: assets.isMissing('stumble'),
              showGameOverPanel: sim.state === 'CAUGHT_HOLD' && phaseRef.current === 'playing',
              canTapRestart: sim.state === 'CAUGHT_HOLD' && sim.caughtHoldElapsed >= 0.6,
            });
          }
        };

        rafId = requestAnimationFrame(loop);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load game assets');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      assets.dispose();
    };
  }, [applyCanvasSize]);

  // ResizeObserver + orientationchange + visualViewport resize
  useEffect(() => {
    const el = containerRef.current;
    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => applyCanvasSize());
      observer.observe(el);
    }
    const onResize = () => applyCanvasSize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, [applyCanvasSize]);

  // Auto-pause on visibilitychange AND window.blur
  useEffect(() => {
    const autoPause = () => {
      inputStateRef.current.keyDuckHeld = false;
      inputStateRef.current.pointerDuckHeld = false;
      inputStateRef.current.deckDuckHeld = false;
      inputStateRef.current.activePointerId = null;
      const sim = simRef.current;
      const isCaught = sim && (sim.state === 'CAUGHT' || sim.state === 'CAUGHT_HOLD');
      if (phaseRef.current === 'playing' && !pausedRef.current && !isCaught) {
        pausedRef.current = true;
        setUi((u) => ({ ...u, paused: true }));
      }
    };
    const onVis = () => {
      if (document.hidden) autoPause();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('blur', autoPause);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('blur', autoPause);
    };
  }, []);

  // Keyboard controls: Space/W/ArrowUp = Jump, S/ArrowDown/Shift = Dodge, Enter/E = Charge, P/Esc = Pause, R = Restart
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      soundRef.current?.unlock();

      if (e.code === 'KeyP' || e.code === 'Escape') {
        e.preventDefault();
        togglePause();
        return;
      }
      if (phaseRef.current === 'ready') {
        if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'Enter') {
          e.preventDefault();
          startRun();
        }
        return;
      }
      if (pausedRef.current) return;

      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        if (!e.repeat) queueJump();
      } else if (
        e.code === 'ArrowDown' ||
        e.code === 'KeyS' ||
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight'
      ) {
        e.preventDefault();
        inputStateRef.current.keyDuckHeld = true;
      } else if (e.code === 'Enter' || e.code === 'KeyE') {
        e.preventDefault();
        if (!e.repeat) queueCharge();
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        if (!e.repeat) {
          startRun();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (
        e.code === 'ArrowDown' ||
        e.code === 'KeyS' ||
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight'
      ) {
        inputStateRef.current.keyDuckHeld = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [queueCharge, queueJump, startRun, togglePause]);

  // Playfield pointer controls: tap upper playfield = jump, swipe down = dodge
  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      soundRef.current?.unlock();
      if (pausedRef.current || phaseRef.current !== 'playing') return;
      const sim = simRef.current;
      if (sim && (sim.state === 'CAUGHT' || sim.state === 'CAUGHT_HOLD')) return;

      const inp = inputStateRef.current;
      inp.activePointerId = e.pointerId;
      inp.pointerStartY = e.clientY;
      inp.pointerSwipeTriggered = false;
      queueJump();
    },
    [queueJump],
  );

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const inp = inputStateRef.current;
    if (inp.activePointerId !== e.pointerId) return;
    const dy = e.clientY - inp.pointerStartY;
    if (!inp.pointerSwipeTriggered && dy >= 28) {
      inp.pointerSwipeTriggered = true;
      inp.pointerDuckHeld = true;
    }
  }, []);

  const handlePointerUpOrCancel = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const inp = inputStateRef.current;
    if (inp.activePointerId !== e.pointerId) return;
    inp.activePointerId = null;
    inp.pointerDuckHeld = false;
    inp.pointerSwipeTriggered = false;
  }, []);

  // Debug panel handlers (preserved intact)
  const handleConfigChange = useCallback((patch: Partial<SimConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      const sim = simRef.current;
      if (sim) {
        sim.config = { ...next };
        resizeSimulation(sim, sim.viewportW, sim.viewportH);
      }
      return next;
    });
  }, []);

  const handleGapChange = useCallback((value: number) => {
    const sim = simRef.current;
    if (!sim) return;
    setGap(sim, value);
    setHudState((prev) => ({ ...prev, gap: sim.gap }));
  }, []);

  const handleTriggerAction = useCallback((action: DebugAction) => {
    const sim = simRef.current;
    const assets = assetsRef.current;
    if (!sim || !assets) return;

    switch (action) {
      case 'RUN':
        enterRun(sim, 0);
        break;
      case 'JUMP':
        enterJump(sim);
        break;
      case 'DUCK':
        if (sim.state === 'DUCK' && sim.debugForcedDuck) {
          enterRun(sim, 0);
        } else {
          enterDuck(sim, true);
        }
        break;
      case 'STUMBLE':
        assets.prefetch('stumble');
        triggerStumble(sim, assets.isLoaded('stumble'), true, assets.isLoaded('caught'));
        break;
      case 'SWIPE': {
        if (assets.isLoaded('swipe')) {
          triggerSwipe(sim, true);
        } else {
          assets.prefetch('swipe');
          setGap(sim, Math.min(sim.gap, 0.3));
          sim.clawCooldownTimer = 0;
          sim.invulnTimer = 0;
        }
        break;
      }
      case 'CAUGHT':
        assets.prefetch('caught');
        assets.prefetch('caught-hold');
        enterCaught(sim, assets.isLoaded('caught'));
        break;
      case 'RESTART':
        restartRun(sim);
        break;
    }
  }, []);

  const handleSpawnTestBox = useCallback(() => {
    const sim = simRef.current;
    const assets = assetsRef.current;
    if (!sim) return;
    assets?.prefetch('stumble');
    spawnTestBox(sim, testBoxHeight);
  }, [testBoxHeight]);

  const showControlsDeck =
    !loading &&
    !loadError &&
    ui.phase === 'playing' &&
    !ui.paused &&
    !hudState.showGameOverPanel &&
    hudState.state !== 'CAUGHT';

  return (
    <main
      ref={containerRef}
      className="relative h-[100svh] w-screen overflow-hidden select-none touch-none bg-[#242830]"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
    >
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none"
        aria-label="BULL RUN game canvas"
      />

      {loading && (
        <div className="pointer-events-none fixed inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-[#0E0D0C]">
          <div className="f-anton text-[50px] leading-none text-[var(--newsprint)] [text-shadow:4px_4px_0_var(--ink)]">
            BULL <span className="text-[var(--bronze)]">RUN</span>
          </div>
          <div className="h-[5px] w-44 overflow-hidden rounded-full border border-[var(--bronze)]/50 bg-[#1B1916]">
            <div className="animate-loader h-full w-20 rounded-full bg-[var(--bronze)]" />
          </div>
        </div>
      )}

      {loadError && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-[#0E0D0C]/92 p-6 text-center f-plex text-sm text-[var(--stamp)]">
          <div>{loadError}</div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-bronze !min-h-[40px]"
          >
            RELOAD
          </button>
        </div>
      )}

      {!loading && !loadError && debugEnabledRef.current && (
        <DebugPanel
          perf={perf}
          runnerState={hudState.state}
          frameIndex={hudState.frameIndex}
          liftPx={hudState.liftPx}
          drawScale={hudState.drawScale}
          anchorX={hudState.anchorX}
          gap={hudState.gap}
          pace={hudState.pace}
          speedMultiplier={hudState.speedMultiplier}
          clawCooldown={hudState.clawCooldown}
          stumbleMissing={hudState.stumbleMissing}
          panelOpen={panelOpen}
          onTogglePanel={() => setPanelOpen((v) => !v)}
          config={config}
          onConfigChange={handleConfigChange}
          onGapChange={handleGapChange}
          showAnchorAndGround={showAnchorAndGround}
          onToggleAnchorAndGround={() => setShowAnchorAndGround((v) => !v)}
          showHitbox={showHitbox}
          onToggleHitbox={() => setShowHitbox((v) => !v)}
          testBoxHeight={testBoxHeight}
          onChangeTestBoxHeight={setTestBoxHeight}
          onSpawnTestBox={handleSpawnTestBox}
          onTriggerAction={handleTriggerAction}
        />
      )}

      {!loading && !loadError && ui.phase === 'ready' && (
        <StartScreen
          bestScore={ui.best}
          selectedEnv={selectedEnv}
          envQueryOverride={envQueryRef.current}
          dailyMode={dailyMode}
          dailyBest={dailyBest}
          missions={missions}
          weekly={weekly}
          muted={muted}
          onSelectEnv={handleSelectEnv}
          onToggleDaily={handleToggleDaily}
          onToggleMute={handleToggleMute}
          onStartRun={startRun}
        />
      )}

      {!loading && !loadError && (
        <Hud
          phase={ui.phase}
          paused={ui.paused}
          score={ui.score}
          best={ui.best}
          coins={ui.coins}
          combo={ui.combo}
          gap={hudState.gap}
          hasShield={ui.hasShield}
          magnetSec={ui.magnetSec}
          chargeActive={ui.chargeActive}
          fasterCueActive={ui.fasterCueActive}
          marketSec={ui.marketSec}
          attempt={ui.attempt}
          env={selectedEnv}
          isDaily={dailyMode}
          introActive={ui.introActive}
          showFirstJumpHint={ui.showFirstJumpHint}
          muted={muted}
          showGameOver={hudState.showGameOverPanel}
          canTapRestart={hudState.canTapRestart}
          result={ui.result}
          getSceneSnapshot={() => snapshotCanvasRef.current}
          onPauseToggle={togglePause}
          onToggleMute={handleToggleMute}
          onQuitToStart={handleQuitToStart}
          onRunAgain={startRun}
        />
      )}

      <ControlsDeck
        visible={showControlsDeck}
        chargeMeter={ui.chargeMeter}
        chargeActive={ui.chargeActive}
        chargeRatio={ui.chargeRatio}
        onJump={queueJump}
        onDodgeChange={setDeckDodge}
        onCharge={queueCharge}
      />
    </main>
  );
}
