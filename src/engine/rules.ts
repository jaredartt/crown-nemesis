import type { Ctx, Rules, StatusDef } from './types';

const status = (s: Partial<StatusDef> & Pick<StatusDef, 'id' | 'name' | 'icon' | 'color'>): StatusDef => ({
  negative: true,
  turnStartDamage: 0,
  strikeSelfDamage: 0,
  bonusDamageTaken: 0,
  damageTakenMultiplier: 1,
  blocksAction: false,
  expires: 'never',
  ...s,
});

/** Default rules. Every number here can be changed in the Workshop. */
export const DEFAULT_RULES: Rules = {
  width: 4,
  height: 5,
  obstacles: 0, // the server's setting decides this for real matches
  handSize: 4,
  deckSize: 15,
  coinsPerTurn: 3,
  counterRatio: 0.5,
  critChance: 0.05,
  critBonus: 0.5,
  parryChance: 0.05,
  variance: 2,
  cyclesPerTurn: 1,
  guardStatus: 'protected',
  quietTurns: 20,
  blockedShots: true,
  statuses: [
    status({ id: 'poisoned', name: 'Poisoned', icon: 'droplet', color: '#7bbf5a', turnStartPct: 10, vfx: 'tktk01_Dark3' }),
    status({ id: 'burned', name: 'Burned', icon: 'flame', color: '#ef7d3c', strikeSelfPct: 15, vfx: 'tktk02_Fire2' }),
    status({ id: 'broken', name: 'Broken', icon: 'shield-off', color: '#c96a8b', damageTakenMultiplier: 1.25, vfx: 'MAGICALxSPIRAL_Breakdown' }),
    status({
      id: 'protected',
      name: 'Protected',
      icon: 'shield-check',
      color: '#3d7bff',
      negative: false,
      damageTakenMultiplier: 0.5,
      expires: 'ownerTurnStart',
      vfx: 'tktk01_hozyo2',
    }),
    status({ id: 'stunned', name: 'Stunned', icon: 'bolt', color: '#e8c547', blocksAction: true, expires: 'ownerTurnEnd', vfx: 'MAGICALxSPIRAL_Thunder1' }),
  ],
};

/**
 * The same game with nothing left to chance. Forecasts and the computer opponent think with this, so
 * neither can read the next roll of the dice.
 */
export const withoutLuck = (ctx: Ctx): Ctx => ({ ...ctx, rules: { ...ctx.rules, critChance: 0, parryChance: 0 }, roll: () => 0, calm: true });
