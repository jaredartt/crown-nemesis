/** Matches being played right now. Pick one to spectate. */
import { IconEye } from '@tabler/icons-react';
import { useEffect } from 'react';
import { online } from '../net/config';
import { connect, send, useNet } from '../net/client';
import { Page } from './Pages';

export function Watch() {
  const { matches, connected, notice } = useNet();

  useEffect(() => {
    if (!online) return;
    connect();
    send({ t: 'list' });
  }, []);

  return (
    <Page title="Watch">
      <div className="empty">
        {!online ? (
          <p>Live matches are opening soon.</p>
        ) : !connected ? (
          <p>Connecting…</p>
        ) : !matches.length ? (
          <p>No one is playing right now. Matches show up here as they start.</p>
        ) : (
          <ul className="live">
            {matches.map((m) => (
              <li key={m.id}>
                <div>
                  <span>
                    <b>{m.names[0]}</b> <small>{m.ratings[0]}</small>
                  </span>
                  <i>vs</i>
                  <span>
                    <b>{m.names[1]}</b> <small>{m.ratings[1]}</small>
                  </span>
                </div>
                <em>
                  Turn {Math.max(1, m.turn)}
                  {m.watchers > 0 && ` · ${m.watchers} watching`}
                </em>
                <button className="btn small primary" onClick={() => send({ t: 'watch', match: m.id })}>
                  <IconEye /> Watch
                </button>
              </li>
            ))}
          </ul>
        )}
        {notice && <p className="notice">{notice}</p>}
      </div>
    </Page>
  );
}
