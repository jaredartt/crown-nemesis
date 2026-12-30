/** The rules engine: takes a state and an action, returns the next state plus the events to animate. */
import { buildDeck, drawOne, random, returnToDeck, reweigh } from './draw';
import { layout } from './obstacles';
import {
  abilitiesOf, abilityOptions, attackTargets, canAct, cardOf, cardsAlive, critChance, dist, distTo, hasKeyword, homeRow, inside, itemTargets, maxLife, meets, modifier, obstacleById, obstacleTargets, parryChance, protectTargets, reachable, reaches, selectTargets, silenced, stat, statusDef, statusesOf, summonTiles, taken, throwTiles, unitById,
} from './query';
import type { AbilityDef, Action, Ctx, Effect, GameEvent, GameState, HitKind, Luck, PlayerState, Side, Trigger, Unit } from './types';

export interface DeckList {
  kingId: string;
  cards: string[];
}

export interface Step {
  state: GameState;
  events: GameEvent[];
}

interface Run {
  ctx: Ctx;
  s: GameState;
  events: GameEvent[];
  depth: number;
}

export const cloneState = (s: GameState): GameState => ({
  ...s,
  players: s.players.map((p) => ({ ...p, hand: [...p.hand], deck: p.deck.map((c) => ({ ...c })) })) as [PlayerState, PlayerState],
  units: s.units.map((u) => ({ ...u, statuses: u.statuses.map((x) => ({ ...x })), buffs: u.buffs.map((b) => ({ ...b })) })),
  obstacles: s.obstacles.map((o) => ({ ...o })),
  ...(s.pending ? { pending: { ...s.pending } } : {}),
});

export function newGame(ctx: Ctx, decks: [DeckList, DeckList], seed = Date.now() | 0, first?: Side): Step {
  const s: GameState = {
    turn: 0,
    active: 0,
    first: 0,
    phase: 'placeKing',
    winner: null,
    players: [] as unknown as [PlayerState, PlayerState],
    units: [],
    obstacles: [],
    nextUid: 1,
    seed,
  };
  s.obstacles = layout(ctx.rules, s);
  s.first = first ?? (random(s) < 0.5 ? 0 : 1);
  s.active = s.first; // who places a king, and later plays, first
  s.players = decks.map((d) => {
    const p: PlayerState = { coins: 0, hand: [], cycles: 0, kingId: d.kingId, deck: [] };
    p.deck = buildDeck(s, d.cards.filter((id) => ctx.lib[id] && ctx.lib[id].type !== 'king'));
    for (let i = 0; i < ctx.rules.handSize; i++) drawOne(s, p);
    return p;
  }) as [PlayerState, PlayerState];
  return { state: s, events: [] };
}

