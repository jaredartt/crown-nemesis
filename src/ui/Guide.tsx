/**
 * Wuzu, talking you through the training battle. On a wide screen they stand beside the board. On a phone each
 * new line first comes up in the middle with everything dimmed, so it cannot be missed; a tap later they
 * glide up under the top bar, where taps go through them to the board.
 */
import { IconArrowRight } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { nextLesson, readLesson, useBattle } from '../store/battle';
import { LESSONS } from '../store/tutorial';
import { Art } from './CardFace';
import { tr } from '../lang';

const FACE = { x: 0.48, y: 0.29, zoom: 1.8 };
const PHONE = '(max-width: 899px) and (orientation: portrait)';

export function Guide() {
  const coach = useBattle((s) => s.coach)!;
  const wuzu = useBattle((s) => s.ctx.lib.wuzu);
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  const [top, setTop] = useState<number>();
  const box = useRef<HTMLDivElement>(null);
  const lesson = LESSONS[coach.step];
  const reading = phone && !coach.read;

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
