import { LevelDef } from '../engine/types.ts';

export const WORLD_2_LEVELS: readonly LevelDef[] = [
  {
    id: 'w2-01-first-swivel',
    world: 2,
    name: 'First Swivel',
    par: 6,
    grid: [
      '#########',
      '#1.....E#',
      '#...*...#',
      '#.......#',
      '#########',
    ],
    turnstiles: [{ x: 4, y: 2, arms: ['N', 'S'] }],
  },
  {
    id: 'w2-02-interlock',
    world: 2,
    name: 'Interlock',
    par: 8,
    grid: [
      '#########',
      '#1.....E#',
      '#..*.*..#',
      '#.......#',
      '#########',
    ],
    turnstiles: [
      { x: 3, y: 2, arms: ['N', 'E', 'S'] },
      { x: 5, y: 2, arms: ['N', 'S'] },
    ],
  },
  {
    id: 'w2-03-revolving-vault',
    world: 2,
    name: 'Revolving Vault',
    par: 12,
    grid: [
      '##########',
      '#1......E#',
      '#.#...*..#',
      '#...*....#',
      '#.....####',
      '##########',
    ],
    turnstiles: [
      { x: 4, y: 3, arms: ['E', 'W'] },
      { x: 6, y: 2, arms: ['N', 'E', 'S', 'W'] },
    ],
  },
  {
    id: 'w2-04-water-gears',
    world: 2,
    name: 'Water Gears',
    par: 12,
    grid: [
      '###########',
      '#1...~...E#',
      '#..*.*.*..#',
      '#......~..#',
      '###########',
    ],
    turnstiles: [
      { x: 3, y: 2, arms: ['N', 'E', 'S'] },
      { x: 5, y: 2, arms: ['N', 'S'] },
      { x: 7, y: 2, arms: ['N', 'S'] },
    ],
  },
  {
    id: 'w2-05-clockwork-knot',
    world: 2,
    name: 'Clockwork Knot',
    par: 17,
    grid: [
      '#########',
      '#1..~...#',
      '#..*.*..#',
      '#......##',
      '#..*.*..#',
      '#...~..E#',
      '#########',
    ],
    turnstiles: [
      { x: 3, y: 2, arms: ['N', 'E'] },
      { x: 5, y: 2, arms: ['N', 'S'] },
      { x: 3, y: 4, arms: ['N', 'W'] },
      { x: 5, y: 4, arms: ['E', 'S', 'W'] },
    ],
  },
];
