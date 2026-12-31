/** Drives a match: what is selected, what gets highlighted, when the computer plays. */
import { create } from 'zustand';
import type { Gain } from '../net/season';
import { LESSONS, TUTORIAL_CTX, tutorialLibrary, tutorialStart } from './tutorial';
import { LIFE_PER_TILE, tilesOf } from '../engine/obstacles';
import { setEnding, setTraining, sfx } from '../audio/audio';
import { nextMove } from '../bot/client';
import { weightsOf } from '../data/botWeights';
import { botTakesDraw, randomDeck } from '../engine/ai';
import { apply, newGame } from '../engine/game';
import { botName } from '../net/mmr';
import { mirrorAction, mirrorEvent, mirrorState } from '../engine/mirror';
import { withoutLuck } from '../engine/rules';
import {
  abilityOptions, attackTargets, canAct, cardOf, critChance, dist, distTo, hasKeyword, itemTargets, maxLife, obstacleAt, obstacleById, obstacleTargets, parryChance, protectTargets, reachable, reaches, stat, summonTiles, threatTiles, throwTiles, toPlay, unitAt, unitById,
} from '../engine/query';
import type { Action, Ctx, GameEvent, GameState, Side, Unit } from '../engine/types';
import { askRematch, fetchReplay, hasSession, listenToMatches, openInvite, send, unchallenge } from '../net/client';
import { forgetArrival } from '../net/arrival';
import { online as serverUp } from '../net/config';
import { ctxWith } from '../net/custom';
import { type ChatLine, type MatchSetup, type OverReason, type ServerMessage } from '../net/protocol';
import { onBoard } from '../net/settings';
import { flipReplay, stateAt, turnStops, type Replay } from '../net/social';
import type { Banner, DuelSide, Stage, Tile } from '../scene/stage';
import type { MarkKind } from '../scene/meshes';
import { currentCtx, deckProblem, libraryWith, useApp } from './app';
import { forgetLooks, noteLook, playLook } from './looks';
import { cancelIntro, playIntro, type Fighter } from './intro';
import { addEntries, describeAction, type HistoryEntry } from './history';
import { abilityName, cardName, moveNameOf } from '../lang/card';
import { faceOf } from '../data/faces';
import { specialsOf } from '../engine/describe';
import { tr } from '../lang';

export interface PreviewRef {
  // a unit on the board has a uid, a history line an entry, a card in your hand neither
  cardId: string;
  uid?: number;
  entry?: number; // the history line it was opened from
}

/** A card being dragged from the hand. `over` is the tile under the pointer, if it may be dropped there. */
export interface Drag {
  cardId: string;
  king: boolean;
  x: number;
  y: number;
  lean: number;
  touch: boolean;
  over: Tile | null;
  swap: boolean; // over the Swap button, to be traded if let go
}

export type Selection =
  | { kind: 'hand'; cardId: string; target: number | null }
  | {
      kind: 'unit';
      uid: number;
      mode: 'move' | 'walk' | 'menu' | 'attack' | 'ability' | 'protect'; // 'walk' is 'move' with the orders put away
      to: Tile; // where it will act from
      target: number | null; // locked unit
      also?: number | null; // the second one, for abilities that take two
      tile: Tile | null; // locked tile (abilities)
    };

/** Life before a fight, as expected after it, and the least and most the rolls could leave. */
export interface ForecastSide {
  uid: number;
  name: string;
  before: number;
  after: number;
  low: number;
  high: number;
  max: number;
  cardId: string | null; // null for a rock
  damage: number | null; // of each blow; null when it cannot strike back
  blows: number;
  hit: number | null; // per cent
  crit: number | null; // per cent
}

export interface Forecast {
  attacker: ForecastSide;
  defender: ForecastSide;
  counter: boolean;
  strikesFirst: boolean; // the target answers before the blow lands
  spread: number; // every blow lands up to this far above or below
}

/** A match against another person, or one being watched. */
export interface OnlineMatch {
  match: string;
  side: Side | null; // the chair you sit in on the server; null when watching
  names: [string, string]; // bottom of the board, top
  mmr: [number, number];
  bot: boolean; // the other chair is a computer
  avatars: [string, string];
  titles: [string, string];
  friendly?: boolean; // a challenge between friends
  casual?: boolean; // informal: MMR stays put
  ended: { reason: OverReason; delta: number; gain?: Gain } | null;
  rematch?: 'asked' | 'offered' | 'gone'; // where a rematch stands, after the match
}

/** A recorded match being watched. `at` counts the actions already played. */
export interface Playback {
  data: Replay;
  at: number;
  playing: boolean;
  speed: 1 | 2;
}

interface BattleState {
  online: OnlineMatch | null;
  replay: Playback | null; // watched like any match, from a recording instead of the server
  ctx: Ctx;
  state: GameState | null; // the truth (hand and coins update from this at once)
  shown: GameState | null; // updated once the animation has caught up
  busy: boolean;
  selection: Selection | null;
  hover: Tile | null;
  hoverCard: PreviewRef | null;
  pinned: PreviewRef | null;
  tracked: number | null; // the unit last clicked: its tiles stay marked until something else is clicked
  looked: number | null; // the obstacle last clicked: its health stays up
  forecast: Forecast | null;
  banner: (Banner & { key: number }) | null;
  duel: [DuelSide, DuelSide] | null;
  history: HistoryEntry[];
  chat: ChatLine[]; // of an online match, with chairs as you see them
  swapping: boolean; // "Swap" was pressed and the next hand card is traded
  clock: number | null; // seconds left, only once your turn is nearly out of time
  drag: Drag | null;
  touch: boolean; // the last press was a finger, so cards open by holding them
  held: PreviewRef | null; // the card a finger is resting on
  listed: number | null; // the card whose moves are listed, after Action
  coach: { step: number; miss: number; read?: boolean } | null; // in the training battle: the lesson, wrong tries at it, and whether its line was tapped
  rival: { name: string; avatar: string } | null; // who you face offline; online, the match says
  paused: boolean; // the pause menu is up
  offer: 'mine' | 'theirs' | null; // a draw waiting for an answer
  offered: number; // the turn you last asked for one
  gaveUp: boolean; // you forfeited a match against the computer
  timedOut: OverReason | null; // how the clock ended a match against the computer
  idle: number; // your turns in a row that ran out with nothing done
  again: boolean; // this is the rematch a computer allows, so there is no other
}

const initial = (): BattleState => ({
  listed: null,
  online: null,
  replay: null,
  ctx: currentCtx(),
  state: null,
  shown: null,
  busy: false,
  selection: null,
  hover: null,
  hoverCard: null,
  pinned: null,
  tracked: null,
  looked: null,
  forecast: null,
  banner: null,
  duel: null,
  history: [],
  chat: [],
  swapping: false,
  clock: null,
  drag: null,
  touch: window.matchMedia?.('(pointer: coarse)').matches ?? false,
  held: null,
  coach: null,
  rival: null,
  paused: false,
  offer: null,
  offered: -1,
  gaveUp: false,
  timedOut: null,
  idle: 0,
  again: false,
});

export const useBattle = create<BattleState>(initial);
const get = useBattle.getState;
const set = useBattle.setState;

let stage: Stage | null = null;
let session = 0;
let bannerKey = 0;
let entryId = 0;

useBattle.subscribe(({ shown, replay, online }) => {
  const decided = !replay && shown?.phase === 'over' && shown.winner !== null; // a draw has no jingle
  stage?.setOver(!replay && shown?.phase === 'over');
  setEnding(decided ? (shown.winner === 0 || online?.side === null ? 'victory' : 'defeat') : null);
});

export function attachStage(s: Stage) {
  stage = s;
  if (import.meta.env.DEV) Object.assign(window, { cnStage: s });
  listenToMatches(fromServer);
  s.on = {
    hover: hoverTile,
    click: clickTile,
    hold: holdTile,
    release: releaseHold,
    cancel,
    grab: grabbable,
    lift: liftUnit,
    drop: (tile) => void dropUnit(tile),
    banner: (b) => set({ banner: { ...b, key: ++bannerKey } }),
    duel: (duel) => set({ duel }),
  };
}

/** Who you played last against the computer, for a rematch. */
let lastRival: { deck: ReturnType<typeof randomDeck>; name: string; avatar: string } | null = null;

export function startBattle(again?: typeof lastRival) {
  if (!stage) return;
  const app = useApp.getState();
  const ctx = currentCtx();
  const deck = app.decks.find((d) => d.id === app.activeDeck) ?? app.decks[0];
  if (deckProblem(ctx, deck)) return app.fixDeck();
  unchallenge(); // a friend can't pull you out of a match you have started
  session++;
  let rival = again?.deck ?? randomDeck(ctx);
  for (let i = 0; i < 8 && !again && rival.kingId === deck.kingId; i++) rival = randomDeck(ctx);
  const seed = (Math.random() * 2 ** 31) | 0;
  const state = newGame(ctx, [deck, rival], seed).state;
  canon = null;
  stage.reset();
  stage.ctx = ctx;
  stage.setBoard(ctx.rules.width, ctx.rules.height, seed);
  stage.duels = app.duels;
  stage.turnText = ['Your turn', "Rival's turn"];
  stage.backs = [deck.back, undefined];
  void stage.prepare();
  stage.sync(state);
  // the computer plays under a name and a picture of its own, like anyone else
  const faces = Object.keys(ctx.lib);
  const bot = again ? { name: again.name, avatar: again.avatar } : { name: botName(Math.random()), avatar: faces[Math.floor(Math.random() * faces.length)] };
  lastRival = { deck: rival, ...bot };
  set({ ...initial(), ctx, state, shown: state, rival: bot, busy: true, again: !!again });
  startClock();
  stage.setMode('battle');
  app.go('battle');
  const mine = session;
  void playIntro(stage, fighter(ctx, app.player || 'You', app.avatar, deck.kingId), fighter(ctx, bot.name, bot.avatar, rival.kingId)).then(() => {
    if (mine !== session) return;
    set({ busy: false });
    refresh();
    if (state.active === 0) announce('Your turn', 0);
    else {
      announce("Rival's turn", 1);
      void enemyTurn(1100);
    }
  });
}

