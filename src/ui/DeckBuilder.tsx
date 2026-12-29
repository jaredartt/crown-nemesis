/**
 * Build a deck: one king and fifteen different cards. The collection is on the left, the deck you are
 * building on the right; on a phone they are two tabs.
 */
import { IconArrowLeft, IconCheck, IconCopyPlus, IconCrownFilled, IconEraser, IconPlus, IconSearch, IconTrash, IconWand, IconX } from '@tabler/icons-react';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { randomDeck } from '../engine/ai';
import { CARD_BACKS, backOf } from '../net/backs';
import { readKey } from '../net/ladder';
import { connect, hasSession, useNet } from '../net/client';
import { online } from '../net/config';
import type { CardDef, CardType, Ctx } from '../engine/types';
import { deckProblem, libraryWith, newDeck, useApp, type SavedDeck } from '../store/app';
import { Avatar } from './Avatar';
import { Back } from './Back';
import { Art, CardFace } from './CardFace';

const TYPES: [CardType | 'all', string][] = [['all', 'All'], ['king', 'Kings'], ['unit', 'Units'], ['structure', 'Structures'], ['item', 'Items']];
const GROUPS = TYPES.slice(1) as [CardType, string][]; // the order cards are shown in
const COSTS = [1, 2, 3, 4, 5, 6]; // the last one means "and up"
const costBand = (c: CardDef) => Math.min(6, Math.max(1, c.cost));
const byCost = (a: CardDef, b: CardDef) => a.cost - b.cost || a.name.localeCompare(b.name);
const thumb = (c: CardDef) => ({ ...c.art.token, zoom: 1 });
/**
 * Where the roster's i-th portrait sits: a snake that goes down and up again as it goes right, `run` to a
 * line. Each spans two half-width columns and two half-height rows, so neighbours share their slopes.
 */
const snake = (i: number, run: number) => ({ gridColumn: `${(i % run) + 1} / span 2`, gridRow: `${Math.floor(i / run) * 2 + ((i % run) % 2) + 1} / span 2` });

/** What to do about a deck that can't be played, in as few and as plain words as will do. */
function fixFor(ctx: Ctx, deck: SavedDeck): string {
  if (ctx.lib[deck.kingId]?.type !== 'king') return 'Your deck has no king. Tap a king to choose one.';
  const cards = deck.cards.filter((id) => ctx.lib[id] && ctx.lib[id].type !== 'king' && !ctx.lib[id].token);
  if (new Set(cards).size !== cards.length) return 'Your deck has the same card twice. Press Clear, then Auto build.';
  const size = ctx.rules.deckSize;
  const off = Math.abs(size - cards.length);
  const cardsWord = off === 1 ? 'card' : 'cards';
  if (cards.length < size) return `Your deck needs ${off} more ${cardsWord}. Tap cards to add them, or press Fill in your deck.`;
  if (cards.length > size) return `Your deck has ${off} ${cardsWord} too many. Take ${off === 1 ? 'one' : 'them'} out to play.`;
  return 'This deck can’t play online. Swap out any card you made or changed yourself.';
}

function WhyHere({ text }: { text: string }) {
  const close = () => useApp.setState({ deckNotice: false });
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  return (
    <div className="modal">
      <div className="sheet quit" role="alertdialog" aria-label="Your deck isn’t ready">
        <h2>Your deck isn’t ready</h2>
        <p>{text}</p>
        <button className="btn primary" onClick={close} autoFocus>
          Oh, ok!
        </button>
      </div>
    </div>
  );
}

