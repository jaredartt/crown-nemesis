/**
 * Card values on this device: what came with the game (data/worth.json), sharpened by matches played
 * here. Testing an ability and playing more field matches both run in background threads, and wait
 * while you are in a match of your own.
 */
import { useMemo } from 'react';
import { create } from 'zustand';
import shipped from '../data/worth.json';
import { fit, row } from '../engine/fit';
import { abilitiesOf } from '../engine/query';
import { standIn, statusProbe } from '../engine/standin';
import { abilityKey, delivered, measured, shown, type Matched, type Measured, type Measures } from '../engine/worth';
import type { CardDef, Ctx, StatusDef } from '../engine/types';
import { useApp } from '../store/app';
import { Mind } from './client';

const SAVED = 'crown-nemesis-values';
const BASE = shipped as Measures;
export const TEST_PAIRS = 200; // mirror pairs that measure an ability
export const CHECK_PAIRS = 60; // pairs of the card itself against a plain card of its cost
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
  checks: Record<string, Matched>; // by card id: what a card tested here showed
}

interface Values extends Kept {
  running: { what: string; done: number; total: number; started: number } | null; // a card id, or 'field'
  test: (ctx: Ctx, card: CardDef) => void;
  testStatus: (ctx: Ctx, status: StatusDef) => void;
  more: (ctx: Ctx) => void;
  stop: () => void;
  forget: () => void;
}

const empty = (): Kept => ({ stamp: BASE.stamp, tests: {}, field: [], theta: null, checks: {} });
const saved = (): Kept => {
  try {
    const data = JSON.parse(localStorage.getItem(SAVED) ?? 'null') as Kept | null;
    return data && data.stamp === BASE.stamp ? { ...empty(), ...data } : empty();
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
    const { stamp, tests, field, theta, checks } = get();
    try {
      localStorage.setItem(SAVED, JSON.stringify({ stamp, tests, field, theta, checks }));
    } catch {
      /* storage full: the figures stay until the page is closed */
    }
  };

  /** Shares `total` jobs out between the threads, then calls `after`. */
  const spread = async (what: string, total: number, job: (mind: Mind, i: number) => Promise<void>, after?: () => void) => {
    close();
    const mine = run;
    minds = Array.from({ length: Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 2)) }, () => new Mind());
    set({ running: { what, done: 0, total, started: Date.now() } });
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
              set({ running: { ...get().running!, done: get().running!.done + 1 } });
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
      const king = card.type === 'king';
      const bare: CardDef = { ...card, ability: null, extra: undefined };
      const pairs = abilityPairs(card, ctx.lib, get().tests);
      const first = get().tests[key]?.n ?? 0; // new pairs each time, never the same match twice
      const lean = { lib: ctx.lib, rules: ctx.rules };
      const plain = standIn(BASE, card, ctx.lib);
      let won = 0;
      void spread(
        card.id,
        pairs + CHECK_PAIRS,
        async (mind, i) => {
          if (i >= pairs) {
            const result = await mind.ask<number>({ kind: 'mirror', ctx: lean, a: card, b: plain, pair: i - pairs });
            won += result;
            return;
          }
          const result = await mind.ask<number>({ kind: 'mirror', ctx: lean, a: card, b: bare, pair: 100_000 + first + i });
          const t = get().tests[key] ?? { n: 0, sum: 0, squares: 0, king, share: king ? 1 : delivered(BASE.dear, card.cost) };
          set({ tests: { ...get().tests, [key]: { ...t, n: t.n + 1, sum: t.sum + result, squares: t.squares + result * result } } });
        },
        () => set({ checks: { ...get().checks, [card.id]: shown(BASE, card, plain, ctx.lib, won / CHECK_PAIRS, CHECK_PAIRS * 2, ownFrom(get().tests)) } }),
      );
    },
    testStatus: (ctx, status) => {
      const key = statusKey(status);
      const [a, b] = statusProbe(status.id);
      const first = get().tests[key]?.n ?? 0; // each press adds new pairs to what is there
      const lean = { lib: ctx.lib, rules: ctx.rules };
      void spread(status.id, TEST_PAIRS, async (mind, i) => {
        const result = await mind.ask<number>({ kind: 'mirror', ctx: lean, a, b, pair: 200_000 + first + i });
        const t = get().tests[key] ?? { n: 0, sum: 0, squares: 0, king: false, share: delivered(BASE.dear, a.cost) };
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

/** What a status does, without its looks: change that and it has to be measured again. */
export const statusKey = ({ name: _n, icon: _i, color: _c, vfx: _v, ...does }: StatusDef) => `status:${JSON.stringify(does)}`;

/** Mirror pairs an ability still needs before its card can be checked: none if it has been measured. */
export const abilityPairs = (card: CardDef, lib: Ctx['lib'], tests: Kept['tests']): number => {
  const key = abilityKey(card, lib);
  return !abilitiesOf(card).length || BASE.abilities[key] || (tests[key]?.n ?? 0) >= TEST_PAIRS ? 0 : TEST_PAIRS;
};

function ownFrom(tests: Kept['tests']): Record<string, Measured> {
  const own: Record<string, Measured> = {};
  for (const [key, t] of Object.entries(tests)) {
    if (t.n < 2) continue;
    const mean = t.sum / t.n;
    const error = Math.sqrt(Math.max(0, t.squares / t.n - mean * mean) / (t.n - 1));
    own[key] = measured(mean, error, t.n * 2, (t.king ? BASE.kappaKing : BASE.kappa) * t.share);
  }
  return own;
}

/** The measurements to judge cards by, and what this device has tested for itself. */
export function useMeasures(): { measures: Measures; own: Record<string, Measured> } {
  const theta = useValues((s) => s.theta);
  const tests = useValues((s) => s.tests);
  const extra = useValues((s) => s.field.length);
  const checks = useValues((s) => s.checks);
  const statuses = useApp((s) => s.rules.statuses);
  return useMemo(() => {
    const measures: Measures = { ...BASE, matched: { ...BASE.matched, ...checks } };
    if (theta) Object.assign(measures, { theta, matches: BASE.matches + extra });
    const own = ownFrom(tests);
    // a status tested here, just as it now is, stands in for the shipped figure
    const tried = statuses.flatMap((s) => (own[statusKey(s)] ? [[s.id, own[statusKey(s)]] as const] : []));
    if (tried.length) measures.statuses = { ...measures.statuses, ...Object.fromEntries(tried) };
    return { measures, own };
  }, [theta, tests, extra, checks, statuses]);
}
