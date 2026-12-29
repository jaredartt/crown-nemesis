/**
 * What a card is worth, and how that compares with what it costs.
 *
 * Points are measured in life: one point is what one more life is worth on an ordinary unit. A card's
 * worth is what its numbers and traits come to (fitted from field matches, engine/fit.ts) plus what its
 * abilities were measured to add (mirror matches, engine/lab.ts). Its price is what the matches say a
 * card of that cost has to be worth. The score is worth over price, with 9.25 for exactly the price.
 */
import { abilitiesOf } from './query';
import type { AbilityDef, CardDef, Effect, Library, Trigger, Who } from './types';

export const PAR = 9.25; // the score of a card worth exactly its price
export const FAIR_FROM = 8.5;
export const FAIR_TO = 10;

export const UNIT_FEATURES = [
  'life', 'attack', 'both', 'move2', 'move3', 'move4', 'reach2', 'reach3', 'reach4', 'moveAttack', 'reachAttack',
  'twice', 'twiceAttack', 'firstAttack', 'first', 'parryAll', 'flying', 'noCounter', 'shelter', 'rush', 'crit', 'parry', 'oneHit',
] as const;
export const KING_FEATURES = ['life', 'attack', 'move2', 'reach2', 'reach3'] as const;

const yes = (b: boolean) => (b ? 1 : 0);

export function unitFeatures(c: CardDef): number[] {
  const life = c.life / 100;
  const attack = c.strength / 50;
  const move = Math.max(1, c.speed);
  const has = (k: CardDef['keywords'][number]) => yes(c.keywords.includes(k));
  return [
    life, attack, Math.sqrt(life * attack),
    yes(move >= 2), yes(move >= 3), yes(move >= 4),
    yes(c.reach >= 2), yes(c.reach >= 3), yes(c.reach >= 4),
    (move - 1) * attack, Math.max(0, c.reach - 1) * attack,
    has('doubleStrike'), has('doubleStrike') * attack, has('strikeFirst') * attack, has('strikeFirst'),
    has('parryAll'), has('flying'), has('noCounter') * attack, has('shelter'), has('rush'),
    (Math.max(0, (c.crit ?? 5) - 5) / 10) * attack,
    (Math.max(0, (c.parry ?? 5) - 5) / 15) * life,
    yes(c.maxHits === 1) * life,
  ];
}

export const kingFeatures = (c: CardDef): number[] => [c.life / 100, c.strength / 50, yes(c.speed >= 2), yes(c.reach >= 2), yes(c.reach >= 3)];

/** An ability measured in mirror matches: what it adds, and how sure that is. */
export interface Measured {
  points: number;
  error: number; // one standard error, in points
  matches: number;
}

export interface Measures {
  stamp: string; // when these were measured
  matches: number; // field matches behind the coefficients
  theta: number[]; // one per column of fit.ts's rows
  info: number[][]; // how firmly those matches pin them down, for adding more
  dear: number; // what each fragment past the first adds to a price, as a share of a 1-fragment card's
  fair: number; // the level of a 1-fragment unit worth exactly its price
  kingFair: number; // what an average king comes to
  kappa: number; // how much one point on the tested card moves a mirror match
  kappaKing: number; // the same when the tested card is the king
  abilities: Record<string, Measured>; // by abilityKey
  statuses: Record<string, Measured>; // what "a hit also gives this" is worth
}

const column = (m: Measures) => {
  const units = m.theta.slice(1, 1 + UNIT_FEATURES.length);
  const kings = m.theta.slice(1 + UNIT_FEATURES.length);
  // what one life is worth on an ordinary unit, 70 life and 25 attack
  const point = (units[0] + units[2] * 0.5 * Math.sqrt(0.5 / 0.7)) / 100;
  return { units, kings, point };
};

/** Two measurements of the same thing, the surer one counting for more. */
export function combine(a: Measured, b: Measured): Measured {
  const [wa, wb] = [1 / Math.max(1, a.error) ** 2, 1 / Math.max(1, b.error) ** 2];
  return { points: (a.points * wa + b.points * wb) / (wa + wb), error: Math.sqrt(1 / (wa + wb)), matches: a.matches + b.matches };
}