export function apply(ctx: Ctx, state: GameState, action: Action): Step {
  const r: Run = { ctx, s: cloneState(state), events: [], depth: 0 };
  const s = r.s;
  if (s.phase === 'over') return { state, events: [] };

  if (action.type === 'placeKing') {
    if (s.phase !== 'placeKing' || !inside(ctx, action.x, 0)) return { state, events: [] };
    spawn(r, s.players[s.active].kingId, s.active, action.x, homeRow(ctx, s.active), true, true);
    if (s.units.length < 2) s.active = s.active === 0 ? 1 : 0; // the other king is still to come
    else {
      s.phase = 'play';
      startTurn(r, s.first);
    }
    return { state: s, events: r.events };
  }
  if (s.phase !== 'play') return { state, events: [] };
  const illegal = () => ({ state, events: [] as GameEvent[] });

  // a card in the air has to come down before anything else happens
  if (action.type === 'throw') {
    if (!s.pending || !throwTiles(ctx, s).some(([x, y]) => x === action.x && y === action.y)) return illegal();
    land(r, action.x, action.y);
    settle(r);
    return { state: s, events: r.events };
  }
  if (s.pending) {
    // passing on the choice (or running out of time) leaves the card where it stands
    if (action.type !== 'endTurn') return illegal();
    s.pending = null;
    return { state: s, events: r.events };
  }

  const side = s.active;
  const player = s.players[side];

  switch (action.type) {
    case 'summon': {
      const card = ctx.lib[action.cardId];
      const index = player.hand.indexOf(action.cardId);
      if (index < 0 || !card || card.type === 'item' || card.cost > player.coins) return illegal();
      if (!summonTiles(ctx, s, side).some(([x, y]) => x === action.x && y === action.y)) return illegal();
      player.hand.splice(index, 1);
      player.coins -= card.cost;
      reweigh(player);
      const unit = spawn(r, card.id, side, action.x, action.y, true, card.keywords.includes('rush'));
      trigger(r, unit, 'summon');
      break;
    }
    case 'item': {
      const card = ctx.lib[action.cardId];
      const index = player.hand.indexOf(action.cardId);
      const target = unitById(s, action.target);
      if (index < 0 || !card?.ability || card.type !== 'item' || card.cost > player.coins || !target) return illegal();
      if (!itemTargets(ctx, s, side, card.id).some((t) => t.uid === target.uid)) return illegal();
      player.hand.splice(index, 1);
      player.coins -= card.cost;
      reweigh(player);
      returnToDeck(player, card.id);
      r.events.push({ type: 'item', side, cardId: card.id, target: target.uid });
      const lands = card.ability.effects.filter((e) => !e.if || e.if.every((c) => meets(ctx, c, target, target)));
      for (const e of lands) applyEffect(r, e, null, side, target, 'item');
      break;
    }
    case 'move': {
      const u = unitById(s, action.uid);
      if (!u || u.owner !== side || u.moved || !canAct(ctx, u)) return illegal();
      const path = reachable(ctx, s, u).get(`${action.x},${action.y}`);
      if (!path) return illegal();
      u.x = action.x;
      u.y = action.y;
      u.moved = true;
      r.events.push({ type: 'move', uid: u.uid, path });
      spring(r, u);
      break;
    }
    case 'attack': {
      const u = unitById(s, action.uid);
      if (!u || u.owner !== side || !canAct(ctx, u)) return illegal();
      const rock = obstacleById(s, action.target);
      if (rock) {
        if (!obstacleTargets(ctx, s, u).some((o) => o.uid === rock.uid)) return illegal();
        u.acted = u.moved = true;
        batter(r, u, rock.uid);
        backlash(r, u);
        break;
      }
      const t = unitById(s, action.target);
      if (!t) return illegal();
      if (!attackTargets(ctx, s, u).some((x) => x.uid === t.uid)) return illegal();
      u.acted = u.moved = true;
      // a card in cover lets the rock beside it take the whole attack
      const cover = hasKeyword(ctx, s, t, 'shelter') ? s.obstacles.find((o) => distTo(t, o) === 1) : undefined;
      if (cover) batter(r, u, cover.uid);
      else fight(r, u, t);
      backlash(r, u);
      break;
    }
    case 'ability': {
      const u = unitById(s, action.uid);
      if (!u || u.owner !== side || !canAct(ctx, u)) return illegal();
      const opts = abilityOptions(ctx, s, u);
      if (!opts) return illegal();
      const ab = cardOf(ctx, u).ability!;
      let picked: Unit[] = [];
      let tile: [number, number] | undefined;
      if (ab.who === 'chosen' || ab.who === 'two') {
        const wanted = ab.who === 'two' ? [action.target, action.target2] : [action.target];
        picked = wanted.flatMap((uid) => opts.units.filter((t) => t.uid === uid));
        if (picked.length !== wanted.length || new Set(wanted).size !== wanted.length) return illegal();
      }
      if (ab.who === 'tile') {
        tile = opts.tiles.find(([x, y]) => x === action.x && y === action.y);
        if (!tile) return illegal();
      }
      u.acted = u.moved = true;
      u.readyTurn = s.turn + ab.cooldown * 2 + (ab.cooldown ? 1 : 0);
      tally(u, 0);
      runAbility(r, u, ab, picked, undefined, tile, false);
      backlash(r, u);
      break;
    }
    case 'defend': {
      const u = unitById(s, action.uid);
      if (!u || u.owner !== side || !canAct(ctx, u)) return illegal();
      const ally = protectTargets(ctx, s, u).find((t) => t.uid === action.target);
      if (!ally) return illegal();
      u.acted = u.moved = true;
      const id = ctx.rules.guardStatus;
      ally.statuses = [...ally.statuses.filter((x) => x.id !== id), { id, at: s.turn }];
      r.events.push({ type: 'status', to: ally.uid, status: id, on: true });
      break;
    }
    case 'wait': {
      const u = unitById(s, action.uid);
      if (!u || u.owner !== side || u.acted) return illegal();
      u.acted = u.moved = true;
      break;
    }
    case 'cycle': {
      const index = player.hand.indexOf(action.cardId);
      if (index < 0 || player.cycles >= ctx.rules.cyclesPerTurn || !player.deck.length) return illegal();
      player.cycles++;
      player.hand.splice(index, 1);
      reweigh(player);
      player.deck.push({ id: action.cardId, w: 1 });
      const drawn = drawOne(s, player);
      if (drawn) r.events.push({ type: 'draw', side, cardId: drawn });
      break;
    }
    case 'endTurn':
      endTurn(r);
      break;
  }
  settle(r);
  return { state: s, events: r.events };
}

