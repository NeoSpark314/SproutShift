import { LevelDef } from '../engine/types.ts';

export const SAVE_VERSION = 2;
const STORAGE_KEY = `sprout-shift-progress-v${SAVE_VERSION}`;

export interface LevelProgress {
  completed: boolean;
  bestMoves: number;
}

export interface SaveData {
  version: number;
  /** Keyed by deterministic map content hash so identical maps stay solved across reorganizations, while modified maps reset cleanly. */
  levels: Record<string, LevelProgress>;
  /** Keyed by WorldPackId -> map content hash of the last played/resumed stage. */
  lastLevelByWorld: Record<string, string>;
  muted: boolean;
}

const DEFAULT_SAVE: SaveData = {
  version: SAVE_VERSION,
  levels: {},
  lastLevelByWorld: {},
  muted: false,
};

const hashCache = new WeakMap<LevelDef, string>();

/**
 * Computes a deterministic content hash for a level's playable geometry
 * (grid + canonicalized turnstiles). Identical maps always yield the same key
 * regardless of ID, name, or world order; any map edit produces a new key.
 */
export function computeLevelHash(level: LevelDef): string {
  const cached = hashCache.get(level);
  if (cached) return cached;

  const turnstiles = [...(level.turnstiles ?? [])]
    .map((t) => ({
      x: t.x,
      y: t.y,
      arms: [...t.arms].sort().join(''),
      g: t.linkGroup ?? 0,
    }))
    .sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));

  const canonical =
    level.grid.join('\n') +
    '|' +
    turnstiles.map((t) => `${t.x},${t.y}:${t.arms}:${t.g}`).join(';');

  // Dual 32-bit FNV-1a (with distinct seeds) -> compact 16-hex-char fingerprint
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < canonical.length; i++) {
    const c = canonical.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hash =
    'm_' +
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0');
  hashCache.set(level, hash);
  return hash;
}

export function getLevelProgress(data: SaveData, level: LevelDef): LevelProgress | undefined {
  return data.levels[computeLevelHash(level)];
}

export function loadProgress(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, levels: {}, lastLevelByWorld: {} };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    if (parsed.version !== SAVE_VERSION) {
      return { ...DEFAULT_SAVE, levels: {}, lastLevelByWorld: {}, muted: Boolean(parsed.muted) };
    }
    return {
      version: SAVE_VERSION,
      levels: parsed.levels && typeof parsed.levels === 'object' ? { ...parsed.levels } : {},
      lastLevelByWorld:
        parsed.lastLevelByWorld && typeof parsed.lastLevelByWorld === 'object'
          ? { ...parsed.lastLevelByWorld }
          : {},
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { ...DEFAULT_SAVE, levels: {}, lastLevelByWorld: {} };
  }
}

export function saveProgress(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...data, version: SAVE_VERSION }));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export function recordLevelClear(data: SaveData, level: LevelDef, moves: number): SaveData {
  const key = computeLevelHash(level);
  const prev = data.levels[key];
  const bestMoves = prev ? Math.min(prev.bestMoves, moves) : moves;
  const next: SaveData = {
    ...data,
    version: SAVE_VERSION,
    levels: {
      ...data.levels,
      [key]: { completed: true, bestMoves },
    },
  };
  saveProgress(next);
  return next;
}

export function setWorldResumeLevel(
  data: SaveData,
  packId: string,
  level: LevelDef,
): SaveData {
  const next: SaveData = {
    ...data,
    version: SAVE_VERSION,
    lastLevelByWorld: {
      ...data.lastLevelByWorld,
      [packId]: computeLevelHash(level),
    },
  };
  saveProgress(next);
  return next;
}

export function resetAllProgress(data: SaveData): SaveData {
  const next: SaveData = {
    version: SAVE_VERSION,
    levels: {},
    lastLevelByWorld: {},
    muted: data.muted,
  };
  saveProgress(next);
  return next;
}
