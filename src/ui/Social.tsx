/** Friends, finding players, and the last matches anyone has played. */
import { IconArrowLeft, IconChevronRight, IconEye, IconPlayerPlayFilled, IconSearch, IconSwords, IconUserPlus, IconX } from '@tabler/icons-react';
import { useEffect, useState, type ReactNode } from 'react';
import { acceptChallenge, challenge, connect, fetchReplay, send, unchallenge, useNet } from '../net/client';
import { online } from '../net/config';
import { ONLINE_CTX, validDeck } from '../net/protocol';
import { flipReplay, type PlayerCard, type Profile, type Relation, type ReplayMeta } from '../net/social';
import { useApp } from '../store/app';
import { startReplay } from '../store/battle';
import { SignIn } from './Account';
import { Avatar } from './Avatar';
import { Page } from './Pages';
import { Title } from './Title';

/** The deck you would play a friend with, or a trip to the deck builder to finish it. */
export function useDeck() {
  const { decks, activeDeck, go } = useApp();
  const deck = decks.find((d) => d.id === activeDeck) ?? decks[0];
  return (use: (d: typeof deck) => void) => (validDeck(ONLINE_CTX, deck) ? use(deck) : go('decks'));
}

const open = (name: string) => {
  useNet.setState({ viewing: name, profile: null });
  send({ t: 'profile', name });
};
const shut = () => useNet.setState({ viewing: '', profile: null });

