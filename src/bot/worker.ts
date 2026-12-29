/** The computer's thinking, off the main thread so the game stays smooth. */
import type { Weights } from '../data/botWeights';
import { chooseActions, type Difficulty } from '../engine/ai';
import { playField, playTest } from '../engine/lab';
import { playGame, type Game } from '../engine/train';
import type { CardDef, Ctx, GameState } from '../engine/types';

export type Question =
  | { kind: 'move'; ctx: Ctx; state: GameState; level: Difficulty; weights: Weights }
  | { kind: 'game'; ctx: Ctx; game: Game }
  | { kind: 'field'; ctx: Ctx; seed: number } // one of the matches card values come from
  | { kind: 'mirror'; ctx: Ctx; a: CardDef; b: CardDef; pair: number };

function work(q: Question) {
  if (q.kind === 'move') return chooseActions(q.ctx, q.state, q.level, Math.random, q.weights);
  if (q.kind === 'game') return playGame(q.ctx, q.game);
  if (q.kind === 'field') return playField(q.ctx, q.seed);
  return (playTest(q.ctx, q.a, q.b, q.pair, false) + playTest(q.ctx, q.a, q.b, q.pair, true)) / 2;
}

self.onmessage = (e: MessageEvent<{ id: number; question: Question }>) => {
  const { id, question } = e.data;
  self.postMessage({ id, answer: work(question) });
};
