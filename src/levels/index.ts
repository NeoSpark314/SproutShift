import { LevelDef } from '../engine/types.ts';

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
  {
    id: 'w1-01-first-bridge',
    world: 1,
    name: 'First Bridge',
    subtitle: 'Push the block into the water to cross.',
    par: 6,
    grid: [
      '#########',
      '#1.A.~.E#',
      '#########',
    ],
  },
];

export function getWorldInfo(worldId: number): WorldInfo {
  return WORLDS.find((w) => w.id === worldId) ?? WORLDS[0];
}
