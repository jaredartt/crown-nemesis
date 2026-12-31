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
      { coins: 2, hand: ['mako', 'marin', 'shu', 'keidos'], deck: deck(['solenne', 'eva', 'fey', 'lium', 'dorme']), cycles: 0, kingId: 'dereo' },
      { coins: 5, hand: ['cheneus', 'staccata'], deck: [], cycles: 0, kingId: 'aurelle' },
    ],
    // only the rival's queen is out, as when you are second to the table; she is already worn down
    units: [unit('aurelle', 1, 1, 0, 30)],
    obstacles: [{ uid: ROCK, kind: 'rock', x: 2, y: 4, w: 1, h: 1, life: 25 }],
    nextUid: 100,
    seed: 1,
  };
}

export interface Lesson {
  text: string; // said by Wuzu
  /** what you have to do, the last order of it; without one there is just a Next button */
  wants?: (action: Action, s: GameState) => boolean;
  stand?: [number, number]; // where the card giving that order must have walked to first
  tile?: [number, number]; // picked out on the board
  card?: string; // picked out in your hand
  who?: string; // your card on the board that is to be tapped, or is being talked about: it glows like the tile
  fragments?: boolean; // your fragments are what is being talked about: their box lights up
  button?: 'end' | 'swap' | 'ability' | 'defend';
  rival?: (s: GameState) => Action[]; // what the rival does when you have done it
}

const uidOf = (s: GameState, cardId: string) => s.units.find((u) => u.cardId === cardId)!.uid;
const attack = (who: string, at: string | number) => (a: Action, s: GameState) =>
  a.type === 'attack' && a.uid === uidOf(s, who) && a.target === (typeof at === 'number' ? at : uidOf(s, at));
const summon = (cardId: string, x: number, y: number) => (a: Action) => a.type === 'summon' && a.cardId === cardId && a.x === x && a.y === y;
const endsTurn = (a: Action) => a.type === 'endTurn';
const pass = (): Action[] => [{ type: 'endTurn' }];

export const LESSONS: Lesson[] = [
  {
    text: 'Hi, I’m Wuzu! Drag your king onto the glowing tile. If your king falls, you lose.',
    wants: (a) => a.type === 'placeKing' && a.x === 1,
    tile: [1, 4],
  },
  {
    text: 'Nice! Cards cost fragments, the blue diamonds. Drag Mako next to your king.',
    wants: summon('mako', 1, 3),
    card: 'mako',
    fragments: true,
    tile: [1, 3],
  },
  {
    text: 'Newcomers rest one turn. Hit End turn.',
    wants: endsTurn,
    button: 'end',
    rival: () => [{ type: 'summon', cardId: 'cheneus', x: 1, y: 1 }, { type: 'endTurn' }],
  },
  {
    text: 'A witch! Tap Mako, Move to the glowing tile. Then Action, Sly Cut, the witch, Confirm.',
    wants: attack('mako', 'cheneus'),
    stand: [1, 2], // the rest of the lessons count on finding Mako here
    who: 'mako',
    tile: [1, 2],
  },
  { text: 'Nice hit! Enemies in reach hit back.' },
  { text: 'Marin can heal. Drag Marin next to your king.', wants: summon('marin', 0, 4), card: 'marin', tile: [0, 4] },
  {
    text: 'End your turn.',
    wants: endsTurn,
    button: 'end',
    rival: (s) => [{ type: 'ability', uid: uidOf(s, 'cheneus'), target: uidOf(s, 'mako') }, { type: 'endTurn' }],
  },
  { text: 'Mako’s on fire! Burned cards get hurt when they attack.', who: 'mako' },
  {
    text: 'Tap Marin, Move to the glowing tile. Then Action, Tidal Mend, Mako, Confirm.',
    wants: (a, s) => a.type === 'ability' && a.uid === uidOf(s, 'marin') && a.target === uidOf(s, 'mako'),
    stand: [0, 2],
    button: 'ability',
    who: 'marin',
    tile: [0, 2],
  },
  { text: 'All better! Smash that rock: your king, Action, Royal Flare, the rock, Confirm.', wants: attack('dereo', ROCK), who: 'dereo', tile: [2, 4] },
  { text: 'Boom! Finish her off: Mako, Action, Sly Cut, the witch, Confirm.', wants: attack('mako', 'cheneus'), who: 'mako', tile: [1, 1] },
  {
    text: 'Great! End your turn.',
    wants: endsTurn,
    button: 'end',
    rival: () => [{ type: 'summon', cardId: 'staccata', x: 2, y: 0 }, { type: 'endTurn' }],
  },
  {
    text: 'A knight! Tap Marin, Protect, then Mako.',
    wants: (a, s) => a.type === 'defend' && a.uid === uidOf(s, 'marin') && a.target === uidOf(s, 'mako'),
    button: 'defend',
    who: 'mako',
    tile: [0, 2],
  },
  {
    text: 'Shields up! End your turn.',
    wants: endsTurn,
    button: 'end',
    rival: (s) => [{ type: 'move', uid: uidOf(s, 'staccata'), x: 2, y: 2 }, { type: 'attack', uid: uidOf(s, 'staccata'), target: uidOf(s, 'mako') }, ...pass()],
  },
  { text: 'Protect softens the blow. Well done!' },
  { text: 'Don’t like a card? Drag it onto Swap. Once a turn.', wants: (a) => a.type === 'cycle', button: 'swap' },
  { text: 'Hold a card to read it. Pinch or scroll to zoom.' },
  { text: 'The queen’s wide open! Mako, Move to the glowing tile. Action, Sly Cut, her, Confirm.', wants: attack('mako', 'aurelle'), who: 'mako', tile: [1, 1] },
];