function spawn(r: Run, cardId: string, owner: Side, x: number, y: number, fromHand: boolean, ready: boolean): Unit {
  const card = r.ctx.lib[cardId];
  const unit: Unit = {
    uid: r.s.nextUid++,
    cardId,
    owner,
    x,
    y,
    life: card.life,
    statuses: [],
    buffs: [],
    moved: !ready,
    acted: !ready,
    readyTurn: 0,
    ...(card.walkable ? { trap: true } : {}),
  };
  r.s.units.push(unit);
  r.events.push({ type: 'summon', uid: unit.uid, side: owner, cardId, x, y, fromHand });
  return unit;
}

function startTurn(r: Run, side: Side) {
  const { s, ctx } = r;
  s.active = side;
  s.turn++;
  const player = s.players[side];
  r.events.push({ type: 'turnStart', side, turn: s.turn });
  player.coins += ctx.rules.coinsPerTurn;
  player.cycles = 0;
  r.events.push({ type: 'coins', side, amount: ctx.rules.coinsPerTurn });
  while (player.hand.length < ctx.rules.handSize) {
    const id = drawOne(s, player);
    if (!id) break;
    r.events.push({ type: 'draw', side, cardId: id });
  }
  const mine = s.units.filter((u) => u.owner === side);
  for (const u of mine) {
    u.moved = u.acted = false;
    expire(r, u, 'ownerTurnStart');
  }
  for (const u of mine) {
    if (u.life <= 0) continue;
    for (const def of statusesOf(ctx, u)) {
      const toll = def.turnStartDamage + share(ctx, u, def.turnStartPct);
      if (toll > 0) hurt(r, u, toll, null, 'status', def.id);
    }
  }
  settle(r);
  for (const u of s.units.filter((x) => x.owner === side)) trigger(r, u, 'turnStart');
  settle(r);
}

function endTurn(r: Run) {
  const { s } = r;
  const side = s.active;
  for (const u of s.units.filter((x) => x.owner === side)) trigger(r, u, 'turnEnd');
  settle(r);
  if (r.s.winner !== null) return;
  for (const u of s.units.filter((x) => x.owner === side)) {
    expire(r, u, 'ownerTurnEnd');
    u.buffs = u.buffs.filter((b) => b.until === null || b.until > s.turn);
  }
  // the last turn is over: whoever has more cards alive has it
  const limit = r.ctx.rules.turnLimit;
  if (limit > 0 && s.turn >= limit) {
    const [mine, theirs] = [cardsAlive(r.ctx, s, 0), cardsAlive(r.ctx, s, 1)];
    s.phase = 'over';
    s.byLimit = true;
    s.winner = mine === theirs ? null : mine > theirs ? 0 : 1;
    r.events.push({ type: 'limit', turns: limit });
    if (s.winner !== null) r.events.push({ type: 'win', side: s.winner });
    return;
  }
  startTurn(r, side === 0 ? 1 : 0);
}

function expire(r: Run, u: Unit, when: 'ownerTurnStart' | 'ownerTurnEnd') {
  u.statuses = u.statuses.filter((inst) => {
    const def = statusDef(r.ctx, inst.id);
    const gone = def?.expires === when && inst.at < r.s.turn;
    if (gone) r.events.push({ type: 'status', to: u.uid, status: inst.id, on: false });
    return !gone;
  });
}

