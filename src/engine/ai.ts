/**
 * The computer opponent.
 *
 * It tries every legal move on a copy of the game, so any ability built in the Workshop works without
 * special code. It plans a whole turn at a time, keeping the most promising lines (a "beam search"), then
 * for the best of them plays out your strongest answer and its own follow-up: three turns deep. What a
 * position is worth comes from `evaluate`, and the weights in data/botWeights.ts.
 *
 * Every level sees the same things. They differ in what they pick: hard takes the best turn it found,
 * medium a good one, easy an okay one.
 */
import { BOT_WEIGHTS, type Weights } from '../data/botWeights';
import { apply, type DeckList } from './game';
import { abilitiesOf, abilityOptions, attackTargets, canAct, cardOf, dist, itemTargets, maxLife, obstacleAt, obstacleTargets, protectTargets, reachable, silenced, stat, statusesOf, summonTiles, throwTiles, toPlay } from './query';
import { withoutLuck } from './rules';
import type { Action, Ctx, GameState, Side, StatusDef, Unit } from './types';

export type Difficulty = 'easy' | 'normal' | 'hard';

const WIN = 1e6;
const SPENDABLE = 8; // the dearest card and a little over
const other = (side: Side): Side => (side === 0 ? 1 : 0);

// ───────────────────────── what a position is worth

/** A piece and its numbers as they stand, auras included. */
interface Numbers {
  u: Unit;
  strength: number;
  speed: number;
  reach: number;
}

/** What a piece is worth to whoever has it, before any status. */
function pieceValue(ctx: Ctx, s: GameState, n: Numbers, w: Weights) {
  const u = n.u;
  const card = cardOf(ctx, u);
  const power = abilitiesOf(card).some((a) => !a.limit || (u.fires?.[0] ?? 0) < a.limit) && !silenced(ctx, s, u);
  return (
    w.body + card.cost * w.cost + u.life * w.life + n.strength * w.strength +
    Math.max(0, n.reach - 1) * w.reach + n.speed * w.speed + (power ? w.power : 0)
  );
}

/**
 * How much one status helps (positive) or hurts the piece that has it. Nothing here names a status: each
 * is read by what it does, so a burn that bites every turn weighs more than a mark that does little.
 */
function statusValue(ctx: Ctx, n: Numbers, d: StatusDef, value: number, incoming: number, w: Weights) {
  const u = n.u;
  const whole = maxLife(ctx, u);
  const turns = d.expires === 'never' ? 3 : 1; // one that stays until cured is good for a few
  const share = (flat: number, pct: number | undefined) => flat + ((pct ?? 0) * whole) / 100;
  let pain = share(d.turnStartDamage, d.turnStartPct) * turns;
  if (n.strength > 0) pain += share(d.strikeSelfDamage, d.strikeSelfPct) * 0.8;
  // harder or softer to hurt: what that is worth depends on who is in reach to hurt it
  pain += (incoming || whole * 0.25) * (d.damageTakenMultiplier - 1) + (incoming ? d.bonusDamageTaken : d.bonusDamageTaken * 0.4);
  let v = -w.pain * Math.min(pain, u.life) * w.life;
  if (pain >= u.life) v -= w.pain * value * 0.5; // it is going to die of it
  if (d.blocksAction) v -= value * w.stun;
  if (d.basicOnly) v -= value * w.stun * 0.5;
  if (d.noCounter) v -= value * w.stun * 0.2;
  if (!pain && !d.blocksAction && !d.basicOnly && !d.noCounter) v += d.negative ? -w.curse : w.boon;
  return v;
}

const walks = new Map<string, number[]>(); // the same few questions come up thousands of times a turn

/** How many steps every tile is from `to`, walking round obstacles. */
function walk(ctx: Ctx, s: GameState, to: { x: number; y: number }): number[] {
  const { width, height } = ctx.rules;
  let key = `${width},${height},${to.x},${to.y}`;
  for (const o of s.obstacles) key += `;${o.x},${o.y},${o.w},${o.h}`;
  const known = walks.get(key);
  if (known) return known;
  if (walks.size > 5000) walks.clear();
  const far = new Array<number>(width * height).fill(width + height);
  far[to.y * width + to.x] = 0;
  const queue: [number, number][] = [[to.x, to.y]];
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    for (const [dx, dy] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height || obstacleAt(s, nx, ny)) continue;
      if (far[ny * width + nx] <= far[y * width + x] + 1) continue;
      far[ny * width + nx] = far[y * width + x] + 1;
      queue.push([nx, ny]);
    }
  }
  walks.set(key, far);
  return far;
}

