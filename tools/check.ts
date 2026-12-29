/**
 * Does a score hold up in play? Each published card meets a plain stand-in of the same cost that the
 * formula calls exactly fair, in mirror matches. A card scored above 9.25 should win more than half.
 * See docs/card-values.md.
 *
 *   node check.mjs play <worker> <workers> <pairs> <out.txt>
 *   node check.mjs report <dir>
 */
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { DEFAULT_LIBRARY } from '../src/data/cards';
import shipped from '../src/data/worth.json';
import { playTest } from '../src/engine/lab';
import { DEFAULT_RULES } from '../src/engine/rules';
import type { CardDef } from '../src/engine/types';
import { PAR, scored, worthOf, type Measures } from '../src/engine/worth';
import { DEFAULT_CONFIG, onBoard } from '../src/net/settings';
import { BODIES, KING } from './probes';

const measures = shipped as Measures;
const lib = DEFAULT_LIBRARY;
const published = Object.values(lib).filter((c) => scored(c) && !c.token);

/** The plain card of this kind and cost whose score is nearest to par. */
function standIn(card: CardDef): CardDef {
  const king = card.type === 'king';
  const base = king ? KING : { ...BODIES[0], cost: card.cost };
  let best = base;
  let off = Infinity;
  for (let life = 10; life <= (king ? 250 : 200); life += 5)
    for (let strength = 10; strength <= 50; strength += 5) {
      const tried = { ...base, life, strength };
      // among the equally fair, the one shaped most like an ordinary card
      const miss = Math.abs(worthOf(measures, tried, lib).score - PAR) + Math.abs(strength / life - 0.35) * 0.5;
      if (miss < off) [best, off] = [tried, miss];
    }
  return best;
}

const [mode, ...args] = process.argv.slice(2);
if (mode === 'play') {
  const [worker, workers, pairs] = args.map(Number);
  const out = args[3];
  const ctx = onBoard({ lib, rules: DEFAULT_RULES }, DEFAULT_CONFIG);
  const done = new Set(existsSync(out) ? readFileSync(out, 'utf8').split('\n').map((l) => l.split(' ').slice(0, 3).join(' ')) : []);
  const jobs = published.map((card) => ({ card, other: standIn(card) }));
  let job = 0;
  for (let pair = 0; pair < pairs; pair++)
    for (const { card, other } of jobs)
      for (const swapped of [0, 1]) {
        if (job++ % workers !== worker || done.has(`${card.id} ${pair} ${swapped}`)) continue;
        appendFileSync(out, `${card.id} ${pair} ${swapped} ${playTest(ctx, card, other, pair, !!swapped)}\n`);
      }
} else {
  const won = new Map<string, number[]>();
  for (const f of readdirSync(args[0]))
    for (const l of readFileSync(`${args[0]}/${f}`, 'utf8').split('\n').filter(Boolean)) {
      const [id, , , result] = l.split(' ');
      (won.get(id) ?? won.set(id, []).get(id)!).push(Number(result));
    }
  const rows = published
    .filter((c) => won.has(c.id))
    .map((c) => {
      const r = won.get(c.id)!;
      return { id: c.id, score: worthOf(measures, c, lib).score, share: r.reduce((s, x) => s + x, 0) / r.length, n: r.length };
    })
    .sort((a, b) => b.share - a.share);
  for (const r of rows) console.log(`${r.id.padEnd(16)} score ${r.score.toFixed(1).padStart(5)}  won ${(100 * r.share).toFixed(1)}% of ${r.n}`);
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const [ms, mw] = [mean(rows.map((r) => r.score)), mean(rows.map((r) => r.share))];
  const cov = mean(rows.map((r) => (r.score - ms) * (r.share - mw)));
  const corr = cov / Math.sqrt(mean(rows.map((r) => (r.score - ms) ** 2)) * mean(rows.map((r) => (r.share - mw) ** 2)));
  const spread = Math.sqrt(mean(rows.map((r) => (r.share - mw) ** 2)));
  console.log(`\nscore and win rate move together: ${corr.toFixed(2)} (1 is perfectly); average won ${(100 * mw).toFixed(1)}%, spread ${(100 * spread).toFixed(1)} points`);
}
