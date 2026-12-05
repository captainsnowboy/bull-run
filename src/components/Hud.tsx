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

/** Where BACK goes: the main site. */
const SITE_URL = 'https://bulloncanton.cc/';

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

function Chip({ children }: { children: ReactNode }) {
  return <span className="chip">{children}</span>;
}

function BackButton() {
  return (
    <a
      href={SITE_URL}
      onPointerDown={stop}
      onPointerUp={stop}
      onClick={stop}
      aria-label="Back to bulloncanton.cc"
      className="btn-bronze pointer-events-auto fixed z-40 !min-h-[42px] !px-3.5"
      style={{
        top: 'max(0.7rem, env(safe-area-inset-top, 0px))',
        left: 'max(0.8rem, env(safe-area-inset-left, 0px))',
      }}
    >
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12.5 8H3.5" />
        <path d="M7.5 4L3.5 8L7.5 12" />
      </svg>
      Back
    </a>
  );
}

export function Hud(p: HudProps) {
  const danger = p.phase === 'playing' && p.gap <= 0.3 && !p.showGameOver;
  const bearPct = Math.round((1 - Math.max(0, Math.min(1, p.gap))) * 100);
  return (
    <>
      <div className="grain" aria-hidden="true" />

      {/* Score plate + bear meter */}
      {p.phase === 'playing' && !p.showGameOver && (
        <div className="pointer-events-none fixed inset-x-0 top-[max(env(safe-area-inset-top),10px)] z-20 flex flex-col items-center">
          <div className="plate px-5 py-1.5 text-center">
            <div className="f-anton text-[30px] leading-none tabular-nums text-[var(--newsprint)] [@media(max-height:480px)]:text-[24px]">
              {Math.floor(p.meters)}
              <span className="ml-1 text-[14px] text-[var(--bronze)]">M</span>
            </div>
            <div className="f-plex mt-0.5 text-[10px] font-semibold tracking-[0.16em] text-[var(--gold)]">
              BEST {Math.floor(p.best)} M
            </div>
          </div>
          <div className="mt-2 flex items-center gap-2 rounded-full border-2 border-[var(--bronze)] bg-[rgba(14,13,12,0.82)] px-2.5 py-1">
            <span className="f-plex text-[9px] font-semibold tracking-[0.18em] text-[var(--newsprint)]">BEAR</span>
            <div className="h-2 w-24 overflow-hidden rounded-full bg-[#2a2723]">
              <div
                className={`h-full rounded-full ${danger ? 'bg-[var(--stamp)]' : 'bg-[var(--ticker)]'}`}
                style={{ width: `${Math.max(6, bearPct)}%` }}
              />
            </div>
          </div>
          {danger && (
            <div className="stamp pulse-slow mt-2 !px-3 !py-0.5 !text-[13px]">BEAR CLOSE</div>
          )}
        </div>
      )}

      {/* Pause (top-right) */}
      {p.phase === 'playing' && !p.showGameOver && (
        <button
          type="button"
          aria-label={p.paused ? 'Resume' : 'Pause'}
          onClick={p.onPauseToggle}
          onPointerDown={stop}
          onPointerUp={stop}
          className="btn-bronze pointer-events-auto fixed z-30 !h-11 !w-11 !min-h-0 !px-0"
          style={{
            top: 'max(0.7rem, env(safe-area-inset-top, 0px))',
            right: 'max(0.8rem, env(safe-area-inset-right, 0px))',
          }}
        >
          {p.paused ? (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M4 2l10 6-10 6z" /></svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><rect x="3" y="2" width="3.4" height="12" rx="1" /><rect x="9.6" y="2" width="3.4" height="12" rx="1" /></svg>
          )}
        </button>
      )}

      {/* Title screen */}
      {p.phase === 'ready' && (
        <>
          <BackButton />
          <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center gap-6 bg-gradient-to-b from-[rgba(14,13,12,0.62)] via-transparent to-[rgba(14,13,12,0.5)] px-5 pt-[13vh] text-center [@media(max-height:480px)]:gap-1.5 [@media(max-height:480px)]:pt-2">
            <div>
              <div className="f-plex text-[12px] font-semibold tracking-[0.34em] text-[var(--gold)] [@media(max-height:480px)]:text-[10px]">THE MEMECOIN RODEO</div>
              <h1 className="f-anton mt-1 text-[58px] leading-[0.92] text-[var(--newsprint)] drop-shadow-[4px_4px_0_var(--ink)] sm:text-[88px] [@media(max-height:480px)]:text-[40px] [@media(max-height:480px)]:sm:text-[40px]">
                BULL ON
                <br />
                <span className="text-[var(--bronze)]">CANTON</span>
              </h1>
              <div className="f-plex mt-2 text-[12px] font-semibold uppercase tracking-[0.16em] text-[var(--newsprint)] [@media(max-height:480px)]:mt-0.5 [@media(max-height:480px)]:text-[10px]">
                Ride the bull. Outrun the bear.
              </div>
            </div>
            <div className="flex flex-col items-center gap-3 [@media(max-height:480px)]:gap-1.5">
              <div className="btn-bronze btn-primary pulse-slow !min-h-[56px] !px-10 [@media(max-height:480px)]:!min-h-[42px]">TAP TO RIDE</div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Chip>TAP · JUMP</Chip>
                <Chip>HOLD LOWER SCREEN · DUCK</Chip>
              </div>
            </div>
          </div>
        </>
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
        <>
          <BackButton />
          <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center bg-[rgba(14,13,12,0.7)] text-center">
            <div className="stamp !text-[44px] animate-stamp">PAUSED</div>
            <div className="f-plex mt-4 text-[12px] font-semibold uppercase tracking-[0.16em] text-[var(--newsprint)]">Tap the play button to resume</div>
          </div>
        </>
      )}

      {/* Caught */}
      {p.showGameOver && <BackButton />}
      <div
        className={`pointer-events-none fixed inset-x-0 top-[12%] z-20 flex justify-center px-4 transition-[transform,opacity] duration-200 ease-out ${
          p.showGameOver ? 'translate-y-0 opacity-100' : '-translate-y-6 opacity-0'
        }`}
        aria-hidden={!p.showGameOver}
      >
        <div className="plate w-full max-w-xs px-6 py-4 text-center">
          <div className={p.showGameOver ? 'animate-stamp' : ''}>
            <span className="stamp !text-[26px]">CAUGHT</span>
          </div>
          <div className="f-anton mt-3 text-[56px] leading-none tabular-nums text-[var(--newsprint)]">
            {Math.floor(p.result?.meters ?? p.meters)}
            <span className="ml-1 text-xl text-[var(--bronze)]">M</span>
          </div>
          <div className="f-plex mt-2 text-[11px] font-semibold tracking-[0.16em] text-[var(--gold)]">
            {p.result?.isNew ? 'NEW BEST!' : `BEST ${Math.floor(p.result?.best ?? p.best)} M`}
          </div>
          <div className="btn-bronze btn-primary mt-3 !w-full !min-h-[48px] !text-[1.05rem]">
            {p.canTapRestart ? 'RIDE AGAIN' : '...'}
          </div>
        </div>
      </div>
    </>
  );
}
