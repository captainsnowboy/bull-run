import type { AssetTier, ClipKey, ClipsManifest } from './types';

export const CORE_CLIP_KEYS: readonly ClipKey[] = [
  'run',
  'jump',
  'duck',
  'bear-run',
];

export const ONDEMAND_CLIP_KEYS: readonly ClipKey[] = [
  'stumble',
  'swipe',
  'caught',
  'caught-hold',
];

/**
 * V3 Section D: Real stumble clip returns on every surface by default.
 * Flip to true to re-enable the run-clip hit reaction on non-dust surfaces.
 */
export const USE_RUN_HIT_REACTION = false;

/**
 * Sheets are served from `game3d_s` (the same art with a mild unsharp mask baked in, because the source
 * renders are soft). `?sharp=0` falls back to the untouched originals in `game3d` for A/B comparison.
 */
const ASSETS_BASE =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('sharp') === '0'
    ? '/assets/game3d'
    : '/assets/game3d_s';

interface ResidentEntry {
  bitmap: ImageBitmap;
  decodedBytes: number;
}

export function getTierQueryOverride(): AssetTier | null {
  const params = new URLSearchParams(window.location.search);
  const t = params.get('tier')?.toLowerCase();
  if (t === 'fhd' || t === 'hd' || t === 'sd') {
    return t;
  }
  return null;
}

export function getDeviceMemoryGB(): number {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0
    ? nav.deviceMemory
    : 4;
}

/** Run-clip sheet width (px) per tier, used to pick the smallest tier that stays sharp. */
const TIER_RUN_FW: Record<AssetTier, number> = { fhd: 656, hd: 437, sd: 291 };
const TIER_ORDER: readonly AssetTier[] = ['fhd', 'hd', 'sd'];

/** Next lighter tier for gate fallbacks (fhd -> hd -> sd). */
export function lowerTier(t: AssetTier): AssetTier | null {
  const i = TIER_ORDER.indexOf(t);
  return i >= 0 && i < TIER_ORDER.length - 1 ? TIER_ORDER[i + 1] : null;
}

/**
 * Tier rule: smallest tier whose run sheet is >= 1.25 x the device pixels the bull needs (always downscale = sharp).
 * fhd needs deviceMemory >= 6 (or unknown, e.g. iOS Safari); hd needs >= 3; else sd.
 * `maxTier` caps the choice after a failed performance gate.
 */
