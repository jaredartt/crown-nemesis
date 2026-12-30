import { describe, expect, it } from 'vitest';
import { DEFAULT_LIBRARY } from '../src/data/cards';
import { PRACTICE } from './practice';
import { botTakesDraw, chooseActions, randomDeck } from '../src/engine/ai';
import { describeAbility } from '../src/engine/describe';
import { drawOdds } from '../src/engine/draw';
import { apply, newGame, canCounter } from '../src/engine/game';
import { layout, tilesOf } from '../src/engine/obstacles';
import { abilitiesOf, attackTargets, cardsAlive, itemTargets, obstacleTargets, reachable, summonTiles, threatTiles } from '../src/engine/query';
import { DEFAULT_RULES, withoutLuck } from '../src/engine/rules';
import type { Action, CardDef, Condition, Ctx, Effect, GameState, Side, Unit } from '../src/engine/types';
import { inLife, refill, scaleCard, scaleRules, upgrade } from '../src/store/migrate';

// exact numbers are checked with luck switched off; luck has tests of its own
// no published card is an item, but the Workshop can make one, so the rules are tried on two stand-ins
const item = (id: string, effects: Effect[], conditions: Condition[] = []): CardDef => ({
  ...PRACTICE.marin, id, name: id, type: 'item', cost: 2, speed: 0, reach: 0, life: 0, strength: 0,
  ability: { ...PRACTICE.marin.ability!, who: 'chosen', side: effects[0].type === 'heal' ? 'ally' : 'enemy', effects, conditions },
});
const lib = {
  ...PRACTICE,
  potion: item('potion', [{ type: 'heal', amount: 45 }]),
  vial: item('vial', [{ type: 'damage', amount: 10 }], [{ type: 'notCardType', cardType: 'king' }]),
  archer: { ...PRACTICE.marin, id: 'archer', type: 'unit', reach: 2, life: 60, strength: 20, keywords: [], ability: null } as CardDef,
};
const ctx: Ctx = withoutLuck({ lib, rules: DEFAULT_RULES });
const deck = { kingId: 'dereo', cards: ['shu', 'mako', 'keidos', 'potion', 'staccata', 'dorme', 'eva', 'fey', 'lium', 'wuzu', 'nara', 'marin', 'umiro', 'lumea', 'veyl'] };

function fresh(): GameState {
  const g = newGame(ctx, [deck, deck], 7, 0).state;
  const mine = apply(ctx, g, { type: 'placeKing', x: 1 }).state;
  return apply(ctx, mine, { type: 'placeKing', x: 2 }).state;
}

/** Put a unit straight onto the board for a test. */
function put(s: GameState, cardId: string, owner: Side, x: number, y: number): Unit {
  const card = ctx.lib[cardId];
  const u: Unit = { uid: s.nextUid++, cardId, owner, x, y, life: card.life, statuses: [], buffs: [], moved: false, acted: false, readyTurn: 0 };
  s.units.push(u);
  return u;
}

function arena(): GameState {
  const s = fresh();
  s.units = [];
  put(s, 'stelaris', 0, 0, 4);
  put(s, 'stelaris', 1, 3, 0);
  return s;
}

const run = (s: GameState, a: Action) => apply(ctx, s, a).state;
const get = (s: GameState, uid: number) => s.units.find((u) => u.uid === uid)!;

