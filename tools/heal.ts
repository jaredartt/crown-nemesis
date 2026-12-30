/**
 * Is a point of healing worth a point of damage? The same card, healing in one hand and hurting by the same
 * amount in the other, played against each other and each against the plain card.
 *
 *   node tools/heal.mjs 150      (pairs per match-up; picks up where it left off, then prints the win rates)
 */
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { DEFAULT_LIBRARY } from '../src/data/cards';
import { playTest } from '../src/engine/lab';
import { DEFAULT_RULES } from '../src/engine/rules';
import { body, BODIES } from '../src/engine/standin';
import type { AbilityDef, CardDef, Effect, SideFilter, Who } from '../src/engine/types';
import { DEFAULT_CONFIG, onBoard } from '../src/net/settings';

const does = (kind: 'ability' | 'passive', who: Who, side: SideFilter, effect: Effect): AbilityDef => ({
  name: 'test', kind, when: kind === 'ability' ? 'action' : 'onHit', who, side, radius: 0, conditions: [], effects: [effect], cooldown: 0,
});
const bare = body(BODIES[1].cost, BODIES[1].speed, BODIES[1].reach, BODIES[1].life, BODIES[1].strength);
const give = (ability: AbilityDef): CardDef => ({ ...bare, ability });

const MATCHUPS = (
  [
    // instead of attacking: heal an ally 30, or hit an enemy for 30
    ['action', does('ability', 'chosen', 'ally', { type: 'heal', amount: 30 }), does('ability', 'chosen', 'enemy', { type: 'damage', amount: 30 })],
    // on top of attacking: heal itself 15, or hurt the target 15 more
    ['onhit', does('passive', 'self', 'ally', { type: 'heal', amount: 15 }), does('passive', 'foe', 'enemy', { type: 'damage', amount: 15 })],
  ] as const
).flatMap(([name, heal, hurt]) => [
  { name: `${name}:heal-v-damage`, a: give(heal), b: give(hurt) },
  { name: `${name}:heal-v-plain`, a: give(heal), b: bare },
  { name: `${name}:damage-v-plain`, a: give(hurt), b: bare },
]);

const [mode, worker, workers, pairs] = [process.argv[2], ...process.argv.slice(3, 6).map(Number)] as [string, number, number, number];
const dir = '.lab/heal';
const saved = () => readdirSync(dir).flatMap((f) => readFileSync(`${dir}/${f}`, 'utf8').split('\n')).filter(Boolean);

if (mode === 'report') {
  for (const m of MATCHUPS) {
    const won = saved().map((l) => l.split(' ')).filter((l) => l[0] === m.name).map((l) => Number(l[3]));
    const share = won.reduce((a, b) => a + b, 0) / won.length;
    console.log(`${m.name}: first card won ${(share * 100).toFixed(1)}% of ${won.length} (±${(196 * Math.sqrt((share * (1 - share)) / won.length)).toFixed(1)})`);
  }
} else {
  const ctx = onBoard({ lib: DEFAULT_LIBRARY, rules: DEFAULT_RULES }, DEFAULT_CONFIG);
  const done = new Set(saved().map((l) => l.split(' ').slice(0, 3).join(' ')));
  let job = 0;
  for (let pair = 0; pair < pairs; pair++)
    for (const m of MATCHUPS)
      for (const swapped of [0, 1]) {
        if (job++ % workers !== worker || done.has(`${m.name} ${pair} ${swapped}`)) continue;
        appendFileSync(`${dir}/${worker}.txt`, `${m.name} ${pair} ${swapped} ${playTest(ctx, m.a, m.b, pair, !!swapped)}\n`);
      }
}
