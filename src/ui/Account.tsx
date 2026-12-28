/** Your account: making one or signing in, and afterwards your name and picture. */
import { IconArrowRight, IconBrandDiscord, IconBrandGoogle, IconLogout, IconX } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { connect, saveProfile, signIn, signOut, useNet } from '../net/client';
import { online } from '../net/config';
import { BIO_MAX } from '../net/protocol';
import { NAMES, PROVIDERS, startSignIn } from '../net/oauth';
import { useApp } from '../store/app';
import { AvatarButton } from './Avatar';
import { Record } from './PlayerWindow';

export const NAME_RULE = /^[A-Za-z0-9_]{3,16}$/;
export const NAME_HINT = '3 to 16 letters, numbers or _';

export function Account() {
  const player = useApp((s) => s.player);
  const openAccount = useApp((s) => s.openAccount);
  if (player || !online) return <Profile />;
  return (
    <div className="modal">
      <SignIn why="Save your name, climb Ranked and collect season rewards." onLater={() => openAccount(false)} />
    </div>
  );
}

function Profile() {
  const { player, setPlayer, openAccount, decks, activeDeck } = useApp();
  const { me, edited } = useNet();
  const deck = decks.find((d) => d.id === activeDeck) ?? decks[0];
  const [name, setName] = useState(player);
  const [bio, setBio] = useState(me?.bio ?? '');
  const [saving, setSaving] = useState(false);
  const ok = NAME_RULE.test(name) && !saving;
  const title = player ? 'Your profile' : 'Welcome';
  const changed = name !== player || (!!me && bio.trim() !== (me.bio ?? ''));

  useEffect(() => {
    connect();
    useNet.setState({ edited: null });
  }, []);
  // the server's answer: saved, or why not
  useEffect(() => {
    if (!saving || edited === null) return;
    setSaving(false);
    if (edited) return;
    setPlayer(name);
  }, [edited]);

  return (
    <div className="modal">
      <form
        className="sheet account"
        role="dialog"
        aria-label={title}
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          if (!me) return setPlayer(name);
          if (!changed) return openAccount(false);
          setSaving(true);
          saveProfile(name, bio);
        }}
      >
        <header>
          <h2>{title}</h2>
          {player && (
            <button type="button" className="icon-btn" onClick={() => openAccount(false)} title="Close">
              <IconX />
            </button>
          )}
        </header>
        {!player && <p>Choose a player name to start.</p>}
        {player && <AvatarButton fallback={deck.kingId} large />}
        {me && <Record won={me.won ?? 0} streak={me.streak ?? 0} mmr={me.mmr} />}
        <label>
          <span>Username</span>
          <input
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value.replace(/\s/g, '_'))}
            placeholder={NAME_HINT}
            maxLength={16}
            autoComplete="username"
            autoCapitalize="off"
            spellCheck={false}
          />
        </label>
        {me && (
          <label>
            <span>Bio</span>
            <textarea className="field" value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Say something about yourself" maxLength={BIO_MAX} rows={3} />
            <small>
              {bio.length} / {BIO_MAX}
            </small>
          </label>
        )}
        {edited && <p className="notice">{edited}</p>}
        <button className="btn primary" disabled={!ok}>
          {!player ? 'Start playing' : saving ? 'Saving…' : 'Save'} <IconArrowRight />
        </button>
        {me &&
          PROVIDERS.filter((p) => !me.linked?.includes(p)).map((p) => (
            <button key={p} type="button" className="btn" onClick={() => startSignIn(p, true)}>
              {p === 'google' ? <IconBrandGoogle /> : <IconBrandDiscord />} Also sign in with {NAMES[p]}
            </button>
          ))}
        {me && (
          <button
            type="button"
            className="quiet"
            onClick={() => {
              signOut();
              openAccount(false);
            }}
          >
            <IconLogout /> Sign out
          </button>
        )}
      </form>
    </div>
  );
}

export function SignIn({ why, onLater }: { why: string; onLater?: () => void }) {
  const notice = useNet((s) => s.notice);
  const player = useApp((s) => s.player);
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
      }}
    >
      <header>
        <h2>{create ? 'Create account' : 'Sign in'}</h2>
      </header>
      <p>{why}</p>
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
      {onLater && (
        <button type="button" className="quiet" onClick={onLater}>
          Not now
        </button>
      )}
    </form>
  );
}
