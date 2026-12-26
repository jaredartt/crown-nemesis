/** Saved edits and exports made before life and strength grew tenfold are brought up to date. */
import type { CardDef, Effect, Rules } from '../engine/types';

export const DATA_VERSION = 1;
const K = 10;

function scaleEffect(e: Effect): Effect {
  if (e.type === 'damage' || e.type === 'heal') return { ...e, amount: e.amount * K };
  if (e.type === 'stat' && (e.stat === 'life' || e.stat === 'strength')) return { ...e, amount: e.amount * K };
  if (e.type === 'modifier' && ['strength', 'damageTaken', 'damageDealt'].includes(e.stat)) return { ...e, amount: e.amount * K };
  return e;
}

export function scaleCard(card: CardDef): CardDef {
  const ab = card.ability;
  return {
    ...card,
    life: card.life * K,
    strength: card.strength * K,
    ability: ab && {
      ...ab,
      effects: ab.effects.map(scaleEffect),
      conditions: ab.conditions.map((c) => (c.type === 'lifeAtMost' || c.type === 'selfLifeAtMost' ? { ...c, value: c.value * K } : c)),
    },
  };
}

export const scaleCards = (cards: Record<string, CardDef>) => Object.fromEntries(Object.entries(cards).map(([id, c]) => [id, scaleCard(c)]));

export const scaleRules = (rules: Rules): Rules => ({
  ...rules,
  statuses: rules.statuses.map((s) => ({
    ...s,
    turnStartDamage: s.turnStartDamage * K,
    strikeSelfDamage: s.strikeSelfDamage * K,
    bonusDamageTaken: s.bonusDamageTaken * K,
  })),
});
