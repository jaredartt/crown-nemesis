/**
 * The training battle: a board set up in advance, a rival that follows a script, and one short line at a
 * time saying what to do. It always uses the published cards, with nothing left to chance.
 */
import { DEFAULT_LIBRARY } from '../data/cards';
import { DEFAULT_RULES, withoutLuck } from '../engine/rules';
import type { Action, CardDef, Ctx, GameState, Library, Side, Unit } from '../engine/types';

export const TUTORIAL_CTX: Ctx = withoutLuck({ lib: DEFAULT_LIBRARY, rules: { ...DEFAULT_RULES, width: 4, height: 5, obstacles: 0, variance: 0 } });

/**
 * The cards of the training battle: named and drawn as they are now (so a rename in the Workbench shows
 * here by itself), but fighting by the published numbers, which the script is written around.
 */
export function tutorialLibrary(live: Library): Library {
  const out: Library = {};
  for (const [id, base] of Object.entries(DEFAULT_LIBRARY)) {
    const now: CardDef | undefined = live[id];
    out[id] = !now
      ? base
      : {
          ...base,
          name: now.name,
          art: now.art,
          number: now.number,
          kingdom: now.kingdom,
          flavor: now.flavor,
          moveName: now.moveName,
          moveIcon: now.moveIcon,
          specialIcon: now.specialIcon,
          es: now.es,
          ability: base.ability && now.ability ? { ...base.ability, name: now.ability.name, vfx: now.ability.vfx } : base.ability,
        };
  }
  return out;
}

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

type At = [number, number];

/** What a step asks you to do; the screen is walked through it one press at a time (coachPress in battle.ts). */
export type Order =
  | { do: 'king'; tile: At }
  | { do: 'summon'; card: string; tile: At }
  | { do: 'end' }
  | { do: 'swap' }
  | { do: 'attack' | 'ability' | 'defend'; who: string; on: string | number; from?: At }; // on: a card, or the rock

export interface Lesson {
  /** said by Wuzu when the step begins; {mako} and the like are filled in with the names as they are now */
  text: string;
  order?: Order; // without one there is just a Next button
  wants?: (action: Action, s: GameState) => boolean;
  who?: string; // your card being talked about: it glows
  fragments?: boolean; // your fragments are being talked about: their box lights up
  rival?: (s: GameState) => Action[]; // what the rival does when you have done it
}

/** The short lines that say what to press, one press at a time. */
export const PRESS = {
  king: 'Drag {it} from the bottom onto the glowing tile.',
  summon: 'Drag {it} onto the glowing tile.',
  end: 'Tap {end}.',
  pickCard: 'Tap a card you don’t want.',
  swap: 'Now tap {swap}.',
  pickUnit: 'Tap {it} on the board.',
  walk: 'Tap {move} to walk.',
  walkTo: 'Now tap the glowing tile to walk there.',
  action: 'Tap {action} to see the moves.',
  attack: 'Tap {it}, the attack.',
  ability: 'Tap {it}, the special move.',
  protect: 'Tap {protect}.',
  aim: 'Now tap {it}.',
  rock: 'Now tap the rock.',
  confirm: 'Tap {confirm}.',
};

const uidOf = (s: GameState, cardId: string) => s.units.find((u) => u.cardId === cardId)!.uid;
const pass = (): Action[] => [{ type: 'endTurn' }];

function wants(o: Order) {
  return (a: Action, s: GameState): boolean => {
    if (o.do === 'king') return a.type === 'placeKing' && a.x === o.tile[0];
    if (o.do === 'summon') return a.type === 'summon' && a.cardId === o.card && a.x === o.tile[0] && a.y === o.tile[1];
    if (o.do === 'end') return a.type === 'endTurn';
    if (o.do === 'swap') return a.type === 'cycle';
    const type = o.do === 'defend' ? 'defend' : o.do;
    return a.type === type && 'uid' in a && a.uid === uidOf(s, o.who) && 'target' in a && a.target === (typeof o.on === 'number' ? o.on : uidOf(s, o.on));
  };
}
const act = (order: Order) => ({ order, wants: wants(order) });