describe('attacks go round rocks and enemies', () => {
  const sees = (s: GameState, a: Unit) => attackTargets(ctx, s, a).map((u) => u.uid);

  it('cannot shoot straight through an enemy, but can past an ally', () => {
    const s = arena();
    const archer = put(s, 'archer', 0, 1, 3);
    const far = put(s, 'archer', 1, 1, 1);
    expect(sees(s, archer)).toContain(far.uid);
    const between = put(s, 'archer', 0, 1, 2);
    expect(sees(s, archer)).toContain(far.uid); // an ally is no bar
    between.owner = 1;
    expect(sees(s, archer)).toEqual([between.uid]);
    expect(threatTiles(ctx, { ...s, units: [{ ...archer, moved: true }, between] }, 0).size).toBeGreaterThan(0);
  });

  it('gets round a corner while one side of it is open', () => {
    const s = arena();
    const archer = put(s, 'archer', 0, 1, 2);
    const far = put(s, 'archer', 1, 2, 1);
    put(s, 'archer', 1, 1, 1);
    expect(sees(s, archer)).toContain(far.uid);
    s.obstacles = [{ uid: 90, kind: 'rock', x: 2, y: 2, w: 1, h: 1, life: 50 }];
    expect(sees(s, archer)).not.toContain(far.uid);
  });

  it('is answered only if the other card has a way back', () => {
    const s = arena();
    const archer = put(s, 'archer', 0, 1, 3);
    const far = put(s, 'archer', 1, 1, 1);
    // the shooter's own card in between stops the answer, not the shot
    put(s, 'archer', 0, 1, 2);
    const after = run(s, { type: 'attack', uid: archer.uid, target: far.uid });
    expect(get(after, far.uid).life).toBeLessThan(60);
    expect(get(after, archer.uid).life).toBe(60);
  });

  it('can be switched off in the rules', () => {
    const s = arena();
    const archer = put(s, 'archer', 0, 1, 3);
    const far = put(s, 'archer', 1, 1, 1);
    put(s, 'archer', 1, 1, 2);
    const open = { ...ctx, rules: { ...ctx.rules, blockedShots: false } };
    expect(attackTargets(open, s, archer).map((u) => u.uid)).toContain(far.uid);
  });
});

describe('setup and turns', () => {
  it('deals four cards, three coins, and one king each on the home rows', () => {
    const s = fresh();
    expect(s.players[0].hand).toHaveLength(4);
    expect(s.players[1].hand).toHaveLength(4);
    expect(s.players[0].coins).toBe(3);
    expect(s.players[1].coins).toBe(0);
    expect(s.units.map((u) => u.y).sort()).toEqual([0, 4]);
  });

  it('accumulates coins and passes the turn', () => {
    let s = fresh();
    s = run(s, { type: 'endTurn' });
    s = run(s, { type: 'endTurn' });
    expect(s.active).toBe(0);
    expect(s.players[0].coins).toBe(6);
  });

  it('only summons next to an ally, and the newcomer waits a turn', () => {
    const s = fresh();
    s.players[0].coins = 10;
    s.players[0].hand = ['shu'];
    expect(apply(ctx, s, { type: 'summon', cardId: 'shu', x: 3, y: 1 }).events).toHaveLength(0);
    const [x, y] = summonTiles(ctx, s, 0)[0];
    const next = run(s, { type: 'summon', cardId: 'shu', x, y });
    expect(next.units.find((u) => u.cardId === 'shu')!.acted).toBe(true);
    expect(next.players[0].hand).not.toContain('shu');
  });

  it('lets a rush card act at once', () => {
    const s = fresh();
    s.players[0].coins = 10;
    s.players[0].hand = ['mako'];
    const [x, y] = summonTiles(ctx, s, 0)[0];
    expect(run(s, { type: 'summon', cardId: 'mako', x, y }).units.find((u) => u.cardId === 'mako')!.acted).toBe(false);
  });
});

