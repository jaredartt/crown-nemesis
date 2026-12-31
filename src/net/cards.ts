/**
 * Keeps the Workbench the same for everyone: what the owner changes is sent to the server, and every
 * player's game takes what the server has, at the start and on coming back to the menus.
 */
import { create } from 'zustand';
import { isAdmin, useApp } from '../store/app';
import { DATA_VERSION } from '../store/migrate';
import { SERVER, online } from './config';
import { changes, current, type Custom } from './custom';

export type Shared = 'idle' | 'saving' | 'saved' | 'signin' | 'failed';
export const useShared = create<{ state: Shared }>(() => ({ state: 'idle' }));

const DIRTY = 'cn-cards-dirty'; // changes made here that the server has not taken yet
const SEEN = 'cn-cards-seen'; // this device has had the shared cards at least once

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* private browsing: it lasts the visit */
  }
};

let applying = false;
let edited = 0; // counts local changes, so an answer never undoes one made while it was on its way
let due: ReturnType<typeof setTimeout> | undefined;
let sending = false;

const mine = () => {
  const { edits, rules, lines } = useApp.getState();
  return changes(DATA_VERSION, edits, rules, lines);
};
const anything = (c: Custom) => Object.keys(c.cards).length + Object.keys(c.rules).length + Object.keys(c.lines ?? {}).length > 0;

function take(custom: Custom) {
  applying = true;
  useApp.setState(current(custom));
  applying = false;
  write(SEEN, '1');
}

const later = (ms: number) => {
  clearTimeout(due);
  due = setTimeout(() => void send(), ms);
};

async function send() {
  if (sending) return later(1000);
  const session = read('crown-nemesis-session');
  if (!session) return useShared.setState({ state: 'signin' });
  sending = true;
  const at = edited;
  useShared.setState({ state: 'saving' });
  try {
    const res = await fetch(`${SERVER}/api/cards`, { method: 'POST', headers: { Authorization: `Bearer ${session}`, 'Content-Type': 'application/json' }, body: JSON.stringify(mine()) });
    if (res.status === 403) useShared.setState({ state: 'signin' });
    else if (!res.ok) throw new Error();
    else {
      const kept = (await res.json()) as Custom;
      if (at === edited) {
        write(DIRTY, '');
        take(kept);
        useShared.setState({ state: 'saved' });
      }
    }
  } catch {
    useShared.setState({ state: 'failed' });
    later(30_000);
  }
  sending = false;
}

/** Take what everyone has, or send what has not gone yet. Never during a match. */
export async function syncCards() {
  const app = useApp.getState();
  if (!online || app.screen === 'battle') return;
  const admin = isAdmin(app.player);
  if (admin && read(DIRTY)) return send();
  const at = edited;
  try {
    const res = await fetch(`${SERVER}/cards`, { cache: 'no-store' });
    if (!res.ok) return;
    const shared = (await res.json()) as Custom | null;
    if (at !== edited || useApp.getState().screen === 'battle') return;
    // nothing shared yet: the owner's changes so far are the first
    if (!shared) return admin && anything(mine()) ? send() : undefined;
    // whatever this device had of its own before sharing began is put by, not lost
    if (admin && !read(SEEN) && anything(mine())) write('cn-cards-backup', JSON.stringify(mine()));
    take(shared);
  } catch {
    /* offline: what was here last time will do */
  }
}

export function startCardSync() {
  useApp.subscribe((now, before) => {
    if (!applying && isAdmin(now.player) && (now.edits !== before.edits || now.rules !== before.rules || now.lines !== before.lines)) {
      edited++;
      write(DIRTY, '1');
      useShared.setState({ state: 'saving' });
      later(1500);
    }
    if (now.screen !== before.screen && ['menu', 'workshop', 'decks'].includes(now.screen)) void syncCards();
    if (now.player !== before.player) void syncCards();
  });
  document.addEventListener('visibilitychange', () => !document.hidden && void syncCards());
  void syncCards();
}
