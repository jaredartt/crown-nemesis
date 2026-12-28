/**
 * The coloured words and icons in rules text: statuses, damage, healing and fragments. All of it is read
 * from the data, so a card edited in the Workshop reads right by itself.
 */
import { IconHeartPlus, IconSword } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { abilitiesOf } from '../engine/query';
import type { CardDef, Ctx, StatusDef } from '../engine/types';
import { STATUS_ICONS } from './icons';
import { Fragment } from './Mark';

export interface Mark {
  key: string;
  label: string;
  color: string;
  icon: ReactNode;
}

export const statusMark = (d: StatusDef): Mark => ({
  key: d.id,
  label: d.name,
  color: d.color,
  icon: <span className="glyph" dangerouslySetInnerHTML={{ __html: STATUS_ICONS[d.icon] ?? STATUS_ICONS.star }} />,
});

const DAMAGE: Mark = { key: 'damage', label: 'Damage', color: '#d93a55', icon: <IconSword /> };
const HEAL: Mark = { key: 'heal', label: 'Heal', color: '#1f9d5c', icon: <IconHeartPlus /> };
// what a match is paid in; crowns are the shop's money, so these are fragments, a rhombus each
const COINS: Mark = { key: 'coins', label: 'Fragments', color: '#2f6bff', icon: <Fragment /> };

/** The statuses a card's ability hands out or asks about. */
export function statusesIn(ctx: Ctx, card: CardDef): StatusDef[] {
  const all = abilitiesOf(card);
  const ids = all.flatMap((ab) => [
    ...ab.effects.map((e) => (e.type === 'status' ? e.status : '')),
    ...[...ab.conditions, ...ab.effects.flatMap((e) => e.if ?? [])].map((c) => (c.type === 'status' || c.type === 'notStatus' ? c.status : '')),
  ]);
  const text = all.map((ab) => ab.text ?? '').join(' ').toLowerCase();
  return ctx.rules.statuses.filter((d) => ids.includes(d.id) || text.includes(d.name.toLowerCase()));
}

/** Rules text with status names, damage, healing and fragments in colour, each behind its icon. */
export function rich(ctx: Ctx, text: string): ReactNode[] {
  const words: [string, Mark][] = [
    ...ctx.rules.statuses.map((d) => [d.name.toLowerCase(), statusMark(d)] as [string, Mark]),
    ['poison', statusMark(ctx.rules.statuses.find((d) => d.id === 'poisoned') ?? ctx.rules.statuses[0])],
    ['damage', DAMAGE],
    ['heals', HEAL],
    ['heal', HEAL],
    ['fragments', COINS],
    ['fragment', COINS],
    ['coins', COINS],
    ['coin', COINS],
  ];
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const split = new RegExp(`\\b(${words.map(([w]) => escape(w)).join('|')})\\b`, 'gi');
  return text.split(split).map((part, i) => {
    if (i % 2 === 0) return part;
    const mark = words.find(([w]) => w === part.toLowerCase())![1];
    return (
      <span className="key" key={i} style={{ color: mark.color }}>
        {mark.icon}
        {part}
      </span>
    );
  });
}
