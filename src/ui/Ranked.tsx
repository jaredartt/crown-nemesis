/** Ranked: sign in, pick a deck and wait for a rival. */
import { IconArrowRight, IconBrandDiscord, IconBrandGoogle, IconLogout, IconSwords, IconX } from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { connect, findMatch, finishSignIn, signIn, signOut, stopSearching, useNet } from '../net/client';
import { BOT_WAIT_MS } from '../net/mmr';
import { NAMES, PROVIDERS, startSignIn, type SignInReturn } from '../net/oauth';
import { ONLINE_CTX, validDeck } from '../net/protocol';
import { useApp } from '../store/app';
import { NAME_RULE } from './Account';
import { AvatarButton } from './Avatar';
import { Art } from './CardFace';
import { Page } from './Pages';
import { RankLine } from './Rank';
import { Title } from './Title';

export function Ranked() {
  const { me, searching, connected, notice, returned } = useNet();
  const { decks, activeDeck, selectDeck, go } = useApp();
  const deck = decks.find((d) => d.id === activeDeck) ?? decks[0];
  const playable = useMemo(() => validDeck(ONLINE_CTX, deck), [deck]);
  const king = ONLINE_CTX.lib[deck.kingId];

  useEffect(() => {
    connect();
    return () => {
      if (useNet.getState().searching) stopSearching();
    };
  }, []);

  return (
    <Page title="Ranked">
      <div className="empty">
        {!me ? (
          returned ? (
            <ChooseName returned={returned} />
          ) : (
            <SignIn />
          )
        ) : (
          <div className="sheet lobby">
            <header>
              <AvatarButton fallback={deck.kingId} />
              <div className="who">
                <h2>{me.name}</h2>
                <Title id={me.title} />
                <small>
                  {me.wins} won · {me.losses} lost
                </small>
              </div>
              <div className="rating">
                <b>{me.mmr}</b>
                <small>MMR</small>
              </div>
            </header>
            <RankLine mmr={me.mmr} played={me.record.games} />

            <div className="pills">
              <small>Your deck</small>
              {decks.map((d) => (
                <button key={d.id} className={`pill ${d.id === deck.id ? 'on' : ''}`} disabled={searching} onClick={() => selectDeck(d.id)}>
                  {d.name}
                </button>
              ))}
            </div>
            {king && (
              <div className="banner-king">
                <Art card={king} crop={{ ...king.art.token, zoom: 1 }} ratio={3} />
                <span>{king.name}</span>
              </div>
            )}

            {searching ? (
              <>
                <div className="searching" role="status">
                  <div className="emblem">
                    <i />
                    <i />
                  </div>
                  <Looking />
                </div>
                <button className="btn" onClick={stopSearching}>
                  <IconX /> Cancel
                </button>
              </>
            ) : playable ? (
              <button className="btn primary" disabled={!connected} onClick={() => findMatch(deck)}>
                <IconSwords /> {connected ? 'Find a match' : 'Connecting…'}
              </button>
            ) : (
              <button className="btn primary" onClick={() => go('decks')}>
                Finish this deck <IconArrowRight />
              </button>
            )}
            {notice && <p className="notice">{notice}</p>}
            <p className="fine">
              Online matches use the published cards. You have 60 seconds a turn. If nobody is found in {BOT_WAIT_MS / 1000} seconds you play a bot, which counts for half.
            </p>
            {!searching &&
              PROVIDERS.filter((p) => !me.linked?.includes(p)).map((p) => (
                <button key={p} className="quiet" onClick={() => startSignIn(p, true)}>
                  {p === 'google' ? <IconBrandGoogle /> : <IconBrandDiscord />} Also sign in with {NAMES[p]}
                </button>
              ))}
            <button className="quiet" onClick={signOut}>
              <IconLogout /> Sign out
            </button>
          </div>
        )}
      </div>
    </Page>
  );
}

/** How long until the computer steps in. */
function Looking() {
  const since = useNet((s) => s.since);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, []);
  const left = Math.ceil((since + BOT_WAIT_MS - now) / 1000);
  return (
    <p>
      Looking for an opponent…
      <small>{left > 0 ? `A bot steps in after ${left} s` : 'Bringing in a bot…'}</small>
    </p>
  );
}

/** First time with Google or Discord: the only thing left is what to be called. */
function ChooseName({ returned }: { returned: SignInReturn }) {
  const player = useApp((s) => s.player);
  const setPlayer = useApp((s) => s.setPlayer);
  const [name, setName] = useState(player);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = NAME_RULE.test(name) && !busy;

  return (
    <form
      className="sheet account"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ok) return;
        setBusy(true);
        const problem = await finishSignIn(returned, name);
        setBusy(false);
        if (problem) setError(problem);
        else setPlayer(name);
      }}
    >
      <header>
        <h2>Your name</h2>
        <button type="button" className="icon-btn" onClick={() => useNet.setState({ returned: null })} title="Cancel">
          <IconX />
        </button>
      </header>
      <p>Choose the name other players will see.</p>
      <input className="field" value={name} onChange={(e) => setName(e.target.value.replace(/\s/g, '_'))} placeholder="Player name" maxLength={16} autoComplete="username" autoCapitalize="off" spellCheck={false} />
      {error && <p className="notice">{error}</p>}
      <button className="btn primary" disabled={!ok}>
        Continue <IconArrowRight />
      </button>
    </form>
  );
}

function SignIn() {
  const notice = useNet((s) => s.notice);
  const player = useApp((s) => s.player);
  const setPlayer = useApp((s) => s.setPlayer);
  const [create, setCreate] = useState(true);
  const [name, setName] = useState(player);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = NAME_RULE.test(name) && password.length >= 8 && !busy;

  return (
    <form
      className="sheet account"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ok) return;
        setBusy(true);
        const problem = await signIn(create, name, password);
        setBusy(false);
        if (problem) setError(problem);
        else setPlayer(name);
      }}
    >
      <header>
        <h2>{create ? 'Create account' : 'Sign in'}</h2>
      </header>
      <p>Ranked keeps your name and MMR, so it needs an account.</p>
      {PROVIDERS.map((p) => (
        <button key={p} type="button" className="btn" onClick={() => startSignIn(p, false)}>
          {p === 'google' ? <IconBrandGoogle /> : <IconBrandDiscord />} Continue with {NAMES[p]}
        </button>
      ))}
      {notice && <p className="notice">{notice}</p>}
      {PROVIDERS.length > 0 && <p className="fine">or use a name and password</p>}
      <input className="field" value={name} onChange={(e) => setName(e.target.value.replace(/\s/g, '_'))} placeholder="Player name" maxLength={16} autoComplete="username" autoCapitalize="off" spellCheck={false} />
      <input className="field" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (8 or more)" maxLength={100} autoComplete={create ? 'new-password' : 'current-password'} />
      {error && <p className="notice">{error}</p>}
      <button className="btn primary" disabled={!ok}>
        {create ? 'Create account' : 'Sign in'} <IconArrowRight />
      </button>
      <button
        type="button"
        className="quiet"
        onClick={() => {
          setCreate(!create);
          setError('');
        }}
      >
        {create ? 'I already have an account' : 'I am new here'}
      </button>
    </form>
  );
}
