import { describe, expect, it } from 'vitest';
import { DEFAULT_LIBRARY } from '../src/data/cards';
import { chooseActions, randomDeck } from '../src/engine/ai';
import { describeAbility } from '../src/engine/describe';
import { drawOdds } from '../src/engine/draw';
import { apply, newGame } from '../src/engine/game';
import { itemTargets, summonTiles } from '../src/engine/query';
import { DEFAULT_RULES, withoutLuck } from '../src/engine/rules';
import type { Action, Ctx, GameState, Side, Unit } from '../src/engine/types';
import { scaleCard, scaleRules } from '../src/store/migrate';

// exact numbers are checked with luck switched off; luck has tests of its own
const ctx: Ctx = withoutLuck({ lib: DEFAULT_LIBRARY, rules: DEFAULT_RULES });
const deck = { kingId: 'dereo', cards: ['shu', 'mako', 'keidos', 'healing-potion', 'staccata', 'dorme', 'eva', 'fey', 'lium', 'wuzu', 'nara', 'marin', 'umiro', 'lumea', 'veyl'] };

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

describe('setup and turns', () => {
  it('deals four cards, two coins, and one king each on the home rows', () => {
    const s = fresh();
    expect(s.players[0].hand).toHaveLength(4);
    expect(s.players[1].hand).toHaveLength(4);
    expect(s.players[0].coins).toBe(2);
    expect(s.players[1].coins).toBe(0);
    expect(s.units.map((u) => u.y).sort()).toEqual([0, 4]);
  });

  it('accumulates coins and passes the turn', () => {
    let s = fresh();
    s = run(s, { type: 'endTurn' });
    s = run(s, { type: 'endTurn' });
    expect(s.active).toBe(0);
    expect(s.players[0].coins).toBe(4);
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
    const a = put(s, 'shu', 0, 1, 2); // strength 12, life 54
    const d = put(s, 'keidos', 1, 1, 1); // strength 33, life 82
    const n = run(s, { type: 'attack', uid: a.uid, target: d.uid });
    expect(get(n, d.uid).life).toBe(70);
    expect(get(n, a.uid).life).toBe(37); // ceil(33 / 2) = 17
  });

  it('does not counter beyond the defender reach', () => {
    const s = arena();
    const a = put(s, 'fey', 0, 1, 4); // reach 3
    const d = put(s, 'keidos', 1, 1, 1); // reach 1
    const n = run(s, { type: 'attack', uid: a.uid, target: d.uid });
    expect(get(n, a.uid).life).toBe(58);
  });

  it('halves damage against a protected target, rounding up', () => {
    const s = arena();
    const a = put(s, 'mako', 0, 1, 2); // strength 31
    const d = put(s, 'wuzu', 1, 1, 1); // life 81
    d.statuses.push({ id: 'protected', at: 1 });
    const n = run(s, { type: 'attack', uid: a.uid, target: d.uid });
    expect(get(n, d.uid).life).toBe(65); // ceil(31 / 2) = 16
  });

  it('adds ten against broken, burns the attacker, and poisons at turn start', () => {
    let s = arena();
    const a = put(s, 'mako', 0, 1, 2);
    a.statuses.push({ id: 'burned', at: 1 });
    const d = put(s, 'wuzu', 1, 1, 1);
    d.statuses.push({ id: 'broken', at: 1 }, { id: 'poisoned', at: 1 });
    s = run(s, { type: 'attack', uid: a.uid, target: d.uid });
    expect(get(s, d.uid).life).toBe(40); // 81 - (31 + 10)
    expect(get(s, a.uid).life).toBe(12); // 39 - 10 burn - 17 counter
    s = run(s, { type: 'endTurn' });
    expect(get(s, d.uid).life).toBe(42); // poison 10, then Wuzu's own passive heals 12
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
    expect(get(n, d.uid).life).toBe(49);
  });

  it('can protect an adjacent ally instead of striking, until its next turn', () => {
    let s = arena();
    const d = put(s, 'wuzu', 0, 1, 2); // life 81
    const guard = put(s, 'dorme', 0, 0, 2);
    const a = put(s, 'mako', 1, 1, 1); // strength 31
    // never yourself, never an enemy
    expect(apply(ctx, s, { type: 'defend', uid: guard.uid, target: guard.uid }).events).toHaveLength(0);
    expect(apply(ctx, s, { type: 'defend', uid: d.uid, target: a.uid }).events).toHaveLength(0);
    s = run(s, { type: 'defend', uid: guard.uid, target: d.uid });
    expect(get(s, guard.uid).acted).toBe(true);
    expect(get(s, guard.uid).statuses).toHaveLength(0);
    s = run(s, { type: 'endTurn' });
    s = run(s, { type: 'attack', uid: a.uid, target: d.uid });
    expect(get(s, d.uid).life).toBe(65);
    s = run(s, { type: 'endTurn' });
    expect(get(s, d.uid).statuses).toHaveLength(0);
  });
});