/** One side of the screen before a match: their own picture if they chose one, else their king. */
const fighter = (ctx: Ctx, name: string, avatar: string, kingId: string, more?: Pick<Fighter, 'mmr' | 'title'>): Fighter => ({
  name,
  face: ctx.lib[avatar] ?? ctx.lib[kingId],
  king: ctx.lib[kingId],
  ...more,
});

/** The training battle: everything is set up in advance and the rival follows a script. */
export function startTutorial() {
  unchallenge();
  if (!stage) return;
  const app = useApp.getState();
  session++;
  canon = null;
  stopClock();
  const state = tutorialStart();
  const ctx = { ...TUTORIAL_CTX, lib: tutorialLibrary(libraryWith(app.edits)) };
  stage.reset();
  stage.ctx = ctx;
  stage.setBoard(ctx.rules.width, ctx.rules.height, 7);
  stage.duels = app.duels;
  stage.turnText = ['Your turn', "Rival's turn"];
  stage.backs = [];
  void stage.prepare();
  stage.sync(state);
  set({ ...initial(), ctx, state, shown: state, coach: { step: 0, miss: 0 }, rival: { name: 'Sparring Bot', avatar: state.players[1].kingId }, busy: true });
  stage.setMode('battle');
  app.go('battle');
  const mine = session;
  void playIntro(stage, fighter(ctx, app.player || 'You', app.avatar, state.players[0].kingId), fighter(ctx, 'Sparring Bot', '', state.players[1].kingId)).then(() => {
    if (mine !== session) return;
    set({ busy: false });
    refresh();
  });
}

export function nextLesson() {
  const { coach } = get();
  if (!coach || coach.step >= LESSONS.length - 1) return;
  set({ coach: { step: coach.step + 1, miss: 0 } });
  refresh();
}

/** Wuzu's line has been read: they get out of the way, and stay there if the board is busy for a moment. */
export function readLesson() {
  const { coach } = get();
  if (!coach) return;
  set({ coach: { ...coach, read: true } });
  refresh(); // the square to tap starts breathing only now
}

/** An upright phone, where Wuzu's line waits in the middle of the screen to be read. */
export const COACH_PHONE = '(max-width: 899px) and (orientation: portrait)';

/** The one thing to press next in the training battle. Everything else is grayed out and does nothing. */
export interface Press {
  say: string; // what Wuzu says; {it} is filled with the name below
  it?: string;
  tile?: [number, number]; // on the board
  hand?: string[]; // cards in your hand
  button?: 'move' | 'action' | 'attack' | 'ability' | 'defend' | 'confirm' | 'end' | 'swap';
}

export function coachPress(): Press | null {
  const { coach, selection: sel, shown, listed, busy, ctx } = get();
  if (!coach || busy || !shown) return null;
  const o = LESSONS[coach.step].order;
  if (!o) return null;
  const card = (id: string) => ctx.lib[id];
  if (o.do === 'king') {
    const id = shown.players[0].kingId;
    return { say: 'Drag {it} from the bottom onto the glowing tile.', it: cardName(card(id)), hand: [id], tile: o.tile };
  }
  if (o.do === 'summon') return { say: 'Drag {it} onto the glowing tile.', it: cardName(card(o.card)), hand: [o.card], tile: o.tile };
  if (o.do === 'end') return { say: 'Tap {end}.', button: 'end' };
  if (o.do === 'swap')
    return sel?.kind === 'hand' ? { say: 'Now tap {swap}.', button: 'swap', hand: [sel.cardId] } : { say: 'Tap a card you don’t want.', hand: shown.players[0].hand };

  const unit = shown.units.find((u) => u.owner === 0 && u.cardId === o.who);
  if (!unit) return null;
  if (sel?.kind !== 'unit' || sel.uid !== unit.uid) return { say: 'Tap {it} on the board.', it: cardName(card(o.who)), tile: [unit.x, unit.y] };
  if (o.from && (sel.to.x !== o.from[0] || sel.to.y !== o.from[1]))
    return sel.mode === 'walk' ? { say: 'Now tap the glowing tile to walk there.', tile: o.from } : { say: 'Tap {move} to walk.', button: 'move' };
  if (sel.mode === 'menu' || sel.mode === 'move') {
    if (o.do === 'defend') return { say: 'Tap {protect}.', button: 'defend' };
    if (listed !== sel.uid) return { say: 'Tap {action} to see the moves.', button: 'action' };
    return o.do === 'attack'
      ? { say: 'Tap {it}, the attack.', it: moveNameOf(card(o.who), faceOf(card(o.who)).moveName), button: 'attack' }
      : { say: 'Tap {it}, the special move.', it: specialsOf(ctx, card(o.who)).find((p) => p.ability?.kind === 'ability')?.name ?? '', button: 'ability' };
  }
  const aim = typeof o.on === 'number' ? shown.obstacles.find((x) => x.uid === o.on) : shown.units.find((u) => u.cardId === o.on);
  if (sel.mode === 'protect' || sel.target === null)
    return aim ? { say: typeof o.on === 'number' ? 'Now tap the rock.' : 'Now tap {it}.', it: typeof o.on === 'number' ? undefined : cardName(card(o.on)), tile: [aim.x, aim.y] } : null;
  return { say: 'Tap {confirm}.', button: 'confirm' };
}

/** Is this card in your hand one the lesson does not ask for? */
const heldBack = (cardId: string) => {
  const press = coachPress();
  return !!press && !press.hand?.includes(cardId);
};

export const setListed = (listed: number | null) => {
  if (get().listed === listed) return;
  set({ listed });
  if (get().coach) refresh();
};

/** In the training battle only the order being taught goes through; then the rival plays its part. */
async function coached(actions: Action[]) {
  const mine = session;
  const { coach, state } = get();
  const lesson = LESSONS[coach!.step];
  const from = lesson.order && 'from' in lesson.order ? lesson.order.from : undefined; // later steps count on it
  const walked = !from || actions.some((a) => a.type === 'move' && a.x === from[0] && a.y === from[1]);
  if (!walked || !lesson.wants?.(actions[actions.length - 1], state!)) {
    // not what was asked: put everything back and point again
    stage!.setPath(null);
    stage!.sync(state!);
    sfx('back');
    set({ selection: null, forecast: null, pinned: null, coach: { ...coach!, miss: coach!.miss + 1 } });
    return refresh();
  }
  await perform(actions);
  for (const action of lesson.rival?.(get().state!) ?? []) {
    if (mine !== session) return;
    set({ busy: true });
    await wait(BEAT);
    await perform([action]);
  }
  if (mine !== session || get().state?.phase === 'over') return;
  set({ coach: { step: coach!.step + 1, miss: 0 } });
  refresh();
}

const announce = (text: string, side: 0 | 1) => set({ banner: { text, side, kind: 'turn', key: ++bannerKey } });

/** Leaving a match against a person gives it up. */
export function leaveBattle() {
  const { online, coach, replay } = get();
  if (online && online.side !== null && !online.ended) send({ t: 'resign', match: online.match });
  if (online && !replay) send({ t: 'leave' }); // and stop hearing its chat
  session++;
  lane = Promise.resolve();
  cancelIntro();
  stopClock();
  forgetLooks();
  canon = null;
  stage?.reset();
  stage?.setMode('menu');
  // back to the everyday board, if the match had its own
  const board = useApp.getState().config;
  stage?.setBoard(board.width, board.height);
  set(initial());
  // back to where you came from
  useApp.getState().go(replay ? replayFrom : online?.friendly ? 'social' : online ? (online.side === null ? 'watch' : online.casual ? 'informal' : 'ranked') : 'menu');
  // out of the tutorial, finished or skipped: someone with no account is asked to make one
  if (coach) {
    const { player } = useApp.getState();
    useApp.setState({ welcomed: true, accountOpen: serverUp && !player && !hasSession() });
  }
}

/** Open or shut the pause menu. Alone against the computer it stops the clock and the rival too. */
export const pause = (paused: boolean) => set({ paused });

const notice = (text: string) => set({ banner: { text, side: 1, kind: 'ability', key: ++bannerKey } });

/** A draw can be asked for once a turn, in a match under way. */
export function canDraw() {
  const { state, online, coach, replay, offer, offered } = get();
  return !!state && state.phase === 'play' && !coach && !replay && online?.side !== null && offer === null && offered !== state.turn;
}

export function offerDraw() {
  if (!canDraw()) return;
  const { online, state, ctx } = get();
  set({ offered: state!.turn, paused: false });
  if (online) {
    set({ offer: 'mine' });
    return send({ t: 'draw', match: online.match, accept: true });
  }
  if (botTakesDraw(ctx, state!, 1)) conclude(null);
  else notice('Draw declined');
}

export function answerDraw(accept: boolean) {
  const { online } = get();
  if (!online) return;
  set({ offer: null });
  send({ t: 'draw', match: online.match, accept });
}

/** Give the match up and stay for the verdict. */
export function forfeit() {
  const { online, state } = get();
  if (!state || state.phase === 'over') return;
  set({ paused: false });
  if (online) return send({ t: 'resign', match: online.match });
  set({ gaveUp: true });
  conclude(1);
}

