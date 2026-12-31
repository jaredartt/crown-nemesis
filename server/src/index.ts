/**
 * The Crown Nemesis server: player accounts, ranked matchmaking and spectating. One Durable Object holds
 * it all, which is plenty for a small game. The rules engine is the same code the browser runs, so the
 * server checks every move and decides who won.
 */
import { DurableObject } from 'cloudflare:workers';
import { toPlay } from '../../src/engine/query';
import { weightsOf } from '../../src/data/botWeights';
import type { Ctx } from '../../src/engine/types';
import { ctxWith, type Custom } from '../../src/net/custom';
import { botTakesDraw, chooseActions, randomDeck } from '../../src/engine/ai';
import { apply, newGame } from '../../src/engine/game';
import type { Action, GameEvent, GameState, Side } from '../../src/engine/types';
import { BOT_SHARE, BOT_WAIT_MS, PLACEMENTS, START, botLevel, botName, mmrOf, rate, type Skill } from '../../src/net/mmr';
import { PRICE_MAX, after, earned, softReset, type Item, type ItemKind, type Listing, type SeasonRecord } from '../../src/net/ladder';
import { CARD_BACKS } from '../../src/net/backs';
import { award, current, seasonOf, type Gain, type Purse } from '../../src/net/season';
import { DEFAULT_CONFIG, cleanConfig, onBoard, type GameConfig } from '../../src/net/settings';
import {
  CHALLENGE_MS, MATCHES_LISTED, recorded, type Frame, type PlayerCard, type Profile, type Relation, type Replay, type ReplayMeta, type Standing, byStanding } from '../../src/net/social';
import { matchLink } from '../../src/net/invite';
import { identify, type ProviderIds } from './signin';
import {
  BIO_MAX, CARDS_VERSION, CHAT_MAX, LOOK_MAX, validDeck,
  type Account, type ChatLine, type ClientMessage, type Deck, type LiveMatch, type Look, type MatchSetup, type OverReason, type Provider, type ServerMessage,
} from '../../src/net/protocol';

interface Env extends ProviderIds {
  HUB: DurableObjectNamespace<Hub>;
  ALLOWED_ORIGINS: string;
  /** Optional secret: a Discord channel webhook where matches are announced. */
  DISCORD_WEBHOOK?: string;
  /** A stamp of the code that is running, set by deploy.mjs. */
  BUILD?: string;
}

const TURN_MS = 75_000; // the client gives 60 s; the rest covers animations and slow networks
const PLACE_MS = 30_000; // the client gives 15 s to put a king down, after the opening ceremony
const PLACE_MIN = 14_000; // no sooner than this is a client believed about it
const IDLE_MS = 60_000; // a turn ended this late with nothing done in it was left to run out
const AWAY_MS = 45_000; // how long a player may be disconnected
const NAME = /^[A-Za-z0-9_]{3,16}$/;
const SEEKING_EVERY = 10 * 60_000; // how often the same match link is announced
const ADMIN = 'jaredartt'; // the one account that may change the board and the season for everyone
const CHAT_KEPT = 40; // lines shown to someone who joins late
const SONG_LIMIT = 10 * 1024 * 1024;
const CARDS_LIMIT = 8 * 1024 * 1024; // as sent, pictures and all
const ROW_LIMIT = 1.5 * 1024 * 1024; // one row holds at most 2 MB
const SONGS_KEPT = 40;
const PART = 1024 * 1024; // a song is stored in pieces: one row holds at most 2 MB

/** How long the computer takes over what just happened, so both ends can follow it. */
const PACE: Partial<Record<GameEvent['type'], number>> = { turnStart: 1800, summon: 1100, move: 600, attack: 2600, ability: 1600, item: 1600, death: 500 };
const pace = (events: GameEvent[]) => Math.min(6000, events.reduce((ms, e) => ms + (PACE[e.type] ?? 0), 500));

