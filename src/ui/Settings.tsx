/** Volume sliders, reachable from the menu and during a match. */
import { IconX } from '@tabler/icons-react';
import { useEffect } from 'react';
import { sfx } from '../audio/audio';
import { useApp, type Volumes } from '../store/app';

const SLIDERS: [keyof Volumes, string][] = [
  ['menu', 'Menu music'],
  ['battle', 'Battle music'],
  ['sfx', 'Sound effects'],
];

export function Settings() {
  const { volumes, setVolume, openSettings } = useApp();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      openSettings(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [openSettings]);

  return (
    <div className="settings" onPointerDown={(e) => e.target === e.currentTarget && openSettings(false)}>
      <div role="dialog" aria-label="Settings">
        <header>
          <h2>Settings</h2>
          <button className="icon-btn" onClick={() => openSettings(false)} title="Close">
            <IconX />
          </button>
        </header>
        {SLIDERS.map(([key, label]) => (
          <label key={key}>
            <span>{label}</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(volumes[key] * 100)}
              onChange={(e) => setVolume(key, +e.target.value / 100)}
              onPointerUp={() => key === 'sfx' && sfx('summon')}
            />
            <b>{Math.round(volumes[key] * 100)}</b>
          </label>
        ))}
      </div>
    </div>
  );
}
