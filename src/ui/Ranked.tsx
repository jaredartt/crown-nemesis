/** Ranked, and Informal, which is the same with nothing riding on it: sign in, pick a deck and wait for a rival. */
import { IconArrowRight, IconChevronLeft, IconChevronRight, IconPencil, IconSwords, IconX } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { connect, findMatch, finishSignIn, openInvite, stopSearching, useNet } from '../net/client';
import { matchLink } from '../net/invite';
import { BOT_WAIT_MS } from '../net/mmr';
import type { SignInReturn } from '../net/oauth';
import { validDeck } from '../net/protocol';
import { useApp, currentCtx } from '../store/app';
import { NAME_HINT, NAME_RULE, SignIn } from './Account';
import { Art } from './CardFace';
import { Copy } from './Copy';
import { Page } from './Pages';
import { RankCrest } from './Rank';
import { tr, heard } from '../lang';
import { cardName } from '../lang/card';

export function Ranked({ casual = false }: { casual?: boolean }) {
  const { me, searching, connected, notice, returned, link } = useNet();
  const invite = useNet((s) => (casual ? s.invite : null)); // opened from somebody's link
  const { decks, activeDeck, selectDeck, go } = useApp();
  const deck = decks.find((d) => d.id === activeDeck) ?? decks[0];
  const playable = useMemo(() => validDeck(currentCtx(), deck), [deck]);
  const king = currentCtx().lib[deck.kingId];
  const turn = (by: number) => selectDeck(decks[(decks.indexOf(deck) + by + decks.length) % decks.length].id);

  useEffect(() => {
    connect();
    return () => {
      if (useNet.getState().searching) stopSearching();
    };
  }, []);

  // the link was the asking: once you can play, you are in (only tried once, the button is there after that)
  const joined = useRef('');
  useEffect(() => {
    if (!invite || !me || !connected || !playable || joined.current === invite.match) return;
    joined.current = invite.match;
    openInvite(invite.match, deck);
  }, [invite, me, connected, playable, deck]);

  return (
    <Page title={casual ? tr('Informal') : tr('Ranked')} showcase>
      {!me ? (
        <div className="empty">{returned ? <ChooseName returned={returned} /> : <SignIn why={invite ? `Sign in to play ${invite.name}.` : casual ? tr('Playing other people needs an account.') : tr('Ranked keeps your name and MMR, so it needs an account.')} />}</div>
      ) : (
        <div className="ranked">
          {casual ? <p className="stakes">{invite ? `${invite.name} is waiting for you.` : tr('Your MMR and season record stay as they are. XP and Crowns count as usual.')}</p> : <RankCrest mmr={me.mmr} played={me.record.games} />}

          {/* one big button in one place, whatever it is doing */}
          <div className="queue">
            {notice && <p className="notice">{notice}</p>}
            {searching ? (
              <button className="find searching" onClick={stopSearching}>
                <span className="emblem" aria-hidden>
                  <i />
                  <i />
                </span>
                <Looking casual={casual} />
                <IconX aria-label={tr('Cancel')} />
              </button>
            ) : playable ? (
              <button className="find" disabled={!connected} onClick={() => (invite ? openInvite(invite.match, deck) : findMatch(deck, casual))}>
                <IconSwords /> {!connected ? tr('Connecting…') : invite ? tr('Join {name}', { name: invite.name }) : tr('Find match')}
              </button>
            ) : (
              <button className="find" onClick={() => go('decks')}>
                {tr('Finish this kingdom')}{' '}<IconArrowRight />
              </button>
            )}
            {casual && searching && link && <Copy className="btn small ghost" text={matchLink(link)} label={tr('Copy match link')} />}
          </div>

          {/* the deck you will bring, one at a time, turned with the arrows: its king first, then the rest */}
          <section className="deck-pick" aria-label={tr('Your kingdom')}>
            <header>
              {decks.length > 1 && (
                <button onClick={() => turn(-1)} disabled={searching} aria-label={tr('Previous kingdom')}>
                  <IconChevronLeft />
                </button>
              )}
              <div>
                <b>{heard(deck.name)}</b>
                <small>{king && cardName(king)}</small>
              </div>
              {decks.length > 1 && (
                <button onClick={() => turn(1)} disabled={searching} aria-label={tr('Next kingdom')}>
                  <IconChevronRight />
                </button>
              )}
            </header>
            <div className="faces">
              {[deck.kingId, ...deck.cards].map((id) => {
                const card = currentCtx().lib[id];
                return card && <Art key={id} card={card} crop={card.art.token} ratio={1} />;
              })}
            </div>
            <button className="btn small ghost" onClick={() => go('decks')} disabled={searching}>
              <IconPencil />{' '}{tr('Edit kingdom')}
            </button>
          </section>
        </div>
      )}
    </Page>
  );
}

/** How long you have waited, and in Ranked how long until the computer steps in. */
function Looking({ casual }: { casual: boolean }) {
  const since = useNet((s) => s.since);
  const posted = useNet((s) => s.posted);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, []);
  const left = Math.ceil((since + BOT_WAIT_MS - now) / 1000);
  const waited = Math.max(0, Math.floor((now - since) / 1000));
  return (
    <span role="status">
      {tr('Searching…')}{' '}{Math.floor(waited / 60)}:{String(waited % 60).padStart(2, '0')}
      <small>{casual ? (posted ? tr('Your link is on Discord') : tr('Send a friend your link')) : left > 0 ? tr('A bot steps in after {n} s', { n: left }) : tr('Bringing in a bot…')}</small>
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
        <h2>{tr('Your name')}</h2>
        <button type="button" className="icon-btn" onClick={() => useNet.setState({ returned: null })} title={tr('Cancel')}>
          <IconX />
        </button>
      </header>
      <p>{tr('Choose the name other players will see.')}</p>
      <input className="field" value={name} onChange={(e) => setName(e.target.value.replace(/\s/g, '_'))} placeholder={NAME_HINT} maxLength={16} autoComplete="username" autoCapitalize="off" spellCheck={false} />
      {error && <p className="notice">{heard(error)}</p>}
      <button className="btn primary" disabled={!ok}>
        {tr('Continue')}{' '}<IconArrowRight />
      </button>
    </form>
  );
}
