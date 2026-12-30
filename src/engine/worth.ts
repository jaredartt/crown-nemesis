/**
 * What a card is worth, and how that compares with what it costs.
 *
 * Points are measured in life: one point is what one more life is worth on an ordinary unit. A card's
 * worth is what its numbers and traits come to (fitted from field matches, engine/fit.ts) plus what its
 * abilities were measured to add (mirror matches, engine/lab.ts). Its price is what the matches say a
 * card of that cost has to be worth. A card's value is said in fragments: what it would have to cost to be worth its price. The cost
 * suggested for it is that rounded to the nearest whole fragment, a half going up.
 */
import { abilitiesOf } from './query';
import type { AbilityDef, CardDef, Effect, Library, Trigger, Who } from './types';

export const UNIT_FEATURES = [
  'life', 'attack', 'both', 'move2', 'move3', 'move4', 'reach2', 'reach3', 'reach4', 'moveAttack', 'reachAttack',
  'twice', 'twiceAttack', 'firstAttack', 'first', 'parryAll', 'flying', 'noCounter', 'shelter', 'rush', 'crit', 'parry', 'oneHit',
  // what goes together: found by testing every pair of numbers and traits on the field matches
  'attackSquared', 'lifeRoot', 'rushAttack', 'twiceLife',
] as const;
export const KING_FEATURES = ['life', 'attack', 'move2', 'reach2', 'reach3'] as const;

const yes = (b: boolean) => (b ? 1 : 0);

/**
 * A parried hit does nothing, so a card lasts 1 / (1 - chance) times as long: each step of parry is worth
 * more than the last. What this is above the usual 5%, counted so that 20% (what field cards have) is 1.
 */
const lasts = (percent: number) => (1 - 0.05) / (1 - Math.min(90, Math.max(5, percent)) / 100) - 1;
const parried = (percent: number) => lasts(percent) / lasts(20);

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
    parried(c.parry ?? 5) * life,
    yes(c.maxHits === 1) * life,
    attack * attack, // each step of attack is worth more than the last
    Math.sqrt(life), // and the first life more than the later
    has('rush') * attack,
    has('doubleStrike') * life,
  ];
}

/**
 * No match has measured a trait on a king, so a king borrows what the same trait is worth on a unit of its
 * numbers: rough, and a test corrects it. Rush means nothing to a king, who starts on the board.
 */
function borrowed(c: CardDef, units: number[]): number {
  const plain = unitFeatures({ ...c, keywords: [], crit: undefined, parry: undefined, maxHits: undefined });
  return unitFeatures({ ...c, keywords: c.keywords.filter((k) => k !== 'rush') }).reduce((sum, f, i) => sum + (f - plain[i]) * units[i], 0);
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
  matched?: Record<string, Matched>; // by card id: what playing the card itself added
}

/**
 * What a card showed head to head that its parts did not: the points between what the formula calls it
 * and what it won like. `card` and `ability` say what was played, so an edited card is told apart.
 */
export interface Matched {
  points: number;
  matches: number;
  card: string; // cardKey
  ability: string; // abilityKey
}