/** End a match against the computer here and now: a draw, or your surrender. */
function conclude(winner: Side | null) {
  session++; // whatever the computer was in the middle of stops here
  cancelIntro();
  stopClock();
  const state: GameState = { ...get().state!, phase: 'over', winner };
  set({ state, shown: state, busy: false, selection: null, forecast: null, pinned: null, clock: null, swapping: false, paused: false, drag: null, banner: null, duel: null });
  refresh();
}

/** Watching: you may look at anything but touch nothing. */
const watching = () => get().online?.side === null;

/** Another match against the same rival. Online, a person has to want it too. */
export function rematch() {
  const { online } = get();
  if (!online) return startBattle(lastRival);
  const app = useApp.getState();
  const deck = app.decks.find((d) => d.id === app.activeDeck) ?? app.decks[0];
  if (deckProblem(currentCtx(), deck)) return app.fixDeck();
  set({ online: { ...online, rematch: 'asked' } });
  askRematch(online.match, deck);
}

const myTurn = () => {
  const { state, busy } = get();
  // while a thrown card is in the air, choosing where it lands is the only thing anyone can do
  return !!state && !busy && !watching() && state.phase === 'play' && state.active === 0 && !state.pending;
};

// ───────────────────────── online matches
//
// The server holds the true game. `canon` is that game here; `state` is how it looks from your chair,
// mirrored if you are the second player.

let canon: GameState | null = null;
let applied = 0; // actions applied to `canon`
let setup: MatchSetup | null = null;
let lane: Promise<void> = Promise.resolve(); // one animation at a time, in order

const inLane = (job: () => Promise<void>) => (lane = lane.then(job).catch((e) => console.error(e)));

const flipped = () => get().online?.side === 1;
const turnedTile = ([x, y]: [number, number]): Tile => ({ x, y: flipped() ? get().ctx.rules.height - 1 - y : y });

/** Against a person, what you point at is shown to them. */
function point(tile: Tile | null) {
  const { online, replay } = get();
  if (!online || online.side === null || online.bot || online.ended || replay) return;
  const at = tile && turnedTile([tile.x, tile.y]);
  noteLook(at && [at.x, at.y], (trail) => send({ t: 'look', match: online.match, trail }));
}
const seen = (s: GameState) => (flipped() ? mirrorState(get().ctx.rules, s) : s);
const turned = (a: Action) => (flipped() ? mirrorAction(get().ctx.rules, a) : a);

/** Apply one action, as you see it. Yours also goes to the server. Null if the rules say no. */
function advance(action: Action, mine: boolean): { state: GameState; events: GameEvent[] } | null {
  const { state, ctx, online } = get();
  if (!online) {
    const step = apply(ctx, state!, action);
    return step.state === state ? null : step;
  }
  const real = turned(action);
  const step = apply(ctx, canon!, real);
  if (step.state === canon) return null;
  if (mine) send({ t: 'action', match: online.match, n: applied, action: real });
  canon = step.state;
  applied++;
  return { state: seen(step.state), events: flipped() ? step.events.map((e) => mirrorEvent(ctx.rules, e)) : step.events };
}

/** Build the board from the whole story of a match: on joining, and if we ever fall out of step. */
function rebuild(actions: Action[]) {
  const { ctx } = get();
  let real = newGame(ctx, setup!.decks, setup!.seed).state;
  let history: HistoryEntry[] = [];
  for (const a of actions) {
    const step = apply(ctx, real, a);
    const events = flipped() ? step.events.map((e) => mirrorEvent(ctx.rules, e)) : step.events;
    history = addEntries(history, describeAction(ctx, seen(real), turned(a), events), () => ++entryId);
    real = step.state;
  }
  canon = real;
  applied = actions.length;
  const view = seen(real);
  stage!.reset();
  stage!.sync(view);
  set({ state: view, shown: view, history, busy: false, selection: null, forecast: null, pinned: null, tracked: null, looked: null, swapping: false });
  refresh();
}

function startOnline(match: MatchSetup, side: Side | null) {
  if (!stage) return;
  const app = useApp.getState();
  const flip = side === 1;
  const pair = <T,>(p: [T, T]): [T, T] => (flip ? [p[1], p[0]] : p);
  const names = pair(match.names);
  session++;
  lane = Promise.resolve(); // an animation cut short must not hold up this match
  setup = match;
  forgetLooks();
  stage.reset();
  const ctx = onBoard(ctxWith(match.custom), match.board);
  stage.ctx = ctx;
  stage.setBoard(ctx.rules.width, ctx.rules.height, match.seed);
  stage.duels = app.duels;
  stage.backs = pair(match.decks).map((d) => d.back);
  stage.turnText = side === null ? [`${names[0]}'s turn`, `${names[1]}'s turn`] : ['Your turn', "Rival's turn"];
  void stage.prepare();
  const online = { match: match.match, side, names, mmr: pair(match.mmr), bot: match.bot !== undefined, avatars: pair(match.avatars ?? ['', '']), titles: pair(match.titles ?? ['', '']), friendly: match.friendly, casual: match.casual, ended: null };
  set({ ...initial(), ctx, online, chat: (match.chat ?? []).map(viewed), again: !!match.again });
  if (side === null) stopClock();
  else startClock();
  stage.setMode('battle');
  app.go('battle');
  rebuild(match.actions);
  if (match.actions.length) return cancelIntro(); // joined part way: no ceremony
  const first = get().state!.active;
  const mine = session;
  const kings = pair(match.decks).map((d) => d.kingId);
  const at = (i: 0 | 1) => fighter(ctx, online.names[i], online.avatars[i], kings[i], { mmr: online.mmr[i], title: online.titles[i] });
  const intro = playIntro(stage, at(0), at(1));
  set({ busy: true });
  const { turnText } = stage;
  // the rival's first orders wait in line behind the ceremony
  void inLane(async () => {
    await intro;
    if (mine !== session) return;
    set({ busy: false });
    refresh();
    announce(turnText[first], first);
  });
}

/** A chat line with its chair turned to match the board. */
const viewed = (line: ChatLine): ChatLine => (flipped() && line.side !== undefined ? { ...line, side: line.side === 0 ? 1 : 0 } : line);

/** Say something to the other player and whoever is watching. */
export function say(text: string) {
  const { online } = get();
  if (online && text.trim()) send({ t: 'chat', match: online.match, text });
}

function fromServer(msg: Extract<ServerMessage, { t: 'start' | 'watching' | 'action' | 'resync' | 'over' | 'chat' | 'look' | 'rematch' | 'draw' }>) {
  const { online } = get();
  if (msg.t === 'start' || msg.t === 'watching') {
    const side = msg.t === 'start' ? msg.side : null;
    // back after a dropped line: carry on where we are
    if (online && online.match === msg.match) {
      set({ chat: (msg.chat ?? []).map(viewed) });
      return void inLane(async () => rebuild(msg.actions));
    }
    return startOnline(msg, side);
  }
  if (!online || msg.match !== online.match) return;
  if (msg.t === 'chat') return set({ chat: [...get().chat, viewed(msg.line)].slice(-60) }); // never waits for animations
  if (msg.t === 'rematch') return set({ online: { ...online, rematch: msg.state } });
  if (msg.t === 'look') {
    if (online.ended) return;
    const side = flipped() ? (msg.side === 0 ? 1 : 0) : msg.side;
    return playLook(side, msg.trail, (at) => stage!.setLook(side, at && turnedTile(at)));
  }
  if (msg.t === 'draw') {
    if (msg.state === 'offered') return set({ offer: 'theirs' });
    set({ offer: null });
    return notice('Draw declined');
  }
  const mine = session;
  if (msg.t === 'resync')
    return void inLane(async () => {
      if (mine === session) rebuild(msg.actions);
    });
  if (msg.t === 'action')
    return void inLane(async () => {
      if (mine !== session || msg.n !== applied) return; // already have it
      const action = turned(msg.action);
      const before = get().state!;
      set({ busy: true, selection: null, forecast: null, swapping: false });
      refresh();
      const step = advance(action, false);
      if (step) {
        set({ state: step.state });
        await stage!.play(step.events, step.state);
        if (mine !== session) return;
        set({ shown: step.state, history: addEntries(get().history, describeAction(get().ctx, before, action, step.events), () => ++entryId) });
        callPlacing(action, step.state);
      }
      set({ busy: false });
      refresh();
    });
  // over
  inLane(async () => {
    const now = get();
    if (mine !== session || !now.online || !now.state) return;
    stopClock();
    forgetLooks();
    stage!.setLook(0, null);
    stage!.setLook(1, null);
    const winner: Side | null = msg.winner !== null && flipped() ? (msg.winner === 0 ? 1 : 0) : msg.winner;
    const mmr: [number, number] = flipped() ? [msg.mmr[1], msg.mmr[0]] : msg.mmr;
    const state: GameState = { ...now.state, phase: 'over', winner };
    set({
      state,
      shown: state,
      busy: false,
      selection: null,
      clock: null,
      paused: false,
      offer: null,
      online: { ...now.online, mmr, ended: { reason: msg.reason, delta: mmr[0] - now.online.mmr[0], gain: msg.gain } },
    });
    refresh();
  });
}

// ───────────────────────── replays
//
// Nothing is worked out here: each action comes with what it did and the board it left, and both are shown.

/** Watch a recording, from the first move. */
let replayFrom: 'social' | 'leaderboard' = 'social'; // where leaving a replay goes back to

