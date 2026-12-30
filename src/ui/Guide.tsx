/**
 * Wuzu, talking you through the training battle. On a wide screen they stand beside the board. On a phone each
 * new line first comes up in the middle with everything dimmed, so it cannot be missed; a tap later it rests
 * as near the middle as it can without covering anything you may need to see or touch.
 */
import { IconArrowRight } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import type { Stage } from '../scene/stage';
import { nextLesson, useBattle } from '../store/battle';
import { LESSONS } from '../store/tutorial';
import { Art } from './CardFace';
import { tr } from '../lang';

const FACE = { x: 0.48, y: 0.29, zoom: 1.8 };
const PHONE = '(max-width: 899px) and (orientation: portrait)';

/** The strips of the screen, top to bottom, that hold something of use. */
function taken(stage: Stage): [number, number][] {
  const { shown, coach } = useBattle.getState();
  const lesson = coach && LESSONS[coach.step];
  const tiles = [...(shown?.units ?? []), ...(shown?.obstacles ?? [])].map((t) => [t.x, t.y]);
  for (const t of [lesson?.tile, lesson?.stand]) if (t) tiles.push(t);
  const rects = tiles.map(([x, y]) => stage.tileRect(x, y));
  for (const el of document.querySelectorAll('.action-menu button, .forecast, .hand .card, .dock'))
    rects.push(el.getBoundingClientRect());
  return rects.filter((r) => r.height > 0).map((r) => [r.top, r.bottom]);
}

/** The height for the bubble nearest the middle that covers the least. */
function restingTop(stage: Stage, height: number): number {
  const min = (document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0) + 8;
  const max = window.innerHeight - height - 8;
  const middle = Math.max(min, Math.min(max, (window.innerHeight - height) / 2));
  const bands = taken(stage);
  const covered = (top: number) =>
    bands.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, top + height) - Math.max(a, top)), 0);
  let best = middle;
  let least = covered(middle);
  for (let off = 4; least > 0 && (middle - off >= min || middle + off <= max); off += 4)
    for (const top of [middle - off, middle + off]) {
      if (top < min || top > max) continue;
      const c = covered(top);
      if (c < least) [best, least] = [top, c];
    }
  return best;
}

export function Guide({ stage }: { stage: Stage }) {
  const coach = useBattle((s) => s.coach)!;
  const wuzu = useBattle((s) => s.ctx.lib.wuzu);
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  const [read, setRead] = useState(-1); // the last line you have tapped away from the middle
  const [top, setTop] = useState<number>();
  const box = useRef<HTMLDivElement>(null);
  const lesson = LESSONS[coach.step];
  const reading = phone && read !== coach.step;

  useEffect(() => {
    const query = window.matchMedia(PHONE);
    const turned = () => setPhone(query.matches);
    query.addEventListener('change', turned);
    return () => query.removeEventListener('change', turned);
  }, []);

  // the board, the menus and your hand all move about, so look again every little while
  useEffect(() => {
    if (!phone) return setTop(undefined);
    const place = () => {
      const height = box.current?.offsetHeight;
      if (height) setTop(Math.round(reading ? (window.innerHeight - height) / 2 : restingTop(stage, height)));
    };
    place();
    const every = setInterval(place, 200);
    return () => clearInterval(every);
  }, [phone, reading, stage, coach.step, coach.miss]);

  return (
    <>
      {reading && <div className="guide-dim" onClick={() => (lesson.wants ? setRead(coach.step) : nextLesson())} />}
      <div ref={box} className={`guide ${Math.floor(coach.step / 2) % 2 ? 'right' : 'left'} ${reading ? 'reading' : ''}`} style={{ top }}>
        <Art card={wuzu} crop={FACE} ratio={1} className="guide-face" />
        <div
          key={`${coach.step}-${coach.miss}`}
          className={`coach ${coach.miss ? 'again' : ''}`}
          role="status"
          onClick={() => reading && lesson.wants && setRead(coach.step)}
        >
          <strong>Wuzu</strong>
          <p>
            {coach.miss > 0 && <em>{tr('Not quite!')}{' '}</em>}
            {tr(lesson.text)}
          </p>
          <div>
            <small>
              {coach.step + 1}/{LESSONS.length}
            </small>
            {!lesson.wants ? (
              <button className="btn small primary" onClick={nextLesson}>
                {tr('Next')}{' '}<IconArrowRight />
              </button>
            ) : (
              reading && <small>{tr('Tap to continue')}</small>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
