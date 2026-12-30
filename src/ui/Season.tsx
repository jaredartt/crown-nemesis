/** The season pass: your level, what each level pays, and your Crowns. Free, and the same for everyone. */
import { IconArrowRight, IconCheck, IconCrownFilled } from '@tabler/icons-react';
import { useEffect, useRef } from 'react';
import { connect, hasSession, useNet } from '../net/client';
import { online } from '../net/config';
import { DAILY_CROWNS, XP_LOSS, XP_PER_LEVEL, XP_WIN, current, levelOf, seasonEnd, seasonOf } from '../net/season';
import { MAX_LEVEL } from '../net/settings';
import { useApp } from '../store/app';
import { REWARD_WINS, rewardKey } from '../net/ladder';
import { leagueOf } from '../net/mmr';
import { Back } from './Back';
import { Title } from './Title';
import { Page } from './Pages';
import { tr } from '../lang';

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
  const record = me && me.record.season === season ? me.record : null;
  const wins = Math.min(REWARD_WINS, record?.wins ?? 0);
  // the colour they would come in as things stand
  const prize = rewardKey(season, leagueOf(record?.peak ?? 0));
  const ends = new Date(seasonEnd(season)).toLocaleDateString('en', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  return (
    <Page title={`Season ${season}`}>
      <div className="empty season">
        <div className="purse">
          <IconCrownFilled />
          <b>{purse?.crowns ?? 0}</b>
          <small>{tr('Crowns')}</small>
        </div>
        <div className="level">
          <h3>{tr('Level')}{' '}{level}</h3>
          <div className="xp" role="progressbar" aria-valuemin={0} aria-valuemax={XP_PER_LEVEL} aria-valuenow={into}>
            <i style={{ width: `${level >= MAX_LEVEL ? 100 : (into / XP_PER_LEVEL) * 100}%` }} />
          </div>
          <small>
            {level >= MAX_LEVEL ? tr('Top level') : `${into} / ${XP_PER_LEVEL} XP`} · {tr(days === 1 ? '{n} day left' : '{n} days left', { n: days })}
          </small>
        </div>
        <ol className="track" ref={track}>
          {rewards.map((r) => (
            <li key={r.level} className={r.level <= level ? 'got' : r === next ? 'next' : ''}>
              <small>{tr('Level')}{' '}{r.level}</small>
              <span>
                <IconCrownFilled /> {r.crowns}
              </span>
              {r.level <= level && <IconCheck className="tick" />}
            </li>
          ))}
        </ol>
        <p className="fine">
          {tr('Ranked only: a win gives {win} XP and 1 Crown, a loss {loss} XP. Up to {max} Crowns a day from wins', { win: XP_WIN, loss: XP_LOSS, max: DAILY_CROWNS })}
          {purse ? ` (${tr('{n} today', { n: purse.today })})` : ''}{tr('. Levels start again each season; your Crowns stay.')}
        </p>
        <section className="reward-card">
          <Back id={prize} />
          <div>
            <h3>{tr('Season {n} rewards', { n: season })}</h3>
            <p>
              {tr('A card back and the title')}{' '}<Title id={prize} />{tr(', in the colour of your best league this season.')}
            </p>
            <div className="xp" role="progressbar" aria-label={tr('Ranked wins towards the season rewards')} aria-valuemin={0} aria-valuemax={REWARD_WINS} aria-valuenow={wins}>
              <i style={{ width: `${(wins / REWARD_WINS) * 100}%` }} />
            </div>
            <small>
              {wins >= REWARD_WINS ? tr('Earned. They arrive on {date}. Never given again.', { date: ends }) : tr('{wins} / {total} ranked wins. They arrive on {date}. Never given again.', { wins, total: REWARD_WINS, date: ends })}
            </small>
          </div>
        </section>
        {!me && online && !hasSession() && (
          <button className="btn primary" onClick={() => go('ranked')}>
            {tr('Sign in to start')}{' '}<IconArrowRight />
          </button>
        )}
      </div>
    </Page>
  );
}
