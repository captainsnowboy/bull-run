import { getMission } from '../game/missions';
import { memo, useEffect, useRef, useState } from 'react';
import {
  LOCATIONS,
  UNLOCKS,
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
      height={72}
      className="block h-[50px] w-full rounded-[6px] border border-[var(--ink)] object-cover [@media(max-height:480px)]:h-[38px]"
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
  missions: string[];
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
  missions,
  weekly,
  muted,
  onSelectEnv,
  onToggleDaily,
  onToggleMute,
  onStartRun,
}: StartScreenProps) {
  const [tab, setTab] = useState<'locations' | 'unlocks'>('locations');
  const [open, setOpen] = useState(false);
  const rank = getRankForScore(bestScore);
  const weeklyPct = Math.min(100, Math.round((weekly.bestThisWeek / weekly.target) * 100));

  return (
    <div
      onPointerDown={stop}
      onPointerUp={stop}
      className="pointer-events-auto fixed inset-0 z-20 flex flex-col bg-gradient-to-b from-[rgba(14,13,12,0.72)] via-[rgba(14,13,12,0.34)] to-[rgba(14,13,12,0.88)]"
    >
      {/* Top utility bar: BACK (left) + BEST/RANK + Mute (right) */}
      <div
        className="flex shrink-0 items-center justify-between gap-2 px-3 pt-2.5"
        style={{
          paddingTop: 'max(0.65rem, env(safe-area-inset-top, 0px))',
          paddingLeft: 'max(0.75rem, env(safe-area-inset-left, 0px))',
          paddingRight: 'max(0.75rem, env(safe-area-inset-right, 0px))',
        }}
      >
        <a
          href={SITE_URL}
          aria-label="Back to bulloncanton.cc"
          className="btn-bronze !min-h-[40px] !px-3 !text-[11px]"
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

        <div className="flex items-center gap-2">
          <div className="chip !py-1.5 !text-[10px]">
            <span className="text-[var(--gold)]">BEST</span>{' '}
            <span className="tabular-nums">{bestScore.toLocaleString()}</span>
            <span className="mx-1.5 text-[var(--bronze)]">·</span>
            <span className="text-[var(--newsprint)]">{rank.title}</span>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="btn-bronze !h-10 !w-10 !min-h-0 !px-0"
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

      {/* Main scrollable content — adapts cleanly to portrait 390x844 and landscape 844x390 */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-3 pb-4 pt-2 [@media(max-height:480px)]:pt-1">
        <div className="mx-auto flex max-w-4xl flex-col items-center gap-4 [@media(max-height:480px)]:grid [@media(max-height:480px)]:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] [@media(max-height:480px)]:items-start [@media(max-height:480px)]:gap-3">
          {/* Hero Title + Primary CTA */}
          <div className="flex w-full flex-col items-center text-center [@media(max-height:480px)]:pt-1">
            <h1 className="f-anton text-[84px] leading-[0.92] text-[var(--newsprint)] [text-shadow:5px_5px_0_var(--ink)] sm:text-[104px] [@media(max-height:480px)]:text-[54px]">
              BULL <span className="text-[var(--bronze)]">RUN</span>
            </h1>
            <div className="f-plex mt-1.5 text-[11px] font-semibold uppercase tracking-[0.15em] text-[var(--newsprint)] [@media(max-height:480px)]:text-[10px]">
              RIDE THE BULL. OUTRUN THE BEAR.
            </div>

            {/* Play button + Daily Run toggle */}
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2.5 [@media(max-height:480px)]:mt-2">
              <button
                type="button"
                onClick={onStartRun}
                className="btn-bronze btn-primary !min-h-[52px] !px-8 [@media(max-height:480px)]:!min-h-[42px] [@media(max-height:480px)]:!px-6 [@media(max-height:480px)]:!text-[1.05rem]"
              >
                TAP TO RIDE
              </button>

              <button
                type="button"
                onClick={onToggleDaily}
                aria-pressed={dailyMode}
                className={`btn-bronze !min-h-[44px] !px-3.5 !text-[11px] [@media(max-height:480px)]:!min-h-[40px] ${
                  dailyMode ? '!border-[var(--ticker)] !text-[var(--ticker)]' : ''
                }`}
              >
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    dailyMode ? 'bg-[var(--ticker)]' : 'bg-[var(--bronze)]/60'
                  }`}
                />
                DAILY RUN {dailyMode ? 'ON' : 'OFF'}
              </button>
            </div>

            {dailyMode && (
              <div className="f-plex mt-1.5 text-[10px] font-semibold tracking-[0.14em] text-[var(--ticker)]">
                UTC {getUtcDateKey()} · SAME TRACK FOR EVERYONE
                {dailyBest > 0 ? ` · TODAY ${dailyBest.toLocaleString()}` : ''}
              </div>
            )}

            {/* Controls chips */}
            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 [@media(max-height:480px)]:hidden">
              <span className="chip !px-2.5 !py-1 !text-[10px]">JUMP · TAP / SPACE</span>
              <span className="chip !px-2.5 !py-1 !text-[10px]">DODGE · HOLD / DOWN</span>
              <span className="chip !px-2.5 !py-1 !text-[10px]">CHARGE · 12 COINS / E</span>
            </div>

            {/* Missions: three goals, +20 coins each, finished in a single run */}
            {missions.length > 0 && (
              <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5 [@media(max-height:480px)]:hidden">
                <span className="f-plex text-[9px] font-semibold tracking-[0.14em] text-[var(--gold)]">MISSIONS</span>
                {missions.map((id) => (
                  <span
                    key={id}
                    className="f-plex rounded-full border border-[var(--ticker)]/70 px-2 py-0.5 text-[9px] font-semibold tracking-[0.1em] text-[var(--ticker)]"
                  >
                    {getMission(id)?.short ?? id}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Editorial Deck: Locations + Weekly Challenge + Unlocks */}
          <div className="plate w-full max-w-md p-3 text-left [@media(max-height:480px)]:max-w-none [@media(max-height:480px)]:p-2.5">
            {/* Tabs + Weekly progress strip */}
            <div className="flex items-center justify-between gap-2 border-b border-[var(--bronze)]/40 pb-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setTab('locations');
                    setOpen(true);
                  }}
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
                  onClick={() => {
                    setTab('unlocks');
                    setOpen(true);
                  }}
                  className={`f-plex rounded-full border-2 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] transition ${
                    tab === 'unlocks'
                      ? 'border-[var(--gold)] bg-[var(--bronze)] text-[var(--ink)]'
                      : 'border-[var(--bronze)]/60 bg-transparent text-[var(--newsprint)]'
                  }`}
                >
                  WEEKLY &amp; UNLOCKS
                </button>
              </div>
              <button
                type="button"
                aria-label={open ? 'Collapse' : 'Expand'}
                aria-expanded={open}
                onClick={() => setOpen((o) => !o)}
                className="f-plex ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-[var(--bronze)]/70 text-[12px] text-[var(--newsprint)]"
              >
                {open ? '▾' : '▴'}
              </button>
              {weekly.completed && (
                <span className="f-anton rounded border-2 border-[var(--stamp)] bg-[rgba(194,59,34,0.2)] px-2 py-0.5 text-[11px] tracking-wider text-[var(--stamp)]">
                  WEEKLY BEATEN
                </span>
              )}
            </div>

            {!open ? null : tab === 'locations' ? (
              <div className="mt-2.5 grid grid-cols-3 gap-2 [@media(max-height:480px)]:gap-1.5">
                {LOCATIONS.map((loc) => {
                  const unlocked = bestScore >= loc.unlockScore || envQueryOverride === loc.id;
                  const active = selectedEnv === loc.id;
                  return (
                    <button
                      key={loc.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => onSelectEnv(loc.id)}
                      className={`group relative flex flex-col overflow-hidden rounded-lg border-2 p-1 text-left transition ${
                        active
                          ? 'border-[var(--gold)] bg-[rgba(201,123,26,0.26)] shadow-[2px_2px_0_rgba(242,178,74,0.5)]'
                          : unlocked
                            ? 'border-[var(--bronze)]/60 bg-[rgba(14,13,12,0.72)] hover:border-[var(--gold)]'
                            : 'cursor-not-allowed border-[#3a332a] bg-[rgba(14,13,12,0.55)] opacity-60'
                      }`}
                    >
                      <LocationPreviewCanvas env={loc.id} />
                      <div className="f-anton mt-1 truncate text-[12px] leading-tight text-[var(--newsprint)] [@media(max-height:480px)]:text-[11px]">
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
              <div className="mt-2.5 space-y-2.5">
                {/* Weekly Challenge card */}
                <div className="rounded-lg border-2 border-[var(--bronze)]/70 bg-[rgba(14,13,12,0.75)] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="f-plex text-[9px] font-semibold tracking-[0.18em] text-[var(--gold)]">
                        WEEKLY CHALLENGE · {weekly.weekKey}
                      </div>
                      <div className="f-anton text-[18px] leading-tight text-[var(--newsprint)]">
                        {weekly.title}
                      </div>
                    </div>
                    {weekly.completed ? (
                      <span className="stamp !px-2 !py-0.5 !text-[12px]">BEATEN</span>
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

                {/* 5 Free Unlocks checklist */}
                <div className="grid grid-cols-1 gap-1.5">
                  {UNLOCKS.map((u) => {
                    const done = bestScore >= u.threshold;
                    return (
                      <div
                        key={u.id}
                        className={`flex items-center justify-between rounded border px-2.5 py-1.5 ${
                          done
                            ? 'border-[var(--ticker)]/60 bg-[rgba(47,210,122,0.1)]'
                            : 'border-[var(--bronze)]/35 bg-[rgba(14,13,12,0.5)]'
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
        </div>
      </div>

    </div>
  );
});
