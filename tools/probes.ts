/** The mirror matches that card values come from: each pair of cards differs in exactly one thing. */
import { DEFAULT_LIBRARY } from '../src/data/cards';
import { abilitiesOf } from '../src/engine/query';
import type { CardDef } from '../src/engine/types';
import { body, BODIES, KING, statusProbe } from '../src/engine/standin';

export interface Probe {
  name: string;
  a: CardDef;
  b: CardDef;
}

const bare = (c: CardDef): CardDef => ({ ...c, ability: null, extra: undefined });
export { BODIES, KING };

export const PROBES: Probe[] = [
  // what 20 life moves a mirror match by: the yardstick for everything below
  ...BODIES.map((b, i) => ({ name: `cal:${i}`, a: { ...b, life: b.life + 20 }, b })),
  { name: 'cal:king', a: { ...KING, life: KING.life + 20 }, b: KING },
  // every published ability, against the same card without it
  ...Object.values(DEFAULT_LIBRARY)
    .filter((c) => !c.token && abilitiesOf(c).length)
    .map((c) => ({ name: `card:${c.id}`, a: c, b: bare(c) })),
  // and each status, as something a hit also does
  ...['poisoned', 'burned', 'broken', 'stunned', 'protected'].map((id) => {
    const [a, b] = statusProbe(id);
    return { name: `status:${id}`, a, b };
  }),
  // what being two fragments cheaper wins, for a card strong enough to be worth waiting for
  ...[2, 4, 6].map((c) => ({ name: `cost:${c}`, a: body(c, 2, 1, 100, 35), b: body(c + 2, 2, 1, 100, 35) })),
];
