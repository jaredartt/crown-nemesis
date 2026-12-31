/**
 * What the game and its server say to each other. A match is a seed, two decks and the list of actions:
 * the rules engine is deterministic, so both ends arrive at the same board.
 */
import { DEFAULT_LIBRARY } from '../data/cards';
import { DEFAULT_RULES } from '../engine/rules';
import type { Action, Ctx, Side } from '../engine/types';
import type { Item, Listing, SeasonRecord } from './ladder';
import type { Gain, Purse } from './season';
import type { Board, GameConfig } from './settings';
import type { PlayerCard, Profile, Relation, Social, Standing } from './social';

import type { Custom } from './custom';
/** The game as it comes, without the owner's shared changes (`custom.ts` adds those). */
export const ONLINE_CTX: Ctx = { lib: DEFAULT_LIBRARY, rules: DEFAULT_RULES };

const PROTOCOL = 12; // raise when the messages below change shape

/** Changes whenever a card, a rule or a message does, so two different builds never play each other. */
export const CARDS_VERSION = (() => {
  let h = 2166136261;
  for (const ch of JSON.stringify([ONLINE_CTX, PROTOCOL])) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0).toString(36);
})();

export interface Deck {
  kingId: string;
  cards: string[];
  back?: string; // the card back shown when its cards are played
}

export function validDeck(ctx: Ctx, d: unknown): d is Deck {
  const deck = d as Deck;
  if (!deck || typeof deck.kingId !== 'string' || !Array.isArray(deck.cards)) return false;
  if (ctx.lib[deck.kingId]?.type !== 'king' || deck.cards.length !== ctx.rules.deckSize) return false;
  if (new Set(deck.cards).size !== deck.cards.length) return false;
  return deck.cards.every((id) => typeof id === 'string' && ctx.lib[id] && ctx.lib[id].type !== 'king' && !ctx.lib[id].token);
}

export type Provider = 'google' | 'discord';

export interface Account {
  name: string;
  mmr: number;
  wins: number; // ranked, for placement and rewards
  losses: number;
  bio?: string;
  won?: number; // against people, and against a computer in Ranked
  lost?: number;
  streak?: number; // wins in a row, counted the same way
  admin?: boolean; // may change the board and the season for everyone
  linked?: Provider[]; // other ways this player can sign in
  avatar?: string; // a card id
  purse: Purse; // season level, Crowns
  backs: string[]; // every card back they hold, bought or won
  record: SeasonRecord; // this season's ranked matches
  items: Item[]; // season rewards, which can be traded
  title?: string; // the one they wear, as in `s1-gold`
}

export interface LiveMatch {
  id: string;
  names: [string, string];
  mmr: [number, number];
  avatars?: [string, string];
  titles?: [string, string];
  turn: number;
  watchers: number;
}

export interface MatchSetup {
  match: string;
  seed: number;
  decks: [Deck, Deck];
  names: [string, string];
  mmr: [number, number];
  board: Board; // as it was when the match began
  custom?: Custom; // the owner's card and rule changes, as they were then
  bot?: Side; // the chair a computer sits in
  friendly?: boolean; // a challenge between friends: nothing at stake
  casual?: boolean; // informal: found like a ranked match, but MMR stays put
  again?: boolean; // a rematch against a computer, which is not offered twice
  chat?: ChatLine[]; // said so far, when joining late
  avatars?: [string, string]; // card ids, empty when never chosen
  titles?: [string, string]; // season titles worn, empty when none
  actions: Action[]; // empty for a new match, the story so far when joining late
}

// limit: the turns ran out; cancelled: a king was never put down
export type OverReason = 'king' | 'resign' | 'left' | 'timeout' | 'draw' | 'limit' | 'cancelled';

export const CHAT_MAX = 140; // characters in one message
export const BIO_MAX = 160;

export interface ChatLine {
  from: string;
  text: string;
  side?: Side; // the chair of a player; absent for spectators
}

