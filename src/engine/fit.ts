/**
 * Working out what numbers are worth from field matches: a logistic regression of who won on what each
 * deck held. Every coefficient but the first is held at zero or above, so a card can never be made worse
 * by giving it more. See docs/card-values.md.
 */
import { fieldCards } from './lab';
import { delivered, kingFeatures, unitFeatures, UNIT_FEATURES, KING_FEATURES } from './worth';

/** Length of a match's row: the seat, what the units have, what the kings have. */
export const WIDTH = 1 + UNIT_FEATURES.length + KING_FEATURES.length;

/**
 * Field match `seed` as numbers: what the first deck holds, less what the second does. A dearer card
 * counts for less of what it has, by as much as `dear` says (see `delivered`).
 */
export function row(seed: number, dear: number): number[] {
  const { units, kings } = fieldCards(seed);
  const x = new Array<number>(WIDTH).fill(0);
  x[0] = 1;
  units.forEach((deck, side) => {
    const sign = side === 0 ? 1 : -1;
    for (const card of deck) {
      const f = unitFeatures(card);
      const share = delivered(dear, card.cost);
      for (let i = 0; i < f.length; i++) x[1 + i] += sign * 3 * share * f[i];
    }
    const k = kingFeatures(kings[side]);
    for (let i = 0; i < k.length; i++) x[WIDTH - k.length + i] += sign * k[i];
  });
  return x;
}

/** Solves `a · x = b` for a small symmetric matrix, by elimination. */
function solve(a: number[][], b: number[]): number[] {
  const m = a.map((r, i) => [...r, b[i]]);
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = c + 1; r < n; r++) {
      const f = m[r][c] / m[c][c];
      for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let v = m[r][n];
    for (let k = r + 1; k < n; k++) v -= m[r][k] * x[k];
    x[r] = v / m[r][r];
  }
  return x;
}

export interface Fitted {
  theta: number[];
  info: number[][]; // how firmly the matches pin each coefficient down (the curvature at the answer)
}

/**
 * The coefficients that best explain the results (1, 0 or a half each). What was known before comes in
 * as `prior`, so a few new matches nudge the answer and thousands move it.
 */
export function fit(rows: number[][], results: number[], prior?: Fitted): Fitted {
  const n = WIDTH;
  const start = prior?.theta ?? new Array<number>(n).fill(0);
  // without a prior, a faint pull to zero keeps coefficients nobody has tested from wandering
  const hold = prior?.info ?? Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0.01 : 0)));
  const loss = (t: number[]) => {
    let total = 0;
    for (let k = 0; k < rows.length; k++) {
      const x = rows[k];
      let z = 0;
      for (let i = 0; i < n; i++) z += x[i] * t[i];
      total += Math.log1p(Math.exp(-Math.abs(z))) + (z > 0 ? (1 - results[k]) * z : -results[k] * z);
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) total += ((t[i] - start[i]) * hold[i][j] * (t[j] - start[j])) / 2;
    return total;
  };

  let theta = [...start];
  let info = hold;
  let best = loss(theta);
  for (let round = 0; round < 60; round++) {
    const grad = Array.from({ length: n }, (_, i) => hold[i].reduce((sum, h, j) => sum + h * (theta[j] - start[j]), 0));
    const curve = hold.map((r) => [...r]);
    for (let k = 0; k < rows.length; k++) {
      const x = rows[k];
      let z = 0;
      for (let i = 0; i < n; i++) z += x[i] * theta[i];
      const p = 1 / (1 + Math.exp(-z));
      const w = p * (1 - p);
      for (let i = 0; i < n; i++) {
        if (!x[i]) continue;
        grad[i] += (p - results[k]) * x[i];
        const wx = w * x[i];
        for (let j = 0; j <= i; j++) curve[i][j] += wx * x[j];
      }
    }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) curve[i][j] = curve[j][i];
    info = curve;

    // whatever is pressed against zero and would go below it stays where it is this round
    const free = theta.map((t, i) => i).filter((i) => i === 0 || theta[i] > 0 || grad[i] < 0);
    const move = solve(free.map((i) => free.map((j) => curve[i][j] + (i === j ? 1e-9 : 0))), free.map((i) => -grad[i]));
    let step = 1;
    let moved = false;
    for (; step > 1e-4; step /= 2) {
      const next = [...theta];
      free.forEach((i, k) => (next[i] = i === 0 ? theta[i] + step * move[k] : Math.max(0, theta[i] + step * move[k])));
      const value = loss(next);
      if (value < best - 1e-9) {
        theta = next;
        best = value;
        moved = true;
        break;
      }
    }
    if (!moved) break;
  }
  return { theta, info };
}
