/** "A new version is ready": asked between matches, never during one. */
import { IconRefresh, IconX } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { boot } from '../boot';
import { useNet } from '../net/client';
import { useApp } from '../store/app';
import { useBattle } from '../store/battle';
import { tr } from '../lang';

const EVERY = 3 * 60_000;

export function Update() {
  const [next, setNext] = useState('');
  const [later, setLater] = useState('');
  const screen = useApp((s) => s.screen);
  const over = useBattle((s) => s.state?.phase === 'over');
  const searching = useNet((s) => s.searching);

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
  }, []);

  // a match, or the search for one, is finished first
  if (!next || next === later || screen === 'loading' || (screen === 'battle' && !over) || searching) return null;

  return (
    <div className="update" role="status">
      <span>{tr('A new version is ready')}</span>
      <button
        className="btn primary small"
        onClick={() => {
          // the loading screen goes up at once, so the wait for the new page never looks frozen
          boot.update();
          setNext('');
          // a new address, so a cached page is not served again
          setTimeout(() => location.replace(`${location.pathname}?v=${next}`), 850);
        }}
      >
        <IconRefresh />{' '}{tr('Update')}
      </button>
      <button className="icon-btn" onClick={() => setLater(next)} title={tr('Later')}>
        <IconX />
      </button>
    </div>
  );
}
