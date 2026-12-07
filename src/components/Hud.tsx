import { useState } from 'react';
import { getLocationDef, getRankForScore, makeRunCode } from '../game/meta';
import { getMission } from '../game/missions';
import { shareOrDownloadCard } from '../game/shareCard';
import type { EnvName } from '../game/world';

export interface RunResultSummary {
  score: number;
  best: number;
  isNewBest: boolean;
  weeklyBeaten: boolean;
  newlyBeatenWeekly: boolean;
  distanceScore: number;
  coinScore: number;
  coins: number;
  maxCombo: number;
  closeCalls: number;
  perfectArcs: number;
  env: EnvName;
  isDaily: boolean;
  missionsDone: string[];
  attempt: number;
  saves: number;
  markets: number;
  bestDistanceBeaten: boolean;
  band: string;
}

export interface HudProps {
  phase: 'ready' | 'playing';
  paused: boolean;
  score: number;
  best: number;
  coins: number;
  combo: number;
  gap: number;
  hasShield: boolean;
  magnetSec: number;
  chargeActive: boolean;
  fasterCueActive?: boolean;
  marketSec?: number;
  attempt?: number;
  getSceneSnapshot?: () => HTMLCanvasElement | null;
  env: EnvName;
  isDaily: boolean;
  introActive: boolean;
  showFirstJumpHint: boolean;
  muted: boolean;
  showGameOver: boolean;
  canTapRestart: boolean;
  result: RunResultSummary | null;
  onPauseToggle: () => void;
  onToggleMute: () => void;
  onQuitToStart: () => void;
  onRunAgain: () => void;
}

const SITE_URL = 'https://bulloncanton.cc/';
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

function BackButton() {
  return (
    <a
      href={SITE_URL}
      onPointerDown={stop}
      onPointerUp={stop}
      onClick={stop}
      aria-label="Back to bulloncanton.cc"
      className="btn-bronze pointer-events-auto fixed z-40 !min-h-[40px] !px-3 !text-[11px]"
      style={{
        top: 'max(0.65rem, env(safe-area-inset-top, 0px))',
        left: 'max(0.75rem, env(safe-area-inset-left, 0px))',
      }}
    >
      <svg
        viewBox="0 0 16 16"
        className="h-3.5 w-3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12.5 8H3.5" />
        <path d="M7.5 4L3.5 8L7.5 12" />
      </svg>
      BACK
    </a>
  );
}

