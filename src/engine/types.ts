/** Every gameplay type. Cards, abilities and statuses are plain data: nothing here names a card. */

export type Side = 0 | 1; // 0 = you (near side), 1 = opponent
export type CardType = 'king' | 'unit' | 'structure' | 'item';

export interface Crop {
  x: number; // focus point, 0..1 of image width
  y: number; // focus point, 0..1 of image height
  zoom: number; // >= 1
}
export interface CardArt {
  src: string;
  w: number;
  h: number;
  card: Crop; // poker (5:7) crop
  token: Crop; // square crop used on the board
}

export type Keyword = 'strikeFirst' | 'doubleStrike' | 'rush' | 'flying' | 'noCounter';

export type Trigger =
  | 'action' // activated ability
  | 'summon'
  | 'turnStart'
  | 'turnEnd'
  | 'aura'
  | 'onHit'
  | 'onHurt'
  | 'onKill'
  | 'onDeath'
  | 'onAllyDeath';

export type Who = 'self' | 'chosen' | 'tile' | 'adjacent' | 'within' | 'all' | 'king' | 'foe';
export type SideFilter = 'ally' | 'enemy' | 'any';

export type Condition =
  | { type: 'status'; status: string }
  | { type: 'tag'; tag: string }
  | { type: 'cardType'; cardType: CardType }
  | { type: 'notCardType'; cardType: CardType }
  | { type: 'lifeAtMost'; value: number }
  | { type: 'selfLifeAtMost'; value: number }
  | { type: 'damaged' };

export type StatName = 'strength' | 'speed' | 'reach' | 'life';
export type ModName = 'strength' | 'speed' | 'reach' | 'damageTaken' | 'damageDealt';

export type Effect =
  | { type: 'damage'; amount: number }
  | { type: 'heal'; amount: number }
  | { type: 'status'; status: string }
  | { type: 'cleanse' }
  | { type: 'stat'; stat: StatName; amount: number; duration: 'turn' | 'game' }
  | { type: 'modifier'; stat: ModName; amount: number; vsTag?: string }
  | { type: 'silence' }
  | { type: 'coins'; amount: number }
  | { type: 'summon'; cardId: string }
  | { type: 'push'; distance: number }
  | { type: 'refresh' }
  | { type: 'draw'; amount: number };

/** The animated effects that come with the game. */
export const VFX_NAMES = ['hit', 'impact', 'burst', 'stars', 'ring', 'firering', 'vortex', 'rise', 'venom', 'flame', 'smoke'] as const;
export type VfxName = (typeof VFX_NAMES)[number];

export interface AbilityDef {
  name: string;
  kind: 'ability' | 'passive';
  when: Trigger;
  who: Who;
  side: SideFilter;
  radius: number; // 0 = the card's reach
  conditions: Condition[];
  effects: Effect[];
  cooldown: number; // own turns to wait after using it (0 = every turn)
  text?: string; // optional hand-written description
  vfx?: VfxName; // shown on everything it touches; left out, each effect picks its own
}

export interface CardDef {
  id: string;
  name: string;
  type: CardType;
  tags: string[]; // classes
  cost: number;
  speed: number;
  reach: number;
  life: number;
  strength: number;
  keywords: Keyword[];
  ability: AbilityDef | null;
  art: CardArt;
  token?: boolean; // only appears through abilities, never in a deck
}

export interface StatusDef {
  id: string;
  name: string;
  icon: string;
  color: string;
  negative: boolean;
  turnStartDamage: number;
  strikeSelfDamage: number;
  bonusDamageTaken: number;
  damageTakenMultiplier: number;
  blocksAction: boolean;
  expires: 'never' | 'ownerTurnStart' | 'ownerTurnEnd';
  vfx?: VfxName; // shown when it lands and when it hurts
}

export interface Rules {
  width: number;
  height: number;
  obstacles: number; // percent of the tiles with something standing on them
  handSize: number;
  deckSize: number; // cards besides the king
  coinsPerTurn: number;
  counterRatio: number;
  critChance: number; // 0..1, rolled for every blow
  critBonus: number; // extra strength of a critical hit, 0.5 = half as much again
  parryChance: number; // 0..1, rolled for every attack: it is blocked, and answered with a counter
  variance: number; // every hit and heal lands up to this far above or below its number
  cyclesPerTurn: number;
  guardStatus: string; // what an adjacent ally gets when a card spends its action on Protect
  statuses: StatusDef[];
}

export type Library = Record<string, CardDef>;
export interface Ctx {
  lib: Library;
  rules: Rules;
  /** Set by forecasts and the computer: the roll that a hit or heal on this unit gets, instead of the dice. */
  roll?: (uid: number) => number;
}

export interface Unit {
  uid: number;
  cardId: string;
  owner: Side;
  x: number;
  y: number;
  life: number;
  statuses: { id: string; at: number }[];
  buffs: { stat: StatName; amount: number; until: number | null }[];
  moved: boolean;
  acted: boolean;
  readyTurn: number; // turn from which the activated ability can be used again
}

export type ObstacleKind = 'tree' | 'rock' | 'mountain';

/** Something standing on the board that belongs to nobody; (x, y) is its first tile. */
export interface Obstacle {
  uid: number;
  kind: ObstacleKind;
  x: number;
  y: number;
  w: number;
  h: number;
  life: number;
}

export interface DeckEntry {
  id: string;
  w: number;
}
export interface PlayerState {
  coins: number;
  hand: string[];
  deck: DeckEntry[];
  cycles: number;
  kingId: string;
}

export interface GameState {
  turn: number;
  active: Side;
  first: Side;
  phase: 'placeKing' | 'play' | 'over';
  winner: Side | null;
  players: [PlayerState, PlayerState];
  units: Unit[];
  obstacles: Obstacle[];
  nextUid: number;
  seed: number;
}

export type Action =
  | { type: 'placeKing'; x: number }
  | { type: 'summon'; cardId: string; x: number; y: number }
  | { type: 'item'; cardId: string; target: number }
  | { type: 'move'; uid: number; x: number; y: number }
  | { type: 'attack'; uid: number; target: number }
  | { type: 'ability'; uid: number; target?: number; x?: number; y?: number }
  | { type: 'defend'; uid: number; target: number } // shield an ally next to you
  | { type: 'wait'; uid: number }
  | { type: 'cycle'; cardId: string }
  | { type: 'endTurn' };

export type HitKind = 'attack' | 'counter' | 'ability' | 'status' | 'item';
export type Luck = 'crit' | 'parry';

export type GameEvent =
  | { type: 'turnStart'; side: Side; turn: number }
  | { type: 'coins'; side: Side; amount: number }
  | { type: 'draw'; side: Side; cardId: string }
  | { type: 'summon'; uid: number; side: Side; cardId: string; x: number; y: number; fromHand: boolean }
  | { type: 'move'; uid: number; path: [number, number][] }
  | { type: 'attack'; uid: number; target: number }
  | { type: 'ability'; uid: number; name: string; targets: number[]; passive: boolean }
  | { type: 'item'; side: Side; cardId: string; target: number }
  | { type: 'hit'; from: number | null; to: number; amount: number; life: number; kind: HitKind; status?: string; luck?: Luck }
  | { type: 'heal'; to: number; amount: number; life: number }
  | { type: 'status'; to: number; status: string; on: boolean }
  | { type: 'buff'; to: number; stat: StatName; amount: number }
  | { type: 'death'; uid: number; cardId: string; side: Side }
  | { type: 'crumble'; uid: number } // an obstacle breaks
  | { type: 'win'; side: Side };
