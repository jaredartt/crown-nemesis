/**
 * What the computer thinks a position is worth: how much each thing counts. These are the starting
 * point; training (`npm run train`, or Workshop → Bots) tries variations against them and keeps what wins.
 * The unit is roughly a tenth of a unit's life.
 */
export const BOT_WEIGHTS = {
  // the pieces on the board
  body: 2, // having one there at all
  cost: 1.6, // each fragment it took to bring
  life: 0.11,
  strength: 0.14,
  reach: 0.9,
  speed: 0.4,
  power: 1.2, // an ability or passive it can still use
  // the kings
  king: 0.7, // each point of life a king has over the other
  kingDanger: 30, // grows steeply as a king runs low
  guard: 0.7, // each friend standing next to your own king
  // the position
  advance: 0.55, // closing in on the other king
  centre: 0.35, // holding the middle of the board
  threat: 0.35, // what yours stand to lose to their reach
  kingThreat: 0.24, // the same, for your king
  pressure: 0.15, // what theirs stand to lose to your reach
  boldness: 1.15, // taking from them counts a little more than keeping your own, so trades happen
  // what is in hand
  coins: 0.45,
  hand: 0.5,
  // statuses, each judged by what it actually does
  pain: 1, // life it will take, and how that compares
  stun: 0.45, // share of a piece lost while it cannot act
  curse: 1.2, // any other bad status
  boon: 0.6, // a good one
};

export type Weights = typeof BOT_WEIGHTS;
export const WEIGHT_NAMES = Object.keys(BOT_WEIGHTS) as (keyof Weights)[];

/** The priorities the computer plays by: the built-in ones, with whatever training has changed. */
export const weightsOf = (learned?: Record<string, number> | Partial<Weights>): Weights => ({ ...BOT_WEIGHTS, ...learned });
