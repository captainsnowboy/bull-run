import type {
  PerfSnapshot,
  RunnerState,
  SimConfig,
  TestBoxHeight,
} from '../game/types';

export type DebugAction =
  | 'RUN'
  | 'JUMP'
  | 'DUCK'
  | 'STUMBLE'
  | 'SWIPE'
  | 'CAUGHT'
  | 'RESTART';

export interface DebugPanelProps {
  perf: PerfSnapshot;
  runnerState: RunnerState;
  frameIndex: number;
  liftPx: number;
  drawScale: number;
  anchorX: number;
  gap: number;
  pace: number;
  speedMultiplier: number;
  clawCooldown: number;
  stumbleMissing: boolean;
  panelOpen: boolean;
  onTogglePanel: () => void;
  config: SimConfig;
  onConfigChange: (patch: Partial<SimConfig>) => void;
  onGapChange: (value: number) => void;
  showAnchorAndGround: boolean;
  onToggleAnchorAndGround: () => void;
  showHitbox: boolean;
  onToggleHitbox: () => void;
  testBoxHeight: TestBoxHeight;
  onChangeTestBoxHeight: (kind: TestBoxHeight) => void;
  onSpawnTestBox: () => void;
  onTriggerAction: (action: DebugAction) => void;
}

const STATE_BUTTONS: { action: DebugAction; label: string }[] = [
  { action: 'RUN', label: 'Run' },
  { action: 'JUMP', label: 'Jump' },
  { action: 'DUCK', label: 'Duck' },
  { action: 'STUMBLE', label: 'Stumble' },
  { action: 'SWIPE', label: 'Swipe' },
  { action: 'CAUGHT', label: 'Caught' },
  { action: 'RESTART', label: 'Restart' },
];

