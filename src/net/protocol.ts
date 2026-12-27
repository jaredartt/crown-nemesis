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

/** Online matches are always played with the published cards, never with Workshop edits. */
export const ONLINE_CTX: Ctx = { lib: DEFAULT_LIBRARY, rules: DEFAULT_RULES };

const PROTOCOL = 5; // raise when the messages below change shape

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
  wins: number;
  losses: number;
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
  bot?: Side; // the chair a computer sits in
  chat?: ChatLine[]; // said so far, when joining late
  avatars?: [string, string]; // card ids, empty when never chosen
  titles?: [string, string]; // season titles worn, empty when none
  actions: Action[]; // empty for a new match, the story so far when joining late
}

export type OverReason = 'king' | 'resign' | 'left' | 'timeout';

export const CHAT_MAX = 140; // characters in one message

export interface ChatLine {
  from: string;
  text: string;
  side?: Side; // the chair of a player; absent for spectators
}

export type ClientMessage =
  | { t: 'hello'; token: string | null }
  | { t: 'queue'; deck: Deck; version: string }
  | { t: 'unqueue' }
  | { t: 'avatar'; card: string }
  | { t: 'buy'; back: string }
  | { t: 'market' } // what players have up for sale
  | { t: 'sell'; item: number; price: number | null } // your own; null takes it down again
  | { t: 'take'; item: number; price: number } // buy it at the price you saw
  | { t: 'wear'; title: string } // empty for none
  | { t: 'action'; match: string; n: number; action: Action }
  | { t: 'resign'; match: string }
  | { t: 'chat'; match: string; text: string }
  | { t: 'config'; config: GameConfig } // the admin only
  | { t: 'list' }
  | { t: 'watch'; match: string }
  | { t: 'leave' }; // stop watching, leave a finished match's chat, or stop listening for the list

export type ServerMessage =
  | { t: 'welcome'; me: Account | null; config: GameConfig }
  | { t: 'config'; config: GameConfig }
  | { t: 'queued' }
  | { t: 'market'; list: Listing[] }
  | ({ t: 'start'; side: Side } & MatchSetup)
  | ({ t: 'watching' } & MatchSetup)
  | { t: 'action'; match: string; n: number; action: Action }
  | { t: 'resync'; match: string; actions: Action[] }
  | { t: 'over'; match: string; winner: Side; reason: OverReason; mmr: [number, number]; gain?: Gain } // gain: yours, if you played
  | { t: 'chat'; match: string; line: ChatLine }
  | { t: 'matches'; list: LiveMatch[] }
  | { t: 'error'; code: 'version' | 'deck' | 'signin' | 'gone' | 'market'; message: string };
