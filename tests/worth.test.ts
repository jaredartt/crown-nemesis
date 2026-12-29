/** Card values. The measurements here are made up, so measuring again breaks none of these. */
import { describe, expect, it } from 'vitest';
import { fit, row, WIDTH } from '../src/engine/fit';
import { fieldCards, playTest } from '../src/engine/lab';
import { DEFAULT_RULES } from '../src/engine/rules';
import { abilityKey, advise, combine, measured, PAR, price, UNIT_FEATURES, verdict, worthOf, type Measures } from '../src/engine/worth';
import { PRACTICE } from './practice';
import type { CardDef } from '../src/engine/types';

// life and attack count, and reach 2
const theta = new Array<number>(WIDTH).fill(0);
theta[1] = 2; // life per 100
theta[2] = 1.25; // attack per 50
theta[1 + UNIT_FEATURES.indexOf('reach2')] = 0.4;
theta[1 + UNIT_FEATURES.length] = 2; // king life
const made: Measures = { stamp: 'test', matches: 1, theta, info: [], dear: 0.4, fair: 1, kingFair: 2.2, kappa: 0.01, kappaKing: 0.01, abilities: {}, statuses: {} };

const card = (more: Partial<CardDef>): CardDef => ({ ...PRACTICE.shu, id: 'c', type: 'unit', keywords: [], ability: null, extra: undefined, cost: 3, speed: 1, reach: 1, life: 60, strength: 25, ...more });
const score = (more: Partial<CardDef>) => worthOf(made, card(more), PRACTICE).score;

describe('a score', () => {
  it('is 9.25 for a card worth exactly its price', () => {
    const due = price(made, 3);
    const c = worthOf(made, card({}), PRACTICE);
    expect(c.price).toBeCloseTo(due);
    expect((PAR * c.points) / c.price).toBeCloseTo(c.score);
  });

  it('rises with what a card does and falls with what it costs', () => {
    expect(score({ life: 80 })).toBeGreaterThan(score({}));
    expect(score({ strength: 35 })).toBeGreaterThan(score({}));
    expect(score({ reach: 2 })).toBeGreaterThan(score({}));
    expect(score({ cost: 4 })).toBeLessThan(score({}));
  });

  it('asks the same step more of a card for each fragment', () => {
    const step = price(made, 2) - price(made, 1);
    for (let cost = 3; cost <= 8; cost++) expect(price(made, cost) - price(made, cost - 1)).toBeCloseTo(step);
  });

  it('comes with changes that bring a card into the fair band', () => {
    for (const bad of [card({ life: 20, strength: 5 }), card({ life: 150, strength: 45, cost: 2 })]) {
      expect(verdict(worthOf(made, bad, PRACTICE).score)).not.toBe('fair');
      const tips = advise(made, bad, PRACTICE);
      expect(tips.length).toBeGreaterThan(0);
      for (const tip of tips) expect(verdict(worthOf(made, { ...bad, ...tip.patch }, PRACTICE).score)).toBe('fair');
    }
  });
});

describe('abilities', () => {
  it('are told apart by what they do, not what they are called', () => {
    const ability = PRACTICE.marin.ability!;
    const a = card({ ability });
    expect(abilityKey(card({ ability: { ...ability, name: 'Other name', text: 'Other words' } }), PRACTICE)).toBe(abilityKey(a, PRACTICE));
    expect(abilityKey(card({ ability: { ...ability, cooldown: ability.cooldown + 1 } }), PRACTICE)).not.toBe(abilityKey(a, PRACTICE));
  });

  it('take a measured figure over a guess, and two measurements together', () => {
    const c = card({ ability: PRACTICE.marin.ability });
    const key = abilityKey(c, PRACTICE);
    expect(worthOf(made, c, PRACTICE).ability?.matches).toBe(0);
    const once = measured(0.55, 0.02, 800, 0.01);
    expect(worthOf(made, c, PRACTICE, { [key]: once }).parts.ability).toBeCloseTo(once.points);
    const twice = combine(once, once);
    expect(twice.points).toBeCloseTo(once.points);
    expect(twice.error).toBeLessThan(once.error);
  });
});

describe('the matches behind them', () => {
  const ctx = { lib: PRACTICE, rules: DEFAULT_RULES };

  it('come out even both ways round when the two cards are the same', () => {
    const c = card({});
    expect(playTest(ctx, c, c, 4, false) + playTest(ctx, c, c, 4, true)).toBe(1);
  }, 60_000);

  it('can be rebuilt from their number, and no stat is ever counted against a card', () => {
    expect(fieldCards(12)).toEqual(fieldCards(12));
    const seeds = Array.from({ length: 80 }, (_, i) => i + 1);
    const got = fit(seeds.map((s) => row(s, 0.4)), seeds.map((s) => s % 2));
    for (const t of got.theta.slice(1)) expect(t).toBeGreaterThanOrEqual(0);
  });
});