export function Social() {
  const { me, connected, viewing } = useNet();

  useEffect(() => {
    if (!online) return;
    connect();
    send({ t: 'social' });
    // back from a replay: the profile it was opened from is still the one to show
    const name = useNet.getState().viewing;
    if (name) send({ t: 'profile', name });
  }, []);

  return (
    <Page title="Social">
      {!online ? (
        <div className="empty">
          <p>Friends are opening soon.</p>
        </div>
      ) : !me ? (
        <div className="empty">
          <SignIn why="Friends and match history need an account." />
        </div>
      ) : (
        <div className="social">
          {!connected && <p className="hush">Connecting…</p>}
          {viewing ? <ProfileView key={viewing} /> : <Home />}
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

  useEffect(() => {
    if (tab === 'matches') send({ t: 'profile', name: me.name });
  }, [tab, me.name]);

  const results = searching && found?.q === q.trim() ? found.list : null;

  return (
    <>
      <label className="find-player">
        <IconSearch />
        <input value={q} onChange={(e) => setQ(e.target.value.replace(/\s/g, '_'))} placeholder="Find a player" aria-label="Find a player" maxLength={16} autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" />
        {q && (
          <button onClick={() => setQ('')} aria-label="Clear">
            <IconX />
          </button>
        )}
      </label>

      {searching ? (
        <People list={results ?? []} empty={results ? 'No player by that name.' : 'Searching…'}>
          {(p) => <Ask p={p as PlayerCard & { relation: Relation }} />}
        </People>
      ) : (
        <>
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'friends'} onClick={() => setTab('friends')}>
              Friends
            </button>
            <button role="tab" aria-selected={tab === 'matches'} onClick={() => setTab('matches')}>
              My matches
            </button>
          </div>
          {tab === 'matches' ? (
            <Matches name={me.name} />
          ) : !social ? (
            <p className="hush">Loading…</p>
          ) : (
            <>
              <Group title="Challenges" list={social.challenges}>
                {(p) => <Answer name={p.name} />}
              </Group>
              <Group title="Friend requests" list={social.incoming}>
                {(p) => (
                  <>
                    <button className="btn small primary" onClick={() => send({ t: 'friend', name: p.name })}>
                      Accept
                    </button>
                    <button className="square" onClick={() => send({ t: 'unfriend', name: p.name })} aria-label={`Turn down ${p.name}`}>
                      <IconX />
                    </button>
                  </>
                )}
              </Group>
              {social.friends.length ? (
                <Group title="Friends" list={social.friends}>
                  {(p) => <Play p={p} />}
                </Group>
              ) : (
                <p className="hush">Find a player above to add your first friend.</p>
              )}
              <Group title="Waiting for an answer" list={social.outgoing}>
                {(p) => (
                  <button className="square" onClick={() => send({ t: 'unfriend', name: p.name })} aria-label={`Take back the request to ${p.name}`}>
                    <IconX />
                  </button>
                )}
              </Group>
              {social.blocked.length > 0 && (
                <details className="blocked">
                  <summary>Blocked ({social.blocked.length})</summary>
                  {social.blocked.map((name) => (
                    <div key={name}>
                      <b>{name}</b>
                      <button className="btn small ghost" onClick={() => send({ t: 'unblock', name })}>
                        Unblock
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

const STATUS = { offline: 'Offline', online: 'Online', playing: 'In a match' };

/** Their picture, or their initial when they never chose one. */
function Face({ p }: { p: Pick<PlayerCard, 'avatar' | 'name'> }) {
  const card = ONLINE_CTX.lib[p.avatar];
  return card ? <Avatar card={card} /> : <span className="avatar blank">{p.name[0]}</span>;
}

/** One player on a line: who they are (press to see more) and what you can do about them. */
function Person({ p, children }: { p: PlayerCard; children?: ReactNode }) {
  return (
    <li>
      <button className="who" onClick={() => open(p.name)}>
        <span className={`face ${p.presence}`}>
          <Face p={p} />
          <i />
        </span>
        <span>
          <b>{p.name}</b>
          <small>
            {STATUS[p.presence]} · {p.mmr} MMR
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
  if (p.relation === 'friend') return <small className="tag">Friend</small>;
  if (p.relation === 'blocked') return <small className="tag">Blocked</small>;
  if (p.relation === 'outgoing' || asked) return <small className="tag">Asked</small>;
  return (
    <button
      className="btn small primary"
      onClick={() => {
        send({ t: 'friend', name: p.name });
        setAsked(true);
      }}
    >
      <IconUserPlus /> {p.relation === 'incoming' ? 'Accept' : 'Add'}
    </button>
  );
}

/** Challenge a friend who is free, or watch one who is busy. */
function Play({ p }: { p: PlayerCard }) {
  const challenging = useNet((s) => s.social?.challenging);
  const withDeck = useDeck();
  if (p.presence === 'playing' && p.match)
    return (
      <button className="btn small" onClick={() => send({ t: 'watch', match: p.match! })}>
        <IconEye /> Watch
      </button>
    );
  if (p.presence !== 'online') return null;
  if (challenging === p.name)
    return (
      <button className="btn small ghost" onClick={unchallenge}>
        Waiting… <IconX />
      </button>
    );
  return (
    <button className="btn small primary" onClick={() => withDeck((d) => challenge(p.name, d))}>
      <IconSwords /> Challenge
    </button>
  );
}

export function Answer({ name }: { name: string }) {
  const withDeck = useDeck();
  return (
    <>
      <button className="btn small primary" onClick={() => withDeck((d) => acceptChallenge(name, d))}>
        Accept
      </button>
      <button className="square" onClick={() => send({ t: 'decline', name })} aria-label={`Decline ${name}`}>
        <IconX />
      </button>
    </>
  );
}

function ProfileView() {
  const { profile, viewing, social } = useNet();
  // whatever changes between you shows at once
  useEffect(() => {
    if (social) send({ t: 'profile', name: viewing });
  }, [social, viewing]);

  const p = profile && profile.name.toLowerCase() === viewing.toLowerCase() ? profile : null;
  return (
    <>
      <button className="btn small ghost back" onClick={shut}>
        <IconArrowLeft /> Back
      </button>
      {!p ? (
        <p className="hush">Loading…</p>
      ) : (
        <>
          <header className="player">
            <span className={`face ${p.presence}`}>
              <Face p={p} />
              <i />
            </span>
            <div className="who">
              <h3>{p.name}</h3>
              <Title id={p.title} />
              <small>
                {STATUS[p.presence]} · {p.wins} won · {p.losses} lost
              </small>
            </div>
            <div className="rating">
              <b>{p.mmr}</b>
              <small>MMR</small>
            </div>
          </header>
          {p.relation !== 'self' && <Relations p={p} />}
          <h3>Last matches</h3>
          <Matches name={p.name} />
        </>
      )}
    </>
  );
}

function Relations({ p }: { p: Profile }) {
  const [sure, setSure] = useState<'' | 'unfriend' | 'block'>('');
  const name = p.name;
  const press = (what: 'unfriend' | 'block') => {
    if (sure !== what) return setSure(what);
    send({ t: what, name });
    setSure('');
  };
  return (
    <div className="relations">
      {p.relation === 'friend' && <Play p={p} />}
      {(p.relation === 'none' || p.relation === 'incoming') && (
        <button className="btn small primary" onClick={() => send({ t: 'friend', name })}>
          <IconUserPlus /> {p.relation === 'incoming' ? 'Accept request' : 'Add friend'}
        </button>
      )}
      {p.relation === 'outgoing' && (
        <button className="btn small ghost" onClick={() => send({ t: 'unfriend', name })}>
          Asked <IconX />
        </button>
      )}
      {p.relation !== 'friend' && p.presence === 'playing' && p.match && (
        <button className="btn small" onClick={() => send({ t: 'watch', match: p.match! })}>
          <IconEye /> Watch
        </button>
      )}
      {p.relation === 'friend' && (
        <button className="btn small ghost" onClick={() => press('unfriend')}>
          {sure === 'unfriend' ? 'Sure?' : 'Remove friend'}
        </button>
      )}
      {p.relation === 'blocked' ? (
        <button className="btn small ghost" onClick={() => send({ t: 'unblock', name })}>
          Unblock
        </button>
      ) : (
        <button className="btn small ghost" onClick={() => press('block')}>
          {sure === 'block' ? 'Block them?' : 'Block'}
        </button>
      )}
    </div>
  );
}

const ago = (at: number) => {
  const min = Math.floor((Date.now() - at) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 60 * 24) return `${Math.floor(min / 60)} h ago`;
  const days = Math.floor(min / 60 / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
};

/** A player's recorded matches, each one a press away from being watched. */
function Matches({ name }: { name: string }) {
  const profile = useNet((s) => s.profile);
  const [loading, setLoading] = useState('');
  const list = profile && profile.name.toLowerCase() === name.toLowerCase() ? profile.matches : null;
  if (!list) return <p className="hush">Loading…</p>;
  if (!list.length) return <p className="hush">No matches recorded yet. Ranked and friend matches show up here.</p>;

  const watch = async (m: ReplayMeta, side: number) => {
    setLoading(m.id);
    const replay = await fetchReplay(m.id);
    setLoading('');
    if (!replay) return useNet.setState({ said: 'That match could not be loaded.' });
    // only if you are still here waiting for it
    if (useApp.getState().screen !== 'social') return;
    startReplay(side === 1 ? flipReplay(replay) : replay);
  };

  return (
    <ul className="matches">
      {list.map((m) => {
        const side = m.names[1].toLowerCase() === name.toLowerCase() ? 1 : 0;
        const won = m.winner === side;
        return (
          <li key={m.id}>
            <button onClick={() => void watch(m, side)} disabled={!!loading} aria-label={`Watch the match against ${m.names[1 - side]}`}>
              <em className={m.winner === null ? 'drawn' : won ? 'won' : 'lost'}>{m.winner === null ? 'Draw' : won ? 'Won' : 'Lost'}</em>
              <Face p={{ avatar: m.avatars[1 - side], name: m.names[1 - side] }} />
              <span>
                <b>vs {m.names[1 - side]}</b>
                <small>
                  {m.turns} {m.turns === 1 ? 'turn' : 'turns'} · {ago(m.at)}
                  {m.friendly && ' · friendly'}
                  {m.casual && ' · informal'}
                  {m.bot !== undefined && ' · bot'}
                </small>
              </span>
              {loading === m.id ? <small>Loading…</small> : <IconPlayerPlayFilled className="more" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