const column = (m: Measures) => {
  const units = m.theta.slice(1, 1 + UNIT_FEATURES.length);
  const kings = m.theta.slice(1 + UNIT_FEATURES.length);
  // what one life is worth on an ordinary unit, 70 life and 25 attack
  const root = units[UNIT_FEATURES.indexOf('lifeRoot')] ?? 0;
  const point = (units[0] + units[2] * 0.5 * Math.sqrt(0.5 / 0.7) + (root * 0.5) / Math.sqrt(0.7)) / 100;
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

/** The same for two cards that play the same. */
export const cardKey = (c: CardDef, lib: Library): string =>
  [c.type, c.cost, c.life, c.strength, c.speed, c.reach, [...c.keywords].sort().join('+'), c.crit ?? 5, c.parry ?? 5, c.maxHits ?? 0, abilityKey(c, lib)].join(':');

const REACHES: Partial<Record<Who, number>> = { adjacent: 1.5, around: 2, within: 2, all: 2.5 };
const OFTEN: Record<Trigger, number> = {
  action: 1.5, aura: 1.5, turnStart: 1.5, turnEnd: 1.5, onHit: 1, onHurt: 0.7, onStep: 0.7, summon: 0.6, onKill: 0.5, onDeath: 0.5, onAllyDeath: 0.6, onParried: 0.2,
};

/** A rough figure for an ability nobody has tested yet. A test replaces it. */
function guess(m: Measures, card: CardDef, lib: Library, depth = 0, kind?: AbilityDef['kind']): number {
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
  return abilitiesOf(card).filter((a) => !kind || (a.kind === 'passive') === (kind === 'passive')).reduce(
    (sum, a) => sum + a.effects.reduce((n, e) => n + one(e), 0) * (REACHES[a.who] ?? 1) * ((a.kind === 'passive' ? OFTEN[a.when] : 1.5) / (1 + a.cooldown * 0.5)),
    0,
  );
}

// ───────────────────────── a card's worth

export type Part = 'life' | 'attack' | 'move' | 'reach' | 'traits' | 'ability' | 'play';

export interface Worth {
  points: number; // everything the card does
  price: number; // what its cost calls for
  value: number; // points over price
  fragments: number; // what it is worth, as a cost: 1 is the price of a 1-fragment card
  due: number; // what it should come to: its cost, or for a king what an average king comes to
  suggested: number; // the cost its worth calls for (a king has none, so its `due`)
  verdict: 'weak' | 'fair' | 'strong'; // whether it is within half a fragment of what it should be
  parts: Record<Part, number>;
  ability: (Measured & { key: string }) | { points: number; key: string; matches: 0 } | null;
  /** Head to head matches of this very card are in the score. Without them it is an estimate. */
  played: number;
  /** What the formulas alone say, and what matches added to or took from that. */
  raw: { stats: number; active: number; passive: number };
  adjustment: number;
  trust: Trust;
}

/** How far a score can be believed: played as it is, changed a little since (or never), or not to be trusted yet. */
export type Trust = 'tested' | 'polish' | 'test';

function trustIn(card: CardDef, lib: Library, seen: Matched | undefined, unmeasured: boolean): Trust {
  if (seen?.card === cardKey(card, lib)) return 'tested';
  if (unmeasured) return 'test';
  // a king's traits are borrowed until it has played with them
  if (!seen) return card.type === 'king' && (card.keywords.length || (card.crit ?? 5) > 5 || (card.parry ?? 5) > 5 || card.maxHits) ? 'test' : 'polish';
  const [type, cost, life, strength, speed, reach, keywords, crit, parry, maxHits, ability] = seen.card.split(':');
  const far = (now: number, then: string) => Math.abs(now - Number(then)) > Number(then) * 0.2;
  const big =
    type !== card.type || ability !== abilityKey(card, lib) || Math.abs(card.cost - Number(cost)) >= 2 || far(card.life, life) || far(card.strength, strength) ||
    card.speed !== Number(speed) || card.reach !== Number(reach) || [...card.keywords].sort().join('+') !== keywords || (card.maxHits ?? 0) !== Number(maxHits) ||
    Math.abs((card.crit ?? 5) - Number(crit)) >= 10 || Math.abs((card.parry ?? 5) - Number(parry)) >= 10;
  return big ? 'test' : 'polish';
}

const PART_OF: Record<(typeof UNIT_FEATURES)[number], Part> = {
  life: 'life', attack: 'attack', both: 'attack', move2: 'move', move3: 'move', move4: 'move', moveAttack: 'move',
  reach2: 'reach', reach3: 'reach', reach4: 'reach', reachAttack: 'reach', twice: 'traits', twiceAttack: 'traits',
  firstAttack: 'traits', first: 'traits', parryAll: 'traits', flying: 'traits', noCounter: 'traits', shelter: 'traits',
  rush: 'traits', crit: 'traits', parry: 'traits', oneHit: 'traits',
  attackSquared: 'attack', lifeRoot: 'life', rushAttack: 'traits', twiceLife: 'traits',
};

/** Points as fragments: each one past the first buys the same step. */
export const inFragments = (m: Measures, points: number) => 1 + (points - price(m, 1)) / (price(m, 2) - price(m, 1));

/** To the nearest whole fragment, a half going up, within the costs a card can have. */
export const rounded = (fragments: number) => Math.min(8, Math.max(1, Math.floor(fragments + 0.5)));

/** `more` holds what this device has measured for itself, added to what came with the game. */
export function worthOf(m: Measures, card: CardDef, lib: Library, more: Record<string, Measured> = {}): Worth {
  const { units, kings, point } = column(m);
  const king = card.type === 'king';
  const parts: Record<Part, number> = { life: 0, attack: 0, move: 0, reach: 0, traits: 0, ability: 0, play: 0 };
  if (king) parts.traits = borrowed(card, units) / point;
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
  // what the card showed in play stays with it through changes to its numbers, as an estimate; with
  // another ability it is another card
  const seen = m.matched?.[card.id];
  if (seen && seen.ability === abilityKey(card, lib)) parts.play = seen.points;
  const played = seen && seen.card === cardKey(card, lib) ? seen.matches : 0;
  const points = Object.values(parts).reduce((n, x) => n + x, 0);
  const due = king ? m.kingFair / point : price(m, card.cost);
  const raw = {
    stats: parts.life + parts.attack + parts.move + parts.reach + parts.traits,
    active: guess(m, card, lib, 0, 'ability'),
    passive: guess(m, card, lib, 0, 'passive'),
  };
  const fragments = inFragments(m, points);
  const level = king ? inFragments(m, due) : card.cost;
  const off = king ? fragments - level : rounded(fragments) - card.cost;
  const verdict = (king ? Math.abs(off) <= 0.5 : off === 0) ? 'fair' : off > 0 ? 'strong' : 'weak';
  return {
    raw, adjustment: points - raw.stats - raw.active - raw.passive, points, price: due, value: points - due,
    fragments, due: level, suggested: king ? level : rounded(fragments), verdict,
    parts, ability, played, trust: trustIn(card, lib, seen, ability?.matches === 0),
  };
}

/**
 * What a card showed against `plain`, a card of its cost with nothing but numbers, having won `share` of
 * `matches`: it played like a card worth what `plain` is and what the result adds to that.
 */
export function shown(m: Measures, card: CardDef, plain: CardDef, lib: Library, share: number, matches: number, more: Record<string, Measured> = {}): Matched {
  const kappa = card.type === 'king' ? m.kappaKing : m.kappa * delivered(m.dear, card.cost);
  const showed = worthOf(m, plain, lib).points + measured(share, 0, matches, kappa).points;
  const formula = worthOf({ ...m, matched: {} }, card, lib, more).points;
  return { points: +(showed - formula).toFixed(1), matches, card: cardKey(card, lib), ability: abilityKey(card, lib) };
}

/** Worth showing a value for: a king, or anything with a price. */
export const scored = (c: CardDef) => c.type === 'king' || c.cost > 0;
export interface Change {
  patch: Partial<CardDef>;
  fragments: number;
}

/**
 * The smallest changes that would bring a card's value to its cost. Cost comes first: dearer for one that
 * is too good, cheaper for one that is not good enough. Then what its numbers would have to be.
 */
export function advise(m: Measures, card: CardDef, lib: Library, more: Record<string, Measured> = {}): Change[] {
  const at = (patch: Partial<CardDef>) => ({ patch, w: worthOf(m, { ...card, ...patch }, lib, more) });
  const now = worthOf(m, card, lib, more).verdict;
  if (now === 'fair' || !scored(card)) return [];
  const first = (patches: Partial<CardDef>[]) => {
    const found = patches.map(at).find((c) => c.w.verdict === 'fair');
    return found && { patch: found.patch, fragments: found.w.fragments };
  };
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
