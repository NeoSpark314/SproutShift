import { LevelDef } from './types.ts';

export type StarRating = 0 | 1 | 2 | 3;

export interface StarThresholds {
  /** Maximum moves for 3 stars (exact optimal par). */
  readonly threeStar: number;
  /** Maximum moves for 2 stars. */
  readonly twoStar: number;
}

/**
 * Automatic 1-3 star thresholds derived directly from each level's verified optimal par.
 * - 3 stars: moves <= par (optimal)
 * - 2 stars: moves <= par + max(3, ceil(par * 0.25))
 * - 1 star:  any completion above twoStar
 */
export function getStarThresholds(par: number): StarThresholds {
  const safePar = Math.max(1, Math.round(par));
  const margin = Math.max(3, Math.ceil(safePar * 0.25));
  return {
    threeStar: safePar,
    twoStar: safePar + margin,
  };
}

/**
 * Computes the earned star rating (1..3) for a completed level given moves and optional par.
 * Returns 0 if not completed (`bestMoves == null`).
 */
export function computeStars(
  bestMoves: number | null | undefined,
  par: number | undefined,
): StarRating {
  if (bestMoves === null || bestMoves === undefined || bestMoves < 0) return 0;
  if (par === undefined) return 3;
  const { threeStar, twoStar } = getStarThresholds(par);
  if (bestMoves <= threeStar) return 3;
  if (bestMoves <= twoStar) return 2;
  return 1;
}

export interface WorldStarSummary {
  readonly cleared: number;
  readonly total: number;
  readonly earnedStars: number;
  readonly maxStars: number;
}

export function summarizeWorldStars(
  levels: readonly LevelDef[],
  progressByKey: Readonly<Record<string, { completed: boolean; bestMoves: number } | undefined>>,
  getKey: (level: LevelDef) => string = (level) => level.id,
): WorldStarSummary {
  let cleared = 0;
  let earnedStars = 0;
  for (const level of levels) {
    const prog = progressByKey[getKey(level)];
    if (prog?.completed) {
      cleared++;
      earnedStars += computeStars(prog.bestMoves, level.par);
    }
  }
  return {
    cleared,
    total: levels.length,
    earnedStars,
    maxStars: levels.length * 3,
  };
}