export function startReplay(data: Replay) {
  if (!stage) return;
  const app = useApp.getState();
  if (app.screen !== 'battle') replayFrom = app.screen === 'leaderboard' ? 'leaderboard' : 'social';
  cancelIntro();
  stopClock();
  canon = null;
  setup = null;
  const ctx: Ctx = { lib: data.cards, rules: data.rules };
  lane = Promise.resolve();
  stage.reset();
  stage.ctx = ctx;
  stage.setBoard(ctx.rules.width, ctx.rules.height, data.seed);
  stage.duels = app.duels;
  stage.backs = data.backs.map((b) => b || undefined);
  stage.turnText = [`${data.names[0]}'s turn`, `${data.names[1]}'s turn`];
  void stage.prepare();
  const online: OnlineMatch = {
    match: data.id, side: null, names: data.names, mmr: data.mmr, bot: data.bot !== undefined,
    avatars: data.avatars, titles: data.titles, friendly: data.friendly, casual: data.casual, ended: { reason: data.reason, delta: 0 },
  };
  set({ ...initial(), ctx, online, replay: { data, at: 0, playing: false, speed: 1 } });
  stage.setMode('battle');
  app.go('battle');
  seekReplay(0);
  toggleReplay();
}

/** Go to a match by its ID: replay it if it is over, or else watch it or take the seat waiting on it. */
export async function openMatch(id: string) {
  const replay = await fetchReplay(id);
  if (!replay) return openInvite(id);
  forgetArrival();
  // if it was yours, you watch it from your own chair
  const me = useApp.getState().player.toLowerCase();
  startReplay(replay.names[1].toLowerCase() === me ? flipReplay(replay) : replay);
}

/** Put the board as it stood after `at` actions. */
export function seekReplay(at: number) {
  const { replay, ctx } = get();
  if (!replay || !stage) return;
  session++; // whatever was being animated is dropped
  const { data } = replay;
  const to = Math.max(0, Math.min(at, data.frames.length));
  let history: HistoryEntry[] = [];
  for (let i = 0; i < to; i++) {
    const { action, events } = data.frames[i];
    history = addEntries(history, describeAction(ctx, stateAt(data, i), action, events), () => ++entryId);
  }
  const state = stateAt(data, to);
  stage.reset();
  stage.sync(state);
  set({ state, shown: state, history, busy: false, selection: null, pinned: null, tracked: null, looked: null, hoverCard: null, banner: null, replay: { ...replay, at: to } });
  refresh();
  if (replay.playing) void runReplay();
}

/** Back or forward a turn. */
export function stepReplay(by: -1 | 1) {
  const { replay } = get();
  if (!replay) return;
  const stops = turnStops(replay.data);
  // while playing, "back" just after a turn began means the turn before
  const from = by < 0 && replay.playing ? replay.at - 1 : replay.at;
  const to = by < 0 ? [...stops].reverse().find((s) => s < from) : stops.find((s) => s > from);
  seekReplay(to ?? (by < 0 ? 0 : replay.data.frames.length));
}

export function toggleReplay() {
  const { replay } = get();
  if (!replay) return;
  if (replay.playing) return set({ replay: { ...replay, playing: false } });
  set({ replay: { ...replay, playing: true } });
  if (replay.at >= replay.data.frames.length) seekReplay(0);
  else void runReplay();
}

export function speedReplay() {
  const { replay } = get();
  if (!replay) return;
  const speed = replay.speed === 1 ? 2 : 1;
  set({ replay: { ...replay, speed } });
  stage?.pace(speed);
}

let playing = -1; // the session whose playback loop is running

/** One action after another until paused, moved elsewhere or finished. A pause lets the action finish. */
async function runReplay() {
  const mine = session;
  if (playing === mine) return;
  playing = mine;
  await wait(500 / get().replay!.speed);
  while (mine === session) {
    const { replay, ctx, state, history } = get();
    if (!replay?.playing || replay.at >= replay.data.frames.length) break;
    const frame = replay.data.frames[replay.at];
    set({ busy: true });
    refresh();
    stage!.pace(replay.speed);
    await stage!.play(frame.events, frame.state);
    if (mine !== session) return;
    const entries = addEntries(history, describeAction(ctx, state!, frame.action, frame.events), () => ++entryId);
    set({ state: frame.state, shown: frame.state, busy: false, history: entries, replay: { ...get().replay!, at: replay.at + 1 } });
    refresh();
    await wait(600 / get().replay!.speed);
  }
  if (mine !== session) return;
  playing = -1;
  const { replay } = get();
  if (replay && replay.at >= replay.data.frames.length) set({ replay: { ...replay, playing: false } });
}

// ───────────────────────── the turn clock

const TURN_SECONDS = 60;
export const TURN_WARNING = 15;
const PLACE_SECONDS = 15; // to put your king down
export const PLACE_WARNING = 5;
let actedTurn = -1; // the last turn you did anything in
let ticking: ReturnType<typeof setInterval> | undefined;

/** A minute to think, and much less to put your king down. It waits while things animate or the settings are open. */
function startClock() {
  stopClock();
  actedTurn = -1;
  let turn = '';
  let left = TURN_SECONDS;
  let last = performance.now();
  ticking = setInterval(() => {
    const now = performance.now();
    const { state, busy, clock, online } = get();
    const passed = online ? (now - last) / 1000 : Math.min(0.5, (now - last) / 1000); // a sleeping tab only pauses solo games
    last = now;
    const placing = state?.phase === 'placeKing';
    if (!state || (state.phase !== 'play' && !placing) || state.active !== 0 || watching()) {
      if (clock !== null) set({ clock: null });
      return;
    }
    if (`${state.phase}${state.turn}` !== turn) {
      turn = `${state.phase}${state.turn}`;
      left = placing ? PLACE_SECONDS : TURN_SECONDS;
      if (clock !== null) set({ clock: null });
    }
    const app = useApp.getState();
    if (busy || state.pending || (!online && (document.hidden || app.settingsOpen || app.tutorialOpen || get().paused))) return;
    const before = left;
    left -= passed;
    if (left <= 0) {
      left = Infinity; // once
      set({ clock: null });
      timeUp();
    } else if (left <= (placing ? PLACE_WARNING : TURN_WARNING)) {
      if (left <= 5 && Math.ceil(left) !== Math.ceil(before)) sfx('tick');
      set({ clock: Math.round(left * 10) / 10 });
    }
  }, 100);
}

/**
 * The clock has run out. A king never put down cancels the match. A turn with nothing done in it passes,
 * and a second one in a row loses; online the server is the judge of both.
 */
function timeUp() {
  const { state, online, idle } = get();
  if (!state) return;
  if (state.phase === 'placeKing') {
    if (online) return send({ t: 'idle', match: online.match });
    set({ timedOut: 'cancelled' });
    return conclude(null);
  }
  const nothing = actedTurn !== state.turn;
  if (nothing && idle && !online) {
    set({ timedOut: 'timeout' });
    return conclude(1);
  }
  if (!myTurn()) return;
  release();
  set({ idle: nothing ? 1 : 0 });
  void runAction([{ type: 'endTurn' }]);
}

function stopClock() {
  clearInterval(ticking);
  ticking = undefined;
}

// ───────────────────────── performing actions

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** How long the computer pauses between plays, so that each one can be followed. */
const BEAT = 1100;

async function perform(actions: Action[], gap = 0) {
  const mine = session;
  set({ busy: true, selection: null, forecast: null, pinned: null, swapping: false });
  refresh();
  for (const [i, action] of actions.entries()) {
    if (i && gap) await wait(gap);
    const { state, ctx } = get();
    if (!state || mine !== session) return;
    const step = advance(action, true);
    if (!step) break;
    set({ state: step.state });
    await stage!.play(step.events, step.state);
    if (mine !== session) return;
    set({ shown: step.state, history: addEntries(get().history, describeAction(ctx, state, action, step.events), () => ++entryId) });
    callPlacing(action, step.state);
  }
  set({ busy: false });
  refresh();
}

/** While the kings are still going down no turn has begun, so say whose go it is here. */
function callPlacing(action: Action, state: GameState) {
  if (action.type === 'placeKing' && state.phase === 'placeKing') announce(stage!.turnText[state.active], state.active);
}

async function runAction(actions: Action[]) {
  if (get().coach) return coached(actions);
  if (actions.some((a) => a.type !== 'endTurn')) {
    actedTurn = get().state!.turn;
    set({ idle: 0 });
  }
  const mine = session;
  if (get().online) await inLane(async () => void (mine === session && (await perform(actions))));
  else {
    await perform(actions);
    if (mine === session) await enemyTurn(get().state?.phase === 'placeKing' ? 1100 : BEAT); // time to read the call
  }
}

async function enemyTurn(pause = BEAT) {
  const mine = session;
  for (let guard = 0; guard < 60; guard++) {
    const { state, ctx } = get();
    // its turn, or its choice of where a card you walked onto its trap comes down
    if (mine !== session || !state || state.phase === 'over' || toPlay(state) !== 1) return;
    set({ busy: true });
    await wait(guard ? BEAT : pause);
    while (get().paused && mine === session) await wait(200);
    if (mine !== session) return;
    const { difficulty, config } = useApp.getState();
    const actions = guard > 40 ? [{ type: 'endTurn' } as Action] : await nextMove(ctx, state, difficulty, weightsOf(config.bot));
    if (mine !== session || get().state !== state) return; // the match was left while it was thinking
    await perform(actions, BEAT / 2); // a step, a breath, then the blow
    if (mine === session && get().state === state) await perform([{ type: 'endTurn' }]);
  }
}

