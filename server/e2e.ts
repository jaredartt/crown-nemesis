/**
 * End-to-end check of a running server: two players sign up, get matched, play a whole game with the
 * computer choosing their moves, and a third watches. Needs Node 22 and `npm run dev` in this folder.
 *   npx vite-node server/e2e.ts
 */
import { toPlay } from '../src/engine/query';
import { chooseActions } from '../src/engine/ai';
import { apply, newGame } from '../src/engine/game';
import type { GameState, Side } from '../src/engine/types';
import { CARDS_VERSION, ONLINE_CTX, type ClientMessage, type ServerMessage } from '../src/net/protocol';
import { randomDeck } from '../src/engine/ai';
import { onBoard } from '../src/net/settings';
import { MATCHES_LISTED, flipReplay, recorded, stateAt, turnStops, type Replay } from '../src/net/social';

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
  check(!(await p[0].next('queued')).invite, 'a ranked search has no link to send round');
  p[1].send({ t: 'queue', deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
  const starts = [await p[0].next('start'), await p[1].next('start')];
  check(/^[A-Za-z0-9]{16}$/.test(starts[0].match), 'a match has an ID of 16 letters and numbers');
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
    const side = toPlay(game); // a thrown card's landing is chosen by whoever set the trap, on turn or not
    for (const action of chooseActions(ctx, game, 'normal')) {
      if (game.phase === 'over' || toPlay(game) !== side) break;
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

  // a draw: offered, turned down, offered by the other and taken
  for (const c of p) c.inbox.length = 0;
  p[0].send({ t: 'queue', deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
  await p[0].next('queued');
  p[1].send({ t: 'queue', deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
  const even = [await p[0].next('start'), await p[1].next('start')];
  for (const c of p) c.inbox.length = 0; // the match before may still have been signing off
  const table = onBoard(ONLINE_CTX, even[0].board);
  let at = newGame(table, even[0].decks, even[0].seed).state;
  for (let n = 0; n < 2; n++) {
    const who: Side = at.active;
    const action = { type: 'placeKing' as const, x: 1 };
    at = apply(table, at, action).state;
    p[who].send({ t: 'action', match: even[0].match, n, action });
    await p[who === 0 ? 1 : 0].next('action');
  }
  p[0].send({ t: 'draw', match: even[0].match, accept: true });
  check((await p[1].next('draw')).state === 'offered', 'the rival hears a draw was offered');
  p[1].send({ t: 'draw', match: even[0].match, accept: false });
  check((await p[0].next('draw')).state === 'declined', 'and can turn it down');
  p[0].send({ t: 'draw', match: even[0].match, accept: true });
  await new Promise((ok) => setTimeout(ok, 300));
  check(!p[1].inbox.some((m) => m.t === 'draw'), 'only one offer a turn');
  p[1].send({ t: 'draw', match: even[0].match, accept: true });
  await p[0].next('draw');
  p[0].send({ t: 'draw', match: even[0].match, accept: true });
  const tied = [await p[0].next('over'), await p[1].next('over')];
  check(tied[0].winner === null && tied[0].reason === 'draw', 'a draw both want ends the match');
  check(tied[0].mmr.join() === even[0].mmr.join() && tied[1].gain, 'a draw moves no MMR and pays both');

  // informal: found like a ranked match, pays as usual, and moves no MMR
  for (const c of p) c.inbox.length = 0;
  p[0].send({ t: 'queue', deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION, casual: true });
  await p[0].next('queued');
  p[1].send({ t: 'queue', deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
  await p[1].next('queued');
  await new Promise((ok) => setTimeout(ok, 300));
  check(!p[1].inbox.some((m) => m.t === 'start'), 'ranked and informal players are not paired');
  p[1].send({ t: 'unqueue' });
  p[1].send({ t: 'queue', deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION, casual: true });
  const casual = [await p[0].next('start'), await p[1].next('start')];
  check(casual[0].casual && casual[0].match === casual[1].match, 'two informal players are matched');
  p[0].send({ t: 'resign', match: casual[0].match });
  const loose = [await p[0].next('over'), await p[1].next('over')];
  check(loose[0].mmr.join() === casual[0].mmr.join() && loose[1].gain, 'an informal match moves no MMR and still pays');

  // the same two again: asked by one, agreed by the other, and nothing at stake
  const again2 = (i: number, match: string) => p[i].send({ t: 'rematch', match, deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
  again2(0, casual[0].match);
  check((await p[1].next('rematch')).state === 'offered', 'the rival hears that a rematch is wanted');
  again2(1, casual[0].match);
  const second = [await p[0].next('start'), await p[1].next('start')];
  check(second[0].casual && second[0].match === second[1].match && second[0].match !== casual[0].match, 'both agreeing starts a rematch that moves no MMR');
  p[0].send({ t: 'resign', match: second[0].match });
  await p[0].next('over');
  await p[1].next('over');
  p[0].send({ t: 'leave' });
  check((await p[1].next('rematch')).state === 'gone', 'walking away from the result says so');
  again2(1, second[0].match);
  check((await p[1].next('rematch')).state === 'gone', 'and no rematch can be had with who left');

  // left waiting long enough, you get a computer: it can be met once more, and then no more
  const carol = await account('register', `carol_${run}`, 'correct horse');
  const c = await signedIn(carol.body.token!);
  c.send({ t: 'queue', deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
  await c.next('queued');
  await new Promise((ok) => setTimeout(ok, 11_000));
  const machine = await c.next('start');
  check(machine.bot === 1 && !machine.again, `after a wait, a computer (${machine.names[1]}) takes the other chair`);
  const meet = (match: string) => c.send({ t: 'rematch', match, deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
  c.send({ t: 'resign', match: machine.match });
  await c.next('over');
  meet(machine.match);
  const encore = await c.next('start');
  check(encore.again && encore.names[1] === machine.names[1] && JSON.stringify(encore.decks[1]) === JSON.stringify(machine.decks[1]), 'a rematch is the same computer with the same cards');
  c.send({ t: 'resign', match: encore.match });
  await c.next('over');
  meet(encore.match);
  check((await c.next('rematch')).state === 'gone', 'and there is no third meeting');
  c.ws.close();

  await social(p, a.body.token!);

  [...p, watcher, stranger].forEach((c) => c.ws.close());
  console.log(failures ? `${failures} FAILED` : 'all good');
  process.exit(failures ? 1 : 0);
}

/** Friends, challenges, blocking and the recordings. */
async function social(p: Client[], aliceToken: string) {
  const [alice, bruno] = [`alice_${run}`, `bruno_${run}`];
  const clear = () => p.forEach((c) => (c.inbox.length = 0));
  /** The next message of a kind that says what is expected; older news is skipped. */
  const until = async <T extends ServerMessage['t']>(c: Client, t: T, ok: (m: Extract<ServerMessage, { t: T }>) => boolean) => {
    for (;;) {
      const m = await c.next(t);
      if (ok(m)) return m;
    }
  };
  const replay = async (id: string) => {
    const res = await fetch(`${URL_}/api/replay?id=${id}`, { headers: { Origin: ORIGIN } });
    return res.ok ? ((await res.json()) as Replay) : null;
  };
  clear();

  p[0].send({ t: 'find', q: `bruno_${run}` });
  const found = await p[0].next('found');
  check(found.list.length === 1 && found.list[0].name === bruno && found.list[0].relation === 'none', 'a player is found by name');
  p[0].send({ t: 'challenge', name: bruno, deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
  check((await p[0].next('notice')).message.includes('friends'), 'strangers cannot be challenged');

  p[0].send({ t: 'friend', name: bruno });
  await until(p[1], 'social', (m) => m.incoming.some((f) => f.name === alice));
  check(true, 'the friend request arrives');
  p[1].send({ t: 'friend', name: alice });
  const friends = await until(p[0], 'social', (m) => m.friends.length === 1);
  check(friends.friends[0].name === bruno && friends.friends[0].presence === 'online', 'accepted, and seen as online');

  p[0].send({ t: 'profile', name: bruno });
  const before = (await p[0].next('profile')).profile;
  check(before.relation === 'friend' && before.matches.length > 0, `their profile shows ${before.matches.length} past matches`);

  p[0].send({ t: 'challenge', name: bruno, deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
  await until(p[1], 'social', (m) => m.challenges.some((f) => f.name === alice));
  p[1].send({ t: 'decline', name: alice });
  check((await p[0].next('notice')).message.includes('declined'), 'a challenge can be turned down');

  /** A friendly match: challenged, accepted, played for a while and given up. */
  const duel = async (moves: number) => {
    clear();
    p[0].send({ t: 'challenge', name: bruno, deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
    await until(p[1], 'social', (m) => m.challenges.some((f) => f.name === alice));
    p[1].send({ t: 'accept', name: alice, deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
    const starts = [await p[0].next('start'), await p[1].next('start')];
    const ctx = onBoard(ONLINE_CTX, starts[0].board);
    let game = newGame(ctx, starts[0].decks, starts[0].seed).state;
    let n = 0;
    while (game.phase !== 'over' && n < moves) {
      const side = game.active;
      for (const action of chooseActions(ctx, game, 'normal')) {
        if (game.phase === 'over' || game.active !== side || n >= moves) break;
        p[side].send({ t: 'action', match: starts[0].match, n, action });
        game = apply(ctx, game, action).state;
        await p[side === 0 ? 1 : 0].next('action');
        n++;
      }
    }
    if (game.phase !== 'over') p[0].send({ t: 'resign', match: starts[0].match });
    const over = [await p[0].next('over'), await p[1].next('over')];
    return { id: starts[0].match, start: starts[0], game, n, over };
  };

  const first = await duel(30);
  check(first.start.friendly && !first.over[0].gain && first.over[0].mmr.join() === first.start.mmr.join(), 'a friendly match pays nothing and moves no MMR');
  const tape = (await replay(first.id))!;
  check(tape && tape.frames.length === first.n, `the recording holds all ${first.n} actions`);
  const last = stateAt(tape, tape.frames.length);
  const strip = (s: GameState) => JSON.stringify(recorded(s));
  check(strip(last) === strip(first.game), 'and ends on the same board as was played');
  // replaying the actions from scratch gives what was recorded, step by step
  const ctx = onBoard(ONLINE_CTX, first.start.board);
  let again = newGame(ctx, first.start.decks, first.start.seed).state;
  const same = tape.frames.every((f) => strip((again = apply(ctx, again, f.action).state)) === JSON.stringify(f.state));
  check(same, 'every step matches the rules');
  check(turnStops(tape).length > 2, `it can be skipped through by turns (${turnStops(tape).length} stops)`);
  const flipped = flipReplay(tape);
  check(flipped.names[0] === bruno && JSON.stringify(flipReplay(flipped).frames) === JSON.stringify(tape.frames), 'and seen from either side');

  const ids = [first.id];
  for (let i = 0; i < MATCHES_LISTED + 1; i++) ids.push((await duel(2)).id);
  clear();
  p[0].send({ t: 'profile', name: alice });
  const mine = (await p[0].next('profile')).profile;
  check(mine.lost >= MATCHES_LISTED && mine.streak === 0 && mine.won + mine.lost > mine.wins + mine.losses, `friendly matches count on the profile (${mine.won} won, ${mine.lost} lost)`);
  check(mine.matches.every((m) => m.side === 0 || m.side === 1), 'each recording says which chair was theirs');
  check(mine.relation === 'self' && mine.matches.length === MATCHES_LISTED && mine.matches[0].id === ids.at(-1), `the last ${MATCHES_LISTED} are listed, newest first`);
  check((await replay(ids.at(-1)!)) && (await replay(ids[0])), 'and an older one can still be watched by its ID');
  const none = await duel(0);
  check(!(await replay(none.id)), 'a match given up before the kings is not recorded');

  // a match link: the first to take it up plays, everyone after watches, and later it replays
  clear();
  p[0].send({ t: 'queue', deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION, casual: true });
  const link = (await p[0].next('queued')).invite!;
  check(/^[A-Za-z0-9]{16}$/.test(link), 'an informal search has a link');
  p[0].send({ t: 'unqueue' });
  p[0].send({ t: 'queue', deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION, casual: true });
  check((await p[0].next('queued')).invite === link, 'which stays the same until a match uses it');
  const passer = new Client();
  await passer.open;
  passer.send({ t: 'hello', token: null });
  passer.send({ t: 'open', match: link, version: CARDS_VERSION });
  check((await passer.next('invite')).name === alice, 'opening it says who is waiting');
  p[1].send({ t: 'open', match: link, deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
  const met = [await p[0].next('start'), await p[1].next('start')];
  check(met[0].match === link && met[1].match === link && met[0].casual, 'the first to take it up plays, under that ID');
  passer.send({ t: 'open', match: link, version: CARDS_VERSION });
  check((await passer.next('watching')).match === link, 'anyone after watches');
  const ground = onBoard(ONLINE_CTX, met[0].board);
  let board = newGame(ground, met[0].decks, met[0].seed).state;
  for (let i = 0; i < 6; i++) {
    const side = board.active;
    const action = chooseActions(ground, board, 'normal')[0];
    p[side].send({ t: 'action', match: link, n: i, action });
    board = apply(ground, board, action).state;
    await p[side === 0 ? 1 : 0].next('action');
  }
  clear();
  passer.inbox.length = 0;
  p[0].send({ t: 'look', match: link, trail: [{ at: 0, tile: [1, 2] }, { at: 400, tile: null }] });
  const seenBy = [await p[1].next('look'), await passer.next('look')];
  check(seenBy.every((m) => m.side === 0 && m.trail[0].tile!.join() === '1,2' && m.trail[1].tile === null), 'where a player points reaches the other and the watchers');
  passer.send({ t: 'look', match: link, trail: [{ at: 0, tile: [0, 0] }] });
  p[0].send({ t: 'look', match: link, trail: [{ at: 0, tile: [99, 0] }] });
  await new Promise((ok) => setTimeout(ok, 300));
  check(!p[1].inbox.some((m) => m.t === 'look'), 'a watcher cannot point, and nonsense is dropped');
  p[0].send({ t: 'resign', match: link });
  await p[1].next('over');
  check((await replay(link))?.id === link, 'and once it is over, the link replays it');
  passer.inbox.length = 0; // (it was also told to sign in before pointing)
  passer.send({ t: 'open', match: 'nothingAtAll1234', version: CARDS_VERSION });
  check((await passer.next('error')).code === 'gone', 'a link nobody is waiting on says so');
  passer.ws.close();

  clear();
  p[1].send({ t: 'block', name: alice });
  await until(p[1], 'social', (m) => m.blocked.includes(alice));
  await until(p[0], 'social', (m) => m.friends.length === 0);
  check(true, 'blocking ends the friendship');
  p[0].send({ t: 'find', q: bruno });
  check((await p[0].next('found')).list.length === 0, 'a blocked player cannot find who blocked them');
  p[0].send({ t: 'profile', name: bruno });
  check((await p[0].next('notice')).message.includes('No player'), 'nor open their profile');
  p[0].send({ t: 'friend', name: bruno });
  check((await p[0].next('notice')).message.includes('No player'), 'nor add them');
  p[1].send({ t: 'unblock', name: alice });
  await until(p[1], 'social', (m) => m.blocked.length === 0);
  p[0].send({ t: 'find', q: bruno });
  check((await p[0].next('found')).list.length === 1, 'unblocking undoes it');

  // closing the game takes the challenge with it
  p[0].send({ t: 'friend', name: bruno });
  await until(p[1], 'social', (m) => m.incoming.length === 1);
  p[1].send({ t: 'friend', name: alice });
  await until(p[0], 'social', (m) => m.friends.length === 1);
  clear();
  p[0].send({ t: 'challenge', name: bruno, deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
  await until(p[1], 'social', (m) => m.challenges.length === 1);
  p[0].ws.close();
  await until(p[1], 'social', (m) => m.challenges.length === 0 && m.friends[0]?.presence === 'offline');
  check(true, 'leaving withdraws the challenge and shows you offline');
  p[0] = await signedIn(aliceToken);

  // your name and bio are yours to change; friends and history follow
  clear();
  const zed = `zed_${run}`;
  p[0].send({ t: 'edit', name: bruno.toUpperCase(), bio: '' });
  check((await p[0].next('edited')).error.includes('taken'), "nobody can take another player's name");
  p[0].send({ t: 'edit', name: zed, bio: '  Likes\n\ncrowns.  ' });
  check((await p[0].next('edited')).error === '', 'a name and bio are saved');
  await until(p[1], 'social', (m) => m.friends.some((f) => f.name === zed));
  p[1].send({ t: 'profile', name: zed });
  const renamed = (await p[1].next('profile')).profile;
  check(renamed.bio === 'Likes crowns.' && renamed.matches.length === MATCHES_LISTED && renamed.relation === 'friend', 'friends see the new name, bio and the same history');
  check((await account('login', zed, 'correct horse')).body.token, 'signing in goes by the new name');
  check((await account('register', alice, 'correct horse')).status === 400, 'the old name stays theirs');
  p[0].send({ t: 'edit', name: alice, bio: '' });
  check((await p[0].next('edited')).error === '', 'and they can have it back');
  await until(p[1], 'social', (m) => m.friends.some((f) => f.name === alice));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