/** The position as `side` sees it: above zero is better than even. */
export function evaluate(ctx: Ctx, s: GameState, side: Side, w: Weights = BOT_WEIGHTS): number {
  if (s.phase === 'over') return s.winner === null ? 0 : s.winner === side ? WIN : -WIN;
  const kings = [0, 1].map((o) => s.units.find((u) => u.owner === o && cardOf(ctx, u).type === 'king'));
  const fields = s.obstacles.length ? kings.map((k) => (k ? walk(ctx, s, k) : null)) : null;
  const { width, height } = ctx.rules;

  // each piece's numbers, worked out once per position
  const now = s.units.map((u): Numbers => ({ u, strength: stat(ctx, s, u, 'strength'), speed: stat(ctx, s, u, 'speed'), reach: stat(ctx, s, u, 'reach') }));
  const incomingTo = (v: Unit) => {
    let total = 0;
    for (const a of now) if (a.u.owner !== v.owner && a.strength > 0 && dist(a.u, v) <= a.speed + a.reach) total += a.strength;
    return total;
  };

  // fragments are worth keeping only as far as they can soon be spent: a hoard is no reason to hold back
  const purse = (o: Side) => Math.min(s.players[o].coins, SPENDABLE);
  let score = (purse(side) - purse(other(side)) * 0.5) * w.coins + s.players[side].hand.length * w.hand;

  for (const n of now) {
    const u = n.u;
    const mine = u.owner === side;
    const card = cardOf(ctx, u);
    const king = card.type === 'king';
    let incoming = incomingTo(u);
    const statuses = statusesOf(ctx, u);
    for (const d of statuses) if (d.damageTakenMultiplier < 1) incoming *= d.damageTakenMultiplier;
    const value = king ? 0 : pieceValue(ctx, s, n, w);

    let own = value;
    for (const d of statuses) own += statusValue(ctx, n, d, king ? 25 : value, incoming, w);

    // what it stands to lose
    if (incoming > 0) {
      const dies = incoming >= u.life;
      const lost = Math.min(incoming, u.life);
      if (mine) own -= king ? lost * w.kingThreat + (dies ? 60 : 0) : lost * w.life * w.threat + (dies ? value * w.threat : 0);
      else own -= king ? lost * w.kingThreat * w.pressure * 2 + (dies ? 12 : 0) : lost * w.life * w.pressure + (dies ? value * w.pressure : 0);
    }

    if (king) {
      const left = u.life / maxLife(ctx, u);
      own += u.life * w.king - (1 - left) ** 2 * w.kingDanger;
      for (const f of s.units) if (f.owner === u.owner && f.uid !== u.uid && dist(f, u) === 1) own += w.guard;
    } else {
      // the middle of the board has the most ways out
      const off = Math.abs(u.x - (width - 1) / 2) / width + Math.abs(u.y - (height - 1) / 2) / height;
      own += (1 - off) * w.centre;
      // fighters press toward the other king; kings hang back
      const target = kings[other(u.owner)];
      if (target && card.type === 'unit') {
        const away = fields?.[other(u.owner)]?.[u.y * width + u.x] ?? dist(u, target);
        own -= Math.max(0, away - n.reach) * w.advance;
      }
    }
    score += mine ? own : -own * w.boldness;
  }
  return score;
}

// ───────────────────────── looking for moves

/** One thing to do (walking and then acting counts as one) and the position it leaves. */
interface Step {
  actions: Action[];
  after: GameState;
}