/** Lower life directly (status ticks and final damage both end here). */
function hurt(r: Run, u: Unit, amount: number, from: number | null, kind: HitKind, status?: string, luck?: Luck) {
  u.life = Math.max(0, u.life - amount);
  r.events.push({ type: 'hit', from, to: u.uid, amount, life: u.life, kind, status, luck });
}

/** Attack or ability damage, with auras, Broken and Protected applied. Halves round up. */
export function damageAmount(ctx: Ctx, s: GameState, source: Unit | null, target: Unit, base: number): number {
  if (base <= 0) return 0;
  let amount = base + modifier(ctx, s, target, 'damageTaken', source ?? undefined);
  if (source) amount += modifier(ctx, s, source, 'damageDealt', target);
  const defs = statusesOf(ctx, target);
  for (const d of defs) amount += d.bonusDamageTaken;
  for (const d of defs) amount = Math.ceil(amount * d.damageTakenMultiplier);
  const percent = modifier(ctx, s, target, 'damageTakenPct', source ?? undefined);
  if (percent) amount = Math.ceil((amount * (100 + percent)) / 100);
  return Math.max(0, amount);
}

/** A roll of the match's own dice, so every player of an online game sees the same luck. */
const lucky = (s: GameState, chance: number) => chance > 0 && random(s) < chance;

/** What a hit or heal on a unit comes to: its number, give or take the roll of the match's dice. */
function rolled(r: Run, amount: number, uid: number) {
  const spread = r.ctx.rules.variance;
  if (amount <= 0 || spread <= 0) return Math.max(0, amount);
  const roll = r.ctx.roll ? r.ctx.roll(uid) : Math.floor(random(r.s) * (spread * 2 + 1)) - spread;
  return Math.max(0, amount + roll);
}

/** A share of a card's whole life, never rounded away to nothing. */
const share = (ctx: Ctx, u: Unit, percent?: number) => (percent ? Math.max(1, Math.round((maxLife(ctx, u) * percent) / 100)) : 0);

/** What attacking, or using an ability, costs a card that is burning. */
function backlash(r: Run, u: Unit) {
  if (u.life <= 0) return;
  for (const def of statusesOf(r.ctx, u)) {
    const toll = def.strikeSelfDamage + share(r.ctx, u, def.strikeSelfPct);
    if (toll > 0) hurt(r, u, toll, null, 'status', def.id);
  }
}

/**
 * One blow. It may be parried (returns true); any blow that lands may be critical.
 * `block` says whether the parry is rolled for, certain, or impossible.
 */
function strike(r: Run, a: Unit, d: Unit, base: number, kind: 'attack' | 'counter', block: 'roll' | 'sure' | 'never') {
  const parried = block === 'sure' || (block === 'roll' && lucky(r.s, parryChance(r.ctx, d)));
  const crit = !parried && base > 0 && lucky(r.s, critChance(r.ctx, r.s, a));
  const power = crit ? Math.ceil(base * (1 + r.ctx.rules.critBonus)) : base;
  hurt(r, d, parried ? 0 : rolled(r, damageAmount(r.ctx, r.s, a, d, power), d.uid), a.uid, kind, undefined, parried ? 'parry' : crit ? 'crit' : undefined);
  if (parried) return true;
  trigger(r, a, 'onHit', d);
  trigger(r, d, 'onHurt', a);
  if (d.life <= 0 && a.life > 0) trigger(r, a, 'onKill', d);
  return false;
}

export function canCounter(ctx: Ctx, s: GameState, defender: Unit, attacker: Unit): boolean {
  return (
    defender.life > 0 &&
    attacker.life > 0 &&
    stat(ctx, s, defender, 'strength') > 0 &&
    reaches(ctx, s, defender.owner, defender, attacker, stat(ctx, s, defender, 'reach')) &&
    !statusesOf(ctx, defender).some((x) => x.blocksAction || x.noCounter) &&
    !hasKeyword(ctx, s, attacker, 'noCounter')
  );
}

/** A blow against something that cannot hit back. */
function batter(r: Run, a: Unit, uid: number) {
  const rock = obstacleById(r.s, uid)!;
  r.events.push({ type: 'attack', uid: a.uid, target: uid });
  const blows = hasKeyword(r.ctx, r.s, a, 'doubleStrike') ? 2 : 1;
  for (let i = 0; i < blows && rock.life > 0; i++) chip(r, a, uid, stat(r.ctx, r.s, a, 'strength'), 'attack');
}

