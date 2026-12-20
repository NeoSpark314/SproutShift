import { LevelDef } from '../engine/types.ts';

export const WORLD_4_LEVELS: readonly LevelDef[] = [
  {
    id: 'w4-01-meet-lumi',
    world: 4,
    name: 'Meet Lumi',
    par: 17,
    grid: [
      '#########',
      '#1.~...E#',
      '#..#....#',
      '#..~A.2.#',
      '#########',
    ],
  },
  {
    id: 'w4-02-passing-the-torch',
    world: 4,
    name: 'Passing the Torch',
    par: 18,
    grid: [
      '###########',
      '#1.B....~E#',
      '#...*..2###',
      '#....AA.###',
      '####.~~.###',
      '###########',
    ],
    turnstiles: [{ x: 4, y: 2, arms: ['N', 'E', 'S'] }],
  },
  {
    id: 'w4-03-ping-pong-gates',
    world: 4,
    name: 'Ping-Pong Gates',
    par: 24,
    grid: [
      '############',
      '#1A......~E#',
      '#...*#..####',
      '#####..~B2##',
      '############',
    ],
    turnstiles: [{ x: 4, y: 2, arms: ['N'] }],
  },
  {
    id: 'w4-04-interlock-coop',
    world: 4,
    name: 'Interlock Coop',
    par: 37,
    grid: [
      '############',
      '#1A......~E#',
      '#...*.*#..##',
      '#......#2.##',
      '############',
    ],
    turnstiles: [
      { x: 4, y: 2, arms: ['N', 'E'] },
      { x: 6, y: 2, arms: ['N'] },
    ],
  },
  {
    id: 'w4-05-twilight-knot',
    world: 4,
    name: 'Twilight Knot',
    par: 40,
    grid: [
      '##############',
      '#.AA......~~E#',
      '#1...*.*#.####',
      '#...B...#2####',
      '#...~...######',
      '##############',
    ],
    turnstiles: [
      { x: 5, y: 2, arms: ['N', 'E'] },
      { x: 7, y: 2, arms: ['N'] },
    ],
  },
];
