import { describe, expect, it } from 'vitest';
import { apply, newGame } from '../src/engine/game';
import { DEFAULT_RULES } from '../src/engine/rules';
import type { Ctx, GameState } from '../src/engine/types';
import { PRACTICE } from './practice';

const deck = { kingId: 'dereo', cards: ['shu', 'mako', 'keidos', 'staccata', 'dorme', 'eva', 'fey', 'lium', 'wuzu', 'nara', 'marin', 'umiro', 'lumea', 'veyl', 'sinie'] };

const start = (quietTurns: number) => {
  const ctx: Ctx = { lib: PRACTICE, rules: { ...DEFAULT_RULES, quietTurns, critChance: 0, parryChance: 0, variance: 0 } };
  let s = newGame(ctx, [deck, deck], 7, 0).state;
  s = apply(ctx, s, { type: 'placeKing', x: 0 }).state;
  s = apply(ctx, s, { type: 'placeKing', x: 3 }).state;
  return { ctx, s };
};
const pass = (ctx: Ctx, s: GameState, n: number) => {
  for (let i = 0; i < n; i++) s = apply(ctx, s, { type: 'endTurn' }).state;
  return s;
};

describe('a match where nobody gets hurt', () => {
  it('is drawn after that many turns, and not before', () => {
    const { ctx, s } = start(6);
    expect(pass(ctx, s, 5).phase).toBe('play');
    const over = pass(ctx, s, 6);
    expect([over.phase, over.winner, over.quiet]).toEqual(['over', null, 6]);
  });
  it('starts counting again after any damage', () => {
    const { ctx, s } = start(6);
    const late = pass(ctx, s, 4);
    late.hurtTurn = late.turn; // somebody was hit this turn
    expect(pass(ctx, late, 6).phase).toBe('play');
    expect(pass(ctx, late, 7).phase).toBe('over');
  });
  it('can be switched off', () => {
    const { ctx, s } = start(0);
    expect(pass(ctx, s, 60).phase).toBe('play');
  });
});
