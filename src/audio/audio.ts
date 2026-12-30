/**
 * Music and sound effects, played with Web Audio. Browsers stay silent until the first tap,
 * so everything is set up then.
 */
import { PLAYLISTS, SONGS, urlOf, type Playlist } from '../data/music';
import { useApp } from '../store/app';
import { announce, songOf, stepSong, useMusic } from '../store/music';

export type Sfx =
  | 'click' | 'back' | 'select' | 'draw' | 'swap' | 'summon' | 'step' | 'swing' | 'hit' | 'defend'
  | 'magic' | 'heal' | 'status' | 'coins' | 'death' | 'turn' | 'tick' | 'win' | 'lose';

/** How loud each effect is next to the others. */
const LEVEL: Record<Sfx, number> = {
  click: 0.45, back: 0.5, select: 0.5, draw: 0.8, swap: 0.8, summon: 1, step: 0.55, swing: 0.7, hit: 1, defend: 0.8,
  magic: 0.55, heal: 0.55, status: 0.5, coins: 0.6, death: 0.9, turn: 0.45, tick: 0.6, win: 0.95, lose: 0.95,
};

type Track = Playlist | 'victory' | 'defeat' | 'training';
const TRACKS: Track[] = [...PLAYLISTS, 'victory', 'defeat', 'training'];
/** The training battle always sounds the same, whatever the battle list is on. */
const TRAINING = { file: 'sauropod.mp3', gain: 0.62 };
let training = false;
export function setTraining(on: boolean) {
  if (on === training) return;
  training = on;
  mix();
}
const isList = (track: Track): track is Playlist => (PLAYLISTS as readonly Track[]).includes(track);
const MUSIC_LEVEL = 0.55; // music sits under the effects even with both sliders full
/** A song of a list swells in, and dies away before the next begins, in seconds. */
const SWELL = 2;
const DIE_AWAY = 5;
/** The menu and the shop remember where their song was left, and go on from there next time. */
const resumes = (track: Track) => track === 'menu' || track === 'shop';
const left = new Map<Track, { file: string; at: number }>();
/** What each playing song is, and when its beginning would have been, to tell how far it has got. */
const playing = new Map<Track, { file: string; since: number; end: number }>();

let ac: AudioContext | null = null;
let effects: GainNode;
/** Each playing track has a volume of its own, so one can fade out under the next, even under itself. */
const music = {} as Record<Track, { source: AudioBufferSourceNode | null; gain: GainNode | null; wanted: boolean; level: number }>;
let ending: 'victory' | 'defeat' | null = null;
let hushed = false; // the goodbye screen: nothing wakes the sound
/** How long the sound of winning or losing has the air before its music comes in. */
const STING_MS = 1500;
let ringing: ReturnType<typeof setTimeout> | undefined;
const buffers = new Map<string, Promise<AudioBuffer | null>>();

function buffer(path: string) {
  let found = buffers.get(path);
  if (!found) {
    const load = () =>
      fetch(path)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.statusText))))
        .then((data) => ac!.decodeAudioData(data));
    found = load()
      .catch(() => new Promise((done) => setTimeout(done, 1500)).then(load)) // hosts hiccup: try once more
      .catch(() => null); // a missing sound should never stop the game
    buffers.set(path, found);
  }
  return found;
}

/** MP3 pads both ends with silence; loop between the first and last audible samples. */
function loopPoints(b: AudioBuffer): [number, number] {
  const data = b.getChannelData(0);
  const limit = Math.min(data.length >> 2, b.sampleRate / 4);
  let start = 0;
  let end = data.length - 1;
  while (start < limit && Math.abs(data[start]) < 0.002) start++;
  while (data.length - end < limit && Math.abs(data[end]) < 0.002) end--;
  return [start / b.sampleRate, end / b.sampleRate];
}

