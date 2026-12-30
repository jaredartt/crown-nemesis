/** A new version must be taken before playing on: asked the moment no match is being played, never during one. */
import { IconRefresh } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { boot } from '../boot';
import { stopSearching, unchallenge, useNet } from '../net/client';
import { useApp } from '../store/app';
import { useBattle } from '../store/battle';
import { tr } from '../lang';

const EVERY = 3 * 60_000;

export function Update() {
  const [next, setNext] = useState('');
  const screen = useApp((s) => s.screen);
  const over = useBattle((s) => s.shown?.phase === 'over');
  const searching = useNet((s) => s.searching);

  // looked for on every change of screen and as a match ends, too, so nobody slips into another one
  useEffect(() => {
    if (import.meta.env.DEV) return;
    const check = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
        const { build } = (await res.json()) as { build?: string };
        if (build && build !== __BUILD__) setNext(build);
      } catch {
        /* offline: ask again later */
      }
    };
    void check();
    const timer = setInterval(check, EVERY);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [screen, over]);

  const due = !!next && screen !== 'loading' && (screen !== 'battle' || over);

  // nobody is matched with an old version
  useEffect(() => {
    if (!due) return;
    if (searching) stopSearching();
    unchallenge();
  }, [due, searching]);

  if (!due) return null;

  return (
    <div className="modal update">
      <div className="sheet quit" role="alertdialog" aria-label={tr('A new version is ready')}>
        <p className="why">{tr('A new version is ready')}</p>
        <button
          className="btn primary"
          autoFocus
          onClick={() => {
            // the loading screen goes up at once, so the wait for the new page never looks frozen
            boot.update();
            // a new address, so a cached page is not served again
            setTimeout(() => location.replace(`${location.pathname}?v=${next}`), 850);
          }}
        >
          <IconRefresh />{' '}{tr('Update')}
        </button>
      </div>
    </div>
  );
}
