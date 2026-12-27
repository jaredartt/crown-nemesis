/** Choosing a player name: the first thing a new player does. */
import { IconArrowRight, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { useApp } from '../store/app';
import { AvatarButton } from './Avatar';

export const NAME_RULE = /^[A-Za-z0-9_]{3,16}$/;

export function Account() {
  const { player, setPlayer, openAccount, decks, activeDeck } = useApp();
  const deck = decks.find((d) => d.id === activeDeck) ?? decks[0];
  const [name, setName] = useState(player);
  const ok = NAME_RULE.test(name);

  return (
    <div className="modal">
      <form
        className="sheet account"
        role="dialog"
        aria-label={player ? 'Change player name' : 'Choose your name'}
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) setPlayer(name);
        }}
      >
        <header>
          <h2>{player ? 'Your profile' : 'Welcome'}</h2>
          {player && (
            <button type="button" className="icon-btn" onClick={() => openAccount(false)} title="Close">
              <IconX />
            </button>
          )}
        </header>
        <p>{player ? 'Choose the name other players will see.' : 'Choose a player name to start.'}</p>
        {player && <AvatarButton fallback={deck.kingId} large />}
        <input
          className="field"
          value={name}
          onChange={(e) => setName(e.target.value.replace(/\s/g, '_'))}
          placeholder="Player name"
          maxLength={16}
          autoComplete="username"
          autoCapitalize="off"
          spellCheck={false}
          autoFocus
        />
        <small>3 to 16 letters, numbers or _</small>
        <button className="btn primary" disabled={!ok}>
          {player ? 'Save' : 'Start playing'} <IconArrowRight />
        </button>
      </form>
    </div>
  );
}
