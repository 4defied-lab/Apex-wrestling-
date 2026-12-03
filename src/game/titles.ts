export const TITLE_IDS = ['apex-crown', 'meridian-strap', 'scrap-iron'] as const;

export type TitleId = (typeof TITLE_IDS)[number];

export interface TitleDefinition {
  id: TitleId;
  division: string;
  belt: string;
  openingHolderId: string;
}

export const TITLES: readonly TitleDefinition[] = [
  {
    id: 'apex-crown',
    division: 'World Heavyweight',
    belt: 'The Apex Crown',
    openingHolderId: 'malachai-graves',
  },
  {
    id: 'meridian-strap',
    division: 'Intercontinental',
    belt: 'The Meridian Strap',
    openingHolderId: 'sable-quill',
  },
  {
    id: 'scrap-iron',
    division: 'Hardcore',
    belt: 'The Scrap Iron Plate',
    openingHolderId: 'bront-voss',
  },
];
