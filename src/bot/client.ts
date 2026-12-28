/** Asking the computer for something. Each `Mind` is one background thread that answers in turn. */
import type { Weights } from '../data/botWeights';
import { chooseActions, type Difficulty } from '../engine/ai';
import type { Action, Ctx, GameState } from '../engine/types';
import type { Question } from './worker';

export class Mind {
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private waiting = new Map<number, { done: (answer: unknown) => void; failed: (why: Error) => void }>();
  private id = 0;

  constructor() {
    this.worker.onmessage = (e: MessageEvent<{ id: number; answer: unknown }>) => {
      this.waiting.get(e.data.id)?.done(e.data.answer);
      this.waiting.delete(e.data.id);
    };
    this.worker.onerror = () => this.fail('the bot stopped');
  }

  ask<T>(question: Question): Promise<T> {
    return new Promise<T>((done, failed) => {
      const id = ++this.id;
      this.waiting.set(id, { done: done as (answer: unknown) => void, failed });
      this.worker.postMessage({ id, question });
    });
  }

  private fail(why: string) {
    for (const w of this.waiting.values()) w.failed(new Error(why));
    this.waiting.clear();
  }

  close() {
    this.fail('closed');
    this.worker.terminate();
  }
}

let rival: Mind | null = null;

/** What the computer does next. Where there can be no background thread, it thinks right here. */
export async function nextMove(ctx: Ctx, state: GameState, level: Difficulty, weights: Weights): Promise<Action[]> {
  try {
    rival ??= new Mind();
    return await rival.ask<Action[]>({ kind: 'move', ctx: { lib: ctx.lib, rules: ctx.rules }, state, level, weights });
  } catch {
    rival?.close();
    rival = null;
    return chooseActions(ctx, state, level, Math.random, weights);
  }
}
