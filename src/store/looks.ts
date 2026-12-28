/** Where each player is pointing, shown to the other and to whoever is watching. It goes once a second, as
 *  the path the pointer took with its timing, so the server hears little and it still moves as it was moved. */
import { LOOK_MAX, type Look } from '../net/protocol';

const EVERY_MS = 1000;

let trail: Look[] = [];
let began = 0;
let last: Look['tile'] = null;
let due: ReturnType<typeof setTimeout> | undefined;
const showing: ReturnType<typeof setTimeout>[][] = [[], []];

/** You are pointing somewhere new. */
export function noteLook(tile: Look['tile'], send: (trail: Look[]) => void) {
  if (tile?.join() === last?.join()) return;
  last = tile;
  if (!due) {
    began = performance.now();
    due = setTimeout(() => {
      due = undefined;
      send(trail);
      trail = [];
    }, EVERY_MS);
  }
  trail = [...trail, { at: Math.round(performance.now() - began), tile }].slice(-LOOK_MAX);
}

/** Go over somebody else's last second, as they did. */
export function playLook(side: 0 | 1, path: Look[], show: (tile: Look['tile']) => void) {
  showing[side].forEach(clearTimeout);
  showing[side] = path.map((l) => setTimeout(() => show(l.tile), l.at));
}

/** The match is over or left: nothing more is said or shown. */
export function forgetLooks() {
  clearTimeout(due);
  due = undefined;
  trail = [];
  last = null;
  showing.flat().forEach(clearTimeout);
}
