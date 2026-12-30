/** Saved edits and exports from older versions of the game are brought up to date. */
import { DEFAULT_LIBRARY } from '../data/cards';
import type { CardDef, Effect, Rules } from '../engine/types';

export const DATA_VERSION = 12; // 1: life and strength grew tenfold. 2: they go in fives. 3: structures and items left.
// 4: fire and poison take a share of a card's life, as in the first game. 5: battle music and effects start at half.
// 6: the starter deck is led by King Stelaris. 7: and is called My Kingdom. 8: a turn brings 3 fragments, not 2,
// and broken adds a quarter to damage taken instead of 10. 9: effects start at 35.
// 10: poison takes 5% a turn instead of 10, and fire 20% instead of 15.
// 11: stun leaves a card its basic attack.
// 12: stun only stops counterattacks; Protected takes a quarter off, not half.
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

/** Cards that are no longer in the game. */
export const RETIRED = [
  'stone-wall', 'healing-spring', 'war-banner', 'gold-mine', 'watchtower',
  'cleansing-herb', 'healing-potion', 'temporal-shield', 'poison-vial', 'sunder-hammer', 'fire-flask', 'war-drum',
];

/** A saved deck without them, with the cheapest units it lacks in their places, so it can still be played. */
export function refill<D extends { cards: string[] }>(deck: D): D {
  const kept = deck.cards.filter((id) => !RETIRED.includes(id));
  if (kept.length === deck.cards.length) return deck;
  const spares = Object.values(DEFAULT_LIBRARY)
    .filter((c) => c.type === 'unit' && !c.token && !kept.includes(c.id))
    .sort((a, b) => a.cost - b.cost);
  return { ...deck, cards: [...kept, ...spares.slice(0, deck.cards.length - kept.length).map((c) => c.id)] };
}

/** Fire and poison left at their old flat numbers become the shares of life they are now. */
const shares = (rules: Rules): Rules => ({
  ...rules,
  statuses: rules.statuses.map((s) =>
    s.id === 'burned' && s.strikeSelfDamage === 10 && s.strikeSelfPct === undefined
      ? { ...s, strikeSelfDamage: 0, strikeSelfPct: 15 }
      : s.id === 'poisoned' && s.turnStartDamage === 10 && s.turnStartPct === undefined
        ? { ...s, turnStartDamage: 0, turnStartPct: 10 }
        : s,
  ),
});

/** Broken left at its old flat 10 becomes the quarter more it is now. */
const quartered = (rules: Rules): Rules => ({
  ...rules,
  statuses: rules.statuses.map((s) =>
    s.id === 'broken' && s.bonusDamageTaken === 10 && s.damageTakenMultiplier === 1 ? { ...s, bonusDamageTaken: 0, damageTakenMultiplier: 1.25 } : s,
  ),
});

/** Poison and fire nobody had changed take their newer shares. */
const retuned = (rules: Rules): Rules => ({
  ...rules,
  statuses: rules.statuses.map((s) =>
    s.id === 'poisoned' && s.turnStartPct === 10 ? { ...s, turnStartPct: 5 } : s.id === 'burned' && s.strikeSelfPct === 15 ? { ...s, strikeSelfPct: 20 } : s,
  ),
});

/** Stun nobody had changed now leaves a card its basic attack. */
const eased = (rules: Rules): Rules => ({
  ...rules,
  statuses: rules.statuses.map((s) => (s.id === 'stunned' && s.blocksAction ? { ...s, blocksAction: false, basicOnly: true } : s)),
});

/** Protected and Stunned nobody had changed take their newer, milder forms. */
const milder = (rules: Rules): Rules => ({
  ...rules,
  statuses: rules.statuses.map((s) =>
    s.id === 'protected' && s.damageTakenMultiplier === 0.5
      ? { ...s, damageTakenMultiplier: 0.75 }
      : s.id === 'stunned' && s.basicOnly
        ? { ...s, basicOnly: false, noCounter: true }
        : s,
  ),
});

/** Sliders nobody had moved follow the newer, quieter starting levels; chosen ones stay. */
export const quieter = <V extends { battle: number; sfx: number }>(v: V): V => ({ ...v, battle: v.battle === 0.6 ? 0.5 : v.battle, sfx: v.sfx === 0.8 ? 0.5 : v.sfx });
/** 9: effects start at 35. */
export const hushed = <V extends { sfx: number }>(v: V): V => ({ ...v, sfx: v.sfx === 0.5 ? 0.35 : v.sfx });

/** The starter deck, as long as nobody has changed it, takes its new king. */
export const recrowned = <D extends { id: string; kingId: string; cards: string[] }>(deck: D, starter: D): D =>
  deck.id === starter.id && deck.kingId === 'dereo' && deck.cards.join() === starter.cards.join() ? { ...deck, kingId: starter.kingId } : deck;

/** The starter deck takes its new name, unless its owner gave it one of their own. */
export const renamed = <D extends { id: string; name: string }>(deck: D, starter: D): D =>
  deck.id === starter.id && deck.name === 'Ashen Vanguard' ? { ...deck, name: starter.name } : deck;

/** Saved card edits and rules from the given version, made current. */
export function upgrade(version: number, cards: Record<string, CardDef>, rules?: Rules) {
  const run = (card: (c: CardDef) => CardDef, rule: (r: Rules) => Rules) => {
    cards = Object.fromEntries(Object.entries(cards).map(([id, c]) => [id, card(c)]));
    rules = rules && rule(rules);
  };
  if (version < 1) run(scaleCard, scaleRules);
  if (version < 2) run(roundCard, (r) => mapRules(r, toStep));
  if (version < 3) cards = Object.fromEntries(Object.entries(cards).filter(([id]) => !RETIRED.includes(id)));
  if (version < 4 && rules) rules = shares(rules);
  if (version < 8 && rules?.coinsPerTurn === 2) rules = { ...rules, coinsPerTurn: 3 };
  if (version < 8 && rules) rules = quartered(rules);
  if (version < 10 && rules) rules = retuned(rules);
  if (version < 11 && rules) rules = eased(rules);
  if (version < 12 && rules) rules = milder(rules);
  return { cards, rules };
}
