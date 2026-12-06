/**
 * Meta progression, career ranks, locations, free score unlocks, Daily Run UTC seeding,
 * Weekly Challenge, and bulloncanton_play_* localStorage persistence.
 */

import type { EnvName } from './world';

export const LS_KEYS = {
  best: 'bulloncanton_play_best',
  unlocks: 'bulloncanton_play_unlocks',
  firstJump: 'bulloncanton_play_first_jump',
  location: 'bulloncanton_play_location',
  weekly: 'bulloncanton_play_weekly',
  muted: 'bulloncanton_play_muted',
  dailyBest: 'bulloncanton_play_daily_best',
} as const;

export interface RankDef {
  id: string;
  title: string;
  minScore: number;
}

export const RANKS: readonly RankDef[] = [
  { id: 'intern', title: 'INTERN', minScore: 0 },
  { id: 'analyst', title: 'ANALYST', minScore: 600 },
  { id: 'associate', title: 'ASSOCIATE', minScore: 1800 },
  { id: 'vp', title: 'VP', minScore: 4000 },
  { id: 'md', title: 'MANAGING DIRECTOR', minScore: 8000 },
  { id: 'bull', title: 'THE BULL', minScore: 15000 },
];

export function getRankForScore(score: number): RankDef {
  let current = RANKS[0];
  for (let i = 0; i < RANKS.length; i++) {
    if (score >= RANKS[i].minScore) current = RANKS[i];
  }
  return current;
}

export function getNextRank(score: number): RankDef | null {
  for (let i = 0; i < RANKS.length; i++) {
    if (score < RANKS[i].minScore) return RANKS[i];
  }
  return null;
}

export type UnlockId = 'bronzeDust' | 'candleTrail' | 'chargeBurst' | 'creamOutline' | 'bronzeStreak';

export interface UnlockDef {
  id: UnlockId;
  threshold: number;
  title: string;
  desc: string;
}

export const UNLOCKS: readonly UnlockDef[] = [
  { id: 'bronzeDust', threshold: 600, title: 'BRONZE DUST', desc: 'Metallic bronze hoof dust' },
  { id: 'candleTrail', threshold: 1800, title: 'GREEN CANDLE TRAIL', desc: 'Rising green candles on stride' },
  { id: 'chargeBurst', threshold: 4000, title: 'CHARGE COIN BURST', desc: '12 bonus coins on Charge' },
  { id: 'creamOutline', threshold: 8000, title: 'CREAM OUTLINE', desc: 'Editorial cream rim aura' },
  { id: 'bronzeStreak', threshold: 15000, title: 'BRONZE STREAK', desc: 'Gold-bronze speed lines' },
];

export interface UnlockFlags {
  bronzeDust: boolean;
  candleTrail: boolean;
  chargeBurst: boolean;
  creamOutline: boolean;
  bronzeStreak: boolean;
}

export function computeUnlocks(bestScore: number): UnlockFlags {
  return {
    bronzeDust: bestScore >= 600,
    candleTrail: bestScore >= 1800,
    chargeBurst: bestScore >= 4000,
    creamOutline: bestScore >= 8000,
    bronzeStreak: bestScore >= 15000,
  };
}

export interface LocationDef {
  id: EnvName;
  name: string;
  banner: string;
  subtitle: string;
  unlockScore: number;
  speedMult: number;
  bearRegrowthMult: number;
  overheadFreqMult: number;
  coinShowWeight: number;
}

export const LOCATIONS: readonly LocationDef[] = [
  {
    id: 'street',
    name: 'WALL ST · DAY',
    banner: 'WALL STREET, DAY',
    subtitle: 'Asphalt · Yellow dashes',
    unlockScore: 0,
    speedMult: 1.0,
    bearRegrowthMult: 1.0,
    overheadFreqMult: 1.0,
    coinShowWeight: 1.0,
  },
  {
    id: 'night',
    name: 'WALL ST · NIGHT',
    banner: 'WALL STREET, NIGHT',
    subtitle: 'Glowing windows · Fast pace',
    unlockScore: 0,
    speedMult: 1.05,
    bearRegrowthMult: 1.0,
    overheadFreqMult: 1.0,
    coinShowWeight: 1.0,
  },
  {
    id: 'dust',
    name: 'DUST ROAD',
    banner: 'DUST ROAD',
    subtitle: 'Dirt tracks · Hoof dust',
    unlockScore: 600,
    speedMult: 1.03,
    bearRegrowthMult: 1.05,
    overheadFreqMult: 1.15,
    coinShowWeight: 1.1,
  },
  {
    id: 'mud',
    name: 'MUDDY LANE',
    banner: 'MUDDY LANE',
    subtitle: 'Rain puddles · Heavy footing',
    unlockScore: 1500,
    speedMult: 0.98,
    bearRegrowthMult: 0.9,
    overheadFreqMult: 1.0,
    coinShowWeight: 1.15,
  },
  {
    id: 'storm',
    name: 'BLACK SWAN',
    banner: 'WALL STREET, STORM',
    subtitle: 'Storm squall · More overheads',
    unlockScore: 3000,
    speedMult: 1.08,
    bearRegrowthMult: 0.92,
    overheadFreqMult: 1.35,
    coinShowWeight: 1.0,
  },
  {
    id: 'dawn',
    name: 'BELL OPEN',
    banner: 'WALL STREET, DAWN',
    subtitle: 'Opening bell · Coin heavy',
    unlockScore: 6000,
    speedMult: 1.1,
    bearRegrowthMult: 1.12,
    overheadFreqMult: 1.15,
    coinShowWeight: 1.4,
  },
];

