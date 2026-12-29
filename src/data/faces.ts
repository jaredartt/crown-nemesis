/**
 * What is printed on a card besides what it does: its number, kingdom, flavor line and the names and icons
 * of its moves. Kept apart from the rules data. A card edited in the Workbench carries its own.
 */
import type { CardDef } from '../engine/types';

export interface Kingdom {
  id: string;
  name: string; // shown in the Workbench only; the card wears the emblem and colour
  color: string;
}

/** The five emblems drawn for the first game, one for each kingdom. */
export const KINGDOMS: Kingdom[] = [
  { id: 'crown', name: 'Namiria', color: '#f2994a' },
  { id: 'star', name: 'Koros', color: '#eb5757' },
  { id: 'squares', name: 'Synthea', color: '#5c8a3c' },
  { id: 'wings', name: 'Abyssum', color: '#9b51e0' },
  { id: 'arrow', name: 'Altea', color: '#2f80ed' },
];

export type Face = Pick<CardDef, 'number' | 'kingdom' | 'flavor' | 'moveName' | 'moveIcon' | 'specialIcon'>;

const BY_CLASS: Record<string, string> = { King: 'crown', Rogue: 'star', Knight: 'squares', Mage: 'wings', Flying: 'arrow' };

// numbers in the order the cards are listed; Umiro keeps the 005 of the printed card
const NUMBERED = [
  'dereo', 'stelaris', 'miah', 'aurelle', 'umiro', 'shu', 'staccata', 'mako', 'himanta', 'marin', 'nara', 'dorme', 'keidos', 'eva', 'fey', 'sinie',
  'solenne', 'veyl', 'anna-unno', 'lumea', 'lium', 'cheneus', 'dione-grifo', 'wuzu', 'caela', 'leos',
  'maluc', 'leana', 'aza', 'siusto',
];

// the names and flavor lines are stand-ins until the owner writes their own
const PRINTED: Record<string, Face> = {
  dereo: { flavor: 'Ember king', moveName: 'Royal Flare', moveIcon: 'flame' },
  stelaris: { flavor: 'Keeper of autumn', moveName: 'Falling Leaves', moveIcon: 'leaf' },
  miah: { flavor: 'Blade queen', moveName: "Queen's Edge", moveIcon: 'sword' },
  aurelle: { flavor: 'Gentle queen', moveName: 'Orb Tap', moveIcon: 'sparkles' },
  umiro: { kingdom: 'squares', flavor: 'Wise frog', moveName: 'Malicious Advice', moveIcon: 'talk' },
  shu: { flavor: 'Rock hugger', moveName: 'Quick Jab', moveIcon: 'bolt' },
  staccata: { flavor: 'Restless blade', moveName: 'Double Time', moveIcon: 'sword' },
  mako: { flavor: 'Little bomber', moveName: 'Sly Cut', moveIcon: 'bomb' },
  himanta: { flavor: 'Stinging shadow', moveName: 'Tail Whip', moveIcon: 'paw' },
  marin: { flavor: 'Tide healer', moveName: 'Water Dart', moveIcon: 'droplet' },
  nara: { flavor: "Crown's shadow", moveName: 'Hidden Dagger', moveIcon: 'moon' },
  dorme: { flavor: 'Light sleeper', moveName: 'First Cut', moveIcon: 'moon' },
  keidos: { flavor: 'Stubborn guard', moveName: 'Heavy Blow', moveIcon: 'shield' },
  eva: { flavor: 'Forest whisper', moveName: 'Thorn Flick', moveIcon: 'flower' },
  fey: { flavor: 'Playing with fire', moveName: 'Cinder Bolt', moveIcon: 'flame' },
  sinie: { flavor: 'Quiet poison', moveName: 'Petal Toss', moveIcon: 'flower' },
  solenne: { flavor: 'Morning light', moveName: 'Sun Ray', moveIcon: 'sun' },
  veyl: { flavor: 'Never stops', moveName: 'Dive Claw', moveIcon: 'feather' },
  'anna-unno': { flavor: 'Windy duo', moveName: 'Gust Punch', moveIcon: 'wind' },
  lumea: { flavor: 'Storm dancer', moveName: 'Air Slice', moveIcon: 'wind' },
  lium: { flavor: 'Mirror swordsman', moveName: 'Counter Edge', moveIcon: 'shield' },
  cheneus: { flavor: 'Witch of embers', moveName: 'Hex Flick', moveIcon: 'ghost' },
  'dione-grifo': { kingdom: 'star', flavor: 'Twin swordsmen', moveName: 'Twin Blades', moveIcon: 'sword' },
  wuzu: { flavor: 'Sleepy giant', moveName: 'Rock Fist', moveIcon: 'mountain' },
  maluc: { kingdom: 'crown', flavor: 'Old scout', moveName: 'Short Blade', moveIcon: 'sword' },
  leana: { kingdom: 'squares', flavor: 'Hill runner', moveName: 'Running Punch', moveIcon: 'paw' },
  aza: { kingdom: 'star', flavor: 'Living flame', moveName: 'Fire Touch', moveIcon: 'flame' },
  siusto: { kingdom: 'wings', flavor: 'Faceless knight', moveName: 'White Blade', moveIcon: 'sword' },
  caela: { flavor: 'Sky trickster', moveName: 'Feint', moveIcon: 'butterfly' },
  leos: { flavor: 'Hard to catch', moveName: 'Lone Claw', moveIcon: 'paw' },
};

export function faceOf(card: CardDef): Required<Omit<Face, 'specialIcon'>> & Pick<Face, 'specialIcon'> {
  const printed = PRINTED[card.id];
  const at = NUMBERED.indexOf(card.id);
  return {
    number: card.number ?? (at < 0 ? 0 : at + 1),
    kingdom: card.kingdom ?? printed?.kingdom ?? BY_CLASS[card.tags.find((t) => BY_CLASS[t]) ?? ''] ?? 'crown',
    flavor: card.flavor ?? printed?.flavor ?? '',
    moveName: card.moveName ?? printed?.moveName ?? 'Attack',
    moveIcon: card.moveIcon ?? printed?.moveIcon ?? (card.reach > 1 ? 'bow' : 'sword'),
    specialIcon: card.specialIcon ?? printed?.specialIcon,
  };
}
