/**
 * Turns the results of the field and mirror matches into src/data/worth.json, and prints every card's
 * score. It also checks the fit against matches it never saw. See docs/card-values.md.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DEFAULT_LIBRARY } from '../src/data/cards';
import { fit, row } from '../src/engine/fit';
import { abilityKey, delivered, measured, price, scored, worthOf, type Measured, type Measures } from '../src/engine/worth';
import { BODIES, KING, PROBES } from './probes';

const [fieldDir, mirrorDir] = process.argv.slice(2);
const lines = (dir: string) => readdirSync(dir).flatMap((f) => readFileSync(`${dir}/${f}`, 'utf8').split('\n').filter(Boolean));

// ───────────────────────── the numbers

const field = lines(fieldDir)
  .map((l) => l.split(' ').map(Number) as [number, number])
  .sort((a, b) => a[0] - b[0]);
const results = field.map(([, y]) => y);

// how much a fragment counts against a card: the figure that best explains who won
function loss(dear: number) {
  const rows = field.map(([seed]) => row(seed, dear));
  const { theta } = fit(rows, results);
  return rows.reduce((sum, x, i) => {
    const p = 1 / (1 + Math.exp(-x.reduce((n, v, j) => n + v * theta[j], 0)));
    return sum - results[i] * Math.log(p + 1e-12) - (1 - results[i]) * Math.log(1 - p + 1e-12);
  }, 0);
}
let [low, high] = [0, 2];
for (let step = 0; step < 14; step++) {
  const [a, b] = [low + (high - low) / 3, high - (high - low) / 3];
  if (loss(a) < loss(b)) high = b;
  else low = a;
}
const dear = +((low + high) / 2).toFixed(3);
console.log(`each fragment past the first adds ${(100 * dear).toFixed(0)}% of a 1-fragment card's price`);
const rows = field.map(([seed]) => row(seed, dear));

// fitted on nine matches in ten, tried on the tenth: does it call them better than a coin?
const kept = field.map((_, i) => i).filter((i) => i % 10 !== 0);
const trial = fit(kept.map((i) => rows[i]), kept.map((i) => results[i]));
let right = 0;
let decided = 0;
const bands = Array.from({ length: 5 }, () => ({ said: 0, was: 0, n: 0 }));
for (let i = 0; i < field.length; i += 10) {
  const p = 1 / (1 + Math.exp(-rows[i].reduce((sum, x, j) => sum + x * trial.theta[j], 0)));
  const band = bands[Math.min(4, Math.floor(p * 5))];
  band.said += p;
  band.was += results[i];
  band.n++;
  if (results[i] !== 0.5) {
    decided++;
    if (p > 0.5 === results[i] > 0.5) right++;
  }
}
console.log(`field matches: ${field.length}; on matches it never saw it named the winner ${((100 * right) / decided).toFixed(1)}% of the time`);
for (const b of bands) if (b.n) console.log(`  said ${((100 * b.said) / b.n).toFixed(0)}% -> won ${((100 * b.was) / b.n).toFixed(0)}% (${b.n} matches)`);

const full = fit(rows, results);

// ───────────────────────── the mirror matches

const pairs = new Map<string, Map<number, number[]>>();
for (const l of lines(mirrorDir)) {
  const [name, pair, , result] = l.split(' ');
  const by = pairs.get(name) ?? pairs.set(name, new Map()).get(name)!;
  by.set(Number(pair), [...(by.get(Number(pair)) ?? []), Number(result)]);
}
/** The share of a probe's matches that its first card won, from the pairs played both ways round. */
function share(name: string) {
  const done = [...(pairs.get(name)?.values() ?? [])].filter((r) => r.length === 2).map(([a, b]) => (a + b) / 2);
  const n = done.length;
  const mean = done.reduce((s, x) => s + x, 0) / n;
  const error = Math.sqrt(done.reduce((s, x) => s + (x - mean) ** 2, 0) / (n * (n - 1)));
  return { mean, error, n };
}

const draft: Measures = {
  stamp: new Date().toISOString().slice(0, 10),
  matches: field.length,
  theta: full.theta.map((t) => +t.toFixed(6)),
  info: full.info.map((r) => r.map((t) => +t.toFixed(3))),
  dear,
  fair: 1,
  kingFair: 1,
  kappa: 1,
  kappaKing: 1,
  abilities: {},
  statuses: {},
};
const lib = DEFAULT_LIBRARY;
const points = (card: (typeof lib)[string]) => worthOf({ ...draft, fair: 1 }, card, lib).points;

