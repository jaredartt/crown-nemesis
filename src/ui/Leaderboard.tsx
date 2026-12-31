/** Everyone and their MMR, best first; players still in their placement matches come last. */
import { useEffect } from 'react';
import { connect, openPlayer, send, useNet } from '../net/client';
import { online } from '../net/config';
import { rankOf } from '../net/mmr';
import type { Standing } from '../net/social';
import { tr, rankName } from '../lang';
import { Page } from './Pages';
import { Face } from './Social';

function Row({ p, place }: { p: Standing; place: number }) {
  const rank = p.placed ? rankOf(p.mmr) : null;
  return (
    <button onClick={() => openPlayer(p.name)}>
      <em>{place}</em>
      <Face p={p} />
      <span>
        <b>{p.name}</b>
        <small style={{ ['--c' as string]: rank?.color ?? '#8c96a6' }}>
          <i /> {rank ? rankName(rank.name) : tr('Unranked')}
        </small>
      </span>
      <strong>
        {p.mmr} <small>MMR</small>
      </strong>
    </button>
  );
}

export function Leaderboard() {
  const me = useNet((s) => s.me);
  const list = useNet((s) => s.ladder);

  useEffect(() => {
    if (!online) return;
    connect();
    send({ t: 'ladder' });
    // back from a replay: the profile it was opened from is shown again
    const name = useNet.getState().back;
    if (name) openPlayer(name);
    useNet.setState({ back: '' });
  }, []);

  const mine = me && list ? list.findIndex((p) => p.name === me.name) : -1;

  return (
    <Page title={tr('Leaderboard')}>
      {!list ? (
        <p className="standings-wait">{tr(online ? 'Loading…' : 'Playing against other people is opening soon.')}</p>
      ) : (
        <>
          <ol className="standings">
            {list.map((p, i) => (
              <li key={p.name} className={`${i < 3 ? 'top' : ''} ${i === mine ? 'mine' : ''}`}>
                <Row p={p} place={i + 1} />
              </li>
            ))}
          </ol>
          {/* your own line stays in sight however long the list is */}
          {mine >= 0 && (
            <div className="standings pinned mine">
              <Row p={list[mine]} place={mine + 1} />
            </div>
          )}
        </>
      )}
    </Page>
  );
}