/** One blow against a rock, which crumbles when it has no life left. */
function chip(r: Run, a: Unit, uid: number, base: number, kind: 'attack' | 'counter') {
  const rock = obstacleById(r.s, uid)!;
  const amount = rolled(r, base, uid);
  rock.life = Math.max(0, rock.life - amount);
  r.events.push({ type: 'hit', from: a.uid, to: uid, amount, life: rock.life, kind });
  if (rock.life <= 0) {
    r.s.obstacles = r.s.obstacles.filter((o) => o.uid !== uid);
    r.events.push({ type: 'crumble', uid });
  }
}

function fight(r: Run, a: Unit, d: Unit) {
  const { ctx, s } = r;
  r.events.push({ type: 'attack', uid: a.uid, target: d.uid });
  d.hits = d.hitTurn === s.turn ? (d.hits ?? 0) + 1 : 1;
  d.hitTurn = s.turn;
  const answerTo = (u: Unit) => Math.ceil(stat(ctx, s, u, 'strength') * ctx.rules.counterRatio);
  let countered = false; // one answer per fight
  const counter = () => {
    if (countered || !canCounter(ctx, s, d, a)) return;
    countered = true;
    answer(d, a, 'never');
  };
  /** A blow struck back. A card in cover lets the rock beside it take this one too. */
  function answer(from: Unit, to: Unit, how: 'roll' | 'sure' | 'never') {
    const rock = hasKeyword(ctx, s, to, 'shelter') ? s.obstacles.find((o) => distTo(to, o) === 1) : undefined;
    if (!rock) return strike(r, from, to, answerTo(from), 'counter', how);
    chip(r, from, rock.uid, answerTo(from), 'counter');
    return false;
  }
  // however long the two trade, neither blocks more than this many blows in one fight
  const PARRIES = 4;
  const blocked = new Map<number, number>();
  const block = (u: Unit, how: 'roll' | 'sure') => ((blocked.get(u.uid) ?? 0) >= PARRIES ? 'never' : how);
  const count = (u: Unit) => blocked.set(u.uid, (blocked.get(u.uid) ?? 0) + 1);
  /** A blocked blow is answered at once, and that answer can be blocked in turn, back and forth. */
  const trade = () => {
    let from = d;
    let to = a;
    for (let i = 0; i < 2 * PARRIES && canCounter(ctx, s, from, to); i++) {
      countered = true;
      if (!answer(from, to, block(to, hasKeyword(ctx, s, to, 'parryAll') ? 'sure' : 'roll'))) break;
      count(to);
      trigger(r, from, 'onParried', to);
      [from, to] = [to, from];
    }
  };
  if (hasKeyword(ctx, s, d, 'strikeFirst') && !hasKeyword(ctx, s, a, 'strikeFirst')) counter();
  const blows = hasKeyword(ctx, s, a, 'doubleStrike') ? 2 : 1;
  for (let i = 0; i < blows && a.life > 0 && d.life > 0; i++) {
    if (!strike(r, a, d, stat(ctx, s, a, 'strength'), 'attack', block(d, 'roll'))) continue;
    count(d);
    trigger(r, a, 'onParried', d);
    if (!countered && d.life > 0) trade();
  }
  counter();
}

/** Count one more use of a card's n-th ability. */
function tally(u: Unit, n: number) {
  const fires = [...(u.fires ?? [])];
  fires[n] = (fires[n] ?? 0) + 1;
  u.fires = fires;
}

function trigger(r: Run, u: Unit, when: Trigger, foe?: Unit) {
  abilitiesOf(cardOf(r.ctx, u)).forEach((ab, n) => {
    if (ab.kind !== 'passive' || ab.when !== when) return;
    if (u.life <= 0 && when !== 'onDeath' && when !== 'onHurt') return;
    if (ab.limit && (u.fires?.[n] ?? 0) >= ab.limit) return;
    if (silenced(r.ctx, r.s, u) || r.depth > 6) return;
    r.depth++;
    if (runAbility(r, u, ab, [], foe, undefined, true)) tally(u, n);
    r.depth--;
  });
}

