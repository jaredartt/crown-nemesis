/** Read-only questions about a game: stats after auras, who can move where, who can target what. */
import { tilesOf } from './obstacles';
import type { AbilityDef, CardDef, Condition, Ctx, GameState, Keyword, ModName, Obstacle, Side, StatName, StatusDef, Unit } from './types';

export const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const cardOf = (ctx: Ctx, u: Unit): CardDef => ctx.lib[u.cardId];
export const unitAt = (s: GameState, x: number, y: number) => s.units.find((u) => u.x === x && u.y === y && u.life > 0);
export const unitById = (s: GameState, uid: number) => s.units.find((u) => u.uid === uid);
export const obstacleAt = (s: GameState, x: number, y: number) => s.obstacles.find((o) => x >= o.x && y >= o.y && x < o.x + o.w && y < o.y + o.h);
export const obstacleById = (s: GameState, uid: number) => s.obstacles.find((o) => o.uid === uid);
/** Nothing may be set down here: a card or an obstacle has the tile. */
export const taken = (s: GameState, x: number, y: number) => !!unitAt(s, x, y) || !!obstacleAt(s, x, y);
/** Steps to the nearest tile an obstacle covers. */
export const distTo = (from: { x: number; y: number }, o: Obstacle) => Math.min(...tilesOf(o).map(([x, y]) => dist(from, { x, y })));
export const inside = (ctx: Ctx, x: number, y: number) => x >= 0 && y >= 0 && x < ctx.rules.width && y < ctx.rules.height;
export const homeRow = (ctx: Ctx, side: Side) => (side === 0 ? ctx.rules.height - 1 : 0);
export const statusDef = (ctx: Ctx, id: string): StatusDef | undefined => ctx.rules.statuses.find((s) => s.id === id);
export const statusesOf = (ctx: Ctx, u: Unit) => u.statuses.map((s) => statusDef(ctx, s.id)).filter(Boolean) as StatusDef[];

const sideMatches = (filter: AbilityDef['side'], source: Unit, other: Unit) =>
  filter === 'any' || (filter === 'ally') === (source.owner === other.owner);

export function meets(ctx: Ctx, cond: Condition, target: Unit, source: Unit): boolean {
  switch (cond.type) {
    case 'status':
      return target.statuses.some((s) => s.id === cond.status);
    case 'tag':
      return cardOf(ctx, target).tags.includes(cond.tag);
    case 'cardType':
      return cardOf(ctx, target).type === cond.cardType;
    case 'notCardType':
      return cardOf(ctx, target).type !== cond.cardType;
    case 'lifeAtMost':
      return target.life <= cond.value;
    case 'selfLifeAtMost':
      return source.life <= cond.value;
    case 'damaged':
      return target.life < maxLife(ctx, target);
  }
}

/** The units an ability affects. `picked` is the chosen unit, `foe` the other fighter in a trigger. */
export function selectTargets(ctx: Ctx, s: GameState, source: Unit, ab: AbilityDef, picked?: Unit, foe?: Unit): Unit[] {
  const alive = s.units.filter((u) => u.life > 0);
  const radius = ab.radius || stat(ctx, s, source, 'reach');
  let list: Unit[] = [];
  switch (ab.who) {
    case 'self':
      list = [source];
      break;
    case 'chosen':
      list = picked ? [picked] : [];
      break;
    case 'foe':
      list = foe ? [foe] : [];
      break;
    case 'adjacent':
      list = alive.filter((u) => u.uid !== source.uid && dist(u, source) === 1 && sideMatches(ab.side, source, u));
      break;
    case 'within':
      list = alive.filter((u) => dist(u, source) <= radius && sideMatches(ab.side, source, u));
      break;
    case 'all':
      list = alive.filter((u) => sideMatches(ab.side, source, u));
      break;
    case 'king':
      list = alive.filter((u) => cardOf(ctx, u).type === 'king' && sideMatches(ab.side, source, u));
      break;
    case 'tile':
      return [];
  }
  return list.filter((u) => ab.conditions.every((c) => meets(ctx, c, u, source)));
}

/** Aura membership without consulting stats that auras change (avoids recursion). */
function auraCovers(ctx: Ctx, source: Unit, ab: AbilityDef, target: Unit): boolean {
  if (ab.conditions.some((c) => !meets(ctx, c.type === 'damaged' ? { type: 'lifeAtMost', value: cardOf(ctx, target).life - 1 } : c, target, source)))
    return false;
  const radius = ab.radius || cardOf(ctx, source).reach;
  const d = dist(source, target);
  switch (ab.who) {
    case 'self':
      return source.uid === target.uid;
    case 'adjacent':
      return d === 1 && sideMatches(ab.side, source, target);
    case 'within':
      return d <= radius && sideMatches(ab.side, source, target);
    case 'all':
      return sideMatches(ab.side, source, target);
    case 'king':
      return cardOf(ctx, target).type === 'king' && sideMatches(ab.side, source, target);
    default:
      return false;
  }
}

