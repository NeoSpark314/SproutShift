export type ThemeId = 'courtyard' | 'cloister' | 'foundry' | 'terrace';

export interface BlockPalette {
  readonly top: string;
  readonly topHighlight: string;
  readonly side: string;
  readonly border: string;
  readonly inlay: string;
}

export interface WorldTheme {
  readonly id: ThemeId;
  readonly bgOuter: string;
  readonly bgGlow: string;
  readonly boardShadow: string;
  readonly floorA: string;
  readonly floorB: string;
  readonly floorLine: string;
  readonly wallTop: string;
  readonly wallHighlight: string;
  readonly wallSide: string;
  readonly wallBorder: string;
  readonly pitDeep: string;
  readonly pitShallow: string;
  readonly pitRim: string;
  readonly pitShimmer: string;
  readonly filledTop: string;
  readonly filledBorder: string;
  readonly exitBase: string;
  readonly exitStep: string;
  readonly exitGlow: string;
  readonly pivotMetal: string;
  readonly pivotHighlight: string;
  readonly pivotSide: string;
  readonly armTop: string;
  readonly armSide: string;
  readonly armTip: string;
  readonly blocks: readonly BlockPalette[];
}

export const WORLD_THEMES: Readonly<Record<ThemeId, WorldTheme>> = {
  courtyard: {
    id: 'courtyard',
    bgOuter: '#1c2420',
    bgGlow: '#29372f',
    boardShadow: 'rgba(8, 13, 10, 0.55)',
    floorA: '#ebe3d2',
    floorB: '#e3dac6',
    floorLine: 'rgba(130, 114, 92, 0.16)',
    wallTop: '#5b6859',
    wallHighlight: '#738270',
    wallSide: '#3a4539',
    wallBorder: '#2d362c',
    pitDeep: '#1d6978',
    pitShallow: '#288596',
    pitRim: '#32484e',
    pitShimmer: 'rgba(182, 240, 248, 0.38)',
    filledTop: '#c4ab89',
    filledBorder: '#9b8262',
    exitBase: '#33281d',
    exitStep: '#d8a64e',
    exitGlow: 'rgba(247, 211, 114, 0.45)',
    pivotMetal: '#d1a447',
    pivotHighlight: '#f2d382',
    pivotSide: '#8c6623',
    armTop: '#8c5a37',
    armSide: '#59361e',
    armTip: '#d9ae52',
    blocks: [
      {
        top: '#d46b4b',
        topHighlight: '#e88769',
        side: '#963f27',
        border: '#752d1a',
        inlay: 'rgba(255, 224, 206, 0.35)',
      },
      {
        top: '#d99a3b',
        topHighlight: '#edb861',
        side: '#99651c',
        border: '#754b10',
        inlay: 'rgba(255, 242, 204, 0.36)',
      },
      {
        top: '#4e9b79',
        topHighlight: '#6db897',
        side: '#2d694f',
        border: '#1f4c38',
        inlay: 'rgba(216, 255, 236, 0.34)',
      },
      {
        top: '#6b7fc2',
        topHighlight: '#8b9fd9',
        side: '#43558f',
        border: '#2e3c6b',
        inlay: 'rgba(222, 231, 255, 0.34)',
      },
    ],
  },
  cloister: {
    id: 'cloister',
    bgOuter: '#172221',
    bgGlow: '#223634',
    boardShadow: 'rgba(6, 14, 13, 0.58)',
    floorA: '#dde3db',
    floorB: '#d3dbd1',
    floorLine: 'rgba(84, 102, 88, 0.16)',
    wallTop: '#4c5f5a',
    wallHighlight: '#627a74',
    wallSide: '#2f3e3b',
    wallBorder: '#212c2a',
    pitDeep: '#185452',
    pitShallow: '#21706d',
    pitRim: '#243c3b',
    pitShimmer: 'rgba(164, 242, 232, 0.35)',
    filledTop: '#aebaa8',
    filledBorder: '#84947e',
    exitBase: '#272a23',
    exitStep: '#d4b457',
    exitGlow: 'rgba(235, 220, 126, 0.45)',
    pivotMetal: '#c79652',
    pivotHighlight: '#ebc588',
    pivotSide: '#825c28',
    armTop: '#7a5840',
    armSide: '#4d3524',
    armTip: '#d6a965',
    blocks: [
      {
        top: '#cf6c5b',
        topHighlight: '#e68c7c',
        side: '#943e30',
        border: '#702a1f',
        inlay: 'rgba(255, 224, 218, 0.35)',
      },
      {
        top: '#cfa242',
        topHighlight: '#e6be67',
        side: '#946c1e',
        border: '#6e4e11',
        inlay: 'rgba(255, 243, 207, 0.35)',
      },
      {
        top: '#448f85',
        topHighlight: '#61ada3',
        side: '#286159',
        border: '#1a453f',
        inlay: 'rgba(210, 252, 246, 0.35)',
      },
      {
        top: '#7f72b8',
        topHighlight: '#9d91cf',
        side: '#534785',
        border: '#3b3163',
        inlay: 'rgba(233, 227, 255, 0.35)',
      },
    ],
  },
  foundry: {
    id: 'foundry',
    bgOuter: '#1c1b20',
    bgGlow: '#2e292b',
    boardShadow: 'rgba(8, 7, 10, 0.62)',
    floorA: '#dfd7ce',
    floorB: '#d5ccc1',
    floorLine: 'rgba(94, 84, 78, 0.17)',
    wallTop: '#56525c',
    wallHighlight: '#6e6a75',
    wallSide: '#36333b',
    wallBorder: '#242228',
    pitDeep: '#1e4a63',
    pitShallow: '#296585',
    pitRim: '#2e3844',
    pitShimmer: 'rgba(165, 222, 252, 0.38)',
    filledTop: '#b5a79a',
    filledBorder: '#8c7e70',
    exitBase: '#2b221e',
    exitStep: '#e6a545',
    exitGlow: 'rgba(255, 198, 102, 0.48)',
    pivotMetal: '#d9a148',
    pivotHighlight: '#f7cf86',
    pivotSide: '#8f621e',
    armTop: '#6e5246',
    armSide: '#453129',
    armTip: '#e6b25c',
    blocks: [
      {
        top: '#cc6245',
        topHighlight: '#e38064',
        side: '#8f3922',
        border: '#6b2715',
        inlay: 'rgba(255, 222, 212, 0.35)',
      },
      {
        top: '#d49535',
        topHighlight: '#ebb45b',
        side: '#946116',
        border: '#6e460c',
        inlay: 'rgba(255, 240, 207, 0.36)',
      },
      {
        top: '#4789ad',
        topHighlight: '#66a7ca',
        side: '#2a5c78',
        border: '#1c4157',
        inlay: 'rgba(214, 241, 255, 0.35)',
      },
      {
        top: '#5d966c',
        topHighlight: '#7bb58a',
        side: '#3a6646',
        border: '#274730',
        inlay: 'rgba(219, 252, 227, 0.34)',
      },
    ],
  },
  terrace: {
    id: 'terrace',
    bgOuter: '#181a29',
    bgGlow: '#252942',
    boardShadow: 'rgba(6, 7, 16, 0.65)',
    floorA: '#dcdce8',
    floorB: '#d1d1e0',
    floorLine: 'rgba(78, 82, 114, 0.17)',
    wallTop: '#4f5273',
    wallHighlight: '#676b91',
    wallSide: '#32344d',
    wallBorder: '#212236',
    pitDeep: '#1d396e',
    pitShallow: '#2a5094',
    pitRim: '#263052',
    pitShimmer: 'rgba(186, 214, 255, 0.42)',
    filledTop: '#aeb0c9',
    filledBorder: '#8486a3',
    exitBase: '#252136',
    exitStep: '#f0c460',
    exitGlow: 'rgba(252, 219, 130, 0.5)',
    pivotMetal: '#e0bc63',
    pivotHighlight: '#fae29e',
    pivotSide: '#99792d',
    armTop: '#7c5672',
    armSide: '#4d3247',
    armTip: '#f0cc75',
    blocks: [
      {
        top: '#d96c79',
        topHighlight: '#f08b97',
        side: '#993e4a',
        border: '#732933',
        inlay: 'rgba(255, 224, 228, 0.35)',
      },
      {
        top: '#e0a54a',
        topHighlight: '#f5c271',
        side: '#9e6c21',
        border: '#754d12',
        inlay: 'rgba(255, 242, 214, 0.36)',
      },
      {
        top: '#4ca697',
        topHighlight: '#6bc2b4',
        side: '#2c7065',
        border: '#1c4d45',
        inlay: 'rgba(214, 255, 248, 0.35)',
      },
      {
        top: '#7582cf',
        topHighlight: '#96a2e6',
        side: '#4b5699',
        border: '#343c70',
        inlay: 'rgba(227, 232, 255, 0.35)',
      },
    ],
  },
};

