/**
 * Plays field matches, one worker's share of them, and writes down who won each: the raw material of
 * card values. See docs/card-values.md.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { DEFAULT_LIBRARY } from '../src/data/cards';
import { playField } from '../src/engine/lab';
import { DEFAULT_RULES } from '../src/engine/rules';
import { DEFAULT_CONFIG, onBoard } from '../src/net/settings';

const [worker, workers, matches] = process.argv.slice(2, 5).map(Number);
const out = process.argv[5];
const ctx = onBoard({ lib: DEFAULT_LIBRARY, rules: DEFAULT_RULES }, DEFAULT_CONFIG);
// picks up where it left off
const done = new Set(existsSync(out) ? readFileSync(out, 'utf8').split('\n').map((l) => Number(l.split(' ')[0])) : []);

for (let seed = worker + 1; seed <= matches; seed += workers) {
  if (!done.has(seed)) appendFileSync(out, `${seed} ${playField(ctx, seed)}\n`);
}
