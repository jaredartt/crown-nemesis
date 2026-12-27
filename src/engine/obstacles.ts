/**
 * Trees, rocks and little mountains that stand on some tiles. They block the way and can be broken,
 * with 50 life for each tile they cover. They are laid out from the match's seed, the same way up from
 * both chairs, never on a home row, and never so as to wall anything off.
 */
import { random } from './draw';
import type { GameState, Obstacle, ObstacleKind, Rules } from './types';

export const LIFE_PER_TILE = 50;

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
  const want = Math.round((width * height * (rules.obstacles ?? 0)) / 100);
  const out: Obstacle[] = [];
  const blocked = new Set<string>();
  const pick = (n: number) => Math.floor(random(s) * n);
  for (let tries = 0; want > 0 && height > 2 && tries < 300 && blocked.size < want; tries++) {
    const long = random(s) < 0.35;
    const flat = random(s) < 0.5;
    const w = long && flat ? 2 : 1;
    const h = long && !flat ? 2 : 1;
    if (w > width || h > height - 2) continue;
    const x = pick(width - w + 1);
    const y = 1 + pick(height - 1 - h);
    // its twin, as the other player sees it
    const twin = { x: width - x - w, y: height - y - h, w, h };
    const piece = { x, y, w, h };
    const pieces = twin.x === x && twin.y === y ? [piece] : [piece, twin];
    const cells = pieces.flatMap(tilesOf).map(([cx, cy]) => `${cx},${cy}`);
    // one tile over is fine when a pair needs it, more is not
    if (new Set(cells).size !== cells.length || cells.some((c) => blocked.has(c)) || blocked.size + cells.length > want + 1) continue;
    if (!open(width, height, new Set([...blocked, ...cells]))) continue;
    for (const c of cells) blocked.add(c);
    const kind: ObstacleKind = (['tree', 'rock', 'mountain'] as const)[pick(3)];
    for (const p of pieces) out.push({ uid: s.nextUid++, kind, ...p, life: LIFE_PER_TILE * w * h });
  }
  return out;
}
