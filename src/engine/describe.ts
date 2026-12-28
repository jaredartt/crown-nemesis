/** Turns ability pills into a plain sentence, so edited cards always describe themselves correctly. */
import { abilitiesOf } from './query';
import type { AbilityDef, CardDef, Condition, Ctx, Effect, Keyword, StatusDef, Trigger, Who } from './types';

export const KEYWORDS: Record<Keyword, { name: string; icon: string; text: string }> = {
  strikeFirst: { name: 'Quick', icon: 'bolt', text: 'Counters before the attack lands.' },
  doubleStrike: { name: 'Twin Strike', icon: 'swords', text: 'Strikes twice when attacking.' },
  rush: { name: 'Rush', icon: 'run', text: 'Can act the turn it is summoned.' },
  flying: { name: 'Flying', icon: 'feather', text: 'Moves over enemies.' },
  noCounter: { name: 'Slippery', icon: 'arrow-back-up-double', text: "Can't be counterattacked." },
  parryAll: { name: 'Mirror Parry', icon: 'shield-check', text: 'Parries the answer whenever its own blow is parried.' },
  shelter: { name: 'Cover', icon: 'shield-check', text: 'While a rock is next to it, the rock takes the attacks aimed at it.' },
};

export const TRIGGERS: Record<Trigger, string> = {
  action: 'Use',
  summon: 'When summoned',
  turnStart: 'Start of your turn',
  turnEnd: 'End of your turn',
  aura: 'Always',
  onHit: 'When its strike lands',
  onHurt: 'When struck',
  onKill: 'When it defeats a unit',
  onParried: 'When its strike is parried',
  onStep: 'When stepped on',
  onDeath: 'When defeated',
  onAllyDeath: 'When an ally is defeated',
};

export const WHO: Record<Who, string> = {
  self: 'itself',
  chosen: 'a chosen target',
  two: 'two chosen cards',
  tile: 'an empty tile',
  adjacent: 'adjacent',
  around: 'others in range',
  within: 'in range',
  all: 'everyone',
  king: 'the king',
  foe: 'the other fighter',
};

export function conditionText(ctx: Ctx, c: Condition): string {
  switch (c.type) {
    case 'status':
      return `that is ${statusName(ctx, c.status)}`;
    case 'tag':
      return `of class ${c.tag}`;
    case 'cardType':
      return `that is a ${c.cardType}`;
    case 'notCardType':
      return `except to ${c.cardType}s`;
    case 'lifeAtMost':
      return `with ${c.value} life or less`;
    case 'selfLifeAtMost':
      return `while this has ${c.value} life or less`;
    case 'selfLifePct':
      return `while this has ${c.value}% of its life or less`;
    case 'notStatus':
      return `that is not ${statusName(ctx, c.status)}`;
    case 'damaged':
      return 'that is hurt';
  }
}

const statusName = (ctx: Ctx, id: string) => ctx.rules.statuses.find((s) => s.id === id)?.name ?? id;
const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

function targetText(ab: AbilityDef, item: boolean): string {
  const noun = { ally: 'ally', enemy: 'enemy', any: 'unit' }[ab.side];
  const many = { ally: 'allies', enemy: 'enemies', any: 'units' }[ab.side];
  switch (ab.who) {
    case 'self':
      return 'itself';
    case 'chosen':
      return `${noun === 'ally' || noun === 'enemy' ? 'an' : 'a'} ${noun}${item ? '' : ab.radius ? ` within ${ab.radius}` : ' in reach'}`;
    case 'tile':
      return `an empty tile${ab.radius ? ` within ${ab.radius}` : ' in reach'}`;
    case 'two':
      return `two ${ab.side === 'any' ? 'cards' : many} within ${ab.radius || 'reach'}`;
    case 'adjacent':
      return `adjacent ${many}`;
    case 'around':
      return `other ${ab.side === 'any' ? 'cards' : many} within ${ab.radius || 'reach'}`;
    case 'within':
      return `${many} within ${ab.radius || 'reach'}`;
    case 'all':
      return `all ${many}`;
    case 'king':
      return ab.side === 'enemy' ? 'the enemy king' : 'your king';
    case 'foe':
      return ab.when === 'onStep' ? 'whoever steps on it' : 'the other fighter';
  }
}

