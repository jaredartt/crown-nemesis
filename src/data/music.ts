/**
 * The songs, in the order the arrows walk through them. All CC0, from OpenGameArt; where each one
 * came from is in the README. `gain` evens out how loudly they were recorded.
 */
export interface Song {
  file: string;
  title: string;
  author: string;
  gain: number;
  id?: number; // one added from the Workbench, kept on the server (its file is then a whole address)
}

/** Where a song is fetched from. */
export const urlOf = (file: string) => (file.startsWith('http') ? file : `audio/${file}`);

/** The root of the mean square of a song: what two songs compare by when matching their volume. */
export function loudness(b: { numberOfChannels: number; length: number; getChannelData: (c: number) => Float32Array }) {
  let sum = 0;
  for (let c = 0; c < b.numberOfChannels; c++) for (const v of b.getChannelData(c)) sum += v * v;
  return Math.sqrt(sum / (b.length * b.numberOfChannels));
}

export const SONGS = {
  menu: [
    { file: 'menu.mp3', title: 'The Old Tower Inn', author: 'RandomMind', gain: 1 },
    { file: 'bards.m4a', title: 'The Bard’s Tale', author: 'RandomMind', gain: 0.77 },
    { file: 'minstrel.m4a', title: 'Minstrel Dance', author: 'RandomMind', gain: 0.42 },
    { file: 'market.m4a', title: 'Market Day', author: 'RandomMind', gain: 0.28 },
    { file: 'feast.m4a', title: 'King’s Feast', author: 'RandomMind', gain: 0.52 },
  ],
  battle: [
    { file: 'battle.mp3', title: 'Heartfelt Battle', author: 'request', gain: 1 },
    { file: 'medbattle.m4a', title: 'Medieval Battle', author: 'RandomMind', gain: 0.32 },
    { file: 'themea.m4a', title: 'Battle Theme A', author: 'cynicmusic', gain: 0.26 },
    { file: 'pursuit.m4a', title: 'Determined Pursuit', author: 'Emma_MA', gain: 0.32 },
  ],
  // none of its own yet: until one is added from the Workbench, the menu's music plays on in the shop
  shop: [],
} satisfies Record<string, Song[]> as Record<'menu' | 'battle' | 'shop', Song[]>;

export const PLAYLISTS = ['menu', 'battle', 'shop'] as const;

export type Playlist = keyof typeof SONGS;