export function Hud(p: HudProps) {
  const [shareNote, setShareNote] = useState<string | null>(null);
  const danger = p.phase === 'playing' && p.gap <= 0.3 && !p.showGameOver;
  const bearPct = Math.round((1 - Math.max(0, Math.min(1, p.gap))) * 100);
  const locDef = getLocationDef(p.env);

  const handleShareCard = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!p.result) return;
    setShareNote('BUILDING...');
    try {
      const outcome = await shareOrDownloadCard({
        score: p.result.score,
        distanceScore: p.result.distanceScore,
        coinScore: p.result.coinScore,
        coins: p.result.coins,
        maxCombo: p.result.maxCombo,
        closeCalls: p.result.closeCalls,
        perfectArcs: p.result.perfectArcs,
        env: p.result.env,
        isDaily: p.result.isDaily,
        isNewBest: p.result.isNewBest,
        weeklyBeaten: p.result.weeklyBeaten,
      });
      setShareNote(outcome === 'shared' ? 'SHARED!' : 'PNG SAVED!');
    } catch {
      setShareNote('FAILED');
    }
    setTimeout(() => setShareNote(null), 2400);
  };

  const handlePostOnX = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!p.result) return;
    const rank = getRankForScore(p.result.score);
    const code = makeRunCode(p.result.score, p.result.coins, p.result.env, p.result.isDaily);
    const text = `Outran the bear for ${Math.floor(p.result.score).toLocaleString()} pts (${rank.title}) on BULL RUN · ${locDef.banner} · RUN ${code} https://bulloncanton.cc/`;
    try {
      await navigator.clipboard.writeText(text);
      setShareNote('X POST COPIED!');
      setTimeout(() => setShareNote(null), 2400);
    } catch {
      setShareNote(`RUN ${code}`);
      setTimeout(() => setShareNote(null), 2400);
    }
  };

  return (
    <>
      <div className="grain" aria-hidden="true" />

      {/* Active Playing HUD (hidden while paused or on game over) */}
      {p.phase === 'playing' && !p.showGameOver && !p.paused && (
        <>
          <div
            className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-1.5"
            style={{
              paddingTop: 'max(0.55rem, env(safe-area-inset-top, 0px))',
              paddingLeft: 'max(0.6rem, env(safe-area-inset-left, 0px))',
              paddingRight: 'max(0.6rem, env(safe-area-inset-right, 0px))',
            }}
          >
            {/* Top-left: Score plate + coins + animated combo + active buffs */}
            <div className="flex shrink-0 flex-col items-start gap-1">
              <div className="plate px-2.5 py-1 sm:px-3.5 sm:py-1.5 [@media(max-height:480px)]:px-2.5 [@media(max-height:480px)]:py-1">
                <div className="flex items-baseline gap-1.5">
                  <div className="f-anton text-[22px] leading-none tabular-nums text-[var(--newsprint)] sm:text-[28px] [@media(max-height:480px)]:text-[22px]">
                    {String(Math.floor(p.score)).padStart(4, '0')}
                  </div>
                  {p.combo > 1 && (
                    <span className="f-anton rounded bg-[var(--gold)] px-1.5 py-0.5 text-[12px] leading-none text-[var(--ink)]">
                      x{p.combo}
                    </span>
                  )}
                </div>
                <div className="f-plex mt-0.5 flex items-center gap-1.5 text-[9px] font-semibold tracking-[0.1em] text-[var(--gold)] sm:text-[10px]">
                  <span className="tabular-nums">COINS {p.coins}</span>
                  <span className="text-[var(--bronze)]">·</span>
                  <span className="tabular-nums text-[var(--newsprint)]/80">BEST {Math.floor(p.best)}</span>
                </div>
              </div>

              {/* Active Buff badges (Shield / Magnet / Charge / Daily) */}
              {(p.hasShield || p.magnetSec > 0 || p.chargeActive || p.isDaily || (p.marketSec ?? 0) > 0) && (
                <div className="flex flex-wrap items-center gap-1">
                  {p.hasShield && (
                    <span className="chip !border-[var(--gold)] !px-2 !py-0.5 !text-[9px] !text-[var(--gold)]">
                      SHIELD
                    </span>
                  )}
                  {p.magnetSec > 0 && (
                    <span className="chip !border-[var(--ticker)] !px-2 !py-0.5 !text-[9px] !text-[var(--ticker)] tabular-nums">
                      MAGNET {Math.ceil(p.magnetSec)}S
                    </span>
                  )}
                  {p.chargeActive && (
                    <span className="chip !border-[var(--gold)] !bg-[var(--bronze)] !px-2 !py-0.5 !text-[9px] !text-[var(--ink)]">
                      CHARGE
                    </span>
                  )}
                  {(p.marketSec ?? 0) > 0 && (
                    <span className="chip pulse-slow !border-[var(--gold)] !bg-[var(--gold)] !px-2 !py-0.5 !text-[9px] !text-[var(--ink)] tabular-nums">
                      BULL MARKET {Math.ceil(p.marketSec ?? 0)}S · 2×
                    </span>
                  )}
                  {p.isDaily && (
                    <span className="chip !border-[var(--ticker)]/70 !px-2 !py-0.5 !text-[9px] !text-[var(--ticker)]">
                      DAILY
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Top-center: Bear-closeness meter & BEAR CLOSE stamp */}
            <div className="flex min-w-0 flex-1 flex-col items-center pt-0.5">
              <div className="flex items-center gap-1.5 rounded-full border-2 border-[var(--bronze)] bg-[rgba(14,13,12,0.86)] px-2 py-1 sm:px-2.5">
                <span className="f-plex text-[9px] font-semibold tracking-[0.14em] text-[var(--newsprint)]">
                  BEAR
                </span>
                <div className="h-2 w-11 overflow-hidden rounded-full bg-[#2a2723] sm:w-24">
                  <div
                    className={`h-full rounded-full ${danger ? 'bg-[var(--stamp)]' : 'bg-[var(--ticker)]'}`}
                    style={{ width: `${Math.max(6, bearPct)}
              {p.fasterCueActive && !danger && (
                <div className="animate-card mt-1.5 rounded-full border border-[var(--ticker)] bg-[rgba(14,13,12,0.88)] px-2.5 py-0.5 f-plex text-[10px] font-semibold tracking-[0.16em] text-[var(--ticker)]">
                  FASTER
                </div>
              )}%` }}
                  />
                </div>
              </div>
              {danger && (
                <div className="stamp pulse-slow mt-1.5 !px-2 !py-0.5 !text-[11px]">BEAR CLOSE</div>
              )}
              {p.introActive && (p.attempt ?? 0) > 1 && (
                <div className="animate-card mt-1.5 rounded-full border border-[var(--gold)] bg-[rgba(14,13,12,0.88)] px-2.5 py-0.5 f-plex text-[10px] font-semibold tracking-[0.16em] text-[var(--gold)]">
                  ATTEMPT {p.attempt}
                </div>
              )}
            </div>

            {/* Top-right: Mute + Pause buttons */}
            <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                aria-label={p.muted ? 'Unmute audio' : 'Mute audio'}
                onClick={p.onToggleMute}
                onPointerDown={stop}
                onPointerUp={stop}
                className="btn-bronze !h-10 !w-10 !min-h-0 !px-0"
              >
                {p.muted ? (
                  <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M3 8h4l5-4v12l-5-4H3z" fill="currentColor" />
                    <path d="M15 7l4 6M19 7l-4 6" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M3 8h4l5-4v12l-5-4H3z" fill="currentColor" />
                    <path d="M15 7a4 4 0 0 1 0 6M17.5 4.5a7.5 7.5 0 0 1 0 11" />
                  </svg>
                )}
              </button>
              <button
                type="button"
                aria-label={p.paused ? 'Resume' : 'Pause'}
                onClick={p.onPauseToggle}
                onPointerDown={stop}
                onPointerUp={stop}
                className="btn-bronze !h-10 !w-10 !min-h-0 !px-0"
              >
                {p.paused ? (
                  <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor">
                    <path d="M4 2l10 6-10 6z" />
                  </svg>
                ) : (
                  <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor">
                    <rect x="3" y="2" width="3.4" height="12" rx="1" />
                    <rect x="9.6" y="2" width="3.4" height="12" rx="1" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          {/* Short Intro stamp slam (< 2 s): GO + Location banner */}
          {p.introActive && !p.paused && (
            <div className="pointer-events-none fixed inset-x-0 top-[24%] z-20 flex flex-col items-center gap-2 text-center">
              <div className="stamp animate-stamp !text-[40px] [@media(max-height:480px)]:!text-[30px]">
                GO!
              </div>
              <div className="chip !border-[var(--gold)] !text-[11px]">{locDef.banner}</div>
            </div>
          )}

          {/* First-jump gentle hint (permanently dismissed after first jump) */}
          {p.showFirstJumpHint && !p.introActive && !p.paused && (
            <div className="pointer-events-none fixed inset-x-0 top-[28%] z-20 flex justify-center">
              <span className="chip pulse-slow !border-[var(--gold)] !text-[11px]">
                TAP SCREEN OR JUMP TO CLEAR OBSTACLES
              </span>
            </div>
          )}
        </>
      )}

      {/* Paused overlay */}
      {p.paused && p.phase === 'playing' && !p.showGameOver && (
        <>
          <BackButton />
          <div
            onPointerDown={stop}
            onPointerUp={stop}
            className="pointer-events-auto fixed inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-[rgba(14,13,12,0.78)] px-4 text-center"
          >
            <div className="stamp animate-stamp !text-[42px] [@media(max-height:480px)]:!text-[34px]">
              PAUSED
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={p.onPauseToggle}
                className="btn-bronze btn-primary !min-h-[48px] !px-8"
              >
                RESUME
              </button>
              <button
                type="button"
                onClick={p.onQuitToStart}
                className="btn-bronze !min-h-[48px] !px-6"
              >
                QUIT TO START
              </button>
            </div>
          </div>
        </>
      )}

      {/* Game Over (CAUGHT.) — positioned cleanly in upper region so caught pose stays visible */}
      {p.showGameOver && p.result && (
        <>
          <BackButton />
          <div
            onPointerDown={stop}
            onPointerUp={stop}
            className="pointer-events-none fixed inset-x-0 top-[max(env(safe-area-inset-top),8px)] z-30 flex justify-center px-3 pt-10 [@media(max-height:480px)]:pt-2"
          >
            <div className="plate pointer-events-auto w-full max-w-sm px-4 py-3 text-center [@media(max-height:480px)]:max-w-xl [@media(max-height:480px)]:px-4 [@media(max-height:480px)]:py-2.5">
              {/* Top row: CAUGHT stamp + score + stamps */}
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <span className="stamp animate-stamp !px-3 !py-0.5 !text-[22px] [@media(max-height:480px)]:!text-[18px]">
                  CAUGHT
                </span>
                <div className="f-anton text-[44px] leading-none tabular-nums text-[var(--newsprint)] [@media(max-height:480px)]:text-[34px]">
                  {Math.floor(p.result.score).toLocaleString()}
                </div>
                {p.result.isNewBest && (
                  <span className="f-anton rounded border-2 border-[var(--ticker)] bg-[rgba(47,210,122,0.16)] px-2 py-0.5 text-[12px] tracking-wider text-[var(--ticker)]">
                    NEW BEST
                  </span>
                )}
                {p.result.weeklyBeaten && (
                  <span className="f-anton rounded border-2 border-[var(--stamp)] bg-[rgba(194,59,34,0.18)] px-2 py-0.5 text-[12px] tracking-wider text-[var(--stamp)]">
                    CHALLENGE BEATEN
                  </span>
                )}
              </div>

              <div className="f-plex mt-1 text-[10px] font-semibold tracking-[0.14em] text-[var(--gold)]">
                RANK: {getRankForScore(p.result.score).title} · {locDef.name}
                {p.result.isDaily ? ' · DAILY' : ''}
              </div>

              {/* Run notes: band reached, attempt, saves, missions */}
              <div className="f-plex mt-1 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[9px] font-semibold tracking-[0.12em] text-[var(--newsprint)]/80">
                <span>REACHED {p.result.band}</span>
                <span className="text-[var(--bronze)]">·</span>
                <span>ATTEMPT {p.result.attempt}</span>
                {p.result.saves > 0 && (
                  <>
                    <span className="text-[var(--bronze)]">·</span>
                    <span className="text-[var(--gold)]">SAVED ×{p.result.saves}</span>
                  </>
                )}
                {p.result.markets > 0 && (
                  <>
                    <span className="text-[var(--bronze)]">·</span>
                    <span className="text-[var(--gold)]">BULL MARKET ×{p.result.markets}</span>
                  </>
                )}
                {p.result.bestDistanceBeaten && (
                  <>
                    <span className="text-[var(--bronze)]">·</span>
                    <span className="text-[var(--ticker)]">BEST DISTANCE</span>
                  </>
                )}
              </div>
              {p.result.missionsDone.length > 0 && (
                <div className="mt-1 flex flex-wrap items-center justify-center gap-1">
                  {p.result.missionsDone.map((id) => (
                    <span
                      key={id}
                      className="f-plex rounded-full border border-[var(--ticker)] bg-[rgba(47,210,122,0.14)] px-2 py-0.5 text-[9px] font-semibold tracking-[0.1em] text-[var(--ticker)]"
                    >
                      ✓ {getMission(id)?.short ?? id} +20
                    </span>
                  ))}
                </div>
              )}

              {/* 4-cell breakdown */}
              <div className="mt-2.5 grid grid-cols-4 gap-1.5 [@media(max-height:480px)]:mt-1.5">
                <div className="rounded border border-[var(--bronze)]/50 bg-[rgba(14,13,12,0.72)] px-1.5 py-1">
                  <div className="f-plex text-[8px] tracking-wider text-[var(--gold)]">DIST</div>
                  <div className="f-anton text-[16px] leading-tight tabular-nums text-[var(--newsprint)]">
                    {Math.floor(p.result.distanceScore)}
                  </div>
                </div>
                <div className="rounded border border-[var(--bronze)]/50 bg-[rgba(14,13,12,0.72)] px-1.5 py-1">
                  <div className="f-plex text-[8px] tracking-wider text-[var(--gold)]">
                    COINS x{p.result.maxCombo}
                  </div>
                  <div className="f-anton text-[16px] leading-tight tabular-nums text-[var(--newsprint)]">
                    {p.result.coins}
                  </div>
                </div>
                <div className="rounded border border-[var(--bronze)]/50 bg-[rgba(14,13,12,0.72)] px-1.5 py-1">
                  <div className="f-plex text-[8px] tracking-wider text-[var(--gold)]">CLOSE</div>
                  <div className="f-anton text-[16px] leading-tight tabular-nums text-[var(--newsprint)]">
                    {p.result.closeCalls}
                  </div>
                </div>
                <div className="rounded border border-[var(--bronze)]/50 bg-[rgba(14,13,12,0.72)] px-1.5 py-1">
                  <div className="f-plex text-[8px] tracking-wider text-[var(--gold)]">ARCS</div>
                  <div className="f-anton text-[16px] leading-tight tabular-nums text-[var(--newsprint)]">
                    {p.result.perfectArcs}
                  </div>
                </div>
              </div>

              {/* Action buttons */}
              <div className="mt-2.5 grid grid-cols-2 gap-2 [@media(max-height:480px)]:mt-2 [@media(max-height:480px)]:grid-cols-4">
                <button
                  type="button"
                  disabled={!p.canTapRestart}
                  onClick={p.onRunAgain}
                  className="btn-bronze btn-primary col-span-2 !min-h-[44px] !text-[1rem] disabled:opacity-60 [@media(max-height:480px)]:col-span-1 [@media(max-height:480px)]:!min-h-[38px] [@media(max-height:480px)]:!px-2 [@media(max-height:480px)]:!text-[0.9rem]"
                >
                  {p.canTapRestart ? 'RUN AGAIN' : '...'}
                </button>
                <button
                  type="button"
                  onClick={p.onQuitToStart}
                  className="btn-bronze !min-h-[40px] !px-2.5 !text-[10px] [@media(max-height:480px)]:!min-h-[38px]"
                >
                  LOCATION
                </button>
                <button
                  type="button"
                  onClick={handleShareCard}
                  className="btn-bronze !min-h-[40px] !px-2.5 !text-[10px] [@media(max-height:480px)]:!min-h-[38px]"
                >
                  {shareNote ?? 'SHARE CARD'}
                </button>
                <button
                  type="button"
                  onClick={handlePostOnX}
                  className="btn-bronze col-span-2 !min-h-[38px] !px-3 !text-[10px] [@media(max-height:480px)]:col-span-1"
                >
                  POST ON X
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