// the yardstick: what +20 life moved a mirror match by, against the points the fit gives it (on a unit,
// only the share of them that its cost lets through)
const odds = (p: number) => Math.log(p / (1 - p));
const yard = (names: string[], worthInPoints: number) => {
  const all = names.map(share);
  const n = all.reduce((s, x) => s + x.n, 0);
  const mean = all.reduce((s, x) => s + x.mean * x.n, 0) / n;
  console.log(`  +20 life won ${(100 * mean).toFixed(1)}% of ${2 * n} mirror matches (worth ${worthInPoints.toFixed(1)} points)`);
  return odds(mean) / worthInPoints;
};
const plus20 = (c: (typeof lib)[string]) => points({ ...c, ability: null, life: c.life + 20 }) - points({ ...c, ability: null });
draft.kappa = +yard(BODIES.map((_, i) => `cal:${i}`), BODIES.reduce((s, b) => s + plus20(b) * delivered(dear, b.cost), 0) / BODIES.length).toFixed(6);
draft.kappaKing = +yard(['cal:king'], plus20(KING)).toFixed(6);

const round = (m: Measured): Measured => ({ points: +m.points.toFixed(1), error: +m.error.toFixed(1), matches: m.matches });
for (const probe of PROBES) {
  const s = share(probe.name);
  if (!s.n || probe.name.startsWith('cal:') || probe.name.startsWith('cost:')) continue;
  const kappa = probe.a.type === 'king' ? draft.kappaKing : draft.kappa * delivered(dear, probe.a.cost);
  const value = round(measured(s.mean, s.error, 2 * s.n, kappa));
  if (probe.name.startsWith('card:')) draft.abilities[abilityKey(probe.a, lib)] = value;
  else draft.statuses[probe.name.slice('status:'.length)] = value;
}

// ───────────────────────── what is fair

// the typical published card sets the level: half are better for their price and half worse
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
};
const published = Object.values(lib).filter((c) => scored(c) && !c.token);
const units = published.filter((c) => c.type === 'unit');
const kings = published.filter((c) => c.type === 'king');
// price(c) = fair / delivered(c) / point, so each card's own level is its points times what gets through
const point = 1 / price({ ...draft, fair: 1 }, 1);
draft.fair = +median(units.map((c) => points(c) * delivered(dear, c.cost) * point)).toFixed(5);
draft.kingFair = +median(kings.map((c) => points(c) * point)).toFixed(5);

writeFileSync('src/data/worth.json', JSON.stringify(draft) + '\n');

// a check on the price of a fragment, met head to head: the same strong card at two costs
for (const probe of PROBES.filter((p) => p.name.startsWith('cost:'))) {
  const s = share(probe.name);
  if (!s.n) continue;
  const worth = points({ ...probe.a, ability: null }) * (delivered(dear, probe.a.cost) - delivered(dear, probe.b.cost));
  console.log(`  cost ${probe.a.cost} against ${probe.b.cost}: the cheaper won ${(100 * s.mean).toFixed(0)}%, the formula says ${(100 / (1 + Math.exp(-worth * draft.kappa))).toFixed(0)}%`);
}

console.log('\nprice of each cost:', [1, 2, 3, 4, 5, 6, 7, 8].map((c) => `${c}: ${price(draft, c).toFixed(0)}`).join('  '));
console.log('stats, in points:', full.theta.slice(1).map((t) => (t / point).toFixed(1)).join(' '));
console.log('\nstatuses:', Object.entries(draft.statuses).map(([k, v]) => `${k} ${v.points}±${v.error}`).join(', '));
console.log('\ncard            cost worth price score  ability');
for (const { c, w } of published.map((c) => ({ c, w: worthOf(draft, c, lib) })).sort((a, b) => b.w.score - a.w.score)) {
  const ab = w.ability ? `${w.ability.points.toFixed(0)}${w.ability.matches ? `±${'error' in w.ability ? w.ability.error : 0}` : ' guess'}` : '';
  console.log(`${c.id.padEnd(16)}${String(c.cost).padStart(4)}${w.points.toFixed(0).padStart(6)}${w.price.toFixed(0).padStart(6)}${w.score.toFixed(1).padStart(6)}  ${ab}`);
}
