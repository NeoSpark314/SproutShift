import { LevelDef } from '../engine/types.ts';
import { GENERATED_LEVELS } from './generated/index.ts';
import { WORLD_1_LEVELS } from './world1.ts';
import { WORLD_2_LEVELS } from './world2.ts';
import { WORLD_3_LEVELS } from './world3.ts';
import { WORLD_4_LEVELS } from './world4.ts';

export type WorldCategory = 'campaign' | 'generated';

export interface WorldInfo {
  readonly id: number;
  readonly name: string;
  readonly subtitle: string;
  readonly themeId: 'courtyard' | 'cloister' | 'foundry' | 'terrace';
  readonly category: WorldCategory;
}

export const WORLDS: readonly WorldInfo[] = [
  {
    id: 1,
    name: 'Sunlit Courtyard',
    subtitle: 'Blocks, bridges, and overhangs',
    themeId: 'courtyard',
    category: 'campaign',
  },
  {
    id: 2,
    name: 'Mossy Cloister',
    subtitle: 'Interlocking turnstiles and sweep arcs',
    themeId: 'cloister',
    category: 'campaign',
  },
  {
    id: 3,
    name: 'Brass Foundry',
    subtitle: 'Blocks and turnstiles in harmony',
    themeId: 'foundry',
    category: 'campaign',
  },
  {
    id: 4,
    name: 'Twilight Terrace',
    subtitle: 'Two sprouts, one exit',
    themeId: 'terrace',
    category: 'campaign',
  },
  {
    id: 5,
    name: 'Geared Mechanisms',
    subtitle: 'Generated · Linked turnstiles',
    themeId: 'foundry',
    category: 'generated',
  },
  {
    id: 6,
    name: 'One-Way Currents',
    subtitle: 'Generated · Directional floor valves',
    themeId: 'cloister',
    category: 'generated',
  },
  {
    id: 7,
    name: 'Deep Vault',
    subtitle: 'Generated · Two sprouts, gears & valves',
    themeId: 'terrace',
    category: 'generated',
  },
];

export const CAMPAIGN_LEVELS: readonly LevelDef[] = [
  ...WORLD_1_LEVELS,
  ...WORLD_2_LEVELS,
  ...WORLD_3_LEVELS,
  ...WORLD_4_LEVELS,
];

export { GENERATED_LEVELS };

export const ALL_LEVELS: readonly LevelDef[] = [...CAMPAIGN_LEVELS, ...GENERATED_LEVELS];

export function getWorldInfo(worldId: number): WorldInfo {
  return WORLDS.find((w) => w.id === worldId) ?? WORLDS[0];
}
