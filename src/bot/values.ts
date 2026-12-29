/**
 * Card values on this device: what came with the game (data/worth.json), sharpened by matches played
 * here. Testing an ability and playing more field matches both run in background threads, and wait
 * while you are in a match of your own.
 */
import { useMemo } from 'react';
import { create } from 'zustand';
import shipped from '../data/worth.json';
import { fit, row } from '../engine/fit';
import { abilityKey, delivered, measured, type Measured, type Measures } from '../engine/worth';
import type { CardDef, Ctx } from '../engine/types';
import { useApp } from '../store/app';
import { Mind } from './client';

const SAVED = 'crown-nemesis-values';
const BASE = shipped as Measures;
export const TEST_PAIRS = 200; // mirror pairs a press of the button adds
export const MORE_MATCHES = 2000; // field matches a press of the other adds

interface Tally {
  n: number; // mirror pairs
  sum: number;
  squares: number;
  king: boolean;
  share: number; // how much of the card reaches the match at the cost it was tested at
}
interface Kept {
  stamp: string; // the shipped measurements these add to
  tests: Record<string, Tally>; // by ability key
  field: [seed: number, result: number][];
  theta: number[] | null; // the coefficients with `field` taken into account
}

interface Values extends Kept {
  running: { what: string; done: number; total: number } | null; // an ability key, or 'field'
  test: (ctx: Ctx, card: CardDef) => void;
  more: (ctx: Ctx) => void;
  stop: () => void;
  forget: () => void;
}

const empty = (): Kept => ({ stamp: BASE.stamp, tests: {}, field: [], theta: null });
const saved = (): Kept => {
  try {
    const data = JSON.parse(localStorage.getItem(SAVED) ?? 'null') as Kept | null;
    return data && data.stamp === BASE.stamp ? data : empty();
  } catch {
    return empty();
  }
};

let minds: Mind[] = [];
let run = 0;
const close = () => {
  run++;
  minds.forEach((m) => m.close());
  minds = [];
};

export const useValues = create<Values>((set, get) => {
  const keep = () => {
    const { stamp, tests, field, theta } = get();
    try {
      localStorage.setItem(SAVED, JSON.stringify({ stamp, tests, field, theta }));
    } catch {
      /* storage full: the figures stay until the page is closed */
    }
  };

  /** Shares `total` jobs out between the threads, then calls `after`. */
  const spread = async (what: string, total: number, job: (mind: Mind, i: number) => Promise<void>, after?: () => void) => {
    close();
    const mine = run;
    minds = Array.from({ length: Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 2)) }, () => new Mind());
    set({ running: { what, done: 0, total } });
    let next = 0;
    try {
      await Promise.all(
        minds.map(async (mind) => {
          while (mine === run && next < total) {
            // a match of your own comes first
            if (useApp.getState().screen === 'battle') await new Promise((done) => setTimeout(done, 1500));
            else {
              await job(mind, next++);
              if (mine !== run) return;
              set({ running: { what, done: get().running!.done + 1, total } });
              if (get().running!.done % 20 === 0) keep();
            }
          }
        }),
      );
    } catch {
      if (mine !== run) return; // stopped
    }
    if (mine !== run) return;
    close();
    after?.();
    set({ running: null });
    keep();
  };

  return {
    ...saved(),
    running: null,
    test: (ctx, card) => {
      const key = abilityKey(card, ctx.lib);
      const bare: CardDef = { ...card, ability: null, extra: undefined };
      const first = get().tests[key]?.n ?? 0; // new pairs each time, never the same match twice
      const lean = { lib: ctx.lib, rules: ctx.rules };
      void spread(key, TEST_PAIRS, async (mind, i) => {
        const result = await mind.ask<number>({ kind: 'mirror', ctx: lean, a: card, b: bare, pair: 100_000 + first + i });
        const king = card.type === 'king';
        const t = get().tests[key] ?? { n: 0, sum: 0, squares: 0, king, share: king ? 1 : delivered(BASE.dear, card.cost) };
        set({ tests: { ...get().tests, [key]: { ...t, n: t.n + 1, sum: t.sum + result, squares: t.squares + result * result } } });
      });
    },
    more: (ctx) => {
      const lean = { lib: ctx.lib, rules: ctx.rules };
      const start = 10_000_000 + Math.floor(Math.random() * 1e9);
      const learn = () => {
        const { field } = get();
        if (field.length) set({ theta: fit(field.map(([seed]) => row(seed, BASE.dear)), field.map(([, y]) => y), BASE).theta });
      };
      void spread('field', MORE_MATCHES, async (mind, i) => {
        const result = await mind.ask<number>({ kind: 'field', ctx: lean, seed: start + i });
        set({ field: [...get().field, [start + i, result]] });
      }, learn);
    },
    stop: () => {
      close();
      const { field } = get();
      if (get().running?.what === 'field' && field.length) set({ theta: fit(field.map(([seed]) => row(seed, BASE.dear)), field.map(([, y]) => y), BASE).theta });
      set({ running: null });
      keep();
    },
    forget: () => {
      close();
      localStorage.removeItem(SAVED);
      set({ ...empty(), running: null });
    },
  };
});

/** The measurements to judge cards by, and what this device has tested for itself. */
export function useMeasures(): { measures: Measures; own: Record<string, Measured> } {
  const theta = useValues((s) => s.theta);
  const tests = useValues((s) => s.tests);
  const extra = useValues((s) => s.field.length);
  return useMemo(() => {
    const measures: Measures = theta ? { ...BASE, theta, matches: BASE.matches + extra } : BASE;
    const own: Record<string, Measured> = {};
    for (const [key, t] of Object.entries(tests)) {
      if (t.n < 2) continue;
      const mean = t.sum / t.n;
      const error = Math.sqrt(Math.max(0, t.squares / t.n - mean * mean) / (t.n - 1));
      own[key] = measured(mean, error, t.n * 2, (t.king ? BASE.kappaKing : BASE.kappa) * t.share);
    }
    return { measures, own };
  }, [theta, tests, extra]);
}
