/** Turns what an action did into one line of the match history. */
import type { Action, Ctx, GameEvent, GameState, Side } from '../engine/types';

export type EntryKind = 'king' | 'summon' | 'item' | 'attack' | 'ability' | 'defend' | 'move' | 'defeat';

export interface HistoryEntry {
  id: number;
  kind: EntryKind;
  side: Side;
  cardId: string;
  uid?: number;
  target?: { cardId: string; side: Side };
  title: string;
  results: string[];
}

type Draft = Omit<HistoryEntry, 'id'>;

export function describeAction(ctx: Ctx, before: GameState, action: Action, events: GameEvent[]): Draft[] {
  const units = new Map(before.units.map((u) => [u.uid, { cardId: u.cardId, side: u.owner }]));
  for (const e of events) if (e.type === 'summon') units.set(e.uid, { cardId: e.cardId, side: e.side });
  const side = before.active;
  const card = (cardId: string) => ctx.lib[cardId]?.name ?? cardId;
  const name = (uid: number) => {
    const rock = before.obstacles.find((o) => o.uid === uid);
    return rock ? `the ${rock.kind}` : card(units.get(uid)?.cardId ?? '');
  };
  const status = (id: string) => ctx.rules.statuses.find((s) => s.id === id)?.name ?? id;

  const results = () => {
    const lines: string[] = [];
    for (const e of events) {
      if (e.type === 'hit') lines.push(e.luck === 'parry' ? `${name(e.to)} parried` : `${name(e.to)} −${e.amount}${e.luck === 'crit' ? ' critical' : ''}`);
      else if (e.type === 'heal') lines.push(`${name(e.to)} +${e.amount}`);
      else if (e.type === 'status' && e.on) lines.push(`${name(e.to)}: ${status(e.status)}`);
      else if (e.type === 'buff') lines.push(`${name(e.to)} ${e.amount > 0 ? '+' : ''}${e.amount} ${e.stat}`);
      else if (e.type === 'death') lines.push(`${name(e.uid)} fell`);
      else if (e.type === 'crumble') lines.push(`${name(e.uid).replace('the ', 'The ')} broke`);
    }
    return lines;
  };

  if (action.type === 'placeKing')
    return events.flatMap((e) =>
      e.type === 'summon' ? [{ kind: 'king' as const, side: e.side, cardId: e.cardId, uid: e.uid, title: `${card(e.cardId)} took the field`, results: [] }] : [],
    );

  if (action.type === 'summon') {
    const mine = events.find((e) => e.type === 'summon');
    return [{ kind: 'summon', side, cardId: action.cardId, uid: mine?.type === 'summon' ? mine.uid : undefined, title: `${card(action.cardId)} was summoned`, results: results() }];
  }

  if (action.type === 'item') {
    const target = units.get(action.target);
    return [{ kind: 'item', side, cardId: action.cardId, target, title: `${card(action.cardId)} on ${name(action.target)}`, results: results() }];
  }

  if (action.type === 'attack' || action.type === 'ability') {
    const user = units.get(action.uid);
    if (!user) return [];
    const used = events.find((e) => e.type === 'ability' && e.uid === action.uid && !e.passive);
    const aimed = action.type === 'attack' ? action.target : used?.type === 'ability' ? used.targets.find((t) => t !== action.uid) : undefined;
    const title =
      action.type === 'attack'
        ? `${card(user.cardId)} attacked ${name(action.target)}`
        : `${card(user.cardId)} used ${ctx.lib[user.cardId].ability?.name ?? 'its ability'}`;
    return [{ kind: action.type, side, cardId: user.cardId, uid: action.uid, target: aimed === undefined ? undefined : units.get(aimed), title, results: results() }];
  }

  if (action.type === 'defend') {
    const u = units.get(action.uid);
    return u ? [{ kind: 'defend', side, cardId: u.cardId, uid: action.uid, target: units.get(action.target), title: `${card(u.cardId)} protected ${name(action.target)}`, results: results() }] : [];
  }

  if (action.type === 'move') {
    const u = units.get(action.uid);
    return u ? [{ kind: 'move', side, cardId: u.cardId, uid: action.uid, title: `${card(u.cardId)} moved`, results: results() }] : [];
  }

  if (action.type === 'cycle') return []; // swaps are nobody's business

  if (action.type === 'throw') {
    const thrown = events.find((e) => e.type === 'move');
    const uid = thrown?.type === 'move' ? thrown.uid : undefined;
    const flew = uid === undefined ? undefined : units.get(uid);
    return flew ? [{ kind: 'move', side: flew.side, cardId: flew.cardId, uid, title: `${card(flew.cardId)} was thrown`, results: ['set down elsewhere'] }] : [];
  }

  // end of turn: only report who fell to poison and the like
  return events.flatMap((e) =>
    e.type === 'death' ? [{ kind: 'defeat' as const, side: e.side, cardId: e.cardId, title: `${card(e.cardId)} fell`, results: [] }] : [],
  );
}

/** Add entries, newest last. A move followed by that unit's strike is one action, not two. */
export function addEntries(history: HistoryEntry[], drafts: Draft[], nextId: () => number): HistoryEntry[] {
  let out = history;
  for (const d of drafts) {
    const last = out[out.length - 1];
    if ((d.kind === 'attack' || d.kind === 'ability' || d.kind === 'defend') && last?.kind === 'move' && last.uid === d.uid && !last.results.length) out = out.slice(0, -1);
    out = [...out, { ...d, id: nextId() }];
  }
  return out.slice(-60);
}