export function DebugPanel({
  perf,
  runnerState,
  frameIndex,
  liftPx,
  drawScale,
  anchorX,
  gap,
  pace,
  speedMultiplier,
  clawCooldown,
  stumbleMissing,
  panelOpen,
  onTogglePanel,
  config,
  onConfigChange,
  onGapChange,
  showAnchorAndGround,
  onToggleAnchorAndGround,
  showHitbox,
  onToggleHitbox,
  testBoxHeight,
  onChangeTestBoxHeight,
  onSpawnTestBox,
  onTriggerAction,
}: DebugPanelProps) {
  const gate = perf.gate;
  const gateColor =
    gate.status === 'pass'
      ? 'text-emerald-400'
      : gate.status === 'fail'
        ? 'text-rose-400'
        : 'text-amber-300';

  const gateLine =
    gate.status === 'measuring'
      ? `GATE: MEASURING ${gate.elapsedRunSec.toFixed(1)}s / 5.0s`
      : `GATE: ${gate.message}`;

  const gapPct = Math.round(gap * 100);
  const gapBarColor =
    gap <= 0.3
      ? 'bg-rose-500'
      : gap <= 0.55
        ? 'bg-amber-400'
        : 'bg-emerald-500';
  const gapStatusLabel =
    gap <= 0.001
      ? 'CAUGHT'
      : gap <= 0.3
        ? 'CLAW RANGE'
        : gap <= 0.6
          ? 'CHASING'
          : 'SAFE';

  const stopEvent = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <>
      {/* Top-left FPS, DPR, Tier, Resident MB, GAP bar & Performance Gate Overlay (debug only) */}
      <div
        hidden={!panelOpen}
        className="pointer-events-none fixed top-14 left-2.5 z-40 max-w-[min(370px,calc(100vw-96px))] rounded-md border border-slate-700/80 bg-slate-950/92 px-3 py-2 font-mono text-[11px] leading-snug text-slate-100 tabular-nums"
        aria-live="polite"
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span>
            FPS <strong className="text-white">{perf.currentFps.toFixed(0)}</strong>
          </span>
          <span className="text-slate-500">·</span>
          <span>
            Avg <strong className="text-white">{perf.avgFps.toFixed(1)}</strong>
          </span>
          <span className="text-slate-500">·</span>
          <span>
            1% Low <strong className="text-white">{perf.low1Fps.toFixed(1)}</strong>
          </span>
          <span className="text-slate-500">·</span>
          <span>{perf.frameTimeMs.toFixed(1)} ms</span>
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-x-2 text-slate-300">
          <span>State: {runnerState}</span>
          <span className="text-slate-500">·</span>
          <span>F{frameIndex}</span>
          {runnerState === 'JUMP' && (
            <>
              <span className="text-slate-500">·</span>
              <span>Lift {Math.round(liftPx)}px</span>
            </>
          )}
          <span className="text-slate-500">·</span>
          <span>
            Pace <strong className="text-emerald-300">{pace.toFixed(2)}x</strong>
          </span>
          <span className="text-slate-500">·</span>
          <span>Spd {speedMultiplier.toFixed(2)}x</span>
          {clawCooldown > 0.05 && (
            <>
              <span className="text-slate-500">·</span>
              <span>Claw CD {clawCooldown.toFixed(1)}s</span>
            </>
          )}
        </div>

        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-slate-300">
          <span>
            DPR <strong className="text-white">{perf.dpr.toFixed(2)}</strong>
          </span>
          <span className="text-slate-500">·</span>
          <span>
            Tier <strong className="text-white">{perf.tier.toUpperCase()}</strong>{' '}
            <span className="text-slate-400">({perf.tierReason})</span>
          </span>
        </div>

        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-slate-300">
          <span>
            Resident{' '}
            <strong className="text-white">{perf.residentMB.toFixed(1)} MB</strong>{' '}
            <span className="text-slate-400">({perf.residentClipCount} sheets)</span>
          </span>
          <span className="text-slate-500">·</span>
          <span>Scale {drawScale.toFixed(3)}</span>
          <span className="text-slate-500">·</span>
          <span>xA {Math.round(anchorX)}px</span>
        </div>

        {stumbleMissing && (
          <div className="mt-0.5 text-[10px] text-amber-300">
            sd/stumble.webp not uploaded yet (fallback: run)
          </div>
        )}

        {/* Visible Bear GAP bar */}
        <div className="mt-1.5">
          <div className="mb-0.5 flex items-center justify-between text-[10px]">
            <span className="text-slate-300">
              BEAR GAP <strong className="text-white">{gap.toFixed(2)}</strong> ({gapPct}%)
            </span>
            <span className="text-slate-300">{gapStatusLabel}</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-xs bg-slate-800">
            <div
              className={`h-full w-full origin-left ${gapBarColor}`}
              style={{ transform: `scaleX(${Math.max(0, Math.min(1, gap))})` }}
            />
          </div>
        </div>

        <div className={`mt-1 font-semibold ${gateColor}`}>{gateLine}</div>
      </div>

      {/* Top-right Debug Panel toggle & drawer (positioned below HUD buttons) */}
      <div
        className="fixed top-14 right-2.5 z-40 flex flex-col items-end"
        onPointerDown={stopEvent}
        onPointerUp={stopEvent}
        onPointerMove={stopEvent}
        onTouchStart={stopEvent}
      >
        <button
          type="button"
          onClick={onTogglePanel}
          className={`min-h-[28px] rounded-md border border-slate-700 bg-slate-950/92 px-2 py-1 font-mono text-[10px] font-semibold text-slate-100 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-amber-400 whitespace-nowrap ${panelOpen ? '' : 'opacity-60'}`}
        >
          {panelOpen ? 'Close Debug' : 'Debug'}
        </button>

        {panelOpen && (
          <div className="mt-1.5 max-h-[calc(100svh-64px)] w-[min(290px,calc(100vw-20px))] touch-pan-y overflow-y-auto rounded-md border border-slate-700/90 bg-slate-950/95 p-3 text-xs text-slate-100 shadow-xl">
            {/* State buttons */}
            <div>
              <div className="mb-1.5 text-[11px] font-medium text-slate-400">
                States &amp; Reactions
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {STATE_BUTTONS.map(({ action, label }) => {
                  const isActive =
                    runnerState === action ||
                    (action === 'CAUGHT' && runnerState === 'CAUGHT_HOLD');
                  return (
                    <button
                      key={action}
                      type="button"
                      onClick={() => onTriggerAction(action)}
                      className={`min-h-[34px] rounded border px-2 py-1 font-mono text-[11px] font-medium transition-colors whitespace-nowrap ${
                        isActive
                          ? 'border-emerald-400 bg-emerald-600/30 text-emerald-200'
                          : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Chase GAP controls */}
            <div className="mt-3 space-y-2.5 border-t border-slate-800 pt-2.5">
              <div className="text-[11px] font-medium text-slate-400">
                Chase Model
              </div>

              <label className="block">
                <div className="mb-0.5 flex justify-between font-mono text-[11px] tabular-nums">
                  <span className="text-slate-300">GAP</span>
                  <span className="text-white">{gap.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={gap}
                  onChange={(e) => onGapChange(parseFloat(e.target.value))}
                  className="h-2 w-full cursor-pointer accent-amber-400"
                />
              </label>

              <label className="block">
                <div className="mb-0.5 flex justify-between font-mono text-[11px] tabular-nums">
                  <span className="text-slate-300">HIT_GAP_COST</span>
                  <span className="text-white">{config.hitGapCost.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={0.6}
                  step={0.05}
                  value={config.hitGapCost}
                  onChange={(e) =>
                    onConfigChange({ hitGapCost: parseFloat(e.target.value) })
                  }
                  className="h-2 w-full cursor-pointer accent-amber-400"
                />
              </label>
            </div>

            {/* Tuning Sliders */}
            <div className="mt-3 space-y-2.5 border-t border-slate-800 pt-2.5">
              <div className="text-[11px] font-medium text-slate-400">
                Tuning
              </div>

              <label className="block">
                <div className="mb-0.5 flex justify-between font-mono text-[11px] tabular-nums">
                  <span className="text-slate-300">BULL_H_FRAC</span>
                  <span className="text-white">{config.bullHFrac.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={0.45}
                  step={0.005}
                  value={config.bullHFrac}
                  onChange={(e) =>
                    onConfigChange({ bullHFrac: parseFloat(e.target.value) })
                  }
                  className="h-2 w-full cursor-pointer accent-emerald-500"
                />
              </label>

              <label className="block">
                <div className="mb-0.5 flex justify-between font-mono text-[11px] tabular-nums">
                  <span className="text-slate-300">yGround</span>
                  <span className="text-white">
                    {Math.round(config.yGroundFrac * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.55}
                  max={0.92}
                  step={0.01}
                  value={config.yGroundFrac}
                  onChange={(e) =>
                    onConfigChange({ yGroundFrac: parseFloat(e.target.value) })
                  }
                  className="h-2 w-full cursor-pointer accent-emerald-500"
                />
              </label>

              <label className="block">
                <div className="mb-0.5 flex justify-between font-mono text-[11px] tabular-nums">
                  <span className="text-slate-300">JUMP_RATE</span>
                  <span className="text-white">{config.jumpRate.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={2.2}
                  step={0.05}
                  value={config.jumpRate}
                  onChange={(e) =>
                    onConfigChange({ jumpRate: parseFloat(e.target.value) })
                  }
                  className="h-2 w-full cursor-pointer accent-emerald-500"
                />
              </label>

              <label className="block">
                <div className="mb-0.5 flex justify-between font-mono text-[11px] tabular-nums">
                  <span className="text-slate-300">BEAR_SCALE</span>
                  <span className="text-white">{config.bearScale.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={2.4}
                  step={0.05}
                  value={config.bearScale}
                  onChange={(e) =>
                    onConfigChange({ bearScale: parseFloat(e.target.value) })
                  }
                  className="h-2 w-full cursor-pointer accent-emerald-500"
                />
              </label>
            </div>

            {/* Guides & Hitbox toggles */}
            <div className="mt-3 space-y-1.5 border-t border-slate-800 pt-2.5">
              <div className="text-[11px] font-medium text-slate-400">
                Overlays
              </div>
              <label className="flex min-h-[32px] cursor-pointer items-center justify-between gap-2 text-slate-200">
                <span>Anchor &amp; ground line</span>
                <input
                  type="checkbox"
                  checked={showAnchorAndGround}
                  onChange={onToggleAnchorAndGround}
                  className="h-4 w-4 accent-emerald-500"
                />
              </label>
              <label className="flex min-h-[32px] cursor-pointer items-center justify-between gap-2 text-slate-200">
                <span>Show hitbox</span>
                <input
                  type="checkbox"
                  checked={showHitbox}
                  onChange={onToggleHitbox}
                  className="h-4 w-4 accent-emerald-500"
                />
              </label>
            </div>

            {/* Test box spawner */}
            <div className="mt-3 space-y-2 border-t border-slate-800 pt-2.5">
              <div className="text-[11px] font-medium text-slate-400">
                Collision Test Box
              </div>
              <div className="grid grid-cols-2 gap-1 rounded bg-slate-900 p-1">
                <button
                  type="button"
                  onClick={() => onChangeTestBoxHeight('low')}
                  className={`min-h-[32px] rounded px-2 py-1 font-mono text-[11px] font-medium transition-colors whitespace-nowrap ${
                    testBoxHeight === 'low'
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Low (Jump)
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTestBoxHeight('high')}
                  className={`min-h-[32px] rounded px-2 py-1 font-mono text-[11px] font-medium transition-colors whitespace-nowrap ${
                    testBoxHeight === 'high'
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  High (Duck)
                </button>
              </div>
              <button
                type="button"
                onClick={onSpawnTestBox}
                className="min-h-[36px] w-full rounded bg-emerald-600 px-3 py-1.5 font-mono text-xs font-semibold text-white hover:bg-emerald-500 focus-visible:outline-2 focus-visible:outline-emerald-300 whitespace-nowrap"
              >
                Spawn test box
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
