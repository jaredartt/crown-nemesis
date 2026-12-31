/** The line to the game server: signing in, finding a rival, watching. Reconnects by itself. */
import { syncCards } from './cards';
import { create } from 'zustand';
import { useApp } from '../store/app';
import { SERVER, online } from './config';
import { forgetArrival } from './arrival';
import type { SignInReturn } from './oauth';
import {
  CARDS_VERSION, type Account, type ClientMessage, type Deck, type LiveMatch, type ServerMessage,
} from './protocol';
import type { Listing } from './ladder';
import type { GameConfig } from './settings';
import type { PlayerCard, Profile, Relation, Replay, Social, Standing } from './social';

interface NetState {
  connected: boolean;
  me: Account | null;
  searching: boolean;
  since: number; // when this search began
  link: string; // the ID an informal search will give its match
  posted: boolean; // and whether its link went to Discord
  invite: { match: string; name: string } | null; // somebody waiting on the link you opened
  matches: LiveMatch[];
  notice: string; // the last thing the server complained about
  returned: SignInReturn | null; // back from Google or Discord, and a player name is still needed
  market: Listing[]; // season rewards players have up for sale
  social: Social | null; // friends, requests and challenges
  ladder: Standing[] | null; // the leaderboard, as last sent
  found: { q: string; list: (PlayerCard & { relation: Relation })[] } | null; // the last search
  profile: Profile | null; // the last player looked at
  viewing: string; // whose profile window is up
  viewingFace: string; // the card a computer opponent wears, having no profile to ask for
  back: string; // whose window to reopen after watching one of their matches
  edited: string | null; // what came of saving your profile: empty when it worked, null while waiting
  said: string; // something about friends or challenges worth showing for a moment
}

const NOBODY = { social: null, found: null, profile: null, viewing: '', viewingFace: '', back: '', edited: null };

export const useNet = create<NetState>(() => ({ connected: false, me: null, searching: false, since: 0, link: '', posted: false, invite: null, matches: [], notice: '', returned: null, market: [], ladder: null, said: '', ...NOBODY }));
const set = useNet.setState;

type MatchMessage = Extract<ServerMessage, { t: 'start' | 'watching' | 'action' | 'resync' | 'over' | 'chat' | 'look' | 'rematch' | 'draw' }>;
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

const arrived = () => {
  set({ invite: null });
  forgetArrival();
};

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
    else if (msg.t === 'cards') void syncCards();
    else if (msg.t === 'market') set({ market: msg.list });
    else if (msg.t === 'welcome') {
      set({ me: msg.me, connected: true });
      useApp.setState({ config: msg.config });
      // the account's picture follows you to any device; a choice made before there was one is kept
      const mine = useApp.getState().avatar;
      if (msg.me?.avatar) useApp.setState({ avatar: msg.me.avatar });
      else if (msg.me && mine) ws.send(JSON.stringify({ t: 'avatar', card: mine } satisfies ClientMessage));
      // and so does the name, if it was changed somewhere else
      const player = useApp.getState().player;
      if (msg.me && player && player !== msg.me.name) useApp.setState({ player: msg.me.name });
      if (!ready) {
        ready = true;
        if (following && !waiting.some((m) => m.t === following!.t)) waiting.unshift(following);
        for (const m of waiting.splice(0)) ws.send(JSON.stringify(m));
      }
    } else if (msg.t === 'queued') set({ searching: true, since: Date.now(), notice: '', link: msg.invite ?? '', posted: !!msg.posted });
    else if (msg.t === 'matches') set({ matches: msg.list });
    else if (msg.t === 'invite') {
      set({ invite: { match: msg.match, name: msg.name } });
      useApp.getState().go('informal');
    } else if (msg.t === 'error') {
      // a link that leads nowhere has to say so wherever you are
      if (msg.code === 'gone') {
        arrived();
        set({ said: msg.message });
      }
      set({ notice: msg.message, searching: false });
    }
    else if (msg.t === 'social') set({ social: msg });
    else if (msg.t === 'ladder') set({ ladder: msg.list });
    else if (msg.t === 'found') set({ found: { q: msg.q, list: msg.list } });
    else if (msg.t === 'profile') set({ profile: msg.profile });
    else if (msg.t === 'notice') set({ said: msg.message });
    else if (msg.t === 'edited') set({ edited: msg.error });
    else {
      if (msg.t === 'start') set({ searching: false, notice: '' });
      if (msg.t === 'start' || msg.t === 'watching') arrived();
      if (msg.t === 'watching') following = { t: 'watch', match: msg.match };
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
  if (msg.t === 'social' || msg.t === 'ladder' || msg.t === 'profile' || msg.t === 'find' || msg.t === 'queue' || msg.t === 'open' || msg.t === 'list' || msg.t === 'watch' || msg.t === 'avatar' || msg.t === 'edit' || msg.t === 'buy' || msg.t === 'config' || msg.t === 'market' || msg.t === 'sell' || msg.t === 'take' || msg.t === 'wear') waiting.push(msg);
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
    set({ me: data.me ?? null, notice: '', ...NOBODY });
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
  set({ me: null, searching: false, ...NOBODY });
  reconnect();
}

// going back to the menu leaves a link you have not taken up
useApp.subscribe((now, before) => now.screen === 'menu' && before.screen !== 'menu' && before.screen !== 'loading' && useNet.getState().invite && arrived());

/** Show somebody's profile over whatever is on screen. A computer opponent has a name and a face only. */
export function openPlayer(name: string, face = '') {
  set({ viewing: name, viewingFace: face, profile: null });
}
export const closePlayer = () => set({ viewing: '', viewingFace: '' });
// it never follows you to another screen
useApp.subscribe((now, before) => now.screen !== before.screen && useNet.getState().viewing && closePlayer());

/** Your name and bio, as others see them. The answer comes back as `edited`. */
export function saveProfile(name: string, bio: string) {
  set({ edited: null });
  send({ t: 'edit', name, bio });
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

export const findMatch = (deck: Deck, casual = false) => {
  set({ notice: '' });
  send({ t: 'queue', deck: { kingId: deck.kingId, cards: deck.cards, back: deck.back }, version: CARDS_VERSION, casual });
};

const sent = (deck: Deck): Deck => ({ kingId: deck.kingId, cards: deck.cards, back: deck.back });

/** Take up a match link: with a deck you can take the seat waiting on it, without one you can only look. */
export const openInvite = (match: string, deck?: Deck) => send({ t: 'open', match, deck: deck && sent(deck), version: CARDS_VERSION });

export const challenge = (name: string, deck: Deck) => send({ t: 'challenge', name, deck: sent(deck), version: CARDS_VERSION });
export const acceptChallenge = (name: string, deck: Deck) => send({ t: 'accept', name, deck: sent(deck), version: CARDS_VERSION });
export const askRematch = (match: string, deck: Deck) => send({ t: 'rematch', match, deck: sent(deck), version: CARDS_VERSION });

/** Stop waiting on a friend: you have gone to do something else. */
export function unchallenge() {
  if (useNet.getState().social?.challenging) send({ t: 'unchallenge' });
}

/** A recorded match, downloaded whole. Null when it is no longer kept or the server is out of reach. */
export async function fetchReplay(id: string): Promise<Replay | null> {
  try {
    const res = await fetch(`${SERVER}/api/replay?id=${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    const replay = (await res.json()) as Replay;
    return replay.v === 1 ? replay : null;
  } catch {
    return null;
  }
}

export function stopSearching() {
  waiting = waiting.filter((m) => m.t !== 'queue');
  send({ t: 'unqueue' });
  set({ searching: false });
}