describe('luck', () => {
  const sure = (critChance: number, parryChance: number): Ctx => ({ ...ctx, rules: { ...ctx.rules, critChance, parryChance } });
  const duel = () => {
    const s = arena();
    const a = put(s, 'shu', 0, 1, 2); // strength 12, life 54
    const d = put(s, 'keidos', 1, 1, 1); // strength 33, life 82
    return { s, a, d };
  };

  it('strikes half as hard again on a critical hit, counters included', () => {
    const { s, a, d } = duel();
    const step = apply(sure(1, 0), s, { type: 'attack', uid: a.uid, target: d.uid });
    expect(get(step.state, d.uid).life).toBe(64); // 82 - 18
    expect(get(step.state, a.uid).life).toBe(28); // 54 - ceil(17 * 1.5)
    expect(step.events.filter((e) => e.type === 'hit').map((e) => e.type === 'hit' && e.luck)).toEqual(['crit', 'crit']);
  });

  it('blocks a parried attack and answers it once', () => {
    const { s, a, d } = duel();
    const step = apply(sure(0, 1), s, { type: 'attack', uid: a.uid, target: d.uid });
    expect(get(step.state, d.uid).life).toBe(82);
    expect(get(step.state, a.uid).life).toBe(37);
    expect(step.events.filter((e) => e.type === 'hit')).toHaveLength(2);
  });

  it('is the same for everyone who replays the match', () => {
    const { s, a, d } = duel();
    const half = sure(0.5, 0.5);
    const attack: Action = { type: 'attack', uid: a.uid, target: d.uid };
    expect(apply(half, s, attack)).toEqual(apply(half, s, attack));
  });
});

describe('abilities are data', () => {
  it('runs a chosen heal, a summoned bomb and its explosion', () => {
    let s = arena();
    const marin = put(s, 'marin', 0, 0, 3);
    const hurt = put(s, 'keidos', 0, 1, 3);
    hurt.life = 20;
    s = run(s, { type: 'ability', uid: marin.uid, target: hurt.uid });
    expect(get(s, hurt.uid).life).toBe(53);

    const nara = put(s, 'nara', 0, 2, 3);
    s = run(s, { type: 'ability', uid: nara.uid, x: 2, y: 2 });
    const keg = s.units.find((u) => u.cardId === 'powder-keg')!;
    const enemy = put(s, 'keidos', 1, 2, 1);
    const attacker = put(s, 'mako', 1, 1, 2);
    s = run(s, { type: 'endTurn' });
    s = run(s, { type: 'attack', uid: attacker.uid, target: keg.uid });
    expect(get(s, enemy.uid).life).toBe(49); // the keg's blast: 82 - 33
  });

  it('silences adjacent enemies', () => {
    const s = arena();
    const eva = put(s, 'eva', 0, 1, 2);
    put(s, 'umiro', 1, 1, 1);
    expect(apply(ctx, s, { type: 'ability', uid: eva.uid }).events).toHaveLength(0);
  });

  it('stuns on hit so the target skips its turn', () => {
    let s = arena();
    const a = put(s, 'anna-unno', 0, 1, 2);
    const d = put(s, 'keidos', 1, 1, 1);
    s = run(s, { type: 'attack', uid: a.uid, target: d.uid });
    s = run(s, { type: 'endTurn' });
    expect(apply(ctx, s, { type: 'attack', uid: d.uid, target: a.uid }).events).toHaveLength(0);
    s = run(s, { type: 'endTurn' });
    expect(get(s, d.uid).statuses.some((x) => x.id === 'stunned')).toBe(false);
  });

  it('uses an item, pays for it and returns it to the deck', () => {
    const s = arena();
    const hurt = put(s, 'keidos', 0, 1, 3);
    hurt.life = 10;
    s.players[0].coins = 5;
    s.players[0].hand = ['healing-potion'];
    s.players[0].deck = s.players[0].deck.filter((c) => c.id !== 'healing-potion');
    const n = run(s, { type: 'item', cardId: 'healing-potion', target: hurt.uid });
    expect(get(n, hurt.uid).life).toBe(53);
    expect(n.players[0].coins).toBe(3);
    expect(n.players[0].deck.find((c) => c.id === 'healing-potion')?.w).toBe(1);
    expect(drawOdds(n.players[0])['healing-potion']).toBeLessThan(0.001);
  });
});

describe('exceptions', () => {
  it('will not poison a king or queen', () => {
    const s = arena();
    const unit = put(s, 'keidos', 1, 1, 1);
    const targets = itemTargets(ctx, s, 0, 'poison-vial').map((u) => u.uid);
    expect(targets).toEqual([unit.uid]);
    expect(describeAbility(ctx, ctx.lib['poison-vial'])).toMatch(/except to kings\.$/);
  });
});

describe('older saves', () => {
  it('grows edited cards and rules tenfold', () => {
    const old = { ...ctx.lib.marin, life: 4, strength: 1, ability: { ...ctx.lib.marin.ability!, effects: [{ type: 'heal' as const, amount: 3 }] } };
    const card = scaleCard(old);
    expect([card.life, card.strength, card.ability!.effects[0]]).toEqual([40, 10, { type: 'heal', amount: 30 }]);
    expect(scaleRules({ ...DEFAULT_RULES, statuses: [{ ...DEFAULT_RULES.statuses[0], turnStartDamage: 1 }] }).statuses[0].turnStartDamage).toBe(10);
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
      if (s.winner !== null) finished++;
      console.log(`seed ${seed}: winner ${s.winner} after ${s.turn} turns`);
    }
    expect(finished).toBeGreaterThanOrEqual(5);
  }, 60000);
});
