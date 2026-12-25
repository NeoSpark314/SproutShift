const STORAGE_KEY = 'sprout-shift-progress-v1';

export interface LevelProgress {
  completed: boolean;
  bestMoves: number;
}

export interface SaveData {
  levels: Record<string, LevelProgress>;
  lastLevelId: string | null;
  lastLevelByWorld: Record<string, string>;
  muted: boolean;
}

const DEFAULT_SAVE: SaveData = {
  levels: {},
  lastLevelId: null,
  lastLevelByWorld: {},
  muted: false,
};

export function loadProgress(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, levels: {}, lastLevelByWorld: {} };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      levels: parsed.levels && typeof parsed.levels === 'object' ? { ...parsed.levels } : {},
      lastLevelId: typeof parsed.lastLevelId === 'string' ? parsed.lastLevelId : null,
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
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export function recordLevelClear(data: SaveData, levelId: string, moves: number): SaveData {
  const prev = data.levels[levelId];
  const bestMoves = prev ? Math.min(prev.bestMoves, moves) : moves;
  const next: SaveData = {
    ...data,
    levels: {
      ...data.levels,
      [levelId]: { completed: true, bestMoves },
    },
  };
  saveProgress(next);
  return next;
}

export function setWorldResumeLevel(
  data: SaveData,
  packId: string,
  levelId: string,
): SaveData {
  const next: SaveData = {
    ...data,
    lastLevelId: levelId,
    lastLevelByWorld: {
      ...data.lastLevelByWorld,
      [packId]: levelId,
    },
  };
  saveProgress(next);
  return next;
}

export function resetAllProgress(data: SaveData): SaveData {
  const next: SaveData = {
    levels: {},
    lastLevelId: null,
    lastLevelByWorld: {},
    muted: data.muted,
  };
  saveProgress(next);
  return next;
}