export function silenced(ctx: Ctx, s: GameState, u: Unit): boolean {
  return s.units.some((src) => {
    if (src.life <= 0 || src.uid === u.uid) return false;
    const ab = cardOf(ctx, src).ability;
    return !!ab && ab.when === 'aura' && ab.effects.some((e) => e.type === 'silence') && auraCovers(ctx, src, ab, u);
  });
}

export const hasKeyword = (ctx: Ctx, s: GameState, u: Unit, k: Keyword) => cardOf(ctx, u).keywords.includes(k) && !silenced(ctx, s, u);

/** Total aura bonus on `u`. `against` is the other fighter, for "versus class" bonuses. */
export function modifier(ctx: Ctx, s: GameState, u: Unit, name: ModName, against?: Unit): number {
  let total = 0;
  for (const src of s.units) {
    if (src.life <= 0) continue;
    const ab = cardOf(ctx, src).ability;
    if (!ab || ab.when !== 'aura' || silenced(ctx, s, src) || !auraCovers(ctx, src, ab, u)) continue;
    for (const e of ab.effects) {
      if (e.type !== 'modifier' || e.stat !== name) continue;
      if (e.vsTag && !(against && cardOf(ctx, against).tags.includes(e.vsTag))) continue;
      total += e.amount;
    }
  }
  return total;
}

const buffTotal = (u: Unit, name: StatName) => u.buffs.reduce((n, b) => n + (b.stat === name ? b.amount : 0), 0);

export const maxLife = (ctx: Ctx, u: Unit) => Math.max(1, cardOf(ctx, u).life + buffTotal(u, 'life'));

export function stat(ctx: Ctx, s: GameState, u: Unit, name: 'strength' | 'speed' | 'reach'): number {
  const base = cardOf(ctx, u)[name];
  if (name === 'speed' && base === 0) return 0; // structures stay put
  return Math.max(0, base + buffTotal(u, name) + modifier(ctx, s, u, name));
}

export const canAct = (ctx: Ctx, u: Unit) => !u.acted && !statusesOf(ctx, u).some((d) => d.blocksAction);

/** Tiles a unit can end its move on, with the path there. Allies can be passed through, enemies only when flying. */
export function reachable(ctx: Ctx, s: GameState, u: Unit): Map<string, [number, number][]> {
  const speed = stat(ctx, s, u, 'speed');
  const flying = hasKeyword(ctx, s, u, 'flying');
  const seen = new Map<string, [number, number][]>([[`${u.x},${u.y}`, [[u.x, u.y]]]]);
  let frontier: [number, number][] = [[u.x, u.y]];
  for (let step = 0; step < speed && frontier.length; step++) {
    const next: [number, number][] = [];
    for (const [x, y] of frontier) {
      for (const [dx, dy] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
        const nx = x + dx;
        const ny = y + dy;
        const key = `${nx},${ny}`;
        if (!inside(ctx, nx, ny) || seen.has(key)) continue;
        const occupant = unitAt(s, nx, ny);
        if (occupant && occupant.owner !== u.owner && !flying) continue;
        if (!flying && obstacleAt(s, nx, ny)) continue;
        seen.set(key, [...seen.get(`${x},${y}`)!, [nx, ny]]);
        next.push([nx, ny]);
      }
    }
    frontier = next;
  }
  for (const key of [...seen.keys()]) {
    const [x, y] = key.split(',').map(Number);
    const occupant = unitAt(s, x, y);
    if ((occupant && occupant.uid !== u.uid) || obstacleAt(s, x, y)) seen.delete(key);
  }
  return seen;
}

/** Obstacles within reach, which may be struck to break them down. */
export function obstacleTargets(ctx: Ctx, s: GameState, u: Unit, from: { x: number; y: number } = u): Obstacle[] {
  if (stat(ctx, s, u, 'strength') <= 0) return [];
  const reach = stat(ctx, s, u, 'reach');
  return s.obstacles.filter((o) => distTo(from, o) <= reach);
}

export function attackTargets(ctx: Ctx, s: GameState, u: Unit, from: { x: number; y: number } = u): Unit[] {
  if (stat(ctx, s, u, 'strength') <= 0) return [];
  const reach = stat(ctx, s, u, 'reach');
  return s.units.filter((t) => t.life > 0 && t.owner !== u.owner && dist(from, t) <= reach);
}