function originAllowed(env: Env, origin: string | null) {
  if (!origin) return false;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  return env.ALLOWED_ORIGINS.split(',').includes(origin);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // asked by deploy.mjs, to leave an unchanged server alone
    if (new URL(request.url).pathname === '/version') return Response.json({ build: env.BUILD ?? '' });
    // a card picture from the Workbench: a plain image tag sends no origin, so anyone may have it
    const asked = new URL(request.url);
    if (request.method === 'GET' && asked.pathname === '/art') {
      const art = await env.HUB.get(env.HUB.idFromName('hub')).art(asked.searchParams.get('id') ?? '');
      if (!art) return new Response('Not found', { status: 404 });
      return new Response(art.data, { headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': art.type, 'Cache-Control': 'public, max-age=31536000, immutable' } });
    }
    const origin = request.headers.get('Origin');
    if (!originAllowed(env, origin)) return new Response('Not allowed', { status: 403 });
    const cors = {
      'Access-Control-Allow-Origin': origin!,
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      Vary: 'Origin',
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const hub = env.HUB.get(env.HUB.idFromName('hub'));
    if (request.headers.get('Upgrade') === 'websocket') return hub.fetch(request);
    const path = new URL(request.url).pathname;
    // a recording is downloaded whole and played back in the browser
    if (request.method === 'GET' && path === '/api/replay') {
      const replay = await hub.replay(new URL(request.url).searchParams.get('id') ?? '');
      if (!replay) return new Response('Not found', { status: 404, headers: cors });
      return new Response(replay, { headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    // songs added from the Workbench: anyone may listen, only the admin may add or remove one
    const query = new URL(request.url).searchParams;
    if (request.method === 'GET' && path === '/songs') return Response.json(await hub.songs(), { headers: cors });
    if (request.method === 'GET' && path === '/song') {
      const song = await hub.song(Number(query.get('id')));
      if (!song) return new Response('Not found', { status: 404, headers: cors });
      // an id is never used twice, so a song can be kept for good
      return new Response(song.data, { headers: { ...cors, 'Content-Type': song.type, 'Cache-Control': 'public, max-age=31536000, immutable' } });
    }
    if (path === '/api/song' && (request.method === 'POST' || request.method === 'DELETE')) {
      const session = (request.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
      const refuse = (error: string, status: number) => Response.json({ error }, { status, headers: cors });
      // asked before the file is read
      if (!(await hub.isAdmin(session))) return refuse('Only jaredartt can change the music. Sign in and try again.', 403);
      if (request.method === 'DELETE') {
        await hub.removeSong(Number(query.get('id')));
        return Response.json({}, { headers: cors });
      }
      if (Number(request.headers.get('Content-Length') ?? Infinity) > SONG_LIMIT) return refuse('That song is over 10 MB.', 413);
      const type = request.headers.get('Content-Type') ?? '';
      const list = query.get('list') ?? '';
      const title = tidy(query.get('title') ?? '', 60);
      const author = tidy(query.get('author') ?? '', 60);
      const gain = Number(query.get('gain'));
      if (!['audio/mpeg', 'audio/mp4'].includes(type) || !['menu', 'battle', 'shop'].includes(list) || !title || !author || !(gain > 0 && gain <= 1.5)) return refuse('Something about that song is missing.', 400);
      const data = await request.arrayBuffer();
      if (!data.byteLength || data.byteLength > SONG_LIMIT) return refuse('That song is over 10 MB.', 413);
      const error = await hub.addSong({ list, title, author, licence: tidy(query.get('licence') ?? '', 30), gain, type }, data);
      return error ? refuse(error, 400) : Response.json({}, { headers: cors });
    }
    // cards and rules changed in the Workbench: everyone plays with them, only the admin may change them
    if (request.method === 'GET' && path === '/cards') return Response.json(await hub.publishedCards(), { headers: { ...cors, 'Cache-Control': 'no-store' } });
    if (request.method === 'POST' && path === '/api/cards') {
      const session = (request.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
      const refuse = (error: string, status: number) => Response.json({ error }, { status, headers: cors });
      if (!(await hub.isAdmin(session))) return refuse('Only jaredartt can change the cards. Sign in and try again.', 403);
      if (Number(request.headers.get('Content-Length') ?? Infinity) > CARDS_LIMIT) return refuse('Those cards are too large.', 413);
      const kept = await hub.publishCards(await request.text(), asked.origin);
      return kept ? Response.json(kept, { headers: cors }) : refuse('Those cards could not be read.', 400);
    }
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
  since?: number; // when the search began
  casual?: boolean; // looking for an informal match
  invite?: string; // and the ID that match will have, on the link to it
  match?: string;
  room?: string; // the match whose chat this socket hears, which outlives the match itself
  was?: Side; // the chair you had in a match that has ended
  side?: Side; // absent for spectators
  listing?: boolean;
  market?: boolean; // looking at what is for sale
  challenge?: { to: string; deck: Deck; at: number }; // a friend you are waiting on
  last?: Last; // the match just finished, while you are still looking at its result
}

interface Last {
  match: string;
  rival: string; // account key, empty for the computer
  friendly: boolean;
  bot?: { name: string; deck: Deck; skill: Skill };
  again?: Deck; // set once you ask for a rematch
}

interface Match {
  id: string;
  players: [string, string]; // account keys, empty for the computer's chair
  bot?: { side: Side; skill: Skill; at: number }; // a computer opponent, and when it next moves
  chat: ChatLine[];
  setup: MatchSetup; // setup.actions is the whole story
  friendly?: boolean; // a challenge: it moves no MMR and pays nothing
  casual?: boolean; // informal: it pays as usual but moves no MMR and counts towards no rank
  again?: boolean; // the one rematch a computer allows
  deadline: number;
  since?: number; // when the turn now running began
  acted?: boolean; // whether anything has been done in it
  idle?: [number, number]; // turns in a row each has let run out untouched
  away: [number, number]; // when each player vanished, 0 while connected
  offer?: { side: Side; turn: number; open: boolean }; // the last draw asked for
}

type PlayerRow = {
  key: string; name: string; salt: string; hash: string; mu: number; sigma: number; wins: number; losses: number; avatar: string | null;
  bio: string | null; won: number | null; lost: number | null; streak: number | null;
  season: number | null; xp: number | null; crowns: number | null; day: string | null; today: number | null; backs: string | null;
  rseason: number | null; sgames: number | null; swins: number | null; peak: number | null; title: string | null;
};

const recordOf = (p: PlayerRow): SeasonRecord => ({ season: p.rseason ?? seasonOf(Date.now()), games: p.sgames ?? 0, wins: p.swins ?? 0, peak: p.peak ?? 0 });

const purseOf = (p: PlayerRow): Purse => ({ season: p.season ?? 0, xp: p.xp ?? 0, crowns: p.crowns ?? 0, day: p.day ?? '', today: p.today ?? 0 });
const backsOf = (p: PlayerRow): string[] => (p.backs ? (JSON.parse(p.backs) as string[]) : []);
/** Shorter than this and a match somebody walked out of earns the loser nothing. */
const PLAYED = 8;

const NEW_PLAYER = `INSERT INTO players (key, name, salt, hash, mu, sigma, wins, losses) VALUES (?, ?, ?, ?, ${START.mu}, ${START.sigma}, 0, 0)`;

/** A match is played on the board it began with, whatever is changed later. */
const rulesOf = (m: Match) => onBoard(ctxWith(m.setup.custom), m.setup.board ?? { ...DEFAULT_CONFIG, obstacles: 0 });

/** No control or direction-changing characters, one space at a time. */
const tidy = (raw: string, max: number) => [...raw.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim()].slice(0, max).join('');

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map((x) => x.toString(16).padStart(2, '0')).join('');
const random = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
/** 16 letters and numbers, every one as likely as the next: the top bytes would favour the first few. */
function matchId() {
  let id = '';
  while (id.length < 16) for (const byte of crypto.getRandomValues(new Uint8Array(24))) if (byte < 248 && id.length < 16) id += LETTERS[byte % 62];
  return id;
}
const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

async function derive(password: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100_000 }, key, 256));
}

export class Hub extends DurableObject<Env> {
  private games = new Map<string, GameState>(); // rebuilt from the actions after a nap
  private tries = new Map<string, { n: number; until: number }>();
  private talk = new Map<string, { n: number; until: number }>(); // chat messages lately, per player
  private looks = new Map<string, { n: number; until: number }>(); // searches and profiles lately, per player
  private table: { at: number; list: Standing[] } | null = null; // the leaderboard, kept a moment

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS players (key TEXT PRIMARY KEY, name TEXT, salt TEXT, hash TEXT, rating INTEGER, wins INTEGER, losses INTEGER)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, key TEXT, created INTEGER)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS matches (id TEXT PRIMARY KEY, data TEXT)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS identities (id TEXT PRIMARY KEY, key TEXT)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS arts (id TEXT PRIMARY KEY, type TEXT, data BLOB)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS songs (id INTEGER PRIMARY KEY AUTOINCREMENT, list TEXT, title TEXT, author TEXT, licence TEXT, gain REAL, type TEXT)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS song_parts (id INTEGER, n INTEGER, data BLOB, PRIMARY KEY (id, n))`);
    // friends are kept both ways round; requests and blocks only from the one who made them
    sql.exec(`CREATE TABLE IF NOT EXISTS friends (key TEXT, other TEXT, PRIMARY KEY (key, other))`);
    sql.exec(`CREATE TABLE IF NOT EXISTS requests (key TEXT, other TEXT, PRIMARY KEY (key, other))`);
    sql.exec(`CREATE TABLE IF NOT EXISTS blocks (key TEXT, other TEXT, PRIMARY KEY (key, other))`);
    // the ID an informal search will give its match, and when its link was last announced
    sql.exec(`CREATE TABLE IF NOT EXISTS invites (key TEXT PRIMARY KEY, id TEXT, at INTEGER)`);
    // recordings: a row per match, and a row per action so no match is ever too long to keep
    sql.exec(`CREATE TABLE IF NOT EXISTS replays (id TEXT PRIMARY KEY, a TEXT, b TEXT, at INTEGER, meta TEXT, head TEXT)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS frames (match TEXT, n INTEGER, data TEXT, PRIMARY KEY (match, n))`);
    // added after the first players signed up
    const has = (column: string) => sql.exec('SELECT * FROM players LIMIT 0').columnNames.includes(column);
    if (!has('avatar')) sql.exec('ALTER TABLE players ADD COLUMN avatar TEXT');
    if (!has('bio')) sql.exec('ALTER TABLE players ADD COLUMN bio TEXT');
    // profiles count every match against people, and against a computer only in Ranked
    const uncounted = !has('won');
    if (uncounted) for (const column of ['won', 'lost', 'streak']) sql.exec(`ALTER TABLE players ADD COLUMN ${column} INTEGER`);
    for (const [column, type] of [['season', 'INTEGER'], ['xp', 'INTEGER'], ['crowns', 'INTEGER'], ['day', 'TEXT'], ['today', 'INTEGER'], ['backs', 'TEXT']])
      if (!has(column)) sql.exec(`ALTER TABLE players ADD COLUMN ${column} ${type}`);
    // MMR replaced a plain Elo rating that began at 1000; players keep their lead or deficit
    if (!has('mu')) {
      sql.exec('ALTER TABLE players ADD COLUMN mu REAL');
      sql.exec('ALTER TABLE players ADD COLUMN sigma REAL');
      sql.exec(`UPDATE players SET mu = ${START.mu} + (rating - 1000) / 20.0, sigma = ${START.sigma}`);
    }
    sql.exec(`CREATE TABLE IF NOT EXISTS items (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, key TEXT, owner TEXT, price INTEGER)`);
    if (!has('rseason')) {
      for (const [column, type] of [['rseason', 'INTEGER'], ['sgames', 'INTEGER'], ['swins', 'INTEGER'], ['peak', 'INTEGER'], ['title', 'TEXT']])
        sql.exec(`ALTER TABLE players ADD COLUMN ${column} ${type}`);
      // everything played before this was kept belongs to the season now running
      sql.exec(
        `UPDATE players SET rseason = ?, sgames = wins + losses, swins = wins, peak = CASE WHEN wins + losses >= ${PLACEMENTS} THEN MAX(0, CAST(ROUND(mu * 20 + 100) AS INTEGER)) ELSE 0 END`,
        seasonOf(Date.now()),
      );
    }
    if (uncounted) {
      // what was already counted was ranked; the run of wins is read back from the recordings
      sql.exec('UPDATE players SET won = wins, lost = losses, streak = 0');
      for (const { key } of sql.exec<{ key: string }>('SELECT key FROM players').toArray()) {
        let run = 0;
        for (const m of this.history(key)) {
          if (m.bot !== undefined && m.casual) continue;
          if (m.winner !== m.side) break;
          run++;
        }
        if (run) sql.exec('UPDATE players SET streak = ? WHERE key = ?', run, key);
      }
    }
  }

  private config(): GameConfig {
    const row = this.ctx.storage.sql.exec<{ value: string }>("SELECT value FROM settings WHERE key = 'config'").toArray()[0];
    return row ? cleanConfig(JSON.parse(row.value)) : DEFAULT_CONFIG;
  }

  private welcome(ws: WebSocket, me: Account | null) {
    this.send(ws, { t: 'welcome', me, config: this.config() });
  }

  // ── accounts

  private row(key: string) {
    return this.ctx.storage.sql.exec<PlayerRow>('SELECT * FROM players WHERE key = ?', key).toArray()[0];
  }

  /** A player as they stand today: the first look in a new season closes the old one. */
  private player(key: string) {
    const p = this.row(key);
    const season = seasonOf(Date.now());
    if (!p || p.rseason === season) return p;
    const sql = this.ctx.storage.sql;
    if (p.rseason === null) sql.exec('UPDATE players SET rseason = ?, sgames = 0, swins = 0, peak = 0 WHERE key = ?', season, key);
    else {
      const reward = earned(recordOf(p));
      if (reward) for (const kind of ['back', 'title'] satisfies ItemKind[]) sql.exec('INSERT INTO items (kind, key, owner) VALUES (?, ?, ?)', kind, reward, key);
      const { mu, sigma } = softReset(p);
      sql.exec('UPDATE players SET mu = ?, sigma = ?, rseason = ?, sgames = 0, swins = 0, peak = 0 WHERE key = ?', mu, sigma, season, key);
    }
    return this.row(key);
  }

  private items(key: string) {
    return this.ctx.storage.sql.exec<Item & Record<string, SqlStorageValue>>('SELECT id, kind, key, price FROM items WHERE owner = ? ORDER BY id DESC', key).toArray() as Item[];
  }

  /** Every card back a player may put on a deck: bought ones and season ones. */
  private backs(key: string) {
    return [...backsOf(this.player(key)), ...this.items(key).filter((i) => i.kind === 'back').map((i) => i.key)];
  }

  /** The title worn, for as long as it is still theirs. */
  private title(key: string) {
    const worn = this.player(key).title;
    return worn && this.items(key).some((i) => i.kind === 'title' && i.key === worn) ? worn : '';
  }

  private listings(): Listing[] {
    return this.ctx.storage.sql
      .exec<Listing & Record<string, SqlStorageValue>>('SELECT items.id, items.kind, items.key, items.price, players.name AS seller FROM items JOIN players ON players.key = items.owner WHERE items.price IS NOT NULL ORDER BY items.price, items.id LIMIT 200')
      .toArray() as Listing[];
  }

  private showMarket() {
    const list = this.listings();
    for (const ws of this.sockets((s) => !!s.market)) this.send(ws, { t: 'market', list });
  }

  /** Putting things up for sale, buying them and wearing titles. Nothing here awaits, so nothing can be had twice. */
  private trade(ws: WebSocket, name: string, msg: Extract<ClientMessage, { t: 'sell' | 'take' | 'wear' }>) {
    const sql = this.ctx.storage.sql;
    const refresh = (key: string) => {
      for (const other of this.sockets((s) => s.name === key)) this.welcome(other, this.profile(key));
    };
    if (msg.t === 'wear') {
      const title = String(msg.title);
      if (title && !this.items(name).some((i) => i.kind === 'title' && i.key === title)) return refresh(name);
      sql.exec('UPDATE players SET title = ? WHERE key = ?', title, name);
      return refresh(name);
    }
    const item = sql.exec<{ owner: string; price: number | null }>('SELECT owner, price FROM items WHERE id = ?', Number(msg.item)).toArray()[0];
    if (msg.t === 'sell') {
      const price = msg.price === null ? null : Number(msg.price);
      if (!item || item.owner !== name || (price !== null && (!Number.isInteger(price) || price < 1 || price > PRICE_MAX))) return refresh(name);
      sql.exec('UPDATE items SET price = ? WHERE id = ?', price, Number(msg.item));
    } else {
      // bought at the price that was on screen, or not at all
      if (!item || item.price === null || item.price !== msg.price || item.owner === name) {
        this.send(ws, { t: 'error', code: 'market', message: 'That is no longer for sale at that price.' });
        return this.showMarket();
      }
      if ((this.player(name).crowns ?? 0) < item.price) return this.send(ws, { t: 'error', code: 'market', message: 'You do not have enough Crowns.' });
      sql.exec('UPDATE players SET crowns = COALESCE(crowns, 0) - ? WHERE key = ?', item.price, name);
      sql.exec('UPDATE players SET crowns = COALESCE(crowns, 0) + ? WHERE key = ?', item.price, item.owner);
      sql.exec('UPDATE items SET owner = ?, price = NULL WHERE id = ?', name, Number(msg.item));
      refresh(item.owner);
    }
    refresh(name);
    this.showMarket();
  }

  /** A player's permanent key, from the name they go by now. Empty when nobody does. */
  private keyOf(name: string): string {
    return this.ctx.storage.sql.exec<{ key: string }>('SELECT key FROM players WHERE lower(name) = ?', name.toLowerCase()).toArray()[0]?.key ?? '';
  }

  /** Whether a name is anyone's: in use, or the one they signed up with. */
  private taken(name: string, except = '') {
    return this.ctx.storage.sql.exec('SELECT 1 FROM players WHERE (key = ?1 OR lower(name) = ?1) AND key != ?2', name.toLowerCase(), except).toArray().length > 0;
  }

  /** Your name and bio. The key underneath never changes, so friends and history stay yours. */
  private editProfile(ws: WebSocket, key: string, name: string, raw: string) {
    const no = (error: string) => this.send(ws, { t: 'edited', error });
    if (this.tooMany(key)) return no('Too many tries. Wait a moment.');
    const p = this.player(key);
    const bio = tidy(raw, BIO_MAX);
    if (name !== p.name) {
      if (!NAME.test(name)) return no('Names are 3 to 16 letters, numbers or _.');
      if (this.taken(name, key)) return no('That name is taken.');
      if (this.matches().some((m) => m.players.includes(key))) return no('Finish your match first.');
    }
    this.ctx.storage.sql.exec('UPDATE players SET name = ?, bio = ? WHERE key = ?', name, bio, key);
    for (const other of this.sockets((s) => s.name === key)) this.welcome(other, this.profile(key));
    this.send(ws, { t: 'edited', error: '' });
    this.showSocial(key);
    this.tellFriends(key);
    this.showMarket();
  }

  /** Wins, losses and the run of wins: against people, and against a computer only in Ranked. */
  private tally(m: Match, winner: Side | null) {
    if (m.bot && m.casual) return;
    m.players.forEach((key, side) => {
      if (!key) return;
      const won = side === winner ? 1 : 0;
      this.ctx.storage.sql.exec(
        'UPDATE players SET won = COALESCE(won, 0) + ?1, lost = COALESCE(lost, 0) + ?2, streak = CASE WHEN ?1 THEN COALESCE(streak, 0) + 1 ELSE 0 END WHERE key = ?3',
        won, winner === null || won ? 0 : 1, key,
      );
    });
  }

  private profile(key: string): Account | null {
    const p = this.player(key);
    if (!p) return null;
    const linked = this.ctx.storage.sql
      .exec<{ id: string }>('SELECT id FROM identities WHERE key = ?', key)
      .toArray()
      .map((r) => r.id.split(':')[0] as Provider);
    return {
      name: p.name, mmr: mmrOf(p.mu), wins: p.wins, losses: p.losses, linked, avatar: p.avatar ?? '',
      bio: p.bio ?? '', won: p.won ?? 0, lost: p.lost ?? 0, streak: p.streak ?? 0, admin: key === ADMIN,
      purse: current(purseOf(p), Date.now()), backs: this.backs(key), record: recordOf(p), items: this.items(key), title: this.title(key),
    };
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
    if (this.taken(key)) return { error: 'That name is taken.' };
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
    let key = create ? name.toLowerCase() : this.keyOf(name);
    let row = this.player(key);
    if (create) {
      if (this.taken(key)) return { error: 'That name is taken.' };
      const salt = random(16);
      const hash = await derive(password, salt);
      if (this.taken(key)) return { error: 'That name is taken.' };
      this.ctx.storage.sql.exec(NEW_PLAYER, key, name, salt, hash);
      row = this.player(key);
    } else if (!row || (await derive(password, row.salt)) !== row.hash) return { error: 'Wrong name or password.' };
    return this.open(key);
  }

  // ── sockets

  async isAdmin(session: string) {
    return !!session && (await this.sessionKey(session)) === ADMIN;
  }

  publishedCards(): Custom | null {
    const row = this.ctx.storage.sql.exec<{ value: string }>("SELECT value FROM settings WHERE key = 'cards'").toArray()[0];
    return row ? (JSON.parse(row.value) as Custom) : null;
  }

  art(id: string) {
    return this.ctx.storage.sql.exec<{ type: string; data: ArrayBuffer }>('SELECT type, data FROM arts WHERE id = ?', id).toArray()[0] ?? null;
  }

  /** Keep the owner's cards and rules; pictures sent inside them are stored apart. Null if unreadable. */
  async publishCards(text: string, origin: string): Promise<Custom | null> {
    let raw: Partial<Custom>;
    try {
      raw = JSON.parse(text);
    } catch {
      return null;
    }
    if (typeof raw?.v !== 'number' || !raw.cards || typeof raw.cards !== 'object') return null;
    const cards = Object.entries(raw.cards);
    if (cards.length > 300) return null;
    for (const [id, c] of cards) {
      if (!c || c.id !== id || typeof c.name !== 'string' || !c.art || typeof c.art.src !== 'string' || !Array.isArray(c.keywords)) return null;
      const picture = /^data:(image\/(?:webp|jpeg|png));base64,(.+)$/.exec(c.art.src);
      if (!picture) continue;
      const data = Uint8Array.from(atob(picture[2]), (ch) => ch.charCodeAt(0));
      if (data.byteLength > ROW_LIMIT) return null;
      const name = (await sha(picture[2])).slice(0, 32);
      this.ctx.storage.sql.exec('INSERT OR IGNORE INTO arts VALUES (?, ?, ?)', name, picture[1], data.buffer);
      c.art = { ...c.art, src: `${origin}/art?id=${name}` };
    }
    const lines = Object.entries(raw.lines ?? {});
    const bad = (t: unknown) => t !== undefined && (typeof t !== 'string' || t.length > 600);
    if (lines.length > 100 || lines.some(([, l]) => !l || bad(l.en) || bad(l.es))) return null;
    const kept: Custom = { v: raw.v, cards: Object.fromEntries(cards), rules: raw.rules ?? {}, ...(lines.length > 0 && { lines: raw.lines }) };
    const value = JSON.stringify(kept);
    if (value.length > ROW_LIMIT) return null;
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO settings VALUES ('cards', ?)", value);
    for (const other of this.sockets(() => true)) this.send(other, { t: 'cards' });
    return kept;
  }

  /** The cards and rules a new match is played with. */
  private liveCtx(): Ctx {
    return ctxWith(this.publishedCards());
  }

  songs() {
    return this.ctx.storage.sql.exec('SELECT id, list, title, author, licence, gain FROM songs ORDER BY id').toArray();
  }

  song(id: number) {
    const sql = this.ctx.storage.sql;
    const about = sql.exec<{ type: string }>('SELECT type FROM songs WHERE id = ?', id).toArray()[0];
    if (!about) return null;
    const parts = sql.exec<{ data: ArrayBuffer }>('SELECT data FROM song_parts WHERE id = ? ORDER BY n', id).toArray();
    const data = new Uint8Array(parts.reduce((n, p) => n + p.data.byteLength, 0));
    let at = 0;
    for (const p of parts) {
      data.set(new Uint8Array(p.data), at);
      at += p.data.byteLength;
    }
    return { type: about.type, data };
  }

  /** Returns what went wrong, or null. */
  addSong(s: { list: string; title: string; author: string; licence: string; gain: number; type: string }, data: ArrayBuffer) {
    const sql = this.ctx.storage.sql;
    if (sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM songs').one().n >= SONGS_KEPT) return 'There are enough songs. Remove one first.';
    const { id } = sql.exec<{ id: number }>('INSERT INTO songs (list, title, author, licence, gain, type) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', s.list, s.title, s.author, s.licence, s.gain, s.type).one();
    for (let n = 0; n * PART < data.byteLength; n++) sql.exec('INSERT INTO song_parts VALUES (?, ?, ?)', id, n, data.slice(n * PART, (n + 1) * PART));
    return null;
  }

  removeSong(id: number) {
    this.ctx.storage.sql.exec('DELETE FROM songs WHERE id = ?', id);
    this.ctx.storage.sql.exec('DELETE FROM song_parts WHERE id = ?', id);
  }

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
    if (typeof data !== 'string' || data.length > 16000) return;
    let msg: ClientMessage;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    // only the shared settings, with their list of animations, are ever this long
    if (data.length > 4000 && msg.t !== 'config') return;
    const seat = this.seat(ws);

    if (msg.t === 'hello') {
      const row = msg.token ? this.ctx.storage.sql.exec<{ key: string }>('SELECT key FROM sessions WHERE token = ?', await sha(String(msg.token))).toArray()[0] : undefined;
      const me = row ? this.profile(row.key) : null;
      this.sit(ws, { name: me ? row!.key : undefined, room: seat.room });
      this.welcome(ws, me);
      if (me) {
        this.showSocial(row!.key);
        this.tellFriends(row!.key);
      }
      // back after a dropped connection: hand over the match where it stands
      const match = me && this.matches().find((m) => m.players.includes(row!.key));
      if (match) {
        const side = match.players.indexOf(row!.key) as Side;
        match.away[side] = 0;
        this.save(match);
        this.sit(ws, { name: row!.key, match: match.id, room: match.id, side });
        this.send(ws, { t: 'start', side, ...match.setup, chat: match.chat });
        if (match.offer?.open && match.offer.side !== side) this.send(ws, { t: 'draw', match: match.id, state: 'offered' });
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
      return this.watch(ws, seat, match);
    }
    if (msg.t === 'open') return this.openLink(ws, seat, String(msg.match), msg.deck, String(msg.version));
    if (msg.t === 'leave') {
      this.turnDown(seat);
      if (seat.side === undefined) this.sit(ws, { name: seat.name, challenge: seat.challenge });
      return this.publish();
    }
    if (msg.t === 'unqueue') return this.sit(ws, { name: seat.name, challenge: seat.challenge });
    if (msg.t === 'market') {
      this.sit(ws, { ...seat, market: true });
      return this.send(ws, { t: 'market', list: this.listings() });
    }

    if (msg.t === 'ladder') return this.send(ws, { t: 'ladder', list: this.standings() });

    if (!seat.name) return this.send(ws, { t: 'error', code: 'signin', message: 'Sign in first.' });

    if (msg.t === 'avatar') {
      const card = String(msg.card);
      if (!Object.hasOwn(this.liveCtx().lib, card)) return;
      this.ctx.storage.sql.exec('UPDATE players SET avatar = ? WHERE key = ?', card, seat.name);
      return this.welcome(ws, this.profile(seat.name));
    }

    if (msg.t === 'edit') return this.editProfile(ws, seat.name, String(msg.name), String(msg.bio));

    if (msg.t === 'buy') {
      const back = CARD_BACKS.find((b) => b.id === msg.back);
      const row = this.player(seat.name);
      const owned = backsOf(row);
      if (!back || !back.price || owned.includes(back.id) || (row.crowns ?? 0) < back.price) return this.welcome(ws, this.profile(seat.name));
      this.ctx.storage.sql.exec('UPDATE players SET crowns = crowns - ?, backs = ? WHERE key = ?', back.price, JSON.stringify([...owned, back.id]), seat.name);
      return this.welcome(ws, this.profile(seat.name));
    }

    if (msg.t === 'sell' || msg.t === 'take' || msg.t === 'wear') return this.trade(ws, seat.name, msg);

    if (msg.t === 'config') {
      if (seat.name !== ADMIN) return;
      const config = cleanConfig(msg.config);
      this.ctx.storage.sql.exec("INSERT OR REPLACE INTO settings VALUES ('config', ?)", JSON.stringify(config));
      for (const other of this.sockets(() => true)) this.send(other, { t: 'config', config });
      return;
    }

    if (msg.t === 'queue') return this.queue(ws, seat.name, msg.deck, String(msg.version), !!msg.casual);
    if (msg.t === 'social') return this.showSocial(seat.name);
    if (msg.t === 'find') return this.find(ws, seat.name, String(msg.q));
    if (msg.t === 'profile') return this.look(ws, seat.name, String(msg.name));
    // names can change, so what arrives is looked up first
    if (msg.t === 'friend' || msg.t === 'unfriend' || msg.t === 'block' || msg.t === 'unblock') return this.relate(ws, seat.name, msg.t, this.keyOf(String(msg.name)));
    if (msg.t === 'challenge') return this.challenge(ws, seat.name, this.keyOf(String(msg.name)), msg.deck, String(msg.version));
    if (msg.t === 'unchallenge') return this.withdraw(seat.name);
    if (msg.t === 'accept') return this.accept(ws, seat.name, this.keyOf(String(msg.name)), msg.deck, String(msg.version));
    if (msg.t === 'decline') return this.decline(seat.name, this.keyOf(String(msg.name)));
    if (msg.t === 'chat') return this.say(seat, String(msg.match), String(msg.text));
    if (msg.t === 'look') return this.pointed(ws, seat, String(msg.match), msg.trail);
    if (msg.t === 'rematch') return this.rematch(ws, seat, String(msg.match), msg.deck, String(msg.version));

    if (msg.t === 'draw') {
      const match = this.match(String(msg.match));
      if (!match || seat.match !== match.id || seat.side === undefined) return this.send(ws, { t: 'error', code: 'gone', message: 'That match has ended.' });
      return this.draw(ws, match, seat.side, msg.accept === true);
    }

    if (msg.t === 'idle') {
      const match = this.match(String(msg.match));
      if (!match || seat.match !== match.id || seat.side === undefined) return;
      const game = this.game(match);
      if (game.phase === 'placeKing' && toPlay(game) === seat.side && Date.now() - (match.since ?? 0) >= PLACE_MIN) return this.cancel(match, seat.side);
      return;
    }

    if (msg.t === 'action' || msg.t === 'resign') {
      const match = this.match(String(msg.match));
      if (!match || seat.match !== match.id || seat.side === undefined) return this.send(ws, { t: 'error', code: 'gone', message: 'That match has ended.' });
      if (msg.t === 'resign') return this.finish(match, seat.side === 0 ? 1 : 0, 'resign');
      const game = this.game(match);
      const n = match.setup.actions.length;
      if (msg.n !== n || toPlay(game) !== seat.side || !this.play(match, msg.action, ws)) this.send(ws, { t: 'resync', match: match.id, actions: match.setup.actions });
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
    this.turnDown(seat);
    if (seat.name) {
      if (seat.challenge) this.showSocial(seat.challenge.to);
      this.tellFriends(seat.name);
    }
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
      const ctx = rulesOf(m);
      game = newGame(ctx, m.setup.decks, m.setup.seed).state;
      for (const a of m.setup.actions) game = apply(ctx, game, a).state;
      this.games.set(m.id, game);
    }
    return game;
  }

  private async queue(ws: WebSocket, name: string, deck: Deck, version: string, casual: boolean) {
    if (version !== CARDS_VERSION) return this.send(ws, { t: 'error', code: 'version', message: 'The game and its server are on different versions. Reload, or try again soon.' });
    if (!validDeck(this.liveCtx(), deck)) return this.send(ws, { t: 'error', code: 'deck', message: 'This kingdom cannot be played online.' });
    if (this.matches().some((m) => m.players.includes(name))) return this.send(ws, { t: 'error', code: 'gone', message: 'You are already in a match.' });
    this.withdraw(name);
    const clean = this.ownDeck(name, deck);
    // informal and ranked players are kept apart
    const rival = this.sockets((s) => !!s.queued && s.name !== name && !!s.casual === casual)[0];
    if (rival) return this.meet(rival, ws, name, clean, casual);
    // only an informal search is announced, with a link anyone can take it up by
    const link = casual ? this.invite(name) : undefined;
    this.sit(ws, { name, queued: clean, since: Date.now(), casual, invite: link?.id });
    if (link?.announce) this.tell(`⚔️ **${this.shown(name)}** wants to play. First to click joins, the rest watch: ${matchLink(link.id)}`);
    this.send(ws, { t: 'queued', invite: link?.id, posted: !!link && !!this.env.DISCORD_WEBHOOK });
    return this.schedule(); // in Ranked, for the computer to step in
  }

  /** The ID a player's informal search will give its match: theirs until a match uses it. */
  private invite(key: string) {
    const sql = this.ctx.storage.sql;
    const row = sql.exec<{ id: string; at: number }>('SELECT id, at FROM invites WHERE key = ?', key).toArray()[0];
    if (row && Date.now() - row.at < SEEKING_EVERY) return { id: row.id, announce: false };
    const id = row?.id ?? matchId();
    sql.exec('INSERT OR REPLACE INTO invites VALUES (?, ?, ?)', key, id, Date.now());
    return { id, announce: true };
  }

  private watch(ws: WebSocket, seat: Seat, match: Match) {
    this.sit(ws, { name: seat.name, match: match.id, room: match.id, challenge: seat.challenge });
    this.send(ws, { t: 'watching', ...match.setup, chat: match.chat });
    this.publish();
  }

  /** A match link: watch the match if it has begun, or take the seat opposite whoever is waiting on it. */
  private async openLink(ws: WebSocket, seat: Seat, id: string, deck: Deck | undefined, version: string) {
    const match = this.match(id);
    const me = seat.name;
    if (match) {
      if (!me || !match.players.includes(me)) this.watch(ws, seat, match); // your own was handed back with the hello
      return;
    }
    const host = this.sockets((s) => !!s.queued && s.invite === id)[0];
    if (!host) return this.send(ws, { t: 'error', code: 'gone', message: 'Nobody is waiting on that link any more.' });
    const them = this.seat(host).name!;
    if (them === me) return this.send(ws, { t: 'notice', message: 'That is your own link.' });
    if (!me || !deck) return this.send(ws, { t: 'invite', match: id, name: this.player(them).name });
    if (version !== CARDS_VERSION) return this.send(ws, { t: 'error', code: 'version', message: 'The game and its server are on different versions. Reload, or try again soon.' });
    if (!validDeck(this.liveCtx(), deck)) return this.send(ws, { t: 'error', code: 'deck', message: 'This kingdom cannot be played online.' });
    if (this.matches().some((m) => m.players.includes(me))) return this.send(ws, { t: 'error', code: 'gone', message: 'You are already in a match.' });
    this.withdraw(me);
    await this.meet(host, ws, me, this.ownDeck(me, deck), true);
  }

  /** Seat whoever has been waiting and the one who has just come. */
  private async meet(rival: WebSocket, ws: WebSocket, name: string, deck: Deck, casual: boolean) {
    const theirs = this.seat(rival);
    const people = [theirs.name!, name] as [string, string];
    const [a, b] = people.map((k) => this.profile(k)!);
    await this.start([rival, ws], people, {
      decks: [theirs.queued!, deck],
      names: [a.name, b.name],
      mmr: [a.mmr, b.mmr],
      avatars: [a.avatar ?? '', b.avatar ?? ''],
      titles: [a.title ?? '', b.title ?? ''],
      casual,
    }, undefined, undefined, theirs.invite);
  }

  /** A deck as it is played: a card back that was never bought is left behind. */
  private ownDeck(name: string, deck: Deck): Deck {
    const back = this.backs(name).includes(String(deck.back)) ? deck.back : undefined;
    return { kingId: deck.kingId, cards: [...deck.cards], back };
  }

  /** Nobody came to Ranked: a computer with about the same MMR takes the other chair. */
  private async startBot(ws: WebSocket, name: string, deck: Deck) {
    // already playing, from another tab
    if (this.matches().some((m) => m.players.includes(name))) return this.sit(ws, { name });
    const me = this.profile(name)!;
    const row = this.player(name);
    const dice = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
    // as sure of itself as you are of yourself, so it counts exactly half of an equal person
    const skill = { mu: row.mu + (dice() - 0.5) * 3, sigma: row.sigma };
    const theirs = randomDeck(this.liveCtx(), dice);
    await this.start([ws], [name, ''], {
      decks: [deck, theirs],
      names: [me.name, botName(dice())],
      mmr: [me.mmr, mmrOf(skill.mu)],
      avatars: [me.avatar ?? '', ''],
      titles: [me.title ?? '', ''],
      bot: 1,
    }, { side: 1, skill, at: 0 });
  }

  /** Open a match: the sockets given are the people in it, in seat order. */
  private async start(
    sockets: WebSocket[],
    players: [string, string],
    setup: Pick<MatchSetup, 'decks' | 'names' | 'mmr' | 'avatars' | 'titles' | 'bot' | 'casual' | 'again'>,
    bot?: Match['bot'],
    friendly?: boolean,
    id = matchId(),
  ) {
    this.ctx.storage.sql.exec('DELETE FROM invites WHERE id = ?', id); // used
    const { width, height, obstacles } = this.config();
    const match: Match = {
      id,
      players,
      bot,
      friendly,
      casual: setup.casual,
      again: setup.again,
      chat: [],
      setup: { ...setup, friendly, custom: this.publishedCards() ?? undefined, board: { width, height, obstacles }, match: id, seed: crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff, actions: [] },
      deadline: Date.now() + PLACE_MS,
      since: Date.now(),
      away: [0, 0],
    };
    this.wake(match, 2500);
    this.save(match);
    this.keep(id, -1, { state: recorded(this.game(match)) });
    for (const key of players) if (key) this.withdraw(key);
    sockets.forEach((socket, i) => {
      this.sit(socket, { name: players[i], match: id, room: id, side: i as Side });
      this.send(socket, { t: 'start', side: i as Side, ...match.setup });
    });
    this.publish();
    for (const key of players) if (key) this.tellFriends(key);
    await this.schedule();
  }

  /** If it is the computer's move, set when it makes it. */
  private wake(m: Match, after: number) {
    if (!m.bot) return;
    const game = this.game(m);
    m.bot.at = game.phase !== 'over' && toPlay(game) === m.bot.side ? Date.now() + after : 0;
  }

  /** The computer's next order: one choice, which may be a move and then an attack. */
  private think(id: string) {
    let m = this.match(id);
    if (!m?.bot) return;
    const level = botLevel(mmrOf(m.bot.skill.mu));
    let wait = 0;
    for (const action of chooseActions(rulesOf(m), this.game(m), level, Math.random, weightsOf(this.config().bot))) {
      const events = this.play(m, action);
      if (!events) {
        if (!wait && !this.play(m, { type: 'endTurn' })) this.finish(m, m.bot!.side === 0 ? 1 : 0, 'timeout');
        break;
      }
      wait += pace(events);
      m = this.match(id);
      if (!m?.bot) return; // that was the end of it
    }
    this.wake(m, wait || 1500);
    this.save(m);
  }

  private say(seat: Seat, id: string, raw: string) {
    if (!seat.name || seat.room !== id) return;
    const now = Date.now();
    const t = this.talk.get(seat.name);
    if (!t || t.until < now) this.talk.set(seat.name, { n: 1, until: now + 10_000 });
    else if (++t.n > 6) return;
    const text = tidy(raw, CHAT_MAX);
    if (!text) return;
    const match = this.match(id);
    const playing = match ? match.players.indexOf(seat.name) : -1;
    const side = playing >= 0 ? (playing as Side) : seat.was;
    const line: ChatLine = { from: this.player(seat.name).name, text, side };
    if (match) {
      match.chat = [...(match.chat ?? []), line].slice(-CHAT_KEPT);
      this.save(match);
    }
    for (const ws of this.sockets((s) => s.room === id)) this.send(ws, { t: 'chat', match: id, line });
  }

  /** Where a player has been pointing goes on to the other one and the watchers. Nothing is kept. */
  private pointed(ws: WebSocket, seat: Seat, id: string, trail: Look[]) {
    if (seat.match !== id || seat.side === undefined) return;
    const tile = (t: unknown) => t === null || (Array.isArray(t) && t.length === 2 && t.every((n) => Number.isInteger(n) && n >= 0 && n < 16));
    if (!Array.isArray(trail) || trail.length > LOOK_MAX || !trail.every((l) => l && l.at >= 0 && l.at <= 2000 && tile(l.tile))) return;
    const clean = trail.map((l) => ({ at: l.at, tile: l.tile }));
    for (const other of this.sockets((s) => s.match === id)) if (other !== ws) this.send(other, { t: 'look', match: id, side: seat.side, trail: clean });
  }

  /** Apply one action if the rules allow it, and tell everyone but the sender. Returns what happened. */
  private play(m: Match, action: Action, from?: WebSocket): GameEvent[] | null {
    const game = this.game(m);
    let step;
    try {
      step = apply(rulesOf(m), game, action);
    } catch {
      return null;
    }
    const next = step.state;
    if (next === game) return null;
    const n = m.setup.actions.length;
    m.setup.actions.push(action);
    this.games.set(m.id, next);
    this.keep(m.id, n, { action, events: step.events, state: recorded(next) } satisfies Frame);
    // a turn let run out with nothing done in it is counted; two in a row lose the match
    let asleep = false;
    if (game.phase === 'play') {
      if (action.type !== 'endTurn') m.acted = true;
      else {
        const idle = (m.idle ??= [0, 0]);
        const nothing = !m.acted && m.bot?.side !== game.active && Date.now() - (m.since ?? Date.now()) >= IDLE_MS;
        idle[game.active] = nothing ? idle[game.active] + 1 : 0;
        asleep = idle[game.active] >= 2;
      }
    }
    // a new turn, or a choice now being waited for, gets the full time
    if (next.active !== game.active || next.phase !== game.phase || !!next.pending !== !!game.pending) {
      m.deadline = Date.now() + (next.phase === 'placeKing' ? PLACE_MS : TURN_MS);
      if (next.active !== game.active || next.phase !== game.phase) {
        m.since = Date.now();
        m.acted = false;
      }
      this.wake(m, pace(step.events) + 1000);
    }
    this.save(m);
    for (const ws of this.sockets((s) => s.match === m.id)) if (ws !== from) this.send(ws, { t: 'action', match: m.id, n, action });
    if (next.phase === 'over') this.finish(m, next.winner, next.byLimit ? 'limit' : 'king');
    else if (asleep) this.finish(m, game.active === 0 ? 1 : 0, 'timeout');
    else {
      if (next.turn !== game.turn) this.publish();
      void this.schedule();
    }
    return step.events;
  }

  /** A draw takes both: the first to ask makes an offer, and the other's yes ends the match. */
  private draw(ws: WebSocket, m: Match, side: Side, yes: boolean) {
    const game = this.game(m);
    const seats = (s: Side) => this.sockets((x) => x.match === m.id && x.side === s);
    const { offer } = m;
    if (offer?.open && offer.side !== side) {
      if (yes) return this.finish(m, null, 'draw');
      offer.open = false;
      this.save(m);
      for (const other of seats(offer.side)) this.send(other, { t: 'draw', match: m.id, state: 'declined' });
      return;
    }
    // one offer of your own a turn
    if (!yes || game.phase !== 'play' || (offer?.side === side && offer.turn === game.turn)) return;
    if (m.bot) {
      if (botTakesDraw(rulesOf(m), game, m.bot.side)) return this.finish(m, null, 'draw');
      m.offer = { side, turn: game.turn, open: false };
      this.save(m);
      return this.send(ws, { t: 'draw', match: m.id, state: 'declined' });
    }
    m.offer = { side, turn: game.turn, open: true };
    this.save(m);
    for (const other of seats(side === 0 ? 1 : 0)) this.send(other, { t: 'draw', match: m.id, state: 'offered' });
  }

  /** A king was never put down: no match was played. In Ranked whoever did not move loses 1 MMR. */
  private cancel(m: Match, idle: Side) {
    const rows = m.players.map((k) => this.player(k));
    const mmr = [...(m.setup.mmr ?? [0, 0])] as [number, number];
    const r = rows[idle];
    if (r && !m.friendly && !m.casual) {
      const mu = r.mu - 1 / 20;
      this.ctx.storage.sql.exec('UPDATE players SET mu = ? WHERE key = ?', mu, r.key);
      mmr[idle] = mmrOf(mu);
    }
    this.close(m, null, 'cancelled', mmr, []);
  }

  private finish(m: Match, winner: Side | null, reason: OverReason) {
    const sql = this.ctx.storage.sql;
    // both are rated on what each was before the match
    const rows = m.players.map((k) => this.player(k));
    this.tally(m, winner);
    if (m.friendly) return this.close(m, winner, reason, m.setup.mmr, []);
    if (winner === null) {
      // a tie costs each player 1 MMR in Ranked, so that nobody plays for one; records stay, and both are paid as for a loss
      const { rewards } = this.config();
      const played = m.setup.actions.length >= PLAYED;
      const gains = rows.map((r) => {
        if (!r) return undefined;
        const { purse, gain } = award(purseOf(r), rewards, false, played, Date.now());
        sql.exec('UPDATE players SET season = ?, xp = ?, crowns = ?, day = ?, today = ? WHERE key = ?', purse.season, purse.xp, purse.crowns, purse.day, purse.today, r.key);
        return gain;
      });
      if (m.casual) return this.close(m, winner, reason, m.setup.mmr, gains);
      const after1 = rows.map((r, i) => {
        if (!r) return m.setup.mmr?.[i] ?? 0;
        const mu = r.mu - 1 / 20; // mmrOf counts 20 to each mu
        sql.exec('UPDATE players SET mu = ? WHERE key = ?', mu, r.key);
        return mmrOf(mu);
      }) as [number, number];
      return this.close(m, winner, reason, after1, gains);
    }
    const skills = rows.map((r, i) => (i === m.bot?.side ? m.bot.skill : { mu: r.mu, sigma: r.sigma }));
    const rated = skills.map((s, i) => rate(s, skills[1 - i], i === winner, m.bot ? BOT_SHARE : 1));
    const { rewards } = this.config();
    const played = reason === 'king' || reason === 'timeout' || m.setup.actions.length >= PLAYED;
    const gains: (Gain | undefined)[] = rows.map((r, i) => {
      if (!r) return undefined;
      const [wins, losses] = i === winner ? [1, 0] : [0, 1];
      const { purse, gain } = award(purseOf(r), rewards, i === winner, played, Date.now());
      // informal pays like any match, and leaves MMR and the season record alone
      if (m.casual) {
        sql.exec('UPDATE players SET season = ?, xp = ?, crowns = ?, day = ?, today = ? WHERE key = ?', purse.season, purse.xp, purse.crowns, purse.day, purse.today, r.key);
        return gain;
      }
      // a match thrown away before it got going is no step towards the season's rewards
      const record = after(recordOf(r), i === winner && played, mmrOf(rated[i].mu));
      sql.exec(
        'UPDATE players SET mu = ?, sigma = ?, wins = wins + ?, losses = losses + ?, season = ?, xp = ?, crowns = ?, day = ?, today = ?, sgames = ?, swins = ?, peak = ? WHERE key = ?',
        rated[i].mu, rated[i].sigma, wins, losses, purse.season, purse.xp, purse.crowns, purse.day, purse.today, record.games, record.wins, record.peak, r.key,
      );
      return gain;
    });
    if (m.casual) return this.close(m, winner, reason, m.setup.mmr, gains);
    const mmr = rated.map((s, i) => (i === m.bot?.side ? (m.setup.mmr?.[i] ?? mmrOf(s.mu)) : mmrOf(s.mu))) as [number, number];
    if (!m.bot) this.tell(`🏆 **${this.shown(rows[winner].key)}** beat **${this.shown(rows[1 - winner].key)}** (+${mmr[winner] - (m.setup.mmr?.[winner] ?? mmr[winner])} MMR)`);
    this.close(m, winner, reason, mmr, gains);
  }

  /** Put a finished match away: file its recording and tell everyone in it. */
  private close(m: Match, winner: Side | null, reason: OverReason, mmr: [number, number], gains: (Gain | undefined)[]) {
    this.file(m, winner, reason);
    this.ctx.storage.sql.exec('DELETE FROM matches WHERE id = ?', m.id);
    this.games.delete(m.id);
    for (const ws of this.sockets((s) => s.match === m.id)) {
      const seat = this.seat(ws);
      this.send(ws, { t: 'over', match: m.id, winner, reason, mmr, gain: seat.side === undefined ? undefined : gains[seat.side] });
      const last: Last | undefined = seat.side === undefined ? undefined : {
        match: m.id,
        rival: m.players[1 - seat.side],
        friendly: !!m.friendly,
        bot: m.bot && !m.again ? { name: m.setup.names[m.bot.side], deck: m.setup.decks[m.bot.side], skill: m.bot.skill } : undefined,
      };
      this.sit(ws, { name: seat.name, room: seat.room, was: seat.side, last });
      if (seat.name) this.welcome(ws, this.profile(seat.name));
    }
    this.publish();
    for (const key of m.players) if (key) this.tellFriends(key);
  }

  /**
   * The same two again. It never moves MMR, so that two players cannot pass wins back and forth; a
   * challenge between friends stays one.
   */
  private async rematch(ws: WebSocket, seat: Seat, id: string, deck: Deck, version: string) {
    const me = seat.name!;
    const { last } = seat;
    const gone = () => this.send(ws, { t: 'rematch', match: id, state: 'gone' });
    if (!last || last.match !== id) return gone();
    if (version !== CARDS_VERSION) return this.send(ws, { t: 'error', code: 'version', message: 'The game and its server are on different versions. Reload, or try again soon.' });
    if (!validDeck(this.liveCtx(), deck)) return this.send(ws, { t: 'error', code: 'deck', message: 'This kingdom cannot be played online.' });
    if (this.matches().some((m) => m.players.includes(me))) return gone();
    const mine = this.ownDeck(me, deck);

    if (last.bot) {
      const p = this.profile(me)!;
      return this.start([ws], [me, ''], {
        decks: [mine, last.bot.deck],
        names: [p.name, last.bot.name],
        mmr: [p.mmr, mmrOf(last.bot.skill.mu)],
        avatars: [p.avatar ?? '', ''],
        titles: [p.title ?? '', ''],
        bot: 1,
        casual: true,
        again: true,
      }, { side: 1, skill: last.bot.skill, at: 0 });
    }

    const theirs = this.sockets((s) => s.name === last.rival && s.last?.match === id);
    if (!theirs.length) return gone();
    const ready = theirs.find((other) => this.seat(other).last!.again);
    if (!ready) {
      this.sit(ws, { ...seat, last: { ...last, again: mine } });
      for (const other of theirs) this.send(other, { t: 'rematch', match: id, state: 'offered' });
      return;
    }
    const [a, b] = [last.rival, me].map((k) => this.profile(k)!);
    await this.start([ready, ws], [last.rival, me], {
      decks: [this.seat(ready).last!.again!, mine],
      names: [a.name, b.name],
      mmr: [a.mmr, b.mmr],
      avatars: [a.avatar ?? '', b.avatar ?? ''],
      titles: [a.title ?? '', b.title ?? ''],
      casual: last.friendly ? undefined : true,
    }, undefined, last.friendly);
  }

  /** Walking away from a result tells whoever might be waiting for another round. */
  private turnDown({ last }: Seat) {
    if (!last || last.bot) return;
    for (const other of this.sockets((s) => s.name === last.rival && s.last?.match === last.match)) this.send(other, { t: 'rematch', match: last.match, state: 'gone' });
  }

  // ── recordings

  private keep(match: string, n: number, data: object) {
    this.ctx.storage.sql.exec('INSERT OR REPLACE INTO frames VALUES (?, ?, ?)', match, n, JSON.stringify(data));
  }

  private forget(id: string) {
    this.ctx.storage.sql.exec('DELETE FROM frames WHERE match = ?', id);
  }

  /** File a finished match away for good: its ID leads to it from now on. */
  private file(m: Match, winner: Side | null, reason: OverReason) {
    const sql = this.ctx.storage.sql;
    const game = this.game(m);
    const opening = sql.exec<{ data: string }>('SELECT data FROM frames WHERE match = ? AND n = -1', m.id).toArray()[0];
    // nothing to watch in a match that never got past the kings
    if (!opening || game.turn < 1) return this.forget(m.id);
    const { setup } = m;
    const ctx = rulesOf(m);
    const meta: ReplayMeta = {
      id: m.id, at: Date.now(), names: setup.names, avatars: setup.avatars ?? ['', ''], mmr: setup.mmr,
      winner, reason, turns: game.turn, bot: m.bot?.side, friendly: m.friendly, casual: m.casual,
    };
    const head: Omit<Replay, 'frames'> = {
      ...meta, v: 1, titles: setup.titles ?? ['', ''], seed: setup.seed, board: setup.board,
      backs: [setup.decks[0].back ?? '', setup.decks[1].back ?? ''], cards: ctx.lib, rules: ctx.rules,
      start: (JSON.parse(opening.data) as Pick<Frame, 'state'>).state,
    };
    sql.exec('INSERT OR REPLACE INTO replays VALUES (?, ?, ?, ?, ?, ?)', m.id, m.players[0], m.players[1], meta.at, JSON.stringify(meta), JSON.stringify(head));
  }

  /** A player's latest matches, newest first. */
  private history(key: string): ReplayMeta[] {
    return this.ctx.storage.sql
      .exec<{ meta: string; a: string }>('SELECT meta, a FROM replays WHERE a = ?1 OR b = ?1 ORDER BY at DESC, rowid DESC LIMIT ?2', key, MATCHES_LISTED)
      .toArray()
      .map((r) => ({ ...(JSON.parse(r.meta) as ReplayMeta), side: (r.a === key ? 0 : 1) as Side }));
  }

  /** The whole recording as text, ready to be sent. */
  async replay(id: string): Promise<string | null> {
    const sql = this.ctx.storage.sql;
    const row = sql.exec<{ head: string }>('SELECT head FROM replays WHERE id = ?', id).toArray()[0];
    if (!row) return null;
    const frames = sql.exec<{ data: string }>('SELECT data FROM frames WHERE match = ? AND n >= 0 ORDER BY n', id).toArray();
    return `${row.head.slice(0, -1)},"frames":[${frames.map((f) => f.data).join(',')}]}`;
  }

  // ── friends and challenges

  private names(table: 'friends' | 'requests' | 'blocks', column: 'key' | 'other', key: string) {
    const wanted = column === 'key' ? 'other' : 'key';
    return this.ctx.storage.sql.exec<{ name: string }>(`SELECT ${wanted} AS name FROM ${table} WHERE ${column} = ?`, key).toArray().map((r) => r.name);
  }

  private has(table: 'friends' | 'requests' | 'blocks', key: string, other: string) {
    return this.ctx.storage.sql.exec(`SELECT 1 FROM ${table} WHERE key = ? AND other = ?`, key, other).toArray().length > 0;
  }

  /** Every player, best first. Worked out at most every few seconds, however many ask. */
  private standings(): Standing[] {
    if (this.table && Date.now() - this.table.at < 5000) return this.table.list;
    const list = this.ctx.storage.sql
      .exec<{ key: string }>('SELECT key FROM players')
      .toArray()
      .map(({ key }) => {
        const p = this.player(key);
        return { name: p.name, avatar: p.avatar ?? '', mmr: mmrOf(p.mu), placed: recordOf(p).games >= PLACEMENTS };
      })
      .sort(byStanding);
    this.table = { at: Date.now(), list };
    return list;
  }

  /** Who a player is to others, and whether they are around. */
  private cardOf(key: string): PlayerCard {
    const p = this.player(key);
    const match = this.matches().find((m) => m.players.includes(key));
    const around = this.sockets((s) => s.name === key).length > 0;
    return { name: p.name, avatar: p.avatar ?? '', title: this.title(key), mmr: mmrOf(p.mu), presence: match ? 'playing' : around ? 'online' : 'offline', match: match?.id };
  }

  private relation(me: string, them: string): Relation {
    if (me === them) return 'self';
    if (this.has('blocks', me, them)) return 'blocked';
    if (this.has('friends', me, them)) return 'friend';
    if (this.has('requests', me, them)) return 'outgoing';
    return this.has('requests', them, me) ? 'incoming' : 'none';
  }

  /** Send a player their friends, requests and challenges, on every screen they have open. */
  private showSocial(key: string) {
    const mine = this.sockets((s) => s.name === key);
    if (!mine.length) return;
    const cards = (keys: string[]) => keys.filter((k) => this.player(k)).map((k) => this.cardOf(k));
    const fresh = (s: Seat) => !!s.challenge && Date.now() - s.challenge.at < CHALLENGE_MS;
    const social = {
      t: 'social' as const,
      friends: cards(this.names('friends', 'key', key)).sort((a, b) => Number(a.presence === 'offline') - Number(b.presence === 'offline') || a.name.localeCompare(b.name)),
      incoming: cards(this.names('requests', 'other', key)),
      outgoing: cards(this.names('requests', 'key', key)),
      blocked: this.names('blocks', 'key', key).filter((k) => this.player(k)).map((k) => this.player(k).name),
      challenges: this.sockets((s) => fresh(s) && s.challenge!.to === key).map((ws) => this.cardOf(this.seat(ws).name!)),
      challenging: mine.map((ws) => this.seat(ws)).filter(fresh).map((s) => this.player(s.challenge!.to).name)[0] ?? '',
    };
    for (const ws of mine) this.send(ws, social);
  }

  /** Somebody came, went or started playing: their friends see it. */
  private tellFriends(key: string) {
    for (const friend of this.names('friends', 'key', key)) this.showSocial(friend);
  }

  private tooMany(name: string) {
    const now = Date.now();
    const t = this.looks.get(name);
    if (!t || t.until < now) this.looks.set(name, { n: 1, until: now + 10_000 });
    else return ++t.n > 40;
    return false;
  }

  private find(ws: WebSocket, me: string, raw: string) {
    const q = raw.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 16);
    if (this.tooMany(me)) return;
    const keys = q.length < 2 ? [] : this.ctx.storage.sql
      .exec<{ key: string }>(
        // whoever has blocked you is not there to be found
        'SELECT key FROM players WHERE instr(lower(name), ?1) > 0 AND key != ?2 AND key NOT IN (SELECT key FROM blocks WHERE other = ?2) ORDER BY instr(lower(name), ?1), length(name), name LIMIT 12',
        q, me,
      )
      .toArray()
      .map((r) => r.key);
    this.send(ws, { t: 'found', q: raw, list: keys.map((k) => ({ ...this.cardOf(k), relation: this.relation(me, k) })) });
  }

  private look(ws: WebSocket, me: string, name: string) {
    const key = this.keyOf(name);
    if (this.tooMany(me)) return;
    const p = this.player(key);
    if (!p || this.has('blocks', key, me)) return this.send(ws, { t: 'notice', message: 'No player by that name.' });
    const profile: Profile = { ...this.cardOf(key), wins: p.wins, losses: p.losses, bio: p.bio ?? '', won: p.won ?? 0, lost: p.lost ?? 0, streak: p.streak ?? 0, relation: this.relation(me, key), matches: this.history(key) };
    this.send(ws, { t: 'profile', profile });
  }

  private relate(ws: WebSocket, me: string, what: 'friend' | 'unfriend' | 'block' | 'unblock', them: string) {
    const sql = this.ctx.storage.sql;
    if (them === me || !this.player(them)) return this.send(ws, { t: 'notice', message: 'No player by that name.' });
    const apart = () => {
      sql.exec('DELETE FROM friends WHERE (key = ?1 AND other = ?2) OR (key = ?2 AND other = ?1)', me, them);
      sql.exec('DELETE FROM requests WHERE (key = ?1 AND other = ?2) OR (key = ?2 AND other = ?1)', me, them);
      for (const socket of this.sockets((s) => (s.name === me && s.challenge?.to === them) || (s.name === them && s.challenge?.to === me)))
        this.sit(socket, { ...this.seat(socket), challenge: undefined });
    };
    if (what === 'unfriend') apart();
    else if (what === 'block') {
      apart();
      sql.exec('INSERT OR IGNORE INTO blocks VALUES (?, ?)', me, them);
    } else if (what === 'unblock') sql.exec('DELETE FROM blocks WHERE key = ? AND other = ?', me, them);
    else {
      if (this.has('blocks', them, me)) return this.send(ws, { t: 'notice', message: 'No player by that name.' });
      if (this.has('blocks', me, them) || this.has('friends', me, them)) return;
      if (this.has('requests', them, me)) {
        apart();
        sql.exec('INSERT OR IGNORE INTO friends VALUES (?1, ?2), (?2, ?1)', me, them);
      } else {
        if (this.names('requests', 'key', me).length >= 50) return this.send(ws, { t: 'notice', message: 'You have too many requests waiting.' });
        sql.exec('INSERT OR IGNORE INTO requests VALUES (?, ?)', me, them);
      }
    }
    this.showSocial(me);
    this.showSocial(them);
  }

  /** Take back whatever challenge this player has out. */
  private withdraw(me: string) {
    const told = new Set<string>();
    for (const ws of this.sockets((s) => s.name === me && !!s.challenge)) {
      const seat = this.seat(ws);
      told.add(seat.challenge!.to);
      this.sit(ws, { ...seat, challenge: undefined });
    }
    if (!told.size) return;
    for (const key of told) this.showSocial(key);
    this.showSocial(me);
  }

  private challenge(ws: WebSocket, me: string, them: string, deck: Deck, version: string) {
    const no = (message: string) => this.send(ws, { t: 'notice', message });
    if (version !== CARDS_VERSION) return this.send(ws, { t: 'error', code: 'version', message: 'The game and its server are on different versions. Reload, or try again soon.' });
    if (!validDeck(this.liveCtx(), deck)) return no('This kingdom cannot be played online.');
    if (!this.has('friends', me, them)) return no('You can only challenge friends.');
    const theirs = this.cardOf(them);
    if (theirs.presence === 'offline') return no(`${theirs.name} is not online.`);
    if (theirs.presence === 'playing') return no(`${theirs.name} is in a match.`);
    if (this.matches().some((m) => m.players.includes(me))) return no('You are already in a match.');
    this.withdraw(me);
    const seat = this.seat(ws);
    this.sit(ws, { ...seat, queued: undefined, since: undefined, challenge: { to: them, deck: this.ownDeck(me, deck), at: Date.now() } });
    this.showSocial(them);
    this.showSocial(me);
  }

  private decline(me: string, them: string) {
    const name = this.player(me).name;
    for (const ws of this.sockets((s) => s.name === them && s.challenge?.to === me)) {
      this.sit(ws, { ...this.seat(ws), challenge: undefined });
      this.send(ws, { t: 'notice', message: `${name} declined.` });
    }
    this.showSocial(them);
    this.showSocial(me);
  }

  private async accept(ws: WebSocket, me: string, them: string, deck: Deck, version: string) {
    const no = (message: string) => this.send(ws, { t: 'notice', message });
    if (version !== CARDS_VERSION) return this.send(ws, { t: 'error', code: 'version', message: 'The game and its server are on different versions. Reload, or try again soon.' });
    if (!validDeck(this.liveCtx(), deck)) return no('This kingdom cannot be played online.');
    const rival = this.sockets((s) => s.name === them && s.challenge?.to === me && Date.now() - s.challenge.at < CHALLENGE_MS)[0];
    if (!rival) {
      this.showSocial(me);
      return no('That challenge is gone.');
    }
    if (this.matches().some((m) => m.players.includes(me) || m.players.includes(them))) return no('One of you is already in a match.');
    const theirDeck = this.seat(rival).challenge!.deck;
    const [a, b] = [them, me].map((k) => this.profile(k)!);
    await this.start([rival, ws], [them, me], {
      decks: [theirDeck, this.ownDeck(me, deck)],
      names: [a.name, b.name],
      mmr: [a.mmr, b.mmr],
      avatars: [a.avatar ?? '', b.avatar ?? ''],
      titles: [a.title ?? '', b.title ?? ''],
    }, undefined, true);
  }

  private live(): LiveMatch[] {
    return this.matches().map((m) => ({
      id: m.id,
      names: m.setup.names,
      mmr: m.setup.mmr,
      avatars: m.setup.avatars,
      titles: m.setup.titles,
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
    const times = this.matches().flatMap((m) => [m.deadline, ...m.away.filter(Boolean).map((t) => t + AWAY_MS), ...(m.bot?.at ? [m.bot.at] : [])]);
    for (const ws of this.sockets((s) => !!s.queued && !s.casual)) times.push((this.seat(ws).since ?? 0) + BOT_WAIT_MS);
    if (times.length) await this.ctx.storage.setAlarm(Math.min(...times));
    else await this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    const now = Date.now();
    // an informal search waits for a person, who may take a while to see the link
    for (const ws of this.sockets((s) => !!s.queued && !s.casual)) {
      const seat = this.seat(ws);
      if (now - (seat.since ?? 0) >= BOT_WAIT_MS) await this.startBot(ws, seat.name!, seat.queued!);
    }
    for (const m of this.matches()) {
      const left = m.away.findIndex((t) => t && now - t >= AWAY_MS);
      if (left >= 0) {
        this.finish(m, left === 0 ? 1 : 0, 'left');
        continue;
      }
      if (m.bot?.at && now >= m.bot.at) {
        this.think(m.id);
        continue;
      }
      if (now < m.deadline) continue;
      const game = this.game(m);
      if (game.phase === 'placeKing') {
        this.cancel(m, toPlay(game));
        continue;
      }
      const action: Action = { type: 'endTurn' };
      if (!this.play(m, action)) this.finish(m, game.active === 0 ? 1 : 0, 'timeout');
    }
    await this.schedule();
  }
}