export function sfx(name: Sfx) {
  if (!ac || ac.state !== 'running') return;
  void buffer(`audio/sfx/${name}.mp3`).then((b) => {
    if (!b || !ac) return;
    const source = ac.createBufferSource();
    source.buffer = b;
    source.playbackRate.value = name === 'step' || name === 'hit' ? 0.92 + Math.random() * 0.16 : 1;
    const gain = ac.createGain();
    gain.gain.value = LEVEL[name];
    source.connect(gain).connect(effects);
    source.start();
  });
}

/** All sound off, and on again. */
export function hush(on: boolean) {
  hushed = on;
  void (on ? ac?.suspend() : ac?.resume());
}

/** The menu, the battle and the shop each have a list to choose from; the two endings have one song each. */
const fileOf = (track: Track) => urlOf(isList(track) ? (songOf(track)?.file ?? '') : track === 'training' ? TRAINING.file : `${track}.mp3`);

function play(track: Track) {
  const slot = music[track];
  const file = fileOf(track);
  void buffer(file).then((b) => {
    // the arrows may have moved on while this one was still arriving
    if (!b || !ac || !slot.wanted || slot.source || file !== fileOf(track)) return;
    const source = ac.createBufferSource();
    source.buffer = b;
    [source.loopStart, source.loopEnd] = loopPoints(b);
    const listed = isList(track);
    // the fades at a song's two ends have a knob of their own, apart from the volume
    const edge = ac.createGain();
    // a list is gone through one song after the other; an ending repeats
    if (isList(track))
      source.onended = () => {
        if (slot.source !== source) return;
        playing.delete(track);
        if (SONGS[track].length > 1) return stepSong(track, 1);
        slot.source = slot.gain = null; // the only song of its list starts over
        mix();
      };
    else source.loop = true;
    const gain = ac.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(slot.level, ac.currentTime, ease(track));
    source.connect(edge).connect(gain).connect(ac.destination);
    // back to where it was left, unless that was as good as over
    const kept = left.get(track);
    const from = kept && kept.file === file && kept.at < source.loopEnd - DIE_AWAY - SWELL ? kept.at : source.loopStart;
    source.start(0, from);
    if (listed) {
      const now = ac.currentTime;
      const end = now + (source.loopEnd - from);
      edge.gain.setValueAtTime(0, now);
      edge.gain.linearRampToValueAtTime(1, now + SWELL);
      edge.gain.setValueAtTime(1, Math.max(now + SWELL, end - DIE_AWAY));
      edge.gain.linearRampToValueAtTime(0, end);
      source.stop(end);
      playing.set(track, { file, since: now - from, end: source.loopEnd });
    }
    slot.source = source;
    slot.gain = gain;
    if (track === 'menu' && from === source.loopStart) announce(); // a song only introduces itself once
  });
}

/** Fades a track's song out and forgets it, so that whatever is chosen next can start. */
function drop(track: Track, slow: number) {
  const slot = music[track];
  const was = playing.get(track);
  if (slot.source && was && resumes(track)) left.set(track, { file: was.file, at: Math.min(was.end, ac!.currentTime - was.since) });
  playing.delete(track);
  slot.gain?.gain.setTargetAtTime(0, ac!.currentTime, slow);
  slot.source?.stop(ac!.currentTime + slow * 4.5); // once it has faded
  slot.source = null;
  slot.gain = null;
}

/** How gently a track comes and goes, in seconds. */
const ease = (track: Track) => (track === 'victory' || track === 'defeat' ? 0.9 : resumes(track) ? 0.55 : 0.35);

/** The king has fallen, or a new board is up: the battle music stops, the sound of winning or losing rings
 *  out, and then the music for it. */
export function setEnding(next: typeof ending) {
  if (next === ending) return;
  ending = next;
  clearTimeout(ringing);
  ringing = undefined;
  if (next) {
    sfx(next === 'victory' ? 'win' : 'lose');
    ringing = setTimeout(() => {
      ringing = undefined;
      mix();
    }, STING_MS);
  }
  mix();
}

