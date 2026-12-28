/**
 * Music and sound effects, played with Web Audio. Browsers stay silent until the first tap,
 * so everything is set up then.
 */
import { useApp } from '../store/app';

export type Sfx =
  | 'click' | 'back' | 'select' | 'draw' | 'swap' | 'summon' | 'step' | 'swing' | 'hit' | 'defend'
  | 'magic' | 'heal' | 'status' | 'coins' | 'death' | 'turn' | 'tick' | 'win' | 'lose';

/** How loud each effect is next to the others. */
const LEVEL: Record<Sfx, number> = {
  click: 0.45, back: 0.5, select: 0.5, draw: 0.8, swap: 0.8, summon: 1, step: 0.55, swing: 0.7, hit: 1, defend: 0.8,
  magic: 0.55, heal: 0.55, status: 0.5, coins: 0.6, death: 0.9, turn: 0.45, tick: 0.6, win: 0.8, lose: 0.6,
};

type Track = 'menu' | 'battle';
const MUSIC_LEVEL = 0.55; // music sits under the effects even with both sliders full

let ac: AudioContext | null = null;
let effects: GainNode;
const music = {} as Record<Track, { gain: GainNode; source: AudioBufferSourceNode | null; wanted: boolean }>;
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

function play(track: Track) {
  const slot = music[track];
  void buffer(`audio/${track}.mp3`).then((b) => {
    if (!b || !ac || !slot.wanted || slot.source) return;
    const source = ac.createBufferSource();
    source.buffer = b;
    source.loop = true;
    [source.loopStart, source.loopEnd] = loopPoints(b);
    source.connect(slot.gain);
    source.start(0, source.loopStart);
    slot.source = source;
  });
}

/** Bring volumes and the current track in line with the screen and the sliders. */
function mix() {
  if (!ac) return;
  const { screen, volumes } = useApp.getState();
  const current: Track = screen === 'battle' ? 'battle' : 'menu';
  const curve = (v: number) => v * v; // ears hear loudness roughly this way
  effects.gain.value = curve(volumes.sfx);
  for (const track of ['menu', 'battle'] as Track[]) {
    const slot = music[track];
    const wanted = track === current && screen !== 'loading';
    const level = wanted ? curve(track === 'menu' ? volumes.menu : volumes.battle) * MUSIC_LEVEL : 0;
    slot.gain.gain.setTargetAtTime(level, ac.currentTime, 0.35);
    if (wanted) {
      slot.wanted = true;
      if (!slot.source) play(track);
    } else if (slot.wanted) {
      slot.wanted = false;
      slot.source?.stop(ac.currentTime + 1.6); // once it has faded
      slot.source = null;
    }
  }
}

export function initAudio() {
  const unlock = () => {
    if (!ac) {
      ac = new AudioContext();
      effects = ac.createGain();
      effects.connect(ac.destination);
      for (const track of ['menu', 'battle'] as Track[]) {
        const gain = ac.createGain();
        gain.gain.value = 0;
        gain.connect(ac.destination);
        music[track] = { gain, source: null, wanted: false };
      }
      for (const name of Object.keys(LEVEL)) void buffer(`audio/sfx/${name}.mp3`);
    }
    if (ac.state === 'running') mix();
    else void ac.resume().then(mix);
  };
  for (const type of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(type, unlock, { capture: true });
  // some browsers let a page you have used before (say, coming back from signing in) play at once
  unlock();
  useApp.subscribe((now, before) => {
    if (now.screen !== before.screen || now.volumes !== before.volumes) mix();
  });
  document.addEventListener('visibilitychange', () => void (document.hidden ? ac?.suspend() : ac?.resume()));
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
        music: ac ? Object.fromEntries(Object.entries(music).map(([k, m]) => [k, { playing: !!m.source, level: +m.gain.gain.value.toFixed(3) }])) : null,
      }),
    });
}
