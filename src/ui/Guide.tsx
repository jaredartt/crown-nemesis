/**
 * Wuzu, talking you through the training battle. On a wide screen they stand beside the board. On a phone each
 * new line first comes up in the middle with everything dimmed, so it cannot be missed; a tap later they
 * glide up under the top bar, where taps go through them to the board.
 */
import { IconArrowRight } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { COACH_PHONE as PHONE, coachPress, nextLesson, readLesson, useBattle } from '../store/battle';
import type { Ctx } from '../engine/types';
import { specialsOf } from '../engine/describe';
import { faceOf } from '../data/faces';
import { cardName, moveNameOf } from '../lang/card';
import { LESSONS } from '../store/tutorial';
import { Art } from './CardFace';
import { tr, spanish } from '../lang';
import { useApp } from '../store/app';

const FACE = { x: 0.48, y: 0.29, zoom: 1.8 };

/** The names Wuzu uses, as the cards and buttons have them now. */
export function words(ctx: Ctx) {
  const card = (id: string) => ctx.lib[id];
  return {
    ...Object.fromEntries(['dereo', 'aurelle', 'mako', 'marin', 'cheneus', 'staccata'].map((id) => [id, cardName(card(id))])),
    makoMove: moveNameOf(card('mako'), faceOf(card('mako')).moveName),
    marinSpecial: specialsOf(ctx, card('marin')).find((p) => p.ability?.kind === 'ability')?.name ?? '',
    cost: card('mako').cost,
    move: tr('Move'),
    action: tr('Action'),
    protect: tr('Protect'),
    confirm: tr('Confirm'),
    end: tr('End turn'),
    swap: tr('Swap'),
  };
}

export function Guide() {
  const coach = useBattle((s) => s.coach)!;
  const wuzu = useBattle((s) => s.ctx.lib.wuzu);
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  const [top, setTop] = useState<number>();
  const box = useRef<HTMLDivElement>(null);
  const lesson = LESSONS[coach.step];
  const ctx = useBattle((s) => s.ctx);
  useBattle((s) => s.selection);
  useBattle((s) => s.listed);
  useBattle((s) => s.shown);
  const press = coachPress();
  const names = words(ctx);
  const reading = phone && !coach.read;
  const lines = useApp((s) => s.lines);
  // the owner's own wording, if they wrote one in the Workbench
  const line = (key: string, parts: Record<string, string | number>) => {
    const own = lines[key]?.[spanish() ? 'es' : 'en']?.trim();
    return tr(own || key, parts);
  };

  useEffect(() => {
    const query = window.matchMedia(PHONE);
    const turned = () => setPhone(query.matches);
    query.addEventListener('change', turned);
    return () => query.removeEventListener('change', turned);
  }, []);

  // the bars and the window can change size, so look again every little while
  useEffect(() => {
    if (!phone) return setTop(undefined);
    const place = () => {
      const height = box.current?.offsetHeight;
      const bar = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
      if (height) setTop(Math.round(reading ? (window.innerHeight - height) / 2 : bar + 8));
    };
    place();
    const every = setInterval(place, 200);
    return () => clearInterval(every);
  }, [phone, reading, coach.step, coach.miss]);

  return (
    <>
      {reading && <div className="guide-dim" onClick={() => (lesson.wants ? readLesson() : nextLesson())} />}
      <div ref={box} className={`guide ${Math.floor(coach.step / 2) % 2 ? 'right' : 'left'} ${reading ? 'reading' : phone ? 'resting' : ''}`} style={{ top }}>
        <Art card={wuzu} crop={FACE} ratio={1} className="guide-face" />
        <div
          key={`${coach.step}-${coach.miss}`}
          className={`coach ${coach.miss ? 'again' : ''}`}
          role="status"
          onClick={() => reading && lesson.wants && readLesson()}
        >
          <strong>Wuzu</strong>
          <p>
            {(reading || !phone || !press) && line(lesson.text, names)}
          </p>
          {!reading && press && <p className="now">{line(press.say, { ...names, it: press.it ?? '' })}</p>}
          <div>
            <small>
              {coach.step + 1}/{LESSONS.length}
            </small>
            {!lesson.wants ? (
              <button className="btn small primary" data-press onClick={nextLesson}>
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
