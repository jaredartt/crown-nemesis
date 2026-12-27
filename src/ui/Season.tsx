/** The season pass: your level, what each level pays, and your Crowns. Free, and the same for everyone. */
import { IconArrowRight, IconCheck, IconCrown } from '@tabler/icons-react';
import { useEffect, useRef } from 'react';
import { connect, hasSession, useNet } from '../net/client';
import { online } from '../net/config';
import { DAILY_CROWNS, XP_LOSS, XP_PER_LEVEL, XP_WIN, current, levelOf, seasonEnd, seasonOf } from '../net/season';
import { MAX_LEVEL } from '../net/settings';
import { useApp } from '../store/app';
import { Page } from './Pages';

export function Season() {
  const go = useApp((s) => s.go);
  const rewards = useApp((s) => s.config.rewards);
  const me = useNet((s) => s.me);
  const track = useRef<HTMLOListElement>(null);
  const now = Date.now();
  const season = seasonOf(now);
  const purse = me ? current(me.purse, now) : null;
  const level = purse ? levelOf(purse.xp) : 1;
  const into = purse && level < MAX_LEVEL ? purse.xp % XP_PER_LEVEL : 0;
  const days = Math.max(1, Math.ceil((seasonEnd(season) - now) / 86_400_000));

  useEffect(() => {
    if (online && hasSession()) connect();
  }, []);
  // bring where you are into view
  useEffect(() => {
    const at = track.current?.querySelector<HTMLElement>('.next');
    if (at) track.current!.scrollLeft = at.offsetLeft - track.current!.clientWidth / 2 + at.clientWidth / 2;
  }, [level, rewards]);

  const next = rewards.find((r) => r.level > level);
  return (
    <Page title={`Season ${season}`}>
      <div className="empty season">
        <div className="purse">
          <IconCrown />
          <b>{purse?.crowns ?? 0}</b>
          <small>Crowns</small>
        </div>
        <div className="level">
          <h3>Level {level}</h3>
          <div className="xp" role="progressbar" aria-valuemin={0} aria-valuemax={XP_PER_LEVEL} aria-valuenow={into}>
            <i style={{ width: `${level >= MAX_LEVEL ? 100 : (into / XP_PER_LEVEL) * 100}%` }} />
          </div>
          <small>
            {level >= MAX_LEVEL ? 'Top level' : `${into} / ${XP_PER_LEVEL} XP`} · {days} {days === 1 ? 'day' : 'days'} left
          </small>
        </div>
        <ol className="track" ref={track}>
          {rewards.map((r) => (
            <li key={r.level} className={r.level <= level ? 'got' : r === next ? 'next' : ''}>
              <small>Level {r.level}</small>
              <span>
                <IconCrown /> {r.crowns}
              </span>
              {r.level <= level && <IconCheck className="tick" />}
            </li>
          ))}
        </ol>
        <p className="fine">
          Ranked only: a win gives {XP_WIN} XP and 1 Crown, a loss {XP_LOSS} XP. Up to {DAILY_CROWNS} Crowns a day from wins
          {purse ? ` (${purse.today} today)` : ''}. Levels start again each season; your Crowns stay.
        </p>
        {!me && online && !hasSession() && (
          <button className="btn primary" onClick={() => go('ranked')}>
            Sign in to start <IconArrowRight />
          </button>
        )}
      </div>
    </Page>
  );
}
