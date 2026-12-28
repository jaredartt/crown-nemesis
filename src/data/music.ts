/**
 * The songs, in the order the arrows walk through them. All CC0, from OpenGameArt; where each one
 * came from is in the README. `gain` evens out how loudly they were recorded.
 */
export interface Song {
  file: string;
  title: string;
  author: string;
  gain: number;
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
    { file: 'knight.m4a', title: 'A Knight’s Challenge', author: 'Umplix', gain: 0.35 },
    { file: 'pursuit.m4a', title: 'Determined Pursuit', author: 'Emma_MA', gain: 0.32 },
  ],
} satisfies Record<string, Song[]>;

export type Playlist = keyof typeof SONGS;
