/**
 * Training the computer: it plays itself with slightly different priorities, and whatever wins more is
 * kept. No UI here; bot/trainer.ts shares the games out between the processors.
 */
import { WEIGHT_NAMES, type Weights } from '../data/botWeights';
import { chooseActions, randomDeck, QUICK } from './ai';
import { apply, newGame } from './game';
import { cardOf, maxLife, toPlay } from './query';
import type { Ctx, GameState, Side } from './types';

export interface Game {
  a: Weights;
  b: Weights;
  seed: number; // the decks, the rocks and the dice all come from this
  swap: boolean; // `a` takes the second seat, and the other deck
}

const dice = (seed: number) => {
  let n = (Math.abs(seed) % 2147483646) + 1;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
};

/** How much of its health a side's king has left, 0..1. */
const kingLeft = (ctx: Ctx, s: GameState, side: Side) => {
  const king = s.units.find((u) => u.owner === side && cardOf(ctx, u).type === 'king');
  return king ? king.life / maxLife(ctx, king) : 0;
};

/** One quick game. 1 if `a` won it, 0 if `b` did, a half for neither. */
export function playGame(ctx: Ctx, game: Game): number {
  const rand = dice(game.seed);
  let s = newGame(ctx, [randomDeck(ctx, rand), randomDeck(ctx, rand)], game.seed, 0).state;
  const a: Side = game.swap ? 1 : 0;
  for (let i = 0; i < 500 && s.phase !== 'over' && s.turn < 44; i++) {
    const weights = toPlay(s) === a ? game.a : game.b;
    for (const action of chooseActions(ctx, s, 'hard', rand, weights, QUICK)) {
      const next = apply(ctx, s, action).state;
      s = next === s ? apply(ctx, s, { type: 'endTurn' }).state : next;
    }
  }
  if (s.winner !== null) return s.winner === a ? 1 : 0;
  // ran long: whoever's king is in better shape had the better of it
  const lead = kingLeft(ctx, s, a) - kingLeft(ctx, s, a === 0 ? 1 : 0);
  return Math.abs(lead) < 0.05 ? 0.5 : lead > 0 ? 1 : 0;
}

/** The same priorities, each nudged up or down by roughly `amount` (0.2 is about a fifth). */
export function vary(base: Weights, amount: number, rand: () => number = Math.random): Weights {
  const next = { ...base };
  for (const name of WEIGHT_NAMES) {
    const bell = Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
    next[name] = base[name] * Math.exp(amount * bell);
  }
  return next;
}

/** The middle of several sets of priorities. */
export function middle(list: Weights[]): Weights {
  const next = { ...list[0] };
  for (const name of WEIGHT_NAMES) next[name] = Math.round(Math.exp(list.reduce((n, w) => n + Math.log(Math.max(1e-6, w[name])), 0) / list.length) * 1000) / 1000;
  return next;
}
