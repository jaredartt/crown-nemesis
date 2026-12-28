/**
 * The battle effects: every Effekseer sample effect in the game, what each moment of a match plays
 * unless the admin picks otherwise, and the names older saves knew a few of them by.
 */
import { EFFECT_ROWS, HATO_FILES } from './effects';

export interface FxInfo {
  id: string;
  name: string;
  pack: string;
  group: string;
  r: number; // how far it reaches as authored
  len: number; // frames, at 60 a second
  loop: boolean;
  file: string;
}

/** Sorted by what the name says it is; the first that fits wins. */
const GROUPS: [string, RegExp][] = [
  ['Nature', /^HATO/],
  ['Shields', /shield|hozyo/i],
  ['Blades', /sword|spear|lance|claw|drill/i],
  ['Lightning', /thunder|lightning|electric/i],
  ['Water & ice', /water|undine|ice|icicle|cold|aqua|snow/i],
  ['Wind', /wind|sylph|torn|sonic|storm/i],
  ['Fire', /fire|flame|salamander|meteo|ember/i],
  ['Healing', /cure|heal|powerup|aura|benediction/i],
  ['Dark', /dark|blood|calve|mist/i],
  ['Earth', /gohlem|rock|soil|stair|broken|breakdown|sand/i],
  ['Light', /light|holy|herald|magic_?circle|magicarea/i],
  ['Smoke', /smoke|atmosphere/i],
  ['Hits', /blow|hit|attack|impact|gun|arrow|whead|shockwave|actionlines/i],
  ['Magic & more', /./],
];

const readable = (s: string) =>
  s
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
    .trim()
    .replace(/^./, (c) => c.toUpperCase());

export const FX: Record<string, FxInfo> = Object.fromEntries(
  EFFECT_ROWS.map(([id, r, len, loop]) => {
    const cut = id.indexOf('_');
    const pack = id.slice(0, cut);
    const file = HATO_FILES[id] ? `effects/hato/${HATO_FILES[id]}.efkefc` : `effects/${id}.efkefc`;
    const group = GROUPS.find(([, test]) => test.test(id.startsWith('HATO') ? id : id.slice(cut + 1)))![0];
    return [id, { id, name: readable(id.slice(cut + 1)), pack, group, r, len, loop: !!loop, file }];
  }),
);

export const FX_GROUPS = GROUPS.map(([name]) => name);

export const thumb = (id: string) => `effects/thumbs/${id}.webp`;

/** The names cards and statuses were saved with before there was a whole library to choose from. */
const LEGACY: Record<string, { id: string; tint?: [number, number, number] }> = {
  hit: { id: 'tktk01_Blow5' },
  impact: { id: 'MAGICALxSPIRAL_Impact' },
  burst: { id: 'AndrewFM01_hit_eff' },
  stars: { id: 'tktk01_Light2' },
  ring: { id: 'tktk01_hozyo2' },
  firering: { id: 'tktk01_hozyo1' },
  vortex: { id: 'NextSoft01_MagicTornade' },
  rise: { id: 'tktk01_Cure3' },
  venom: { id: 'NextSoft01_MagicDark', tint: [130, 255, 90] },
  flame: { id: 'tktk02_Fire1' },
  smoke: { id: 'MAGICALxSPIRAL_foot_smoke1' },
};

/** What to play for a saved choice, old name or new; nothing for none or for one that is gone. */
export function resolveFx(value: string | undefined): { info: FxInfo; tint?: [number, number, number] } | undefined {
  if (!value) return undefined;
  const old = LEGACY[value];
  const info = FX[old?.id ?? value];
  return info && { info, tint: old?.tint };
}

export interface Slot {
  key: string;
  label: string;
  group: 'Fighting' | 'Arriving and moving' | 'Abilities' | 'The island';
  def: string; // an effect id, or empty for none
}

export const SLOTS = [
  { key: 'attack', label: 'Attack lands', group: 'Fighting', def: 'tktk01_Blow5' },
  { key: 'counter', label: 'Counter-attack lands', group: 'Fighting', def: 'MAGICALxSPIRAL_Impact' },
  { key: 'windup', label: 'Critical hit winds up', group: 'Fighting', def: 'NextSoft01_PowerUp' },
  { key: 'crit', label: 'Critical hit lands', group: 'Fighting', def: 'tktk01_Blow14' },
  { key: 'parry', label: 'Parry', group: 'Fighting', def: 'tktk01_hozyo3' },
  { key: 'death', label: 'A card is defeated', group: 'Fighting', def: 'Pierre02_FeatherBomb' },
  { key: 'rockHit', label: 'A rock is struck', group: 'Fighting', def: 'MAGICALxSPIRAL_Impact' },
  { key: 'rockBreak', label: 'A rock breaks', group: 'Fighting', def: 'MAGICALxSPIRAL_StairBroken' },
  { key: 'summon', label: 'Your card appears', group: 'Arriving and moving', def: 'tktk01_Cure6' },
  { key: 'summonRival', label: "Rival's card appears", group: 'Arriving and moving', def: 'tktk01_hozyo1' },
  { key: 'move', label: 'A card finishes moving', group: 'Arriving and moving', def: 'MAGICALxSPIRAL_foot_smoke1' },
  { key: 'ability', label: 'Ability starts', group: 'Abilities', def: 'Pierre02_Benediction' },
  { key: 'link', label: 'Ability flies to its targets', group: 'Abilities', def: 'tktk01_Light2' },
  { key: 'item', label: 'Item hits its target', group: 'Abilities', def: 'NextSoft01_MagicTornade' },
  { key: 'heal', label: 'Healing', group: 'Abilities', def: 'tktk01_Cure3' },
  { key: 'buff', label: 'A stat goes up', group: 'Abilities', def: 'tktk02_Light4' },
  { key: 'debuff', label: 'A stat goes down', group: 'Abilities', def: 'NextSoft01_MagicDark' },
  { key: 'torch', label: 'Torch flames', group: 'The island', def: 'NextSoft01_MagicFire1' },
  { key: 'air', label: 'In the air over the board', group: 'The island', def: '' },
] as const satisfies readonly Slot[];

export type SlotKey = (typeof SLOTS)[number]['key'];

export const NONE = 'none';

/** The effect id a moment plays, after the admin's choices; empty for none. */
export function slotFx(choices: Record<string, string> | undefined, key: SlotKey): string {
  const chosen = choices?.[key];
  if (chosen === NONE) return '';
  if (chosen && FX[chosen]) return chosen;
  return SLOTS.find((s) => s.key === key)!.def;
}
