/**
 * The ranked season: what each one leaves behind. At a new season MMR is pulled part of the way back to
 * the start and the placement matches come round again, and whoever won enough in the old one is given
 * its card back and title, in the colour of the best league they reached. Neither can be had any other
 * way, except from another player.
 */
import { LEAGUES, PLACEMENTS, START, leagueOf, type League, type Skill } from './mmr';

export const REWARD_WINS = 10; // ranked wins in a season that earn its rewards
export const RESET_KEEPS = 0.8; // how much of a lead or deficit over the start survives
export const RESET_DOUBT = 4.5; // a little unsure again, so the placements move further
export const PRICE_MAX = 100_000; // the most anyone can ask, in Crowns

export interface SeasonRecord {
  season: number;
  games: number;
  wins: number; // of matches that got going
  peak: number; // the best MMR held once placed, 0 before
}

export const after = (r: SeasonRecord, won: boolean, mmr: number): SeasonRecord => {
  const games = r.games + 1;
  return { ...r, games, wins: r.wins + (won ? 1 : 0), peak: games >= PLACEMENTS ? Math.max(r.peak, mmr) : r.peak };
};

export const softReset = (s: Skill): Skill => ({ mu: START.mu + (s.mu - START.mu) * RESET_KEEPS, sigma: Math.max(s.sigma, RESET_DOUBT) });

export type ItemKind = 'back' | 'title';

/** One thing a player holds. `key` names the season and league, as in `s1-gold`. */
export interface Item {
  id: number;
  kind: ItemKind;
  key: string;
  price: number | null; // what its owner asks, when it is up for sale
}

export interface Listing extends Item {
  price: number;
  seller: string;
}

export const rewardKey = (season: number, league: League) => `s${season}-${league.id}`;

export function readKey(key: string | undefined): { season: number; league: League } | null {
  const found = /^s(\d+)-([a-z-]+)$/.exec(key ?? '');
  const league = found && LEAGUES.find((l) => l.id === found[2]);
  return found && league ? { season: Number(found[1]), league } : null;
}

export const titleText = (key: string) => {
  const t = readKey(key);
  return t ? `S${t.season} ${t.league.name}` : '';
};

/** What a finished season's record is worth, if anything. */
export const earned = (r: SeasonRecord) => (r.wins >= REWARD_WINS ? rewardKey(r.season, leagueOf(r.peak)) : null);
