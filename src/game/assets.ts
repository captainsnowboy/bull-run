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

const ASSETS_BASE = '/assets/game3d';

interface ResidentEntry {
  bitmap: ImageBitmap;
  decodedBytes: number;
}

export function getTierQueryOverride(): AssetTier | null {
  const params = new URLSearchParams(window.location.search);
  const t = params.get('tier')?.toLowerCase();
  if (t === 'hd' || t === 'sd') {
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

/**
 * Tier choice rule from Step 1C:
 * Use hd when wantPx > 360 AND (navigator.deviceMemory || 4) >= 3; otherwise sd.
 */
export function chooseDesiredTier(
  wantPx: number,
  override: AssetTier | null,
  forceSdAfterGateFail: boolean,
): { tier: AssetTier; reason: string } {
  if (forceSdAfterGateFail) {
    return { tier: 'sd', reason: 'gate fallback' };
  }
  if (override) {
    return { tier: override, reason: `query ?tier=${override}` };
  }
  const memGB = getDeviceMemoryGB();
  if (wantPx > 360 && memGB >= 3) {
    return { tier: 'hd', reason: `auto (${Math.round(wantPx)}px)` };
  }
  return {
    tier: 'sd',
    reason: wantPx <= 360 ? `auto (${Math.round(wantPx)}px<=360)` : `auto (${memGB}GB RAM)`,
  };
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
  public hdAvailable: boolean | null = null;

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
    if (desiredTier === 'hd' && this.hdAvailable === false) {
      return false;
    }
    await this.loadTier(desiredTier, reason);
    return true;
  }

  private async loadTier(desiredTier: AssetTier, reason: string): Promise<void> {
    const gen = ++this.generation;
    let activeTier: AssetTier = desiredTier;
    let activeReason = reason;
    let manifest: ClipsManifest | null = null;

    if (desiredTier === 'hd' && this.hdAvailable !== false) {
      const hdManifest = await fetchManifest('hd');
      if (hdManifest) {
        // Verify hd folder actually has run sheet before committing to hd tier
        const hdRunCheck = await fetchImageBitmap(hdManifest.run.file);
        if (hdRunCheck) {
          this.hdAvailable = true;
          manifest = hdManifest;
          // Reuse this already-decoded run bitmap below
          const nextEntries = await this.decodeCoreClips(hdManifest, hdRunCheck);
          if (this.disposed || gen !== this.generation) {
            nextEntries.forEach((e) => e.bitmap.close());
            return;
          }
          this.commitTier('hd', activeReason, manifest, nextEntries);
          return;
        }
      }
      this.hdAvailable = false;
      activeTier = 'sd';
      activeReason = 'sd (hd missing)';
    }

    manifest = await fetchManifest('sd');
    if (!manifest) {
      // Fallback to clips.json (which is a copy of sd in this kit)
      const res = await fetch(`${ASSETS_BASE}/clips.json`);
      if (!res.ok || isHtmlFallbackResponse(res)) {
        throw new Error('Failed to load clips.sd.json / clips.json');
      }
      manifest = (await res.json()) as ClipsManifest;
    }

    const nextEntries = await this.decodeCoreClips(manifest, null);
    if (this.disposed || gen !== this.generation) {
      nextEntries.forEach((e) => e.bitmap.close());
      return;
    }
    this.commitTier(activeTier, activeReason, manifest, nextEntries);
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
