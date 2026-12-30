/** Card values. The measurements here are made up, so measuring again breaks none of these. */
import { describe, expect, it } from 'vitest';
import { fit, row, WIDTH } from '../src/engine/fit';
import { fieldCards, playTest } from '../src/engine/lab';
import { DEFAULT_RULES } from '../src/engine/rules';
import { abilityKey, advise, cardKey, combine, measured, price, rounded, UNIT_FEATURES, unitFeatures, worthOf, type Measures } from '../src/engine/worth';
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
const worth = (more: Partial<CardDef>) => worthOf(made, card(more), PRACTICE);

describe('a value in fragments', () => {
  it('is the cost a card worth that much would have', () => {
    const c = worth({});
    expect(price(made, 1) + (c.fragments - 1) * (price(made, 2) - price(made, 1))).toBeCloseTo(c.points);
    expect(c.due).toBe(3);
  });

  it('rises with what a card does, and suggests the nearest cost, a half going up', () => {
    expect(worth({ life: 80 }).fragments).toBeGreaterThan(worth({}).fragments);
    expect(worth({ strength: 35 }).fragments).toBeGreaterThan(worth({}).fragments);
    expect([rounded(4.4), rounded(4.5), rounded(0.2), rounded(9.7)]).toEqual([4, 5, 1, 8]);
    expect(worth({ cost: worth({}).suggested }).verdict).toBe('fair');
  });

  it('asks the same step more of a card for each fragment', () => {
    const step = price(made, 2) - price(made, 1);
    for (let cost = 3; cost <= 8; cost++) expect(price(made, cost) - price(made, cost - 1)).toBeCloseTo(step);
  });

  it('counts each step of parry for more than the last', () => {
    const parry = (percent: number) => unitFeatures(card({ parry: percent }))[UNIT_FEATURES.indexOf('parry')];
    expect(parry(5)).toBe(0);
    expect(parry(20)).toBeCloseTo(0.6); // the card's life, as before
    expect(parry(50) - parry(35)).toBeGreaterThan(parry(35) - parry(20));
  });

  it('comes with changes that bring a card to its cost', () => {
    for (const bad of [card({ life: 20, strength: 5 }), card({ life: 150, strength: 45, cost: 2 })]) {
      expect(worthOf(made, bad, PRACTICE).verdict).not.toBe('fair');
      const tips = advise(made, bad, PRACTICE);
      expect(tips.length).toBeGreaterThan(0);
      for (const tip of tips) expect(worthOf(made, { ...bad, ...tip.patch }, PRACTICE).verdict).toBe('fair');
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

describe('what a card showed in play', () => {
  const c = card({ ability: PRACTICE.marin.ability });
  const seen = { points: -30, matches: 120, card: cardKey(c, PRACTICE), ability: abilityKey(c, PRACTICE) };
  const m: Measures = { ...made, matched: { c: seen } };

  it('is part of its score while it is as it was played', () => {
    const w = worthOf(m, c, PRACTICE);
    expect(w.points).toBeCloseTo(worthOf(made, c, PRACTICE).points - 30);
    expect(w.played).toBe(120);
  });

  it('stays as an estimate when a number changes, and is dropped with the ability', () => {
    const tougher = worthOf(m, { ...c, life: c.life + 5 }, PRACTICE);
    expect(tougher.parts.play).toBe(-30);
    expect(tougher.played).toBe(0);
    expect(worthOf(m, { ...c, ability: null }, PRACTICE).parts.play).toBe(0);
  });
});

describe('the two halves of a worth', () => {
  it('are what the formulas say and what matches add to it', () => {
    const c = card({ ability: PRACTICE.marin.ability });
    const key = abilityKey(c, PRACTICE);
    const untested = worthOf(made, c, PRACTICE);
    expect(untested.adjustment).toBeCloseTo(0);
    const tested = worthOf(made, c, PRACTICE, { [key]: measured(0.55, 0.02, 800, 0.01) });
    const { stats, active, passive } = tested.raw;
    expect(stats + active + passive + tested.adjustment).toBeCloseTo(tested.points);
    expect(tested.raw).toEqual(untested.raw);
  });
});

describe('how far a score is believed', () => {
  const c = card({});
  const m: Measures = { ...made, matched: { c: { points: 0, matches: 120, card: cardKey(c, PRACTICE), ability: abilityKey(c, PRACTICE) } } };
  const trust = (more: Partial<CardDef>) => worthOf(m, { ...c, ...more }, PRACTICE).trust;

  it('depends on how far the card is from what was played', () => {
    expect(trust({})).toBe('tested');
    expect(trust({ life: c.life + 5 })).toBe('polish');
    expect(trust({ life: c.life * 2 })).toBe('test');
    expect(trust({ keywords: ['flying'] })).toBe('test');
  });

  it('gives a king the trait value a unit would have, and asks for a test', () => {
    const t = [...theta];
    t[1 + UNIT_FEATURES.indexOf('twice')] = 0.5;
    const king = card({ type: 'king' });
    const twice = worthOf({ ...made, theta: t }, { ...king, keywords: ['doubleStrike'] }, PRACTICE);
    expect(twice.points).toBeGreaterThan(worthOf({ ...made, theta: t }, king, PRACTICE).points);
    expect(twice.trust).toBe('test');
  });
});
