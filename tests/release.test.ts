import { describe, expect, it } from 'vitest';
import { CHANGELOG } from '../src/data/changelog';

describe('versions', () => {
  const minor = CHANGELOG.map((r) => Number(r.version.slice(2)));

  it('stay 0.x while the game is unfinished', () => {
    for (const r of CHANGELOG) expect(r.version).toMatch(/^0\.\d+$/);
  });

  it('are listed newest first, each with notes', () => {
    expect(minor).toEqual([...minor].sort((a, b) => b - a));
    expect(new Set(minor).size).toBe(minor.length);
    for (const r of CHANGELOG) expect(r.notes.length).toBeGreaterThan(0);
  });
});
