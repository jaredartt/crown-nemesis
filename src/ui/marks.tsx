/**
 * The coloured words and icons in rules text: statuses, damage, healing and fragments. All of it is read
 * from the data, so a card edited in the Workshop reads right by itself. Where a card is being read,
 * each word can be tapped to have it explained.
 */
import { IconHeartPlus, IconSword } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { describeStatus } from '../engine/describe';
import type { Ctx, StatusDef } from '../engine/types';
import { STATUS_ICONS } from './icons';
import { Fragment } from './Mark';

export interface Mark {
  key: string;
  label: string;
  color: string;
  icon: ReactNode;
  about: string; // what the word means, in a sentence or two
}

export const statusMark = (d: StatusDef): Mark => ({
  key: d.id,
  label: d.name,
  color: d.color,
  icon: <span className="glyph" dangerouslySetInnerHTML={{ __html: STATUS_ICONS[d.icon] ?? STATUS_ICONS.star }} />,
  about: describeStatus(d),
});

/** The words that are not statuses, explained by the rule numbers in force. */
function common(rules: Ctx['rules']) {
  const swing = rules.variance ? ` Each lands up to ${rules.variance} above or below its number.` : '';
  const damage: Mark = { key: 'damage', label: 'Damage', color: '#d93a55', icon: <IconSword />, about: `Takes life away.${swing}` };
  const heal: Mark = { key: 'heal', label: 'Heal', color: '#1f9d5c', icon: <IconHeartPlus />, about: `Gives life back, never past full.${swing}` };
  // what a match is paid in; crowns are the shop's money, so these are fragments, a rhombus each
  const about = `What cards cost to play. You get ${rules.coinsPerTurn} more each turn and keep what you don’t spend.`;
  const coins: Mark = { key: 'coins', label: 'Fragments', color: '#2f6bff', icon: <Fragment />, about };
  return { damage, heal, coins };
}

/** One coloured word behind its icon; a button where it can be asked about. */
export function Word({ mark, text, tell }: { mark: Mark; text: string; tell?: (mark: Mark) => void }) {
  const inside = (
    <>
      {mark.icon}
      {text}
    </>
  );
  if (!tell)
    return (
      <span className="key" style={{ color: mark.color }}>
        {inside}
      </span>
    );
  return (
    <button
      type="button"
      className="key"
      style={{ color: mark.color }}
      onClick={(e) => {
        e.stopPropagation(); // the card stays where it is
        tell(mark);
      }}
    >
      {inside}
    </button>
  );
}

/** Rules text with status names, damage, healing and fragments in colour, each behind its icon. With `tell`, they can be tapped. */
export function rich(ctx: Ctx, text: string, tell?: (mark: Mark) => void): ReactNode[] {
  const { damage, heal, coins } = common(ctx.rules);
  const words: [string, Mark][] = [
    ...ctx.rules.statuses.map((d) => [d.name.toLowerCase(), statusMark(d)] as [string, Mark]),
    ['poison', statusMark(ctx.rules.statuses.find((d) => d.id === 'poisoned') ?? ctx.rules.statuses[0])],
    ['damage', damage],
    ['heals', heal],
    ['heal', heal],
    ['fragments', coins],
    ['fragment', coins],
    ['coins', coins],
    ['coin', coins],
  ];
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const split = new RegExp(`\\b(${words.map(([w]) => escape(w)).join('|')})\\b`, 'gi');
  return text.split(split).map((part, i) => {
    if (i % 2 === 0) return part;
    const mark = words.find(([w]) => w === part.toLowerCase())![1];
    return <Word key={i} mark={mark} text={part} tell={tell} />;
  });
}