export const LESSONS: Lesson[] = [
  {
    text: 'Hi, I’m Wuzu! Let’s learn to play. This is your king, {dereo}: if your king falls, you lose. Beat the rival queen, {aurelle}, at the top, and you win!',
    ...act({ do: 'king', tile: [1, 4] }),
  },
  {
    text: 'Nice! Playing a card costs fragments, the blue diamonds in the lit box. {mako} costs {cost}. New cards come in next to your cards.',
    ...act({ do: 'summon', card: 'mako', tile: [1, 3] }),
    fragments: true,
  },
  {
    text: 'A card you just played rests until your next turn, so it looks gray. When you’re done, tap {end}. Each new turn brings you more fragments.',
    ...act({ do: 'end' }),
    rival: () => [{ type: 'summon', cardId: 'cheneus', x: 1, y: 1 }, { type: 'endTurn' }],
  },
  {
    text: 'The rival played {cheneus}! On your turn a card can walk, then act. Walk {mako} up close, then attack with {makoMove}.',
    ...act({ do: 'attack', who: 'mako', on: 'cheneus', from: [1, 2] }),
  },
  { text: 'Great hit! The red number on an attack is its damage. An enemy that can reach you hits back.' },
  {
    text: '{marin} can heal your cards. Let’s bring {marin} in too.',
    ...act({ do: 'summon', card: 'marin', tile: [0, 4] }),
  },
  {
    text: 'New cards rest a turn. End your turn.',
    ...act({ do: 'end' }),
    rival: (s) => [{ type: 'ability', uid: uidOf(s, 'cheneus'), target: uidOf(s, 'mako') }, { type: 'endTurn' }],
  },
  { text: '{cheneus} set {mako} on fire! A burned card gets hurt every time it attacks. Healing cures it.', who: 'mako' },
  {
    text: 'Let’s heal {mako} with {marinSpecial}, the special move of {marin}. Every card’s moves are under {action}. Walk closer first.',
    ...act({ do: 'ability', who: 'marin', on: 'mako', from: [0, 2] }),
  },
  {
    text: 'All better! Rocks block the way, but you can break them. {dereo} is right next to this one.',
    ...act({ do: 'attack', who: 'dereo', on: ROCK }),
  },
  {
    text: 'Boom! Each card acts once a turn, and {mako} still can. Finish off {cheneus}!',
    ...act({ do: 'attack', who: 'mako', on: 'cheneus' }),
  },
  {
    text: 'Great turn! Now end it.',
    ...act({ do: 'end' }),
    rival: () => [{ type: 'summon', cardId: 'staccata', x: 2, y: 0 }, { type: 'endTurn' }],
  },
  {
    text: 'Here comes {staccata}, a knight! With {protect}, a card shields a neighbor, who takes less damage. Shield {mako} with {marin}.',
    ...act({ do: 'defend', who: 'marin', on: 'mako' }),
  },
  {
    text: 'Shields up! End your turn and watch.',
    ...act({ do: 'end' }),
    rival: (s) => [{ type: 'move', uid: uidOf(s, 'staccata'), x: 2, y: 2 }, { type: 'attack', uid: uidOf(s, 'staccata'), target: uidOf(s, 'mako') }, ...pass()],
  },
  { text: 'The shield softened the blow: a quarter less damage. Well done!' },
  {
    text: 'Don’t like a card in your hand? Once a turn you can {swap} it for a new one.',
    ...act({ do: 'swap' }),
  },
  { text: 'Press and hold any card to read all about it. Pinch or scroll to zoom in.' },
  {
    text: 'The rival queen is wide open! Walk {mako} up to {aurelle} and finish it!',
    ...act({ do: 'attack', who: 'mako', on: 'aurelle', from: [1, 1] }),
  },
];
