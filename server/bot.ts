/**
 * A stand-in opponent for trying the online screens by hand: signs up, queues and plays using the
 * computer's brain. `npx vite-node server/bot.ts` (Node 22, with `npm run dev` running here).
 */
import { chooseActions, randomDeck } from '../src/engine/ai';
import { apply, newGame } from '../src/engine/game';
import type { Action, GameState, Side } from '../src/engine/types';
import { CARDS_VERSION, ONLINE_CTX, type ClientMessage, type ServerMessage } from '../src/net/protocol';

const URL_ = process.env.SERVER ?? 'http://127.0.0.1:8787';
const ORIGIN = 'http://localhost:5173';
const name = process.env.BOT ?? `bot_${Math.random().toString(36).slice(2, 6)}`;
const pause = Number(process.env.PAUSE ?? 1500);

const res = await fetch(`${URL_}/api/register`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN }, body: JSON.stringify({ name, password: 'practice-only-1' }) });
const { token } = (await res.json()) as { token: string };
const ws = new WebSocket(URL_.replace(/^http/, 'ws') + '/ws', { headers: { Origin: ORIGIN } } as unknown as string[]);
const send = (m: ClientMessage) => ws.send(JSON.stringify(m));

let game: GameState | null = null;
let side: Side = 0;
let match = '';
let n = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

function think() {
  clearTimeout(timer);
  if (!game || game.phase === 'over' || game.active !== side) return;
  timer = setTimeout(() => {
    if (!game || game.active !== side) return;
    const action: Action = chooseActions(ONLINE_CTX, game, 'normal')[0];
    const next = apply(ONLINE_CTX, game, action).state;
    send({ t: 'action', match, n, action });
    game = next;
    n++;
    think();
  }, pause);
}

ws.onopen = () => send({ t: 'hello', token });
ws.onmessage = (e) => {
  const m = JSON.parse(String(e.data)) as ServerMessage;
  if (m.t === 'welcome' && !game) send({ t: 'queue', deck: randomDeck(ONLINE_CTX), version: CARDS_VERSION });
  if (m.t === 'start') {
    ({ side, match } = m);
    game = newGame(ONLINE_CTX, m.decks, m.seed).state;
    for (const a of m.actions) game = apply(ONLINE_CTX, game, a).state;
    n = m.actions.length;
    console.log(`${name}: playing ${m.names[side === 0 ? 1 : 0]} as side ${side}`);
    think();
  }
  if (m.t === 'action' && game && m.n === n) {
    game = apply(ONLINE_CTX, game, m.action).state;
    n++;
    think();
  }
  if (m.t === 'over') {
    console.log(`${name}: ${m.winner === side ? 'won' : 'lost'} (${m.reason})`);
    process.exit(0);
  }
  if (m.t === 'error') console.log(`${name}: ${m.message}`);
};
setTimeout(() => process.exit(0), Number(process.env.LIFE ?? 600_000));
