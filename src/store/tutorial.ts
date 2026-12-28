/**
 * The training battle: a board set up in advance, a rival that follows a script, and one short line at a
 * time saying what to do. It always uses the published cards, with nothing left to chance.
 */
import { DEFAULT_LIBRARY } from '../data/cards';
import { DEFAULT_RULES, withoutLuck } from '../engine/rules';
import type { Action, Ctx, GameState, Side, Unit } from '../engine/types';

export const TUTORIAL_CTX: Ctx = withoutLuck({ lib: DEFAULT_LIBRARY, rules: { ...DEFAULT_RULES, width: 4, height: 5, obstacles: 0, variance: 0 } });

const ROCK = 90;

export function tutorialStart(): GameState {
  let uid = 1;
  const unit = (cardId: string, owner: Side, x: number, y: number, life = DEFAULT_LIBRARY[cardId].life): Unit => ({
    uid: uid++, cardId, owner, x, y, life, statuses: [], buffs: [], moved: false, acted: false, readyTurn: 0,
  });
  const deck = (ids: string[]) => ids.map((id) => ({ id, w: 1 }));
  return {
    turn: 0,
    active: 0,
    first: 0,
    phase: 'placeKing',
    winner: null,
    players: [
      // one fragment short of Mako until the turn begins
      { coins: 1, hand: ['mako', 'eva', 'shu', 'keidos'], deck: deck(['solenne', 'wuzu', 'fey', 'lium', 'dorme']), cycles: 0, kingId: 'dereo' },
      { coins: 5, hand: ['staccata'], deck: [], cycles: 0, kingId: 'aurelle' },
    ],
    units: [
      unit('aurelle', 1, 1, 0, 30), // already worn down
      unit('cheneus', 1, 1, 1),
      unit('marin', 0, 0, 4),
    ],
    obstacles: [{ uid: ROCK, kind: 'rock', x: 2, y: 4, w: 1, h: 1, life: 25 }],
    nextUid: 100,
    seed: 1,
  };
}

export interface Lesson {
  text: string;
  /** what you have to do, the last order of it; without one there is just a Next button */
  wants?: (action: Action, s: GameState) => boolean;
  stand?: [number, number]; // where the card giving that order must have walked to first
  tile?: [number, number]; // picked out on the board
  card?: string; // picked out in your hand
  button?: 'end' | 'swap' | 'ability' | 'defend';
  rival?: Action[]; // what the rival does when you have done it
}

const uidOf = (s: GameState, cardId: string) => s.units.find((u) => u.cardId === cardId)?.uid;
const attack = (who: string, at: string | number) => (a: Action, s: GameState) =>
  a.type === 'attack' && a.uid === uidOf(s, who) && a.target === (typeof at === 'number' ? at : uidOf(s, at));

export const LESSONS: Lesson[] = [
  { text: 'Drag your king here. Lose your king, lose the game.', wants: (a) => a.type === 'placeKing' && a.x === 1, tile: [1, 4] },
  { text: 'Cards cost fragments. Drag Mako next to your king.', wants: (a) => a.type === 'summon' && a.cardId === 'mako' && a.x === 1 && a.y === 3, card: 'mako', tile: [1, 3] },
  { text: 'New cards wait a turn. End your turn.', wants: (a) => a.type === 'endTurn', button: 'end', rival: [{ type: 'endTurn' }] },
  { text: 'Tap Mako, the enemy, then Attack.', wants: attack('mako', 'cheneus'), tile: [1, 1] },
  { text: 'Enemies strike back when you hit them.' },
  {
    text: 'End your turn.',
    wants: (a) => a.type === 'endTurn',
    button: 'end',
    // the witch is the second unit on the board, and Mako the first one summoned
    rival: [{ type: 'ability', uid: 2, target: 101 }, { type: 'summon', cardId: 'staccata', x: 2, y: 0 }, { type: 'endTurn' }],
  },
  { text: 'The witch set Mako on fire: acting will now hurt Mako.' },
  {
    text: 'Heal Mako: tap Marin, the lit tile, the lit button, then Mako.',
    wants: (a, s) => a.type === 'ability' && a.uid === uidOf(s, 'marin') && a.target === uidOf(s, 'mako'),
    stand: [0, 2],
    button: 'ability',
    tile: [0, 2],
  },
  { text: 'Rocks block the way. Break it with your king.', wants: attack('dereo', ROCK), tile: [2, 4] },
  { text: 'Finish the witch with Mako.', wants: attack('mako', 'cheneus'), tile: [1, 1] },
  { text: 'End your turn.', wants: (a) => a.type === 'endTurn', button: 'end', rival: [{ type: 'endTurn' }] },
  {
    text: 'Protect halves damage: tap Marin twice, Protect, then Mako.',
    wants: (a, s) => a.type === 'defend' && a.uid === uidOf(s, 'marin') && a.target === uidOf(s, 'mako'),
    button: 'defend',
    tile: [0, 2],
  },
  { text: 'Bad card? Drag it onto Swap, once a turn.', wants: (a) => a.type === 'cycle', button: 'swap' },
  { text: 'Press and hold a card to read it. Pinch or scroll to zoom.' },
  { text: 'Now take down the queen!', wants: attack('mako', 'aurelle'), tile: [1, 0] },
];
