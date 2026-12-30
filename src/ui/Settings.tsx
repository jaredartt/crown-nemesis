/** Volume and battle options, reachable from the menu and during a match. */
import { IconSchool, IconUser, IconX } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { sfx } from '../audio/audio';
import { CHANGELOG, VERSION } from '../data/changelog';
import { useApp, type Volumes } from '../store/app';
import { SONGS } from '../data/music';
import { NowPlaying } from './Music';

const SLIDERS: [keyof Volumes, string][] = [
  ['menu', 'Menu music'],
  ['battle', 'Battle music'],
  ['sfx', 'Sound effects'],
];

export function Settings() {
  const { volumes, setVolume, openSettings, duels, danger, fancy, halfRate, toggle, player, openAccount, openTutorial, screen } = useApp();
  const [tab, setTab] = useState(() => useApp.getState().settingsTab);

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
        <nav className="pills" role="tablist">
          {(
            [
              ['options', 'Options'],
              ['updates', 'Updates'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={`pill ${tab === id ? 'on' : ''}`} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
          <small>Version {VERSION}</small>
        </nav>
        {tab === 'updates' ? (
          <Updates />
        ) : (
          <>
          {SLIDERS.map(([key, label]) => (
            <label key={key}>
              <span>{label}</span>
              <input
                type="range"
                style={{ ['--v' as string]: volumes[key] }}
                min={0}
                max={100}
                value={Math.round(volumes[key] * 100)}
                onChange={(e) => setVolume(key, +e.target.value / 100)}
                onPointerUp={() => key === 'sfx' && sfx('summon')}
              />
              <b>{Math.round(volumes[key] * 100)}</b>
            </label>
          ))}
          <div className="now-playing">
            <NowPlaying list={screen === 'battle' ? 'battle' : screen === 'shop' && SONGS.shop.length ? 'shop' : 'menu'} />
          </div>
          {(
            [
              ['danger', 'Show enemy reach', danger],
              ['duels', 'Show battle scenes', duels],
              ['fancy', 'High quality graphics', fancy],
            ] as const
          ).map(([key, label, on]) => (
            <button key={key} className="switch" role="switch" aria-checked={on} onClick={() => toggle(key)}>
              <span>{label}</span>
              <i />
            </button>
          ))}
          <div className="choice" role="radiogroup" aria-label="Frame rate">
            <span>Frame rate</span>
            {(
              [
                [false, 'Max'],
                [true, '30 fps'],
              ] as const
            ).map(([half, label]) => (
              <button key={label} role="radio" aria-checked={halfRate === half} onClick={() => halfRate !== half && toggle('halfRate')}>
                {label}
              </button>
            ))}
          </div>
          <div className="row links">
            {screen !== 'battle' && (
              <button className="btn small" onClick={() => openTutorial(true)}>
                <IconSchool /> Tutorial
              </button>
            )}
            {screen !== 'battle' && (
              <button className="btn small ghost" onClick={() => openAccount(true)}>
                <IconUser /> {player || 'Create account'}
              </button>
            )}
          </div>
          <a className="quiet" href="privacy.html" target="_blank" rel="noopener">
            Privacy
          </a>
          </>
        )}
      </div>
    </div>
  );
}

/** Every version so far, newest first. */
function Updates() {
  return (
    <ol className="updates">
      {CHANGELOG.map((release) => (
        <li key={release.version}>
          <h3>
            {release.version} <small>{release.date}</small>
          </h3>
          <ul>
            {release.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
