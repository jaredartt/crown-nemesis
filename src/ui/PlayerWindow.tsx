/** Anybody's profile, in a window over wherever you are: who they are, how they fare, what they played. */
import { IconEye, IconPencil, IconPlayerPlayFilled, IconUserPlus, IconX } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { closePlayer, connect, fetchReplay, send, useNet } from '../net/client';
import { online } from '../net/config';
import { ONLINE_CTX } from '../net/protocol';
import { flipReplay, type Profile, type ReplayMeta } from '../net/social';
import { useApp } from '../store/app';
import { startReplay } from '../store/battle';
import { Avatar } from './Avatar';
import { Copy } from './Copy';
import { Face, Play, STATUS } from './Social';
import { Title } from './Title';
import { tr } from '../lang';

/** The three numbers every profile shows. */
export function Record({ won, streak, mmr }: { won: number; streak: number; mmr: number }) {
  return (
    <dl className="record">
      <div>
        <dt>{tr('Wins')}</dt>
        <dd>{won}</dd>
      </div>
      <div>
        <dt>{tr('Streak')}</dt>
        <dd>{streak}</dd>
      </div>
      <div>
        <dt>MMR</dt>
        <dd>{mmr}</dd>
      </div>
    </dl>
  );
}

export function PlayerWindow() {
  const { viewing, viewingFace, me, profile, social, connected } = useNet();
  const computer = viewing.includes(' '); // no player's name holds a space
  const asked = !computer && !!me;

  // asked when opened, and again whenever something changes between you
  useEffect(() => {
    if (!viewing || computer || !online) return;
    connect();
    if (me) send({ t: 'profile', name: viewing });
  }, [viewing, computer, !!me, social]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && closePlayer();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  if (!viewing) return null;
  const p = asked && profile && profile.name.toLowerCase() === viewing.toLowerCase() ? profile : null;
  const bot = computer ? ONLINE_CTX.lib[viewingFace] : null;

  return (
    <div className="modal player-window" onClick={(e) => e.target === e.currentTarget && closePlayer()}>
      <div className="sheet" role="dialog" aria-label={`${viewing}’s profile`}>
        <header className="player">
          {p ? (
            <span className={`face ${p.presence}`}>
              <Face p={p} />
              <i />
            </span>
          ) : bot ? (
            <Avatar card={bot} />
          ) : (
            <span className="avatar blank">{viewing[0]}</span>
          )}
          <div className="who">
            <h2>{p?.name ?? viewing}</h2>
            {p && <Title id={p.title} />}
            <small>{p ? STATUS[p.presence] : computer ? tr('Computer opponent') : ''}</small>
          </div>
          <button className="icon-btn" onClick={closePlayer} title={tr('Close')} data-pad-back>
            <IconX />
          </button>
        </header>
        {!computer &&
          (!me ? (
            <p className="hush">{connected ? tr('Sign in to see other players’ profiles.') : tr('Connecting…')}</p>
          ) : !p ? (
            <p className="hush">{tr('Loading…')}</p>
          ) : (
            <Whole p={p} />
          ))}
      </div>
    </div>
  );
}

function Whole({ p }: { p: Profile }) {
  // in the middle of a match it is only for reading: nothing here may take you out of it
  const busy = useApp((s) => s.screen === 'battle');
  const openAccount = useApp((s) => s.openAccount);
  return (
    <>
      {p.bio && <p className="bio">{p.bio}</p>}
      <Record won={p.won} streak={p.streak} mmr={p.mmr} />
      {p.relation === 'self'
        ? !busy && (
            <div className="relations">
              <button
                className="btn small primary"
                onClick={() => {
                  closePlayer();
                  openAccount(true);
                }}
              >
                <IconPencil />{' '}{tr('Edit profile')}
              </button>
            </div>
          )
        : <Relations p={p} busy={busy} />}
      {!busy && (
        <>
          <h3>{tr('Last matches')}</h3>
          <Matches name={p.name} />
        </>
      )}
    </>
  );
}

function Relations({ p, busy }: { p: Profile; busy: boolean }) {
  const [sure, setSure] = useState<'' | 'unfriend' | 'block'>('');
  const name = p.name;
  const press = (what: 'unfriend' | 'block') => {
    if (sure !== what) return setSure(what);
    send({ t: what, name });
    setSure('');
  };
  return (
    <div className="relations">
      {p.relation === 'friend' && !busy && <Play p={p} />}
      {(p.relation === 'none' || p.relation === 'incoming') && (
        <button className="btn small primary" onClick={() => send({ t: 'friend', name })}>
          <IconUserPlus /> {p.relation === 'incoming' ? tr('Accept request') : tr('Add friend')}
        </button>
      )}
      {p.relation === 'outgoing' && (
        <button className="btn small ghost" onClick={() => send({ t: 'unfriend', name })}>
          {tr('Asked')}{' '}<IconX />
        </button>
      )}
      {!busy && p.relation !== 'friend' && p.presence === 'playing' && p.match && (
        <button className="btn small" onClick={() => send({ t: 'watch', match: p.match! })}>
          <IconEye />{' '}{tr('Watch')}
        </button>
      )}
      {p.relation === 'friend' && (
        <button className="btn small ghost" onClick={() => press('unfriend')}>
          {sure === 'unfriend' ? tr('Sure?') : tr('Remove friend')}
        </button>
      )}
      {p.relation === 'blocked' ? (
        <button className="btn small ghost" onClick={() => send({ t: 'unblock', name })}>
          {tr('Unblock')}
        </button>
      ) : (
        <button className="btn small ghost" onClick={() => press('block')}>
          {sure === 'block' ? tr('Block them?') : tr('Block')}
        </button>
      )}
    </div>
  );
}

const ago = (at: number) => {
  const min = Math.floor((Date.now() - at) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return tr('{n} min ago', { n: min });
  if (min < 60 * 24) return tr('{n} h ago', { n: Math.floor(min / 60) });
  const days = Math.floor(min / 60 / 24);
  return days === 1 ? tr('yesterday') : tr('{n} days ago', { n: days });
};

/** A player's recorded matches, each one a press away from being watched. */
export function Matches({ name }: { name: string }) {
  const profile = useNet((s) => s.profile);
  const [loading, setLoading] = useState('');
  const list = profile && profile.name.toLowerCase() === name.toLowerCase() ? profile.matches : null;
  if (!list) return <p className="hush">{tr('Loading…')}</p>;
  if (!list.length) return <p className="hush">{tr('No matches recorded yet. Ranked and friend matches show up here.')}</p>;

  const watch = async (m: ReplayMeta, side: number) => {
    setLoading(m.id);
    const from = [useApp.getState().screen, useNet.getState().viewing].join();
    const replay = await fetchReplay(m.id);
    setLoading('');
    if (!replay) return useNet.setState({ said: tr('That match could not be loaded.') });
    // only if you are still here waiting for it
    if ([useApp.getState().screen, useNet.getState().viewing].join() !== from) return;
    // the window it was opened from comes back afterwards
    useNet.setState({ back: useNet.getState().viewing });
    startReplay(side === 1 ? flipReplay(replay) : replay);
  };

  return (
    <ul className="matches">
      {list.map((m) => {
        const side = m.side ?? (m.names[1].toLowerCase() === name.toLowerCase() ? 1 : 0);
        const won = m.winner === side;
        return (
          <li key={m.id}>
            <button onClick={() => void watch(m, side)} disabled={!!loading} aria-label={tr('Watch the match against {name}', { name: m.names[1 - side] })}>
              <em className={m.winner === null ? 'drawn' : won ? 'won' : 'lost'}>{m.winner === null ? tr('Draw') : won ? tr('Won') : tr('Lost')}</em>
              <Face p={{ avatar: m.avatars[1 - side], name: m.names[1 - side] }} />
              <span>
                <b>{tr('vs')}{' '}{m.names[1 - side]}</b>
                <small>
                  {m.turns} {m.turns === 1 ? 'turn' : 'turns'} · {ago(m.at)}
                  {m.friendly && ' · friendly'}
                  {m.casual && ' · informal'}
                  {m.bot !== undefined && ' · bot'}
                </small>
                <small className="id">ID {m.id}</small>
              </span>
              {loading === m.id ? <small>{tr('Loading…')}</small> : <IconPlayerPlayFilled className="more" />}
            </button>
            <Copy className="copy" text={m.id} bare />
          </li>
        );
      })}
    </ul>
  );
}
