/**
 * The cards and rules the owner has changed in the Workbench, as the server keeps them for everyone.
 * A match keeps the ones it began with, whatever is changed later.
 */
import { DEFAULT_LIBRARY } from '../data/cards';
import { DEFAULT_RULES } from '../engine/rules';
import type { CardDef, Ctx, Rules } from '../engine/types';
import { upgrade } from '../store/migrate';

/** The tutorial's lines as the owner rewrote them, by the line they replace. */
export type Lines = Record<string, { en?: string; es?: string }>;

export interface Custom {
  v: number; // the shape they were saved in (DATA_VERSION)
  cards: Record<string, CardDef>; // only the ones that differ from the game's own, and new ones
  rules: Partial<Rules>; // only what differs
  lines?: Lines;
}

// the order things were written in is no difference
const sorted = (_: string, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x);
const same = (a: unknown, b: unknown) => JSON.stringify(a, sorted) === JSON.stringify(b, sorted);

/** What is different from the game as it comes: all that needs sharing, so later changes to the rest still arrive. */
export function changes(v: number, edits: Record<string, CardDef>, rules: Rules, lines: Lines = {}): Custom {
  return {
    v,
    cards: Object.fromEntries(Object.entries(edits).filter(([id, c]) => !same(c, DEFAULT_LIBRARY[id]))),
    rules: Object.fromEntries(Object.entries(rules).filter(([k, x]) => !same(x, DEFAULT_RULES[k as keyof Rules]))) as Partial<Rules>,
    ...(Object.keys(lines).length > 0 && { lines }),
  };
}

/** Shared changes made current, as whole cards and rules. */
export function current(custom?: Custom | null) {
  const old = upgrade(custom?.v ?? 0, custom?.cards ?? {}, custom ? { ...DEFAULT_RULES, ...custom.rules } : DEFAULT_RULES);
  return { edits: old.cards, rules: old.rules ?? DEFAULT_RULES, lines: custom?.lines ?? {} };
}

export function ctxWith(custom?: Custom | null): Ctx {
  if (!custom) return { lib: DEFAULT_LIBRARY, rules: DEFAULT_RULES };
  const { edits, rules } = current(custom);
  return { lib: { ...DEFAULT_LIBRARY, ...edits }, rules };
}
