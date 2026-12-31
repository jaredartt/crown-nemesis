import { describe, expect, it } from 'vitest';
import { after, earned, readKey, softReset, titleText, type SeasonRecord } from '../src/net/ladder';
import { LEAGUES, START, leagueOf, mmrOf } from '../src/net/mmr';
import { byStanding } from '../src/net/social';

const fresh: SeasonRecord = { season: 1, games: 0, wins: 0, peak: 0 };

describe('ranked season', () => {
  it('has the leagues from Bronze to Legend', () => {
    expect(LEAGUES.map((l) => l.name)).toEqual(['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Champion', 'Grand Champion', 'Legend']);
    expect(leagueOf(1200).id).toBe('grand-champion');
  });

  it('gives the season reward for ten wins, at the best league held after placing', () => {
    let r = fresh;
    for (let i = 0; i < 9; i++) r = after(r, true, 1100);
    expect(r.peak).toBe(0); // not placed yet
    expect(earned(r)).toBeNull();
    r = after(r, true, 700);
    r = after(r, false, 500); // falling afterwards loses nothing
    expect([r.games, r.wins, r.peak]).toEqual([11, 10, 700]);
    expect(earned(r)).toBe('s1-platinum');
    expect(titleText('s1-grand-champion')).toBe('S1 Grand Champion');
    expect(readKey('lattice')).toBeNull();
  });

  it('pulls MMR part of the way back for a new season', () => {
    const high = softReset({ mu: 50, sigma: 2.5 });
    const low = softReset({ mu: 15, sigma: 2.5 });
    expect([mmrOf(high.mu), mmrOf(low.mu)]).toEqual([1000, 440]);
    expect(softReset(START).mu).toBe(START.mu);
    expect(high.sigma).toBeGreaterThan(2.5);
  });
});

describe('leaderboard', () => {
  const player = (name: string, mmr: number, placed = true) => ({ name, mmr, placed, avatar: '' });

  it('lists the best first, and whoever is still in placements after them', () => {
    const list = [player('new', 900, false), player('low', 500), player('high', 800), player('also', 500)].sort(byStanding);
    expect(list.map((p) => p.name)).toEqual(['high', 'also', 'low', 'new']);
  });
});
