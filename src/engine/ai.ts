/**
 * The computer opponent. It tries every legal move on a copy of the game and keeps the one that
 * leaves the best position, so any ability built in the Workshop works without special code.
 */
import { apply, type DeckList } from './game';
import { abilityOptions, attackTargets, canAct, cardOf, dist, itemTargets, obstacleAt, obstacleTargets, protectTargets, reachable, stat, statusesOf, summonTiles, throwTiles, toPlay } from './query';
import { withoutLuck } from './rules';
import type { Action, Ctx, GameState, Side, Unit } from './types';

const POINT = 0.1; // life and strength run to about a hundred; weigh ten of them as one

function unitValue(ctx: Ctx, s: GameState, u: Unit) {
  const card = cardOf(ctx, u);
  let v = 2 + card.cost * 1.6 + (u.life * 1.1 + stat(ctx, s, u, 'strength') * 1.4) * POINT;
  for (const d of statusesOf(ctx, u)) v += d.negative ? -(1.2 + d.turnStartDamage * 1.5 * POINT + (d.blocksAction ? 3 : 0)) : 0.3;
  return v;
}

export type Difficulty = 'easy' | 'normal' | 'hard';

/** How well the computer plays. */
export interface Style {
  careless: boolean; // ignores what the other side could do back
  noise: number; // how badly it misjudges each option
  deep: boolean; // looks at the answer a move would get
}

const STYLES: Record<Difficulty, Style> = {
  easy: { careless: true, noise: 14, deep: false },
  normal: { careless: false, noise: 0, deep: false },
  hard: { careless: false, noise: 0, deep: true },
};

/** `careless` ignores what the other side could do back. */
export function evaluate(ctx: Ctx, s: GameState, side: Side, careless = false): number {
  if (s.winner !== null) return s.winner === side ? 1e6 : -1e6;
  const foe: Side = side === 0 ? 1 : 0;
  const kings = [0, 1].map((o) => s.units.find((u) => u.owner === o && cardOf(ctx, u).type === 'king'));
  const myKing = kings[side];
  const theirKing = kings[foe];
  let score = s.players[side].coins * 0.45;

  if (myKing) score += myKing.life * 7 * POINT;
  if (theirKing) score -= theirKing.life * 7 * POINT;

  // the walk to each king, round whatever is in the way
  const fields = s.obstacles.length ? [myKing, theirKing].map((k) => (k ? walk(ctx, s, k) : null)) : null;

  for (const u of s.units) {
    const mine = u.owner === side;
    score += (mine ? 1 : -1) * unitValue(ctx, s, u);
    const target = mine ? theirKing : myKing;
    const card = cardOf(ctx, u);
    // fighters press toward the other king; kings hang back
    if (target && card.type === 'unit') {
      const steps = fields?.[mine ? 1 : 0]?.[u.y * ctx.rules.width + u.x] ?? dist(u, target);
      const gap = Math.max(0, steps - stat(ctx, s, u, 'reach'));
      score += (mine ? -1 : 1) * gap * 0.55;
    }
  }

  // what the opponent could do to us next turn
  const danger = (victimSide: Side) => {
    let total = 0;
    const attackers = s.units.filter((u) => u.owner !== victimSide && stat(ctx, s, u, 'strength') > 0);
    for (const v of s.units.filter((u) => u.owner === victimSide)) {
      let incoming = 0;
      for (const a of attackers) {
        if (dist(a, v) <= stat(ctx, s, a, 'speed') + stat(ctx, s, a, 'reach')) incoming += stat(ctx, s, a, 'strength');
      }
      if (!incoming) continue;
      for (const d of statusesOf(ctx, v)) incoming *= d.damageTakenMultiplier;
      const isKing = cardOf(ctx, v).type === 'king';
      const lethal = incoming >= v.life;
      total += Math.min(incoming, v.life) * POINT * (isKing ? 2.4 : 0.35) + (lethal ? (isKing ? 45 : unitValue(ctx, s, v) * 0.3) : 0);
    }
    return total;
  };
  if (!careless) score -= danger(side);
  score += danger(foe) * 0.15;
  return score;
}

