/**
 * The large, readable copy of a card. It floats beside the card you point at; once you click one on a
 * wide screen it rests on the right, and whatever you point at next opens on the left to compare.
 */
import { useEffect, useRef } from 'react';
import { stat, statusesOf, unitById } from '../engine/query';
import type { Stage } from '../scene/stage';
import { dismissZoom, useBattle, type PreviewRef } from '../store/battle';
import { CardFace } from './CardFace';
import { STATUS_ICONS } from './icons';

const same = (a: PreviewRef | null, b: PreviewRef | null) => !!a && !!b && a.cardId === b.cardId && a.uid === b.uid && a.entry === b.entry;

export function Zooms({ stage, wide }: { stage: Stage; wide: boolean }) {
  const { pinned, hoverCard, duel, drag, forecast, selection } = useBattle();
  if (duel || drag || forecast) return null;
  // on a phone the command list needs the room
  if (!wide && selection?.kind === 'unit' && selection.mode !== 'move') return null;

  if (wide && pinned)
    return (
      <>
        <Zoom key="pinned" of={pinned} dock="right" stage={stage} wide />
        {hoverCard && !same(hoverCard, pinned) && <Zoom key="compare" of={hoverCard} dock="left" stage={stage} wide />}
      </>
    );
  const ref = pinned ?? hoverCard;
  return ref ? <Zoom of={ref} stage={stage} wide={wide} /> : null;
}

/** Where the small card being described is on screen. */
function anchorOf(ref: PreviewRef, stage: Stage): DOMRect | null {
  const { shown } = useBattle.getState();
  if (ref.entry !== undefined) return document.querySelector(`[data-entry="${ref.entry}"]`)?.getBoundingClientRect() ?? null;
  if (ref.uid !== undefined) {
    const unit = shown && unitById(shown, ref.uid);
    return unit ? stage.tileRect(unit.x, unit.y) : null;
  }
  return document.querySelector(`[data-hand="${ref.cardId}"] .card`)?.getBoundingClientRect() ?? null;
}

/** Above the card if it fits, else below, else beside it. A history line opens sideways, clear of the list. */
function place(anchor: DOMRect, w: number, h: number, wide: boolean, onBoard: boolean, sideways: boolean): [number, number] {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const gap = 16;
  const edge = 8;
  const clampX = (x: number) => Math.max(edge, Math.min(vw - w - edge, x));
  const clampY = (y: number) => Math.max(edge, Math.min(vh - h - edge, y));
  const centre = anchor.left + anchor.width / 2;
  if (sideways) return [clampX(anchor.right + 28), clampY(anchor.top + anchor.height / 2 - h / 2)];
  // a phone has no room beside the board: take whichever half the unit is not in
  if (!wide && onBoard) return [clampX(centre - w / 2), anchor.top + anchor.height / 2 > vh * 0.45 ? 58 : clampY(vh - h - 150)];
  if (anchor.top - gap - h >= edge) return [clampX(centre - w / 2), anchor.top - gap - h];
  if (anchor.bottom + gap + h <= vh - edge) return [clampX(centre - w / 2), anchor.bottom + gap];
  const right = anchor.right + gap;
  return [right + w <= vw - edge ? right : clampX(anchor.left - gap - w), clampY(anchor.top + anchor.height / 2 - h / 2)];
}

function Zoom({ of, dock, stage, wide }: { of: PreviewRef; dock?: 'left' | 'right'; stage: Stage; wide: boolean }) {
  const { shown, ctx, busy, history } = useBattle();
  const box = useRef<HTMLElement>(null);
  const card = ctx.lib[of.cardId];
  const unit = of.uid !== undefined && shown ? unitById(shown, of.uid) : undefined;
  const gone = !card || (of.uid !== undefined && !unit && !busy);

  // follow the card as the camera drifts
  useEffect(() => {
    if (dock || gone) return;
    let frame = 0;
    const follow = () => {
      frame = requestAnimationFrame(follow);
      const el = box.current;
      const anchor = anchorOf(of, stage);
      if (!el) return;
      el.style.visibility = anchor ? 'visible' : 'hidden';
      if (!anchor) return;
      const [x, y] = place(anchor, el.offsetWidth, el.offsetHeight, wide, of.uid !== undefined, of.entry !== undefined);
      el.style.transform = `translate(${x}px, ${y}px)`;
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [of.cardId, of.uid, of.entry, dock, gone, stage, wide]);

  if (gone || !shown) return null;
  const live = unit
    ? { life: unit.life, strength: stat(ctx, shown, unit, 'strength'), speed: stat(ctx, shown, unit, 'speed'), reach: stat(ctx, shown, unit, 'reach') }
    : undefined;
  const entry = of.entry === undefined ? undefined : history.find((h) => h.id === of.entry);
  return (
    <aside
      ref={box}
      className={`zoom ${dock ? `dock ${dock}` : 'float'} ${unit ? 'on-board' : ''}`}
      // tapping it on a phone puts it away
      onClick={wide ? undefined : dismissZoom}
    >
      <div key={`${of.cardId}-${of.uid ?? of.entry ?? 'h'}`}>
        <CardFace card={card} ctx={ctx} detail live={live} />
        {entry && (
          <div className={`log side-${entry.side}`}>
            <strong>{entry.title}</strong>
            {entry.results.map((line, i) => (
              <span key={i}>{line}</span>
            ))}
          </div>
        )}
        {unit && statusesOf(ctx, unit).length > 0 && (
          <ul className="status-list">
            {statusesOf(ctx, unit).map((d) => (
              <li key={d.id} style={{ ['--c' as string]: d.color }}>
                <span dangerouslySetInnerHTML={{ __html: STATUS_ICONS[d.icon] ?? '' }} />
                {d.name}
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