describe('combat', () => {
  it('deals full strength and counters with half, rounded up', () => {
    const s = arena();
    const a = put(s, 'shu', 0, 1, 2); // strength 10, life 55
    const d = put(s, 'keidos', 1, 1, 1); // strength 35, life 80
    const n = run(s, { type: 'attack', uid: a.uid, target: d.uid });
    expect(get(n, d.uid).life).toBe(70);
    expect(get(n, a.uid).life).toBe(37); // ceil(35 / 2) = 18
  });

  it('does not counter beyond the defender reach', () => {
    const s = arena();
    const a = put(s, 'fey', 0, 1, 4); // reach 3
    const d = put(s, 'keidos', 1, 1, 1); // reach 1
    const n = run(s, { type: 'attack', uid: a.uid, target: d.uid });
    expect(get(n, a.uid).life).toBe(60);
  });

  it('takes a quarter off damage against a protected target, rounding up', () => {
    const s = arena();
    const a = put(s, 'mako', 0, 1, 2); // strength 30
    const d = put(s, 'wuzu', 1, 1, 1); // life 80
    d.statuses.push({ id: 'protected', at: 1 });
    const n = run(s, { type: 'attack', uid: a.uid, target: d.uid });
    expect(get(n, d.uid).life).toBe(57); // 30 less a quarter is 22.5, so 23
  });

  it('adds a quarter against broken, burns the attacker, and poisons at turn start', () => {
    let s = arena();
    const a = put(s, 'mako', 0, 1, 2);
    a.statuses.push({ id: 'burned', at: 1 });
    const d = put(s, 'wuzu', 1, 1, 1);
    d.statuses.push({ id: 'broken', at: 1 }, { id: 'poisoned', at: 1 });
    s = run(s, { type: 'attack', uid: a.uid, target: d.uid });
    expect(get(s, d.uid).life).toBe(42); // 80 - (30 + a quarter, rounded up)
    expect(get(s, a.uid).life).toBe(14); // 40 - 8 burn (20% of its life) - 18 counter
    s = run(s, { type: 'endTurn' });
    expect(get(s, d.uid).life).toBe(48); // poison takes 4 (5% of its life), then Wuzu's own passive heals 10
  });

  it('never brings a fallen card back', () => {
    const s = arena();
    const a = put(s, 'mako', 0, 1, 2);
    const d = put(s, 'dorme', 1, 1, 1);
    d.life = 1;
    const before = s.players[1].deck.length;
    const n = run(s, { type: 'attack', uid: a.uid, target: d.uid });
    expect(n.units.some((u) => u.uid === d.uid)).toBe(false);
    expect(n.players[1].deck.length).toBe(before);
    expect(cardsAlive(ctx, n, 1)).toBe(cardsAlive(ctx, s, 1) - 1);
  });

  it('wins when the enemy king falls', () => {
    const s = arena();
    const king = s.units.find((u) => u.owner === 1)!;
    king.life = 1;
    const a = put(s, 'mako', 0, 3, 1);
    const n = run(s, { type: 'attack', uid: a.uid, target: king.uid });
    expect(n.winner).toBe(0);
    expect(n.phase).toBe('over');
  });

  it('counters first with a quick defender', () => {
    const s = arena();
    const a = put(s, 'mako', 0, 1, 2);
    a.life = 10;
    const d = put(s, 'dorme', 1, 1, 1);
    const n = run(s, { type: 'attack', uid: a.uid, target: d.uid });
    expect(n.units.some((u) => u.uid === a.uid)).toBe(false);
    expect(get(n, d.uid).life).toBe(50);
  });

  it('can protect an adjacent ally instead of striking, until its next turn', () => {
    let s = arena();
    const d = put(s, 'wuzu', 0, 1, 2); // life 80
    const guard = put(s, 'dorme', 0, 0, 2);
    const a = put(s, 'mako', 1, 1, 1); // strength 30
    // never yourself, never an enemy
    expect(apply(ctx, s, { type: 'defend', uid: guard.uid, target: guard.uid }).events).toHaveLength(0);
    expect(apply(ctx, s, { type: 'defend', uid: d.uid, target: a.uid }).events).toHaveLength(0);
    s = run(s, { type: 'defend', uid: guard.uid, target: d.uid });
    expect(get(s, guard.uid).acted).toBe(true);
    expect(get(s, guard.uid).statuses).toHaveLength(0);
    s = run(s, { type: 'endTurn' });
    s = run(s, { type: 'attack', uid: a.uid, target: d.uid });
    expect(get(s, d.uid).life).toBe(57);
    s = run(s, { type: 'endTurn' });
    expect(get(s, d.uid).statuses).toHaveLength(0);
  });
});

