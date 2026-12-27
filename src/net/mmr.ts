/**
 * MMR and ranks, modelled on Rocket League's competitive system. Psyonix has not published theirs, so
 * this follows what is publicly known of it: every player has a hidden skill (mu) and a doubt about it
 * (sigma), updated as in TrueSkill; the MMR shown is 20 × mu + 100; everyone starts at 600; the doubt
 * shrinks with play, so early matches move the number a lot and later ones about 10 between equals.
 * Rank thresholds are the 1v1 ones players have measured in the game.
 */
import type { Style } from '../engine/ai';

export interface Skill {
  mu: number;
  sigma: number;
}

export const START: Skill = { mu: 25, sigma: 25 / 3 };
export const PLACEMENTS = 10; // matches before a rank is shown
export const BOT_WAIT_MS = 10_000; // a search this long is given a computer opponent
export const BOT_SHARE = 0.5; // which counts for half

const SETTLED = 2.5; // the doubt never falls below this
const BETA = 6.6; // chosen so that two settled equals move 10 MMR
const DRIFT = 25 / 300; // skill can always change a little

export const mmrOf = (mu: number) => Math.max(0, Math.round(mu * 20 + 100));

/** How much of the bell curve lies below x (Abramowitz and Stegun's approximation). */
function below(x: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const tail = (Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI)) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - tail : tail;
}

/** A player's skill after a match. `share` scales what the match counts for. */
export function rate(me: Skill, foe: Skill, won: boolean, share = 1): Skill {
  const mine = me.sigma ** 2 + DRIFT ** 2;
  const spread = Math.sqrt(2 * BETA ** 2 + mine + foe.sigma ** 2);
  const lead = ((won ? me.mu - foe.mu : foe.mu - me.mu)) / spread; // the winner's, going in
  const chance = below(lead);
  const surprise = chance > 1e-9 ? Math.exp((-lead * lead) / 2) / Math.sqrt(2 * Math.PI) / chance : -lead;
  const step = (mine / spread) * surprise;
  const learnt = (mine / spread ** 2) * surprise * (surprise + lead);
  return {
    mu: me.mu + (won ? step : -step) * share,
    sigma: Math.max(SETTLED, Math.sqrt(mine * Math.max(0.01, 1 - learnt * share))),
  };
}

// name, the lowest MMR that holds it, colour
const RANKS: [string, number, string][] = [
  ['Bronze I', 0, '#a9703f'],
  ['Bronze II', 155, '#a9703f'],
  ['Bronze III', 215, '#a9703f'],
  ['Silver I', 275, '#8c96a6'],
  ['Silver II', 335, '#8c96a6'],
  ['Silver III', 395, '#8c96a6'],
  ['Gold I', 455, '#c79a22'],
  ['Gold II', 515, '#c79a22'],
  ['Gold III', 575, '#c79a22'],
  ['Platinum I', 635, '#2f9fb8'],
  ['Platinum II', 695, '#2f9fb8'],
  ['Platinum III', 755, '#2f9fb8'],
  ['Diamond I', 815, '#2f6bff'],
  ['Diamond II', 875, '#2f6bff'],
  ['Diamond III', 935, '#2f6bff'],
  ['Champion I', 995, '#8b45d6'],
  ['Champion II', 1055, '#8b45d6'],
  ['Champion III', 1115, '#8b45d6'],
  ['Grand Champion I', 1175, '#d0445c'],
  ['Grand Champion II', 1235, '#d0445c'],
  ['Grand Champion III', 1295, '#d0445c'],
  ['Legend', 1355, '#b0489c'],
];

export interface League {
  id: string; // 'grand-champion'
  name: string;
  color: string;
}

export const LEAGUES: League[] = RANKS.reduce<League[]>((list, [rank, , color]) => {
  const name = rank.replace(/ I+$/, '');
  return list.some((l) => l.name === name) ? list : [...list, { id: name.toLowerCase().replace(' ', '-'), name, color }];
}, []);

export const leagueOf = (mmr: number): League => LEAGUES.find((l) => l.name === rankOf(mmr).name.replace(/ I+$/, ''))!;

export interface Rank {
  name: string;
  division: string; // I to IV, empty at the very top
  color: string;
}

export function rankOf(mmr: number): Rank {
  let i = RANKS.length - 1;
  while (i > 0 && mmr < RANKS[i][1]) i--;
  const [name, from, color] = RANKS[i];
  const to = RANKS[i + 1]?.[1];
  if (to === undefined) return { name, division: '', color };
  // four divisions of equal width
  const division = ['I', 'II', 'III', 'IV'][Math.min(3, Math.max(0, Math.floor(((mmr - from) / (to - from)) * 4)))];
  return { name, division, color };
}

/** How a computer opponent of this MMR plays: loosely at the bottom, looking ahead near the top. */
export function botStyle(mmr: number): Style {
  return {
    careless: mmr < 455,
    noise: Math.min(18, Math.max(0, ((815 - mmr) / 815) * 18)),
    deep: mmr >= 935,
  };
}

const BOT_NAMES = ['Aldric', 'Brenna', 'Cassian', 'Delia', 'Edric', 'Fiora', 'Gareth', 'Hilde', 'Isolde', 'Joran', 'Kestrel', 'Lysa', 'Magnus', 'Nerys', 'Orsin', 'Perrin', 'Rhoda', 'Stellan', 'Thea', 'Ulric'];
/** Player names cannot hold a space, so nobody can pass for a bot or a bot for a person. */
export const botName = (rand: number) => `Bot ${BOT_NAMES[Math.floor(rand * BOT_NAMES.length)]}`;
