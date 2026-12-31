/** Friends, challenges and match recordings, as the server and the game both see them. */
import { mirrorAction, mirrorEvent, mirrorState } from '../engine/mirror';
import type { Action, CardDef, GameEvent, GameState, PlayerState, Rules, Side } from '../engine/types';
import type { Board } from './settings';
import type { OverReason } from './protocol';

export const MATCHES_LISTED = 10; // the latest of a player's matches, on their profile; every recording is kept
export const CHALLENGE_MS = 60_000; // how long a challenge waits for an answer

export type Relation = 'self' | 'friend' | 'incoming' | 'outgoing' | 'blocked' | 'none';
export type Presence = 'offline' | 'online' | 'playing';

export interface PlayerCard {
  name: string;
  avatar: string; // a card id, empty when never chosen
  title: string;
  mmr: number;
  presence: Presence;
  match?: string; // the one being played, to watch it
}

/** One line of the leaderboard. */
export interface Standing {
  name: string;
  avatar: string; // a card id, empty when never chosen
  mmr: number;
  placed: boolean; // the placement matches of this season are done
}

/** Best first; whoever is still in placements comes after everyone who has a rank. */
export const byStanding = (a: Standing, b: Standing) => Number(b.placed) - Number(a.placed) || b.mmr - a.mmr || a.name.localeCompare(b.name);

export interface Social {
  friends: PlayerCard[];
  incoming: PlayerCard[]; // asking to be your friend
  outgoing: PlayerCard[]; // waiting for their answer
  blocked: string[];
  challenges: PlayerCard[]; // waiting for your answer
  challenging: string; // who you are waiting on, empty for nobody
}

/** One line of a player's history. Sides are as the match was played. */
export interface ReplayMeta {
  id: string;
  at: number;
  names: [string, string];
  avatars: [string, string];
  mmr: [number, number]; // as the match began
  winner: Side | null; // null for a draw
  reason: OverReason;
  turns: number;
  bot?: Side;
  friendly?: boolean;
  casual?: boolean;
  side?: Side; // the chair of the player whose list this is
}

export interface Profile extends PlayerCard {
  wins: number;
  losses: number;
  bio: string;
  won: number;
  lost: number;
  streak: number;
  relation: Relation;
  matches: ReplayMeta[]; // newest first
}

/** One action of a match, what it caused, and the board afterwards. */
export interface Frame {
  action: Action;
  events: GameEvent[];
  state: GameState;
}

/**
 * A recorded match. It holds what happened, not what to work out: playing it back calculates nothing, so it
 * shows the same match whatever has changed in the rules or the cards since. The cards are the ones used then.
 */
export interface Replay extends ReplayMeta {
  v: 1;
  titles: [string, string];
  seed: number; // only for the scenery
  board: Board;
  backs: [string, string];
  cards: Record<string, CardDef>;
  rules: Rules;
  start: GameState;
  frames: Frame[];
}

/** A board as it is written into a recording: what is in the draw piles is nobody's business and takes the most
 *  room, but how many are left is on the screen, so the blanks are kept. */
export const recorded = (s: GameState): GameState => {
  const blank = (p: PlayerState): PlayerState => ({ ...p, deck: p.deck.map(() => ({ id: '', w: 0 })) });
  return { ...s, players: [blank(s.players[0]), blank(s.players[1])] };
};

/**
 * A position is the number of actions played, from 0 to `frames.length`. These are the ones the back and
 * forward buttons stop at: the opening, the start of every turn, and the end.
 */
export function turnStops(replay: Pick<Replay, 'frames'>): number[] {
  const stops = replay.frames.flatMap((f, i) => (f.events.some((e) => e.type === 'turnStart') ? [i + 1] : []));
  return [...new Set([0, ...stops, replay.frames.length])];
}

export const stateAt = (replay: Replay, at: number) => (at <= 0 ? replay.start : replay.frames[Math.min(at, replay.frames.length) - 1].state);

/** The same recording watched from the second player's chair: they sit at the bottom. */
export function flipReplay(r: Replay): Replay {
  const pair = <T>(p: [T, T]): [T, T] => [p[1], p[0]];
  const other = (s: Side): Side => (s === 0 ? 1 : 0);
  return {
    ...r,
    names: pair(r.names), avatars: pair(r.avatars), titles: pair(r.titles), mmr: pair(r.mmr), backs: pair(r.backs),
    winner: r.winner === null ? null : other(r.winner),
    bot: r.bot === undefined ? undefined : other(r.bot),
    start: mirrorState(r.rules, r.start),
    frames: r.frames.map((f) => ({
      action: mirrorAction(r.rules, f.action),
      events: f.events.map((e) => mirrorEvent(r.rules, e)),
      state: mirrorState(r.rules, f.state),
    })),
  };
}
