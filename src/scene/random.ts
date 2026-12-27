/** A small seeded dice, so a place can be laid out the same way twice (mulberry32). */
export function dice(seed: number) {
  let n = seed >>> 0;
  const next = () => {
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const range = (a: number, b: number) => a + next() * (b - a);
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)];
  return { next, range, pick };
}
export type Dice = ReturnType<typeof dice>;