/** A tile pointed at (as the server has the board), or none, and how far into that second. */
export interface Look {
  at: number;
  tile: [number, number] | null;
}
export const LOOK_MAX = 12;

export type ClientMessage =
  | { t: 'hello'; token: string | null }
  | { t: 'queue'; deck: Deck; version: string; casual?: boolean }
  | { t: 'unqueue' }
  | { t: 'avatar'; card: string }
  | { t: 'edit'; name: string; bio: string } // your own profile
  | { t: 'buy'; back: string }
  | { t: 'market' } // what players have up for sale
  | { t: 'sell'; item: number; price: number | null } // your own; null takes it down again
  | { t: 'take'; item: number; price: number } // buy it at the price you saw
  | { t: 'wear'; title: string } // empty for none
  | { t: 'action'; match: string; n: number; action: Action }
  | { t: 'resign'; match: string }
  | { t: 'idle'; match: string } // your time to put your king down ran out
  | { t: 'draw'; match: string; accept: boolean } // offer one, or answer theirs
  | { t: 'rematch'; match: string; deck: Deck; version: string } // the same two again, from the result screen
  | { t: 'chat'; match: string; text: string }
  | { t: 'look'; match: string; trail: Look[] } // where you pointed over the last second
  | { t: 'config'; config: GameConfig } // the admin only
  | { t: 'list' }
  | { t: 'watch'; match: string }
  | { t: 'open'; match: string; deck?: Deck; version: string } // a match link; with a deck, to play
  | { t: 'leave' } // stop watching, leave a finished match's chat, or stop listening for the list
  | { t: 'social' } // friends and requests, as they stand now
  | { t: 'ladder' } // everyone, for the leaderboard; no account needed
  | { t: 'find'; q: string }
  | { t: 'profile'; name: string }
  | { t: 'friend'; name: string } // ask, or accept their asking
  | { t: 'unfriend'; name: string } // also turns down or takes back a request
  | { t: 'block'; name: string }
  | { t: 'unblock'; name: string }
  | { t: 'challenge'; name: string; deck: Deck; version: string }
  | { t: 'unchallenge' }
  | { t: 'accept'; name: string; deck: Deck; version: string }
  | { t: 'decline'; name: string };

export type ServerMessage =
  | { t: 'welcome'; me: Account | null; config: GameConfig }
  | { t: 'config'; config: GameConfig }
  | { t: 'cards' } // the cards everyone plays with have changed
  | { t: 'queued'; invite?: string; posted?: boolean } // informal: the match it will be, and whether Discord was told
  | { t: 'invite'; match: string; name: string } // somebody is waiting on that link
  | { t: 'edited'; error: string } // empty when your profile was saved
  | { t: 'market'; list: Listing[] }
  | ({ t: 'start'; side: Side } & MatchSetup)
  | ({ t: 'watching' } & MatchSetup)
  | { t: 'action'; match: string; n: number; action: Action }
  | { t: 'resync'; match: string; actions: Action[] }
  | { t: 'draw'; match: string; state: 'offered' | 'declined' }
  | { t: 'over'; match: string; winner: Side | null; reason: OverReason; mmr: [number, number]; gain?: Gain } // gain: yours, if you played
  | { t: 'chat'; match: string; line: ChatLine }
  | { t: 'look'; match: string; side: Side; trail: Look[] }
  | { t: 'rematch'; match: string; state: 'offered' | 'gone' } // your rival wants another, or has left
  | { t: 'matches'; list: LiveMatch[] }
  | ({ t: 'social' } & Social)
  | { t: 'ladder'; list: Standing[] }
  | { t: 'found'; q: string; list: (PlayerCard & { relation: Relation })[] }
  | { t: 'profile'; profile: Profile }
  | { t: 'notice'; message: string } // something about friends or challenges worth saying
  | { t: 'error'; code: 'version' | 'deck' | 'signin' | 'gone' | 'market'; message: string };
