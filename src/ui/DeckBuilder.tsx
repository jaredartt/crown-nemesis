/** Build a deck: one king and fifteen different cards. */
import { IconArrowBackUp, IconCheck, IconCopyPlus, IconPlus, IconTrash, IconWand, IconX } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { randomDeck } from '../engine/ai';
import type { CardDef, CardType } from '../engine/types';
import { deckProblem, libraryWith, newDeck, useApp, type SavedDeck } from '../store/app';
import { CardFace } from './CardFace';

const FILTERS: (CardType | 'all')[] = ['all', 'king', 'unit', 'structure', 'item'];

export function DeckBuilder() {
  const { decks, activeDeck, edits, rules, go, saveDeck, deleteDeck, selectDeck } = useApp();
  const ctx = useMemo(() => ({ lib: libraryWith(edits), rules }), [edits, rules]);
  const deck = decks.find((d) => d.id === activeDeck) ?? decks[0];
  const [filter, setFilter] = useState<CardType | 'all'>('all');
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);

  const cards = Object.values(ctx.lib)
    .filter((c) => !c.token && (filter === 'all' || c.type === filter))
    .sort((a, b) => Number(b.type === 'king') - Number(a.type === 'king') || a.cost - b.cost || a.name.localeCompare(b.name));
  const chosen = deck.cards.map((id) => ctx.lib[id]).filter(Boolean).sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));
  const king = ctx.lib[deck.kingId];
  const problem = deckProblem(ctx, deck);
  const preview = ctx.lib[pinned ?? hover ?? ''];

  const save = (patch: Partial<SavedDeck>) => saveDeck({ ...deck, ...patch });
  const has = (c: CardDef) => (c.type === 'king' ? deck.kingId === c.id : deck.cards.includes(c.id));
  const toggle = (c: CardDef) => {
    setPinned(c.id);
    if (c.type === 'king') return save({ kingId: c.id });
    if (deck.cards.includes(c.id)) return save({ cards: deck.cards.filter((id) => id !== c.id) });
    if (chosen.length < rules.deckSize) save({ cards: [...chosen.map((x) => x.id), c.id] });
  };
  const curve = Array.from({ length: 8 }, (_, i) => chosen.filter((c) => Math.min(c.cost, 8) === i + 1).length);

  return (
    <div className="page deck-page" onClick={() => setPinned(null)}>
      <header>
        <button className="btn ghost small" onClick={() => go('menu')}>
          <IconArrowBackUp /> Menu
        </button>
        <h2>Decks</h2>
        <nav className="pills">
          {FILTERS.map((f) => (
            <button key={f} className={`pill ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>
              {f === 'all' ? 'All' : `${f}s`}
            </button>
          ))}
        </nav>
      </header>

      <aside className="preview">{preview && <CardFace card={preview} ctx={ctx} detail />}</aside>

      <main className="card-grid">
        {cards.map((c) => (
          <button
            key={c.id}
            className={`slot ${has(c) ? 'in-deck' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              toggle(c);
            }}
            onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(c.id)}
            onPointerLeave={() => setHover(null)}
          >
            <CardFace card={c} ctx={ctx} />
            {has(c) && (
              <span className="tick">
                <IconCheck />
              </span>
            )}
          </button>
        ))}
      </main>

      <section className="deck-list" onClick={(e) => e.stopPropagation()}>
        <div className="row tabs">
          {decks.map((d) => (
            <button key={d.id} className={`pill ${d.id === deck.id ? 'on' : ''}`} onClick={() => selectDeck(d.id)}>
              {d.name}
            </button>
          ))}
          <button
            className="icon-btn"
            title="New deck"
            onClick={() => {
              const d = newDeck(`Deck ${decks.length + 1}`);
              saveDeck(d);
              selectDeck(d.id);
            }}
          >
            <IconCopyPlus />
          </button>
        </div>
        <input className="deck-name" value={deck.name} maxLength={28} onChange={(e) => save({ name: e.target.value })} aria-label="Deck name" />
        <p className={`count ${problem ? 'bad' : 'good'}`}>{problem ?? 'Ready to play'}</p>
        <div className="curve" title="Cards per coin cost">
          {curve.map((n, i) => (
            <div key={i}>
              <i style={{ height: `${Math.min(100, n * 18)}%` }} />
              <small>{i === 7 ? '8+' : i + 1}</small>
            </div>
          ))}
        </div>
        <ul>
          {king && (
            <li className="king">
              <span className="rhomb">♛</span>
              {king.name}
            </li>
          )}
          {chosen.map((c) => (
            <li key={c.id} onPointerEnter={() => setHover(c.id)} onPointerLeave={() => setHover(null)}>
              <span className="rhomb">{c.cost}</span>
              {c.name}
              <button className="x" onClick={() => toggle(c)} title="Remove">
                <IconX />
              </button>
            </li>
          ))}
        </ul>
        <div className="row">
          <button className="btn small" onClick={() => save(randomDeck(ctx))}>
            <IconWand /> Auto
          </button>
          <button
            className="btn small"
            onClick={() => {
              const room = rules.deckSize - chosen.length;
              const extra = Object.values(ctx.lib).filter((c) => !c.token && c.type !== 'king' && !deck.cards.includes(c.id));
              save({ cards: [...chosen.map((c) => c.id), ...extra.sort(() => Math.random() - 0.5).slice(0, room).map((c) => c.id)] });
            }}
          >
            <IconPlus /> Fill
          </button>
          <button className="btn small ghost" onClick={() => save({ cards: [] })}>
            Clear
          </button>
          <button className="icon-btn" title="Delete deck" onClick={() => deleteDeck(deck.id)}>
            <IconTrash />
          </button>
        </div>
      </section>
    </div>
  );
}
