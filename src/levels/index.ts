import { LevelDef } from '../engine/types.ts';
import { WORLD_1_LEVELS } from './world1.ts';
import { WORLD_2_LEVELS } from './world2.ts';
import { WORLD_3_LEVELS } from './world3.ts';
import { WORLD_4_LEVELS } from './world4.ts';

export interface WorldInfo {
  readonly id: number;
  readonly name: string;
  readonly subtitle: string;
  readonly themeId: 'courtyard' | 'cloister' | 'foundry' | 'terrace';
}

export const WORLDS: readonly WorldInfo[] = [
  {
    id: 1,
    name: 'Sunlit Courtyard',
    subtitle: 'Blocks, bridges, and overhangs',
    themeId: 'courtyard',
  },
  {
    id: 2,
    name: 'Mossy Cloister',
    subtitle: 'Rotating turnstiles and sweep arcs',
    themeId: 'cloister',
  },
  {
    id: 3,
    name: 'Brass Foundry',
    subtitle: 'Blocks and turnstiles in harmony',
    themeId: 'foundry',
  },
  {
    id: 4,
    name: 'Twilight Terrace',
    subtitle: 'Two sprouts, one exit',
    themeId: 'terrace',
  },
];

export const CAMPAIGN_LEVELS: readonly LevelDef[] = [
  ...WORLD_1_LEVELS,
  ...WORLD_2_LEVELS,
  ...WORLD_3_LEVELS,
  ...WORLD_4_LEVELS,
];

export function getWorldInfo(worldId: number): WorldInfo {
  return WORLDS.find((w) => w.id === worldId) ?? WORLDS[0];
}
