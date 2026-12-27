/**
 * Rocks that stand on some tiles. They block the way and can be broken, with 50 life for each tile
 * they cover. There are two at most, laid out from the match's seed, the same way up from both chairs,
 * never on a home row, and never so as to wall anything off.
 */
import { random } from './draw';
import type { GameState, Obstacle, Rules } from './types';

export const LIFE_PER_TILE = 50;
export const MAX_OBSTACLES = 2;

export const tilesOf = (o: { x: number; y: number; w: number; h: number }): [number, number][] =>
  Array.from({ length: o.w * o.h }, (_, i) => [o.x + (i % o.w), o.y + Math.floor(i / o.w)]);

/** Is every free tile still reachable from every other? */
function open(width: number, height: number, blocked: Set<string>) {
  const free = width * height - blocked.size;
  const seen = new Set<string>(['0,0']);
  const queue: [number, number][] = [[0, 0]];
  while (queue.length) {
    const [x, y] = queue.pop()!;
    for (const [dx, dy] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
      const nx = x + dx;
      const ny = y + dy;
      const key = `${nx},${ny}`;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height || seen.has(key) || blocked.has(key)) continue;
      seen.add(key);
      queue.push([nx, ny]);
    }
  }
  return seen.size === free;
}

export function layout(rules: Rules, s: GameState): Obstacle[] {
  const { width, height } = rules;
  // the setting is a share of the tiles, so that a tiny board may have none
  const want = Math.min(MAX_OBSTACLES, Math.round((width * height * (rules.obstacles ?? 0)) / 100));
  const out: Obstacle[] = [];
  const blocked = new Set<string>();
  const pick = (n: number) => Math.floor(random(s) * n);
  for (let tries = 0; want > 0 && height > 2 && tries < 300 && out.length < want; tries++) {
    const x = pick(width);
    const y = 1 + pick(height - 2);
    // its twin, as the other player sees it
    const twin = { x: width - 1 - x, y: height - 1 - y };
    const spots = twin.x === x && twin.y === y ? [{ x, y }] : [{ x, y }, twin];
    // apart from each other, not bunched into one lump
    if (spots.length === 2 && Math.abs(twin.x - x) + Math.abs(twin.y - y) < 2) continue;
    const cells = spots.map((p) => `${p.x},${p.y}`);
    if (cells.some((c) => blocked.has(c)) || out.length + spots.length > MAX_OBSTACLES) continue;
    if (!open(width, height, new Set([...blocked, ...cells]))) continue;
    for (const c of cells) blocked.add(c);
    for (const p of spots) out.push({ uid: s.nextUid++, kind: 'rock', ...p, w: 1, h: 1, life: LIFE_PER_TILE });
  }
  return out;
}
