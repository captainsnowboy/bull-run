import type { AssetTier, PerfGateState, PerfSnapshot, RunnerState } from './types';

const ROLLING_CAP = 300;
const GATE_CAP = 1800;
const GATE_DURATION_SEC = 5.0;
const GATE_SETTLE_SEC = 3.0; // ignore frames this long after load / tier / DPR change
const GATE_HITCH_MS = 120; // loading hitches are not render cost
const GATE_MIN_AVG_FPS = 50;
const GATE_MIN_LOW1_FPS = 30;

export type GateFallbackAction = 'none' | 'fallback_tier' | 'lower_dpr';

/** Call after any tier switch / DPR change / clip load so the gate re-settles. */

/**
 * Zero-allocation performance tracker and 10-second RUN performance gate.
 * If gate fails on hd, triggers automatic fallback to sd; if on sd and DPR > 1.5, lowers DPR to 1.5.
 */
export class PerfTracker {
  private rolling = new Float64Array(ROLLING_CAP);
  private rollingScratch = new Float64Array(ROLLING_CAP);
  private rollingIdx = 0;
  private rollingCount = 0;

  private gateFrames = new Float64Array(GATE_CAP);
  private gateScratch = new Float64Array(GATE_CAP);
  private gateCount = 0;
  private gateElapsedSec = 0;
  private gateLocked = false;
  private settleSec = 0;
  private lastKnownElapsed = 0;
  private step = 0;

  private lastFrameMs = 16.67;
  private dpr = 1;
  private tier: AssetTier = 'sd';
  private tierReason = 'sd';
  private residentMB = 0;
  private residentClipCount = 0;
  private fellBackToSd = false;
  private loweredDpr = false;

  private gateState: PerfGateState = {
    status: 'measuring',
    elapsedRunSec: 0,
    avgFps: 0,
    low1Fps: 0,
    fallbackApplied: null,
    message: 'Measuring 10.0s in RUN...',
  };

  setTierInfo(tier: AssetTier, reason: string): void {
    this.tier = tier;
    this.tierReason = reason;
  }

  setResidentStats(residentMB: number, residentClipCount: number): void {
    this.residentMB = residentMB;
    this.residentClipCount = residentClipCount;
  }

  setDpr(dpr: number): void {
    this.dpr = dpr;
  }

  /** Restart the settle window (tier switch, DPR change, sheet decode). */
  markChange(): void {
    this.settleSec = 0;
    this.gateCount = 0;
    this.gateElapsedSec = 0;
  }

