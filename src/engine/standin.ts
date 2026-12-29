/** Plain cards to measure others against. */
import { DEFAULT_LIBRARY } from '../data/cards';
import type { CardDef, Library } from './types';
import { PAR, worthOf, type Measures } from './worth';

export const body = (cost: number, speed: number, reach: number, life: number, strength: number, more: Partial<CardDef> = {}): CardDef => ({
  ...DEFAULT_LIBRARY.shu, id: 'probe', name: 'probe', type: 'unit', tags: [], keywords: [], cost, speed, reach, life, strength, ...more,
});
export const BODIES = [body(3, 2, 1, 70, 25), body(4, 2, 2, 70, 20), body(4, 2, 3, 70, 15), body(5, 3, 1, 70, 25)];
export const KING = body(0, 1, 1, 110, 25, { type: 'king' });

/** The plain card of this kind and cost whose score is nearest to par. */
export function standIn(m: Measures, card: CardDef, lib: Library): CardDef {
  const king = card.type === 'king';
  const base = king ? KING : { ...BODIES[0], cost: card.cost };
  let best = base;
  let off = Infinity;
  for (let life = 10; life <= (king ? 250 : 200); life += 5)
    for (let strength = 10; strength <= 50; strength += 5) {
      const tried = { ...base, life, strength };
      // among the equally fair, the one shaped most like an ordinary card
      const miss = Math.abs(worthOf(m, tried, lib).score - PAR) + Math.abs(strength / life - 0.35) * 0.5;
      if (miss < off) [best, off] = [tried, miss];
    }
  return best;
}
