/** The published cards' powers, as they behaved in the first Crown Nemesis. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_LIBRARY as lib } from '../src/data/cards';
import { chooseActions } from '../src/engine/ai';
import { describeAbility } from '../src/engine/describe';
import { apply, newGame } from '../src/engine/game';
import { abilityOptions, attackTargets, critChance, parryChance, reachable, throwTiles, toPlay } from '../src/engine/query';
import { DEFAULT_RULES, withoutLuck } from '../src/engine/rules';
import type { Action, Ctx, GameState, Side, Unit } from '../src/engine/types';

const ctx: Ctx = withoutLuck({ lib, rules: { ...DEFAULT_RULES, obstacles: 0 } });
const deck = { kingId: 'stelaris', cards: ['shu', 'mako', 'keidos', 'staccata', 'dorme', 'eva', 'fey', 'lium', 'wuzu', 'nara', 'marin', 'umiro', 'lumea', 'veyl', 'sinie'] };

/** An empty board but for the two kings, tucked into opposite corners. */
function arena(kings: [string, string] = ['miah', 'miah']): GameState {
  let s = newGame(ctx, [deck, deck], 3, 0).state;
  s = apply(ctx, s, { type: 'placeKing', x: 1 }).state;
  s = apply(ctx, s, { type: 'placeKing', x: 2 }).state;
  s.units = [];
  put(s, kings[0], 0, 0, ctx.rules.height - 1);
  put(s, kings[1], 1, ctx.rules.width - 1, 0);
  return s;
}

function put(s: GameState, cardId: string, owner: Side, x: number, y: number): Unit {
  const u: Unit = { uid: s.nextUid++, cardId, owner, x, y, life: lib[cardId].life, statuses: [], buffs: [], moved: false, acted: false, readyTurn: 0 };
  if (lib[cardId].walkable) u.trap = true;
  s.units.push(u);
  return u;
}

const run = (s: GameState, a: Action, c: Ctx = ctx) => {
  const next = apply(c, s, a).state;
  expect(next, `refused: ${JSON.stringify(a)}`).not.toBe(s);
  return next;
};
const get = (s: GameState, uid: number) => s.units.find((u) => u.uid === uid);
const status = (s: GameState, uid: number) => get(s, uid)!.statuses.map((x) => x.id);
const endBoth = (s: GameState) => run(run(s, { type: 'endTurn' }), { type: 'endTurn' });

describe('traps', () => {
  it("drops Mako's bomb, which hurts and burns whoever steps on it, once", () => {
    let s = arena();
    const mako = put(s, 'mako', 0, 1, 3);
    s = run(s, { type: 'ability', uid: mako.uid, x: 1, y: 2 });
    const bomb = s.units.find((u) => u.cardId === 'bomb')!;
    expect([bomb.x, bomb.y, bomb.trap]).toEqual([1, 2, true]);
    const eva = put(s, 'eva', 1, 1, 1);
    s = run(s, { type: 'endTurn' });
    expect(reachable(ctx, s, get(s, eva.uid)!).has('1,2')).toBe(true);
    s = run(s, { type: 'move', uid: eva.uid, x: 1, y: 2 });
    expect(get(s, eva.uid)!.life).toBe(50);
    expect(status(s, eva.uid)).toContain('burned');
    expect(get(s, bomb.uid)).toBeUndefined();
  });

  it('burns the neighbours of a bomb that is destroyed instead', () => {
    let s = arena();
    const bomb = put(s, 'bomb', 1, 1, 2);
    const a = put(s, 'mako', 0, 1, 3);
    const near = put(s, 'eva', 0, 0, 2);
    s = run(s, { type: 'attack', uid: a.uid, target: bomb.uid });
    expect(get(s, bomb.uid)).toBeUndefined();
    expect(status(s, near.uid)).toContain('burned');
    expect(status(s, a.uid)).toContain('burned');
  });

  it("lets the owner of Lumea's tornado say where the one who stepped on it lands", () => {
    let s = arena();
    const tornado = put(s, 'tornado', 0, 1, 2);
    const eva = put(s, 'eva', 1, 1, 1);
    s = run(s, { type: 'endTurn' });
    s = run(s, { type: 'move', uid: eva.uid, x: 1, y: 2 });
    expect(s.pending).toMatchObject({ side: 0, uid: eva.uid });
    expect(toPlay(s)).toBe(0);
    // nothing else may happen until it has landed
    expect(apply(ctx, s, { type: 'move', uid: eva.uid, x: 1, y: 3 }).state).toBe(s);
    const [x, y] = throwTiles(ctx, s)[0];
    s = run(s, { type: 'throw', x, y });
    expect([get(s, eva.uid)!.x, get(s, eva.uid)!.y]).toEqual([x, y]);
    expect(s.pending).toBeNull();
    expect(get(s, tornado.uid)).toBeDefined(); // the gale stays for the next one
  });

  it('leaves it where it stands if the owner passes, and the computer can choose too', () => {
    let s = arena();
    put(s, 'tornado', 0, 1, 2);
    const eva = put(s, 'eva', 1, 1, 1);
    s = run(s, { type: 'endTurn' });
    s = run(s, { type: 'move', uid: eva.uid, x: 1, y: 2 });
    expect(chooseActions(ctx, s).map((a) => a.type)).toEqual(['throw']);
    const after = run(s, { type: 'endTurn' });
    expect(after.pending).toBeNull();
    expect(after.active).toBe(1); // only the choice ended, not the turn
    expect([get(after, eva.uid)!.x, get(after, eva.uid)!.y]).toEqual([1, 2]);
    expect(attackTargets(ctx, after, get(after, eva.uid)!).map((u) => u.cardId)).not.toContain('tornado');
  });
});

