import { LevelDef } from '../engine/types.ts';
import {
  GENERATED_GEARS_LEVELS,
  GENERATED_LEVELS,
  GENERATED_MASTER_LEVELS,
  GENERATED_ONEWAY_LEVELS,
} from './generated/index.ts';
import { WORLD_1_LEVELS } from './world1.ts';
import { WORLD_2_LEVELS } from './world2.ts';
import { WORLD_3_LEVELS } from './world3.ts';
import { WORLD_4_LEVELS } from './world4.ts';

export type WorldPackId = 'gears' | 'oneway' | 'vault' | 'legacy';
export type WorldCategory = 'campaign' | 'generated';

export interface WorldInfo {
  readonly id: number;
  readonly name: string;
  readonly subtitle: string;
  readonly themeId: 'courtyard' | 'cloister' | 'foundry' | 'terrace';
  readonly category: WorldCategory;
  readonly packId: WorldPackId;
}

export interface WorldPack {
  readonly id: WorldPackId;
  readonly name: string;
  readonly tagline: string;
  readonly accent: string;
  readonly themeId: 'courtyard' | 'cloister' | 'foundry' | 'terrace';
  readonly levels: readonly LevelDef[];
}

export const WORLDS: readonly WorldInfo[] = [
  {
    id: 1,
    name: 'Sunlit Courtyard',
    subtitle: 'Blocks, bridges, and overhangs',
    themeId: 'courtyard',
    category: 'campaign',
    packId: 'legacy',
  },
  {
    id: 2,
    name: 'Mossy Cloister',
    subtitle: 'Interlocking turnstiles and sweep arcs',
    themeId: 'cloister',
    category: 'campaign',
    packId: 'legacy',
  },
  {
    id: 3,
    name: 'Brass Foundry',
    subtitle: 'Blocks and turnstiles in harmony',
    themeId: 'foundry',
    category: 'campaign',
    packId: 'legacy',
  },
  {
    id: 4,
    name: 'Twilight Terrace',
    subtitle: 'Two sprouts, one exit',
    themeId: 'terrace',
    category: 'campaign',
    packId: 'legacy',
  },
  {
    id: 5,
    name: 'Geared Mechanisms',
    subtitle: 'Synchronized linked turnstiles',
    themeId: 'foundry',
    category: 'generated',
    packId: 'gears',
  },
  {
    id: 6,
    name: 'One-Way Currents',
    subtitle: 'Directional floor valves',
    themeId: 'cloister',
    category: 'generated',
    packId: 'oneway',
  },
  {
    id: 7,
    name: 'Deep Vault',
    subtitle: 'Two sprouts, gears & valves',
    themeId: 'terrace',
    category: 'generated',
    packId: 'vault',
  },
];

export const CAMPAIGN_LEVELS: readonly LevelDef[] = [
  ...WORLD_1_LEVELS,
  ...WORLD_2_LEVELS,
  ...WORLD_3_LEVELS,
  ...WORLD_4_LEVELS,
];

export { GENERATED_LEVELS };

function packFromWorld(
  worldId: number,
  accent: string,
  levels: readonly LevelDef[],
): WorldPack {
  const w = getWorldInfo(worldId);
  return {
    id: w.packId,
    name: w.name,
    tagline: w.subtitle,
    accent,
    themeId: w.themeId,
    levels,
  };
}

export const WORLD_PACKS: readonly WorldPack[] = [
  {
    id: 'legacy',
    name: 'Sprout Valley',
    tagline: '20 handcrafted classic puzzles',
    accent: '#e0ad48',
    themeId: 'courtyard',
    levels: CAMPAIGN_LEVELS,
  },
  packFromWorld(5, '#2db7c7', GENERATED_GEARS_LEVELS),
  packFromWorld(6, '#57b887', GENERATED_ONEWAY_LEVELS),
  packFromWorld(7, '#b584e8', GENERATED_MASTER_LEVELS),
];

export const ALL_LEVELS: readonly LevelDef[] = [
  ...CAMPAIGN_LEVELS,
  ...GENERATED_LEVELS,
];

export function getWorldInfo(worldId: number): WorldInfo {
  return WORLDS.find((w) => w.id === worldId) ?? WORLDS[0];
}

export function getPackForLevel(level: LevelDef): WorldPack {
  const packId = getWorldInfo(level.world).packId;
  return WORLD_PACKS.find((p) => p.id === packId) ?? WORLD_PACKS[0];
}
