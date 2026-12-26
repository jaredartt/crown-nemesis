/** Ranked: sign in, pick a deck and wait for a rival. */
import { IconArrowRight, IconLogout, IconSwords, IconX } from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { connect, findMatch, signIn, signOut, stopSearching, useNet } from '../net/client';
import { ONLINE_CTX, validDeck } from '../net/protocol';
import { useApp } from '../store/app';
import { NAME_RULE } from './Account';
import { Art } from './CardFace';
import { Page } from './Pages';

export function Ranked() {
  const { me, searching, connected, notice } = useNet();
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
          <SignIn />
        ) : (
          <div className="sheet lobby">
            <header>
              <div>
                <h2>{me.name}</h2>
                <small>
                  {me.wins} won · {me.losses} lost
                </small>
              </div>
              <div className="rating">
                <b>{me.rating}</b>
                <small>rating</small>
              </div>
            </header>

            <div className="pills">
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
                  <p>Looking for an opponent…</p>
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
            <p className="fine">Online matches use the published cards. You have 60 seconds a turn.</p>
            <button className="quiet" onClick={signOut}>
              <IconLogout /> Sign out
            </button>
          </div>
        )}
      </div>
    </Page>
  );
}

function SignIn() {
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
      <p>Ranked keeps your name and rating, so it needs a password.</p>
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