/** Is there anything at all you could still do this turn? End turn lights up when there is not. */
export function somethingLeft(ctx: Ctx, state: GameState) {
  const me = state.players[0];
  const hasOrder = (u: Unit) =>
    canAct(ctx, u) &&
    ((!u.moved && reachable(ctx, state, u).size > 1) ||
      attackTargets(ctx, state, u).length > 0 ||
      obstacleTargets(ctx, state, u).length > 0 ||
      protectTargets(ctx, state, u).length > 0 ||
      !!abilityOptions(ctx, state, u));
  if (state.units.some((u) => u.owner === 0 && hasOrder(u))) return true;
  const spot = summonTiles(ctx, state, 0).length > 0;
  const playable = (id: string) => {
    const card = ctx.lib[id];
    if (!card || card.cost > me.coins) return false;
    return card.type === 'item' ? itemTargets(ctx, state, 0, id).length > 0 : spot;
  };
  if (me.hand.some(playable)) return true;
  // a swap only counts if it could bring a card you can play now
  return me.cycles < ctx.rules.cyclesPerTurn && me.deck.some((c) => playable(c.id));
}

// ───────────────────────── selection

const tileOf = (u: Unit): Tile => ({ x: u.x, y: u.y });
const same = (a: Tile | null | undefined, b: Tile | null | undefined) => !!a && !!b && a.x === b.x && a.y === b.y;

/** The game as it would be with the selected unit already standing where it was told to go. */
function standing(sel: Extract<Selection, { kind: 'unit' }>): { state: GameState; unit: Unit } {
  const { state, ctx } = get();
  const unit = unitById(state!, sel.uid)!;
  if (same(sel.to, unit)) return { state: state!, unit };
  const moved = apply(ctx, state!, { type: 'move', uid: sel.uid, x: sel.to.x, y: sel.to.y }).state;
  return { state: moved, unit: unitById(moved, sel.uid)! };
}

export function menuOptions() {
  const { selection, ctx, state } = get();
  if (selection?.kind !== 'unit' || !state || !unitById(state, selection.uid)) return null;
  const { state: s, unit } = standing(selection);
  const ab = cardOf(ctx, unit).ability;
  const opts = abilityOptions(ctx, s, unit);
  const real = unitById(state, selection.uid)!;
  return {
    unit,
    move: !real.moved && reachable(ctx, state, real).size > 1,
    protect: protectTargets(ctx, s, unit).length > 0,
    attack: attackTargets(ctx, s, unit).length > 0 || obstacleTargets(ctx, s, unit).length > 0,
    ability: ab?.kind === 'ability' ? { name: abilityName(cardOf(ctx, unit), 0), ready: !!opts, needsPick: !!opts?.needsPick } : null,
  };
}

const OBSTACLE_NAMES = { rock: 'Rock' };

function forecastFor(sel: Extract<Selection, { kind: 'unit' }>, targetUid: number): Forecast | null {
  const real = get().ctx;
  const ctx = withoutLuck(real);
  const { variance } = real.rules;
  const { state: s, unit } = standing(sel);
  const crit = Math.round(critChance(real, s, unit) * 100);
  const blows = hasKeyword(ctx, s, unit, 'doubleStrike') ? 2 : 1;
  const rock = obstacleById(s, targetUid);
  if (rock) {
    if (!obstacleTargets(ctx, s, unit).some((o) => o.uid === targetUid)) return null;
    const lives = [0, variance, -variance].map(
      (luck) => obstacleById(apply({ ...ctx, roll: () => luck }, s, { type: 'attack', uid: unit.uid, target: targetUid }).state, targetUid)?.life ?? 0,
    );
    return {
      attacker: {
        uid: unit.uid, cardId: unit.cardId, name: cardName(cardOf(ctx, unit)), before: unit.life, after: unit.life, low: unit.life, high: unit.life,
        max: maxLife(ctx, unit), damage: stat(ctx, s, unit, 'strength'), blows, hit: 100, crit: 0, // a rock is never a critical hit
      },
      defender: {
        uid: rock.uid, cardId: null, name: tr(OBSTACLE_NAMES[rock.kind]), before: rock.life, after: lives[0], low: Math.min(...lives), high: Math.max(...lives),
        max: LIFE_PER_TILE * rock.w * rock.h, damage: null, blows: 1, hit: null, crit: null,
      },
      counter: false,
      strikesFirst: false,
      spread: variance,
    };
  }
  const target = unitById(s, targetUid);
  if (!target || !attackTargets(ctx, s, unit).some((t) => t.uid === targetUid)) return null;
  // the expected fight, then the best and the worst rolls the attacker could get
  const runs = [0, variance, -variance].map((luck) =>
    apply({ ...ctx, roll: (uid) => (uid === targetUid ? luck : -luck) }, s, { type: 'attack', uid: unit.uid, target: targetUid }),
  );
  const blow = (from: number, kind: 'attack' | 'counter') => {
    // a blow back that a rock takes for the attacker is not damage the attacker gets
    const hit = runs[0].events.find((e) => e.type === 'hit' && e.from === from && e.kind === kind && (kind === 'attack' || e.to === unit.uid));
    return hit?.type === 'hit' ? hit.amount : null;
  };
  const answer = blow(target.uid, 'counter');
  const covered = hasKeyword(ctx, s, target, 'shelter') && s.obstacles.some((o) => distTo(target, o) === 1);
  const parry = covered ? 0 : parryChance(real, target);
  const side = (u: Unit) => {
    const lives = runs.map((r) => unitById(r.state, u.uid)?.life ?? 0);
    return { uid: u.uid, cardId: u.cardId, name: cardName(cardOf(ctx, u)), before: u.life, after: lives[0], low: Math.min(...lives), high: Math.max(...lives), max: maxLife(ctx, u) };
  };
  return {
    attacker: { ...side(unit), damage: blow(unit.uid, 'attack') ?? 0, blows, hit: Math.round((1 - parry) * 100), crit },
    defender: {
      ...side(target), name: covered ? tr('{name} (in cover)', { name: cardName(cardOf(ctx, target)) }) : cardName(cardOf(ctx, target)),
      damage: answer, blows: 1, hit: answer === null ? null : 100, crit: answer === null ? null : Math.round(critChance(real, s, target) * 100),
    },
    counter: answer !== null,
    strikesFirst: answer !== null && hasKeyword(ctx, s, target, 'strikeFirst') && !hasKeyword(ctx, s, unit, 'strikeFirst'),
    spread: variance,
  };
}

/** What stands on a tile that this card could strike: an enemy, or an obstacle in the way. */
function targetAt(s: GameState, x: number, y: number): number | null {
  const at = unitAt(s, x, y);
  if (at) return at.owner === 1 ? at.uid : null;
  return obstacleAt(s, x, y)?.uid ?? null;
}

const canStrike = (ctx: Ctx, s: GameState, u: Unit, uid: number) =>
  attackTargets(ctx, s, u).some((t) => t.uid === uid) || obstacleTargets(ctx, s, u).some((o) => o.uid === uid);

/** Pick where to strike from: stay put if possible, otherwise the closest safe tile that reaches. */
function approach(u: Unit, targetUid: number): Tile | null {
  const { ctx, state } = get();
  const reach = stat(ctx, state!, u, 'reach');
  const enemy = unitById(state!, targetUid);
  const rock = obstacleById(state!, targetUid);
  const strikes = (from: { x: number; y: number }) =>
    (rock ? tilesOf(rock).map(([x, y]) => ({ x, y })) : [enemy!]).some((t) => reaches(ctx, state!, u.owner, from, t, reach));
  // would the enemy get a blow back, with this card standing there instead?
  const answers = (from: { x: number; y: number }) => {
    if (!enemy) return false;
    const moved = { ...state!, units: state!.units.map((x) => (x.uid === u.uid ? { ...x, ...from } : x)) };
    return reaches(ctx, moved, enemy.owner, enemy, from, stat(ctx, state!, enemy, 'reach'));
  };
  if (strikes(u)) return tileOf(u);
  if (u.moved) return null;
  const danger = threatTiles(ctx, state!, 1);
  const spots = [...reachable(ctx, state!, u).entries()]
    .map(([key, path]) => {
      const [x, y] = key.split(',').map(Number);
      return { x, y, steps: path.length - 1 };
    })
    .filter(strikes)
    .sort((a, b) => Number(answers(a)) - Number(answers(b))
      || Number(danger.has(`${a.x},${a.y}`)) - Number(danger.has(`${b.x},${b.y}`))
      || a.steps - b.steps);
  return spots[0] ? { x: spots[0].x, y: spots[0].y } : null;
}

function pathTo(uid: number, to: Tile) {
  const { ctx, state } = get();
  const u = unitById(state!, uid)!;
  return reachable(ctx, state!, u).get(`${to.x},${to.y}`) ?? null;
}

async function goTo(sel: Extract<Selection, { kind: 'unit' }>, to: Tile) {
  if (same(sel.to, to)) return;
  const unit = unitById(get().state!, sel.uid)!;
  const path = same(to, unit) ? [...(pathTo(sel.uid, sel.to) ?? [])].reverse() : pathTo(sel.uid, to);
  if (path && path.length > 1) await stage!.previewMove(sel.uid, path);
}

async function lock(sel: Extract<Selection, { kind: 'unit' }>) {
  set({ selection: sel });
  refresh();
}

/** Put the orders away and pick a tile, with the whole board in sight. It starts again from where it stands. */
export function chooseMove() {
  const sel = get().selection;
  if (!myTurn() || sel?.kind !== 'unit') return;
  const home = tileOf(unitById(get().state!, sel.uid)!);
  void goTo(sel, home);
  set({ selection: { ...sel, mode: 'walk', to: home, target: null, also: null, tile: null }, forecast: null });
  refresh();
}