/** How a mirror match result turns into points: the log of the odds, over what a point moves it. */
export function measured(score: number, error: number, matches: number, kappa: number): Measured {
  const p = Math.min(0.98, Math.max(0.02, score));
  return { points: Math.log(p / (1 - p)) / kappa, error: error / (p * (1 - p)) / kappa, matches };
}

/**
 * How much of what a card does reaches the match when it costs this much: a dearer one comes out later.
 * So it has to do that much more to be worth it, which makes the price grow by the same step each
 * fragment.
 */
export const delivered = (dear: number, cost: number) => 1 / (1 + dear * Math.max(0, cost - 1));

/** The price, in points, of a unit of this cost. */
export const price = (m: Measures, cost: number): number => m.fair / delivered(m.dear, cost) / column(m).point;

// ───────────────────────── abilities

/** The same for two abilities that play the same: names, words and looks do not count. */
export function abilityKey(card: CardDef, lib: Library): string {
  const bare = (list: AbilityDef[], depth: number): unknown =>
    list.map(({ name: _n, text: _t, vfx: _v, ...rest }) => ({
      ...rest,
      // what it brings onto the board is part of what it does
      brings: rest.effects.flatMap((e) => {
        if (e.type !== 'summon' || depth > 1) return [];
        const c = lib[e.cardId];
        return c ? [[c.life, c.strength, c.speed, c.reach, !!c.walkable, !!c.oneUse, bare(abilitiesOf(c), depth + 1)]] : [];
      }),
    }));
  const text = JSON.stringify([card.type === 'king', bare(abilitiesOf(card), 0)]);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

const REACHES: Partial<Record<Who, number>> = { adjacent: 1.5, around: 2, within: 2, all: 2.5 };
const OFTEN: Record<Trigger, number> = {
  action: 1.5, aura: 1.5, turnStart: 1.5, turnEnd: 1.5, onHit: 1, onHurt: 0.7, onStep: 0.7, summon: 0.6, onKill: 0.5, onDeath: 0.5, onAllyDeath: 0.6, onParried: 0.2,
};

/** A rough figure for an ability nobody has tested yet. A test replaces it. */
function guess(m: Measures, card: CardDef, lib: Library, depth = 0): number {
  const one = (e: Effect): number => {
    switch (e.type) {
      case 'damage': return e.amount * 0.8;
      case 'heal': return e.amount * 0.35;
      case 'status': return m.statuses[e.status]?.points ?? 12;
      case 'strike': return e.percent * 0.2;
      case 'stat': return Math.abs(e.amount) * (e.stat === 'speed' || e.stat === 'reach' ? 15 : e.stat === 'crit' ? 0.2 : 1);
      case 'modifier': return Math.abs(e.amount) * (e.stat === 'damageTakenPct' ? 0.2 : e.stat === 'speed' || e.stat === 'reach' ? 15 : 1);
      case 'coins': return e.amount * 15;
      case 'draw': return e.amount * 8;
      case 'refresh': return 25;
      case 'summon': return depth || !lib[e.cardId] ? 10 : lib[e.cardId].life * 0.2 + guess(m, lib[e.cardId], lib, 1);
      default: return 10;
    }
  };
  return abilitiesOf(card).reduce(
    (sum, a) => sum + a.effects.reduce((n, e) => n + one(e), 0) * (REACHES[a.who] ?? 1) * ((a.kind === 'passive' ? OFTEN[a.when] : 1.5) / (1 + a.cooldown * 0.5)),
    0,
  );
}

// ───────────────────────── a card's worth

export type Part = 'life' | 'attack' | 'move' | 'reach' | 'traits' | 'ability';

export interface Worth {
  points: number; // everything the card does
  price: number; // what its cost calls for
  value: number; // points over price
  score: number;
  parts: Record<Part, number>;
  ability: (Measured & { key: string }) | { points: number; key: string; matches: 0 } | null;
}

const PART_OF: Record<(typeof UNIT_FEATURES)[number], Part> = {
  life: 'life', attack: 'attack', both: 'attack', move2: 'move', move3: 'move', move4: 'move', moveAttack: 'move',
  reach2: 'reach', reach3: 'reach', reach4: 'reach', reachAttack: 'reach', twice: 'traits', twiceAttack: 'traits',
  firstAttack: 'traits', first: 'traits', parryAll: 'traits', flying: 'traits', noCounter: 'traits', shelter: 'traits',
  rush: 'traits', crit: 'traits', parry: 'traits', oneHit: 'traits',
};

/** `more` holds what this device has measured for itself, added to what came with the game. */
export function worthOf(m: Measures, card: CardDef, lib: Library, more: Record<string, Measured> = {}): Worth {
  const { units, kings, point } = column(m);
  const king = card.type === 'king';
  const parts: Record<Part, number> = { life: 0, attack: 0, move: 0, reach: 0, traits: 0, ability: 0 };
  if (king) kingFeatures(card).forEach((f, i) => (parts[KING_FEATURES[i] === 'life' ? 'life' : KING_FEATURES[i] === 'attack' ? 'attack' : KING_FEATURES[i] === 'move2' ? 'move' : 'reach'] += (f * kings[i]) / point));
  else if (card.type !== 'item') unitFeatures(card).forEach((f, i) => (parts[PART_OF[UNIT_FEATURES[i]]] += (f * units[i]) / point));

  let ability: Worth['ability'] = null;
  if (abilitiesOf(card).length) {
    const key = abilityKey(card, lib);
    const [had, own] = [m.abilities[key], more[key]];
    const known = had && own ? combine(had, own) : (own ?? had);
    ability = known ? { ...known, key } : { points: guess(m, card, lib), key, matches: 0 };
    parts.ability = ability.points;
  }
  const points = Object.values(parts).reduce((n, x) => n + x, 0);
  const due = king ? m.kingFair / point : price(m, card.cost);
  return { points, price: due, value: points - due, score: Math.max(0, (PAR * points) / due), parts, ability };
}

/** Worth showing a score for: a king, or anything with a price. */
export const scored = (c: CardDef) => c.type === 'king' || c.cost > 0;
export const verdict = (score: number) => (score < FAIR_FROM - 0.049 ? 'weak' : score > FAIR_TO + 0.049 ? 'strong' : 'fair');

export interface Change {
  patch: Partial<CardDef>;
  score: number;
}

/**
 * The smallest changes that would bring a card into the fair band. Cost comes first: dearer for one that
 * is too good, cheaper for one that is not good enough. Then what its numbers would have to be.
 */
export function advise(m: Measures, card: CardDef, lib: Library, more: Record<string, Measured> = {}): Change[] {
  const at = (patch: Partial<CardDef>) => ({ patch, score: worthOf(m, { ...card, ...patch }, lib, more).score });
  const now = verdict(worthOf(m, card, lib, more).score);
  if (now === 'fair' || !scored(card)) return [];
  const first = (patches: Partial<CardDef>[]) => patches.map(at).find((c) => verdict(c.score) === 'fair');
  const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  const king = card.type === 'king';
  const tries =
    now === 'strong'
      ? [
          !king && first(upTo(8 - card.cost).map((n) => ({ cost: card.cost + n }))),
          // never down to a card that has next to no life or cannot hurt
          first(upTo(12).map((n) => ({ life: card.life - n * 5 })).filter((p) => p.life >= 20)),
          first(upTo(8).map((n) => ({ strength: card.strength - n * 5 })).filter((p) => p.strength >= 10)),
        ]
      : [
          !king && first(upTo(card.cost - 1).map((n) => ({ cost: card.cost - n }))),
          first(upTo(16).map((n) => ({ life: card.life + n * 5 }))),
          first(upTo(8).map((n) => ({ strength: card.strength + n * 5 }))),
          card.speed > 0 && card.speed < 4 && first([{ speed: card.speed + 1 }]),
          card.reach < 4 && first([{ reach: card.reach + 1 }]),
          // too far gone for one number alone
          first(upTo(16).map((n) => ({ life: card.life + n * 5, strength: card.strength + n * 5 }))),
        ];
  return tries.filter((c): c is Change => !!c);
}
