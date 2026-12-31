/**
 * The default card set, written entirely as data. The Workshop edits copies of these records;
 * the engine never looks at a card's id to decide what it does.
 */
import type { AbilityDef, CardArt, CardDef, CardType, Condition, Effect, Library, SideFilter, Trigger, Who } from '../engine/types';
import sizes from './artSizes.json';

type Focus = [x: number, y: number, zoom: number];

const art = (id: string, card: Focus, token: Focus): CardArt => {
  const [w, h] = (sizes as unknown as Record<string, [number, number]>)[id] ?? [800, 1120];
  const crop = ([x, y, zoom]: Focus) => ({ x, y, zoom });
  return { src: `art/${id}.webp`, w, h, card: crop(card), token: crop(token) };
};
/** The same, with the hand's and the reading card drawn in as close as the card standing up. */
const closer = (a: CardArt): CardArt => ({ ...a, tall: { y: a.card.y, zoom: a.card.zoom } });
const rendered = (id: string) => art(id, [0.5, 0.5, 1], [0.5, 0.52, 1.08]);

const ability = (name: string, who: Who, side: SideFilter, effects: Effect[], opts: Partial<AbilityDef> = {}): AbilityDef => ({
  name, kind: 'ability', when: 'action', who, side, radius: 0, conditions: [] as Condition[], effects, cooldown: 0, ...opts,
});
const passive = (name: string, when: Trigger, who: Who, side: SideFilter, effects: Effect[], opts: Partial<AbilityDef> = {}) =>
  ability(name, who, side, effects, { kind: 'passive', when, ...opts });

// cost, speed, reach, life, strength
type Stats = [number, number, number, number, number];

/** Anything a card has beyond its numbers, traits and main ability. */
type More = Partial<Pick<CardDef, 'keywords' | 'token' | 'extra' | 'crit' | 'parry' | 'maxHits' | 'walkable' | 'oneUse'>>;

const card = (id: string, name: string, type: CardType, tags: string[], [cost, speed, reach, life, strength]: Stats, cardArt: CardArt, ab: AbilityDef | null, more: More = {}): CardDef => ({
  id, name, type, tags, cost, speed, reach, life, strength, ability: ab, art: cardArt, keywords: [], ...more,
});

