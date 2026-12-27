/** The line to the game server: signing in, finding a rival, watching. Reconnects by itself. */
import { create } from 'zustand';
import { useApp } from '../store/app';
import { SERVER, online } from './config';
import type { SignInReturn } from './oauth';
import {
  CARDS_VERSION, type Account, type ClientMessage, type Deck, type LiveMatch, type ServerMessage,
} from './protocol';
import type { Listing } from './ladder';
import type { GameConfig } from './settings';

interface NetState {
  connected: boolean;
  me: Account | null;
  searching: boolean;
  since: number; // when this search began
  matches: LiveMatch[];
  notice: string; // the last thing the server complained about
  returned: SignInReturn | null; // back from Google or Discord, and a player name is still needed
  market: Listing[]; // season rewards players have up for sale
}

export const useNet = create<NetState>(() => ({ connected: false, me: null, searching: false, since: 0, matches: [], notice: '', returned: null, market: [] }));
const set = useNet.setState;

type MatchMessage = Extract<ServerMessage, { t: 'start' | 'watching' | 'action' | 'resync' | 'over' | 'chat' }>;
let onMatch: (m: MatchMessage) => void = () => {};
export const listenToMatches = (f: typeof onMatch) => {
  onMatch = f;
};

const KEY = 'crown-nemesis-session';
const token = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
export const hasSession = () => !!token();

let socket: WebSocket | null = null;
let ready = false; // the server has answered our hello
let retry: ReturnType<typeof setTimeout> | undefined;
let waiting: ClientMessage[] = [];
/** What to ask for again after a dropped connection. */
let following: Extract<ClientMessage, { t: 'list' | 'watch' }> | null = null;

export function connect() {
  if (!online || socket) return;
  clearTimeout(retry);
  const ws = new WebSocket(`${SERVER.replace(/^http/, 'ws')}/ws`);
  socket = ws;
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', token: token() } satisfies ClientMessage));
  ws.onmessage = (e) => {
    if (socket !== ws) return;
    const msg = JSON.parse(e.data) as ServerMessage;
    if (msg.t === 'config') useApp.setState({ config: msg.config });
    else if (msg.t === 'market') set({ market: msg.list });
    else if (msg.t === 'welcome') {
      set({ me: msg.me, connected: true });
      useApp.setState({ config: msg.config });
      // the account's picture follows you to any device; a choice made before there was one is kept
      const mine = useApp.getState().avatar;
      if (msg.me?.avatar) useApp.setState({ avatar: msg.me.avatar });
      else if (msg.me && mine) ws.send(JSON.stringify({ t: 'avatar', card: mine } satisfies ClientMessage));
      if (!ready) {
        ready = true;
        if (following && !waiting.some((m) => m.t === following!.t)) waiting.unshift(following);
        for (const m of waiting.splice(0)) ws.send(JSON.stringify(m));
      }
    } else if (msg.t === 'queued') set({ searching: true, since: Date.now(), notice: '' });
    else if (msg.t === 'matches') set({ matches: msg.list });
    else if (msg.t === 'error') set({ notice: msg.message, searching: false });
    else {
      if (msg.t === 'start') set({ searching: false, notice: '' });
      onMatch(msg);
    }
  };
  ws.onclose = () => {
    if (socket !== ws) return;
    socket = null;
    ready = false;
    set((s) => ({ connected: false, searching: false, notice: s.searching ? 'The connection dropped. Search again.' : s.notice }));
    retry = setTimeout(connect, 2500);
  };
}

/** Moves made while offline are dropped on purpose: on reconnecting the server sends the match as it stands. */
export function send(msg: ClientMessage) {
  if (msg.t === 'list' || msg.t === 'watch') following = msg;
  if (msg.t === 'leave') following = null;
  if (socket && ready) return socket.send(JSON.stringify(msg));
  if (msg.t === 'queue' || msg.t === 'list' || msg.t === 'watch' || msg.t === 'avatar' || msg.t === 'buy' || msg.t === 'config' || msg.t === 'market' || msg.t === 'sell' || msg.t === 'take' || msg.t === 'wear') waiting.push(msg);
  connect();
}

function reconnect() {
  const old = socket;
  socket = null;
  ready = false;
  old?.close();
  connect();
}

/** Returns what went wrong, or null. */
export async function signIn(create: boolean, name: string, password: string): Promise<string | null> {
  try {
    const res = await fetch(`${SERVER}/api/${create ? 'register' : 'login'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, password }),
    });
    const data = (await res.json()) as { token?: string; me?: Account; error?: string };
    if (!res.ok || !data.token) return data.error ?? 'Signing in did not work.';
    localStorage.setItem(KEY, data.token);
    set({ me: data.me ?? null, notice: '' });
    if (data.me) useApp.getState().setPlayer(data.me.name);
    reconnect();
    return null;
  } catch {
    return 'The server cannot be reached. Try again in a moment.';
  }
}

/** Finish a Google or Discord sign-in. Returns what went wrong, or null. */
export async function finishSignIn(returned: SignInReturn, name?: string): Promise<string | null> {
  try {
    const res = await fetch(`${SERVER}/api/oauth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: returned.provider, token: returned.token, nonce: returned.nonce, name, session: returned.link ? token() : undefined }),
    });
    const data = (await res.json()) as { token?: string; me?: Account; needName?: boolean; error?: string };
    if (data.needName) {
      set({ returned });
      return null;
    }
    if (!res.ok || !data.token) {
      // a taken or badly formed name can be typed again; anything else starts over
      if (!name) set({ returned: null, notice: data.error ?? 'Signing in did not work.' });
      return data.error ?? 'Signing in did not work.';
    }
    localStorage.setItem(KEY, data.token);
    set({ me: data.me ?? null, notice: '', returned: null });
    if (data.me) useApp.getState().setPlayer(data.me.name);
    reconnect();
    return null;
  } catch {
    set({ returned: null, notice: 'The server cannot be reached. Try again in a moment.' });
    return 'The server cannot be reached. Try again in a moment.';
  }
}

export function signOut() {
  localStorage.removeItem(KEY);
  set({ me: null, searching: false });
  reconnect();
}

/** The admin's change to the board or the season: kept here at once, and sent to everyone. */
export function saveConfig(config: GameConfig) {
  useApp.setState({ config });
  if (online && hasSession()) send({ t: 'config', config });
}

/** Choose your profile picture, here and, when signed in, on your account. */
export function chooseAvatar(card: string) {
  useApp.getState().setAvatar(card);
  if (online && hasSession()) send({ t: 'avatar', card });
}

export const findMatch = (deck: Deck) => {
  set({ notice: '' });
  send({ t: 'queue', deck: { kingId: deck.kingId, cards: deck.cards, back: deck.back }, version: CARDS_VERSION });
};

export function stopSearching() {
  waiting = waiting.filter((m) => m.t !== 'queue');
  send({ t: 'unqueue' });
  set({ searching: false });
}
