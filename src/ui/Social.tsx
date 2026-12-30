/** Friends, finding players, and the last matches anyone has played. */
import { IconChevronRight, IconEye, IconSearch, IconSwords, IconUserPlus, IconX } from '@tabler/icons-react';
import { useEffect, useState, type ReactNode } from 'react';
import { acceptChallenge, challenge, connect, openPlayer, send, unchallenge, useNet } from '../net/client';
import { online } from '../net/config';
import { validDeck } from '../net/protocol';
import { type PlayerCard, type Relation } from '../net/social';
import { useApp, currentCtx } from '../store/app';
import { SignIn } from './Account';
import { Avatar } from './Avatar';
import { Page } from './Pages';
import { Matches } from './PlayerWindow';
import { tr } from '../lang';

/** The deck you would play a friend with, or a trip to the deck builder to finish it. */
export function useDeck() {
  const { decks, activeDeck, fixDeck } = useApp();
  const deck = decks.find((d) => d.id === activeDeck) ?? decks[0];
  return (use: (d: typeof deck) => void) => (validDeck(currentCtx(), deck) ? use(deck) : fixDeck());
}

export function Social() {
  const { me, connected } = useNet();

  useEffect(() => {
    if (!online) return;
    connect();
    send({ t: 'social' });
    // back from a replay: the profile it was opened from is shown again
    const name = useNet.getState().back;
    if (name) openPlayer(name);
    useNet.setState({ back: '' });
  }, []);

  return (
    <Page title={tr('Social')}>
      {!online ? (
        <div className="empty">
          <p>{tr('Friends are opening soon.')}</p>
        </div>
      ) : !me ? (
        <div className="empty">
          <SignIn why="Friends and match history need an account." />
        </div>
      ) : (
        <div className="social">
          {!connected && <p className="hush">{tr('Connecting…')}</p>}
          <Home />
        </div>
      )}
    </Page>
  );
}

