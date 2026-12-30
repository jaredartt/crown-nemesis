/** The songs the owner added from the Workbench, which live on the game server. */
import { PLAYLISTS, SONGS, type Playlist, type Song } from '../data/music';
import { useMusic } from '../store/music';
import { SERVER, online } from './config';

interface Added {
  id: number;
  list: Playlist;
  title: string;
  author: string;
  licence: string;
  gain: number;
}

const session = () => {
  try {
    return localStorage.getItem('crown-nemesis-session') ?? '';
  } catch {
    return '';
  }
};

/** Put the server's songs after the built-in ones, in every list. A failure just leaves the built-in ones. */
export async function loadSongs() {
  if (!online) return;
  try {
    const res = await fetch(`${SERVER}/songs`);
    if (!res.ok) return;
    const added = (await res.json()) as Added[];
    for (const list of PLAYLISTS) {
      const theirs: Song[] = added
        .filter((s) => s.list === list)
        .map((s) => ({ id: s.id, file: `${SERVER}/song?id=${s.id}`, title: s.title, author: `${s.author} · ${s.licence}`, gain: s.gain }));
      SONGS[list].splice(0, SONGS[list].length, ...SONGS[list].filter((s) => s.id === undefined), ...theirs);
    }
    useMusic.setState((s) => ({ changed: s.changed + 1, menu: s.menu < SONGS.menu.length ? s.menu : 0, battle: s.battle < SONGS.battle.length ? s.battle : 0, shop: s.shop < SONGS.shop.length ? s.shop : 0 }));
  } catch {
    /* offline: the built-in songs will do */
  }
}

async function ask(query: string, init: RequestInit): Promise<string | null> {
  if (!session()) return 'Sign in as jaredartt first.';
  try {
    const res = await fetch(`${SERVER}/api/song?${query}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${session()}` } });
    if (!res.ok) return ((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'The server did not take it.';
    await loadSongs();
    return null;
  } catch {
    return 'The server cannot be reached. Try again in a moment.';
  }
}

/** Both return what went wrong, or null. */
export const addSong = ({ gain, ...about }: Omit<Added, 'id'>, file: File, data: ArrayBuffer) =>
  ask(new URLSearchParams({ ...about, gain: gain.toFixed(3) }).toString(), {
    method: 'POST',
    headers: { 'Content-Type': /\.m4a$/i.test(file.name) ? 'audio/mp4' : 'audio/mpeg' },
    body: data,
  });
export const removeSong = (id: number) => ask(`id=${id}`, { method: 'DELETE' });
