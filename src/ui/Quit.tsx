/** Leaving the game: a second press to be sure, then the tab closes, or says goodbye where it can't. */
import { IconPower } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { hush } from '../audio/audio';
import { Mark } from './Mark';

export function Quit({ onStay }: { onStay: () => void }) {
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onStay();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onStay]);

  useEffect(() => {
    if (!gone) return;
    hush(true);
    return () => hush(false);
  }, [gone]);

  const leave = () => {
    // browsers only let a script close a window it opened itself (and an installed app, on some)
    window.close();
    setTimeout(() => setGone(true), 250);
  };

  if (gone)
    return (
      <div className="farewell" role="dialog" aria-label="Goodbye">
        <Mark />
        <h2>Thanks for playing</h2>
        <p>You can close this tab now.</p>
        <button className="btn small ghost" onClick={onStay}>
          Back to the game
        </button>
      </div>
    );
  return (
    <div className="modal" onPointerDown={(e) => e.target === e.currentTarget && onStay()}>
      <div className="sheet quit" role="alertdialog" aria-label="Quit the game?">
        <h2>Are you sure?</h2>
        <button className="btn primary" onClick={leave}>
          <IconPower /> Yes, quit
        </button>
        <button className="btn" onClick={onStay} autoFocus>
          No, stay
        </button>
      </div>
    </div>
  );
}
