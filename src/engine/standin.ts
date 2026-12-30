/** Plain cards to measure others against. */
import { DEFAULT_LIBRARY } from '../data/cards';
import type { AbilityDef, CardDef, Library } from './types';
import { worthOf, type Measures } from './worth';

export const body = (cost: number, speed: number, reach: number, life: number, strength: number, more: Partial<CardDef> = {}): CardDef => ({
  ...DEFAULT_LIBRARY.shu, id: 'probe', name: 'probe', type: 'unit', tags: [], keywords: [], cost, speed, reach, life, strength, ...more,
});
export const BODIES = [body(3, 2, 1, 70, 25), body(4, 2, 2, 70, 20), body(4, 2, 3, 70, 15), body(5, 3, 1, 70, 25)];
export const KING = body(0, 1, 1, 110, 25, { type: 'king' });

/** The plain card of this kind and cost whose worth is nearest to its price. */
export function standIn(m: Measures, card: CardDef, lib: Library): CardDef {
  const king = card.type === 'king';
  const base = king ? KING : { ...BODIES[0], cost: card.cost };
  let best = base;
  let off = Infinity;
  for (let life = 10; life <= (king ? 250 : 200); life += 5)
    for (let strength = 10; strength <= 50; strength += 5) {
      const tried = { ...base, life, strength };
      // among the equally fair, the one shaped most like an ordinary card
      const w = worthOf(m, tried, lib);
      const miss = 9.25 * Math.abs(w.points / w.price - 1) + Math.abs(strength / life - 0.35) * 0.5;
      if (miss < off) [best, off] = [tried, miss];
    }
  return best;
}

/** The card that measures a status: a plain one whose hits give it (or that shields its neighbours), and the same without. */
export function statusProbe(id: string): [CardDef, CardDef] {
  const base = { name: id, radius: 0, conditions: [], effects: [{ type: 'status' as const, status: id }], cooldown: 0 };
  const ability: AbilityDef = id === 'protected'
    ? { ...base, kind: 'passive', when: 'turnStart', who: 'adjacent', side: 'ally' }
    : { ...base, kind: 'passive', when: 'onHit', who: 'foe', side: 'enemy' };
  return [{ ...BODIES[0], ability }, BODIES[0]];
}