function effectText(ctx: Ctx, e: Effect, to: string, one: boolean): string {
  const self = to === 'itself' || to.startsWith('itself ');
  const s = one ? 's' : '';
  switch (e.type) {
    case 'damage':
      return `deal ${e.amount} damage to ${to}`;
    case 'heal':
      return `heal ${to} by ${e.amount}`;
    case 'status':
      return `make ${to} ${statusName(ctx, e.status)}`;
    case 'cleanse':
      return `cure ${to}`;
    case 'strike':
      return `hit ${to} for ${e.percent}% of this card's strength`;
    case 'swap':
      return `swap the places of ${to}`;
    case 'throw':
      return `throw ${to} up to ${e.distance} tile${e.distance === 1 ? '' : 's'}, wherever you choose`;
    case 'stat':
      return `give ${to} ${signed(e.amount)}${e.stat === 'crit' ? '% critical chance' : ` ${e.stat}`}${e.duration === 'turn' ? ' this turn' : ''}`;
    case 'modifier': {
      const vs = e.vsTag ? ` against ${e.vsTag}` : '';
      const subject = self ? to.slice(7) : to;
      const lead = subject ? `${subject} ` : '';
      if (e.stat === 'damageTaken') return `${lead}take${s} ${Math.abs(e.amount)} ${e.amount < 0 ? 'less' : 'more'} damage${vs}`;
      if (e.stat === 'damageTakenPct') {
        const from = e.vsTag ? ` from ${e.vsTag}s` : '';
        if (e.amount <= -100) return `${lead}take${s} no damage${from}`;
        return `${lead}take${s} ${Math.abs(e.amount)}% ${e.amount < 0 ? 'less' : 'more'} damage${from}`;
      }
      if (e.stat === 'crit') return `${lead}get${s} ${signed(e.amount)}% critical chance${vs}`;
      const what = e.stat === 'damageDealt' ? 'damage dealt' : e.stat;
      return `${lead}get${s} ${signed(e.amount)} ${what}${vs}`;
    }
    case 'silence':
      return `${to} lose${s} abilities and passives`;
    case 'coins':
      return `gain ${e.amount} fragment${e.amount === 1 ? '' : 's'}`;
    case 'summon':
      return `summon ${ctx.lib[e.cardId]?.name ?? e.cardId} on ${to}`;
    case 'push':
      return `push ${to} ${e.distance} tile${e.distance === 1 ? '' : 's'} away`;
    case 'refresh':
      return self ? 'this can act again' : `let ${to} act again`;
    case 'draw':
      return `draw ${e.amount}`;
  }
}

/** What a status does to whoever has it, read from its own numbers. */
export function describeStatus(d: StatusDef): string {
  const parts: string[] = [];
  if (d.turnStartDamage) parts.push(`takes ${d.turnStartDamage} damage at the start of its turn`);
  if (d.turnStartPct) parts.push(`loses ${d.turnStartPct}% of its life at the start of its turn`);
  if (d.strikeSelfDamage) parts.push(`takes ${d.strikeSelfDamage} damage when it attacks`);
  if (d.strikeSelfPct) parts.push(`loses ${d.strikeSelfPct}% of its life after it attacks or uses its ability`);
  if (d.bonusDamageTaken) parts.push(`takes ${d.bonusDamageTaken} extra damage`);
  if (d.damageTakenMultiplier !== 1)
    parts.push(d.damageTakenMultiplier === 0.5 ? 'takes half damage' : `takes ${Math.round(d.damageTakenMultiplier * 100)}% damage`);
  if (d.blocksAction) parts.push("can't move or act");
  let body = parts.join(', ') || (d.negative ? 'a curse' : 'a blessing');
  if (d.expires === 'ownerTurnStart') body += ' until its next turn';
  if (d.expires === 'ownerTurnEnd') body += ' until its turn ends';
  return `${body.charAt(0).toUpperCase()}${body.slice(1)}.`;
}

/** One ability or passive as a sentence. */
export function describeOne(ctx: Ctx, type: CardDef['type'], ab: AbilityDef): string {
  if (ab.text) return ab.text;
  const item = type === 'item';
  let target = targetText(ab, item);
  const gate = ab.conditions.find((c) => c.type === 'selfLifeAtMost' || c.type === 'selfLifePct');
  // exceptions read best at the very end of the sentence
  const except = ab.conditions.filter((c) => c.type === 'notCardType');
  const conds = ab.conditions.filter((c) => c !== gate && c.type !== 'notCardType').map((c) => conditionText(ctx, c)).join(' and ');
  if (conds) target += ` ${conds}`;
  const one = ['self', 'chosen', 'king', 'foe'].includes(ab.who);
  const again = ab.who === 'self' ? 'itself' : one ? 'it' : 'them';
  const parts = ab.effects.map((e, i) => {
    const said = effectText(ctx, e, i === 0 || ab.who === 'tile' ? target : again, one);
    const only = e.if ?? [];
    if (!only.length) return said;
    // "give it a status if it has none, and if it already does, something else"
    const before = ab.effects[i - 1]?.if?.[0];
    const [first] = only;
    if (only.length === 1 && first.type === 'status' && before?.type === 'notStatus' && before.status === first.status) return `if it is already, ${said}`;
    if (only.length === 1 && first.type === 'notStatus' && e.type === 'status' && e.status === first.status) return said;
    return `${said} (only ${only.map((c) => conditionText(ctx, c).replace(/^that/, 'if it')).join(' and ')})`;
  });
  let body = parts.join(ab.effects.some((e) => e.if) ? '; ' : ', then ');
  if (gate) body = `${conditionText(ctx, gate)}, ${body}`;
  body = body.charAt(0).toUpperCase() + body.slice(1);
  if (!item && ab.kind === 'passive' && ab.when !== 'aura') body = `${TRIGGERS[ab.when]}: ${body.charAt(0).toLowerCase()}${body.slice(1)}`;
  for (const c of except) body += `, ${conditionText(ctx, c)}`;
  if (ab.cooldown) body += `. Then rests ${ab.cooldown} turn${ab.cooldown === 1 ? '' : 's'}`;
  if (ab.limit) body += ab.limit === 1 ? '. Once a match' : `. At most ${ab.limit} times a match`;
  return `${body}.`;
}

/** Everything a card's ability and passives do. */
export function describeAbility(ctx: Ctx, card: Pick<CardDef, 'type' | 'ability' | 'extra'>): string {
  return abilitiesOf(card).map((ab) => describeOne(ctx, card.type, ab)).join(' ');
}
