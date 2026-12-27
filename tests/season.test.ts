import { describe, expect, it } from 'vitest';
import { DAILY_CROWNS, XP_PER_LEVEL, award, current, levelOf, seasonEnd, seasonOf, type Purse } from '../src/net/season';
import { DEFAULT_CONFIG, cleanConfig } from '../src/net/settings';

const now = Date.UTC(2026, 11, 27);
const empty: Purse = { season: 0, xp: 0, crowns: 0, day: '', today: 0 };
const rewards = DEFAULT_CONFIG.rewards;

describe('season', () => {
  it('lasts three months and then starts the level again, keeping Crowns', () => {
    expect(seasonOf(now)).toBe(1);
    expect(seasonOf(seasonEnd(1) - 1)).toBe(1);
    expect(seasonOf(seasonEnd(1))).toBe(2);
    const p = current({ season: 1, xp: 900, crowns: 7, day: '', today: 0 }, seasonEnd(1));
    expect([p.season, p.xp, p.crowns]).toEqual([2, 0, 7]);
  });

  it('gives a Crown for a win, up to ten a day', () => {
    let p = empty;
    for (let i = 0; i < 14; i++) p = award(p, [], true, true, now).purse;
    expect(p.crowns).toBe(DAILY_CROWNS);
    expect(award(p, [], true, true, now + 86_400_000).gain.crowns).toBe(1);
    expect(award(p, [], false, true, now).gain.crowns).toBe(0);
  });

  it('pays each level once as it is passed, and stops at 50', () => {
    const first = award({ ...empty, season: 1, xp: XP_PER_LEVEL - 10 }, rewards, false, true, now);
    expect(first.gain).toMatchObject({ level: 2, levelUp: true, crowns: 2 });
    expect(award(first.purse, rewards, false, true, now).gain.crowns).toBe(0);
    expect(levelOf(10 ** 9)).toBe(50);
  });

  it('cleans up rewards sent by the Workshop', () => {
    const c = cleanConfig({ rewards: [{ level: 9, crowns: 4 }, { level: 3, crowns: -2 }, { level: 1, crowns: 9 }, { level: 9, crowns: 6 }] });
    expect(c.rewards).toEqual([{ level: 3, crowns: 0 }, { level: 9, crowns: 6 }]);
  });
});
