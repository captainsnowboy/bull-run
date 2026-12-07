/**
 * Missions: three small goals at a time, all completable in a single normal run.
 * Pure + localStorage only (no server, no money). Finishing one pays +MISSION_BONUS_COINS mid-run.
 * Active missions are persisted; finished ones are swapped for new ones when the run ends.
 */

export const MISSION_BONUS_COINS = 20;
export const MISSION_SLOTS = 3;
const LS_MISSIONS = 'bulloncanton_play_missions';
const LS_MISSIONS_TOTAL = 'bulloncanton_play_missions_total';

/** Live numbers the simulation hands to the mission checks (cheap to build, no allocation needed). */
export interface MissionStats {
  coins: number;
  closeCalls: number;
  perfectArcs: number;
  secNoHit: number;
  distance: number;
  score: number;
  smashesOneCharge: number;
  slides: number;
  markets: number;
  saves: number;
}

export interface MissionDef {
  id: string;
  text: string;
  short: string;
  target: number;
  value: (s: MissionStats) => number;
}

export const MISSIONS: readonly MissionDef[] = [
  { id: 'near5', text: 'Near-miss 5 obstacles in one run', short: 'NEAR-MISS ×5', target: 5, value: (s) => s.closeCalls },
  { id: 'coins100', text: 'Collect 100 coins in one run', short: '100 COINS', target: 100, value: (s) => s.coins },
  { id: 'perfect3', text: 'Clear 3 perfect coin arcs in one run', short: 'PERFECT ARC ×3', target: 3, value: (s) => s.perfectArcs },
  { id: 'clean45', text: 'Run 45 seconds without a stumble', short: '45 S CLEAN', target: 45, value: (s) => s.secNoHit },
  { id: 'smash4', text: 'Smash 4 obstacles with one CHARGE', short: 'SMASH ×4', target: 4, value: (s) => s.smashesOneCharge },
  { id: 'dist800', text: 'Reach 800 metres', short: '800 M', target: 800, value: (s) => s.distance },
  { id: 'score3000', text: 'Score 3,000 in one run', short: 'SCORE 3,000', target: 3000, value: (s) => s.score },
  { id: 'slide6', text: 'Slide under 6 hazards in one run', short: 'SLIDE ×6', target: 6, value: (s) => s.slides },
  { id: 'market1', text: 'Trigger BULL MARKET', short: 'BULL MARKET', target: 1, value: (s) => s.markets },
  { id: 'save1', text: 'Get saved by a full CHARGE', short: 'GET SAVED', target: 1, value: (s) => s.saves },
];

const BY_ID: Record<string, MissionDef> = Object.fromEntries(MISSIONS.map((m) => [m.id, m]));

export function getMission(id: string): MissionDef | undefined {
  return BY_ID[id];
}

function lsGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function lsSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

function pickNew(taken: string[], rand: () => number): string {
  const pool = MISSIONS.filter((m) => !taken.includes(m.id));
  return pool[Math.floor(rand() * pool.length) % pool.length].id;
}

/** The three active mission ids (always valid, always 3, persisted). */
export function loadMissions(): string[] {
  let ids: string[] = [];
  try {
    const raw = lsGet(LS_MISSIONS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) ids = parsed.filter((x) => typeof x === 'string' && BY_ID[x]);
    }
  } catch {
    ids = [];
  }
  ids = Array.from(new Set(ids)).slice(0, MISSION_SLOTS);
  // Fresh player: a gentle, fixed starter set so the first runs have clear goals
  const starters = ['coins100', 'near5', 'perfect3'];
  for (const s of starters) if (ids.length < MISSION_SLOTS && !ids.includes(s)) ids.push(s);
  while (ids.length < MISSION_SLOTS) ids.push(pickNew(ids, Math.random));
  lsSet(LS_MISSIONS, JSON.stringify(ids));
  return ids;
}

/** Swap finished missions for new ones (call when a run ends). Returns the new active list. */
export function rotateMissions(active: string[], done: string[]): string[] {
  if (done.length === 0) return active;
  const next = active.slice();
  for (let i = 0; i < next.length; i++) {
    if (done.includes(next[i])) {
      next[i] = pickNew(next, Math.random);
    }
  }
  lsSet(LS_MISSIONS, JSON.stringify(next));
  const total = Number(lsGet(LS_MISSIONS_TOTAL) || 0) + done.length;
  lsSet(LS_MISSIONS_TOTAL, String(total));
  return next;
}

export function loadMissionsTotal(): number {
  return Number(lsGet(LS_MISSIONS_TOTAL) || 0) || 0;
}

const LS_BEST_DIST = 'bulloncanton_play_best_dist';
export function loadBestDistance(): number {
  return Number(lsGet(LS_BEST_DIST) || 0) || 0;
}
export function saveBestDistance(metres: number): boolean {
  if (metres > loadBestDistance()) {
    lsSet(LS_BEST_DIST, String(Math.floor(metres)));
    return true;
  }
  return false;
}
