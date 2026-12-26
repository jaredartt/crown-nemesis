/** Drives a match: what is selected, what gets highlighted, when the computer plays. */
import { create } from 'zustand';
import { sfx } from '../audio/audio';
import { chooseActions, randomDeck } from '../engine/ai';
import { apply, newGame } from '../engine/game';
import {
  abilityOptions, attackTargets, canAct, cardOf, dist, itemTargets, reachable, stat, summonTiles, threatTiles, unitAt, unitById,
} from '../engine/query';
import type { Action, Ctx, GameEvent, GameState, Unit } from '../engine/types';
import type { Banner, DuelSide, Stage, Tile } from '../scene/stage';
import type { MarkKind } from '../scene/meshes';
import { currentCtx, deckProblem, useApp } from './app';
import { addEntries, describeAction, type HistoryEntry } from './history';

export interface PreviewRef {
  cardId: string;
  uid?: number;
  entry?: number; // the history line it was opened from
}

export type Selection =
  | { kind: 'hand'; cardId: string; target: number | null }
  | {
      kind: 'unit';
      uid: number;
      mode: 'move' | 'menu' | 'attack' | 'ability';
      to: Tile; // where it will act from
      target: number | null; // locked unit
      tile: Tile | null; // locked tile (abilities)
    };

export interface Forecast {
  attacker: { uid: number; name: string; before: number; after: number; max: number };
  defender: { uid: number; name: string; before: number; after: number; max: number };
  counter: boolean;
}

interface BattleState {
  ctx: Ctx;
  state: GameState | null; // the truth (hand and coins update from this at once)
  shown: GameState | null; // updated once the animation has caught up
  busy: boolean;
  selection: Selection | null;
  hover: Tile | null;
  hoverCard: PreviewRef | null;
  pinned: PreviewRef | null;
  forecast: Forecast | null;
  banner: (Banner & { key: number }) | null;
  duel: [DuelSide, DuelSide] | null;
  history: HistoryEntry[];
  swapping: boolean; // "Swap" was pressed and the next hand card is traded
  clock: number | null; // seconds left, only once your turn is nearly out of time
}

const initial = (): BattleState => ({
  ctx: currentCtx(),
  state: null,
  shown: null,
  busy: false,
  selection: null,
  hover: null,
  hoverCard: null,
  pinned: null,
  forecast: null,
  banner: null,
  duel: null,
  history: [],
  swapping: false,
  clock: null,
});

export const useBattle = create<BattleState>(initial);
const get = useBattle.getState;
const set = useBattle.setState;

let stage: Stage | null = null;
let session = 0;
let bannerKey = 0;
let entryId = 0;

export function attachStage(s: Stage) {
  stage = s;
  if (import.meta.env.DEV) Object.assign(window, { cnStage: s });
  s.on = {
    hover: hoverTile,
    click: clickTile,
    cancel,
    banner: (b) => set({ banner: { ...b, key: ++bannerKey } }),
    duel: (duel) => set({ duel }),
  };
}

export function startBattle() {
  if (!stage) return;
  const app = useApp.getState();
  const ctx = currentCtx();
  const deck = app.decks.find((d) => d.id === app.activeDeck) ?? app.decks[0];
  if (deckProblem(ctx, deck)) return app.go('decks');
  session++;
  let rival = randomDeck(ctx);
  for (let i = 0; i < 8 && rival.kingId === deck.kingId; i++) rival = randomDeck(ctx);
  const state = newGame(ctx, [deck, rival], (Math.random() * 2 ** 31) | 0).state;
  stage.reset();
  stage.ctx = ctx;
  stage.duels = app.duels;
  void stage.prepare();
  set({ ...initial(), ctx, state, shown: state });
  startClock();
  stage.setMode('battle');
  app.go('battle');
  refresh();
}

export function leaveBattle() {
  session++;
  stopClock();
  stage?.reset();
  stage?.setMode('menu');
  set(initial());
  useApp.getState().go('menu');
}

const myTurn = () => {
  const { state, busy } = get();
  return !!state && !busy && state.phase === 'play' && state.active === 0;
};

// ───────────────────────── the turn clock

const TURN_SECONDS = 60;
export const TURN_WARNING = 15;
let ticking: ReturnType<typeof setInterval> | undefined;