/** Every single thing the side to play could do now, short of ending its turn. */
function steps(ctx: Ctx, s: GameState): Step[] {
  const list: Step[] = [];
  // a card in the air: where to put it is all there is to decide
  if (s.pending) {
    for (const [x, y] of throwTiles(ctx, s)) list.push({ actions: [{ type: 'throw', x, y }], after: apply(ctx, s, { type: 'throw', x, y }).state });
    return list;
  }
  const side = toPlay(s);
  const player = s.players[side];

  const consider = (from: GameState, before: Action[], action: Action) => {
    const step = apply(ctx, from, action);
    if (step.state !== from) list.push({ actions: [...before, action], after: step.state }); // else it was illegal
  };

  for (const cardId of player.hand) {
    const card = ctx.lib[cardId];
    if (!card || card.cost > player.coins) continue;
    if (card.type === 'item') for (const t of itemTargets(ctx, s, side, cardId)) consider(s, [], { type: 'item', cardId, target: t.uid });
    else for (const [x, y] of summonTiles(ctx, s, side)) consider(s, [], { type: 'summon', cardId, x, y });
  }

  for (const u of s.units) {
    if (u.owner !== side || !canAct(ctx, u)) continue;
    const spots: [number, number][] = u.moved ? [[u.x, u.y]] : [...reachable(ctx, s, u).keys()].map((k) => k.split(',').map(Number) as [number, number]);
    for (const [x, y] of spots) {
      const moving = x !== u.x || y !== u.y;
      const before: Action[] = moving ? [{ type: 'move', uid: u.uid, x, y }] : [];
      const after = moving ? apply(ctx, s, before[0]).state : s;
      const moved = after.units.find((m) => m.uid === u.uid);
      // it walked into something that finished it off
      if (!moved) continue;
      // or onto a trap that now waits for someone to choose
      if (after.pending) {
        list.push({ actions: before, after });
        continue;
      }
      consider(after, before, { type: 'wait', uid: u.uid });
      for (const t of protectTargets(ctx, after, moved)) consider(after, before, { type: 'defend', uid: u.uid, target: t.uid });
      for (const t of attackTargets(ctx, after, moved)) consider(after, before, { type: 'attack', uid: u.uid, target: t.uid });
      for (const o of obstacleTargets(ctx, after, moved)) consider(after, before, { type: 'attack', uid: u.uid, target: o.uid });
      const opts = abilityOptions(ctx, after, moved);
      if (!opts) continue;
      if (cardOf(ctx, u).ability!.who === 'two') {
        for (const a of opts.units) for (const b of opts.units) if (a.uid < b.uid) consider(after, before, { type: 'ability', uid: u.uid, target: a.uid, target2: b.uid });
      } else if (opts.units.length) for (const t of opts.units) consider(after, before, { type: 'ability', uid: u.uid, target: t.uid });
      else if (opts.tiles.length) for (const [tx, ty] of opts.tiles) consider(after, before, { type: 'ability', uid: u.uid, x: tx, y: ty });
      else consider(after, before, { type: 'ability', uid: u.uid });
    }
  }
  return list;
}

/** Two orders that arrive at the same board are one line, not two. */
const signature = (s: GameState) =>
  `${s.players.map((p) => `${p.coins}:${p.hand.join()}`).join('|')}|${s.units
    .map((u) => `${u.uid}.${u.x}.${u.y}.${u.life}.${u.acted ? 1 : 0}${u.moved ? 1 : 0}.${u.statuses.map((x) => x.id).join()}.${u.buffs.length}`)
    .join(';')}|${s.obstacles.map((o) => o.life).join()}`;

/** A turn as far as it has been planned: what to do, in order, and where that leaves things. */
interface Line {
  plan: Step[];
  state: GameState;
  score: number;
}

export interface Depth {
  beam: number; // lines kept at each step of its own turn
  answers: number; // how many of the best turns are tested against a reply
  follow: boolean; // and then against its own follow-up
}

const FULL: Depth = { beam: 7, answers: 9, follow: true };
/** Cheaper, for the thousands of games training plays. */
export const QUICK: Depth = { beam: 2, answers: 3, follow: false };

const MAX_STEPS = 9; // things done in one turn: far more than a turn ever holds
const CROWDED = 11; // pieces on the board beyond which there is too much to try everything as deeply

/** Every way of spending the rest of this turn worth thinking about, best-looking first. */
function turns(ctx: Ctx, s: GameState, side: Side, w: Weights, beam: number): Line[] {
  const start: Line = { plan: [], state: s, score: evaluate(ctx, s, side, w) };
  const all: Line[] = [start];
  const seen = new Set([signature(s)]);
  let frontier = [start];
  for (let depth = 0; depth < MAX_STEPS && frontier.length; depth++) {
    const next: Line[] = [];
    for (const line of frontier) {
      if (line.state.phase !== 'play' || toPlay(line.state) !== side) continue;
      for (const step of steps(ctx, line.state)) {
        const key = signature(step.after);
        if (seen.has(key)) continue;
        seen.add(key);
        next.push({ plan: [...line.plan, step], state: step.after, score: evaluate(ctx, step.after, side, w) });
      }
    }
    next.sort((a, b) => b.score - a.score);
    // the first choice matters most: keep lines that open differently, not nine versions of one
    const openings = new Map<string, number>();
    const room = depth ? Math.max(1, Math.ceil(beam / 3)) : 1;
    frontier = [];
    for (const line of next) {
      const first = JSON.stringify(line.plan[0].actions);
      const n = openings.get(first) ?? 0;
      if (n >= room) continue;
      openings.set(first, n + 1);
      frontier.push(line);
      if (frontier.length >= beam) break;
    }
    // at the first step every opening is kept to be judged, not only the ones searched further
    all.push(...(depth ? frontier : next));
  }
  return all.sort((a, b) => b.score - a.score);
}