export function getLocationDef(env: EnvName): LocationDef {
  const found = LOCATIONS.find((l) => l.id === env);
  if (found) return found;
  return LOCATIONS[0];
}

export function isLocationUnlocked(env: EnvName, bestScore: number): boolean {
  const def = getLocationDef(env);
  return bestScore >= def.unlockScore;
}

// ---------------------------------------------------------------------------
// Daily Run (deterministic UTC seed) & Weekly Challenge (ISO week, target 3000)
// ---------------------------------------------------------------------------

export function getUtcDateKey(now = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function hashString32(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 0x1badf00d;
}

export function getDailySeed(env: EnvName, now = new Date()): number {
  return hashString32(`BULLRUN-DAILY-${getUtcDateKey(now)}-${env}`);
}

export function getIsoWeekKey(now = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export interface WeeklyChallengeInfo {
  weekKey: string;
  target: number;
  title: string;
  completed: boolean;
  bestThisWeek: number;
}

export const WEEKLY_TARGET = 3000;

export function makeRunCode(score: number, coins: number, env: EnvName, daily: boolean): string {
  const raw = `${Math.floor(score)}-${coins}-${env}-${daily ? getUtcDateKey() : 'STD'}`;
  const h = hashString32(raw);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  let n = h;
  for (let i = 0; i < 6; i++) {
    code += chars[n % chars.length];
    n = Math.floor(n / chars.length) ^ (h >>> (i * 3));
    n = n >>> 0;
  }
  return code;
}

// ---------------------------------------------------------------------------
// Safe localStorage helpers
// ---------------------------------------------------------------------------

function lsGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function lsSet(key: string, val: string): void {
  try {
    window.localStorage.setItem(key, val);
  } catch {
    // ignore private mode / quota errors
  }
}

export function loadBestScore(): number {
  const legacy = Number(lsGet('bulloncanton.best.v1') || 0);
  const current = Number(lsGet(LS_KEYS.best) || 0);
  const v = Math.max(Number.isFinite(legacy) ? legacy : 0, Number.isFinite(current) ? current : 0);
  return Math.max(0, Math.floor(v));
}

export function saveBestScore(score: number): void {
  const v = Math.max(0, Math.floor(score));
  lsSet(LS_KEYS.best, String(v));
  lsSet(LS_KEYS.unlocks, JSON.stringify(computeUnlocks(v)));
}

export function loadSavedLocation(): EnvName {
  const v = lsGet(LS_KEYS.location);
  if (v === 'street' || v === 'day' || v === 'dawn' || v === 'night' || v === 'storm' || v === 'mud' || v === 'dust') {
    return v;
  }
  return 'street';
}

export function saveLocation(env: EnvName): void {
  lsSet(LS_KEYS.location, env);
}

export function loadHasFirstJumped(): boolean {
  return lsGet(LS_KEYS.firstJump) === '1';
}

export function markFirstJumped(): void {
  lsSet(LS_KEYS.firstJump, '1');
}

export function loadMuted(): boolean {
  return lsGet(LS_KEYS.muted) === '1';
}

export function saveMuted(muted: boolean): void {
  lsSet(LS_KEYS.muted, muted ? '1' : '0');
}

export function loadWeeklyState(now = new Date()): WeeklyChallengeInfo {
  const weekKey = getIsoWeekKey(now);
  let completed = false;
  let bestThisWeek = 0;
  try {
    const raw = lsGet(LS_KEYS.weekly);
    if (raw) {
      const parsed = JSON.parse(raw) as { weekKey?: string; completed?: boolean; best?: number };
      if (parsed.weekKey === weekKey) {
        completed = Boolean(parsed.completed);
        bestThisWeek = Number(parsed.best) || 0;
      }
    }
  } catch {
    // ignore corrupt JSON
  }
  return {
    weekKey,
    target: WEEKLY_TARGET,
    title: `OUTRUN ${WEEKLY_TARGET.toLocaleString()} PTS`,
    completed,
    bestThisWeek,
  };
}

export function recordWeeklyScore(score: number, now = new Date()): { info: WeeklyChallengeInfo; newlyBeaten: boolean } {
  const prev = loadWeeklyState(now);
  const bestThisWeek = Math.max(prev.bestThisWeek, Math.floor(score));
  const completed = prev.completed || bestThisWeek >= WEEKLY_TARGET;
  const newlyBeaten = !prev.completed && completed;
  lsSet(LS_KEYS.weekly, JSON.stringify({ weekKey: prev.weekKey, completed, best: bestThisWeek }));
  return {
    info: { ...prev, completed, bestThisWeek },
    newlyBeaten,
  };
}

export function loadDailyBest(env: EnvName, now = new Date()): number {
  const key = `${getUtcDateKey(now)}:${env}`;
  try {
    const raw = lsGet(LS_KEYS.dailyBest);
    if (!raw) return 0;
    const map = JSON.parse(raw) as Record<string, number>;
    return Math.max(0, Math.floor(Number(map[key]) || 0));
  } catch {
    return 0;
  }
}

export function saveDailyBest(env: EnvName, score: number, now = new Date()): boolean {
  const key = `${getUtcDateKey(now)}:${env}`;
  let map: Record<string, number> = {};
  try {
    const raw = lsGet(LS_KEYS.dailyBest);
    if (raw) map = JSON.parse(raw) as Record<string, number>;
  } catch {
    map = {};
  }
  const prev = Math.max(0, Math.floor(Number(map[key]) || 0));
  const next = Math.floor(score);
  if (next > prev) {
    map[key] = next;
    lsSet(LS_KEYS.dailyBest, JSON.stringify(map));
    return true;
  }
  return false;
}