/** Attack, ability, wait — from the little menu or from clicking a target. */
export function chooseMenu(choice: 'attack' | 'ability' | 'defend' | 'wait') {
  const sel = get().selection;
  if (!myTurn() || sel?.kind !== 'unit') return;
  if (choice === 'wait') return commit(sel, { type: choice, uid: sel.uid });
  set({ selection: { ...sel, mode: choice === 'defend' ? 'protect' : choice, target: null, also: null, tile: null }, forecast: null });
  refresh();
}

function commit(sel: Extract<Selection, { kind: 'unit' }>, action: Action) {
  const unit = unitById(get().state!, sel.uid)!;
  const move: Action[] = same(sel.to, unit) ? [] : [{ type: 'move', uid: sel.uid, x: sel.to.x, y: sel.to.y }];
  if (get().tracked === sel.uid) set({ tracked: null }); // it was clicked to give it an order, now given
  void runAction([...move, action]);
}

const takesTwo = (u: Unit) => cardOf(get().ctx, u).ability?.who === 'two';

/** Everything this order needs has been pointed at. */
export function chosenEnough(sel: Extract<Selection, { kind: 'unit' }>) {
  const { state, ctx } = get();
  const u = state && unitById(state, sel.uid);
  if (sel.mode === 'ability' && u && cardOf(ctx, u).ability?.who === 'two') return sel.target !== null && sel.also != null;
  return sel.target !== null || !!sel.tile;
}

/** The confirm button: use whatever is locked in. */
export function confirm() {
  const { selection: sel, ctx } = get();
  if (!myTurn() || sel?.kind !== 'unit') return;
  if (sel.mode === 'attack' && sel.target !== null) return commit(sel, { type: 'attack', uid: sel.uid, target: sel.target });
  if (sel.mode !== 'ability') return;
  const { state: s, unit } = standing(sel);
  const opts = abilityOptions(ctx, s, unit);
  if (!opts) return;
  if (!opts.needsPick) return commit(sel, { type: 'ability', uid: sel.uid });
  if (takesTwo(unit)) {
    if (sel.target !== null && sel.also != null) commit(sel, { type: 'ability', uid: sel.uid, target: sel.target, target2: sel.also });
    return;
  }
  if (sel.target !== null) return commit(sel, { type: 'ability', uid: sel.uid, target: sel.target });
  if (sel.tile) return commit(sel, { type: 'ability', uid: sel.uid, x: sel.tile.x, y: sel.tile.y });
}

export function cancel() {
  const { selection: sel, busy, swapping } = get();
  if (busy) return;
  if (sel || swapping) sfx('back');
  if (swapping) return set({ swapping: false });
  set({ pinned: null, forecast: null, looked: null });
  if (!sel) {
    set({ tracked: null });
    return refresh();
  }
  if (sel.kind === 'hand') set({ selection: null });
  else {
    const unit = unitById(get().state!, sel.uid);
    // a card still where it began goes back to choosing where to move, with its orders up
    const home = !!unit && same(sel.to, unit);
    if (sel.mode === 'walk' || sel.mode === 'attack' || sel.mode === 'ability' || sel.mode === 'protect') set({ selection: { ...sel, mode: home ? 'move' : 'menu', target: null, also: null, tile: null } });
    else if (sel.mode === 'menu' && unit && !home) {
      void goTo(sel, tileOf(unit));
      set({ selection: { ...sel, mode: 'move', to: tileOf(unit) } });
    } else set({ selection: null, tracked: null });
  }
  refresh();
}

function selectUnit(u: Unit) {
  set({ selection: { kind: 'unit', uid: u.uid, mode: 'move', to: tileOf(u), target: null, tile: null }, forecast: null });
  refresh();
}

/** Drop the current selection, walking a previewed unit back first. */
function release() {
  const sel = get().selection;
  if (sel?.kind === 'unit' && get().state) {
    const u = unitById(get().state!, sel.uid);
    if (u) void goTo(sel, tileOf(u));
  }
  set({ selection: null, forecast: null, swapping: false });
}

async function clickTile(tile: Tile | null) {
  const { state, busy, ctx, selection: sel } = get();
  if (!state) return;
  point(tile);
  // whatever is clicked, an obstacle there keeps its health up until the next click
  const looked = (tile && obstacleAt(state, tile.x, tile.y)?.uid) ?? null;
  if (looked !== get().looked) {
    set({ looked });
    refresh();
  }
  if (busy) return stage?.hurry();
  const press = coachPress();
  if (press && !(press.tile && tile && press.tile[0] === tile.x && press.tile[1] === tile.y)) return;
  if (state.pending) {
    // a card is in the air: whoever set the trap says where it lands
    if (state.pending.side === 0 && tile && !watching() && throwTiles(ctx, state).some(([x, y]) => x === tile.x && y === tile.y))
      void runAction([{ type: 'throw', x: tile.x, y: tile.y }]);
    return;
  }
  if (state.phase === 'placeKing') {
    if (tile && !watching() && canPlaceKing(state, tile)) void runAction([{ type: 'placeKing', x: tile.x }]);
    // no orders to give yet: a click only shows the card under it, or puts a clicked one down
    const at = tile ? unitAt(state, tile.x, tile.y) : undefined;
    set({ selection: null, pinned: at ? { cardId: at.cardId, uid: at.uid } : null });
    return refresh();
  }
  const u = tile ? unitAt(state, tile.x, tile.y) : undefined;
  const mine = state.phase === 'play' && state.active === 0 && !watching();

  if (sel?.kind === 'hand' && tile && mine) {
    const card = ctx.lib[sel.cardId];
    if (card.type === 'item') {
      if (u && card.cost <= state.players[0].coins && itemTargets(ctx, state, 0, card.id).some((t) => t.uid === u.uid))
        return void runAction([{ type: 'item', cardId: card.id, target: u.uid }]);
    } else if (card.cost <= state.players[0].coins && summonTiles(ctx, state, 0).some(([x, y]) => x === tile.x && y === tile.y)) {
      return void runAction([{ type: 'summon', cardId: card.id, x: tile.x, y: tile.y }]);
    }
  }

  if (sel?.kind === 'unit' && tile && mine) {
    const { state: s, unit } = standing(sel);
    const at = unitAt(s, tile.x, tile.y);

    // tapping the ally is the whole order
    if (sel.mode === 'protect' && at && protectTargets(ctx, s, unit).some((t) => t.uid === at.uid))
      return commit(sel, { type: 'defend', uid: sel.uid, target: at.uid });

    if (sel.mode === 'ability') {
      const opts = abilityOptions(ctx, s, unit);
      if (opts && at && opts.units.some((t) => t.uid === at.uid)) {
        if (takesTwo(unit)) {
          if (sel.also != null && (sel.target === at.uid || sel.also === at.uid)) return confirm();
          set({ pinned: { cardId: at.cardId, uid: at.uid } });
          // a second tap on the only pick takes it back
          if (sel.target === at.uid) return void lock({ ...sel, target: null });
          return void lock(sel.target === null ? { ...sel, target: at.uid } : { ...sel, also: at.uid });
        }
        if (sel.target === at.uid) return confirm();
        set({ pinned: { cardId: at.cardId, uid: at.uid } });
        return void lock({ ...sel, target: at.uid });
      }
      if (opts && opts.tiles.some(([x, y]) => x === tile.x && y === tile.y)) {
        if (same(sel.tile, tile)) return confirm();
        return void lock({ ...sel, tile });
      }
      if (opts && !opts.needsPick && opts.affected.some((t) => t.x === tile.x && t.y === tile.y)) return confirm();
    }

    const aim = targetAt(s, tile.x, tile.y);
    if ((sel.mode === 'attack' || sel.mode === 'menu') && aim !== null && canStrike(ctx, s, unit, aim)) {
      if (sel.mode === 'attack' && sel.target === aim) return confirm();
      set({ selection: { ...sel, mode: 'attack', target: aim }, forecast: forecastFor(sel, aim) });
      return refresh();
    }

    if (sel.mode === 'move' || sel.mode === 'walk') {
      const real = unitById(state, sel.uid)!;
      // an enemy or an obstacle: walk into range and show the forecast
      const prey = targetAt(state, tile.x, tile.y);
      const from = prey !== null && stat(ctx, state, real, 'strength') > 0 ? approach(real, prey) : null;
      if (prey !== null && from) {
        await goTo(sel, from);
        const next = { ...sel, mode: 'attack' as const, to: from, target: prey };
        set({ selection: next, forecast: forecastFor(next, prey), pinned: u ? { cardId: u.cardId, uid: u.uid } : null });
        return refresh();
      } else if (!u || u.uid === sel.uid) {
        const reach = real.moved ? null : reachable(ctx, state, real).has(`${tile.x},${tile.y}`);
        if (reach || same(tile, real)) {
          set({ busy: true });
          stage!.setPath(null);
          await goTo(sel, tile);
          set({ busy: false, selection: { ...sel, mode: 'menu', to: tile } });
          return refresh();
        }
      }
    } else if (at && at.uid === sel.uid) return cancel();
  }

  // otherwise: plain selection / inspection
  release();
  set({ pinned: u ? { cardId: u.cardId, uid: u.uid } : null, tracked: u?.uid ?? null });
  if (u && mine && u.owner === 0 && canAct(ctx, u)) selectUnit(u);
  else refresh();
}

// ───────────────────────── dragging a card across the board

