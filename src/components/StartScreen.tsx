import { memo, useEffect, useRef, useState } from 'react';
import {
  LOCATIONS,
  UNLOCKS,
  getLocationDef,
  getRankForScore,
  getUtcDateKey,
  type WeeklyChallengeInfo,
} from '../game/meta';
import { drawEnvPreview, type EnvName } from '../game/world';

const SITE_URL = 'https://bulloncanton.cc/';
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

function LocationPreviewCanvas({ env }: { env: EnvName }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (ref.current) drawEnvPreview(ref.current, env);
  }, [env]);
  return (
    <canvas
      ref={ref}
      width={160}
      height={76}
      className="block h-[54px] w-full rounded-[6px] border border-[var(--ink)] object-cover [@media(max-height:480px)]:h-[40px]"
      aria-hidden="true"
    />
  );
}

export interface StartScreenProps {
  bestScore: number;
  selectedEnv: EnvName;
  envQueryOverride: EnvName | null;
  dailyMode: boolean;
  dailyBest: number;
  weekly: WeeklyChallengeInfo;
  muted: boolean;
  onSelectEnv: (env: EnvName) => void;
  onToggleDaily: () => void;
  onToggleMute: () => void;
  onStartRun: () => void;
}

export const StartScreen = memo(function StartScreen({
  bestScore,
  selectedEnv,
  envQueryOverride,
  dailyMode,
  dailyBest,
  weekly,
  muted,
  onSelectEnv,
  onToggleDaily,
  onToggleMute,
  onStartRun,
}: StartScreenProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [tab, setTab] = useState<'locations' | 'unlocks'>('locations');
  const rank = getRankForScore(bestScore);
  const activeLoc = getLocationDef(selectedEnv);
  const weeklyPct = Math.min(100, Math.round((weekly.bestThisWeek / weekly.target) * 100));

  return (
    <div
      onPointerDown={stop}
      onPointerUp={stop}
      className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between"
    >
      {/* Top utility bar + unobstructed upper sky hero */}
      <div className="pointer-events-auto flex shrink-0 flex-col bg-gradient-to-b from-[rgba(14,13,12,0.72)] via-[rgba(14,13,12,0.34)] to-transparent pb-4">
        {/* Top bar: BACK (left) + BEST/RANK & Mute (right) */}
        <div
          className="flex items-center justify-between gap-2 px-3 pt-2.5"
          style={{
            paddingTop: 'max(0.6rem, env(safe-area-inset-top, 0px))',
            paddingLeft: 'max(0.7rem, env(safe-area-inset-left, 0px))',
            paddingRight: 'max(0.7rem, env(safe-area-inset-right, 0px))',
          }}
        >
          <a
            href={SITE_URL}
            aria-label="Back"
            className="btn-bronze !min-h-[38px] !px-3 !text-[10px]"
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

          <div className="flex items-center gap-1.5">
            <div className="chip !px-2.5 !py-1.5 !text-[10px]">
              <span className="text-[var(--gold)]">BEST</span>{' '}
              <span className="tabular-nums">{bestScore.toLocaleString()}</span>
              <span className="mx-1 text-[var(--bronze)]">·</span>
              <span className="text-[var(--newsprint)]">{rank.title}</span>
            </div>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="btn-bronze !h-[38px] !w-[38px] !min-h-0 !px-0"
            >
              {muted ? (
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
          </div>
        </div>

        {/* Clean single-line BULL RUN title + single tagline + compact CTA row */}
        <div className="mx-auto mt-3 flex w-full max-w-xl flex-col items-center px-3 text-center [@media(max-height:540px)]:mt-1">
          <h1 className="f-anton text-[56px] leading-[0.92] text-[var(--newsprint)] [text-shadow:4px_4px_0_var(--ink)] sm:text-[72px] [@media(max-height:540px)]:text-[42px]">
            BULL <span className="text-[var(--bronze)]">RUN</span>
          </h1>
          <div className="f-plex mt-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--newsprint)] [text-shadow:0_2px_0_var(--ink)] [@media(max-height:540px)]:text-[10px]">
            RIDE THE BULL. OUTRUN THE BEAR.
          </div>

          <div className="mt-3 flex items-center justify-center gap-2 [@media(max-height:540px)]:mt-2">
            <button
              type="button"
              onClick={onStartRun}
              className="btn-bronze btn-primary !min-h-[48px] !px-7 [@media(max-height:540px)]:!min-h-[40px] [@media(max-height:540px)]:!px-6 [@media(max-height:540px)]:!text-[1.05rem]"
            >
              TAP TO RIDE
            </button>

            <button
              type="button"
              onClick={onToggleDaily}
              aria-pressed={dailyMode}
              className={`btn-bronze !min-h-[44px] !px-3.5 !text-[10px] [@media(max-height:540px)]:!min-h-[38px] ${
                dailyMode ? '!border-[var(--ticker)] !text-[var(--ticker)]' : ''
              }`}
            >
              <span
                className={`inline-block h-2 w-2 rounded-full ${
                  dailyMode ? 'bg-[var(--ticker)]' : 'bg-[var(--bronze)]/60'
                }`}
              />
              DAILY {dailyMode ? 'ON' : 'OFF'}
            </button>
          </div>

          {dailyMode && (
            <div className="f-plex mt-1.5 rounded-full bg-[rgba(14,13,12,0.78)] px-2.5 py-0.5 text-[9px] font-semibold tracking-[0.14em] text-[var(--ticker)]">
              UTC {getUtcDateKey()} · SAME TRACK
              {dailyBest > 0 ? ` · TODAY ${dailyBest.toLocaleString()}` : ''}
            </div>
          )}

          {/* Control hints — hidden on short viewports so the live street stays completely open */}
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 [@media(max-height:540px)]:hidden">
            <span className="chip !px-2.5 !py-1 !text-[9px]">JUMP · TAP / SPACE</span>
            <span className="chip !px-2.5 !py-1 !text-[9px]">DODGE · HOLD / DOWN</span>
            <span className="chip !px-2.5 !py-1 !text-[9px]">CHARGE · 12 COINS / E</span>
          </div>
        </div>
      </div>

      {/* Open transparent center — live running bull on the 3D street stays 100% unobstructed */}
      <div className="pointer-events-none flex-1" aria-hidden="true" />

      {/* Collapsed dark bottom bar / expandable sheet for Locations, Weekly & Unlocks */}
      <div
        className="pointer-events-auto shrink-0 border-t-[3px] border-[var(--bronze)] bg-[#0E0D0C] text-[var(--newsprint)] shadow-[0_-6px_20px_rgba(0,0,0,0.6)]"
        style={{
          paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom, 0px))',
          paddingLeft: 'max(0.75rem, env(safe-area-inset-left, 0px))',
          paddingRight: 'max(0.75rem, env(safe-area-inset-right, 0px))',
        }}
      >
        <div className="mx-auto max-w-2xl">
          {/* Always-visible compact toggle header bar */}
          <button
            type="button"
            onClick={() => setSheetOpen((v) => !v)}
            aria-expanded={sheetOpen}
            className="flex w-full items-center justify-between gap-2 py-2.5 text-left"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className="f-plex text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--gold)]">
                LOCATIONS
              </span>
              <span className="text-[var(--bronze)]">·</span>
              <span className="f-anton truncate text-[15px] tracking-wide text-[var(--newsprint)]">
                {activeLoc.name}
              </span>
              {weekly.completed && (
                <span className="f-anton hidden rounded border border-[var(--stamp)] bg-[rgba(194,59,34,0.2)] px-1.5 py-0.5 text-[10px] tracking-wider text-[var(--stamp)] sm:inline-block">
                  WEEKLY BEATEN
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5 f-plex text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--gold)]">
              <span>{sheetOpen ? 'CLOSE' : 'PICK / UNLOCKS'}</span>
              <svg
                viewBox="0 0 16 16"
                className={`h-3.5 w-3.5 transition-transform duration-200 ${sheetOpen ? 'rotate-180' : ''}`}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4 10l4-4 4 4" />
              </svg>
            </div>
          </button>

          {/* Expandable drawer */}
          {sheetOpen && (
            <div className="animate-sheet max-h-[46svh] overflow-y-auto border-t border-[var(--bronze)]/35 pb-2 pt-2.5 [@media(max-height:480px)]:max-h-[54svh]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTab('locations')}
                    className={`f-plex rounded-full border-2 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] transition ${
                      tab === 'locations'
                        ? 'border-[var(--gold)] bg-[var(--bronze)] text-[var(--ink)]'
                        : 'border-[var(--bronze)]/60 bg-transparent text-[var(--newsprint)]'
                    }`}
                  >
                    LOCATIONS
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('unlocks')}
                    className={`f-plex rounded-full border-2 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] transition ${
                      tab === 'unlocks'
                        ? 'border-[var(--gold)] bg-[var(--bronze)] text-[var(--ink)]'
                        : 'border-[var(--bronze)]/60 bg-transparent text-[var(--newsprint)]'
                    }`}
                  >
                    WEEKLY &amp; UNLOCKS
                  </button>
                </div>
                {weekly.completed && (
                  <span className="f-anton rounded border border-[var(--stamp)] bg-[rgba(194,59,34,0.2)] px-2 py-0.5 text-[11px] tracking-wider text-[var(--stamp)]">
                    WEEKLY BEATEN
                  </span>
                )}
              </div>

              {tab === 'locations' ? (
                <div className="no-scrollbar mt-2.5 flex gap-2 overflow-x-auto pb-1">
                  {LOCATIONS.map((loc) => {
                    const unlocked = bestScore >= loc.unlockScore || envQueryOverride === loc.id;
                    const active = selectedEnv === loc.id;
                    return (
                      <button
                        key={loc.id}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => onSelectEnv(loc.id)}
                        className={`flex w-[144px] shrink-0 flex-col overflow-hidden rounded-lg border-2 p-1.5 text-left transition ${
                          active
                            ? 'border-[var(--gold)] bg-[rgba(201,123,26,0.26)] shadow-[2px_2px_0_rgba(242,178,74,0.5)]'
                            : unlocked
                              ? 'border-[var(--bronze)]/60 bg-[#171513] hover:border-[var(--gold)]'
                              : 'cursor-not-allowed border-[#3a332a] bg-[#141210] opacity-60'
                        }`}
                      >
                        <LocationPreviewCanvas env={loc.id} />
                        <div className="f-anton mt-1 truncate text-[13px] leading-tight text-[var(--newsprint)]">
                          {loc.name}
                        </div>
                        <div className="f-plex truncate text-[9px] text-[var(--gold)]">
                          {unlocked ? loc.subtitle.split('·')[0].trim() : `LOCKED ${loc.unlockScore}`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-2.5 space-y-2">
                  {/* Weekly Challenge */}
                  <div className="rounded-lg border-2 border-[var(--bronze)]/70 bg-[#171513] p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="f-plex text-[9px] font-semibold tracking-[0.16em] text-[var(--gold)]">
                          WEEKLY CHALLENGE · {weekly.weekKey}
                        </div>
                        <div className="f-anton text-[17px] leading-tight text-[var(--newsprint)]">
                          {weekly.title}
                        </div>
                      </div>
                      {weekly.completed ? (
                        <span className="stamp !px-2 !py-0.5 !text-[11px]">BEATEN</span>
                      ) : (
                        <span className="f-plex text-[11px] font-semibold tabular-nums text-[var(--gold)]">
                          {weekly.bestThisWeek.toLocaleString()} / {weekly.target.toLocaleString()}
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#2a2723]">
                      <div
                        className={`h-full rounded-full ${
                          weekly.completed ? 'bg-[var(--ticker)]' : 'bg-[var(--bronze)]'
                        }`}
                        style={{ width: `${Math.max(4, weeklyPct)}%` }}
                      />
                    </div>
                  </div>

                  {/* 5 Unlocks */}
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {UNLOCKS.map((u) => {
                      const done = bestScore >= u.threshold;
                      return (
                        <div
                          key={u.id}
                          className={`flex items-center justify-between rounded border px-2.5 py-1.5 ${
                            done
                              ? 'border-[var(--ticker)]/60 bg-[rgba(47,210,122,0.1)]'
                              : 'border-[var(--bronze)]/35 bg-[#171513]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="f-anton text-[13px] leading-tight text-[var(--newsprint)]">
                              {u.title}
                            </div>
                            <div className="f-plex truncate text-[9px] text-[var(--newsprint)]/70">
                              {u.desc}
                            </div>
                          </div>
                          <span
                            className={`f-plex ml-2 shrink-0 text-[10px] font-semibold tabular-nums ${
                              done ? 'text-[var(--ticker)]' : 'text-[var(--gold)]'
                            }`}
                          >
                            {done ? 'UNLOCKED' : `${u.threshold.toLocaleString()} PTS`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
