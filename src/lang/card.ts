/** A card's words in the language being read. Its own Spanish (from the Workbench) comes first. */
import { abilitiesOf } from '../engine/query';
import type { CardDef } from '../engine/types';
import { CARDS_ES } from './cards.es';
import { spanish } from './index';

const said = (english: string) => CARDS_ES[english] ?? english;

export const cardName = (c: CardDef) => (spanish() ? c.es?.name || said(c.name) : c.name);
export const flavorOf = (c: CardDef, english: string) => (spanish() ? c.es?.flavor || said(english) : english);
export const moveNameOf = (c: CardDef, english: string) => (spanish() ? c.es?.moveName || said(english) : english);
/** The i-th of the card's abilities and passives. */
export const abilityName = (c: CardDef, i: number) => {
  const name = abilitiesOf(c)[i]?.name ?? '';
  return spanish() ? c.es?.abilities?.[i]?.name || said(name) : name;
};
/** For an ability known only by its English name, as a match's events tell it. */
export const abilityCalled = (c: CardDef | undefined, english: string) => {
  const i = c ? abilitiesOf(c).findIndex((a) => a.name === english) : -1;
  return c && i >= 0 ? abilityName(c, i) : spanish() ? said(english) : english;
};