// The cards that came over from the first Crown Nemesis keep its movement, reach and powers. What a card
// costs (and here and there its life or strength) is set so that every score is fair: docs/card-values.md.
const CARDS: CardDef[] = [
  // ───────── Kings and queens
  card('dereo', 'King Dereo', 'king', ['King'], [0, 1, 1, 150, 35], art('dereo', [0.5, 0.5, 1], [0.5, 0.31, 1.55]),
    passive('Last Blaze', 'onHurt', 'all', 'ally', [{ type: 'stat', stat: 'crit', amount: 50, duration: 'game' }], { conditions: [{ type: 'selfLifePct', value: 20 }], limit: 1, vfx: 'tktk02_Fire3' })),
  card('stelaris', 'King Stelaris', 'king', ['King'], [0, 1, 1, 120, 30], art('stelaris', [0.47, 0.5, 1], [0.47, 0.42, 1.2]),
    passive('Autumn Vigil', 'onAllyDeath', 'all', 'ally', [{ type: 'heal', amount: 5 }], { vfx: 'tktk01_Fire1' })),
  card('miah', 'Queen Miah', 'king', ['King'], [0, 1, 1, 95, 30], art('miah', [0.52, 0.45, 1.1], [0.49, 0.26, 2]),
    passive('Rally Blade', 'aura', 'adjacent', 'ally', [{ type: 'modifier', stat: 'strength', amount: 10 }], { vfx: 'tktk01_Sword18' })),
  card('aurelle', 'Queen Aurelle', 'king', ['King', 'Mage'], [0, 1, 2, 65, 15], art('aurelle', [0.5, 0.45, 1.1], [0.49, 0.29, 1.7]),
    ability('Orb of Mending', 'chosen', 'ally', [{ type: 'heal', amount: 30 }, { type: 'cleanse' }], { radius: 3, cooldown: 1, vfx: 'tktk01_Cure2' })),

  // ───────── Units
  card('shu', 'Shu', 'unit', ['Rogue'], [3, 3, 1, 35, 25], art('shu', [0.47, 0.45, 1.12], [0.47, 0.44, 1.4]), null, { keywords: ['shelter'] }),
  card('staccata', 'Staccata', 'unit', ['Knight'], [5, 2, 1, 80, 15], art('staccata', [0.5, 0.5, 1], [0.52, 0.45, 1.3]), null, { keywords: ['doubleStrike'] }),
  card('mako', 'Mako', 'unit', ['Rogue'], [3, 2, 1, 55, 30], art('mako', [0.5, 0.5, 1], [0.5, 0.28, 1.6]),
    ability('Bomb', 'tile', 'any', [{ type: 'summon', cardId: 'bomb' }], { vfx: 'tktk02_Gun4' })),
  card('himanta', 'Himanta', 'unit', ['Rogue'], [5, 2, 1, 70, 25], art('himanta', [0.47, 0.5, 1], [0.48, 0.52, 1.1]),
    passive('Venom Tail', 'onHit', 'foe', 'enemy', [{ type: 'status', status: 'stunned' }], { vfx: 'tktk02_Claw3' })),
  card('marin', 'Marin', 'unit', ['Mage'], [3, 2, 2, 35, 15], art('marin', [0.47, 0.52, 1.2], [0.46, 0.35, 1.7]),
    ability('Tidal Mend', 'chosen', 'ally', [{ type: 'heal', amount: 35 }], { vfx: 'NextSoft01_MagicWater' })),
  card('nara', 'Nara', 'unit', ['Rogue'], [4, 2, 2, 75, 25], art('nara', [0.62, 0.5, 1.05], [0.46, 0.33, 1.7]),
    passive('Royal Ward', 'aura', 'self', 'ally', [{ type: 'modifier', stat: 'damageTakenPct', amount: -100, vsTag: 'King' }], { vfx: 'tktk01_hozyo5' })),
  card('dorme', 'Dorme', 'unit', ['Rogue'], [4, 2, 2, 65, 25], art('dorme', [0.52, 0.5, 1], [0.53, 0.31, 1.8]), null, { keywords: ['strikeFirst'] }),
  card('keidos', 'Keidos', 'unit', ['Knight'], [3, 1, 1, 90, 20], closer(art('keidos', [0.46, 0.52, 1.25], [0.44, 0.41, 2.3])),
    passive('Breakthrough', 'onParried', 'foe', 'enemy', [{ type: 'strike', percent: 200 }], { vfx: 'tktk02_Spear1' })),
  card('eva', 'Eva', 'unit', ['Rogue'], [8, 2, 2, 80, 20], art('eva', [0.5, 0.5, 1], [0.49, 0.29, 1.75]),
    ability("Nature's Whisper", 'chosen', 'ally', [{ type: 'heal', amount: 20 }], { vfx: 'MAGICALxSPIRAL_Sylph13' })),
  card('fey', 'Fey', 'unit', ['Mage'], [7, 2, 3, 85, 15], art('fey', [0.47, 0.5, 1], [0.46, 0.31, 1.6]),
    ability('Embers', 'chosen', 'enemy', [
      { type: 'status', status: 'burned', if: [{ type: 'notStatus', status: 'burned' }] },
      { type: 'damage', amount: 30, if: [{ type: 'status', status: 'burned' }] },
    ], { vfx: 'tktk01_Dark2' })),
  card('sinie', 'Sinie', 'unit', ['Mage'], [7, 2, 3, 65, 15], art('sinie', [0.5, 0.45, 1.05], [0.51, 0.22, 2.2]),
    ability('Venom', 'chosen', 'enemy', [
      { type: 'status', status: 'poisoned', if: [{ type: 'notStatus', status: 'poisoned' }] },
      { type: 'damage', amount: 40, if: [{ type: 'status', status: 'poisoned' }] },
    ], { vfx: 'tktk01_Dark3' })),
  card('solenne', 'Solenne', 'unit', ['Mage'], [3, 2, 1, 70, 20], art('solenne', [0.45, 0.5, 1], [0.46, 0.28, 1.7]),
    ability('Guardian Light', 'chosen', 'ally', [{ type: 'status', status: 'protected' }], { radius: 2, vfx: 'MAGICALxSPIRAL_Magic2_holy' })),
  card('veyl', 'Veyl', 'unit', ['Flying'], [4, 3, 1, 45, 35], art('veyl', [0.42, 0.42, 1.05], [0.36, 0.25, 1.9]),
    passive('Headlong', 'onKill', 'self', 'ally', [{ type: 'refresh' }], { vfx: 'MAGICALxSPIRAL_Sylph2' })),
  card('anna-unno', 'Anna & Unno', 'unit', ['Flying'], [5, 3, 1, 55, 25], art('anna-unno', [0.55, 0.45, 1], [0.63, 0.33, 1.45]),
    passive('Cyclone Punch', 'onHit', 'foe', 'enemy', [{ type: 'status', status: 'stunned' }], { vfx: 'NextSoft01_MagicTornade' })),
  card('lumea', 'Lumea', 'unit', ['Flying'], [5, 4, 2, 75, 20], art('lumea', [0.5, 0.5, 1], [0.5, 0.29, 1.45]),
    ability('Tornado', 'tile', 'any', [{ type: 'summon', cardId: 'tornado' }], { vfx: 'tktk01_Wind1' }), { keywords: ['flying'] }),
  card('umiro', 'Umiro', 'unit', ['Mage'], [5, 1, 4, 75, 15], art('umiro', [0.48, 0.45, 1], [0.47, 0.26, 1.6]),
    passive('Inspire', 'aura', 'adjacent', 'ally', [{ type: 'modifier', stat: 'strength', amount: 5 }], { vfx: 'Pierre02_CosmicMist' })),
  card('lium', 'Lium', 'unit', ['Knight'], [4, 1, 1, 70, 35], art('lium', [0.47, 0.54, 1.35], [0.48, 0.4, 2.3]), null, { keywords: ['parryAll'], crit: 10, parry: 10 }),
  card('cheneus', 'Cheneus', 'unit', ['Mage'], [3, 1, 3, 45, 15], art('cheneus', [0.5, 0.47, 1.3], [0.53, 0.4, 1.55]),
    ability('Witchfire', 'chosen', 'enemy', [{ type: 'damage', amount: 25 }, { type: 'status', status: 'burned' }], { vfx: 'tktk02_Dark2' })),
  card('dione-grifo', 'Dione & Grifo', 'unit', ['Knight'], [5, 1, 1, 95, 30], art('dione-grifo', [0.5, 0.5, 1], [0.47, 0.29, 1.4]),
    ability('Back to Back', 'around', 'any', [{ type: 'damage', amount: 20 }], { radius: 2, vfx: 'tktk01_Sword8' })),
  card('wuzu', 'Wuzu', 'unit', ['Flying'], [2, 3, 2, 70, 0], art('wuzu', [0.48, 0.46, 1.1], [0.48, 0.38, 1.45]),
    passive('Power Surge', 'turnStart', 'self', 'ally', [{ type: 'stat', stat: 'strength', amount: 5, duration: 'game' }], { limit: 7, vfx: 'tktk01_Cure5' }), { keywords: ['flying'] }),
  card('maluc', 'Maluc', 'unit', ['Knight'], [3, 2, 1, 70, 20], art('maluc', [0.55, 0.5, 1], [0.52, 0.36, 1.8]),
    passive('Sharp Lookout', 'onHurt', 'self', 'ally', [{ type: 'stat', stat: 'strength', amount: 10, duration: 'game' }], { limit: 1, vfx: 'tktk01_Cure5' })),
  card('leana', 'Leana', 'unit', ['Rogue'], [5, 3, 1, 60, 20], art('leana', [0.5, 0.45, 1], [0.46, 0.32, 1.6]),
    passive('Big Bite', 'onHit', 'foe', 'enemy', [{ type: 'status', status: 'broken' }], { vfx: 'tktk02_Claw3' })),
  card('aza', 'Aza', 'unit', ['Mage'], [5, 1, 3, 55, 20], art('aza', [0.47, 0.5, 1.05], [0.47, 0.27, 2.1]),
    ability('Fireball', 'chosen', 'enemy', [{ type: 'damage', amount: 35 }], { vfx: 'tktk01_Fire3' })),
  card('siusto', 'Siusto', 'unit', ['Knight'], [5, 2, 1, 85, 30], art('siusto', [0.55, 0.5, 1], [0.62, 0.23, 2]),
    passive('Red Charge', 'onKill', 'self', 'ally', [{ type: 'heal', amount: 20 }], { vfx: 'tktk01_Cure2' })),
  // these two wait for their pictures, so they stay out of decks
  card('caela', 'Caela', 'unit', ['Flying'], [5, 4, 2, 80, 15], rendered('powder-keg'),
    ability('Swap', 'two', 'any', [{ type: 'swap' }], { radius: 2, vfx: 'MAGICALxSPIRAL_Sylph1' }), { keywords: ['flying'], token: true }),
  card('leos', 'Leos', 'unit', ['Flying'], [5, 3, 1, 95, 25], rendered('powder-keg'), null, { keywords: ['flying'], maxHits: 1, token: true }),

  // ───────── Summoned only
  card('bomb', 'Bomb', 'structure', ['Structure'], [0, 0, 1, 15, 0], rendered('powder-keg'),
    passive('Blast', 'onStep', 'foe', 'any', [{ type: 'damage', amount: 30 }, { type: 'status', status: 'burned' }], { vfx: 'tktk01_Fire3' }),
    { token: true, walkable: true, oneUse: true, extra: [passive('Shrapnel', 'onDeath', 'adjacent', 'any', [{ type: 'status', status: 'burned' }], { vfx: 'tktk01_Fire3' })] }),
  card('tornado', 'Tornado', 'structure', ['Structure'], [0, 0, 1, 25, 0], { ...art('tornado', [0.5, 0.5, 1], [0.5, 0.52, 1.1]), src: 'art/tornado.svg' },
    passive('Gale', 'onStep', 'foe', 'any', [{ type: 'throw', distance: 3 }], { vfx: 'NextSoft01_MagicTornade' }), { token: true, walkable: true }),
  card('powder-keg', 'Powder Keg', 'structure', ['Structure'], [0, 0, 1, 10, 0], rendered('powder-keg'),
    passive('Boom', 'onDeath', 'adjacent', 'any', [{ type: 'damage', amount: 35 }], { vfx: 'tktk01_Fire3' }), { token: true }),
  card('underworld-wall', 'Underworld Wall', 'structure', ['Structure'], [0, 0, 1, 20, 0], rendered('underworld-wall'), null, { token: true }),
];

export const DEFAULT_LIBRARY: Library = Object.fromEntries(CARDS.map((c) => [c.id, c]));
