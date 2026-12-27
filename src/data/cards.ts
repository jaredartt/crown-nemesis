/**
 * The default card set, written entirely as data. The Workshop edits copies of these records;
 * the engine never looks at a card's id to decide what it does.
 */
import type { AbilityDef, CardArt, CardDef, CardType, Condition, Effect, Keyword, Library, SideFilter, Trigger, Who } from '../engine/types';
import sizes from './artSizes.json';

type Focus = [x: number, y: number, zoom: number];

const art = (id: string, card: Focus, token: Focus): CardArt => {
  const [w, h] = (sizes as unknown as Record<string, [number, number]>)[id] ?? [800, 1120];
  const crop = ([x, y, zoom]: Focus) => ({ x, y, zoom });
  return { src: `art/${id}.webp`, w, h, card: crop(card), token: crop(token) };
};
const rendered = (id: string) => art(id, [0.5, 0.5, 1], [0.5, 0.52, 1.08]);

const ability = (name: string, who: Who, side: SideFilter, effects: Effect[], opts: Partial<AbilityDef> = {}): AbilityDef => ({
  name, kind: 'ability', when: 'action', who, side, radius: 0, conditions: [] as Condition[], effects, cooldown: 0, ...opts,
});
const passive = (name: string, when: Trigger, who: Who, side: SideFilter, effects: Effect[], opts: Partial<AbilityDef> = {}) =>
  ability(name, who, side, effects, { kind: 'passive', when, ...opts });

// cost, speed, reach, life, strength
type Stats = [number, number, number, number, number];

const card = (
  id: string, name: string, type: CardType, tags: string[], [cost, speed, reach, life, strength]: Stats,
  cardArt: CardArt, ab: AbilityDef | null, keywords: Keyword[] = [], token = false,
): CardDef => ({ id, name, type, tags, cost, speed, reach, life, strength, keywords, ability: ab, art: cardArt, ...(token ? { token } : {}) });

