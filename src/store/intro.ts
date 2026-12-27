/** The moment before a match: who you face, then a lap of the table. */
import { create } from 'zustand';
import { sfx } from '../audio/audio';
import type { CardDef } from '../engine/types';
import type { Stage } from '../scene/stage';

export interface Fighter {
  name: string;
  face: CardDef; // the picture they chose
  king: CardDef;
  mmr?: number;
  title?: string;
}

export interface Intro {
  key: number;
  you: Fighter; // the near side of the board
  rival: Fighter;
  leaving: boolean; // the banners are parting
}

/** Milliseconds: the banners hold, then take this long to part while the camera is already moving. */
export const VERSUS_HOLD = 2700;
export const VERSUS_PART = 450;
const FLIGHT = 3800;

export const useIntro = create<{ intro: Intro | null }>(() => ({ intro: null }));

let timers: ReturnType<typeof setTimeout>[] = [];
let finish: (() => void) | null = null;
let shown: Stage | null = null;
let key = 0;

const clear = () => {
  timers.forEach(clearTimeout);
  timers = [];
};

/** Straight to the game: a tap, or the match going away. Whoever was waiting for the intro hears of it. */
export function cancelIntro() {
  clear();
  const done = finish;
  finish = null;
  shown?.endFlyover();
  useIntro.setState({ intro: null });
  done?.();
}

/** Show the two of you, fly round the table, and resolve when the match may begin. */
export function playIntro(stage: Stage, you: Fighter, rival: Fighter): Promise<void> {
  cancelIntro();
  shown = stage;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // the camera waits at the start of its lap behind the banners
  if (!still) stage.flyover(VERSUS_HOLD, FLIGHT);
  useIntro.setState({ intro: { key: ++key, you, rival, leaving: false } });
  return new Promise((resolve) => {
    finish = resolve;
    const at = (ms: number, run: () => void) => timers.push(setTimeout(run, ms));
    sfx('swing');
    at(620, () => sfx('hit'));
    at(VERSUS_HOLD, () => {
      sfx('swing');
      useIntro.setState((s) => ({ intro: s.intro && { ...s.intro, leaving: true } }));
    });
    at(still ? VERSUS_HOLD + VERSUS_PART : VERSUS_HOLD + FLIGHT, cancelIntro);
  });
}