describe('luck', () => {
  const sure = (critChance: number, parryChance: number): Ctx => ({ ...ctx, calm: false, rules: { ...ctx.rules, critChance, parryChance } });
  const duel = () => {
    const s = arena();
    const a = put(s, 'shu', 0, 1, 2); // strength 10, life 55
    const d = put(s, 'keidos', 1, 1, 1); // strength 35, life 80
    return { s, a, d };
  };

  it('strikes half as hard again on a critical hit, counters included', () => {
    const { s, a, d } = duel();
    const step = apply(sure(1, 0), s, { type: 'attack', uid: a.uid, target: d.uid });
    expect(get(step.state, d.uid).life).toBe(65); // 80 - 15
    expect(get(step.state, a.uid).life).toBe(28); // 55 - 18 * 1.5
    expect(step.events.filter((e) => e.type === 'hit').map((e) => e.type === 'hit' && e.luck)).toEqual(['crit', 'crit']);
  });

  it('lets a blocked blow be answered, and the answer blocked in turn', () => {
    const { s, a, d } = duel();
    const step = apply(sure(0, 1), s, { type: 'attack', uid: a.uid, target: d.uid });
    expect(get(step.state, d.uid).life).toBe(75);
    expect(get(step.state, a.uid).life).toBe(55);
    // four blocks each, and the answer after those lands
    const hits = step.events.filter((e) => e.type === 'hit');
    expect(hits).toHaveLength(9);
    expect(hits.map((e) => e.type === 'hit' && e.luck === 'parry')).toEqual([true, true, true, true, true, true, true, true, false]);
  });

  it('is the same for everyone who replays the match', () => {
    const { s, a, d } = duel();
    const half = sure(0.5, 0.5);
    const attack: Action = { type: 'attack', uid: a.uid, target: d.uid };
    expect(apply(half, s, attack)).toEqual(apply(half, s, attack));
  });
});

describe('the roll', () => {
  // the dice on, without crits or parries getting in the way
  const dice: Ctx = { lib, rules: { ...DEFAULT_RULES, critChance: 0, parryChance: 0 } };

  it('lands every hit and heal within two of its number, and uses the whole range', () => {
    const hits = new Set<number>();
    const heals = new Set<number>();
    for (let seed = 0; seed < 200; seed++) {
      const s = arena();
      s.seed = seed;
      const a = put(s, 'mako', 0, 1, 2); // strength 30
      const d = put(s, 'wuzu', 1, 1, 1); // life 80
      hits.add(80 - get(apply(dice, s, { type: 'attack', uid: a.uid, target: d.uid }).state, d.uid).life);
      const marin = put(s, 'marin', 0, 0, 3); // heals 35
      const hurt = put(s, 'keidos', 0, 1, 3);
      hurt.life = 20;
      heals.add(get(apply(dice, s, { type: 'ability', uid: marin.uid, target: hurt.uid }).state, hurt.uid).life - 20);
    }
    expect([...hits].sort((a, b) => a - b)).toEqual([28, 29, 30, 31, 32]);
    expect([...heals].sort((a, b) => a - b)).toEqual([33, 34, 35, 36, 37]);
  });

  it('can be set, for forecasts', () => {
    const s = arena();
    const a = put(s, 'mako', 0, 1, 2);
    const d = put(s, 'wuzu', 1, 1, 1);
    const step = apply({ ...dice, roll: (uid) => (uid === d.uid ? 2 : -2) }, s, { type: 'attack', uid: a.uid, target: d.uid });
    expect(get(step.state, d.uid).life).toBe(48); // 80 - 32
    expect(get(step.state, a.uid).life).toBe(24); // 40 - (18 - 2)
  });

  it('keeps every card in fives', () => {
    for (const card of Object.values(DEFAULT_LIBRARY)) {
      const amounts = abilitiesOf(card).flatMap((ab) => ab.effects).filter(inLife).map((e) => ('amount' in e ? e.amount : 0));
      for (const n of [card.life, card.strength, ...amounts]) expect(Math.abs(n % 5), card.name).toBe(0);
    }
  });
});