/** One minute to think. It waits while things animate or the settings are open. */
function startClock() {
  stopClock();
  let turn = -1;
  let left = TURN_SECONDS;
  let last = performance.now();
  ticking = setInterval(() => {
    const now = performance.now();
    const passed = Math.min(0.5, (now - last) / 1000); // a sleeping tab doesn't use up your turn
    last = now;
    const { state, busy, clock } = get();
    if (!state || state.phase !== 'play' || state.active !== 0) {
      if (clock !== null) set({ clock: null });
      return;
    }
    if (state.turn !== turn) {
      turn = state.turn;
      left = TURN_SECONDS;
      if (clock !== null) set({ clock: null });
    }
    if (busy || document.hidden || useApp.getState().settingsOpen) return;
    const before = left;
    left -= passed;
    if (left <= 0) {
      set({ clock: null });
      endTurn();
    } else if (left <= TURN_WARNING) {
      if (left <= 5 && Math.ceil(left) !== Math.ceil(before)) sfx('tick');
      set({ clock: Math.round(left * 10) / 10 });
    }
  }, 100);
}

function stopClock() {
  clearInterval(ticking);
  ticking = undefined;
}

// ───────────────────────── performing actions

async function perform(actions: Action[]) {
  const mine = session;
  set({ busy: true, selection: null, forecast: null, pinned: null, swapping: false });
  refresh();
  for (const action of actions) {
    const { state, ctx } = get();
    if (!state || mine !== session) return;
    const step = apply(ctx, state, action);
    if (step.state === state) break;
    set({ state: step.state });
    await stage!.play(step.events, step.state);
    if (mine !== session) return;
    const drafts = describeAction(ctx, state, action, step.events);
    set({ shown: step.state, history: addEntries(get().history, drafts, () => ++entryId) });
    if (step.events.some((e) => e.type === 'win')) sfx(step.state.winner === 0 ? 'win' : 'lose');
  }
  set({ busy: false });
  refresh();
}

async function runAction(actions: Action[]) {
  const mine = session;
  await perform(actions);
  if (mine === session) await enemyTurn();
}

async function enemyTurn() {
  const mine = session;
  for (let guard = 0; guard < 60; guard++) {
    const { state, ctx } = get();
    if (mine !== session || !state || state.phase !== 'play' || state.active !== 1) return;
    set({ busy: true });
    await new Promise((r) => setTimeout(r, 320));
    if (mine !== session) return;
    const actions = guard > 40 ? [{ type: 'endTurn' } as Action] : chooseActions(ctx, state);
    await perform(actions);
    if (mine === session && get().state === state) await perform([{ type: 'endTurn' }]);
  }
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
  return {
    unit,
    defend: !!ctx.rules.statuses.find((st) => st.id === ctx.rules.guardStatus),
    attack: attackTargets(ctx, s, unit).length > 0,
    ability: ab?.kind === 'ability' ? { name: ab.name, ready: !!opts, needsPick: !!opts?.needsPick } : null,
  };
}

function forecastFor(sel: Extract<Selection, { kind: 'unit' }>, targetUid: number): Forecast | null {
  const { ctx } = get();
  const { state: s, unit } = standing(sel);
  const target = unitById(s, targetUid);
  if (!target || !attackTargets(ctx, s, unit).some((t) => t.uid === targetUid)) return null;
  const step = apply(ctx, s, { type: 'attack', uid: unit.uid, target: targetUid });
  const life = (uid: number) => unitById(step.state, uid)?.life ?? 0;
  const side = (u: Unit) => ({ uid: u.uid, name: cardOf(ctx, u).name, before: u.life, after: life(u.uid), max: cardOf(ctx, u).life });
  return {
    attacker: side(unit),
    defender: side(target),
    counter: step.events.some((e: GameEvent) => e.type === 'hit' && e.kind === 'counter'),
  };
}

