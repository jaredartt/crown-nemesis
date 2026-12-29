/**
 * The matches that card values are measured with. Both sides are the computer at its hardest.
 *
 * Two kinds. A field match pits decks of made-up cards, with random numbers and costs, against each
 * other: who wins says what each number and each fragment is worth. A test match is a mirror in which
 * only one thing differs, such as a card having its ability or not.
 *
 * Every match comes from its seed alone, so a result can be played again and checked.
 */
import { BOT_WEIGHTS } from '../data/botWeights';
import { chooseActions } from './ai';
import { apply, newGame, type DeckList } from './game';
import { cardOf, maxLife, toPlay } from './query';
import type { CardDef, Ctx, GameState, Keyword, Side } from './types';

/** It judges a piece by what it does: a made-up card's price says nothing about it. */
const WEIGHTS = { ...BOT_WEIGHTS, cost: 0 };
const LONGEST = 80; // turns; the rule for matches with no damage ends most stalls well before

export const dice = (seed: number) => {
  let n = (Math.abs(seed) % 2147483646) + 1;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
};

/** Plays a match out. 1 if the first deck won, 0 if the second did, a half for neither. */
function play(ctx: Ctx, decks: [DeckList, DeckList], seed: number, first?: Side): number {
  const rand = dice(seed * 31 + 7);
  let s: GameState = newGame(ctx, decks, seed, first).state;
  for (let i = 0; i < 900 && s.phase !== 'over' && s.turn < LONGEST; i++) {
    for (const action of chooseActions(ctx, s, 'hard', rand, WEIGHTS)) {
      const next = apply(ctx, s, action).state;
      s = next === s ? apply(ctx, s, { type: 'endTurn' }).state : next;
      if (s.phase === 'over' || toPlay(s) !== s.active) break;
    }
  }
  if (s.winner !== null) return s.winner === 0 ? 1 : 0;
  if (s.phase === 'over') return 0.5; // drawn by the rules
  // ran long: whoever's king is in better shape had the better of it
  const left = (side: Side) => {
    const king = s.units.find((u) => u.owner === side && cardOf(ctx, u).type === 'king');
    return king ? king.life / maxLife(ctx, king) : 0;
  };
  const lead = left(0) - left(1);
  return Math.abs(lead) < 0.05 ? 0.5 : lead > 0 ? 1 : 0;
}

// ───────────────────────── made-up cards

const NO_ART = { src: '', w: 1, h: 1, card: { x: 0.5, y: 0.5, zoom: 1 }, token: { x: 0.5, y: 0.5, zoom: 1 } };
const plain = (id: string, type: CardDef['type'], [cost, speed, reach, life, strength]: number[], more: Partial<CardDef> = {}): CardDef => ({
  id, name: id, type, tags: [], cost, speed, reach, life, strength, keywords: [], ability: null, art: NO_ART, ...more,
});

const KEYWORDS_TRIED: Keyword[] = ['doubleStrike', 'strikeFirst', 'parryAll', 'flying', 'noCounter', 'shelter', 'rush'];
const between = (rand: () => number, low: number, high: number) => low + Math.floor(rand() * (high - low + 1));
const weighted = (rand: () => number, odds: number[]) => {
  let roll = rand() * odds.reduce((n, x) => n + x, 0);
  return 1 + Math.max(0, odds.findIndex((x) => (roll -= x) < 0));
};

/** A unit with numbers picked at random, its cost picked without regard to them. */
function randomUnit(id: string, rand: () => number): CardDef {
  const keywords = KEYWORDS_TRIED.filter(() => rand() < 0.09);
  return plain(id, 'unit', [between(rand, 1, 6), weighted(rand, [3, 4, 2, 1]), weighted(rand, [5, 3, 2, 1]), 5 * between(rand, 3, 24), 5 * between(rand, 0, 9)], {
    keywords,
    ...(rand() < 0.1 ? { crit: 15 } : {}),
    ...(rand() < 0.1 ? { parry: 20 } : {}),
    ...(rand() < 0.06 ? { maxHits: 1 } : {}),
  });
}

const randomKing = (id: string, rand: () => number) => plain(id, 'king', [0, weighted(rand, [4, 1]), weighted(rand, [4, 2, 1]), 5 * between(rand, 14, 32), 5 * between(rand, 2, 8)]);

const DESIGNS = 5; // different cards in each deck of a field match, each in three copies

export interface FieldMatch {
  kings: [CardDef, CardDef];
  units: [CardDef[], CardDef[]]; // one of each design; three of each are in the deck
}

/** The cards of field match number `seed`, without playing it. */
export function fieldCards(seed: number): FieldMatch {
  const rand = dice(seed * 101 + 13);
  const side = (s: number) => Array.from({ length: DESIGNS }, (_, i) => randomUnit(`u${s}${i}`, rand));
  const units: [CardDef[], CardDef[]] = [side(0), side(1)];
  return { units, kings: [randomKing('k0', rand), randomKing('k1', rand)] };
}

/** Plays field match number `seed`: its result for the first deck. */
export function playField(base: Ctx, seed: number): number {
  const { kings, units } = fieldCards(seed);
  const lib = Object.fromEntries([...kings, ...units.flat()].map((c) => [c.id, c]));
  const deck = (s: Side): DeckList => ({ kingId: kings[s].id, cards: units[s].flatMap((c) => [c.id, c.id, c.id]) });
  // who goes first comes from the seed, so neither deck is favoured
  return play({ ...base, lib }, [deck(0), deck(1)], seed, undefined);
}

// ───────────────────────── mirror matches

/** The ordinary cards that fill out a test deck, the same on both sides. */
const FILLER: CardDef[] = [
  [2, 3, 1, 45, 25], [3, 2, 1, 75, 20], [3, 2, 2, 60, 20], [3, 2, 1, 65, 25], [4, 2, 1, 80, 25],
  [4, 2, 2, 70, 20], [4, 3, 1, 60, 30], [5, 2, 2, 80, 20], [5, 3, 1, 75, 25], [6, 1, 1, 100, 30],
].map((stats, i) => plain(`f${i}`, 'unit', stats));
const PLAIN_KING = plain('plain-king', 'king', [0, 1, 1, 110, 25], { tags: ['King'] }); // tagged, so what works against kings works here
export const COPIES = 5; // of the card under test, in a deck of fifteen

/**
 * One mirror match between two versions of a card: the result for version `a`. Matches come in pairs,
 * the same seed with the sides changed over, so that when the difference never matters they cancel out.
 */
export function playTest(base: Ctx, a: CardDef, b: CardDef, pair: number, swapped: boolean): number {
  const king = a.type === 'king';
  const [one, two] = [{ ...a, id: 'test-a' }, { ...b, id: 'test-b' }];
  // whatever a card's ability brings onto the board has to be there to be brought
  const tokens = Object.values(base.lib).filter((c) => c.token);
  const lib = Object.fromEntries([...tokens, ...FILLER, PLAIN_KING, one, two].map((c) => [c.id, c]));
  const deck = (c: CardDef): DeckList =>
    king
      ? { kingId: c.id, cards: [...FILLER, ...FILLER.slice(0, COPIES)].map((f) => f.id) }
      : { kingId: PLAIN_KING.id, cards: [...Array<string>(COPIES).fill(c.id), ...FILLER.map((f) => f.id)] };
  const decks: [DeckList, DeckList] = swapped ? [deck(two), deck(one)] : [deck(one), deck(two)];
  const result = play({ ...base, lib }, decks, 1_000_003 + pair * 7919, (pair % 2) as Side);
  return swapped ? 1 - result : result;
}