/** Bring volumes and the current track in line with the screen and the sliders. `quick` is for a slider
 *  being dragged: still smooth, but it keeps up with the finger. */
function mix(quick = false) {
  if (!ac) return;
  const { screen, volumes } = useApp.getState();
  const current: Track | null = screen === 'battle' ? (ending ? (ringing ? null : ending) : training ? 'training' : 'battle') : screen === 'shop' && SONGS.shop.length ? 'shop' : 'menu';
  const curve = (v: number) => v * v; // ears hear loudness roughly this way
  effects.gain.value = curve(volumes.sfx);
  // the two endings are fetched as a match begins, so there is no wait when the king falls
  if (screen === 'battle') for (const name of ['victory', 'defeat', 'sfx/win', 'sfx/lose']) void buffer(`audio/${name}.mp3`);
  for (const track of TRACKS) {
    const slot = music[track];
    const wanted = track === current && screen !== 'loading';
    const own = isList(track) ? (songOf(track)?.gain ?? 1) : track === 'training' ? TRAINING.gain : 1;
    slot.level = wanted ? curve(resumes(track) ? volumes.menu : volumes.battle) * MUSIC_LEVEL * own : 0;
    // an ending takes its time coming in, and the battle its time going out
    const slow = quick && slot.source ? 0.05 : !!ending && screen === 'battle' ? 0.9 : ease(track);
    slot.gain?.gain.setTargetAtTime(slot.level, ac.currentTime, slow);
    if (wanted) {
      slot.wanted = true;
      if (!slot.source) play(track);
    } else if (slot.wanted) {
      slot.wanted = false;
      drop(track, slow);
    }
  }
}

export function initAudio() {
  const unlock = () => {
    if (!ac) {
      ac = new AudioContext();
      effects = ac.createGain();
      effects.connect(ac.destination);
      for (const track of TRACKS) music[track] = { source: null, gain: null, wanted: false, level: 0 };
      for (const name of Object.keys(LEVEL)) void buffer(`audio/sfx/${name}.mp3`);
    }
    if (hushed) return;
    if (ac.state === 'running') mix();
    else void ac.resume().then(() => mix());
  };
  for (const type of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(type, unlock, { capture: true });
  // some browsers let a page you have used before (say, coming back from signing in) play at once
  unlock();
  useApp.subscribe((now, before) => {
    if (now.screen !== before.screen || now.volumes !== before.volumes) mix(now.screen === before.screen);
  });
  document.addEventListener('visibilitychange', () => void (document.hidden || hushed ? ac?.suspend() : ac?.resume()));
  // the arrows were pressed: the old song goes, the chosen one comes
  useMusic.subscribe((now, before) => {
    // songs came from the server or left it: the shop may have just got, or lost, its own music
    if (now.changed !== before.changed) mix();
    for (const list of PLAYLISTS) {
      if (now[list] === before[list] || !ac) continue;
      const old = SONGS[list][before[list]];
      if (old) buffers.delete(urlOf(old.file)); // a whole song is a lot to keep
      drop(list, 0.2);
      left.delete(list); // a song picked anew starts at its beginning
      mix();
    }
  });
  // every button answers a press; cards in hand have their own sound
  document.addEventListener(
    'click',
    (e) => {
      const button = (e.target as Element).closest?.('button:not(:disabled)');
      if (button) sfx(button.classList.contains('slot') ? 'select' : 'click');
    },
    true,
  );
  if (import.meta.env.DEV)
    Object.assign(window, {
      cnAudio: () => ({
        state: ac?.state ?? 'not started',
        loaded: buffers.size,
        at: Object.fromEntries([...playing].map(([k, p]) => [k, +(ac!.currentTime - p.since).toFixed(1)])),
        music: ac ? Object.fromEntries(Object.entries(music).map(([k, m]) => [k, { playing: !!m.source, level: +(m.gain?.gain.value ?? 0).toFixed(3) }])) : null,
      }),
    });
}
