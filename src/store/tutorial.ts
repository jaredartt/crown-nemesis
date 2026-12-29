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
    text: 'Hey, I’m Wuzu! That’s Queen Aurelle over there, a bit banged up already. Drag your king onto the glowing tile. Keep them safe: if your king falls, it’s all over.',
    wants: (a) => a.type === 'placeKing' && a.x === 1,
    tile: [1, 4],
  },
  {
    text: 'Look at you, a natural! Even kings need friends. Cards cost fragments, those little blue diamonds. Drag Mako right next to your king.',
    wants: summon('mako', 1, 3),
    card: 'mako',
    tile: [1, 3],
  },
  {
    text: 'Welcome to the party, Mako! Newcomers need a turn to catch their breath, so hit End turn.',
    wants: endsTurn,
    button: 'end',
    rival: () => [{ type: 'summon', cardId: 'cheneus', x: 1, y: 1 }, { type: 'endTurn' }],
  },
  { text: 'Uh-oh, a witch! Let’s not wait around. Tap Mako, then the witch, then Confirm.', wants: attack('mako', 'cheneus'), tile: [1, 1] },
  { text: 'Nice hit! Heads up, though: anyone who can reach you back will swing right back.' },
  { text: 'Let’s call for backup. Marin’s great at patching people up. Drag Marin next to your king.', wants: summon('marin', 0, 4), card: 'marin', tile: [0, 4] },
  {
    text: 'Smart thinking. End your turn and let’s see what the witch has up her sleeve.',
    wants: endsTurn,
    button: 'end',
    rival: (s) => [{ type: 'ability', uid: uidOf(s, 'cheneus'), target: uidOf(s, 'mako') }, { type: 'endTurn' }],
  },
  { text: 'Yikes, Mako’s on fire! A burned card hurts itself every time it attacks.' },
  {
    text: 'Marin to the rescue! Tap Marin, then the glowing tile, then Action, then Tidal Mend, then Mako.',
    wants: (a, s) => a.type === 'ability' && a.uid === uidOf(s, 'marin') && a.target === uidOf(s, 'mako'),
    stand: [0, 2],
    button: 'ability',
    tile: [0, 2],
  },
  { text: 'Good as new! See that rock? Your king can smash it. Tap your king, the rock, then Confirm.', wants: attack('dereo', ROCK), tile: [2, 4] },
  { text: 'Boom! Now go finish off that witch with Mako.', wants: attack('mako', 'cheneus'), tile: [1, 1] },
  {
    text: 'Now that’s how it’s done! End your turn.',
    wants: endsTurn,
    button: 'end',
    rival: () => [{ type: 'summon', cardId: 'staccata', x: 2, y: 0 }, { type: 'endTurn' }],
  },
  {
    text: 'Here comes a knight. Let’s shield Mako: tap Marin, choose Protect, then tap Mako.',
    wants: (a, s) => a.type === 'defend' && a.uid === uidOf(s, 'marin') && a.target === uidOf(s, 'mako'),
    button: 'defend',
    tile: [0, 2],
  },
  {
    text: 'Shields up! End your turn and watch this.',
    wants: endsTurn,
    button: 'end',
    rival: (s) => [{ type: 'move', uid: uidOf(s, 'staccata'), x: 2, y: 2 }, { type: 'attack', uid: uidOf(s, 'staccata'), target: uidOf(s, 'mako') }, ...pass()],
  },
  { text: 'Ha! Mako barely felt that. Protect cuts the damage in half. Great defending.' },
  { text: 'Not loving a card in your hand? Drag it onto Swap. You get one swap a turn.', wants: (a) => a.type === 'cycle', button: 'swap' },
  { text: 'Pro tip: press and hold any card to read it. Pinch or scroll to zoom in.' },
  { text: 'This is your moment! The queen’s wide open. Take her down with Mako!', wants: attack('mako', 'aurelle'), tile: [1, 0] },
];
