/**
 * The same game seen from the other chair. Everything in the UI assumes you are side 0 at the bottom of
 * the board, so the second player of an online match plays on a mirrored copy.
 */
import type { Action, GameEvent, GameState, Rules, Side } from './types';

const other = (s: Side): Side => (s === 0 ? 1 : 0);

export function mirrorState(rules: Rules, s: GameState): GameState {
  return {
    ...s,
    active: other(s.active),
    first: other(s.first),
    winner: s.winner === null ? null : other(s.winner),
    players: [s.players[1], s.players[0]],
    pending: s.pending && { ...s.pending, side: other(s.pending.side) },
    units: s.units.map((u) => ({ ...u, owner: other(u.owner), y: rules.height - 1 - u.y })),
    obstacles: s.obstacles.map((o) => ({ ...o, y: rules.height - o.y - o.h })),
  };
}

export function mirrorAction(rules: Rules, a: Action): Action {
  const flip = (y: number) => rules.height - 1 - y;
  if (a.type === 'summon' || a.type === 'move' || a.type === 'throw') return { ...a, y: flip(a.y) };
  if (a.type === 'ability' && a.y !== undefined) return { ...a, y: flip(a.y) };
  return a;
}

export function mirrorEvent(rules: Rules, e: GameEvent): GameEvent {
  const flip = (y: number) => rules.height - 1 - y;
  switch (e.type) {
    case 'summon':
      return { ...e, side: other(e.side), y: flip(e.y) };
    case 'move':
      return { ...e, path: e.path.map(([x, y]) => [x, flip(y)]) };
    case 'turnStart':
    case 'coins':
    case 'draw':
    case 'item':
    case 'death':
    case 'win':
      return { ...e, side: other(e.side) };
    default:
      return e;
  }
}
