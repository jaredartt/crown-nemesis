/**
 * The coloured words and icons in rules text: statuses, damage, healing and fragments. All of it is read
 * from the data, so a card edited in the Workshop reads right by itself. Where a card is being read,
 * each word can be tapped to have it explained.
 */
import { IconArrowDown, IconArrowUp, IconHeartPlus, IconInfoCircle, IconSword } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { describeStatus } from '../engine/describe';
import type { Ctx, StatusDef } from '../engine/types';
import { STATUS_ICONS } from './icons';
import { Fragment } from './Mark';
import { spanish, tr } from '../lang';

export interface Mark {
  key: string;
  label: string;
  color: string;
  icon: ReactNode;
  about: string; // what the word means, in a sentence or two
}

export const statusMark = (d: StatusDef): Mark => ({
  key: d.id,
  label: tr(d.name),
  color: d.color,
  icon: <span className="glyph" dangerouslySetInnerHTML={{ __html: STATUS_ICONS[d.icon] ?? STATUS_ICONS.star }} />,
  about: describeStatus(d),
});

/** The words that are not statuses, explained by the rule numbers in force. */
function common(rules: Ctx['rules']) {
  const swing = rules.variance ? tr(' Each lands up to {n} above or below its number.', { n: rules.variance }) : '';
  const damage: Mark = { key: 'damage', label: tr('Damage'), color: '#d93a55', icon: <IconSword />, about: tr('Takes life away.{swing}', { swing }) };
  const heal: Mark = { key: 'heal', label: tr('Heal'), color: '#1f9d5c', icon: <IconHeartPlus />, about: tr('Gives life back, never past full.{swing}', { swing }) };
  // what a match is paid in; crowns are the shop's money, so these are fragments, a rhombus each
  const about = tr('What cards cost to play. You get {n} more each turn and keep what you don’t spend.', { n: rules.coinsPerTurn });
  const coins: Mark = { key: 'coins', label: tr('Fragments'), color: '#2f6bff', icon: <Fragment />, about };
  return { damage, heal, coins };
}

/** One coloured word behind its icon; a button where it can be asked about. */
export type Tell = (mark: Mark | null, word?: HTMLElement) => void;

export function Word({ mark, text, tell }: { mark: Mark; text: string; tell?: Tell }) {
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
        tell(mark, e.currentTarget);
      }}
      // a mouse only has to point at it
      onPointerEnter={(e) => e.pointerType === 'mouse' && tell(mark, e.currentTarget)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && tell(null)}
    >
      {inside}
    </button>
  );
}

/** A word the writer gave a note to, as `word(note)`: an arrow says which way it leans. */
function noted(word: string, about: string): Mark {
  const [color, Icon] = /^(low|less|weak|lower|fewer|poca|poco|menos|baja|bajo)$/i.test(word)
    ? ['#c26a00', IconArrowDown]
    : /^(more|high|higher|extra|double|twice|más|alta|alto|doble)$/i.test(word)
      ? ['#2f6bff', IconArrowUp]
      : ['#6b4fd0', IconInfoCircle];
  return { key: `note:${word}:${about}`, label: word.charAt(0).toUpperCase() + word.slice(1), color: color as string, icon: <Icon />, about };
}

/**
 * Rules text with status names, healing and fragments in colour, each behind its icon. A number that is
 * dealt as damage stands in red behind the sword, without the word, and one that is healed in green behind the
 * heart. `word(note)` shows the word only, and the note when it is asked about. With `tell`, the words can be tapped.
 */
export function rich(ctx: Ctx, text: string, tell?: Tell): ReactNode[] {
  const { damage, heal, coins } = common(ctx.rules);
  const words: [string, Mark][] = [
    ...ctx.rules.statuses.map((d) => [tr(d.name).toLowerCase(), statusMark(d)] as [string, Mark]),
    ...(spanish()
      ? ([...ctx.rules.statuses.map((d) => [`${tr(d.name).toLowerCase()}s`, statusMark(d)]), ['daño', damage], ['cura', heal], ['curar', heal], ['fragmentos', coins], ['fragmento', coins]] as [string, Mark][])
      : []),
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
  const find = new RegExp(
    [
      String.raw`([\p{L}\p{N}+%'’-]+)[ \t]?\(([^()]*)\)`, // a word and its note
      spanish() ? String.raw`\b(inflige )(\d+)(?: de daño)?` : String.raw`\b(deals? )(\d+)(?: damage\b)?`, // "deal 40"
      spanish() ? String.raw`\b(\d+) de daño` : String.raw`\b(\d+) damage\b`,
      String.raw`\b(${words.map(([w]) => escape(w)).join('|')})\b`,
      String.raw`\b(\d+)\b(?!%|[.,]\d)`, // a number, marked if it is what is healed
    ].join('|'),
    'giu',
  );
  // "heal 10", "heal an ally in reach by 35"; "cura 10", "recupera 10 de vida"
  const healing = spanish() ? /\b(?:cura[ns]?|curar|recupera[n]?) $/i : /\bheals?(?:\b[^.;\n]*\bby)? $/i;
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of text.matchAll(find)) {
    const [all, noteWord, note, deal, dealt, hurt, plain, number] = m;
    if (number !== undefined && !healing.test(text.slice(0, m.index))) continue;
    out.push(text.slice(at, m.index));
    at = m.index + all.length;
    const key = m.index;
    if (noteWord !== undefined) out.push(<Word key={key} mark={noted(noteWord, note)} text={noteWord} tell={tell} />);
    else if (deal !== undefined) out.push(deal, <Word key={key} mark={damage} text={dealt} tell={tell} />);
    else if (hurt !== undefined) out.push(<Word key={key} mark={damage} text={hurt} tell={tell} />);
    else if (number !== undefined) out.push(<Word key={key} mark={heal} text={number} tell={tell} />);
    else out.push(<Word key={key} mark={words.find(([w]) => w === plain.toLowerCase())![1]} text={plain} tell={tell} />);
  }
  out.push(text.slice(at));
  return out;
}