export function DeckBuilder() {
  const { decks, activeDeck, edits, rules, go, saveDeck, deleteDeck, selectDeck, deckNotice } = useApp();
  const ctx = useMemo(() => ({ lib: libraryWith(edits), rules }), [edits, rules]);
  const deck = decks.find((d) => d.id === activeDeck) ?? decks[0];
  const [type, setType] = useState<CardType | 'all'>('all');
  const [cost, setCost] = useState(0);
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'collection' | 'deck'>('collection');
  const [inspect, setInspect] = useState<string | null>(null);
  // the large card shown while the mouse points at a portrait, and the side of the screen it is on
  const [peek, setPeek] = useState<{ id: string; side: 'left' | 'right' } | null>(null);
  // a finger held still opens the card to be read; the lift that ends the hold is not a click
  const press = useRef<{ x: number; y: number; held: boolean; timer?: number }>({ x: 0, y: 0, held: false });
  const [sure, setSure] = useState(false);
  const me = useNet((s) => s.me);
  // as long a snake as fits at a good size, and never under four, so the kings always make their zigzag
  const grid = useRef<HTMLElement>(null);
  const [run, setRun] = useState(4);
  useLayoutEffect(() => {
    const el = grid.current!;
    const fit = new ResizeObserver(() => el.clientWidth && setRun(Math.max(4, Math.floor(el.clientWidth / 255) * 2 - 1)));
    fit.observe(el);
    return () => fit.disconnect();
  }, []);
  useEffect(() => {
    if (online && hasSession()) connect(); // to know which card backs are yours
  }, []);

  const all = Object.values(ctx.lib).filter((c) => !c.token);
  const q = query.trim().toLowerCase();
  const cards = all
    .filter((c) => (type === 'all' || c.type === type) && (!cost || (c.type !== 'king' && costBand(c) === cost)))
    .filter((c) => !q || [c.name, c.type, ...c.tags, c.ability?.name ?? ''].join(' ').toLowerCase().includes(q))
    .sort(byCost);
  const chosen = deck.cards.map((id) => ctx.lib[id]).filter((c) => c && !c.token && c.type !== 'king').sort(byCost);
  const king = ctx.lib[deck.kingId];
  const size = rules.deckSize;
  const full = chosen.length >= size;
  const problem = deckProblem(ctx, deck);
  const average = chosen.length ? chosen.reduce((sum, c) => sum + c.cost, 0) / chosen.length : 0;
  const curve = COSTS.map((n) => chosen.filter((c) => costBand(c) === n).length);
  const tallest = Math.max(4, ...curve);

  const save = (patch: Partial<SavedDeck>) => saveDeck({ ...deck, ...patch });
  const has = (c: CardDef) => (c.type === 'king' ? deck.kingId === c.id : deck.cards.includes(c.id));
  const toggle = (c: CardDef) => {
    if (c.type === 'king') return save({ kingId: c.id });
    if (deck.cards.includes(c.id)) return save({ cards: deck.cards.filter((id) => id !== c.id) });
    if (!full) save({ cards: [...chosen.map((x) => x.id), c.id] });
  };
  const fill = () => {
    const extra = all.filter((c) => c.type !== 'king' && !deck.cards.includes(c.id)).sort(() => Math.random() - 0.5);
    save({ cards: [...chosen.map((c) => c.id), ...extra.slice(0, size - chosen.length).map((c) => c.id)] });
  };
  // a right click is the shortcut: in or out of the deck without opening the card
  const quick = (c: CardDef) => (e: React.MouseEvent) => {
    e.preventDefault();
    toggle(c);
  };
  const letGo = () => window.clearTimeout(press.current.timer);
  const portrait = (c: CardDef) => ({
    onPointerEnter: (e: React.PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      // over your deck when it is on screen, else on the far side from the pointer
      const box = e.currentTarget.getBoundingClientRect();
      setPeek({ id: c.id, side: window.innerWidth >= 900 || box.left + box.width / 2 < window.innerWidth / 2 ? 'right' : 'left' });
    },
    onPointerDown: (e: React.PointerEvent) => {
      letGo();
      press.current = { x: e.clientX, y: e.clientY, held: false };
      if (e.pointerType === 'mouse') return;
      press.current.timer = window.setTimeout(() => {
        press.current.held = true;
        setInspect(c.id);
      }, 320);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 9) letGo(); // scrolling
    },
    onPointerUp: letGo,
    onPointerCancel: letGo,
    onPointerLeave: () => {
      letGo();
      setPeek(null);
    },
    onClick: () => {
      if (!press.current.held) toggle(c);
      press.current.held = false;
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(), // a held finger must not raise the phone's own menu
  });
  const peeked = peek && cards.find((c) => c.id === peek.id);
  const count = (t: CardType | 'all') => all.filter((c) => t === 'all' || c.type === t).length;

  return (
    <div className="page builder" data-view={view}>
      <header>
        <button className="btn ghost small" onClick={() => go('menu')}>
          <IconArrowLeft /> Menu
        </button>
        <h2>Deck builder</h2>
        <nav className="pills">
          {decks.map((d) => (
            <button
              key={d.id}
              className={`pill ${d.id === deck.id ? 'on' : ''}`}
              onClick={() => {
                selectDeck(d.id);
                setSure(false);
              }}
            >
              {d.name}
            </button>
          ))}
          <button
            className="pill add"
            onClick={() => {
              const d = newDeck(`Deck ${decks.length + 1}`);
              saveDeck(d);
              selectDeck(d.id);
            }}
          >
            <IconCopyPlus /> New deck
          </button>
        </nav>
      </header>

      <div className="segment" role="tablist">
        <button role="tab" aria-selected={view === 'collection'} onClick={() => setView('collection')}>
          Collection
        </button>
        <button role="tab" aria-selected={view === 'deck'} onClick={() => setView('deck')}>
          Your deck <b className={problem ? 'bad' : 'good'}>{chosen.length}/{size}</b>
        </button>
      </div>

      <section className="collection">
        <div className="toolbar">
          <div className="types">
            {TYPES.filter(([t]) => count(t)).map(([t, label]) => (
              <button key={t} className={type === t ? 'on' : ''} onClick={() => setType(t)}>
                {label} <small>{count(t)}</small>
              </button>
            ))}
          </div>
          <div className="costs" role="group" aria-label="Fragment cost">
            <button className={cost ? '' : 'on'} onClick={() => setCost(0)}>
              Any
            </button>
            {COSTS.map((n) => (
              <button key={n} className={`gem ${cost === n ? 'on' : ''}`} onClick={() => setCost(cost === n ? 0 : n)} aria-label={`Cost ${n}`}>
                {n === 6 ? '6+' : n}
              </button>
            ))}
          </div>
          <label className="search">
            <IconSearch />
            <input type="search" placeholder="Search cards" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
        </div>

        <main className="roster" ref={grid}>
          {GROUPS.map(([t, label]) => {
            const group = cards.filter((c) => c.type === t);
            if (!group.length) return null;
            return (
              <Fragment key={t}>
                <h3>
                  {label} <small>{group.length}</small>
                </h3>
                <div className="faces" style={{ '--cols': run + 1 } as CSSProperties}>
                  <div>
                    {group.map((c, i) => (
                      <button
                        key={c.id}
                        style={snake(i, run)}
                        className={has(c) ? 'on' : full && king ? 'rest' : ''}
                        aria-pressed={has(c)}
                        aria-label={c.name}
                        {...portrait(c)}
                      >
                        <Avatar card={c} />
                        {/* a king costs nothing: its rhombus carries the crown instead */}
                        <b>{c.type === 'king' ? <IconCrownFilled /> : c.cost}</b>
                      </button>
                    ))}
                  </div>
                </div>
              </Fragment>
            );
          })}
          {!cards.length && <p className="none">No card matches.</p>}
        </main>
      </section>

      <aside className="deck-panel">
        {king ? (
          <button className="king-hero" onClick={() => { setType('king'); setCost(0); setView('collection'); }}>
            <Art card={king} crop={thumb(king)} ratio={2.5} />
            <span>
              <small>Your king · tap to change</small>
              <b>{king.name}</b>
            </span>
          </button>
        ) : (
          <button className="king-hero empty-king" onClick={() => { setType('king'); setView('collection'); }}>
            Choose a king
          </button>
        )}

        <div className="deck-title">
          <input value={deck.name} maxLength={28} onChange={(e) => save({ name: e.target.value })} aria-label="Deck name" />
          <button
            className={sure ? 'sure' : ''}
            title="Delete deck"
            onClick={() => {
              if (sure) deleteDeck(deck.id);
              setSure(!sure);
            }}
            onBlur={() => setSure(false)}
          >
            <IconTrash /> {sure && 'Delete?'}
          </button>
        </div>

        <div className="deck-backs" role="radiogroup" aria-label="Card back">
          <small>Card back</small>
          {[...CARD_BACKS.filter((b) => !b.price || me?.backs.includes(b.id)), ...[...new Set(me?.backs.filter((id) => readKey(id)))].map(backOf)].map((back) => {
            const on = (deck.back ?? CARD_BACKS[0].id) === back.id;
            return (
              <button key={back.id} role="radio" aria-checked={on} aria-label={back.name} title={back.name} className={on ? 'on' : ''} onClick={() => save({ back: back.id })}>
                <Back id={back.id} />
              </button>
            );
          })}
          <button className="more" onClick={() => go('shop')}>
            <IconPlus /> <span>Shop</span>
          </button>
        </div>

        <div className="meter">
          <b className={problem ? 'bad' : 'good'}>
            {chosen.length}
            <small>/{size}</small>
          </b>
          <div>
            <div className="fill">
              <i style={{ width: `${Math.min(100, (chosen.length / size) * 100)}%` }} />
            </div>
            <p className={problem ? 'bad' : 'good'}>{problem ? (full ? problem : `Add ${size - chosen.length} more`) : 'Ready to play'}</p>
          </div>
        </div>

        <div className="curve" aria-label="Cards per fragment cost">
          {curve.map((n, i) => (
            <button key={i} onClick={() => { setCost(cost === i + 1 ? 0 : i + 1); setView('collection'); }}>
              <em>{n || ''}</em>
              <span>
                <i style={{ height: `${(n / tallest) * 100}%` }} />
              </span>
              <small>{i === 5 ? '6+' : i + 1}</small>
            </button>
          ))}
        </div>
        <p className="makeup">
          <span>average cost {average.toFixed(1)}</span>
        </p>

        <ul>
          {GROUPS.map(([t, label]) => {
            const group = chosen.filter((c) => c.type === t);
            if (!group.length) return null;
            return (
              <Fragment key={t}>
                <li className="group">
                  {label} <small>{group.length}</small>
                </li>
                {group.map((c) => (
                  <li key={c.id}>
                    <button onClick={() => setInspect(c.id)} onContextMenu={quick(c)} title={c.name}>
                      <span className="gem">{c.type === 'king' ? <IconCrownFilled /> : c.cost}</span>
                      <span className="name">{c.name}</span>
                      <Art card={c} crop={thumb(c)} ratio={2.4} />
                    </button>
                  </li>
                ))}
              </Fragment>
            );
          })}
          {Array.from({ length: Math.max(0, size - chosen.length) }, (_, i) => (
            <li key={`empty-${i}`} className="vacant">
              <span className="gem" />
              Empty
            </li>
          ))}
        </ul>

        <div className="deck-actions">
          <button className="btn small" onClick={() => save(randomDeck(ctx))} title="Build a whole deck for me">
            <IconWand /> Auto build
          </button>
          <button className="btn small" disabled={full} onClick={fill} title="Fill the empty slots">
            <IconPlus /> Fill
          </button>
          <button className="btn small ghost" disabled={!chosen.length} onClick={() => save({ cards: [] })}>
            <IconEraser /> Clear
          </button>
        </div>
      </aside>

      {peeked && !inspect && (
        <div className={`roster-peek ${peek.side}`}>
          <CardFace key={peeked.id} card={peeked} ctx={ctx} detail />
        </div>
      )}

      {deckNotice && <WhyHere text={fixFor(ctx, deck)} />}
      {inspect && ctx.lib[inspect] && (
        <Inspect
          card={ctx.lib[inspect]}
          ctx={ctx}
          has={has(ctx.lib[inspect])}
          full={full}
          close={() => setInspect(null)}
          act={() => {
            toggle(ctx.lib[inspect]);
            setInspect(null);
          }}
        />
      )}
    </div>
  );
}

function Inspect({ card, ctx, has, full, close, act }: { card: CardDef; ctx: Ctx; has: boolean; full: boolean; close: () => void; act: () => void }) {
  // a click counts only if it began here: the lift that ends a hold never does
  const pressed = useRef(false);
  const king = card.type === 'king';
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if (e.key === 'Enter') {
        e.preventDefault();
        if (king ? !has : has || !full) act();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const label = king ? (has ? 'Your king' : 'Choose as king') : has ? 'Remove from deck' : full ? 'Deck is full' : 'Add to deck';
  return (
    <div
      className="modal inspect"
      onPointerDownCapture={() => (pressed.current = true)}
      onClickCapture={(e) => !pressed.current && e.detail > 0 && e.stopPropagation()}
      onClick={close}
    >
      <div onClick={(e) => e.stopPropagation()}>
        <CardFace card={card} ctx={ctx} detail />
        <button className={`btn ${has && !king ? '' : 'primary'}`} disabled={king ? has : !has && full} onClick={act}>
          {has && !king ? <IconX /> : <IconCheck />} {label}
        </button>
        <button className="btn ghost small" onClick={close}>
          Close
        </button>
      </div>
    </div>
  );
}