function Home() {
  const me = useNet((s) => s.me)!;
  const social = useNet((s) => s.social);
  const found = useNet((s) => s.found);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'friends' | 'matches'>('friends');
  const searching = q.trim().length >= 2;

  // asked for a moment after the typing stops
  useEffect(() => {
    if (!searching) return;
    const timer = setTimeout(() => send({ t: 'find', q: q.trim() }), 250);
    return () => clearTimeout(timer);
  }, [q, searching]);

  // the window over this page asks for other players' profiles; yours is asked for again when it shuts
  const viewing = useNet((s) => s.viewing);
  useEffect(() => {
    if (tab === 'matches' && !viewing) send({ t: 'profile', name: me.name });
  }, [tab, me.name, viewing]);

  const results = searching && found?.q === q.trim() ? found.list : null;

  return (
    <>
      <label className="find-player">
        <IconSearch />
        <input value={q} onChange={(e) => setQ(e.target.value.replace(/\s/g, '_'))} placeholder={tr('Find a player')} aria-label={tr('Find a player')} maxLength={16} autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" />
        {q && (
          <button onClick={() => setQ('')} aria-label={tr('Clear')}>
            <IconX />
          </button>
        )}
      </label>

      {searching ? (
        <People list={results ?? []} empty={results ? tr('No player by that name.') : tr('Searching…')}>
          {(p) => <Ask p={p as PlayerCard & { relation: Relation }} />}
        </People>
      ) : (
        <>
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'friends'} onClick={() => setTab('friends')}>
              {tr('Friends')}
            </button>
            <button role="tab" aria-selected={tab === 'matches'} onClick={() => setTab('matches')}>
              {tr('My matches')}
            </button>
          </div>
          {tab === 'matches' ? (
            <Matches name={me.name} />
          ) : !social ? (
            <p className="hush">{tr('Loading…')}</p>
          ) : (
            <>
              <Group title={tr('Challenges')} list={social.challenges}>
                {(p) => <Answer name={p.name} />}
              </Group>
              <Group title={tr('Friend requests')} list={social.incoming}>
                {(p) => (
                  <>
                    <button className="btn small primary" onClick={() => send({ t: 'friend', name: p.name })}>
                      {tr('Accept')}
                    </button>
                    <button className="square" onClick={() => send({ t: 'unfriend', name: p.name })} aria-label={`Turn down ${p.name}`}>
                      <IconX />
                    </button>
                  </>
                )}
              </Group>
              {social.friends.length ? (
                <Group title={tr('Friends')} list={social.friends}>
                  {(p) => <Play p={p} />}
                </Group>
              ) : (
                <p className="hush">{tr('Find a player above to add your first friend.')}</p>
              )}
              <Group title={tr('Waiting for an answer')} list={social.outgoing}>
                {(p) => (
                  <button className="square" onClick={() => send({ t: 'unfriend', name: p.name })} aria-label={`Take back the request to ${p.name}`}>
                    <IconX />
                  </button>
                )}
              </Group>
              {social.blocked.length > 0 && (
                <details className="blocked">
                  <summary>{tr('Blocked (')}{social.blocked.length})</summary>
                  {social.blocked.map((name) => (
                    <div key={name}>
                      <b>{name}</b>
                      <button className="btn small ghost" onClick={() => send({ t: 'unblock', name })}>
                        {tr('Unblock')}
                      </button>
                    </div>
                  ))}
                </details>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}

export const STATUS = { offline: 'Offline', online: 'Online', playing: 'In a match' };

/** Their picture, or their initial when they never chose one. */
export function Face({ p }: { p: Pick<PlayerCard, 'avatar' | 'name'> }) {
  const card = currentCtx().lib[p.avatar];
  return card ? <Avatar card={card} /> : <span className="avatar blank">{p.name[0]}</span>;
}

/** One player on a line: who they are (press to see more) and what you can do about them. */
function Person({ p, children }: { p: PlayerCard; children?: ReactNode }) {
  return (
    <li>
      <button className="who" onClick={() => openPlayer(p.name)}>
        <span className={`face ${p.presence}`}>
          <Face p={p} />
          <i />
        </span>
        <span>
          <b>{p.name}</b>
          <small>
            {tr(STATUS[p.presence])} · {p.mmr} MMR
          </small>
        </span>
      </button>
      {children ?? <IconChevronRight className="more" />}
    </li>
  );
}

function People({ list, empty, children }: { list: PlayerCard[]; empty: string; children: (p: PlayerCard) => ReactNode }) {
  if (!list.length) return <p className="hush">{empty}</p>;
  return (
    <ul className="people">
      {list.map((p) => (
        <Person key={p.name} p={p}>
          {children(p)}
        </Person>
      ))}
    </ul>
  );
}

const Group = ({ title, list, children }: { title: string; list: PlayerCard[]; children: (p: PlayerCard) => ReactNode }) =>
  list.length ? (
    <section>
      <h3>{title}</h3>
      <People list={list} empty="">
        {children}
      </People>
    </section>
  ) : null;

/** What a search result offers, by what they already are to you. */
function Ask({ p }: { p: PlayerCard & { relation: Relation } }) {
  const [asked, setAsked] = useState(false);
  if (p.relation === 'friend') return <small className="tag">{tr('Friend')}</small>;
  if (p.relation === 'blocked') return <small className="tag">{tr('Blocked')}</small>;
  if (p.relation === 'outgoing' || asked) return <small className="tag">{tr('Asked')}</small>;
  return (
    <button
      className="btn small primary"
      onClick={() => {
        send({ t: 'friend', name: p.name });
        setAsked(true);
      }}
    >
      <IconUserPlus /> {p.relation === 'incoming' ? tr('Accept') : tr('Add')}
    </button>
  );
}

/** Challenge a friend who is free, or watch one who is busy. */
export function Play({ p }: { p: PlayerCard }) {
  const challenging = useNet((s) => s.social?.challenging);
  const withDeck = useDeck();
  if (p.presence === 'playing' && p.match)
    return (
      <button className="btn small" onClick={() => send({ t: 'watch', match: p.match! })}>
        <IconEye />{' '}{tr('Watch')}
      </button>
    );
  if (p.presence !== 'online') return null;
  if (challenging === p.name)
    return (
      <button className="btn small ghost" onClick={unchallenge}>
        {tr('Waiting…')}{' '}<IconX />
      </button>
    );
  return (
    <button className="btn small primary" onClick={() => withDeck((d) => challenge(p.name, d))}>
      <IconSwords />{' '}{tr('Challenge')}
    </button>
  );
}

export function Answer({ name }: { name: string }) {
  const withDeck = useDeck();
  return (
    <>
      <button className="btn small primary" onClick={() => withDeck((d) => acceptChallenge(name, d))}>
        {tr('Accept')}
      </button>
      <button className="square" onClick={() => send({ t: 'decline', name })} aria-label={`Decline ${name}`}>
        <IconX />
      </button>
    </>
  );
}
