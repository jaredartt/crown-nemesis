/**
 * Plays mirror matches, one worker's share of them, and writes down who won each. Pair by pair across all
 * the probes, so an unfinished run is still even. See docs/card-values.md.
 */
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DEFAULT_LIBRARY } from '../src/data/cards';
import { playTest } from '../src/engine/lab';
import { DEFAULT_RULES } from '../src/engine/rules';
import { DEFAULT_CONFIG, onBoard } from '../src/net/settings';
import { PROBES } from './probes';

const [worker, workers, pairs] = process.argv.slice(2, 5).map(Number);
const out = process.argv[5];
const only = process.argv[6]; // names starting with this
const ctx = onBoard({ lib: DEFAULT_LIBRARY, rules: DEFAULT_RULES }, DEFAULT_CONFIG);
// everyone's results, not just this worker's: a new card shifts who plays which match
const saved = readdirSync(dirname(out)).flatMap((f) => readFileSync(join(dirname(out), f), 'utf8').split('\n'));
const done = new Set(saved.map((l) => l.split(' ').slice(0, 3).join(' ')));
const probes = PROBES.filter((p) => !only || p.name.startsWith(only));

let job = 0;
for (let pair = 0; pair < pairs; pair++) {
  for (const p of probes) {
    for (const swapped of [0, 1]) {
      if (job++ % workers !== worker || done.has(`${p.name} ${pair} ${swapped}`)) continue;
      appendFileSync(out, `${p.name} ${pair} ${swapped} ${playTest(ctx, p.a, p.b, pair, !!swapped)}\n`);
    }
  }
}
