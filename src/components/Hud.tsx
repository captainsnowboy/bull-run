import type { ReactNode } from 'react';

export interface HudProps {
  phase: 'ready' | 'playing';
  paused: boolean;
  meters: number;
  best: number;
  gap: number;
  showGameOver: boolean;
  canTapRestart: boolean;
  result: { meters: number; best: number; isNew: boolean } | null;
  showHints: boolean;
  onPauseToggle: () => void;
}

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full border border-white/25 bg-black/40 px-3 py-1.5 text-[11px] font-semibold tracking-wide text-white/95 backdrop-blur-sm">
      {children}
    </span>
  );
}

export function Hud(p: HudProps) {
  const danger = p.phase === 'playing' && p.gap <= 0.3 && !p.showGameOver;
  return (
    <>
      {/* Score */}
      {p.phase === 'playing' && !p.showGameOver && (
        <div className="pointer-events-none fixed inset-x-0 top-[max(env(safe-area-inset-top),10px)] z-20 flex flex-col items-center">
          <div className="rounded-2xl bg-black/35 px-5 py-1.5 text-center backdrop-blur-sm">
            <div className="font-mono text-[26px] leading-none font-extrabold tracking-tight text-white tabular-nums">
              {Math.floor(p.meters)}
              <span className="ml-1 text-[13px] font-bold text-white/70">m</span>
            </div>
            <div className="mt-0.5 font-mono text-[10px] tracking-[0.14em] text-amber-300/90">
              BEST {Math.floor(p.best)} m
            </div>
          </div>
          {danger && (
            <div className="mt-2 animate-pulse rounded-full bg-red-600/85 px-3 py-0.5 text-[11px] font-extrabold tracking-[0.2em] text-white">
              BEAR CLOSE
            </div>
          )}
        </div>
      )}

      {/* Pause */}
      {p.phase === 'playing' && !p.showGameOver && (
        <button
          type="button"
          aria-label={p.paused ? 'Resume' : 'Pause'}
          onClick={p.onPauseToggle}
          onPointerDown={stop}
          onPointerUp={stop}
          className="fixed top-[max(env(safe-area-inset-top),10px)] left-2.5 z-30 flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/40 text-white backdrop-blur-sm active:scale-95"
        >
          {p.paused ? (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M4 2l10 6-10 6z" /></svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><rect x="3" y="2" width="3.4" height="12" rx="1" /><rect x="9.6" y="2" width="3.4" height="12" rx="1" /></svg>
          )}
        </button>
      )}

      {/* Ready / title */}
      {p.phase === 'ready' && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center gap-7 bg-gradient-to-b from-black/45 via-transparent to-black/35 px-5 pt-[11vh] text-center [@media(max-height:480px)]:gap-2 [@media(max-height:480px)]:pt-2">
          <div>
            <div className="text-[13px] font-bold tracking-[0.32em] text-amber-300">THE MEMECOIN RODEO</div>
            <h1 className="mt-1 text-[40px] leading-[0.95] font-black tracking-tight text-white drop-shadow-[0_3px_0_rgba(0,0,0,0.45)] sm:text-6xl [@media(max-height:480px)]:text-3xl [@media(max-height:480px)]:sm:text-3xl">
              BULL ON<br />CANTON
            </h1>
            <div className="mt-3 text-sm font-semibold text-white/90 [@media(max-height:480px)]:mt-1 [@media(max-height:480px)]:text-xs">Ride the bull. Outrun the bear.</div>
          </div>
          <div className="flex flex-col items-center gap-4 [@media(max-height:480px)]:gap-2">
            <div className="animate-pulse rounded-full bg-emerald-500 px-9 py-3.5 text-lg [@media(max-height:480px)]:py-2 [@media(max-height:480px)]:text-base font-black tracking-[0.14em] text-white shadow-[0_6px_0_rgba(4,120,87,0.9)]">
              TAP TO RIDE
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Chip>TAP · JUMP</Chip>
              <Chip>HOLD LOWER SCREEN · DUCK</Chip>
            </div>
          </div>
        </div>
      )}

      {/* First-seconds hints */}
      {p.phase === 'playing' && p.showHints && !p.paused && !p.showGameOver && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[9%] z-10 flex justify-center gap-2">
          <Chip>TAP · JUMP</Chip>
          <Chip>HOLD LOWER SCREEN · DUCK</Chip>
        </div>
      )}

      {/* Paused */}
      {p.paused && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center bg-black/55 text-center">
          <div className="text-3xl font-black tracking-[0.2em] text-white">PAUSED</div>
          <div className="mt-2 text-sm font-semibold text-white/80">Tap the play button to resume</div>
        </div>
      )}

      {/* Caught */}
      <div
        className={`pointer-events-none fixed inset-x-0 top-[12%] z-20 flex justify-center px-4 transition-[transform,opacity] duration-200 ease-out ${
          p.showGameOver ? 'translate-y-0 opacity-100' : '-translate-y-6 opacity-0'
        }`}
        aria-hidden={!p.showGameOver}
      >
        <div className="w-full max-w-xs rounded-2xl border border-white/15 bg-slate-950/85 px-6 py-4 text-center shadow-2xl backdrop-blur-md">
          <div className="text-[13px] font-extrabold tracking-[0.26em] text-red-400">CAUGHT BY THE BEAR</div>
          <div className="mt-2 font-mono text-5xl leading-none font-black text-white tabular-nums">
            {Math.floor(p.result?.meters ?? p.meters)}
            <span className="ml-1 text-lg text-white/60">m</span>
          </div>
          <div className="mt-2 font-mono text-[11px] tracking-[0.16em] text-amber-300">
            {p.result?.isNew ? 'NEW BEST!' : `BEST ${Math.floor(p.result?.best ?? p.best)} m`}
          </div>
          <div className="mt-3 rounded-full bg-emerald-500 py-2.5 text-sm font-black tracking-[0.14em] text-white">
            {p.canTapRestart ? 'TAP TO RIDE AGAIN' : '...'}
          </div>
        </div>
      </div>
    </>
  );
}