/** The card of yours standing on this tile, as you see it, if it still has an order to take. */
function grabbable(tile: Tile | null): number | null {
  const { state, ctx, selection: sel, busy, coach } = get();
  if (!tile || !state || busy || coach || state.phase !== 'play' || state.active !== 0 || state.pending || watching()) return null;
  // a chosen card may be standing where it is about to go
  if (sel?.kind === 'unit' && same(sel.to, tile)) return sel.uid;
  const u = unitAt(state, tile.x, tile.y);
  if (!u || u.owner !== 0 || !canAct(ctx, u) || (sel?.kind === 'unit' && sel.uid === u.uid)) return null;
  return u.uid;
}

function liftUnit(uid: number) {
  const { state, selection: sel } = get();
  const u = unitById(state!, uid);
  if (!u) return;
  const to = sel?.kind === 'unit' && sel.uid === uid ? sel.to : tileOf(u);
  if (!(sel?.kind === 'unit' && sel.uid === uid)) release();
  set({ selection: { kind: 'unit', uid, mode: 'move', to, target: null, tile: null }, forecast: null, pinned: null, tracked: null, looked: null, hoverCard: null, held: null });
  sfx('select');
  refresh();
}

/** Let go: onto a tile it can reach it stays, onto an enemy it goes in to strike, anywhere else it goes back. */
async function dropUnit(tile: Tile | null) {
  const { state, ctx, selection: sel } = get();
  if (!state || sel?.kind !== 'unit') return;
  const real = unitById(state, sel.uid);
  if (!real) return;
  const mine = session;
  const other = tile ? unitAt(state, tile.x, tile.y) : undefined;
  const lands = !!tile && (!other || other.uid === sel.uid) && !obstacleAt(state, tile.x, tile.y) && (same(tile, real) || (!real.moved && reachable(ctx, state, real).has(`${tile.x},${tile.y}`)));
  set({ busy: true, hover: null });
  stage!.setPath(null);
  await stage!.settle(sel.uid, lands ? tile! : sel.to);
  if (mine !== session) return;
  set({ busy: false, selection: { ...sel, mode: lands ? 'menu' : 'move', to: lands ? tile! : sel.to } });
  if (!lands && tile && targetAt(state, tile.x, tile.y) !== null) return void clickTile(tile);
  refresh();
}

const canPlaceKing = (state: GameState, tile: Tile) => state.active === 0 && tile.y === get().ctx.rules.height - 1;

// ───────────────────────── dragging a card onto the board

/** May `cardId` be dropped on this tile right now? */
function dropAction(cardId: string, king: boolean, tile: Tile | null): Action | null {
  const { state, ctx, busy } = get();
  if (!state || !tile || busy) return null;
  if (king) return state.phase === 'placeKing' && !watching() && canPlaceKing(state, tile) ? { type: 'placeKing', x: tile.x } : null;
  const card = ctx.lib[cardId];
  if (!myTurn() || card.cost > state.players[0].coins) return null;
  if (card.type === 'item') {
    const u = unitAt(state, tile.x, tile.y);
    return u && itemTargets(ctx, state, 0, cardId).some((t) => t.uid === u.uid) ? { type: 'item', cardId, target: u.uid } : null;
  }
  return summonTiles(ctx, state, 0).some(([x, y]) => x === tile.x && y === tile.y) ? { type: 'summon', cardId, x: tile.x, y: tile.y } : null;
}

export function startDrag(cardId: string, king: boolean, x: number, y: number, touch: boolean) {
  const { busy } = get();
  if (busy || heldBack(cardId)) return;
  if (!king) {
    release();
    set({ selection: myTurn() ? { kind: 'hand', cardId, target: null } : null });
  }
  set({ drag: { cardId, king, x, y, lean: 0, touch, over: null, swap: false }, pinned: null, tracked: null, looked: null, hoverCard: null, held: null, swapping: false });
  sfx('select');
  refresh();
}

/** Is the pointer on the Swap button, or near enough to mean it? */
function onSwap(x: number, y: number) {
  const r = document.querySelector('.tray .swap')?.getBoundingClientRect();
  return !!r && x > r.left - 28 && x < r.right + 28 && y > r.top - 12 && y < r.bottom + 40;
}

/**
 * Put the dragged card where the pointer is. It is moved by hand, not by drawing the screen again: redrawing
 * the whole battle and the card for every twitch of a finger is too slow on a phone.
 */
export function placeGhost(el = document.querySelector<HTMLElement>('.ghost-card')) {
  const { drag } = get();
  if (!el || !drag) return;
  const w = el.offsetWidth;
  const left = Math.max(w / 2 + 4, Math.min(window.innerWidth - w / 2 - 4, drag.x));
  const bottom = Math.max(w * 1.4 + 4, drag.y - (drag.touch ? 64 : 28));
  el.style.transform = `translate3d(${left}px, ${bottom}px, 0) translate(-50%, -100%) rotate(${drag.lean}deg)`;
}

export function moveDrag(x: number, y: number) {
  const { drag } = get();
  if (!drag) return;
  const swap = !drag.king && canSwap() && onSwap(x, y);
  const tile = swap ? null : (stage?.tileAt(x, y) ?? null);
  const over = dropAction(drag.cardId, drag.king, tile) ? tile : null;
  // the barest sway, and smoothed, so a shaky finger does not rock the card
  const lean = Math.max(-3, Math.min(3, drag.lean * 0.85 + (x - drag.x) * 0.06));
  Object.assign(drag, { x, y, lean });
  if (swap && !drag.swap) sfx('select');
  if (swap !== drag.swap || !same(over, drag.over)) set({ drag: { ...drag, over, swap } });
  placeGhost();
  if (!same(over, get().hover)) {
    point(over);
    set({ hover: over });
    refresh();
  }
}

/** `rect` is where the dragged card was let go, so it can carry on into the board from there. */
export function endDrag(drop: boolean, rect: DOMRect | null) {
  const { drag } = get();
  if (!drag) return;
  const action = drop ? dropAction(drag.cardId, drag.king, drag.over) : null;
  set({ drag: null, hover: null });
  if (drop && drag.swap) swapCard(drag.cardId);
  else if (action) {
    if (rect) stage?.setHandOrigin(rect);
    void runAction([action]);
  } else {
    release();
    refresh();
  }
}

function hoverTile(tile: Tile | null) {
  const { state, selection: sel, busy, drag } = get();
  if (drag || same(tile, get().hover) || (!tile && !get().hover)) return;
  point(tile);
  const u = tile && state ? unitAt(state, tile.x, tile.y) : undefined;
  set({ hover: tile, hoverCard: u ? { cardId: u.cardId, uid: u.uid } : null });
  if (!busy && sel?.kind === 'unit' && sel.target === null) {
    const aim = tile ? targetAt(standing(sel).state, tile.x, tile.y) : null;
    set({ forecast: sel.mode === 'attack' && aim !== null ? forecastFor(sel, aim) : null });
  }
  refresh();
}

export function hoverHand(cardId: string | null) {
  set({ hoverCard: cardId ? { cardId } : null });
}

/** A finger came to rest on a card: show it large until it lifts. */
export function holdCard(ref: PreviewRef) {
  sfx('select');
  set({ held: ref });
}

/** The same for a card standing on the board, which also shows how far it goes. False on an empty tile. */
export function holdTile(tile: Tile | null) {
  const { shown, drag } = get();
  const u = tile && shown && !drag ? unitAt(shown, tile.x, tile.y) : undefined;
  if (!u) return false;
  holdCard({ cardId: u.cardId, uid: u.uid });
  set({ hover: tile });
  refresh();
  return true;
}

export function releaseHold() {
  if (!get().held) return;
  set({ held: null, hover: null });
  refresh();
}

export function clickHand(cardId: string, element: HTMLElement) {
  const { selection: sel, state, busy, swapping } = get();
  if (!state || busy || heldBack(cardId)) return;
  if (swapping) return swapCard(cardId);
  const again = sel?.kind === 'hand' && sel.cardId === cardId;
  release();
  set({ tracked: null, pinned: again ? null : { cardId }, selection: again || !myTurn() ? null : { kind: 'hand', cardId, target: null } });
  stage?.setHandOrigin(again ? null : element.getBoundingClientRect());
  refresh();
}

/** Put the zoomed card away without dropping what is selected. */
export const dismissZoom = () => set({ pinned: null, hoverCard: null });

/** Clicking the empty background clears the pinned preview. */
export function clearPinned() {
  if (get().busy) return;
  release();
  set({ pinned: null, tracked: null, looked: null });
  refresh();
}

/** Leave a card you could throw right where it is. */
export function keepThrown() {
  if (get().state?.pending?.side !== 0 || get().busy || watching()) return;
  set({ idle: 0 });
  void runAction([{ type: 'endTurn' }]);
}

export function endTurn() {
  if (!myTurn()) return;
  release();
  set({ idle: 0 });
  void runAction([{ type: 'endTurn' }]);
}

/** Trade one hand card for a new draw: any time during your turn, as often as the rules allow. */
export const canSwap = () => {
  const { state, ctx } = get();
  return myTurn() && state!.players[0].cycles < ctx.rules.cyclesPerTurn && state!.players[0].deck.length > 0;
};

export function swapCard(cardId: string) {
  if (!canSwap()) return;
  sfx('swap');
  void runAction([{ type: 'cycle', cardId }]);
}

/** The Swap button: trades the picked card, or waits for you to pick one. */
export function pressSwap() {
  const { selection: sel, swapping } = get();
  if (!canSwap()) return;
  if (sel?.kind === 'hand') return swapCard(sel.cardId);
  release();
  set({ swapping: !swapping, pinned: null });
  refresh();
}

// ───────────────────────── history

