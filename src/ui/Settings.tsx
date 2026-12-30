/** Volume and battle options, reachable from the menu and during a match. */
import { IconSchool, IconUser, IconX } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { sfx } from '../audio/audio';
import { CHANGELOG, VERSION } from '../data/changelog';
import { useApp, type Volumes } from '../store/app';
import { SONGS } from '../data/music';
import { NowPlaying } from './Music';
import { Language } from './Language';
import { PadSettings } from './PadSettings';
import { CHANGELOG_ES } from '../lang/changelog.es';
import { spanish, tr } from '../lang';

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
      <div role="dialog" aria-label={tr('Settings')}>
        <header>
          <h2>{tr('Settings')}</h2>
          <button className="icon-btn" onClick={() => openSettings(false)} title={tr('Close')} data-pad-back>
            <IconX />
          </button>
        </header>
        <nav className="pills" role="tablist">
          {(
            [
              ['options', tr('Options')],
              ['pad', tr('Controller')],
              ['updates', tr('Updates')],
            ] as const
          ).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={`pill ${tab === id ? 'on' : ''}`} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
          <small>{tr('Version')}{' '}{VERSION}</small>
        </nav>
        {tab === 'updates' ? (
          <Updates />
        ) : tab === 'pad' ? (
          <PadSettings />
        ) : (
          <>
          {SLIDERS.map(([key, label]) => (
            <label key={key}>
              <span>{tr(label)}</span>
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
              ['danger', tr('Show enemy reach'), danger],
              ['duels', tr('Show battle scenes'), duels],
              ['fancy', tr('High quality graphics'), fancy],
            ] as const
          ).map(([key, label, on]) => (
            <button key={key} className="switch" role="switch" aria-checked={on} onClick={() => toggle(key)}>
              <span>{label}</span>
              <i />
            </button>
          ))}
          <Language />
          <div className="choice" role="radiogroup" aria-label={tr('Frame rate')}>
            <span>{tr('Frame rate')}</span>
            {(
              [
                [false, tr('Max')],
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
                <IconSchool />{' '}{tr('Tutorial')}
              </button>
            )}
            {screen !== 'battle' && (
              <button className="btn small ghost" onClick={() => openAccount(true)}>
                <IconUser /> {player || tr('Create account')}
              </button>
            )}
          </div>
          <a className="quiet" href={spanish() ? 'privacy.es.html' : 'privacy.html'} target="_blank" rel="noopener">
            {tr('Privacy')}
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
            {((spanish() && CHANGELOG_ES[release.version]) || release.notes).map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