/** Pick where to strike from: stay put if possible, otherwise the closest safe tile that reaches. */
function approach(u: Unit, target: Unit): Tile | null {
  const { ctx, state } = get();
  const reach = stat(ctx, state!, u, 'reach');
  if (dist(u, target) <= reach) return tileOf(u);
  if (u.moved) return null;
  const danger = threatTiles(ctx, state!, 1);
  const spots = [...reachable(ctx, state!, u).entries()]
    .map(([key, path]) => {
      const [x, y] = key.split(',').map(Number);
      return { x, y, steps: path.length - 1 };
    })
    .filter((p) => dist(p, target) <= reach)
    .sort((a, b) => Number(dist(a, target) <= stat(ctx, state!, target, 'reach')) - Number(dist(b, target) <= stat(ctx, state!, target, 'reach'))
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

/** Attack, ability, wait — from the little menu or from clicking a target. */
export function chooseMenu(choice: 'attack' | 'ability' | 'defend' | 'wait') {
  const sel = get().selection;
  if (!myTurn() || sel?.kind !== 'unit') return;
  if (choice === 'wait' || choice === 'defend') return commit(sel, { type: choice, uid: sel.uid });
  set({ selection: { ...sel, mode: choice, target: null, tile: null }, forecast: null });
  refresh();
}

function commit(sel: Extract<Selection, { kind: 'unit' }>, action: Action) {
  const unit = unitById(get().state!, sel.uid)!;
  const move: Action[] = same(sel.to, unit) ? [] : [{ type: 'move', uid: sel.uid, x: sel.to.x, y: sel.to.y }];
  void runAction([...move, action]);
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
  if (sel.target !== null) return commit(sel, { type: 'ability', uid: sel.uid, target: sel.target });
  if (sel.tile) return commit(sel, { type: 'ability', uid: sel.uid, x: sel.tile.x, y: sel.tile.y });
}

export function cancel() {
  const { selection: sel, busy, swapping } = get();
  if (busy) return;
  if (sel || swapping) sfx('back');
  if (swapping) return set({ swapping: false });
  set({ pinned: null, forecast: null });
  if (!sel) return;
  if (sel.kind === 'hand') set({ selection: null });
  else if (sel.mode === 'attack' || sel.mode === 'ability') set({ selection: { ...sel, mode: 'menu', target: null, tile: null } });
  else if (sel.mode === 'menu') {
    const unit = unitById(get().state!, sel.uid)!;
    void goTo(sel, tileOf(unit));
    set({ selection: { ...sel, mode: 'move', to: tileOf(unit) } });
  } else set({ selection: null });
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
  if (busy) return stage?.hurry();
  if (state.phase === 'placeKing') {
    if (tile && tile.y === ctx.rules.height - 1) void runAction([{ type: 'placeKing', x: tile.x }]);
    return;
  }
  const u = tile ? unitAt(state, tile.x, tile.y) : undefined;
  const mine = state.phase === 'play' && state.active === 0;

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

    if (sel.mode === 'ability') {
      const opts = abilityOptions(ctx, s, unit);
      if (opts && at && opts.units.some((t) => t.uid === at.uid)) {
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

    if ((sel.mode === 'attack' || sel.mode === 'menu') && at && at.owner === 1) {
      if (attackTargets(ctx, s, unit).some((t) => t.uid === at.uid)) {
        if (sel.mode === 'attack' && sel.target === at.uid) return confirm();
        set({ selection: { ...sel, mode: 'attack', target: at.uid }, forecast: forecastFor(sel, at.uid) });
        return refresh();
      }
    }

    if (sel.mode === 'move') {
      const real = unitById(state, sel.uid)!;
      // an enemy: walk into range and show the forecast
      if (u && u.owner === 1) {
        const from = approach(real, u);
        if (from && stat(ctx, state, real, 'strength') > 0) {
          await goTo(sel, from);
          const next = { ...sel, mode: 'attack' as const, to: from, target: u.uid };
          set({ selection: next, forecast: forecastFor(next, u.uid), pinned: { cardId: u.cardId, uid: u.uid } });
          return refresh();
        }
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
  set({ pinned: u ? { cardId: u.cardId, uid: u.uid } : null });
  if (u && mine && u.owner === 0 && canAct(ctx, u)) selectUnit(u);
  else refresh();
}

function hoverTile(tile: Tile | null) {
  const { state, selection: sel, busy } = get();
  if (same(tile, get().hover) || (!tile && !get().hover)) return;
  const u = tile && state ? unitAt(state, tile.x, tile.y) : undefined;
  set({ hover: tile, hoverCard: u ? { cardId: u.cardId, uid: u.uid } : null });
  if (!busy && sel?.kind === 'unit' && sel.target === null) {
    const at = tile ? unitAt(standing(sel).state, tile.x, tile.y) : undefined;
    set({ forecast: sel.mode === 'attack' && at && at.owner === 1 ? forecastFor(sel, at.uid) : null });
  }
  refresh();
}

export function hoverHand(cardId: string | null) {
  set({ hoverCard: cardId ? { cardId } : null });
}

export function clickHand(cardId: string, element: HTMLElement) {
  const { selection: sel, state, busy, swapping } = get();
  if (!state || busy) return;
  if (swapping) return swapCard(cardId);
  const again = sel?.kind === 'hand' && sel.cardId === cardId;
  release();
  set({ pinned: again ? null : { cardId }, selection: again || !myTurn() ? null : { kind: 'hand', cardId, target: null } });
  stage?.setHandOrigin(again ? null : element.getBoundingClientRect());
  refresh();
}

/** Clicking the empty background clears the pinned preview. */
export function clearPinned() {
  if (get().busy) return;
  release();
  set({ pinned: null });
  refresh();
}

export function endTurn() {
  if (!myTurn()) return;
  release();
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
  set({ hoverCard: entry?.cardId ? { cardId: entry.cardId, entry: entry.id } : null });
}

export function clickHistory(entry: HistoryEntry) {
  if (!entry.cardId) return;
  release();
  set({ pinned: { cardId: entry.cardId, entry: entry.id } });
  refresh();
}

// ───────────────────────── highlights

export function refresh() {
  if (!stage) return;
  const { state, ctx, selection: sel, busy, hover } = get();
  const marks = new Map<string, MarkKind>();
  let path: [number, number][] | null = null;
  const mark = (x: number, y: number, kind: MarkKind) => marks.set(`${x},${y}`, kind);
  const tileMarks = (tiles: [number, number][], kind: MarkKind) => tiles.forEach(([x, y]) => mark(x, y, kind));

  if (state && !busy) {
    if (state.phase === 'placeKing') {
      for (let x = 0; x < ctx.rules.width; x++) mark(x, ctx.rules.height - 1, 'summon');
    } else if (state.phase === 'play' && sel?.kind === 'hand') {
      const card = ctx.lib[sel.cardId];
      if (card.cost <= state.players[0].coins) {
        if (card.type === 'item') for (const t of itemTargets(ctx, state, 0, card.id)) mark(t.x, t.y, t.owner === 0 ? 'heal' : 'attack');
        else tileMarks(summonTiles(ctx, state, 0), 'summon');
      }
    } else if (state.phase === 'play' && sel?.kind === 'unit' && unitById(state, sel.uid)) {
      const real = unitById(state, sel.uid)!;
      const { state: s, unit } = standing(sel);
      if (sel.mode === 'move') {
        const moves = real.moved ? [`${real.x},${real.y}`] : [...reachable(ctx, state, real).keys()];
        const reach = stat(ctx, state, real, 'reach');
        if (stat(ctx, state, real, 'strength') > 0)
          for (const key of moves) {
            const [fx, fy] = key.split(',').map(Number);
            for (let y = 0; y < ctx.rules.height; y++)
              for (let x = 0; x < ctx.rules.width; x++)
                if (dist({ x, y }, { x: fx, y: fy }) <= reach) mark(x, y, unitAt(state, x, y)?.owner === 1 ? 'attack' : 'reach');
          }
        for (const key of moves) marks.set(key, 'move');
        marks.set(`${real.x},${real.y}`, 'selected');
        if (hover && moves.includes(`${hover.x},${hover.y}`)) path = pathTo(sel.uid, hover);
      } else {
        mark(sel.to.x, sel.to.y, 'selected');
        if (sel.mode === 'attack' || sel.mode === 'menu') {
          for (const t of attackTargets(ctx, s, unit)) mark(t.x, t.y, 'attack');
        }
        if (sel.mode === 'ability') {
          const opts = abilityOptions(ctx, s, unit);
          if (opts) {
            const kind = (t: Unit): MarkKind => (t.owner === 0 ? 'heal' : 'attack');
            for (const t of [...opts.units, ...opts.affected]) mark(t.x, t.y, sel.target === t.uid ? 'selected' : kind(t));
            tileMarks(opts.tiles, 'summon');
            if (sel.tile) mark(sel.tile.x, sel.tile.y, 'selected');
          }
        }
        if (sel.target !== null) {
          const t = unitById(s, sel.target);
          if (t) mark(t.x, t.y, 'selected');
        }
      }
    } else if (state.phase === 'play' && useApp.getState().danger) {
      for (const key of threatTiles(ctx, state, 1)) marks.set(key, 'danger');
    }
  }
  stage.setMarks(marks);
  stage.setPath(path);
  stage.setCursor(state && !busy ? hover : null);
}
