/**
 * The Crown Nemesis server: player accounts, ranked matchmaking and spectating. One Durable Object holds
 * it all, which is plenty for a small game. The rules engine is the same code the browser runs, so the
 * server checks every move and decides who won.
 */
import { DurableObject } from 'cloudflare:workers';
import { apply, newGame } from '../../src/engine/game';
import type { Action, GameState, Side } from '../../src/engine/types';
import { identify, type ProviderIds } from './signin';
import {
  CARDS_VERSION, ONLINE_CTX, validDeck,
  type Account, type ClientMessage, type Deck, type LiveMatch, type MatchSetup, type OverReason, type Provider, type ServerMessage,
} from '../../src/net/protocol';

interface Env extends ProviderIds {
  HUB: DurableObjectNamespace<Hub>;
  ALLOWED_ORIGINS: string;
  /** Optional secret: a Discord channel webhook where matches are announced. */
  DISCORD_WEBHOOK?: string;
}

const TURN_MS = 75_000; // the client gives 60 s; the rest covers animations and slow networks
const AWAY_MS = 45_000; // how long a player may be disconnected
const NAME = /^[A-Za-z0-9_]{3,16}$/;
const SEEKING_EVERY = 10 * 60_000; // how often one player's search is announced

function originAllowed(env: Env, origin: string | null) {
  if (!origin) return false;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  return env.ALLOWED_ORIGINS.split(',').includes(origin);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin');
    if (!originAllowed(env, origin)) return new Response('Not allowed', { status: 403 });
    const cors = {
      'Access-Control-Allow-Origin': origin!,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      Vary: 'Origin',
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const hub = env.HUB.get(env.HUB.idFromName('hub'));
    if (request.headers.get('Upgrade') === 'websocket') return hub.fetch(request);
    const path = new URL(request.url).pathname;
    if (request.method !== 'POST' || !['/api/register', '/api/login', '/api/oauth'].includes(path)) return new Response('Not found', { status: 404, headers: cors });
    const text = await request.text();
    if (text.length > 4000) return new Response('Too large', { status: 413, headers: cors });
    let body: { name?: unknown; password?: unknown; provider?: unknown; token?: unknown; nonce?: unknown; session?: unknown } = {};
    try {
      body = JSON.parse(text);
    } catch {
      /* handled below as missing fields */
    }
    const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
    let result;
    if (path === '/api/oauth') {
      const identity = await identify(env, body.provider as Provider, String(body.token ?? ''), String(body.nonce ?? ''));
      result = identity
        ? await hub.external(identity, body.name ? String(body.name) : '', body.session ? String(body.session) : '', ip)
        : { error: 'That sign-in did not work. Try again.' };
    } else result = await hub.account(path === '/api/register', String(body.name ?? ''), String(body.password ?? ''), ip);
    return Response.json(result, { status: 'error' in result ? 400 : 200, headers: cors });
  },
};

// ───────────────────────── the one object

interface Seat {
  name?: string; // lower case, once signed in
  queued?: Deck;
  match?: string;
  side?: Side; // absent for spectators
  listing?: boolean;
}

interface Match {
  id: string;
  players: [string, string]; // account keys
  setup: MatchSetup; // setup.actions is the whole story
  deadline: number;
  away: [number, number]; // when each player vanished, 0 while connected
}

type PlayerRow = { key: string; name: string; salt: string; hash: string; rating: number; wins: number; losses: number; avatar: string | null };

const NEW_PLAYER = 'INSERT INTO players (key, name, salt, hash, rating, wins, losses) VALUES (?, ?, ?, ?, 1000, 0, 0)';

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map((x) => x.toString(16).padStart(2, '0')).join('');
const random = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

async function derive(password: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100_000 }, key, 256));
}

