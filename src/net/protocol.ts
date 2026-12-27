/**
 * What the game and its server say to each other. A match is a seed, two decks and the list of actions:
 * the rules engine is deterministic, so both ends arrive at the same board.
 */
import { DEFAULT_LIBRARY } from '../data/cards';
import { DEFAULT_RULES } from '../engine/rules';
import type { Action, Ctx, Side } from '../engine/types';

/** Online matches are always played with the published cards, never with Workshop edits. */
export const ONLINE_CTX: Ctx = { lib: DEFAULT_LIBRARY, rules: DEFAULT_RULES };

/** Changes whenever a card or rule does, so two different builds never play each other. */
export const CARDS_VERSION = (() => {
  let h = 2166136261;
  for (const ch of JSON.stringify(ONLINE_CTX)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0).toString(36);
})();

export interface Deck {
  kingId: string;
  cards: string[];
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
  rating: number;
  wins: number;
  losses: number;
  linked?: Provider[]; // other ways this player can sign in
  avatar?: string; // a card id
}

export interface LiveMatch {
  id: string;
  names: [string, string];
  ratings: [number, number];
  avatars?: [string, string];
  turn: number;
  watchers: number;
}

export interface MatchSetup {
  match: string;
  seed: number;
  decks: [Deck, Deck];
  names: [string, string];
  ratings: [number, number];
  avatars?: [string, string]; // card ids, empty when never chosen
  actions: Action[]; // empty for a new match, the story so far when joining late
}

export type OverReason = 'king' | 'resign' | 'left' | 'timeout';

export type ClientMessage =
  | { t: 'hello'; token: string | null }
  | { t: 'queue'; deck: Deck; version: string }
  | { t: 'unqueue' }
  | { t: 'avatar'; card: string }
  | { t: 'action'; match: string; n: number; action: Action }
  | { t: 'resign'; match: string }
  | { t: 'list' }
  | { t: 'watch'; match: string }
  | { t: 'leave' }; // stop watching, or stop listening for the list

export type ServerMessage =
  | { t: 'welcome'; me: Account | null }
  | { t: 'queued' }
  | ({ t: 'start'; side: Side } & MatchSetup)
  | ({ t: 'watching' } & MatchSetup)
  | { t: 'action'; match: string; n: number; action: Action }
  | { t: 'resync'; match: string; actions: Action[] }
  | { t: 'over'; match: string; winner: Side; reason: OverReason; ratings: [number, number] }
  | { t: 'matches'; list: LiveMatch[] }
  | { t: 'error'; code: 'version' | 'deck' | 'signin' | 'gone'; message: string };