export function hoverHistory(entry: HistoryEntry | null) {
  set({ hoverCard: entry ? { cardId: entry.cardId, entry: entry.id } : null });
}

export function clickHistory(entry: HistoryEntry) {
  release();
  set({ pinned: { cardId: entry.cardId, entry: entry.id } });
  refresh();
}

// ───────────────────────── highlights

/** Where a card can walk and strike next, and where it stands. */
function area(ctx: Ctx, s: GameState, u: Unit) {
  const out = new Map<string, MarkKind>();
  const moves = [...reachable(ctx, s, u).keys()];
  if (stat(ctx, s, u, 'strength') > 0) {
    const reach = stat(ctx, s, u, 'reach');
    for (const key of moves) {
      const [fx, fy] = key.split(',').map(Number);
      for (let y = 0; y < ctx.rules.height; y++)
        for (let x = 0; x < ctx.rules.width; x++) {
          if (!reaches(ctx, s, u.owner, { x: fx, y: fy }, { x, y }, reach)) continue;
          const at = unitAt(s, x, y);
          out.set(`${x},${y}`, at && at.owner !== u.owner ? 'attack' : 'reach');
        }
    }
  }
  const walk: MarkKind = u.owner === 0 ? 'move' : 'foe';
  for (const key of moves) out.set(key, walk);
  for (const key of passed(s, u, moves, stat(ctx, s, u, 'speed'))) out.set(key, walk);
  out.set(`${u.x},${u.y}`, walk);
  return out;
}

/** Allies it can walk past: their squares stay part of the blue, as in Fire Emblem. */
function passed(s: GameState, u: Unit, moves: string[], speed: number) {
  const open = moves.map((key) => key.split(',').map(Number));
  return s.units
    .filter((a) => a.owner === u.owner && a.uid !== u.uid && a.life > 0 && dist(a, u) <= speed)
    .filter((a) => open.some(([x, y]) => dist(a, { x, y }) === 1))
    .map((a) => `${a.x},${a.y}`);
}

export function refresh() {
  if (!stage) return;
  const { state, ctx, selection: sel, busy, hover, tracked, looked, drag } = get();
  // an obstacle shows its health only while pointed at, clicked, or about to be struck
  const wanted = new Set<number>();
  const under_ = state && hover ? obstacleAt(state, hover.x, hover.y) : undefined;
  if (under_) wanted.add(under_.uid);
  if (looked !== null) wanted.add(looked);
  if (sel?.kind === 'unit' && sel.target !== null) wanted.add(sel.target);
  stage.focusStones(wanted);
  // a target chosen, the camera leans in; it stays there for the blow and draws back after
  if (!busy) {
    let fight: Tile[] | null = null;
    if (state && sel?.kind === 'unit' && sel.mode === 'attack' && sel.target !== null) {
      const prey = unitById(state, sel.target);
      const rock = obstacleById(state, sel.target);
      if (prey) fight = [sel.to, prey];
      else if (rock) fight = [sel.to, ...tilesOf(rock).map(([x, y]) => ({ x, y }))];
    }
    stage.focusOn(fight);
  }
  // the squares of the card you are pointing at; otherwise of the one you clicked, or of the order you are giving
  const marks = new Map<string, MarkKind>();
  let path: [number, number][] | null = null;
  const mark = (x: number, y: number, kind: MarkKind) => marks.set(`${x},${y}`, kind);
  const tileMarks = (tiles: [number, number][], kind: MarkKind) => tiles.forEach(([x, y]) => mark(x, y, kind));

  if (state && !busy) {
    const kept = !sel && tracked !== null ? unitById(state, tracked) : undefined;
    if (state.phase === 'placeKing') {
      if (state.active === 0) for (let x = 0; x < ctx.rules.width; x++) mark(x, ctx.rules.height - 1, 'summon');
    } else if (state.phase === 'play' && sel?.kind === 'hand') {
      const card = ctx.lib[sel.cardId];
      if (card.cost <= state.players[0].coins) {
        if (card.type === 'item') for (const t of itemTargets(ctx, state, 0, card.id)) mark(t.x, t.y, t.owner === 0 ? 'heal' : 'attack');
        else tileMarks(summonTiles(ctx, state, 0), 'summon');
      }
    } else if (state.phase === 'play' && sel?.kind === 'unit' && unitById(state, sel.uid)) {
      const real = unitById(state, sel.uid)!;
      const { state: s, unit } = standing(sel);
      if (sel.mode === 'move' || sel.mode === 'walk') {
        const moves = real.moved ? [`${real.x},${real.y}`] : [...reachable(ctx, state, real).keys()];
        const reach = stat(ctx, state, real, 'reach');
        if (stat(ctx, state, real, 'strength') > 0)
          for (const key of moves) {
            const [fx, fy] = key.split(',').map(Number);
            for (let y = 0; y < ctx.rules.height; y++)
              for (let x = 0; x < ctx.rules.width; x++)
                if (reaches(ctx, state, real.owner, { x: fx, y: fy }, { x, y }, reach)) mark(x, y, unitAt(state, x, y)?.owner === 1 ? 'attack' : 'reach');
          }
        for (const key of moves) marks.set(key, 'move');
        for (const key of passed(state, real, moves, real.moved ? 0 : stat(ctx, state, real, 'speed'))) marks.set(key, 'move');
        marks.set(`${real.x},${real.y}`, 'move');
        if (hover && moves.includes(`${hover.x},${hover.y}`)) path = pathTo(sel.uid, hover);
      } else {
        mark(sel.to.x, sel.to.y, 'move');
        if (sel.mode === 'attack' || sel.mode === 'menu') {
          // the red of its reach, from where it now stands
          const reach = stat(ctx, s, unit, 'strength') > 0 ? stat(ctx, s, unit, 'reach') : 0;
          for (let y = 0; y < ctx.rules.height; y++)
            for (let x = 0; x < ctx.rules.width; x++) {
              if (dist({ x, y }, sel.to) > 0 && reaches(ctx, s, unit.owner, sel.to, { x, y }, reach) && !unitAt(s, x, y)) mark(x, y, 'reach');
            }
          for (const t of attackTargets(ctx, s, unit)) mark(t.x, t.y, 'attack');
          for (const o of obstacleTargets(ctx, s, unit)) tileMarks(tilesOf(o), 'attack');
        }
        if (sel.mode === 'protect') for (const t of protectTargets(ctx, s, unit)) mark(t.x, t.y, 'heal');
        if (sel.mode === 'ability') {
          const opts = abilityOptions(ctx, s, unit);
          if (opts) {
            const kind = (t: Unit): MarkKind => (t.owner === 0 ? 'heal' : 'attack');
            for (const t of [...opts.units, ...opts.affected]) mark(t.x, t.y, kind(t));
            tileMarks(opts.tiles, 'summon');
            if (sel.tile) mark(sel.tile.x, sel.tile.y, 'selected');
            for (const uid of takesTwo(unit) ? [sel.target, sel.also] : []) {
              const t = uid == null ? undefined : unitById(s, uid);
              if (t) mark(t.x, t.y, 'selected');
            }
          }
        }
      }
    } else if (state.phase === 'play' && kept) {
      for (const [key, kind] of area(ctx, state, kept)) marks.set(key, kind);
    } else if (state.phase === 'play' && useApp.getState().danger) {
      for (const key of threatTiles(ctx, state, 1)) marks.set(key, 'danger');
    }

    // pointing at another card shows its squares just as clicking it would. A card you are about to
    // act on keeps your own squares up, so the order in hand never vanishes under your finger.
    const under = !drag && hover ? unitAt(state, hover.x, hover.y) : undefined;
    const aimedAt = under && ['attack', 'heal', 'selected'].includes(marks.get(`${under.x},${under.y}`) ?? '');
    if (under && !aimedAt && under.uid !== (sel?.kind === 'unit' ? sel.uid : kept?.uid)) {
      marks.clear();
      path = null;
      for (const [key, kind] of area(ctx, state, under)) marks.set(key, kind);
    }
  }
  // where the card in the air may come down
  if (state?.pending && !busy && state.pending.side === 0 && !watching()) {
    marks.clear();
    path = null;
    tileMarks(throwTiles(ctx, state), 'summon');
    const flying = unitById(state, state.pending.uid);
    if (flying) mark(flying.x, flying.y, 'selected');
  }
  // the thing to press, or the card being talked about, in gold: it stands apart from the other squares lit
  const { coach } = get();
  const lesson = coach && !busy ? LESSONS[coach.step] : undefined;
  const talked = lesson && !lesson.order && lesson.who ? state?.units.find((u) => u.owner === 0 && u.cardId === lesson.who) : undefined;
  const gold = coachPress()?.tile ?? (talked ? [talked.x, talked.y] : undefined);
  // it breathes only once there is no line in the way waiting to be read
  const unread = !!coach && !coach.read && window.matchMedia(COACH_PHONE).matches;
  if (gold) marks.set(`${gold[0]},${gold[1]}`, talked || unread ? 'selected' : 'press');
  stage.setMarks(marks);
  stage.setPath(path);
  // the cursor rests on the chosen target, or else on the card you are commanding, until you point somewhere else
  const commanded = !busy && sel?.kind === 'unit' ? sel : null;
  stage.pick(commanded?.uid ?? null);
  const aimed = state && commanded && commanded.target !== null ? unitById(state, commanded.target) : undefined;
  stage.setCursor(state && !busy ? (hover ?? aimed ?? commanded?.to ?? null) : null);
}

useBattle.subscribe((now, before) => {
  if (!!now.coach === !!before.coach) return;
  setTraining(!!now.coach);
  stage?.holdDay(!!now.coach); // and there it is always day
});
