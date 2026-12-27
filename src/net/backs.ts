import { readKey } from './ladder';

/** Card backs sold for Crowns. They are drawn by the game itself (see scene/textures.ts). */
export interface CardBack {
  id: string;
  name: string;
  price: number; // Crowns, 0 for the one everybody has
  ink: string; // the field
  trim: string; // lines and emblem
  pattern: 'crest' | 'lattice' | 'rays' | 'waves' | 'scales' | 'stars' | 'crown' | 'season';
  season?: number; // a season reward, never sold by the shop
}

export const CARD_BACKS: CardBack[] = [
  { id: 'crest', name: 'Crest', price: 0, ink: '', trim: '#ffffff', pattern: 'crest' }, // in your side's colour
  { id: 'lattice', name: 'Iron Lattice', price: 10, ink: '#20222c', trim: '#c9ced9', pattern: 'lattice' },
  { id: 'tide', name: 'Deep Tide', price: 15, ink: '#0d3550', trim: '#7fe3f0', pattern: 'waves' },
  { id: 'ember', name: 'Ember Sun', price: 20, ink: '#3a1014', trim: '#ffb35c', pattern: 'rays' },
  { id: 'wyrm', name: 'Wyrm Scale', price: 30, ink: '#0f2b1f', trim: '#8fe0a2', pattern: 'scales' },
  { id: 'night', name: 'Starfall', price: 40, ink: '#140f33', trim: '#c4b5ff', pattern: 'stars' },
  { id: 'regal', name: 'Regalia', price: 60, ink: '#f4efe6', trim: '#a87b1c', pattern: 'crown' },
];

/** Each season has a design of its own, drawn in the colour of the league it was won at. */
export function backOf(id: string | undefined): CardBack {
  const reward = readKey(id);
  if (reward) return { id: id!, name: `Season ${reward.season} · ${reward.league.name}`, price: 0, ink: '#171327', trim: reward.league.color, pattern: 'season', season: reward.season };
  return CARD_BACKS.find((b) => b.id === id) ?? CARD_BACKS[0];
}