describe('abilities are data', () => {
  it('runs a chosen heal, a summoned bomb and its explosion', () => {
    let s = arena();
    const marin = put(s, 'marin', 0, 0, 3);
    const hurt = put(s, 'keidos', 0, 1, 3);
    hurt.life = 20;
    s = run(s, { type: 'ability', uid: marin.uid, target: hurt.uid });
    expect(get(s, hurt.uid).life).toBe(55);

    const nara = put(s, 'nara', 0, 2, 3);
    s = run(s, { type: 'ability', uid: nara.uid, x: 2, y: 2 });
    const keg = s.units.find((u) => u.cardId === 'powder-keg')!;
    const enemy = put(s, 'keidos', 1, 2, 1);
    const attacker = put(s, 'mako', 1, 1, 2);
    s = run(s, { type: 'endTurn' });
    s = run(s, { type: 'attack', uid: attacker.uid, target: keg.uid });
    expect(get(s, enemy.uid).life).toBe(45); // the keg's blast: 80 - 35
  });

  it('silences adjacent enemies', () => {
    const s = arena();
    const eva = put(s, 'eva', 0, 1, 2);
    put(s, 'umiro', 1, 1, 1);
    expect(apply(ctx, s, { type: 'ability', uid: eva.uid }).events).toHaveLength(0);
  });

  it('stuns on hit, leaving the target unable to counterattack for a turn', () => {
    let s = arena();
    const a = put(s, 'anna-unno', 0, 1, 2);
    const d = put(s, 'keidos', 1, 1, 1);
    s = run(s, { type: 'attack', uid: a.uid, target: d.uid });
    s = run(s, { type: 'endTurn' });
    expect(canCounter(ctx, s, get(s, d.uid), get(s, a.uid))).toBe(false);
    expect(apply(ctx, s, { type: 'move', uid: d.uid, x: 0, y: 1 }).events.length).toBeGreaterThan(0);
    expect(apply(ctx, s, { type: 'attack', uid: d.uid, target: a.uid }).events.length).toBeGreaterThan(0);
    s = run(s, { type: 'endTurn' });
    expect(get(s, d.uid).statuses.some((x) => x.id === 'stunned')).toBe(false);
  });

  it('uses an item, pays for it and returns it to the deck', () => {
    const s = arena();
    const hurt = put(s, 'keidos', 0, 1, 3);
    hurt.life = 10;
    s.players[0].coins = 5;
    s.players[0].hand = ['potion'];
    s.players[0].deck = s.players[0].deck.filter((c) => c.id !== 'potion');
    const n = run(s, { type: 'item', cardId: 'potion', target: hurt.uid });
    expect(get(n, hurt.uid).life).toBe(55);
    expect(n.players[0].coins).toBe(3);
    expect(n.players[0].deck.find((c) => c.id === 'potion')?.w).toBe(1);
    expect(drawOdds(n.players[0])['potion']).toBeLessThan(0.001);
  });
});

describe('exceptions', () => {
  it('will not poison a king or queen', () => {
    const s = arena();
    const unit = put(s, 'keidos', 1, 1, 1);
    const targets = itemTargets(ctx, s, 0, 'vial').map((u) => u.uid);
    expect(targets).toEqual([unit.uid]);
    expect(describeAbility(ctx, ctx.lib.vial)).toMatch(/except to kings\.$/);
  });
});

describe('older saves', () => {
  it('swaps cards that left the game for units', () => {
    const old = { id: 'x', cards: ['mako', 'stone-wall', 'war-drum', 'shu'] };
    const now = refill(old).cards;
    expect(now).toHaveLength(4);
    expect(new Set(now).size).toBe(4);
    for (const id of now) expect(DEFAULT_LIBRARY[id]?.type).toBe('unit');
    expect(upgrade(2, { 'fire-flask': ctx.lib.marin, marin: ctx.lib.marin }).cards).toEqual({ marin: ctx.lib.marin });
  });

  it('grows edited cards and rules tenfold', () => {
    const old = { ...ctx.lib.marin, life: 4, strength: 1, ability: { ...ctx.lib.marin.ability!, effects: [{ type: 'heal' as const, amount: 3 }] } };
    const card = scaleCard(old);
    expect([card.life, card.strength, card.ability!.effects[0]]).toEqual([40, 10, { type: 'heal', amount: 30 }]);
    expect(scaleRules({ ...DEFAULT_RULES, statuses: [{ ...DEFAULT_RULES.statuses[0], turnStartDamage: 1 }] }).statuses[0].turnStartDamage).toBe(10);
  });

  it('moves edited cards to fives, and grows the oldest ones first', () => {
    const edit = (life: number, strength: number) => ({ marin: { ...ctx.lib.marin, life, strength } });
    expect(upgrade(1, edit(43, 2)).cards.marin).toMatchObject({ life: 45, strength: 5 });
    expect(upgrade(0, edit(4, 0)).cards.marin).toMatchObject({ life: 40, strength: 0 });
    expect(upgrade(2, edit(43, 2)).cards.marin).toMatchObject({ life: 43, strength: 2 });
  });
});

