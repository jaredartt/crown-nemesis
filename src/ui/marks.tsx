/**
 * Coloured icons for what a card does: poison, fire, healing and so on. All of it is read from the
 * card's data, so a card edited in the Workshop wears the right icons by itself.
 */
import {
  IconArrowBackUpDouble, IconArrowBigDownLines, IconArrowBigRightLines, IconArrowsExchange, IconShield, IconShieldCheck, IconArrowBigUpLines, IconBolt, IconCards, IconSquareRotatedFilled,
  IconFeather, IconHeartPlus, IconRefresh, IconRun, IconSparkles, IconSword, IconSwords, IconUserPlus, IconVolumeOff,
} from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { abilitiesOf } from '../engine/query';
import type { CardDef, Ctx, Keyword, StatusDef } from '../engine/types';
import { STATUS_ICONS } from './icons';

export interface Mark {
  key: string;
  label: string;
  color: string;
  icon: ReactNode;
}

const KEYWORD_ICONS: Record<Keyword, ReactNode> = {
  strikeFirst: <IconBolt />,
  doubleStrike: <IconSwords />,
  rush: <IconRun />,
  flying: <IconFeather />,
  noCounter: <IconArrowBackUpDouble />,
  parryAll: <IconShieldCheck />,
  shelter: <IconShield />,
};

export const keywordMark = (k: Keyword, label: string): Mark => ({ key: k, label, color: '#2f6bff', icon: KEYWORD_ICONS[k] });

export const statusMark = (d: StatusDef): Mark => ({
  key: d.id,
  label: d.name,
  color: d.color,
  icon: <span className="glyph" dangerouslySetInnerHTML={{ __html: STATUS_ICONS[d.icon] ?? STATUS_ICONS.star }} />,
});

const DAMAGE: Mark = { key: 'damage', label: 'Damage', color: '#d93a55', icon: <IconSword /> };
const HEAL: Mark = { key: 'heal', label: 'Heal', color: '#1f9d5c', icon: <IconHeartPlus /> };
// what a match is paid in; crowns are the shop's money, so these are fragments, a rhombus each
const COINS: Mark = { key: 'coins', label: 'Fragments', color: '#2f6bff', icon: <IconSquareRotatedFilled /> };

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

export function cardMarks(ctx: Ctx, card: CardDef): Mark[] {
  const marks: Mark[] = [];
  for (const e of abilitiesOf(card).flatMap((ab) => ab.effects)) {
    if (e.type === 'damage' || e.type === 'strike') marks.push(DAMAGE);
    else if (e.type === 'swap') marks.push({ key: 'swap', label: 'Swap places', color: '#6b6478', icon: <IconArrowsExchange /> });
    else if (e.type === 'throw') marks.push({ key: 'push', label: 'Throw', color: '#6b6478', icon: <IconArrowBigRightLines /> });
    else if (e.type === 'heal') marks.push(HEAL);
    else if (e.type === 'coins') marks.push(COINS);
    else if (e.type === 'cleanse') marks.push({ key: 'cleanse', label: 'Cure', color: '#1795b8', icon: <IconSparkles /> });
    else if (e.type === 'push') marks.push({ key: 'push', label: 'Push', color: '#6b6478', icon: <IconArrowBigRightLines /> });
    else if (e.type === 'summon') marks.push({ key: 'summon', label: 'Summon', color: '#9a6b47', icon: <IconUserPlus /> });
    else if (e.type === 'refresh') marks.push({ key: 'refresh', label: 'Act again', color: '#2f6bff', icon: <IconRefresh /> });
    else if (e.type === 'draw') marks.push({ key: 'draw', label: 'Draw', color: '#2f6bff', icon: <IconCards /> });
    else if (e.type === 'silence') marks.push({ key: 'silence', label: 'Silence', color: '#6b6478', icon: <IconVolumeOff /> });
    else if (e.type === 'stat' || e.type === 'modifier') {
      // taking less damage is a good thing, so its sign reads the other way round
      const good = e.stat === 'damageTaken' || e.stat === 'damageTakenPct' ? e.amount < 0 : e.amount > 0;
      marks.push(good
        ? { key: 'boost', label: 'Boost', color: '#2f6bff', icon: <IconArrowBigUpLines /> }
        : { key: 'weaken', label: 'Weaken', color: '#8a4fd0', icon: <IconArrowBigDownLines /> });
    } else if (e.type === 'status') {
      const d = ctx.rules.statuses.find((x) => x.id === e.status);
      if (d) marks.push(statusMark(d));
    }
  }
  return marks.filter((m, i) => marks.findIndex((x) => x.key === m.key) === i);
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
