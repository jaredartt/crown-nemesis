/** Everything that survives a reload: card edits, rules, decks and settings (kept in localStorage). */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { DEFAULT_LIBRARY } from '../data/cards';
import { randomDeck } from '../engine/ai';
import { DEFAULT_RULES } from '../engine/rules';
import type { CardDef, Ctx, Library, Rules } from '../engine/types';

export type Screen = 'loading' | 'menu' | 'decks' | 'workshop' | 'howto' | 'battle';

export interface SavedDeck {
  id: string;
  name: string;
  kingId: string;
  cards: string[];
}

const STARTER: SavedDeck = {
  id: 'starter',
  name: 'Ashen Vanguard',
  kingId: 'dereo',
  cards: ['shu', 'mako', 'staccata', 'himanta', 'marin', 'keidos', 'dorme', 'eva', 'solenne', 'wuzu', 'war-banner', 'stone-wall', 'healing-potion', 'fire-flask', 'temporal-shield'],
};

interface AppState {
  screen: Screen;
  edits: Record<string, CardDef>;
  rules: Rules;
  decks: SavedDeck[];
  activeDeck: string;
  duels: boolean;
  danger: boolean;
  storageFull: boolean;
  go: (screen: Screen) => void;
  saveCard: (card: CardDef) => void;
  resetCard: (id: string) => void;
  setRules: (rules: Rules) => void;
  saveDeck: (deck: SavedDeck) => void;
  deleteDeck: (id: string) => void;
  selectDeck: (id: string) => void;
  toggle: (key: 'duels' | 'danger') => void;
  importData: (json: string) => boolean;
  exportData: () => string;
  resetAll: () => void;
}

export const useApp = create<AppState>()(
  persist(
    (set, get) => ({
      screen: 'loading',
      edits: {},
      rules: DEFAULT_RULES,
      decks: [STARTER],
      activeDeck: STARTER.id,
      duels: true,
      danger: false,
      storageFull: false,
      go: (screen) => set({ screen }),
      saveCard: (card) => set((s) => ({ edits: { ...s.edits, [card.id]: card } })),
      resetCard: (id) =>
        set((s) => {
          const edits = { ...s.edits };
          delete edits[id];
          return { edits };
        }),
      setRules: (rules) => set({ rules }),
      saveDeck: (deck) =>
        set((s) => ({ decks: s.decks.some((d) => d.id === deck.id) ? s.decks.map((d) => (d.id === deck.id ? deck : d)) : [...s.decks, deck] })),
      deleteDeck: (id) =>
        set((s) => {
          const decks = s.decks.filter((d) => d.id !== id);
          const next = decks.length ? decks : [STARTER];
          return { decks: next, activeDeck: s.activeDeck === id ? next[0].id : s.activeDeck };
        }),
      selectDeck: (id) => set({ activeDeck: id }),
      toggle: (key) => set((s) => ({ [key]: !s[key] })),
      exportData: () => {
        const { edits, rules, decks } = get();
        return JSON.stringify({ game: 'crown-nemesis', edits, rules, decks }, null, 2);
      },
      importData: (json) => {
        try {
          const data = JSON.parse(json);
          if (data.game !== 'crown-nemesis' || typeof data.edits !== 'object') return false;
          const edits = Object.fromEntries(Object.entries(data.edits as Record<string, CardDef>).filter(([, c]) => isCard(c)));
          set({
            edits,
            rules: { ...DEFAULT_RULES, ...data.rules },
            decks: Array.isArray(data.decks) && data.decks.length ? data.decks : get().decks,
          });
          return true;
        } catch {
          return false;
        }
      },
      resetAll: () => set({ edits: {}, rules: DEFAULT_RULES, decks: [STARTER], activeDeck: STARTER.id }),
    }),
    {
      name: 'crown-nemesis',
      storage: createJSONStorage(() => ({
        getItem: (k) => localStorage.getItem(k),
        removeItem: (k) => localStorage.removeItem(k),
        setItem: (k, v) => {
          try {
            localStorage.setItem(k, v);
          } catch {
            queueMicrotask(() => !useApp.getState().storageFull && useApp.setState({ storageFull: true }));
          }
        },
      })),
      partialize: ({ edits, rules, decks, activeDeck, duels, danger }) => ({ edits, rules, decks, activeDeck, duels, danger }),
      merge: (saved, current) => {
        const data = (saved ?? {}) as Partial<AppState>;
        return { ...current, ...data, rules: { ...DEFAULT_RULES, ...data.rules } };
      },
    },
  ),
);

const isCard = (c: CardDef) => !!c && typeof c.id === 'string' && typeof c.name === 'string' && !!c.art && Array.isArray(c.keywords);

export const libraryWith = (edits: Record<string, CardDef>): Library => ({ ...DEFAULT_LIBRARY, ...edits });

export function currentCtx(): Ctx {
  const { edits, rules } = useApp.getState();
  return { lib: libraryWith(edits), rules };
}

/** Why a deck can't be played, or null when it is ready. */
export function deckProblem(ctx: Ctx, deck: SavedDeck): string | null {
  if (ctx.lib[deck.kingId]?.type !== 'king') return 'Choose a king';
  const cards = deck.cards.filter((id) => ctx.lib[id] && ctx.lib[id].type !== 'king' && !ctx.lib[id].token);
  if (new Set(cards).size !== cards.length) return 'No card can be repeated';
  if (cards.length !== ctx.rules.deckSize) return `${cards.length} / ${ctx.rules.deckSize} cards`;
  return null;
}

export const newDeck = (name: string): SavedDeck => {
  const d = randomDeck(currentCtx());
  return { id: `deck-${Date.now().toString(36)}`, name, ...d };
};
