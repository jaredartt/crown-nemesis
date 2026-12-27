/**
 * The season pass and Crowns. Ranked matches give experience, levels pay Crowns, and every season the
 * level starts again at 1 (Crowns and what they bought are kept). The server does the counting.
 */
import { MAX_LEVEL, type Reward } from './settings';

export const XP_PER_LEVEL = 200;
export const XP_WIN = 100;
export const XP_LOSS = 40;
export const DAILY_CROWNS = 10; // one for each ranked win, up to this many a day

const FIRST = { year: 2026, month: 11 }; // season 1 began in December 2026 (months count from 0)
const MONTHS = 3;

export function seasonOf(now: number): number {
  const d = new Date(now);
  const months = (d.getUTCFullYear() - FIRST.year) * 12 + d.getUTCMonth() - FIRST.month;
  return Math.max(1, Math.floor(months / MONTHS) + 1);
}

/** The moment a season is over. */
export const seasonEnd = (season: number) => Date.UTC(FIRST.year, FIRST.month + season * MONTHS, 1);

export const levelOf = (xp: number) => Math.min(MAX_LEVEL, 1 + Math.floor(xp / XP_PER_LEVEL));

/** What a player carries from match to match. */
export interface Purse {
  season: number;
  xp: number;
  crowns: number;
  day: string; // the day `today` counts
  today: number; // Crowns won from matches that day
}

export interface Gain {
  xp: number;
  crowns: number; // from the win and any levels passed
  level: number; // where it leaves you
  levelUp: boolean;
}

/** The purse as it stands now: a new season or a new day clears what belonged to the old one. */
export function current(p: Purse, now: number): Purse {
  const season = seasonOf(now);
  const day = new Date(now).toISOString().slice(0, 10);
  return { ...p, season, xp: p.season === season ? p.xp : 0, day, today: p.day === day ? p.today : 0 };
}

/** After a ranked match. `played` is false when it was thrown away before it got going. */
export function award(purse: Purse, rewards: Reward[], won: boolean, played: boolean, now: number): { purse: Purse; gain: Gain } {
  const p = current(purse, now);
  const xp = won ? XP_WIN : played ? XP_LOSS : 0;
  const before = levelOf(p.xp);
  const after = levelOf(p.xp + xp);
  const win = won && p.today < DAILY_CROWNS ? 1 : 0;
  const levels = rewards.reduce((n, r) => n + (r.level > before && r.level <= after ? r.crowns : 0), 0);
  return {
    purse: { ...p, xp: p.xp + xp, today: p.today + win, crowns: p.crowns + win + levels },
    gain: { xp, crowns: win + levels, level: after, levelUp: after > before },
  };
}
