import type { LeagueId } from './leagues';

export const TITLE_IDS = [
  'apex-crown',
  'meridian-strap',
  'scrap-iron',
  'vanguard-cup',
  'heartland-seal',
  'yard-bell',
  'tag-apex',
  'tag-vanguard',
  'tag-heartland',
  'tag-yard',
] as const;

export type TitleId = (typeof TITLE_IDS)[number];

export interface TitleDefinition {
  id: TitleId;
  division: string;
  belt: string;
  leagueId: LeagueId;
  openingHolderId: string;
}

export const TITLES: readonly TitleDefinition[] = [
  {
    id: 'apex-crown',
    division: 'World Heavyweight',
    belt: 'The Ringlox Crown',
    leagueId: 'apex',
    openingHolderId: 'malachai-graves',
  },
  {
    id: 'meridian-strap',
    division: 'Intercontinental',
    belt: 'The Meridian Strap',
    leagueId: 'apex',
    openingHolderId: 'sable-quill',
  },
  {
    id: 'scrap-iron',
    division: 'Hardcore',
    belt: 'The Scrap Iron Plate',
    leagueId: 'apex',
    openingHolderId: 'bront-voss',
  },
  {
    id: 'vanguard-cup',
    division: 'Vanguard League',
    belt: 'The Vanguard Cup',
    leagueId: 'vanguard',
    openingHolderId: 'rio-calder',
  },
  {
    id: 'heartland-seal',
    division: 'Heartland Loop',
    belt: 'The Heartland Seal',
    leagueId: 'heartland',
    openingHolderId: 'petra-hollow',
  },
  {
    id: 'yard-bell',
    division: 'The Yard',
    belt: 'The Yard Bell',
    leagueId: 'yard',
    openingHolderId: 'willa-trent',
  },
  { id: 'tag-apex', division: 'Tag Team', belt: 'Ringlox Tag Title', leagueId: 'apex', openingHolderId: '' },
  { id: 'tag-vanguard', division: 'Tag Team', belt: 'Vanguard Tag Title', leagueId: 'vanguard', openingHolderId: '' },
  { id: 'tag-heartland', division: 'Tag Team', belt: 'Heartland Tag Title', leagueId: 'heartland', openingHolderId: '' },
  { id: 'tag-yard', division: 'Tag Team', belt: 'Yard Tag Title', leagueId: 'yard', openingHolderId: '' },
];