export class Hub extends DurableObject<Env> {
  private games = new Map<string, GameState>(); // rebuilt from the actions after a nap
  private tries = new Map<string, { n: number; until: number }>();
  private seeking = new Map<string, number>(); // when each search was last announced

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS players (key TEXT PRIMARY KEY, name TEXT, salt TEXT, hash TEXT, rating INTEGER, wins INTEGER, losses INTEGER)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, key TEXT, created INTEGER)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS matches (id TEXT PRIMARY KEY, data TEXT)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS identities (id TEXT PRIMARY KEY, key TEXT)`);
    // added after the first players signed up
    if (!sql.exec('SELECT * FROM players LIMIT 0').columnNames.includes('avatar')) sql.exec('ALTER TABLE players ADD COLUMN avatar TEXT');
  }

  // ── accounts

  private player(key: string) {
    return this.ctx.storage.sql.exec<PlayerRow>('SELECT * FROM players WHERE key = ?', key).toArray()[0];
  }

  private profile(key: string): Account | null {
    const p = this.player(key);
    if (!p) return null;
    const linked = this.ctx.storage.sql
      .exec<{ id: string }>('SELECT id FROM identities WHERE key = ?', key)
      .toArray()
      .map((r) => r.id.split(':')[0] as Provider);
    return { name: p.name, rating: p.rating, wins: p.wins, losses: p.losses, linked, avatar: p.avatar ?? '' };
  }

  private async open(key: string) {
    const token = random(32);
    this.ctx.storage.sql.exec('INSERT INTO sessions VALUES (?, ?, ?)', await sha(token), key, Date.now());
    return { token, me: this.profile(key)! };
  }

  private async sessionKey(token: string) {
    return this.ctx.storage.sql.exec<{ key: string }>('SELECT key FROM sessions WHERE token = ?', await sha(token)).toArray()[0]?.key;
  }

  /**
   * Sign in with Google or Discord, already verified. Signed in already, it is added to your account;
   * otherwise it opens the account it belongs to, or creates one under the name you choose.
   */
  async external(identity: string, name: string, session: string, ip: string): Promise<{ token: string; me: Account } | { needName: true } | { error: string }> {
    if (this.limited(ip)) return { error: 'Too many tries. Wait a minute.' };
    const signedIn = session ? await this.sessionKey(session) : undefined;
    const sql = this.ctx.storage.sql;
    const owner = () => sql.exec<{ key: string }>('SELECT key FROM identities WHERE id = ?', identity).toArray()[0]?.key;
    if (signedIn) {
      if (owner() && owner() !== signedIn) return { error: 'That sign-in already belongs to another player.' };
      sql.exec('INSERT OR REPLACE INTO identities VALUES (?, ?)', identity, signedIn);
      return { token: session, me: this.profile(signedIn)! };
    }
    const known = owner();
    if (known) return this.open(known);
    if (!name) return { needName: true };
    if (!NAME.test(name)) return { error: 'Names are 3 to 16 letters, numbers or _.' };
    const key = name.toLowerCase();
    if (this.player(key)) return { error: 'That name is taken.' };
    // no password: the hash is left empty, which no password can match
    sql.exec(NEW_PLAYER, key, name, '', '');
    sql.exec('INSERT INTO identities VALUES (?, ?)', identity, key);
    return this.open(key);
  }

  // ── Discord announcements

  private tell(content: string) {
    const url = this.env.DISCORD_WEBHOOK;
    if (!url) return;
    this.ctx.waitUntil(
      // no pings, whatever a player calls themselves
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content, allowed_mentions: { parse: [] } }) }).catch(() => undefined),
    );
  }

  private shown(key: string) {
    return this.player(key).name.replace(/_/g, '\\_');
  }

  private limited(ip: string) {
    const now = Date.now();
    const t = this.tries.get(ip);
    if (!t || t.until < now) {
      this.tries.set(ip, { n: 1, until: now + 60_000 });
      return false;
    }
    return ++t.n > 10;
  }

  async account(create: boolean, name: string, password: string, ip: string): Promise<{ token: string; me: Account } | { error: string }> {
    if (this.limited(ip)) return { error: 'Too many tries. Wait a minute.' };
    if (!NAME.test(name)) return { error: 'Names are 3 to 16 letters, numbers or _.' };
    if (password.length < 8 || password.length > 100) return { error: 'Use a password of at least 8 characters.' };
    const key = name.toLowerCase();
    let row = this.player(key);
    if (create) {
      if (row) return { error: 'That name is taken.' };
      const salt = random(16);
      const hash = await derive(password, salt);
      if (this.player(key)) return { error: 'That name is taken.' };
      this.ctx.storage.sql.exec(NEW_PLAYER, key, name, salt, hash);
      row = this.player(key);
    } else if (!row || (await derive(password, row.salt)) !== row.hash) return { error: 'Wrong name or password.' };
    return this.open(key);
  }

  // ── sockets

  async fetch(): Promise<Response> {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({} satisfies Seat);
    return new Response(null, { status: 101, webSocket: client });
  }

  private seat(ws: WebSocket): Seat {
    return (ws.deserializeAttachment() as Seat) ?? {};
  }
  private sit(ws: WebSocket, seat: Seat) {
    ws.serializeAttachment(seat);
  }
  private send(ws: WebSocket, msg: ServerMessage) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* already closing */
    }
  }
  private sockets(where: (s: Seat) => boolean) {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN && where(this.seat(ws)));
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    if (typeof data !== 'string' || data.length > 4000) return;
    let msg: ClientMessage;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    const seat = this.seat(ws);

    if (msg.t === 'hello') {
      const row = msg.token ? this.ctx.storage.sql.exec<{ key: string }>('SELECT key FROM sessions WHERE token = ?', await sha(String(msg.token))).toArray()[0] : undefined;
      const me = row ? this.profile(row.key) : null;
      this.sit(ws, { name: me ? row!.key : undefined });
      this.send(ws, { t: 'welcome', me });
      // back after a dropped connection: hand over the match where it stands
      const match = me && this.matches().find((m) => m.players.includes(row!.key));
      if (match) {
        const side = match.players.indexOf(row!.key) as Side;
        match.away[side] = 0;
        this.save(match);
        this.sit(ws, { name: row!.key, match: match.id, side });
        this.send(ws, { t: 'start', side, ...match.setup });
      }
      return;
    }

    if (msg.t === 'list') {
      this.sit(ws, { ...seat, listing: true });
      return this.send(ws, { t: 'matches', list: this.live() });
    }
    if (msg.t === 'watch') {
      const match = this.match(String(msg.match));
      if (!match) return this.send(ws, { t: 'error', code: 'gone', message: 'That match has ended.' });
      this.sit(ws, { name: seat.name, match: match.id });
      this.send(ws, { t: 'watching', ...match.setup });
      return this.publish();
    }
    if (msg.t === 'leave') {
      if (seat.side === undefined) this.sit(ws, { name: seat.name });
      return this.publish();
    }
    if (msg.t === 'unqueue') return this.sit(ws, { name: seat.name });

    if (!seat.name) return this.send(ws, { t: 'error', code: 'signin', message: 'Sign in first.' });

    if (msg.t === 'avatar') {
      const card = String(msg.card);
      if (!Object.hasOwn(ONLINE_CTX.lib, card)) return;
      this.ctx.storage.sql.exec('UPDATE players SET avatar = ? WHERE key = ?', card, seat.name);
      return this.send(ws, { t: 'welcome', me: this.profile(seat.name) });
    }

    if (msg.t === 'queue') return this.queue(ws, seat.name, msg.deck, String(msg.version));

    if (msg.t === 'action' || msg.t === 'resign') {
      const match = this.match(String(msg.match));
      if (!match || seat.match !== match.id || seat.side === undefined) return this.send(ws, { t: 'error', code: 'gone', message: 'That match has ended.' });
      if (msg.t === 'resign') return this.finish(match, seat.side === 0 ? 1 : 0, 'resign');
      const game = this.game(match);
      const n = match.setup.actions.length;
      if (msg.n !== n || game.active !== seat.side || !this.play(match, msg.action, ws)) this.send(ws, { t: 'resync', match: match.id, actions: match.setup.actions });
    }
  }

  async webSocketClose(ws: WebSocket) {
    await this.gone(ws);
  }
  async webSocketError(ws: WebSocket) {
    await this.gone(ws);
  }

  private async gone(ws: WebSocket) {
    const seat = this.seat(ws);
    this.sit(ws, {});
    if (!seat.match) return;
    const match = this.match(seat.match);
    if (!match) return;
    if (seat.side !== undefined && !this.sockets((s) => s.name === seat.name && s.match === match.id && s.side !== undefined).length) {
      match.away[seat.side] = Date.now();
      this.save(match);
      await this.schedule();
    }
    this.publish();
  }

  // ── matches

  private matches(): Match[] {
    return this.ctx.storage.sql.exec<{ data: string }>('SELECT data FROM matches').toArray().map((r) => JSON.parse(r.data) as Match);
  }
  private match(id: string): Match | undefined {
    const row = this.ctx.storage.sql.exec<{ data: string }>('SELECT data FROM matches WHERE id = ?', id).toArray()[0];
    return row ? (JSON.parse(row.data) as Match) : undefined;
  }
  private save(m: Match) {
    this.ctx.storage.sql.exec('INSERT OR REPLACE INTO matches VALUES (?, ?)', m.id, JSON.stringify(m));
  }

  private game(m: Match): GameState {
    let game = this.games.get(m.id);
    if (!game) {
      game = newGame(ONLINE_CTX, m.setup.decks, m.setup.seed).state;
      for (const a of m.setup.actions) game = apply(ONLINE_CTX, game, a).state;
      this.games.set(m.id, game);
    }
    return game;
  }

  private async queue(ws: WebSocket, name: string, deck: Deck, version: string) {
    if (version !== CARDS_VERSION) return this.send(ws, { t: 'error', code: 'version', message: 'The game and its server are on different versions. Reload, or try again soon.' });
    if (!validDeck(ONLINE_CTX, deck)) return this.send(ws, { t: 'error', code: 'deck', message: 'This deck cannot be played online.' });
    if (this.matches().some((m) => m.players.includes(name))) return this.send(ws, { t: 'error', code: 'gone', message: 'You are already in a match.' });
    const clean: Deck = { kingId: deck.kingId, cards: [...deck.cards] };
    const rival = this.sockets((s) => !!s.queued && s.name !== name)[0];
    if (!rival) {
      this.sit(ws, { name, queued: clean });
      if (Date.now() - (this.seeking.get(name) ?? 0) > SEEKING_EVERY) {
        this.seeking.set(name, Date.now());
        this.tell(`⚔️ **${this.shown(name)}** is looking for a match: https://crownnemesis.com`);
      }
      return this.send(ws, { t: 'queued' });
    }
    const theirs = this.seat(rival);
    const people = [theirs.name!, name] as [string, string];
    const profiles = people.map((k) => this.profile(k)!) as [Account, Account];
    const match: Match = {
      id: random(6),
      players: people,
      setup: {
        match: '',
        seed: crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff,
        decks: [theirs.queued!, clean],
        names: [profiles[0].name, profiles[1].name],
        ratings: [profiles[0].rating, profiles[1].rating],
        avatars: [profiles[0].avatar ?? '', profiles[1].avatar ?? ''],
        actions: [],
      },
      deadline: Date.now() + TURN_MS,
      away: [0, 0],
    };
    match.setup.match = match.id;
    this.save(match);
    [rival, ws].forEach((socket, i) => {
      this.sit(socket, { name: people[i], match: match.id, side: i as Side });
      this.send(socket, { t: 'start', side: i as Side, ...match.setup });
    });
    this.tell(`🔵 **${this.shown(people[0])}** (${profiles[0].rating}) vs 🔴 **${this.shown(people[1])}** (${profiles[1].rating}) has started. Watch at https://crownnemesis.com`);
    this.publish();
    await this.schedule();
  }

  /** Apply one action if the rules allow it, and tell everyone but the sender. */
  private play(m: Match, action: Action, from?: WebSocket): boolean {
    const game = this.game(m);
    let next: GameState;
    try {
      next = apply(ONLINE_CTX, game, action).state;
    } catch {
      return false;
    }
    if (next === game) return false;
    const n = m.setup.actions.length;
    m.setup.actions.push(action);
    this.games.set(m.id, next);
    if (next.active !== game.active || next.phase !== game.phase) m.deadline = Date.now() + TURN_MS;
    this.save(m);
    for (const ws of this.sockets((s) => s.match === m.id)) if (ws !== from) this.send(ws, { t: 'action', match: m.id, n, action });
    if (next.phase === 'over') this.finish(m, next.winner!, 'king');
    else {
      if (next.turn !== game.turn) this.publish();
      void this.schedule();
    }
    return true;
  }

  private finish(m: Match, winner: Side, reason: OverReason) {
    const won = this.player(m.players[winner]);
    const lost = this.player(m.players[winner === 0 ? 1 : 0]);
    const expected = 1 / (1 + 10 ** ((lost.rating - won.rating) / 400));
    const gain = Math.max(1, Math.round(32 * (1 - expected)));
    const sql = this.ctx.storage.sql;
    sql.exec('UPDATE players SET rating = rating + ?, wins = wins + 1 WHERE key = ?', gain, won.key);
    sql.exec('UPDATE players SET rating = MAX(100, rating - ?), losses = losses + 1 WHERE key = ?', gain, lost.key);
    sql.exec('DELETE FROM matches WHERE id = ?', m.id);
    this.games.delete(m.id);
    this.tell(`🏆 **${this.shown(won.key)}** beat **${this.shown(lost.key)}** (+${gain})`);
    const ratings = m.players.map((k) => this.player(k).rating) as [number, number];
    for (const ws of this.sockets((s) => s.match === m.id)) {
      const seat = this.seat(ws);
      this.send(ws, { t: 'over', match: m.id, winner, reason, ratings });
      this.sit(ws, { name: seat.name });
      if (seat.name) this.send(ws, { t: 'welcome', me: this.profile(seat.name) });
    }
    this.publish();
  }

  private live(): LiveMatch[] {
    return this.matches().map((m) => ({
      id: m.id,
      names: m.setup.names,
      ratings: m.setup.ratings,
      avatars: m.setup.avatars,
      turn: this.game(m).turn,
      watchers: this.sockets((s) => s.match === m.id && s.side === undefined).length,
    }));
  }

  private publish() {
    const watching = this.sockets((s) => !!s.listing);
    if (!watching.length) return;
    const list = this.live();
    for (const ws of watching) this.send(ws, { t: 'matches', list });
  }

  // ── clocks

  private async schedule() {
    const times = this.matches().flatMap((m) => [m.deadline, ...m.away.filter(Boolean).map((t) => t + AWAY_MS)]);
    if (times.length) await this.ctx.storage.setAlarm(Math.min(...times));
    else await this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    const now = Date.now();
    for (const m of this.matches()) {
      const left = m.away.findIndex((t) => t && now - t >= AWAY_MS);
      if (left >= 0) {
        this.finish(m, left === 0 ? 1 : 0, 'left');
        continue;
      }
      if (now < m.deadline) continue;
      const game = this.game(m);
      const action: Action = game.phase === 'placeKing' ? { type: 'placeKing', x: 1 } : { type: 'endTurn' };
      if (!this.play(m, action)) this.finish(m, game.active === 0 ? 1 : 0, 'timeout');
    }
    await this.schedule();
  }
}