/** Do what an ability does. False if there was nothing for it to do. */
function runAbility(r: Run, u: Unit, ab: AbilityDef, picked: Unit[], foe: Unit | undefined, tile: [number, number] | undefined, passive: boolean): boolean {
  const targets = (ab.who === 'two' ? picked : selectTargets(r.ctx, r.s, u, ab, picked[0], foe)).filter((t) => t.life > 0);
  const global = ab.effects.some((e) => e.type === 'coins' || e.type === 'draw' || e.type === 'summon');
  if (!targets.length && !global) return false;
  // who each effect is for, settled before any of them changes anything
  const aimed = ab.effects.map((e) => (e.if ? targets.filter((t) => e.if!.every((c) => meets(r.ctx, c, t, u))) : targets));
  const changes = ab.effects.some((e, i) => aimed[i].some((t) => wouldChange(r.ctx, e, t)));
  if (passive && !changes && !global) return false;
  r.events.push({ type: 'ability', uid: u.uid, name: ab.name, targets: targets.map((t) => t.uid), passive });
  ab.effects.forEach((e, i) => {
    if (e.type === 'coins' || e.type === 'draw') applyEffect(r, e, u, u.owner, null, 'ability');
    else if (e.type === 'summon') {
      const spot = tile ?? freeNeighbour(r, u);
      if (spot && r.ctx.lib[e.cardId] && !taken(r.s, spot[0], spot[1])) spawn(r, e.cardId, u.owner, spot[0], spot[1], false, false);
    } else if (e.type === 'swap') swap(r, aimed[i]);
    else for (const t of aimed[i]) if (t.life > 0) applyEffect(r, e, u, u.owner, t, 'ability');
  });
  return true;
}

function swap(r: Run, pair: Unit[]) {
  if (pair.length !== 2) return;
  const [p, q] = pair;
  const from: [number, number] = [p.x, p.y];
  const to: [number, number] = [q.x, q.y];
  [p.x, p.y] = to;
  [q.x, q.y] = from;
  r.events.push({ type: 'move', uid: p.uid, path: [from, to] }, { type: 'move', uid: q.uid, path: [to, from] });
}

/** A card has ended its move on a walkable one. */
function spring(r: Run, mover: Unit) {
  const trap = r.s.units.find((o) => o.trap && o.life > 0 && o.uid !== mover.uid && o.x === mover.x && o.y === mover.y);
  if (!trap) return;
  trigger(r, trap, 'onStep', mover);
  // a mine is spent by whoever treads on it; a gale stays where it is
  if (!cardOf(r.ctx, trap).oneUse || !r.s.units.includes(trap)) return;
  r.s.units = r.s.units.filter((u) => u !== trap);
  r.events.push({ type: 'death', uid: trap.uid, cardId: trap.cardId, side: trap.owner });
}

/** Set a thrown card down on the chosen tile, which may have a surprise of its own. */
function land(r: Run, x: number, y: number) {
  const u = unitById(r.s, r.s.pending!.uid)!;
  r.events.push({ type: 'move', uid: u.uid, path: [[u.x, u.y], [x, y]] });
  u.x = x;
  u.y = y;
  r.s.pending = null;
  spring(r, u);
}

function wouldChange(ctx: Ctx, e: Effect, t: Unit) {
  if (e.type === 'heal') return t.life < maxLife(ctx, t);
  if (e.type === 'status') return !t.statuses.some((x) => x.id === e.status);
  if (e.type === 'cleanse') return statusesOf(ctx, t).some((d) => d.negative);
  return true;
}

function freeNeighbour(r: Run, u: Unit): [number, number] | undefined {
  for (const [dx, dy] of [[0, u.owner === 0 ? -1 : 1], [-1, 0], [1, 0], [0, u.owner === 0 ? 1 : -1]]) {
    const x = u.x + dx;
    const y = u.y + dy;
    if (inside(r.ctx, x, y) && !taken(r.s, x, y)) return [x, y];
  }
}

