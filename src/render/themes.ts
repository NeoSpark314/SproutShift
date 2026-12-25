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
  readonly isDarkBackdrop: boolean;
  readonly ink: string;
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
    isDarkBackdrop: false,
    ink: '#4a3525',
    bgOuter: '#efe4ca',
    bgGlow: '#fbf5e6',
    boardShadow: 'rgba(74, 53, 37, 0.24)',
    floorA: '#faf3e1',
    floorB: '#f2e8cf',
    floorLine: 'rgba(130, 102, 74, 0.22)',
    wallTop: '#95b27c',
    wallHighlight: '#b7cf9c',
    wallSide: '#6d8a58',
    wallBorder: '#4a3525',
    pitDeep: '#58a8bf',
    pitShallow: '#7cc6d9',
    pitRim: '#6e8c84',
    pitShimmer: 'rgba(255, 253, 242, 0.58)',
    filledTop: '#dfb986',
    filledBorder: '#8c643c',
    exitBase: '#5c4128',
    exitStep: '#f2c155',
    exitGlow: 'rgba(255, 220, 118, 0.55)',
    pivotMetal: '#eab74e',
    pivotHighlight: '#ffe599',
    pivotSide: '#a67422',
    armTop: '#c48952',
    armSide: '#8c5a30',
    armTip: '#f5cb69',
    blocks: [
      {
        top: '#e87f64',
        topHighlight: '#f7a58d',
        side: '#bd553c',
        border: '#4a3525',
        inlay: 'rgba(255, 240, 228, 0.5)',
      },
      {
        top: '#f0b64d',
        topHighlight: '#ffd480',
        side: '#c48625',
        border: '#4a3525',
        inlay: 'rgba(255, 248, 224, 0.52)',
      },
      {
        top: '#6ab88a',
        topHighlight: '#91d6ad',
        side: '#438c62',
        border: '#4a3525',
        inlay: 'rgba(232, 255, 240, 0.48)',
      },
      {
        top: '#7e96d6',
        topHighlight: '#a5b9eb',
        side: '#546bad',
        border: '#4a3525',
        inlay: 'rgba(235, 242, 255, 0.5)',
      },
    ],
  },
  cloister: {
    id: 'cloister',
    isDarkBackdrop: false,
    ink: '#3e352b',
    bgOuter: '#e3eee6',
    bgGlow: '#f5fbf4',
    boardShadow: 'rgba(58, 72, 62, 0.24)',
    floorA: '#f5f5e8',
    floorB: '#eaece0',
    floorLine: 'rgba(104, 118, 102, 0.22)',
    wallTop: '#8aa89c',
    wallHighlight: '#aec7bc',
    wallSide: '#618074',
    wallBorder: '#3e352b',
    pitDeep: '#4ca6a8',
    pitShallow: '#74c7c9',
    pitRim: '#62857c',
    pitShimmer: 'rgba(248, 255, 252, 0.6)',
    filledTop: '#d4be96',
    filledBorder: '#7d694b',
    exitBase: '#4d4635',
    exitStep: '#f0c559',
    exitGlow: 'rgba(252, 232, 136, 0.55)',
    pivotMetal: '#e0ad52',
    pivotHighlight: '#fce09a',
    pivotSide: '#9c6e26',
    armTop: '#b88860',
    armSide: '#825838',
    armTip: '#f0c46c',
    blocks: [
      {
        top: '#e37e6d',
        topHighlight: '#f5a598',
        side: '#b55445',
        border: '#3e352b',
        inlay: 'rgba(255, 240, 236, 0.5)',
      },
      {
        top: '#e8b852',
        topHighlight: '#fcd683',
        side: '#ba8927',
        border: '#3e352b',
        inlay: 'rgba(255, 248, 224, 0.5)',
      },
      {
        top: '#5cb5a5',
        topHighlight: '#85d4c5',
        side: '#3a877a',
        border: '#3e352b',
        inlay: 'rgba(230, 255, 250, 0.48)',
      },
      {
        top: '#9a8cd4',
        topHighlight: '#bab0eb',
        side: '#6d5fa8',
        border: '#3e352b',
        inlay: 'rgba(240, 236, 255, 0.5)',
      },
    ],
  },
  foundry: {
    id: 'foundry',
    isDarkBackdrop: false,
    ink: '#4a3222',
    bgOuter: '#ebdcb8',
    bgGlow: '#faf1dc',
    boardShadow: 'rgba(74, 50, 34, 0.25)',
    floorA: '#f8efe0',
    floorB: '#efe3cf',
    floorLine: 'rgba(130, 98, 72, 0.22)',
    wallTop: '#9c8678',
    wallHighlight: '#bda799',
    wallSide: '#735f52',
    wallBorder: '#4a3222',
    pitDeep: '#5294b5',
    pitShallow: '#76b6d4',
    pitRim: '#6d7a82',
    pitShimmer: 'rgba(246, 252, 255, 0.58)',
    filledTop: '#dbb88c',
    filledBorder: '#8a643d',
    exitBase: '#543c2c',
    exitStep: '#f5bc51',
    exitGlow: 'rgba(255, 214, 118, 0.55)',
    pivotMetal: '#eab24b',
    pivotHighlight: '#ffe099',
    pivotSide: '#a36e1e',
    armTop: '#ba8258',
    armSide: '#855534',
    armTip: '#f5c769',
    blocks: [
      {
        top: '#e37759',
        topHighlight: '#f59e84',
        side: '#b54e33',
        border: '#4a3222',
        inlay: 'rgba(255, 238, 230, 0.5)',
      },
      {
        top: '#edb247',
        topHighlight: '#ffd07a',
        side: '#bf821e',
        border: '#4a3222',
        inlay: 'rgba(255, 246, 222, 0.5)',
      },
      {
        top: '#60a6c7',
        topHighlight: '#8bc6e3',
        side: '#3c7b99',
        border: '#4a3222',
        inlay: 'rgba(232, 248, 255, 0.5)',
      },
      {
        top: '#78b584',
        topHighlight: '#9ed4a8',
        side: '#4e8759',
        border: '#4a3222',
        inlay: 'rgba(235, 255, 240, 0.48)',
      },
    ],
  },
  terrace: {
    id: 'terrace',
    isDarkBackdrop: true,
    ink: '#312c47',
    bgOuter: '#353a5c',
    bgGlow: '#4d537d',
    boardShadow: 'rgba(24, 24, 46, 0.42)',
    floorA: '#f2f0f7',
    floorB: '#e6e3f0',
    floorLine: 'rgba(104, 102, 142, 0.22)',
    wallTop: '#7c81ab',
    wallHighlight: '#a0a6cf',
    wallSide: '#555a82',
    wallBorder: '#312c47',
    pitDeep: '#4c7cc4',
    pitShallow: '#71a0e3',
    pitRim: '#5c6a96',
    pitShimmer: 'rgba(242, 248, 255, 0.62)',
    filledTop: '#cfc5db',
    filledBorder: '#7d7294',
    exitBase: '#42385c',
    exitStep: '#f7cf68',
    exitGlow: 'rgba(255, 232, 148, 0.58)',
    pivotMetal: '#f0c65d',
    pivotHighlight: '#ffebb0',
    pivotSide: '#a67f28',
    armTop: '#a87ca0',
    armSide: '#754e6e',
    armTip: '#f7d57c',
    blocks: [
      {
        top: '#e87d8c',
        topHighlight: '#faa5b1',
        side: '#b85060',
        border: '#312c47',
        inlay: 'rgba(255, 238, 242, 0.5)',
      },
      {
        top: '#f0b856',
        topHighlight: '#ffd68a',
        side: '#bf8728',
        border: '#312c47',
        inlay: 'rgba(255, 248, 224, 0.5)',
      },
      {
        top: '#63bfb0',
        topHighlight: '#8cdbd0',
        side: '#3e8f82',
        border: '#312c47',
        inlay: 'rgba(232, 255, 250, 0.5)',
      },
      {
        top: '#8c99e3',
        topHighlight: '#b2bcf5',
        side: '#606db5',
        border: '#312c47',
        inlay: 'rgba(238, 242, 255, 0.5)',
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
    metal: '#5bc8d4',
    highlight: '#a8eef5',
    side: '#358e99',
    ring: 'rgba(72, 184, 196, 0.42)',
  },
  {
    metal: '#b88ce8',
    highlight: '#e1c9fa',
    side: '#7d52ab',
    ring: 'rgba(164, 118, 214, 0.42)',
  },
  {
    metal: '#f07d94',
    highlight: '#ffc2cf',
    side: '#b0485d',
    ring: 'rgba(232, 112, 138, 0.42)',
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
    body: '#eb6459',
    bodyHighlight: '#ff9c92',
    bodyShadow: '#bd4137',
    leaf: '#68bd65',
    leafHighlight: '#9ce08f',
    ring: 'rgba(245, 190, 62, 0.92)',
  },
  {
    name: 'Lumi',
    body: '#f5c249',
    bodyHighlight: '#ffe394',
    bodyShadow: '#c78c1e',
    leaf: '#55b89e',
    leafHighlight: '#8be0c9',
    ring: 'rgba(92, 196, 174, 0.92)',
  },
  {
    name: 'Bramble',
    body: '#a37cd6',
    bodyHighlight: '#ccaef5',
    bodyShadow: '#734da6',
    leaf: '#7cc25d',
    leafHighlight: '#aae68c',
    ring: 'rgba(180, 140, 232, 0.92)',
  },
];