export function chooseDesiredTier(
  wantPx: number,
  override: AssetTier | null,
  maxTier: AssetTier | null,
): { tier: AssetTier; reason: string } {
  if (override) {
    return { tier: override, reason: `query ?tier=${override}` };
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  const memKnown = typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0;
  const memGB = memKnown ? (nav.deviceMemory as number) : 4;
  const memCap: AssetTier = !memKnown || memGB >= 6 ? 'fhd' : memGB >= 3 ? 'hd' : 'sd';

  let pick: AssetTier = 'fhd';
  for (let i = TIER_ORDER.length - 1; i >= 0; i--) {
    if (TIER_RUN_FW[TIER_ORDER[i]] >= 1.25 * wantPx) {
      pick = TIER_ORDER[i];
      break;
    }
  }
  let reason = `auto (${Math.round(wantPx)}px)`;
  const capIdx = Math.max(
    TIER_ORDER.indexOf(memCap),
    maxTier ? TIER_ORDER.indexOf(maxTier) : 0,
  );
  if (TIER_ORDER.indexOf(pick) < capIdx) {
    pick = TIER_ORDER[capIdx];
    reason = maxTier && capIdx === TIER_ORDER.indexOf(maxTier) ? 'gate fallback' : `auto (${memGB}GB RAM)`;
  }
  return { tier: pick, reason };
}

function isHtmlFallbackResponse(res: Response): boolean {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return ct.includes('text/html');
}

async function fetchManifest(tier: AssetTier): Promise<ClipsManifest | null> {
  const url = `${ASSETS_BASE}/clips.${tier}.json`;
  try {
    const res = await fetch(url);
    if (!res.ok || isHtmlFallbackResponse(res)) {
      return null;
    }
    const json = (await res.json()) as ClipsManifest;
    if (!json || !json.run || !json['bear-run']) {
      return null;
    }
    return json;
  } catch {
    return null;
  }
}

async function fetchImageBitmap(relFile: string): Promise<ResidentEntry | null> {
  const url = `${ASSETS_BASE}/${relFile}`;
  try {
    const res = await fetch(url);
    if (!res.ok || isHtmlFallbackResponse(res)) {
      return null;
    }
    const blob = await res.blob();
    if (blob.size === 0 || blob.type.includes('text/html')) {
      return null;
    }
    const bitmap = await createImageBitmap(blob);
    const decodedBytes = bitmap.width * bitmap.height * 4;
    return { bitmap, decodedBytes };
  } catch {
    return null;
  }
}

/**
 * Step 1C tier-aware asset manager with always-resident core clips
 * and asynchronous on-demand prefetch + bitmap.close() disposal.
 * Never loads old hit, bear-leap, or bear-roar sheets.
 */
export class AssetManager {
  public clips!: ClipsManifest;
  public tier: AssetTier = 'sd';
  public tierReason = 'sd';
  private unavailable = new Set<AssetTier>();
  /** Called when an on-demand sheet finishes decoding (lets the perf gate re-settle). */
  public onDecoded: (() => void) | null = null;

  private resident = new Map<ClipKey, ResidentEntry>();
  private inFlight = new Map<ClipKey, Promise<void>>();
  private missing = new Set<ClipKey>();
  private generation = 0;
  private disposed = false;

  async init(
    desiredTier: AssetTier,
    reason: string,
  ): Promise<void> {
    await this.loadTier(desiredTier, reason);
  }

  async switchTier(
    desiredTier: AssetTier,
    reason: string,
  ): Promise<boolean> {
    if (desiredTier === this.tier) {
      return false;
    }
    if (this.unavailable.has(desiredTier)) {
      return false;
    }
    await this.loadTier(desiredTier, reason);
    return true;
  }

  /** Loads the wanted tier; if its files are missing, steps down fhd -> hd -> sd. */
  private async loadTier(desiredTier: AssetTier, reason: string): Promise<void> {
    const gen = ++this.generation;
    let tier: AssetTier | null = desiredTier;
    let why = reason;

    while (tier) {
      if (!this.unavailable.has(tier)) {
        const manifest = await fetchManifest(tier);
        const runCheck = manifest ? await fetchImageBitmap(manifest.run.file) : null;
        if (manifest && runCheck) {
          let entries: Map<ClipKey, ResidentEntry> | null = null;
          try {
            entries = await this.decodeCoreClips(manifest, runCheck);
          } catch {
            entries = null;
          }
          if (entries) {
            if (this.disposed || gen !== this.generation) {
              entries.forEach((e) => e.bitmap.close());
              return;
            }
            this.commitTier(tier, why, manifest, entries);
            return;
          }
        } else {
          runCheck?.bitmap.close();
        }
        this.unavailable.add(tier);
      }
      const next = lowerTier(tier);
      if (next) why = `${next} (${tier} missing)`;
      tier = next;
    }

    // Last resort: legacy clips.json
    const res = await fetch(`${ASSETS_BASE}/clips.json`);
    if (!res.ok || isHtmlFallbackResponse(res)) {
      throw new Error('Failed to load any clip manifest');
    }
    const manifest = (await res.json()) as ClipsManifest;
    const entries = await this.decodeCoreClips(manifest, null);
    if (this.disposed || gen !== this.generation) {
      entries.forEach((e) => e.bitmap.close());
      return;
    }
    this.commitTier('sd', 'legacy clips.json', manifest, entries);
  }

  private async decodeCoreClips(
    manifest: ClipsManifest,
    predecodedRun: ResidentEntry | null,
  ): Promise<Map<ClipKey, ResidentEntry>> {
    const results = await Promise.all(
      CORE_CLIP_KEYS.map(async (key) => {
        if (key === 'run' && predecodedRun) {
          return { key, entry: predecodedRun };
        }
        const def = manifest[key];
        const entry = await fetchImageBitmap(def.file);
        if (!entry) {
          throw new Error(`Failed to decode required core sheet: ${def.file}`);
        }
        return { key, entry };
      }),
    );

    const map = new Map<ClipKey, ResidentEntry>();
    for (let i = 0; i < results.length; i++) {
      map.set(results[i].key, results[i].entry);
    }
    return map;
  }

  private commitTier(
    tier: AssetTier,
    reason: string,
    manifest: ClipsManifest,
    nextCore: Map<ClipKey, ResidentEntry>,
  ): void {
    // Close all previously resident bitmaps cleanly
    this.resident.forEach((entry) => entry.bitmap.close());
    this.resident = nextCore;
    this.inFlight.clear();
    this.missing.clear();
    this.clips = manifest;
    this.tier = tier;
    this.tierReason = reason;
  }

  getBitmap(key: ClipKey): ImageBitmap | null {
    return this.resident.get(key)?.bitmap ?? null;
  }

  isLoaded(key: ClipKey): boolean {
    return this.resident.has(key);
  }

  isMissing(key: ClipKey): boolean {
    return this.missing.has(key);
  }

  /**
   * Asynchronous on-demand prefetch. Never blocks frame loop.
   */
  prefetch(key: ClipKey): void {
    if (
      this.disposed ||
      !this.clips ||
      this.resident.has(key) ||
      this.inFlight.has(key) ||
      this.missing.has(key)
    ) {
      return;
    }

    const def = this.clips[key];
    if (!def) {
      this.missing.add(key);
      return;
    }

    const gen = this.generation;
    const task = fetchImageBitmap(def.file)
      .then((entry) => {
        this.inFlight.delete(key);
        if (this.disposed || gen !== this.generation) {
          entry?.bitmap.close();
          return;
        }
        if (!entry) {
          this.missing.add(key);
          return;
        }
        this.resident.set(key, entry);
        this.onDecoded?.();
      })
      .catch(() => {
        this.inFlight.delete(key);
        this.missing.add(key);
      });

    this.inFlight.set(key, task);
  }

  /**
   * Releases an on-demand bitmap via bitmap.close() to free GPU/RGBA RAM.
   * Always-resident core clips are never released here.
   */
  release(key: ClipKey): void {
    if (CORE_CLIP_KEYS.includes(key)) {
      return;
    }
    const entry = this.resident.get(key);
    if (entry) {
      entry.bitmap.close();
      this.resident.delete(key);
    }
  }

  getResidentStats(): { residentMB: number; residentClipCount: number } {
    let bytes = 0;
    this.resident.forEach((entry) => {
      bytes += entry.decodedBytes;
    });
    return {
      residentMB: bytes / (1024 * 1024),
      residentClipCount: this.resident.size,
    };
  }

  dispose(): void {
    this.disposed = true;
    this.generation++;
    this.resident.forEach((entry) => entry.bitmap.close());
    this.resident.clear();
    this.inFlight.clear();
  }
}
