/** Saved edits and exports from older versions of the game are brought up to date. */
import type { CardDef, Effect, Rules } from '../engine/types';

export const DATA_VERSION = 2; // 1: life and strength grew tenfold. 2: they go in fives.
export const STEP = 5;

/** Whether an effect's amount is counted in life and strength, not tiles, coins or cards. */
export const inLife = (e: Effect) =>
  e.type === 'damage' ||
  e.type === 'heal' ||
  (e.type === 'stat' && (e.stat === 'life' || e.stat === 'strength')) ||
  (e.type === 'modifier' && ['strength', 'damageTaken', 'damageDealt'].includes(e.stat));

/** The nearest multiple of five. Nothing that had a value is rounded away to zero. */
export const toStep = (n: number) => (n ? Math.sign(n) * Math.max(STEP, Math.round(Math.abs(n) / STEP) * STEP) : 0);

/** Change every number of a card that is counted in life and strength. */
function mapCard(card: CardDef, f: (n: number) => number): CardDef {
  const ab = card.ability;
  return {
    ...card,
    life: f(card.life),
    strength: f(card.strength),
    ability: ab && {
      ...ab,
      effects: ab.effects.map((e) => (inLife(e) && 'amount' in e ? { ...e, amount: f(e.amount) } : e)),
      conditions: ab.conditions.map((c) => (c.type === 'lifeAtMost' || c.type === 'selfLifeAtMost' ? { ...c, value: f(c.value) } : c)),
    },
  };
}

const mapRules = (rules: Rules, f: (n: number) => number): Rules => ({
  ...rules,
  statuses: rules.statuses.map((s) => ({
    ...s,
    turnStartDamage: f(s.turnStartDamage),
    strikeSelfDamage: f(s.strikeSelfDamage),
    bonusDamageTaken: f(s.bonusDamageTaken),
  })),
});

const tenfold = (n: number) => n * 10;
export const scaleCard = (card: CardDef) => mapCard(card, tenfold);
export const scaleRules = (rules: Rules) => mapRules(rules, tenfold);
export const roundCard = (card: CardDef) => mapCard(card, toStep);

/** Saved card edits and rules from the given version, made current. */
export function upgrade(version: number, cards: Record<string, CardDef>, rules?: Rules) {
  const run = (card: (c: CardDef) => CardDef, rule: (r: Rules) => Rules) => {
    cards = Object.fromEntries(Object.entries(cards).map(([id, c]) => [id, card(c)]));
    rules = rules && rule(rules);
  };
  if (version < 1) run(scaleCard, scaleRules);
  if (version < 2) run(roundCard, (r) => mapRules(r, toStep));
  return { cards, rules };
}
