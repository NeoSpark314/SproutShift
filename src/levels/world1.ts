import { LevelDef } from '../engine/types.ts';

export const WORLD_1_LEVELS: readonly LevelDef[] = [
  {
    id: 'w1-01-first-bridge',
    world: 1,
    name: 'First Bridge',
    par: 6,
    grid: [
      '#########',
      '#1.A.~.E#',
      '#########',
    ],
  },
  {
    id: 'w1-02-two-stones',
    world: 1,
    name: 'Two Stones',
    par: 15,
    grid: [
      '#########',
      '#1...####',
      '#.A..~~E#',
      '#..B.####',
      '#....####',
      '#########',
    ],
  },
  {
    id: 'w1-03-long-timber',
    world: 1,
    name: 'Long Timber',
    par: 10,
    grid: [
      '#########',
      '#1....###',
      '#.AA.~###',
      '####~~.E#',
      '#########',
    ],
  },
  {
    id: 'w1-04-big-square',
    world: 1,
    name: 'Big Square',
    par: 32,
    grid: [
      '###########',
      '#1....#####',
      '#.....#####',
      '#.AA..~~~E#',
      '#.AA.B~~###',
      '#.....#####',
      '###########',
    ],
  },
  {
    id: 'w1-05-crossbeams',
    world: 1,
    name: 'Crossbeams',
    par: 32,
    grid: [
      '############',
      '#1....######',
      '#.AA.B~~~~E#',
      '#....B~#####',
      '#..C..######',
      '#.....######',
      '############',
    ],
  },
];
