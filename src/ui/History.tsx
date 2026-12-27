/** The last few plays, down the left side. Hover, click or (with a finger) hold one to see its card. */
import { IconArrowRight, IconCrown, IconFlask, IconPlus, IconShield, IconSkull, IconSparkles, IconSwords } from '@tabler/icons-react';
import { clickHistory, holdCard, hoverHistory, releaseHold, useBattle } from '../store/battle';
import type { EntryKind } from '../store/history';
import { Art } from './CardFace';

const ICONS: Record<EntryKind, typeof IconSwords> = {
  king: IconCrown,
  summon: IconPlus,
  item: IconFlask,
  attack: IconSwords,
  ability: IconSparkles,
  defend: IconShield,
  move: IconArrowRight,
  defeat: IconSkull,
};

export function History() {
  const { history, ctx, pinned } = useBattle();
  return (
    <aside className={`history ${history.length ? '' : 'empty'}`} aria-label="History">
      {history.slice(-5).reverse().map((entry) => {
        const card = ctx.lib[entry.cardId];
        const target = entry.target ? ctx.lib[entry.target.cardId] : undefined;
        const Icon = ICONS[entry.kind];
        return (
          <button
            key={entry.id}
            data-entry={entry.id}
            className={`entry side-${entry.side} ${pinned?.entry === entry.id ? 'on' : ''}`}
            aria-label={[entry.title, ...entry.results].join(', ')}
            onClick={() => !useBattle.getState().touch && clickHistory(entry)}
            onPointerDown={(e) => {
              if (e.pointerType !== 'mouse') holdCard({ cardId: entry.cardId, entry: entry.id });
            }}
            onPointerUp={releaseHold}
            onPointerCancel={releaseHold}
            onPointerEnter={(e) => e.pointerType === 'mouse' && hoverHistory(entry)}
            onPointerLeave={() => {
              hoverHistory(null);
              releaseHold();
            }}
          >
            {card && <Art card={card} crop={card.art.token} ratio={1} className="face" />}
            {target && (
              <span className={`aim side-${entry.target!.side}`}>
                <Art card={target} crop={target.art.token} ratio={1} />
              </span>
            )}
            <span className="kind">
              <Icon />
            </span>
          </button>
        );
      })}
    </aside>
  );
}
