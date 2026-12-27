import { describe, expect, it } from 'vitest';
import { BOT_SHARE, START, botStyle, mmrOf, rankOf, rate, type Skill } from '../src/net/mmr';

const settled: Skill = { mu: 40, sigma: 2.5 };
const change = (before: Skill, after: Skill) => mmrOf(after.mu) - mmrOf(before.mu);

describe('MMR', () => {
  it('starts everyone at 600', () => expect(mmrOf(START.mu)).toBe(600));

  it('moves settled equals by 10, winner up and loser down', () => {
    expect(change(settled, rate(settled, settled, true))).toBe(10);
    expect(change(settled, rate(settled, settled, false))).toBe(-10);
  });

  it('gives half as much against a bot', () => expect(change(settled, rate(settled, settled, true, BOT_SHARE))).toBe(5));

  it('pays more for beating someone stronger', () => {
    const better = { mu: 45, sigma: 2.5 };
    const worse = { mu: 35, sigma: 2.5 };
    expect(change(settled, rate(settled, better, true))).toBeGreaterThan(10);
    expect(change(settled, rate(settled, worse, true))).toBeLessThan(10);
    expect(change(settled, rate(settled, worse, false))).toBeLessThan(-10);
  });

  it('moves a new player a lot at first and settles down', () => {
    let me = START;
    expect(change(me, rate(me, me, true))).toBeGreaterThan(60);
    for (let i = 0; i < 60; i++) me = rate(me, { mu: me.mu, sigma: 2.5 }, i % 2 === 0);
    expect(me.sigma).toBe(2.5);
    expect(change(me, rate(me, { mu: me.mu, sigma: 2.5 }, true))).toBe(10);
  });

  it('survives a hopeless upset', () => {
    const after = rate({ mu: 0, sigma: 2.5 }, { mu: 90, sigma: 2.5 }, true);
    expect(Number.isFinite(after.mu) && Number.isFinite(after.sigma)).toBe(true);
  });

  it('names ranks and divisions', () => {
    expect(rankOf(0)).toMatchObject({ name: 'Bronze I', division: 'I' });
    expect(rankOf(600)).toMatchObject({ name: 'Gold III', division: 'II' });
    expect(rankOf(994).name).toBe('Diamond III');
    expect(rankOf(995)).toMatchObject({ name: 'Champion I', division: 'I' });
    expect(rankOf(2000)).toMatchObject({ name: 'Supersonic Legend', division: '' });
  });

  it('gives stronger bots at higher MMR', () => {
    expect(botStyle(300).careless).toBe(true);
    expect(botStyle(300).noise).toBeGreaterThan(botStyle(700).noise);
    expect(botStyle(900)).toEqual({ careless: false, noise: 0, deep: false });
    expect(botStyle(1200).deep).toBe(true);
  });
});