/** How many steps every tile is from `to`, walking round obstacles. */
function walk(ctx: Ctx, s: GameState, to: { x: number; y: number }): number[] {
  const { width, height } = ctx.rules;
  const steps = new Array<number>(width * height).fill(width + height);
  steps[to.y * width + to.x] = 0;
  const queue: [number, number][] = [[to.x, to.y]];
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    for (const [dx, dy] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height || obstacleAt(s, nx, ny)) continue;
      if (steps[ny * width + nx] <= steps[y * width + x] + 1) continue;
      steps[ny * width + nx] = steps[y * width + x] + 1;
      queue.push([nx, ny]);
    }
  }
  return steps;
}

interface Plan {
  actions: Action[];
  score: number;
}

interface Option extends Plan {
  after: GameState;
}

/** Every move worth looking at, scored by the position it leaves. */
function options(ctx: Ctx, s: GameState, careless: boolean): Option[] {
  const side = toPlay(s);
  const player = s.players[side];
  // a card in the air: where to put it is all there is to decide
  if (s.pending) {
    return throwTiles(ctx, s).map(([x, y]) => {
      const after = apply(ctx, s, { type: 'throw', x, y }).state;
      return { actions: [{ type: 'throw', x, y }], score: evaluate(ctx, after, side, careless), after };
    });
  }
  const list: Option[] = [{ actions: [{ type: 'endTurn' }], score: evaluate(ctx, s, side, careless) + 0.05, after: s }];

  const consider = (actions: Action[], bias = 0) => {
    let state = s;
    for (const a of actions) {
      const step = apply(ctx, state, a);
      if (step.state === state) return; // illegal
      state = step.state;
    }
    list.push({ actions, score: evaluate(ctx, state, side, careless) + bias, after: state });
  };

  for (const cardId of player.hand) {
    const card = ctx.lib[cardId];
    if (!card || card.cost > player.coins) continue;
    if (card.type === 'item') {
      for (const t of itemTargets(ctx, s, side, cardId)) consider([{ type: 'item', cardId, target: t.uid }], -card.cost * 0.4);
    } else {
      // a body on the board is worth more than the coins it costs
      for (const [x, y] of summonTiles(ctx, s, side)) consider([{ type: 'summon', cardId, x, y }], 1.5);
    }
  }

  for (const u of s.units) {
    if (u.owner !== side || !canAct(ctx, u)) continue;
    const spots: [number, number][] = u.moved
      ? [[u.x, u.y]]
      : [...reachable(ctx, s, u).keys()].map((k) => k.split(',').map(Number) as [number, number]);
    for (const [x, y] of spots) {
      const moving = x !== u.x || y !== u.y;
      const prefix: Action[] = moving ? [{ type: 'move', uid: u.uid, x, y }] : [];
      const after = moving ? apply(ctx, s, prefix[0]).state : s;
      const moved = after.units.find((m) => m.uid === u.uid);
      // it walked into something that finished it off
      if (!moved) continue;
      consider([...prefix, { type: 'wait', uid: u.uid }]);
      for (const t of protectTargets(ctx, after, moved)) consider([...prefix, { type: 'defend', uid: u.uid, target: t.uid }]);
      for (const t of attackTargets(ctx, after, moved)) consider([...prefix, { type: 'attack', uid: u.uid, target: t.uid }], 0.4);
      // clearing the way is worth a little, when there is nothing better to hit
      for (const o of obstacleTargets(ctx, after, moved)) consider([...prefix, { type: 'attack', uid: u.uid, target: o.uid }], 0.12);
      const opts = abilityOptions(ctx, after, moved);
      if (!opts) continue;
      if (cardOf(ctx, u).ability!.who === 'two') {
        for (const a of opts.units)
          for (const b of opts.units) if (a.uid < b.uid) consider([...prefix, { type: 'ability', uid: u.uid, target: a.uid, target2: b.uid }], 0.1);
      } else if (opts.units.length) for (const t of opts.units) consider([...prefix, { type: 'ability', uid: u.uid, target: t.uid }], 0.2);
      else if (opts.tiles.length)
        for (const [tx, ty] of opts.tiles) consider([...prefix, { type: 'ability', uid: u.uid, x: tx, y: ty }], 1);
      else consider([...prefix, { type: 'ability', uid: u.uid }], 0.2);
    }
  }

  return list;
}

