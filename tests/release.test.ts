import { describe, expect, it } from 'vitest';
import { CHANGELOG } from '../src/data/changelog';
import { DEFAULT_CONFIG, cleanConfig } from '../src/net/settings';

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

describe('the map setting', () => {
  it('is kept, and anything else means the island', () => {
    expect(cleanConfig({ ...DEFAULT_CONFIG, map: 'white' }).map).toBe('white');
    expect(cleanConfig({ map: 'lava' }).map).toBe('classic');
    expect(cleanConfig({}).map).toBe('classic');
  });
});
