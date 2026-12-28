/**
 * Bot training on this computer: round after round, variations of the priorities play the best set so
 * far, and a better one takes its place. Nothing is sent anywhere. It waits while you play.
 */
import { create } from 'zustand';
import { BOT_WEIGHTS, weightsOf, type Weights } from '../data/botWeights';
import { middle, vary, type Game } from '../engine/train';
import type { Ctx } from '../engine/types';
import { useApp } from '../store/app';
import { Mind } from './client';

const SAVED = 'crown-nemesis-training';

interface Progress {
  best: Weights | null;
  rounds: number;
  games: number;
  kept: number; // how many times a better set took over
  score: number | null; // share of games the best one takes off the bot the game came with
}

interface Training extends Progress {
  running: boolean;
  start: (ctx: Ctx) => void;
  stop: () => void;
  forget: () => void;
}

const nothing: Progress = { best: null, rounds: 0, games: 0, kept: 0, score: null };
const saved = (): Progress => {
  try {
    const data = JSON.parse(localStorage.getItem(SAVED) ?? 'null') as Progress | null;
    return data ? { ...nothing, ...data, best: data.best && weightsOf(data.best) } : nothing;
  } catch {
    return nothing;
  }
};

let minds: Mind[] = [];
let run = 0;

const close = () => {
  run++;
  minds.forEach((m) => m.close());
  minds = [];
};

export const useTraining = create<Training>((set, get) => {
  /** Plays the games across every thread, and gives back how each went. */
  const play = async (ctx: Ctx, games: Game[]) => {
    const results = new Array<number>(games.length);
    let next = 0;
    await Promise.all(
      minds.map(async (mind) => {
        while (next < games.length) {
          // a match of your own comes first
          while (useApp.getState().screen === 'battle') await new Promise((done) => setTimeout(done, 1500));
          const i = next++;
          results[i] = await mind.ask<number>({ kind: 'game', ctx, game: games[i] });
          set({ games: get().games + 1 });
        }
      }),
    );
    return results;
  };

  /** `pairs` decks, each played from both seats. */
  const series = (a: Weights, b: Weights, pairs: number, seed: number): Game[] =>
    Array.from({ length: pairs * 2 }, (_, i) => ({ a, b, seed: seed + (i >> 1) * 7919, swap: i % 2 === 1 }));
  const share = (scores: number[]) => scores.reduce((n, s) => n + s, 0) / scores.length;

  const train = async (ctx: Ctx, mine: number) => {
    while (mine === run) {
      const champion = get().best ?? weightsOf(useApp.getState().config.bot);
      const seed = (Math.random() * 1e9) | 0;
      const tries = Array.from({ length: 8 }, () => vary(champion, 0.22));
      // they all meet the champion over the same decks and dice, so luck favours none of them
      const results = await play(ctx, tries.flatMap((t) => series(t, champion, 3, seed)));
      const ranked = tries.map((t, i) => ({ t, score: share(results.slice(i * 6, i * 6 + 6)), tie: Math.random() })).sort((x, y) => y.score - x.score || x.tie - y.tie);
      const challenger = middle(ranked.slice(0, 3).map((r) => r.t));
      const duel = share(await play(ctx, series(challenger, champion, 16, seed + 1)));
      if (duel > 0.56) {
        const score = share(await play(ctx, series(challenger, BOT_WEIGHTS, 20, 424243)));
        set({ best: challenger, kept: get().kept + 1, score });
      }
      set({ rounds: get().rounds + 1 });
      const { best, rounds, games, kept, score } = get();
      localStorage.setItem(SAVED, JSON.stringify({ best, rounds, games, kept, score }));
    }
  };

  return {
    ...saved(),
    running: false,
    start: (ctx) => {
      close();
      const count = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 2));
      minds = Array.from({ length: count }, () => new Mind());
      set({ running: true });
      const mine = run;
      void train({ lib: ctx.lib, rules: ctx.rules }, mine).catch(() => mine === run && get().stop());
    },
    stop: () => {
      close();
      set({ running: false });
    },
    forget: () => {
      get().stop();
      localStorage.removeItem(SAVED);
      set(nothing);
    },
  };
});