/** The side to play does whatever looks best, one thing at a time, then ends its turn. */
function playOut(ctx: Ctx, s: GameState, w: Weights): GameState {
  if (s.phase !== 'play') return s;
  const side = toPlay(s);
  let state = s;
  let score = evaluate(ctx, state, side, w);
  for (let i = 0; i < MAX_STEPS && state.phase === 'play' && toPlay(state) === side; i++) {
    let best: GameState | null = null;
    let bestScore = state.pending ? -Infinity : score + 0.01;
    for (const step of steps(ctx, state)) {
      const value = evaluate(ctx, step.after, side, w);
      if (value > bestScore) {
        best = step.after;
        bestScore = value;
      }
    }
    if (!best) break;
    state = best;
    score = bestScore;
  }
  return state.phase === 'play' ? apply(ctx, state, { type: 'endTurn' }).state : state;
}

/** Nobody may look at cards they have not been shown: the other hand, and what either draws next. */
function hide(s: GameState, side: Side): GameState {
  return { ...s, players: s.players.map((p, i) => ({ ...p, hand: i === side ? p.hand : [], deck: [] })) as unknown as GameState['players'] };
}

/** A turn the computer could take, with what it expects to come of it. */
export interface Choice {
  actions: Action[]; // the first thing to do
  score: number;
  idle: boolean; // ends the turn without doing anything
}

/** The turns worth considering, best first, each judged by the answer it would get. */
export function think(ctx: Ctx, s: GameState, w: Weights = BOT_WEIGHTS, depth: Depth = FULL): Choice[] {
  ctx = withoutLuck(ctx); // it plans on averages, not on knowing the dice
  const side = toPlay(s);
  const share = s.units.length > CROWDED ? 0.6 : 1; // keep a packed board from taking all day
  const lines = turns(ctx, hide(s, side), side, w, Math.ceil(depth.beam * share));

  // the best-looking turns, one for each way of starting, and doing nothing for comparison
  const picked: Line[] = [];
  const starts = new Set<string>();
  for (const line of lines) {
    if (!line.plan.length) continue;
    const first = JSON.stringify(line.plan[0].actions);
    if (starts.has(first)) continue;
    starts.add(first);
    picked.push(line);
    if (picked.length >= Math.ceil(depth.answers * share)) break;
  }
  if (!s.pending || !picked.length) picked.push(lines.find((l) => !l.plan.length)!);

  return picked
    .map((line): Choice => {
      let score = line.score;
      if (line.state.phase === 'play' && !line.state.pending) {
        // its turn ends, you answer, it follows up
        const answered = playOut(ctx, apply(ctx, line.state, { type: 'endTurn' }).state, w);
        const reply = evaluate(ctx, answered, side, w);
        if (reply <= -WIN) score = -WIN;
        else if (!depth.follow) score = line.score * 0.3 + reply * 0.7;
        else {
          const next = evaluate(ctx, playOut(ctx, answered, w), side, w);
          if (next >= WIN && reply < WIN) score = line.score * 0.3 + reply * 0.5 + 40; // a win is lined up
          else score = line.score * 0.25 + reply * 0.45 + Math.max(-1000, Math.min(next, WIN)) * 0.3;
        }
      }
      const actions = line.plan.length ? line.plan[0].actions : [{ type: 'endTurn' } as Action];
      return { actions, score, idle: !line.plan.length };
    })
    .sort((a, b) => b.score - a.score);
}

/**
 * How each level chooses from the ranked turns: how far below the best it will go (in the judge's points),
 * and how often it takes the first, second, third… of those. Hard always takes the first.
 */
const TASTE = {
  normal: { margin: 12, odds: [2, 4, 3, 1] }, // a good turn: seldom the very best
  easy: { margin: 32, odds: [0, 1, 3, 3, 3, 2] }, // an okay one: never the best while there is another
};
export function pick(choices: Choice[], level: Difficulty, rand: () => number = Math.random): Choice {
  const best = choices[0];
  // nobody passes up winning
  if (level === 'hard' || best.score >= WIN / 2) return best;
  const { margin, odds } = TASTE[level];
  const near = choices.filter((c) => c === best || (!c.idle && c.score >= best.score - margin));
  const pool = near.slice(0, odds.length);
  let roll = rand() * pool.reduce((sum, _, i) => sum + odds[i], 0);
  return pool.find((_, i) => (roll -= odds[i]) < 0) ?? best;
}

/** The next action(s) for the side to play. A move and its action come back together. */
export function chooseActions(ctx: Ctx, s: GameState, level: Difficulty = 'normal', rand: () => number = Math.random, w: Weights = BOT_WEIGHTS, depth: Depth = FULL): Action[] {
  if (s.phase === 'placeKing') return [{ type: 'placeKing', x: Math.floor(rand() * ctx.rules.width) }];
  const best = pick(think(ctx, s, w, depth), level, rand);

  // nothing better to do: swap out a card it can't afford yet
  const player = s.players[toPlay(s)];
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
  return worth(side) < worth(other(side));
}