  /**
   * Records a rendered frame delta (ms) and evaluates the 10-second RUN gate.
   */
  recordFrame(
    dtMs: number,
    state: RunnerState,
    currentTier: AssetTier,
    currentDprCap: number,
  ): GateFallbackAction {
    const clampedMs = dtMs < 0.5 ? 0.5 : dtMs > 250 ? 250 : dtMs;
    this.lastFrameMs = clampedMs;

    this.rolling[this.rollingIdx] = clampedMs;
    this.rollingIdx = (this.rollingIdx + 1) % ROLLING_CAP;
    if (this.rollingCount < ROLLING_CAP) {
      this.rollingCount++;
    }

    if (this.gateLocked) {
      return 'none';
    }

    this.settleSec += clampedMs / 1000;
    if (state === 'RUN' && this.settleSec >= GATE_SETTLE_SEC && clampedMs < GATE_HITCH_MS) {
      if (this.gateCount < GATE_CAP) {
        this.gateFrames[this.gateCount] = clampedMs;
        this.gateCount++;
      }
      this.gateElapsedSec += clampedMs / 1000;
      this.gateState.elapsedRunSec = this.gateElapsedSec;

      if (this.gateElapsedSec >= GATE_DURATION_SEC) {
        const avgFps = this.computeAvgFps(this.gateFrames, this.gateCount);
        const low1Fps = this.computeLow1Fps(this.gateFrames, this.gateScratch, this.gateCount);
        // A steady ~30 Hz cadence is the display / Low Power Mode cap, not render cost.
        const steady30 = avgFps > 26 && avgFps < 34 && low1Fps > avgFps * 0.85;
        const passed = (avgFps >= GATE_MIN_AVG_FPS && low1Fps >= GATE_MIN_LOW1_FPS) || steady30;
        if (passed) {
          this.gateLocked = true;
          this.gateState = {
            status: 'pass',
            elapsedRunSec: GATE_DURATION_SEC,
            avgFps,
            low1Fps,
            fallbackApplied: this.step > 0 ? `step ${this.step}` : null,
            message: steady30
              ? `PASS (display capped at ~30 Hz, not lowering quality)`
              : `PASS (avg ${avgFps.toFixed(1)}, 1% low ${low1Fps.toFixed(1)})`,
          };
          return 'none';
        }
        // Degrade one notch at a time: DPR cap -> 2, then drop a tier, then DPR 1.5.
        this.markChange();
        this.step++;
        if (currentDprCap > 2.01) {
          this.gateState = { status: 'fail', elapsedRunSec: 0, avgFps, low1Fps, fallbackApplied: 'dpr 2', message: `FAIL (${avgFps.toFixed(1)} avg) — DPR cap to 2, re-testing` };
          return 'lower_dpr';
        }
        if (currentTier !== 'sd') {
          this.fellBackToSd = true;
          this.gateState = { status: 'fail', elapsedRunSec: 0, avgFps, low1Fps, fallbackApplied: `${currentTier} -> lower`, message: `FAIL on ${currentTier} (${avgFps.toFixed(1)} avg) — dropping a tier, re-testing` };
          return 'fallback_tier';
        }
        if (currentDprCap > 1.51) {
          this.loweredDpr = true;
          this.gateState = { status: 'fail', elapsedRunSec: 0, avgFps, low1Fps, fallbackApplied: 'dpr 1.5', message: `FAIL (${avgFps.toFixed(1)} avg) — DPR cap to 1.5` };
          return 'lower_dpr';
        }
        this.gateLocked = true;
        this.gateState = { status: 'fail', elapsedRunSec: GATE_DURATION_SEC, avgFps, low1Fps, fallbackApplied: null, message: `FAIL at lowest settings (avg ${avgFps.toFixed(1)})` };
      }
    }

    return 'none';
  }

  getSnapshot(): PerfSnapshot {
    const avgFps = this.computeAvgFps(this.rolling, this.rollingCount);
    const low1Fps = this.computeLow1Fps(
      this.rolling,
      this.rollingScratch,
      this.rollingCount,
    );

    let recentSum = 0;
    const recentN = Math.min(6, this.rollingCount);
    for (let i = 0; i < recentN; i++) {
      const idx = (this.rollingIdx - 1 - i + ROLLING_CAP) % ROLLING_CAP;
      recentSum += this.rolling[idx];
    }
    const currentFps = recentN > 0 ? 1000 / (recentSum / recentN) : 0;

    return {
      currentFps,
      avgFps,
      low1Fps,
      frameTimeMs: this.lastFrameMs,
      dpr: this.dpr,
      tier: this.tier,
      tierReason: this.tierReason,
      residentMB: this.residentMB,
      residentClipCount: this.residentClipCount,
      gate: { ...this.gateState },
    };
  }

  private computeAvgFps(buf: Float64Array, count: number): number {
    if (count === 0) return 0;
    let sum = 0;
    for (let i = 0; i < count; i++) {
      sum += buf[i];
    }
    const meanMs = sum / count;
    return meanMs > 0 ? 1000 / meanMs : 0;
  }

  private computeLow1Fps(
    buf: Float64Array,
    scratch: Float64Array,
    count: number,
  ): number {
    if (count === 0) return 0;
    for (let i = 0; i < count; i++) {
      scratch[i] = buf[i];
    }
    const view = scratch.subarray(0, count);
    view.sort();
    const tailCount = Math.max(1, Math.ceil(count * 0.01));
    let tailSum = 0;
    for (let i = count - tailCount; i < count; i++) {
      tailSum += view[i];
    }
    const slowMs = tailSum / tailCount;
    return slowMs > 0 ? 1000 / slowMs : 0;
  }
}
