/**
 * End-to-end check of a running server: two players sign up, get matched, play a whole game with the
 * computer choosing their moves, and a third watches. Needs Node 22 and `npm run dev` in this folder.
 *   npx vite-node server/e2e.ts
 */
import { chooseActions } from '../src/engine/ai';
import { apply, newGame } from '../src/engine/game';
import type { GameState, Side } from '../src/engine/types';
import { CARDS_VERSION, ONLINE_CTX, type ClientMessage, type ServerMessage } from '../src/net/protocol';
import { randomDeck } from '../src/engine/ai';
import { onBoard } from '../src/net/settings';

const URL_ = process.env.SERVER ?? 'http://127.0.0.1:8787';
const ORIGIN = 'http://localhost:5173';
const run = Math.random().toString(36).slice(2, 7);
let failures = 0;
const check = (ok: unknown, what: string) => {
  console.log(`${ok ? 'ok ' : 'FAIL'} ${what}`);
  if (!ok) failures++;
};

async function account(path: 'register' | 'login', name: string, password: string) {
  const res = await fetch(`${URL_}/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN }, body: JSON.stringify({ name, password }) });
  return { status: res.status, body: (await res.json()) as { token?: string; error?: string } };
}

class Client {
  inbox: ServerMessage[] = [];
  private waiting: (() => void)[] = [];
  ws: WebSocket;
  open: Promise<void>;
  constructor() {
    this.ws = new WebSocket(URL_.replace(/^http/, 'ws') + '/ws', { headers: { Origin: ORIGIN } } as unknown as string[]);
    this.open = new Promise((ok, bad) => {
      this.ws.onopen = () => ok();
      this.ws.onerror = () => bad(new Error('could not connect'));
    });
    this.ws.onmessage = (e) => {
      this.inbox.push(JSON.parse(String(e.data)));
      this.waiting.splice(0).forEach((f) => f());
    };
  }
  send(m: ClientMessage) {
    this.ws.send(JSON.stringify(m));
  }
  async next<T extends ServerMessage['t']>(t: T): Promise<Extract<ServerMessage, { t: T }>> {
    for (let i = 0; i < 400; i++) {
      const at = this.inbox.findIndex((m) => m.t === t);
      if (at >= 0) return this.inbox.splice(at, 1)[0] as Extract<ServerMessage, { t: T }>;
      await new Promise<void>((ok) => {
        this.waiting.push(ok);
        setTimeout(ok, 25);
      });
    }
    throw new Error(`no "${t}" message`);
  }
}

async function signedIn(token: string) {
  const c = new Client();
  await c.open;
  c.send({ t: 'hello', token });
  const hi = await c.next('welcome');
  check(hi.me, `signed in as ${hi.me?.name}`);
  return c;
}

async function main() {
  const a = await account('register', `alice_${run}`, 'correct horse');
  const b = await account('register', `bruno_${run}`, 'battery staple');
  check(a.body.token && b.body.token, 'two accounts created');
  check((await account('register', `ALICE_${run}`, 'something else')).status === 400, 'a taken name is refused');
  check((await account('login', `alice_${run}`, 'wrong password')).status === 400, 'a wrong password is refused');
  check((await account('login', `alice_${run}`, 'correct horse')).body.token, 'signing in works');
  const forbidden = await fetch(`${URL_}/api/login`, { method: 'POST', headers: { Origin: 'https://example.com' }, body: '{}' });
  check(forbidden.status === 403, 'other websites are refused');

  const stranger = new Client();
  await stranger.open;
  stranger.send({ t: 'queue', deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
  check((await stranger.next('error')).code === 'signin', 'queuing needs an account');

  const p = [await signedIn(a.body.token!), await signedIn(b.body.token!)];
  p[0].send({ t: 'queue', deck: randomDeck(ONLINE_CTX), version: 'old' });
  check((await p[0].next('error')).code === 'version', 'an old build is refused');
  p[0].send({ t: 'queue', deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
  await p[0].next('queued');
  p[1].send({ t: 'queue', deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
  const starts = [await p[0].next('start'), await p[1].next('start')];
  check(starts[0].match === starts[1].match && starts[0].side === 0 && starts[1].side === 1, 'the two are matched');

  const ctx = onBoard(ONLINE_CTX, starts[0].board);
  let game: GameState = newGame(ctx, starts[0].decks, starts[0].seed).state;
  const match = starts[0].match;
  check(game.obstacles.length > 0 && game.units.length === 0, `the board starts with ${game.obstacles.length} obstacles`);

  // out of turn: the server answers with the true story
  const idle = (game.active === 0 ? 1 : 0) as Side;
  p[idle].send({ t: 'action', match, n: 0, action: { type: 'placeKing', x: 0 } });
  check((await p[idle].next('resync')).actions.length === 0, 'moving out of turn is refused');

  const watcher = new Client();
  await watcher.open;
  watcher.send({ t: 'hello', token: null });
  watcher.send({ t: 'list' });
  const listed = await watcher.next('matches');
  check(listed.list.some((m) => m.id === match), 'the match is listed to watch');
  watcher.send({ t: 'watch', match });
  const seen = await watcher.next('watching');
  let watched: GameState = newGame(ctx, seen.decks, seen.seed).state;

  let n = 0;
  let dropped = false;
  while (game.phase !== 'over' && n < 900) {
    const side = game.active;
    for (const action of chooseActions(ctx, game, 'normal')) {
      if (game.phase === 'over' || game.active !== side) break;
      p[side].send({ t: 'action', match, n, action });
      game = apply(ctx, game, action).state;
      const other = await p[side === 0 ? 1 : 0].next('action');
      const forWatcher = await watcher.next('action');
      if (other.n !== n || forWatcher.n !== n) check(false, `action ${n} relayed in order`);
      watched = apply(ctx, watched, forWatcher.action).state;
      n++;
    }
    if (!dropped && n > 6 && game.phase === 'play') {
      dropped = true;
      p[1].ws.close();
      await new Promise((ok) => setTimeout(ok, 300));
      p[1] = await signedIn(b.body.token!);
      const back = await p[1].next('start');
      check(back.match === match && back.actions.length === n && back.side === 1, 'a dropped player gets the match back');
    }
  }
  check(game.phase === 'over', `the game finished after ${n} actions`);
  check(JSON.stringify(watched) === JSON.stringify(game), 'the watcher saw the same board');
  const over = [await p[0].next('over'), await p[1].next('over')];
  check(over[0].winner === game.winner && over[0].reason === 'king', `side ${over[0].winner} won by taking the king`);
  const [w, l] = game.winner === 0 ? over[0].mmr : [over[0].mmr[1], over[0].mmr[0]];
  check(w === 674 && l === 526, `MMR moved to ${w} and ${l}`);
  const gains = [over[0].gain!, over[1].gain!];
  check(gains[game.winner!].xp === 100 && gains[game.winner!].crowns === 1, `the winner got ${gains[game.winner!].xp} XP and ${gains[game.winner!].crowns} Crown`);
  check(gains[1 - game.winner!].xp === 40 && gains[1 - game.winner!].crowns === 0, 'the loser got 40 XP and no Crown');

  // shared settings and the shop
  p[0].send({ t: 'config', config: { width: 8, height: 9, obstacles: 20, rewards: [] } });
  p[0].inbox.length = 0;
  p[0].send({ t: 'buy', back: 'regal' });
  const after = (await p[0].next('welcome')).me!;
  check(!after.backs.includes('regal'), `a card back you cannot afford is refused (${after.purse.crowns} Crowns)`);
  check(!p[1].inbox.some((m) => m.t === 'config'), 'only the admin can change the board');
  const boss = await account('register', 'jaredartt', 'local test only');
  const token = boss.body.token ?? (await account('login', 'jaredartt', 'local test only')).body.token!;
  const admin = await signedIn(token);
  admin.send({ t: 'config', config: { width: 8, height: 9, obstacles: 20, rewards: [{ level: 2, crowns: 2 }] } });
  const shared = await p[1].next('config');
  check(shared.config.width === 8 && shared.config.height === 9, 'the admin changes the board for everyone');
  const big = [];
  for (const c of p) c.send({ t: 'queue', deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
  big.push(await p[0].next('start'), await p[1].next('start'));
  check(JSON.stringify(big[0].board) === JSON.stringify(big[1].board) && big[0].board.width === 8, 'the next match uses the new board');
  p[0].send({ t: 'resign', match: big[0].match });
  await p[0].next('over');
  await p[1].next('over');
  admin.send({ t: 'config', config: { width: 4, height: 5, obstacles: 12, rewards: shared.config.rewards } });
  await p[1].next('config');
  p[0].inbox.length = 0;
  admin.ws.close();

  // and a second match, to resign
  p[0].send({ t: 'queue', deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
  await p[0].next('queued');
  p[1].send({ t: 'queue', deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
  const again = await p[0].next('start');
  p[0].send({ t: 'resign', match: again.match });
  const gave = await p[1].next('over');
  check(gave.reason === 'resign' && gave.winner === 1, 'resigning ends the match');

  [...p, watcher, stranger].forEach((c) => c.ws.close());
  console.log(failures ? `${failures} FAILED` : 'all good');
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
