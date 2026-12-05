import type { AssetTier, PerfGateState, PerfSnapshot, RunnerState } from './types';

const ROLLING_CAP = 300;
const GATE_CAP = 1800;
const GATE_DURATION_SEC = 10.0;
const GATE_MIN_AVG_FPS = 55;
const GATE_MIN_LOW1_FPS = 45;

export type GateFallbackAction = 'none' | 'fallback_tier' | 'lower_dpr';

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

    if (state === 'RUN') {
      if (this.gateCount < GATE_CAP) {
        this.gateFrames[this.gateCount] = clampedMs;
        this.gateCount++;
      }
      this.gateElapsedSec += clampedMs / 1000;
      this.gateState.elapsedRunSec = this.gateElapsedSec;

      if (this.gateElapsedSec >= GATE_DURATION_SEC) {
        const avgFps = this.computeAvgFps(this.gateFrames, this.gateCount);
        const low1Fps = this.computeLow1Fps(
          this.gateFrames,
          this.gateScratch,
          this.gateCount,
        );
        const passed = avgFps >= GATE_MIN_AVG_FPS && low1Fps >= GATE_MIN_LOW1_FPS;

        if (passed) {
          this.gateLocked = true;
          const suffix = this.fellBackToSd
            ? ' (fell back hd -> sd)'
            : this.loweredDpr
              ? ` (DPR lowered to ${this.dpr.toFixed(2)})`
              : '';
          this.gateState = {
            status: 'pass',
            elapsedRunSec: GATE_DURATION_SEC,
            avgFps,
            low1Fps,
            fallbackApplied: this.fellBackToSd
              ? 'sd'
              : this.loweredDpr
                ? 'dpr 1.5'
                : null,
            message: `PASS (avg ${avgFps.toFixed(1)}, 1% low ${low1Fps.toFixed(1)})${suffix}`,
          };
          return 'none';
        }

        // First fallback: hd -> sd
        if (currentTier !== 'sd') {
          this.fellBackToSd = true;
          this.gateCount = 0;
          this.gateElapsedSec = 0;
          this.gateState = {
            status: 'fail',
            elapsedRunSec: 0,
            avgFps,
            low1Fps,
            fallbackApplied: `${currentTier} -> lower`,
            message: `FAIL on ${currentTier} (${avgFps.toFixed(1)} avg) — dropping a tier, re-testing`,
          };
          return 'fallback_tier';
        }

        // Second fallback: lower DPR cap to 1.5
        if (currentDprCap > 1.5 && !this.loweredDpr) {
          this.loweredDpr = true;
          this.gateCount = 0;
          this.gateElapsedSec = 0;
          this.gateState = {
            status: 'fail',
            elapsedRunSec: 0,
            avgFps,
            low1Fps,
            fallbackApplied: 'dpr 1.5',
            message: `FAIL (${avgFps.toFixed(1)} avg / ${low1Fps.toFixed(1)} 1% low) — lowered DPR cap to 1.5`,
          };
          return 'lower_dpr';
        }

        this.gateLocked = true;
        this.gateState = {
          status: 'fail',
          elapsedRunSec: GATE_DURATION_SEC,
          avgFps,
          low1Fps,
          fallbackApplied: this.loweredDpr ? 'dpr 1.5' : null,
          message: `FAIL on ${currentTier} @ DPR ${this.dpr.toFixed(2)} (avg ${avgFps.toFixed(1)}, 1% low ${low1Fps.toFixed(1)})`,
        };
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