const CARDS: CardDef[] = [
  // ───────── Kings and queens
  card('dereo', 'King Dereo', 'king', ['King'], [0, 1, 1, 105, 30], art('dereo', [0.5, 0.5, 1], [0.5, 0.31, 1.55]),
    passive('Last Blaze', 'aura', 'all', 'ally', [{ type: 'modifier', stat: 'strength', amount: 10 }], { conditions: [{ type: 'selfLifeAtMost', value: 50 }] })),
  card('stelaris', 'King Stelaris', 'king', ['King'], [0, 1, 1, 110, 30], art('stelaris', [0.47, 0.5, 1], [0.47, 0.42, 1.2]),
    passive('Autumn Vigil', 'onAllyDeath', 'all', 'ally', [{ type: 'heal', amount: 15 }])),
  card('miah', 'Queen Miah', 'king', ['King'], [0, 1, 1, 95, 30], art('miah', [0.52, 0.45, 1.1], [0.49, 0.26, 2]),
    passive('Rally Blade', 'aura', 'adjacent', 'ally', [{ type: 'modifier', stat: 'strength', amount: 10 }])),
  card('aurelle', 'Queen Aurelle', 'king', ['King', 'Mage'], [0, 1, 2, 85, 20], art('aurelle', [0.5, 0.45, 1.1], [0.49, 0.29, 1.7]),
    ability('Orb of Mending', 'chosen', 'ally', [{ type: 'heal', amount: 30 }, { type: 'cleanse' }], { radius: 3, cooldown: 1 })),

  // ───────── Units
  card('shu', 'Shu', 'unit', ['Rogue'], [2, 1, 1, 55, 10], art('shu', [0.47, 0.45, 1.12], [0.47, 0.44, 1.4]),
    passive('Bloom', 'turnStart', 'adjacent', 'ally', [{ type: 'heal', amount: 10 }])),
  card('staccata', 'Staccata', 'unit', ['Knight'], [3, 2, 1, 50, 20], art('staccata', [0.5, 0.5, 1], [0.52, 0.45, 1.3]), null, ['doubleStrike']),
  card('mako', 'Mako', 'unit', ['Rogue'], [3, 2, 1, 40, 30], art('mako', [0.5, 0.5, 1], [0.5, 0.28, 1.6]), null, ['rush']),
  card('himanta', 'Himanta', 'unit', ['Rogue'], [3, 2, 1, 50, 25], art('himanta', [0.47, 0.5, 1], [0.48, 0.52, 1.1]),
    passive('Venom Tail', 'onHit', 'foe', 'enemy', [{ type: 'status', status: 'poisoned' }])),
  card('marin', 'Marin', 'unit', ['Mage'], [3, 2, 2, 40, 15], art('marin', [0.47, 0.52, 1.2], [0.46, 0.35, 1.7]),
    ability('Tidal Mend', 'chosen', 'ally', [{ type: 'heal', amount: 35 }])),
  card('nara', 'Nara', 'unit', ['Rogue'], [3, 2, 2, 40, 20], art('nara', [0.62, 0.5, 1.05], [0.46, 0.33, 1.7]),
    ability('Firecracker', 'tile', 'any', [{ type: 'summon', cardId: 'powder-keg' }])),
  card('dorme', 'Dorme', 'unit', ['Rogue'], [4, 2, 2, 50, 30], art('dorme', [0.52, 0.5, 1], [0.53, 0.31, 1.8]), null, ['strikeFirst']),
  card('keidos', 'Keidos', 'unit', ['Knight'], [4, 1, 1, 80, 35], art('keidos', [0.48, 0.45, 1.08], [0.48, 0.22, 1.9]),
    passive('Breakthrough', 'onHit', 'foe', 'enemy', [{ type: 'status', status: 'broken' }])),
  card('eva', 'Eva', 'unit', ['Rogue'], [4, 2, 2, 65, 20], art('eva', [0.5, 0.5, 1], [0.49, 0.29, 1.75]),
    ability("Nature's Whisper", 'within', 'ally', [{ type: 'status', status: 'protected' }], { radius: 1, cooldown: 1 })),
  card('fey', 'Fey', 'unit', ['Mage'], [4, 2, 3, 60, 15], art('fey', [0.47, 0.5, 1], [0.46, 0.31, 1.6]),
    ability('Cursed Wall', 'tile', 'any', [{ type: 'summon', cardId: 'underworld-wall' }])),
  card('solenne', 'Solenne', 'unit', ['Mage'], [4, 2, 1, 70, 20], art('solenne', [0.45, 0.5, 1], [0.46, 0.28, 1.7]),
    ability('Guardian Light', 'chosen', 'ally', [{ type: 'status', status: 'protected' }], { radius: 2 })),
  card('veyl', 'Veyl', 'unit', ['Flying'], [4, 3, 1, 45, 35], art('veyl', [0.42, 0.42, 1.05], [0.36, 0.25, 1.9]),
    passive('Headlong', 'onKill', 'self', 'ally', [{ type: 'refresh' }])),
  card('anna-unno', 'Anna & Unno', 'unit', ['Flying'], [5, 3, 1, 55, 25], art('anna-unno', [0.55, 0.45, 1], [0.63, 0.33, 1.45]),
    passive('Cyclone Punch', 'onHit', 'foe', 'enemy', [{ type: 'status', status: 'stunned' }])),
  card('lumea', 'Lumea', 'unit', ['Flying'], [5, 3, 2, 50, 20], art('lumea', [0.5, 0.5, 1], [0.5, 0.29, 1.45]),
    ability('Gale', 'chosen', 'enemy', [{ type: 'damage', amount: 10 }, { type: 'push', distance: 2 }])),
  card('umiro', 'Umiro', 'unit', ['Mage'], [5, 1, 2, 75, 20], art('umiro', [0.48, 0.45, 1], [0.47, 0.26, 1.6]),
    passive('Swamp Bringer', 'aura', 'adjacent', 'enemy', [{ type: 'silence' }])),
  card('lium', 'Lium', 'unit', ['Knight'], [5, 1, 1, 80, 40], art('lium', [0.47, 0.54, 1.35], [0.48, 0.4, 2.3]),
    passive('Always Ready', 'aura', 'self', 'ally', [{ type: 'modifier', stat: 'damageTaken', amount: -10 }])),
  card('cheneus', 'Cheneus', 'unit', ['Mage'], [5, 1, 3, 45, 15], art('cheneus', [0.5, 0.47, 1.3], [0.53, 0.4, 1.55]),
    ability('Witchfire', 'chosen', 'enemy', [{ type: 'damage', amount: 25 }, { type: 'status', status: 'burned' }])),
  card('dione-grifo', 'Dione & Grifo', 'unit', ['Knight'], [6, 1, 1, 95, 35], art('dione-grifo', [0.5, 0.5, 1], [0.47, 0.29, 1.4]),
    ability('Back to Back', 'adjacent', 'enemy', [{ type: 'damage', amount: 30 }])),
  card('wuzu', 'Wuzu', 'unit', ['Flying'], [6, 2, 2, 80, 35], art('wuzu', [0.48, 0.46, 1.1], [0.48, 0.38, 1.45]),
    passive('Regenerative Body', 'turnStart', 'self', 'ally', [{ type: 'heal', amount: 10 }])),

  // ───────── Structures
  card('stone-wall', 'Stone Wall', 'structure', ['Structure'], [2, 0, 1, 85, 0], rendered('stone-wall'),
    passive('Sturdy', 'aura', 'self', 'ally', [{ type: 'modifier', stat: 'damageTaken', amount: -10 }])),
  card('healing-spring', 'Healing Spring', 'structure', ['Structure'], [3, 0, 1, 45, 0], rendered('healing-spring'),
    passive('Fresh Water', 'turnStart', 'adjacent', 'ally', [{ type: 'heal', amount: 15 }])),
  card('war-banner', 'War Banner', 'structure', ['Structure'], [3, 0, 1, 35, 0], rendered('war-banner'),
    passive('Courage', 'aura', 'adjacent', 'ally', [{ type: 'modifier', stat: 'strength', amount: 10 }])),
  card('gold-mine', 'Gold Mine', 'structure', ['Structure'], [4, 0, 1, 40, 0], rendered('gold-mine'),
    passive('Rich Vein', 'turnStart', 'self', 'ally', [{ type: 'coins', amount: 1 }])),
  card('watchtower', 'Watchtower', 'structure', ['Structure'], [4, 0, 2, 50, 10], rendered('watchtower'),
    passive('High Ground', 'aura', 'adjacent', 'ally', [{ type: 'modifier', stat: 'reach', amount: 1 }])),

  // ───────── Items
  card('cleansing-herb', 'Cleansing Herb', 'item', ['Item'], [1, 0, 0, 0, 0], rendered('cleansing-herb'),
    ability('Purify', 'chosen', 'ally', [{ type: 'cleanse' }, { type: 'heal', amount: 10 }])),
  card('healing-potion', 'Healing Potion', 'item', ['Item'], [2, 0, 0, 0, 0], rendered('healing-potion'),
    ability('Drink', 'chosen', 'ally', [{ type: 'heal', amount: 45 }])),
  card('temporal-shield', 'Temporal Shield', 'item', ['Item'], [2, 0, 0, 0, 0], rendered('temporal-shield'),
    ability('Ward', 'chosen', 'ally', [{ type: 'status', status: 'protected' }])),
  card('poison-vial', 'Poison Vial', 'item', ['Item'], [2, 0, 0, 0, 0], rendered('poison-vial'),
    ability('Toxin', 'chosen', 'enemy', [{ type: 'damage', amount: 10 }, { type: 'status', status: 'poisoned' }], { conditions: [{ type: 'notCardType', cardType: 'king' }] })),
  card('sunder-hammer', 'Sunder Hammer', 'item', ['Item'], [2, 0, 0, 0, 0], rendered('sunder-hammer'),
    ability('Shatter', 'chosen', 'enemy', [{ type: 'damage', amount: 15 }, { type: 'status', status: 'broken' }])),
  card('fire-flask', 'Fire Flask', 'item', ['Item'], [3, 0, 0, 0, 0], rendered('fire-flask'),
    ability('Scorch', 'chosen', 'enemy', [{ type: 'damage', amount: 25 }, { type: 'status', status: 'burned' }])),
  card('war-drum', 'War Drum', 'item', ['Item'], [3, 0, 0, 0, 0], rendered('war-drum'),
    ability('Encore', 'chosen', 'ally', [{ type: 'refresh' }])),

  // ───────── Summoned only
  card('powder-keg', 'Powder Keg', 'structure', ['Structure'], [0, 0, 1, 10, 0], rendered('powder-keg'),
    passive('Boom', 'onDeath', 'adjacent', 'any', [{ type: 'damage', amount: 35 }]), [], true),
  card('underworld-wall', 'Underworld Wall', 'structure', ['Structure'], [0, 0, 1, 60, 0], rendered('underworld-wall'), null, [], true),
];

export const DEFAULT_LIBRARY: Library = Object.fromEntries(CARDS.map((c) => [c.id, c]));
