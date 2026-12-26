/**
 * Stormbound's draw system, as documented by the community (stormbound-kitty.com/drawing-mechanics):
 * the deck is shuffled and weighted (first card 1, each next = previous * 1.6 + 100), draws are
 * weighted-random, every play re-weights the cards still in the deck by the same formula, and a
 * card that goes back into the deck starts again at weight 1.
 */
import type { DeckEntry, GameState, PlayerState } from './types';

export function random(state: GameState): number {
  state.seed = (state.seed + 0x6d2b79f5) | 0;
  let t = state.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const grow = (w: number) => Math.min(w * 1.6 + 100, 1e15);

export function buildDeck(state: GameState, ids: string[]): DeckEntry[] {
  const order = [...ids];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random(state) * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  let w = 1;
  return order.map((id, i) => {
    if (i > 0) w = grow(w);
    return { id, w };
  });
}

/** Chance of each deck card being the next draw. */
export function drawOdds(player: PlayerState): Record<string, number> {
  const total = player.deck.reduce((s, c) => s + c.w, 0);
  return Object.fromEntries(player.deck.map((c) => [c.id, c.w / total]));
}

export function drawOne(state: GameState, player: PlayerState): string | null {
  if (!player.deck.length) return null;
  const total = player.deck.reduce((s, c) => s + c.w, 0);
  let roll = random(state) * total;
  let index = player.deck.length - 1;
  for (let i = 0; i < player.deck.length; i++) {
    roll -= player.deck[i].w;
    if (roll < 0) {
      index = i;
      break;
    }
  }
  const [card] = player.deck.splice(index, 1);
  player.hand.push(card.id);
  return card.id;
}

export function reweigh(player: PlayerState) {
  for (const card of player.deck) card.w = grow(card.w);
}

export function returnToDeck(player: PlayerState, id: string) {
  if (!player.deck.some((c) => c.id === id) && !player.hand.includes(id)) player.deck.push({ id, w: 1 });
}