describe('powers', () => {
  it('swaps two cards for Caela', () => {
    let s = arena();
    const caela = put(s, 'caela', 0, 1, 3);
    const a = put(s, 'eva', 0, 0, 3);
    const b = put(s, 'fey', 1, 1, 2);
    s = run(s, { type: 'ability', uid: caela.uid, target: a.uid, target2: b.uid });
    expect([get(s, a.uid)!.x, get(s, a.uid)!.y, get(s, b.uid)!.x, get(s, b.uid)!.y]).toEqual([1, 2, 0, 3]);
  });

  it('burns with Fey first, and strikes only a card already burning', () => {
    let s = arena();
    const fey = put(s, 'fey', 0, 1, 3);
    const d = put(s, 'wuzu', 1, 1, 1);
    s = run(s, { type: 'ability', uid: fey.uid, target: d.uid });
    expect([get(s, d.uid)!.life, status(s, d.uid)]).toEqual([70, ['burned']]);
    s = endBoth(s);
    get(s, d.uid)!.statuses = [{ id: 'burned', at: s.turn }];
    s = run(s, { type: 'ability', uid: fey.uid, target: d.uid });
    expect(get(s, d.uid)!.life).toBe(40);
  });

  it("hits everyone around Dione & Grifo, friend or foe", () => {
    let s = arena();
    const dione = put(s, 'dione-grifo', 0, 1, 2);
    const mine = put(s, 'eva', 0, 1, 3);
    const theirs = put(s, 'eva', 1, 1, 0);
    s = run(s, { type: 'ability', uid: dione.uid });
    expect([get(s, mine.uid)!.life, get(s, theirs.uid)!.life, get(s, dione.uid)!.life]).toEqual([60, 60, 95]);
  });

  it('keeps Nara safe from kings', () => {
    let s = arena();
    const nara = put(s, 'nara', 1, 1, 1);
    const king = s.units[0];
    king.x = 1;
    king.y = 2;
    s = run(s, { type: 'attack', uid: king.uid, target: nara.uid });
    expect(get(s, nara.uid)!.life).toBe(75);
  });

  it('answers a parry with double force for Keidos, and parries the answer for Lium', () => {
    const always: Ctx = { ...ctx, calm: false, lib: { ...lib, eva: { ...lib.eva, parry: 100, crit: 0 }, keidos: { ...lib.keidos, parry: 0, crit: 0 } } };
    let s = arena();
    const keidos = put(s, 'keidos', 0, 1, 2);
    const eva = put(s, 'eva', 1, 1, 1);
    eva.life = 80;
    s = run(s, { type: 'attack', uid: keidos.uid, target: eva.uid }, always);
    expect(get(s, eva.uid)!.life).toBe(40); // twice Keidos's 20

    const lium: Ctx = { ...always, lib: { ...always.lib, lium: { ...lib.lium, parry: 0, crit: 0 } } };
    let t = arena();
    const a = put(t, 'lium', 0, 1, 2);
    const d = put(t, 'eva', 1, 1, 1);
    t = run(t, { type: 'attack', uid: a.uid, target: d.uid }, lium);
    expect(get(t, a.uid)!.life).toBe(70); // Eva's answer was parried
    // they trade until Eva has blocked four times, and Lium's next answer (half of 35) lands
    expect(get(t, d.uid)!.life).toBe(62);
  });

  it('lets neither side block more than four blows in one fight', () => {
    const all: Ctx = { ...ctx, calm: false, lib: { ...lib, lium: { ...lib.lium, parry: 100, crit: 0, life: 900 } } };
    let s = arena();
    const a = put(s, 'lium', 0, 1, 2);
    const d = put(s, 'lium', 1, 1, 1);
    const { events } = apply(all, s, { type: 'attack', uid: a.uid, target: d.uid });
    const blocks = events.filter((e) => e.type === 'hit' && e.luck === 'parry').map((e) => (e.type === 'hit' ? e.to : 0));
    expect([blocks.filter((u) => u === a.uid).length, blocks.filter((u) => u === d.uid).length]).toEqual([4, 4]);
  });

  it('lets Shu shelter behind a rock', () => {
    let s = arena();
    const shu = put(s, 'shu', 1, 1, 1);
    const a = put(s, 'mako', 0, 1, 2);
    s.obstacles = [{ uid: 900, kind: 'rock', x: 2, y: 1, w: 1, h: 1, life: 100 }];
    s = run(s, { type: 'attack', uid: a.uid, target: shu.uid });
    expect([get(s, shu.uid)!.life, s.obstacles[0].life]).toEqual([35, 70]);
  });

  it('lets the rock take the answer when Shu is the one attacking', () => {
    let s = arena();
    const shu = put(s, 'shu', 0, 1, 2);
    const d = put(s, 'eva', 1, 1, 1);
    s.obstacles = [{ uid: 900, kind: 'rock', x: 2, y: 2, w: 1, h: 1, life: 100 }];
    s = run(s, { type: 'attack', uid: shu.uid, target: d.uid });
    expect(get(s, shu.uid)!.life).toBe(35);
    expect(s.obstacles[0].life).toBeLessThan(100);
    expect(get(s, d.uid)!.life).toBeLessThan(lib.eva.life);
  });

  it('lets Leos be attacked only once a turn', () => {
    let s = arena();
    const leos = put(s, 'leos', 1, 1, 1);
    const a = put(s, 'mako', 0, 1, 2);
    const b = put(s, 'mako', 0, 0, 1);
    s = run(s, { type: 'attack', uid: a.uid, target: leos.uid });
    expect(attackTargets(ctx, s, get(s, b.uid)!).map((u) => u.uid)).not.toContain(leos.uid);
  });

  it('gives Dereo a surge once, when nearly fallen', () => {
    let s = arena(['miah', 'dereo']);
    const king = s.units[1];
    king.x = 1;
    king.y = 1;
    king.life = 50;
    const ally = put(s, 'eva', 1, 3, 3);
    const a = put(s, 'mako', 0, 1, 2);
    expect(critChance(DEFAULT_CRIT, s, ally)).toBeCloseTo(0.05);
    s = run(s, { type: 'attack', uid: a.uid, target: king.uid });
    expect(critChance(DEFAULT_CRIT, s, get(s, ally.uid)!)).toBeCloseTo(0.55);
    s = endBoth(s);
    s = run(s, { type: 'attack', uid: a.uid, target: king.uid });
    expect(critChance(DEFAULT_CRIT, s, get(s, ally.uid)!)).toBeCloseTo(0.55);
  });

  it('grows Wuzu by five a turn, seven times at most', () => {
    let s = arena();
    const wuzu = put(s, 'wuzu', 0, 1, 3);
    for (let i = 0; i < 10; i++) s = endBoth(s);
    expect(get(s, wuzu.uid)!.buffs.reduce((n, b) => n + b.amount, 0)).toBe(35);
  });

  it('heals the autumn allies when one falls', () => {
    let s = arena(['stelaris', 'miah']);
    const hurt = put(s, 'eva', 0, 3, 3);
    hurt.life = 30;
    const weak = put(s, 'shu', 0, 1, 2);
    weak.life = 5;
    const foe = put(s, 'mako', 1, 1, 1);
    s = run(s, { type: 'endTurn' });
    s = run(s, { type: 'attack', uid: foe.uid, target: weak.uid });
    expect(get(s, hurt.uid)!.life).toBe(35);
  });

  it('gives each card its own odds', () => {
    const s = arena();
    const lium = put(s, 'lium', 0, 1, 2);
    const eva = put(s, 'eva', 0, 1, 3);
    expect([critChance(DEFAULT_CRIT, s, lium), parryChance(DEFAULT_CRIT, lium)]).toEqual([0.1, 0.1]);
    expect([critChance(DEFAULT_CRIT, s, eva), parryChance(DEFAULT_CRIT, eva)]).toEqual([0.05, 0.05]);
    expect(abilityOptions(ctx, s, eva)).toBeNull(); // nobody is hurt
  });

  it('puts every power into words', () => {
    for (const card of Object.values(lib)) if (card.ability) expect(describeAbility(ctx, card), card.name).toMatch(/\w.*\.$/);
  });
});

/** The odds as a real match has them. */
const DEFAULT_CRIT: Ctx = { lib, rules: DEFAULT_RULES };
