/** Matches being played right now. Pick one to spectate. */
import { currentCtx } from '../store/app';
import { IconEye } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { online } from '../net/config';
import { connect, openPlayer, send, useNet } from '../net/client';
import { readMatchId } from '../net/invite';
import { openMatch } from '../store/battle';
import { Avatar } from './Avatar';
import { Page } from './Pages';
import { Title } from './Title';
import { tr } from '../lang';

export function Watch() {
  const { matches, connected, notice } = useNet();

  useEffect(() => {
    if (!online) return;
    connect();
    send({ t: 'list' });
  }, []);

  return (
    <Page title={tr('Watch')}>
      <div className="empty">
        {!online ? (
          <p>{tr('Live matches are opening soon.')}</p>
        ) : !connected ? (
          <p>{tr('Connecting…')}</p>
        ) : !matches.length ? (
          <p>{tr('No one is playing right now. Matches show up here as they start.')}</p>
        ) : (
          <ul className="live">
            {matches.map((m) => (
              <li key={m.id}>
                <div>
                  <span>
                    <Face id={m.avatars?.[0]} />
                    <button onClick={() => openPlayer(m.names[0], m.avatars?.[0])}>{m.names[0]}</button> <small>{m.mmr[0]}</small> <Title id={m.titles?.[0]} />
                  </span>
                  <i>{tr('vs')}</i>
                  <span>
                    <Face id={m.avatars?.[1]} />
                    <button onClick={() => openPlayer(m.names[1], m.avatars?.[1])}>{m.names[1]}</button> <small>{m.mmr[1]}</small> <Title id={m.titles?.[1]} />
                  </span>
                </div>
                <em>
                  {tr('Turn')}{' '}{Math.max(1, m.turn)}
                  {m.watchers > 0 && ` · ${tr('{n} watching', { n: m.watchers })}`}
                </em>
                <button className="btn small primary" onClick={() => send({ t: 'watch', match: m.id })}>
                  <IconEye />{' '}{tr('Watch')}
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
      <input className="field" value={text} onChange={(e) => setText(e.target.value)} placeholder={tr('Paste a match ID or link')} aria-label={tr('Match ID or link')} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
      <button className="btn small primary" disabled={!id}>
        {tr('Open')}
      </button>
    </form>
  );
}

/** A player's picture, or nothing if they never chose one. */
const Face = ({ id }: { id?: string }) => (id && currentCtx().lib[id] ? <Avatar card={currentCtx().lib[id]} /> : null);