function applyEffect(r: Run, e: Effect, source: Unit | null, side: Side, t: Unit | null, kind: 'ability' | 'item') {
  const { ctx, s } = r;
  const player = s.players[side];
  if (e.type === 'coins') {
    player.coins = Math.max(0, player.coins + e.amount);
    r.events.push({ type: 'coins', side, amount: e.amount });
    return;
  }
  if (e.type === 'draw') {
    for (let i = 0; i < e.amount && player.hand.length < ctx.rules.handSize; i++) {
      const id = drawOne(s, player);
      if (id) r.events.push({ type: 'draw', side, cardId: id });
    }
    return;
  }
  if (!t) return;
  switch (e.type) {
    case 'damage':
      hurt(r, t, rolled(r, damageAmount(ctx, s, source, t, e.amount), t.uid), source?.uid ?? null, kind);
      break;
    case 'heal': {
      const healed = Math.min(rolled(r, e.amount, t.uid), maxLife(ctx, t) - t.life);
      if (healed > 0) {
        t.life += healed;
        r.events.push({ type: 'heal', to: t.uid, amount: healed, life: t.life });
      }
      break;
    }
    case 'status': {
      if (!statusDef(ctx, e.status)) break;
      if (e.status === ctx.rules.guardStatus && source?.uid === t.uid) break; // no shielding yourself
      const existing = t.statuses.find((x) => x.id === e.status);
      if (existing) existing.at = s.turn;
      else {
        t.statuses.push({ id: e.status, at: s.turn });
        r.events.push({ type: 'status', to: t.uid, status: e.status, on: true });
      }
      break;
    }
    case 'cleanse':
      for (const def of statusesOf(ctx, t).filter((d) => d.negative)) {
        t.statuses = t.statuses.filter((x) => x.id !== def.id);
        r.events.push({ type: 'status', to: t.uid, status: def.id, on: false });
      }
      break;
    case 'stat':
      t.buffs.push({ stat: e.stat, amount: e.amount, until: e.duration === 'turn' ? s.turn : null });
      if (e.stat === 'life') t.life = Math.max(1, t.life + e.amount);
      r.events.push({ type: 'buff', to: t.uid, stat: e.stat, amount: e.amount });
      break;
    case 'push': {
      if (!source) break;
      const dx = Math.sign(t.x - source.x);
      const dy = dx !== 0 && Math.abs(t.x - source.x) >= Math.abs(t.y - source.y) ? 0 : Math.sign(t.y - source.y);
      const sx = dy === 0 ? dx : 0;
      const path: [number, number][] = [[t.x, t.y]];
      for (let i = 0; i < e.distance; i++) {
        const x = t.x + sx;
        const y = t.y + dy;
        if (!inside(ctx, x, y) || taken(s, x, y)) break;
        t.x = x;
        t.y = y;
        path.push([x, y]);
      }
      if (path.length > 1) r.events.push({ type: 'move', uid: t.uid, path });
      break;
    }
    case 'refresh':
      t.acted = t.moved = false;
      break;
    case 'strike': {
      if (!source) break;
      const base = Math.ceil((stat(ctx, s, source, 'strength') * e.percent) / 100);
      hurt(r, t, rolled(r, damageAmount(ctx, s, source, t, base), t.uid), source.uid, kind);
      break;
    }
    case 'throw': {
      if (!source) break;
      s.pending = { side: source.owner, uid: t.uid, by: source.uid, distance: e.distance };
      if (!throwTiles(ctx, s).length) s.pending = null;
      break;
    }
  }
}

/** Remove the fallen, fire their triggers and check for a winner. A card that falls is gone for good. */
function settle(r: Run) {
  const { s, ctx } = r;
  for (let guard = 0; guard < 10; guard++) {
    const dead = s.units.filter((u) => u.life <= 0);
    if (!dead.length) break;
    s.units = s.units.filter((u) => u.life > 0);
    for (const u of dead) {
      r.events.push({ type: 'death', uid: u.uid, cardId: u.cardId, side: u.owner });
      if (cardOf(ctx, u).type === 'king' && s.winner === null) s.winner = u.owner === 0 ? 1 : 0;
    }
    for (const u of dead) {
      trigger(r, u, 'onDeath');
      // a wall or a bomb going is not the loss of an ally
      if (cardOf(ctx, u).type !== 'structure') for (const ally of s.units.filter((a) => a.owner === u.owner && a.life > 0)) trigger(r, ally, 'onAllyDeath');
    }
  }
  if (s.pending && (s.winner !== null || !unitById(s, s.pending.uid))) s.pending = null;
  if (s.winner !== null && s.phase !== 'over') {
    s.phase = 'over';
    r.events.push({ type: 'win', side: s.winner });
  }
}