/** Allies this unit could stand guard over: the ones right next to it, never itself. */
export function protectTargets(ctx: Ctx, s: GameState, u: Unit, from: { x: number; y: number } = u): Unit[] {
  if (!ctx.rules.statuses.some((d) => d.id === ctx.rules.guardStatus)) return [];
  return s.units.filter((t) => t.life > 0 && t.owner === u.owner && t.uid !== u.uid && dist(from, t) === 1);
}

export interface AbilityOptions {
  units: Unit[]; // pickable units (who = chosen)
  tiles: [number, number][]; // pickable tiles (who = tile)
  affected: Unit[]; // units hit without picking
  needsPick: boolean;
}

/** What the unit's activated ability could do right now, or null if it can't be used. */
export function abilityOptions(ctx: Ctx, s: GameState, u: Unit): AbilityOptions | null {
  const ab = cardOf(ctx, u).ability;
  if (!ab || ab.kind !== 'ability' || silenced(ctx, s, u) || s.turn < u.readyTurn) return null;
  const radius = ab.radius || stat(ctx, s, u, 'reach');
  if (ab.who === 'tile') {
    const tiles: [number, number][] = [];
    const summons = ab.effects.flatMap((e) => (e.type === 'summon' ? [e.cardId] : []));
    // one summoned copy at a time
    if (summons.some((id) => s.units.some((o) => o.cardId === id && o.owner === u.owner && o.life > 0))) return null;
    for (let y = 0; y < ctx.rules.height; y++)
      for (let x = 0; x < ctx.rules.width; x++) if (dist(u, { x, y }) <= radius && !taken(s, x, y)) tiles.push([x, y]);
    return tiles.length ? { units: [], tiles, affected: [], needsPick: true } : null;
  }
  if (ab.who === 'chosen') {
    const units = s.units.filter(
      (t) => t.life > 0 && dist(u, t) <= radius && sideMatches(ab.side, u, t) && ab.conditions.every((c) => meets(ctx, c, t, u)) && useful(ctx, ab, t, u),
    );
    return units.length ? { units, tiles: [], affected: [], needsPick: true } : null;
  }
  const affected = selectTargets(ctx, s, u, ab).filter((t) => useful(ctx, ab, t, u));
  const global = ab.effects.some((e) => e.type === 'coins' || e.type === 'draw');
  return affected.length || global ? { units: [], tiles: [], affected, needsPick: false } : null;
}

/** False when nothing in the ability would change this unit (e.g. healing someone at full life). */
export function useful(ctx: Ctx, ab: Pick<AbilityDef, 'effects'>, t: Unit, source?: Unit): boolean {
  return ab.effects.some((e) => {
    // nobody can shield themselves
    if (e.type === 'status' && e.status === ctx.rules.guardStatus && t.uid === source?.uid) return false;
    if (e.type === 'heal') return t.life < maxLife(ctx, t);
    if (e.type === 'cleanse') return statusesOf(ctx, t).some((d) => d.negative);
    if (e.type === 'status') return !t.statuses.some((x) => x.id === e.status);
    if (e.type === 'refresh') return t.acted;
    return true;
  });
}

export function summonTiles(ctx: Ctx, s: GameState, side: Side): [number, number][] {
  const out: [number, number][] = [];
  for (let y = 0; y < ctx.rules.height; y++)
    for (let x = 0; x < ctx.rules.width; x++) {
      if (taken(s, x, y)) continue;
      if (s.units.some((u) => u.life > 0 && u.owner === side && dist(u, { x, y }) === 1)) out.push([x, y]);
    }
  return out;
}

/** Items may be used on anything they would change. */
export function itemTargets(ctx: Ctx, s: GameState, side: Side, cardId: string): Unit[] {
  const ab = ctx.lib[cardId]?.ability;
  if (!ab) return [];
  return s.units.filter(
    (t) =>
      t.life > 0 &&
      (ab.side === 'any' || (ab.side === 'ally') === (t.owner === side)) &&
      ab.conditions.every((c) => meets(ctx, c, t, t)) &&
      useful(ctx, ab, t),
  );
}

/** Every tile the given side could strike next turn (the Fire Emblem "danger area"). */
export function threatTiles(ctx: Ctx, s: GameState, side: Side): Set<string> {
  const out = new Set<string>();
  for (const u of s.units) {
    if (u.owner !== side || u.life <= 0 || stat(ctx, s, u, 'strength') <= 0) continue;
    const reach = stat(ctx, s, u, 'reach');
    for (const key of reachable(ctx, s, u).keys()) {
      const [fx, fy] = key.split(',').map(Number);
      for (let y = 0; y < ctx.rules.height; y++)
        for (let x = 0; x < ctx.rules.width; x++) if (dist({ x: fx, y: fy }, { x, y }) <= reach && !obstacleAt(s, x, y)) out.add(`${x},${y}`);
    }
  }
  return out;
}