export interface LinkGroupPalette {
  readonly metal: string;
  readonly highlight: string;
  readonly side: string;
  readonly ring: string;
}

export const LINK_GROUP_PALETTES: readonly LinkGroupPalette[] = [
  {
    metal: '#2db7c7',
    highlight: '#82eef7',
    side: '#176e7a',
    ring: 'rgba(45, 183, 199, 0.34)',
  },
  {
    metal: '#b56ce6',
    highlight: '#e5baff',
    side: '#6c3496',
    ring: 'rgba(181, 108, 230, 0.34)',
  },
  {
    metal: '#ed6a80',
    highlight: '#ffabb9',
    side: '#993245',
    ring: 'rgba(237, 106, 128, 0.34)',
  },
];

export interface PlayerPalette {
  readonly body: string;
  readonly bodyHighlight: string;
  readonly bodyShadow: string;
  readonly leaf: string;
  readonly leafHighlight: string;
  readonly ring: string;
  readonly name: string;
}

export const PLAYER_PALETTES: readonly PlayerPalette[] = [
  {
    name: 'Pip',
    body: '#e35349',
    bodyHighlight: '#ff7b70',
    bodyShadow: '#a62c24',
    leaf: '#4fad52',
    leafHighlight: '#7ed975',
    ring: 'rgba(255, 214, 102, 0.85)',
  },
  {
    name: 'Lumi',
    body: '#f0b83a',
    bodyHighlight: '#ffda78',
    bodyShadow: '#b37a12',
    leaf: '#3ea88b',
    leafHighlight: '#6ed9bc',
    ring: 'rgba(130, 232, 206, 0.88)',
  },
  {
    name: 'Bramble',
    body: '#8e62c9',
    bodyHighlight: '#b38ae8',
    bodyShadow: '#5c368f',
    leaf: '#68b849',
    leafHighlight: '#94e072',
    ring: 'rgba(216, 184, 255, 0.88)',
  },
];