/** The first of the highest scores. */
const top = <T extends Plan>(list: T[]) => list.reduce((a, b) => (b.score > a.score ? b : a));

/** The position after the other side has answered with the pieces it has on the board. */
function answered(ctx: Ctx, s: GameState): GameState {
  let state = apply(ctx, s, { type: 'endTurn' }).state;
  if (state.phase !== 'play') return state;
  const foe = state.active;
  state.players[foe].hand = []; // no peeking: its cards are unknown to us
  state.players[foe].deck = [];
  for (let i = 0; i < 5 && state.phase === 'play' && state.active === foe; i++) {
    const best = top(options(ctx, state, false));
    if (best.actions[0].type === 'endTurn') break;
    state = best.after;
  }
  return state;
}

/** The next action(s) for the side to play. A move and its action come back together. */
export function chooseActions(ctx: Ctx, s: GameState, level: Difficulty | Style = 'normal', rand: () => number = Math.random): Action[] {
  if (s.phase === 'placeKing') return [{ type: 'placeKing', x: Math.floor(rand() * ctx.rules.width) }];
  ctx = withoutLuck(ctx); // it plans on averages, not on knowing the dice
  const side = toPlay(s);
  const player = s.players[side];
  const style = typeof level === 'string' ? STYLES[level] : level;
  const list = options(ctx, s, style.careless);

  // a weak player plays by feel: every option is misjudged a little, so it often misses the best one
  if (style.noise) for (const o of list.slice(1)) if (o.score < 1e5) o.score += (rand() - 0.5) * style.noise;
  let best = top(list);

  // a strong one looks at the answer each promising move would get
  if (style.deep && best.score < 1e5 && !s.pending) {
    const promising = [...list].sort((a, b) => b.score - a.score).slice(0, 8);
    if (!promising.includes(list[0])) promising.push(list[0]);
    best = top(promising.map((o) => {
      const reply = answered(ctx, o.after === s ? s : o.after);
      return { ...o, score: o.score * 0.35 + (evaluate(ctx, reply, side, true) + o.score - evaluate(ctx, o.after, side)) * 0.65 };
    }));
  }

  // nothing better to do: swap out a card it can't afford yet
  if (!s.pending && best.actions[0].type === 'endTurn' && player.cycles < ctx.rules.cyclesPerTurn && player.deck.length) {
    const stuck = player.hand.filter((id) => (ctx.lib[id]?.cost ?? 0) > player.coins + ctx.rules.coinsPerTurn * 2);
    if (stuck.length) return [{ type: 'cycle', cardId: stuck[0] }];
  }
  return best.actions;
}

/** A random but playable deck: one king and a spread of costs. */
export function randomDeck(ctx: Ctx, rand: () => number = Math.random): DeckList {
  const all = Object.values(ctx.lib).filter((c) => !c.token);
  const kings = all.filter((c) => c.type === 'king');
  const shuffled = <T,>(list: T[]) => list.map((v) => [rand(), v] as const).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
  const rest = shuffled(all.filter((c) => c.type !== 'king'));
  const size = ctx.rules.deckSize;
  const picked: string[] = [];
  const take = (filter: (c: (typeof rest)[number]) => boolean, count: number) => {
    for (const c of rest) {
      if (picked.length >= size || count <= 0) return;
      if (!picked.includes(c.id) && filter(c)) {
        picked.push(c.id);
        count--;
      }
    }
  };
  take((c) => c.type === 'unit' && c.cost <= 3, 4);
  take((c) => c.type === 'unit', 6);
  take((c) => c.type === 'item', 3);
  take((c) => c.type === 'structure', 2);
  take(() => true, size);
  return { kingId: kings[Math.floor(rand() * kings.length)].id, cards: picked };
}

/** Whether the computer says yes to a draw: only when it is the one behind. */
export function botTakesDraw(ctx: Ctx, s: GameState, side: Side): boolean {
  // how much of its king is left, and what else it has standing: kings do not all start with the same health
  const worth = (owner: Side) =>
    s.units.filter((u) => u.owner === owner).reduce((sum, u) => sum + (cardOf(ctx, u).type === 'king' ? (100 * u.life) / cardOf(ctx, u).life : u.life / 4), 0);
  return worth(side) < worth(side === 0 ? 1 : 0);
}
