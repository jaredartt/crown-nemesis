/** Ranked, and Informal, which is the same with nothing riding on it: sign in, pick a deck and wait for a rival. */
import { IconArrowRight, IconBrandDiscord, IconBrandGoogle, IconChevronLeft, IconChevronRight, IconInfoCircle, IconLogout, IconSwords, IconX } from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { connect, findMatch, finishSignIn, signOut, stopSearching, useNet } from '../net/client';
import { BOT_WAIT_MS } from '../net/mmr';
import { NAMES, PROVIDERS, startSignIn, type SignInReturn } from '../net/oauth';
import { ONLINE_CTX, validDeck } from '../net/protocol';
import { useApp } from '../store/app';
import { NAME_RULE, SignIn } from './Account';
import { AvatarButton } from './Avatar';
import { Art } from './CardFace';
import { Page } from './Pages';
import { RankCrest } from './Rank';
import { Title } from './Title';

export function Ranked({ casual = false }: { casual?: boolean }) {
  const { me, searching, connected, notice, returned } = useNet();
  const { decks, activeDeck, selectDeck, go } = useApp();
  const [about, setAbout] = useState(false);
  const deck = decks.find((d) => d.id === activeDeck) ?? decks[0];
  const playable = useMemo(() => validDeck(ONLINE_CTX, deck), [deck]);
  const king = ONLINE_CTX.lib[deck.kingId];
  const turn = (by: number) => selectDeck(decks[(decks.indexOf(deck) + by + decks.length) % decks.length].id);

  useEffect(() => {
    connect();
    return () => {
      if (useNet.getState().searching) stopSearching();
    };
  }, []);

  return (
    <Page title={casual ? 'Informal' : 'Ranked'} showcase>
      {!me ? (
        <div className="empty">{returned ? <ChooseName returned={returned} /> : <SignIn why={casual ? 'Playing other people needs an account.' : 'Ranked keeps your name and MMR, so it needs an account.'} />}</div>
      ) : (
        <div className="ranked">
          <header className="player">
            <AvatarButton fallback={deck.kingId} />
            <div className="who">
              <h3>{me.name}</h3>
              <Title id={me.title} />
              <small>
                {me.wins} won · {me.losses} lost
              </small>
            </div>
            {!casual && (
              <div className="rating">
                <b>{me.mmr}</b>
                <small>MMR</small>
              </div>
            )}
          </header>

          {casual ? <p className="stakes">Your MMR and season record stay as they are. XP and Crowns count as usual.</p> : <RankCrest mmr={me.mmr} played={me.record.games} />}

          {/* one deck at a time, turned with the arrows */}
          <div className="deck-pick">
            {decks.length > 1 && (
              <button onClick={() => turn(-1)} disabled={searching} aria-label="Previous deck">
                <IconChevronLeft />
              </button>
            )}
            <div>
              {king && <Art card={king} crop={king.art.token} ratio={1} />}
              <span>
                <small>Your deck</small>
                <b>{deck.name}</b>
                <small>{king?.name}</small>
              </span>
            </div>
            {decks.length > 1 && (
              <button onClick={() => turn(1)} disabled={searching} aria-label="Next deck">
                <IconChevronRight />
              </button>
            )}
          </div>

          {/* one big button in one place, whatever it is doing */}
          <div className="queue">
            {notice && <p className="notice">{notice}</p>}
            {searching ? (
              <button className="find searching" onClick={stopSearching}>
                <span className="emblem" aria-hidden>
                  <i />
                  <i />
                </span>
                <Looking />
                <IconX aria-label="Cancel" />
              </button>
            ) : playable ? (
              <button className="find" disabled={!connected} onClick={() => findMatch(deck, casual)}>
                <IconSwords /> {connected ? 'Find match' : 'Connecting…'}
              </button>
            ) : (
              <button className="find" onClick={() => go('decks')}>
                Finish this deck <IconArrowRight />
              </button>
            )}
            <button className="about" aria-expanded={about} onClick={() => setAbout(!about)}>
              <IconInfoCircle /> Rules and account
            </button>
            {about && (
              <div className="about-panel">
                <p>
                  Online matches use the published cards. You have 60 seconds a turn. If nobody is found in {BOT_WAIT_MS / 1000} seconds you play a bot{casual ? '' : ', which counts for half'}.
                </p>
                {!searching &&
                  PROVIDERS.filter((p) => !me.linked?.includes(p)).map((p) => (
                    <button key={p} onClick={() => startSignIn(p, true)}>
                      {p === 'google' ? <IconBrandGoogle /> : <IconBrandDiscord />} Also sign in with {NAMES[p]}
                    </button>
                  ))}
                <button onClick={signOut}>
                  <IconLogout /> Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </Page>
  );
}

/** How long you have waited, and how long until the computer steps in. */
function Looking() {
  const since = useNet((s) => s.since);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, []);
  const left = Math.ceil((since + BOT_WAIT_MS - now) / 1000);
  const waited = Math.max(0, Math.floor((now - since) / 1000));
  return (
    <span role="status">
      Searching… {Math.floor(waited / 60)}:{String(waited % 60).padStart(2, '0')}
      <small>{left > 0 ? `A bot steps in after ${left} s` : 'Bringing in a bot…'}</small>
    </span>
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
