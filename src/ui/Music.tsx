/** What is playing, with arrows to choose: a card that visits the menu, and a row in the settings. */
import { IconChevronLeft, IconChevronRight, IconMusic } from '@tabler/icons-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SONGS, type Playlist } from '../data/music';
import { useApp } from '../store/app';
import { stepSong, useMusic } from '../store/music';
import { tr } from '../lang';

const STAY = 3000; // on screen for this long, then back where it came from
const GAP = 10;
const SLIDE = 550;

export function NowPlaying({ list }: { list: Playlist }) {
  const index = useMusic((s) => s[list]);
  useMusic((s) => s.changed);
  const song = SONGS[list][index] ?? SONGS[list][0];
  return (
    <>
      <button className="step" onClick={() => stepSong(list, -1)} aria-label={tr('Previous song')}>
        <IconChevronLeft />
      </button>
      <div className="song" aria-live="polite">
        <small>
          <IconMusic />{' '}{tr('Now playing')}
        </small>
        <b>{song.title}</b>
        <span>{song.author}</span>
        <p aria-label={tr('Song {n} of {total}', { n: index + 1, total: SONGS[list].length })}>
          {SONGS[list].map((s, i) => (
            <i key={s.file} className={i === index ? 'on' : ''} />
          ))}
        </p>
      </div>
      <button className="step" onClick={() => stepSong(list, 1)} aria-label={tr('Next song')}>
        <IconChevronRight />
      </button>
    </>
  );
}

/** Slides in from the right edge when a menu song starts, and out again. */
export function MusicToast() {
  const announced = useMusic((s) => s.announced);
  const index = useMusic((s) => s.menu);
  const screen = useApp((s) => s.screen);
  const inSettings = useApp((s) => s.settingsOpen);
  const [shown, setShown] = useState(false);
  const [over, setOver] = useState(false);
  const seen = useRef(0);

  useEffect(() => {
    if (announced === seen.current) return;
    seen.current = announced;
    setShown(true);
  }, [announced]);

  // the clock starts again with every song, and waits while the pointer is on the card
  useEffect(() => {
    if (!shown || over) return;
    const timer = setTimeout(() => setShown(false), SLIDE + STAY);
    return () => clearTimeout(timer);
  }, [shown, over, index, announced]);

  // (Settings has its own copy of this)
  const away = screen === 'battle' || screen === 'loading' || inSettings;

  // never on top of the menu's small buttons (offsets, since the card may still be sliding in)
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = box.current;
    if (!card || !shown || away) return;
    const fit = () => {
      card.classList.remove('snug', 'nofit');
      const touches = () =>
        [...document.querySelectorAll('.menu .corner .btn')].some((button) => {
          const b = button.getBoundingClientRect();
          const under = b.right > card.offsetLeft && b.left < card.offsetLeft + card.offsetWidth;
          return under && b.bottom + GAP > card.offsetTop && b.top < card.offsetTop + card.offsetHeight;
        });
      for (const next of ['snug', 'nofit']) if (touches()) card.classList.add(next);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [shown, away, screen, index]);

  return (
    <div
      ref={box}
      className={`now-playing toast ${shown && !away ? 'in' : ''}`}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setOver(true)}
      onPointerLeave={() => setOver(false)}
      aria-hidden={!shown || away}
    >
      <NowPlaying list="menu" />
    </div>
  );
}
