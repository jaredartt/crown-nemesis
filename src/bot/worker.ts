/** The computer's thinking, off the main thread so the game stays smooth. */
import type { Weights } from '../data/botWeights';
import { chooseActions, type Difficulty } from '../engine/ai';
import { playGame, type Game } from '../engine/train';
import type { Ctx, GameState } from '../engine/types';

export type Question =
  | { kind: 'move'; ctx: Ctx; state: GameState; level: Difficulty; weights: Weights }
  | { kind: 'game'; ctx: Ctx; game: Game };

self.onmessage = (e: MessageEvent<{ id: number; question: Question }>) => {
  const { id, question } = e.data;
  const answer =
    question.kind === 'move'
      ? chooseActions(question.ctx, question.state, question.level, Math.random, question.weights)
      : playGame(question.ctx, question.game);
  self.postMessage({ id, answer });
};
