/** The mirror matches that card values come from: each pair of cards differs in exactly one thing. */
import { DEFAULT_LIBRARY } from '../src/data/cards';
import { abilitiesOf } from '../src/engine/query';
import type { AbilityDef, CardDef } from '../src/engine/types';

export interface Probe {
  name: string;
  a: CardDef;
  b: CardDef;
}

const bare = (c: CardDef): CardDef => ({ ...c, ability: null, extra: undefined });
const body = (cost: number, speed: number, reach: number, life: number, strength: number, more: Partial<CardDef> = {}): CardDef => ({
  ...DEFAULT_LIBRARY.shu, id: 'probe', name: 'probe', type: 'unit', tags: [], keywords: [], cost, speed, reach, life, strength, ...more,
});
export const BODIES = [body(3, 2, 1, 70, 25), body(4, 2, 2, 70, 20), body(4, 2, 3, 70, 15), body(5, 3, 1, 70, 25)];
export const KING = body(0, 1, 1, 110, 25, { type: 'king' });

const hit = (status: string): AbilityDef => ({ name: status, kind: 'passive', when: 'onHit', who: 'foe', side: 'enemy', radius: 0, conditions: [], effects: [{ type: 'status', status }], cooldown: 0 });
const shield: AbilityDef = { name: 'shield', kind: 'passive', when: 'turnStart', who: 'adjacent', side: 'ally', radius: 0, conditions: [], effects: [{ type: 'status', status: 'protected' }], cooldown: 0 };

export const PROBES: Probe[] = [
  // what 20 life moves a mirror match by: the yardstick for everything below
  ...BODIES.map((b, i) => ({ name: `cal:${i}`, a: { ...b, life: b.life + 20 }, b })),
  { name: 'cal:king', a: { ...KING, life: KING.life + 20 }, b: KING },
  // every published ability, against the same card without it
  ...Object.values(DEFAULT_LIBRARY)
    .filter((c) => !c.token && abilitiesOf(c).length)
    .map((c) => ({ name: `card:${c.id}`, a: c, b: bare(c) })),
  // and each status, as something a hit also does
  ...['poisoned', 'burned', 'broken', 'stunned'].map((s) => ({ name: `status:${s}`, a: { ...BODIES[0], ability: hit(s) }, b: BODIES[0] })),
  { name: 'status:protected', a: { ...BODIES[0], ability: shield }, b: BODIES[0] },
  // what being two fragments cheaper wins, for a card strong enough to be worth waiting for
  ...[2, 4, 6].map((c) => ({ name: `cost:${c}`, a: body(c, 2, 1, 100, 35), b: body(c + 2, 2, 1, 100, 35) })),
];
