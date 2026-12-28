/** What is playing, with arrows to choose: a card that visits the menu, and a window in a match. */
import { IconChevronLeft, IconChevronRight, IconMusic, IconX } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { SONGS, type Playlist } from '../data/music';
import { useApp } from '../store/app';
import { stepSong, useMusic } from '../store/music';

const STAY = 3000; // on screen for this long, then back where it came from
const SLIDE = 550;

function NowPlaying({ list }: { list: Playlist }) {
  const index = useMusic((s) => s[list]);
  const song = SONGS[list][index];
  return (
    <>
      <button className="step" onClick={() => stepSong(list, -1)} aria-label="Previous song">
        <IconChevronLeft />
      </button>
      <div className="song" aria-live="polite">
        <small>
          <IconMusic /> Now playing
        </small>
        <b>{song.title}</b>
        <span>{song.author}</span>
        <p aria-label={`Song ${index + 1} of ${SONGS[list].length}`}>
          {SONGS[list].map((s, i) => (
            <i key={s.file} className={i === index ? 'on' : ''} />
          ))}
        </p>
      </div>
      <button className="step" onClick={() => stepSong(list, 1)} aria-label="Next song">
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

  const away = screen === 'battle' || screen === 'loading';
  return (
    <div
      className={`now-playing toast ${shown && !away ? 'in' : ''}`}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setOver(true)}
      onPointerLeave={() => setOver(false)}
      aria-hidden={!shown || away}
    >
      <NowPlaying list="menu" />
    </div>
  );
}

/** The same, asked for during a match: a window in the middle. */
export function MusicWindow({ close }: { close: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') stepSong('battle', -1);
      if (e.key === 'ArrowRight') stepSong('battle', 1);
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [close]);
  return (
    <div className="music-window" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="now-playing" role="dialog" aria-label="Music">
        <NowPlaying list="battle" />
        <button className="shut" onClick={close} title="Close">
          <IconX />
        </button>
      </div>
    </div>
  );
}