describe('obstacles', () => {
  const rules = { ...DEFAULT_RULES, width: 6, height: 8, obstacles: 20 };

  it('are laid out the same from both chairs, never on a home row, with 50 life a tile', () => {
    for (let seed = 1; seed < 40; seed++) {
      const list = layout(rules, { seed, nextUid: 1 } as GameState);
      const tiles = list.flatMap((o) => tilesOf(o).map(([x, y]) => `${x},${y}`));
      expect(new Set(tiles).size).toBe(tiles.length);
      expect(tiles.length).toBeGreaterThan(0);
      expect(list.length).toBeLessThanOrEqual(2);
      expect(list.every((o) => o.w === 1 && o.h === 1)).toBe(true);
      for (const o of list) {
        expect(o.life).toBe(50 * o.w * o.h);
        expect(o.y).toBeGreaterThan(0);
        expect(o.y + o.h).toBeLessThan(rules.height);
      }
      for (const [x, y] of list.flatMap(tilesOf)) expect(tiles).toContain(`${rules.width - 1 - x},${rules.height - 1 - y}`);
    }
  });

  it('block the way and the summon, and can be broken down', () => {
    let s = arena();
    s.obstacles = [{ uid: 90, kind: 'rock', x: 0, y: 3, w: 2, h: 1, life: 100 }];
    const king = s.units[0]; // at 0,4, right under it
    expect([...reachable(ctx, s, king).keys()]).not.toContain('0,3');
    expect(summonTiles(ctx, s, 0)).not.toContainEqual([0, 3]);
    expect(obstacleTargets(ctx, s, king).map((o) => o.uid)).toEqual([90]);
    s = run(s, { type: 'attack', uid: king.uid, target: 90 });
    expect(s.obstacles[0].life).toBeLessThan(100);
    expect(get(s, king.uid).acted).toBe(true);
    s.obstacles[0].life = 1;
    get(s, king.uid).acted = false;
    const step = apply(ctx, s, { type: 'attack', uid: king.uid, target: 90 });
    expect(step.state.obstacles).toHaveLength(0);
    expect(step.events.map((e) => e.type)).toContain('crumble');
  });
});

describe('opponent', () => {
  it('finishes full games without getting stuck', () => {
    let finished = 0;
    for (let seed = 1; seed <= 6; seed++) {
      let n = seed;
      const rand = () => ((n = (n * 16807) % 2147483647) / 2147483647);
      let s = newGame(ctx, [randomDeck(ctx, rand), randomDeck(ctx, rand)], seed).state;
      s = run(s, { type: 'placeKing', x: seed % 4 });
      s = run(s, { type: 'placeKing', x: (seed + 1) % 4 });
      let steps = 0;
      while (s.phase === 'play' && s.turn < 80 && steps++ < 2000) {
        for (const a of chooseActions(ctx, s)) {
          const step = apply(ctx, s, a);
          expect(step.state).not.toBe(s);
          s = step.state;
        }
      }
      if (s.phase === 'over') finished++; // a tie at the turn limit ends a game with no winner
      console.log(`seed ${seed}: winner ${s.winner} after ${s.turn} turns`);
    }
    expect(finished).toBe(6);
  }, 240000);
});
describe('draws', () => {
  it('are taken by the computer only when it is behind', () => {
    const s = arena();
    put(s, 'dereo', 0, 0, 4);
    const king = put(s, 'aurelle', 1, 0, 0); // less health than the other king, but none of it lost
    s.units = s.units.filter((u) => u.uid === king.uid || (u.owner === 0 && u.cardId === 'dereo' && u.y === 4));
    expect(botTakesDraw(ctx, s, 1)).toBe(false);
    king.life -= 10;
    expect(botTakesDraw(ctx, s, 1)).toBe(true);
  });
});
