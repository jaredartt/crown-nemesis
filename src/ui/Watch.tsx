/** Matches being played right now. Pick one to spectate. */
import { IconEye } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { online } from '../net/config';
import { connect, openPlayer, send, useNet } from '../net/client';
import { readMatchId } from '../net/invite';
import { ONLINE_CTX } from '../net/protocol';
import { openMatch } from '../store/battle';
import { Avatar } from './Avatar';
import { Page } from './Pages';
import { Title } from './Title';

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
                    <Face id={m.avatars?.[0]} />
                    <button onClick={() => openPlayer(m.names[0], m.avatars?.[0])}>{m.names[0]}</button> <small>{m.mmr[0]}</small> <Title id={m.titles?.[0]} />
                  </span>
                  <i>vs</i>
                  <span>
                    <Face id={m.avatars?.[1]} />
                    <button onClick={() => openPlayer(m.names[1], m.avatars?.[1])}>{m.names[1]}</button> <small>{m.mmr[1]}</small> <Title id={m.titles?.[1]} />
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
        {online && <ById />}
      </div>
    </Page>
  );
}

/** Any match at all, by the ID or link somebody sent you: on now, or long over. */
function ById() {
  const [text, setText] = useState('');
  const id = readMatchId(text);
  return (
    <form
      className="by-id"
      onSubmit={(e) => {
        e.preventDefault();
        if (id) void openMatch(id);
      }}
    >
      <input className="field" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste a match ID or link" aria-label="Match ID or link" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
      <button className="btn small primary" disabled={!id}>
        Open
      </button>
    </form>
  );
}

/** A player's picture, or nothing if they never chose one. */
const Face = ({ id }: { id?: string }) => (id && ONLINE_CTX.lib[id] ? <Avatar card={ONLINE_CTX.lib[id]} /> : null);
