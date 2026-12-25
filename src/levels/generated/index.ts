import { LevelDef } from '../../engine/types.ts';
import { GENERATED_GEARS_LEVELS } from './gears.ts';
import { GENERATED_MASTER_LEVELS } from './master.ts';
import { GENERATED_ONEWAY_LEVELS } from './oneway.ts';

export { GENERATED_GEARS_LEVELS, GENERATED_ONEWAY_LEVELS, GENERATED_MASTER_LEVELS };

export const GENERATED_LEVELS: readonly LevelDef[] = [
  ...GENERATED_GEARS_LEVELS,
  ...GENERATED_ONEWAY_LEVELS,
  ...GENERATED_MASTER_LEVELS,
];
