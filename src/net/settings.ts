/**
 * What the one admin may change for everybody: the board, how much of it is blocked, and what each
 * season level pays. The server keeps it; the game keeps a copy for when it is offline.
 */
import { WEIGHT_NAMES } from '../data/botWeights';
import type { Ctx } from '../engine/types';

export interface Board {
  width: number;
  height: number;
  obstacles: number; // percent of the tiles with rocks on them, two rocks at most
}

/** How the island looks: the green one, or all white. */
export type MapStyle = 'classic' | 'white';

export interface Reward {
  level: number;
  crowns: number;
}

export interface GameConfig extends Board {
  map: MapStyle;
  rewards: Reward[];
  fx: Record<string, string>; // the effect each moment of a match plays, where it isn't the usual one
  bot: Record<string, number>; // what training has changed about the computer's priorities
}

export const MAX_LEVEL = 50;
export const LIMITS = { width: [3, 16], height: [3, 16], obstacles: [0, 30], crowns: [0, 1000] } as const;

export const DEFAULT_CONFIG: GameConfig = {
  width: 4,
  height: 5,
  obstacles: 12,
  map: 'classic',
  fx: {},
  bot: {},
  rewards: [
    { level: 2, crowns: 2 },
    { level: 5, crowns: 3 },
    { level: 10, crowns: 5 },
    ...[15, 20, 25, 30, 35, 40, 45, 50].map((level) => ({ level, crowns: 5 })),
  ],
};

/** Whatever arrives, make a config that can be played: numbers in range, one reward per level. */
export function cleanConfig(raw: unknown): GameConfig {
  const c = (raw ?? {}) as Partial<GameConfig>;
  const num = (v: unknown, [min, max]: readonly [number, number], fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
  const byLevel = new Map<number, number>();
  if (Array.isArray(c.rewards))
    for (const r of c.rewards.slice(0, MAX_LEVEL)) {
      const level = Math.round(Number(r?.level));
      if (level >= 2 && level <= MAX_LEVEL) byLevel.set(level, num(r.crowns, LIMITS.crowns, 0));
    }
  return {
    width: num(c.width, LIMITS.width, DEFAULT_CONFIG.width),
    height: num(c.height, LIMITS.height, DEFAULT_CONFIG.height),
    obstacles: num(c.obstacles, LIMITS.obstacles, DEFAULT_CONFIG.obstacles),
    map: c.map === 'white' ? 'white' : 'classic',
    fx: Object.fromEntries(
      Object.entries(c.fx ?? {})
        .filter(([k, v]) => /^[A-Za-z0-9:_-]{1,48}$/.test(k) && typeof v === 'string' && /^[A-Za-z0-9_]{1,60}$/.test(v))
        .slice(0, 120),
    ),
    bot: Object.fromEntries(Object.entries(c.bot ?? {}).filter(([k, v]) => (WEIGHT_NAMES as string[]).includes(k) && typeof v === 'number' && v >= 0 && v <= 500)),
    rewards: Array.isArray(c.rewards) ? [...byLevel].sort((a, b) => a[0] - b[0]).map(([level, crowns]) => ({ level, crowns })) : DEFAULT_CONFIG.rewards,
  };
}

/** The rules of play on a particular board. */
export const onBoard = (ctx: Ctx, board: Board): Ctx => ({ ...ctx, rules: { ...ctx.rules, width: board.width, height: board.height, obstacles: board.obstacles } });
