/**
 * Which song each playlist is on. A visit starts on a random one, never the one it started on last time.
 * Except the menu's first two visits: they open with the same welcoming song, so that it is the one a
 * player knows the game by.
 */
import { create } from 'zustand';
import { SONGS, type Playlist } from '../data/music';

const WELCOME = 'feast.m4a';
const WELCOMED = 2; // visits that open with it

/** Whether this is one of the first visits, counting it. */
function newcomer() {
  try {
    const visits = Number(localStorage.getItem('cn-visits') ?? 0) + 1;
    localStorage.setItem('cn-visits', String(visits));
    return visits <= WELCOMED;
  } catch {
    return true; // private browsing: every visit is a first one
  }
}

function first(list: Playlist) {
  const count = SONGS[list].length;
  let last = -1;
  try {
    last = Number(localStorage.getItem(`cn-song-${list}`) ?? -1);
  } catch {
    /* private browsing: any song will do */
  }
  let pick = Math.floor(Math.random() * count);
  if (pick === last && count > 1) pick = (pick + 1 + Math.floor(Math.random() * (count - 1))) % count;
  if (list === 'menu' && newcomer()) pick = SONGS.menu.findIndex((s) => s.file === WELCOME);
  remember(list, pick);
  return pick;
}

function remember(list: Playlist, index: number) {
  try {
    localStorage.setItem(`cn-song-${list}`, String(index));
  } catch {
    /* as above */
  }
}

export const useMusic = create(() => ({
  menu: first('menu'),
  battle: first('battle'),
  shop: 0,
  /** Goes up each time the menu's "now playing" should show itself. */
  announced: 0,
  /** Goes up when songs arrive from the server or leave it. */
  changed: 0,
}));

export const songOf = (list: Playlist) => SONGS[list][useMusic.getState()[list]] ?? SONGS[list][0];

export function announce() {
  useMusic.setState((s) => ({ announced: s.announced + 1 }));
}

/** One step left or right along the list. */
export function stepSong(list: Playlist, step: 1 | -1) {
  const count = SONGS[list].length;
  if (!count) return;
  const index = (useMusic.getState()[list] + step + count) % count;
  remember(list, index);
  useMusic.setState({ [list]: index });
}
