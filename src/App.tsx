/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { DebugPanel, type DebugAction } from './components/DebugPanel';
import { Hud } from './components/Hud';
import {
  AssetManager,
  chooseDesiredTier,
  getTierQueryOverride,
  lowerTier,
} from './game/assets';
import type { AssetTier } from './game/types';
import { PerfTracker } from './game/perf';
import { RunnerRenderer } from './game/renderer';
import {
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
  getTimeToTestBoxSec,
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
import type {
  PerfSnapshot,
  RunnerState,
  SimConfig,
  TestBoxHeight,
} from './game/types';

function isDebugParamEnabled(): boolean {
  const params = new URLSearchParams(window.location.search);
  const dbg = params.get('debug');
  return dbg === '1' || dbg === 'perf' || dbg === 'true';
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

const BEST_KEY = 'bulloncanton.best.v1';
function loadBest(): number {
  try {
    const v = Number(window.localStorage.getItem(BEST_KEY));
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}
function saveBest(v: number): void {
  try {
    window.localStorage.setItem(BEST_KEY, String(Math.floor(v)));
  } catch {
    /* storage can be blocked; best score is just a convenience */
  }
}
function nextRand(g: { rng: number }): number {
  g.rng = (Math.imul(g.rng ^ (g.rng >>> 15), 0x2c1b3c6d) + 0x297a2d39) >>> 0;
  return g.rng / 4294967296;
}

export default function App() {
  const containerRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<SimulationState | null>(null);
  const assetsRef = useRef<AssetManager | null>(null);
  const perfRef = useRef<PerfTracker>(new PerfTracker());

  // Step 1C: DPR capped at 2.5 (never left at 1)
  const dprCapRef = useRef<number>(3);
  const dprUsedRef = useRef<number>(1);
  const maxTierRef = useRef<AssetTier | null>(null);
  const rendererRef = useRef<RunnerRenderer | null>(null);

  // Game flow (title -> playing; pause; score)
  const phaseRef = useRef<'ready' | 'playing'>('ready');
  const pausedRef = useRef(false);
  const gameRef = useRef({
    startScroll: 0,
    runTime: 0,
    spawnTimer: 1.4,
    lastKind: 'low' as 'low' | 'high',
    sameKindCount: 0,
    meters: 0,
    best: 0,
    finalized: false,
    prevState: 'RUN' as RunnerState,
    baseSpeed: 0,
    hintUntil: 0,
    rng: 0x9e3779b9,
  });
  const [ui, setUi] = useState<{
    phase: 'ready' | 'playing';
    paused: boolean;
    meters: number;
    best: number;
    result: { meters: number; best: number; isNew: boolean } | null;
    showHints: boolean;
  }>({ phase: 'ready', paused: false, meters: 0, best: 0, result: null, showHints: false });
  const tierOverrideRef = useRef(getTierQueryOverride());

  const inputStateRef = useRef({
    jumpQueued: false,
    restartQueued: false,
    keyDuckHeld: false,
    pointerDuckHeld: false,
    activePointerId: null as number | null,
    pointerStartY: 0,
    pointerSwipeTriggered: false,
  });

  const renderOptsRef = useRef({
    showAnchorAndGround: false,
    showHitbox: false,
  });

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState<boolean>(() => isDebugParamEnabled());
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
    speedMultiplier: 1,
    clawCooldown: 0,
    stumbleMissing: false,
    showGameOverPanel: false,
    canTapRestart: false,
  });

  useEffect(() => {
    renderOptsRef.current.showAnchorAndGround = showAnchorAndGround;
    renderOptsRef.current.showHitbox = showHitbox;
  }, [showAnchorAndGround, showHitbox]);

  // Recompute backing store & re-check tier on resize / orientation change
  const applyCanvasSize = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas) return;

    const cssW = Math.max(
      1,
      Math.round(container ? container.clientWidth : window.innerWidth),
    );
    const cssH = Math.max(
      1,
      Math.round(container ? container.clientHeight : window.innerHeight),
    );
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
      ctx.imageSmoothingQuality = 'high';
    }

    perfRef.current.setDpr(dprUsed);

    const sim = simRef.current;
    if (sim) {
      resizeSimulation(sim, cssW, cssH);

      // Re-evaluate tier on resize (Step 1C §1.3)
      const assets = assetsRef.current;
      if (assets) {
        const wantPx = getRunDrawWidthCss(sim) * dprUsed;
        const desired = chooseDesiredTier(
          wantPx,
          tierOverrideRef.current,
          maxTierRef.current,
        );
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

  // Load assets and start 60 Hz fixed-timestep loop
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
    // Estimate initial run draw width in CSS px (~min(0.62*W, 0.40*H*(293/275)))
    const estRunW = Math.min(0.52 * initW, 0.33 * initH * (293 / 275));
    const initialTierChoice = chooseDesiredTier(
      estRunW * initDpr,
      tierOverrideRef.current,
      null,
    );

    assets
      .init(initialTierChoice.tier, initialTierChoice.reason)
      .then(() => {
        if (cancelled) {
          assets.dispose();
          return;
        }

        const sim = createSimulation(assets.clips, initW, initH, DEFAULT_SIM_CONFIG);
        simRef.current = sim;
        setConfig({ ...sim.config });

        perfRef.current.setTierInfo(assets.tier, assets.tierReason);

        const renderer = new RunnerRenderer(assets);
        rendererRef.current = renderer;
        const envParam = new URLSearchParams(window.location.search).get('env');
        if (envParam === 'day' || envParam === 'dawn' || envParam === 'night' || envParam === 'storm' || envParam === 'mud') {
          renderer.setEnv(envParam);
        }
        applyCanvasSize();
        setLoading(false);

        const ctx = canvasRef.current?.getContext('2d') ?? null;

        const stepInput: SimInput = {
          jumpPressed: false,
          duckHeld: false,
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
        };

        let lastTime = performance.now();
        let accumulator = 0;
        let lastUiSync = lastTime;

        const loop = (now: number) => {
          if (cancelled) return;
          rafId = requestAnimationFrame(loop);

          const rawDtMs = now - lastTime;
          lastTime = now;

          // Record frame timing & evaluate 10 s RUN gate (hd -> sd fallback, then DPR 1.5)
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

          // Preload every reaction sheet right after the core is ready, so a hit never
          // falls back to a still run frame. fhd keeps caught/caught-hold on demand (RAM).
          assets.prefetch('stumble');
          assets.prefetch('swipe');
          if (assets.tier !== 'fhd' || sim.gap < 0.45 || sim.hitsLanded >= 1 ||
              sim.state === 'CAUGHT' || sim.state === 'CAUGHT_HOLD') {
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

          // Run director: score, speed ramp, obstacle spawner (only while playing)
          const g = gameRef.current;
          if (g.baseSpeed === 0) g.baseSpeed = sim.config.baseScrollSpeedPx;
          const st = sim.state;
          if ((g.prevState === 'CAUGHT' || g.prevState === 'CAUGHT_HOLD') && st === 'RUN') {
            g.startScroll = sim.scrollDistance;
            g.runTime = 0;
            g.spawnTimer = 1.4;
            g.finalized = false;
            g.meters = 0;
            sim.config.baseScrollSpeedPx = g.baseSpeed;
            setUi((u) => ({ ...u, result: null, meters: 0 }));
          }
          g.prevState = st;
          if (phaseRef.current === 'playing' && !paused) {
            const inPlay =
              st === 'RUN' || st === 'JUMP' || st === 'DUCK' || st === 'STUMBLE' || st === 'SWIPE';
            if (inPlay) {
              g.runTime += clampedDtSec;
              sim.config.baseScrollSpeedPx = g.baseSpeed * (1 + Math.min(0.45, g.runTime / 160));
              // memecoin pace: slow first steps, then it rips (smoothstep over ~9 s)
              const u = Math.min(1, g.runTime / 9);
              sim.pace = 0.4 + 0.6 * (u * u * (3 - 2 * u));
              sim.director.enabled = true;
            }
            if (st !== 'CAUGHT' && st !== 'CAUGHT_HOLD') {
              g.meters = Math.max(0, (sim.scrollDistance - g.startScroll) / (getDrawScale(sim) * 80));
            }
          }

          if (phaseRef.current !== 'playing') {
            sim.director.enabled = false;
            sim.pace = 1;
          }

          const inp = inputStateRef.current;
          let steps = 0;
          while (accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
            stepInput.jumpPressed = inp.jumpQueued;
            stepInput.restartPressed = inp.restartQueued;
            stepInput.duckHeld = inp.keyDuckHeld || inp.pointerDuckHeld;
            inp.jumpQueued = false;
            inp.restartQueued = false;

            stepSimulation(sim, stepInput, clipReady, stepEvents, FIXED_DT);

            if (stepEvents.vibrateMs > 0) {
              try {
                if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                  navigator.vibrate(stepEvents.vibrateMs);
                }
              } catch {
                // Ignore unsupported vibration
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
            renderer.render(
              ctx,
              sim,
              alpha,
              dprUsedRef.current,
              renderOptsRef.current,
            );
          }

          // Throttle React HUD sync to ~8 Hz
          if (now - lastUiSync >= 120) {
            lastUiSync = now;
            const resStats = assets.getResidentStats();
            perfRef.current.setResidentStats(
              resStats.residentMB,
              resStats.residentClipCount,
            );
            perfRef.current.setTierInfo(assets.tier, assets.tierReason);
            setPerf(perfRef.current.getSnapshot());

            const drawScale = getDrawScale(sim);
            const anchorX = getAnchorX(sim);
            const liftPx =
              sim.state === 'JUMP'
                ? liftAtScaled(sim.clips.jump, sim.frameIndex, drawScale)
                : 0;
            if (sim.state === 'CAUGHT_HOLD' && !g.finalized) {
              g.finalized = true;
              const isNew = g.meters > g.best;
              if (isNew) {
                g.best = g.meters;
                saveBest(g.best);
              }
              setUi((u) => ({ ...u, result: { meters: g.meters, best: g.best, isNew } }));
            }
            setUi((u) =>
              u.meters === Math.floor(g.meters) && u.best === g.best && u.paused === pausedRef.current &&
              u.showHints === (g.hintUntil > now)
                ? u
                : { ...u, meters: Math.floor(g.meters), best: g.best, paused: pausedRef.current, showHints: g.hintUntil > now },
            );
            setHudState({
              state: sim.state,
              frameIndex: sim.frameIndex,
              liftPx,
              drawScale,
              anchorX,
              gap: sim.gap,
              speedMultiplier: sim.speedMultiplier,
              clawCooldown: sim.clawCooldownTimer,
              stumbleMissing: assets.isMissing('stumble'),
              showGameOverPanel: sim.state === 'CAUGHT_HOLD',
              canTapRestart:
                sim.state === 'CAUGHT_HOLD' && sim.caughtHoldElapsed >= 0.6,
            });
          }
        };

        rafId = requestAnimationFrame(loop);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : 'Failed to load game assets',
          );
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      assets.dispose();
    };
  }, [applyCanvasSize]);

  // Step 1C §1.1: ResizeObserver + orientationchange + visualViewport resize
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

  const startRun = useCallback(() => {
    const sim = simRef.current;
    if (!sim || phaseRef.current === 'playing') return;
    restartRun(sim);
    const g = gameRef.current;
    g.startScroll = sim.scrollDistance;
    g.runTime = 0;
    g.spawnTimer = 1.8;
    sim.pace = 0.4;
    const skip = Number(new URLSearchParams(window.location.search).get('skip') || 0);
    if (skip > 0) {
      sim.director.time = skip;
      g.runTime = skip;
    }
    sim.director.rng = (Math.random() * 4294967295) >>> 0;
    g.finalized = false;
    g.meters = 0;
    g.prevState = 'RUN';
    g.hintUntil = performance.now() + 6000;
    phaseRef.current = 'playing';
    setUi((u) => ({ ...u, phase: 'playing', result: null, meters: 0 }));
  }, []);

  const togglePause = useCallback(() => {
    if (phaseRef.current !== 'playing') return;
    pausedRef.current = !pausedRef.current;
    inputStateRef.current.pointerDuckHeld = false;
    inputStateRef.current.keyDuckHeld = false;
    setUi((u) => ({ ...u, paused: pausedRef.current }));
  }, []);

  useEffect(() => {
    const g = gameRef.current;
    g.best = loadBest();
    setUi((u) => ({ ...u, best: g.best }));
    const onVis = () => {
      if (document.hidden && phaseRef.current === 'playing' && !pausedRef.current) {
        pausedRef.current = true;
        setUi((u) => ({ ...u, paused: true }));
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Keyboard controls: Space / ArrowUp = Jump, ArrowDown = Duck hold, R = Restart
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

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
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        e.preventDefault();
        if (!e.repeat) {
          inputStateRef.current.jumpQueued = true;
        }
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        inputStateRef.current.keyDuckHeld = true;
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        if (!e.repeat) {
          inputStateRef.current.restartQueued = true;
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowDown') {
        inputStateRef.current.keyDuckHeld = false;
      }
    };

    const onBlur = () => {
      inputStateRef.current.keyDuckHeld = false;
      inputStateRef.current.pointerDuckHeld = false;
      inputStateRef.current.activePointerId = null;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [startRun, togglePause]);

  // Pointer controls
  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const inp = inputStateRef.current;
    const sim = simRef.current;
    if (pausedRef.current) return;
    if (phaseRef.current === 'ready') {
      startRun();
      return;
    }
    inp.activePointerId = e.pointerId;
    inp.pointerStartY = e.clientY;
    inp.pointerSwipeTriggered = false;

    if (sim && sim.state === 'CAUGHT_HOLD') {
      inp.jumpQueued = true; // restarts instantly after 0.6 s
      return;
    }

    const viewH = window.innerHeight || 1;
    const inBottomZone = e.clientY >= viewH * 0.65;
    if (inBottomZone) {
      inp.pointerDuckHeld = true;
    } else {
      inp.jumpQueued = true;
    }
  }, [startRun]);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const inp = inputStateRef.current;
    if (inp.activePointerId !== e.pointerId) return;
    const dy = e.clientY - inp.pointerStartY;
    if (!inp.pointerSwipeTriggered && dy >= 28) {
      inp.pointerSwipeTriggered = true;
      inp.pointerDuckHeld = true;
    }
  }, []);

  const handlePointerUpOrCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const inp = inputStateRef.current;
      if (inp.activePointerId !== e.pointerId) return;
      inp.activePointerId = null;
      inp.pointerDuckHeld = false;
      inp.pointerSwipeTriggered = false;
    },
    [],
  );

  // Debug panel handlers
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
        triggerStumble(
          sim,
          assets.isLoaded('stumble'),
          true,
          assets.isLoaded('caught'),
        );
        break;
      case 'SWIPE': {
        if (assets.isLoaded('swipe')) {
          triggerSwipe(sim, true);
        } else {
          assets.prefetch('swipe');
          // Put gap at 0.30 so it triggers automatically the exact frame swipe resolves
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

  return (
    <main
      ref={containerRef}
      className="relative h-[100svh] w-screen overflow-hidden select-none touch-none bg-[#3c434d]"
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
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 font-mono text-sm text-slate-100">
          Loading sprite sheets...
        </div>
      )}

      {loadError && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-slate-950/90 p-6 text-center font-mono text-sm text-rose-300">
          <div>{loadError}</div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded bg-slate-800 px-4 py-2 text-xs text-white hover:bg-slate-700"
          >
            Reload
          </button>
        </div>
      )}

      {!loading && !loadError && (
        <DebugPanel
          perf={perf}
          runnerState={hudState.state}
          frameIndex={hudState.frameIndex}
          liftPx={hudState.liftPx}
          drawScale={hudState.drawScale}
          anchorX={hudState.anchorX}
          gap={hudState.gap}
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

      {!loading && !loadError && (
        <Hud
          phase={ui.phase}
          paused={ui.paused}
          meters={ui.meters}
          best={ui.best}
          gap={hudState.gap}
          showGameOver={hudState.showGameOverPanel}
          canTapRestart={hudState.canTapRestart}
          result={ui.result}
          showHints={ui.showHints}
          onPauseToggle={togglePause}
        />
      )}

      {/* Required brief disclaimer (unchanged) */}
      <footer className="pointer-events-none fixed bottom-1.5 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap f-plex text-[9px] tracking-wider text-[#E8DFC9]/70 [text-shadow:0_1px_0_#0E0D0C]">
        independent community meme, not affiliated. not financial advice.
      </footer>
    </main>
  );
}
