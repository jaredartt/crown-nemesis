/** Everything that survives a reload: card edits, rules, decks and settings (kept in localStorage). */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { DEFAULT_LIBRARY } from '../data/cards';
import { randomDeck, type Difficulty } from '../engine/ai';
import { DEFAULT_RULES } from '../engine/rules';
import { DEFAULT_CONFIG, cleanConfig, onBoard, type GameConfig } from '../net/settings';
import type { CardDef, Ctx, Library, Rules } from '../engine/types';
import type { Lines } from '../net/custom';
import { DATA_VERSION, hushed, quieter, recrowned, refill, renamed, upgrade } from './migrate';

export type Screen = 'loading' | 'menu' | 'decks' | 'workshop' | 'shop' | 'season' | 'watch' | 'social' | 'leaderboard' | 'ranked' | 'informal' | 'battle';

export interface SavedDeck {
  id: string;
  name: string;
  kingId: string;
  cards: string[];
  back?: string; // card back, the plain crest when unset
}

const STARTER: SavedDeck = {
  id: 'starter',
  name: 'My Kingdom',
  kingId: 'stelaris',
  cards: ['shu', 'mako', 'staccata', 'himanta', 'marin', 'nara', 'keidos', 'dorme', 'eva', 'fey', 'solenne', 'veyl', 'lium', 'cheneus', 'wuzu'],
};

export interface Volumes {
  menu: number;
  battle: number;
  sfx: number;
}

interface AppState {
  volumes: Volumes;
  settingsOpen: boolean;
  settingsTab: 'options' | 'pad' | 'updates'; // which page Settings opens on
  setVolume: (key: keyof Volumes, value: number) => void;
  openSettings: (open: boolean, tab?: 'options' | 'updates') => void;
  player: string; // this player's name, empty until they make an account
  welcomed: boolean; // has been through the tutorial a new player starts in
  accountOpen: boolean;
  avatar: string; // the card whose art is your profile picture; empty shows your king
  avatarOpen: boolean;
  setAvatar: (card: string) => void;
  openAvatar: (open: boolean) => void;
  tutorialOpen: boolean;
  setPlayer: (name: string) => void;
  openAccount: (open: boolean) => void;
  openTutorial: (open: boolean) => void;
  screen: Screen;
  edits: Record<string, CardDef>;
  rules: Rules;
  lines: Lines; // the tutorial's, where rewritten
  setLine: (key: string, lang: 'en' | 'es', text: string | null) => void;
  config: GameConfig; // the board and season settings everyone shares, as the server last told them
  decks: SavedDeck[];
  activeDeck: string;
  duels: boolean;
  danger: boolean;
  difficulty: Difficulty;
  fancy: boolean;
  halfRate: boolean; // draw at 30 frames a second to save battery
  chatOff: boolean; // hide what others say in online matches
  setDifficulty: (difficulty: Difficulty) => void;
  storageFull: boolean;
  go: (screen: Screen) => void;
  /** Sent to the deck page because the deck can’t play: it says why in a pop-up. */
  deckNotice: boolean;
  fixDeck: () => void;
  saveCard: (card: CardDef) => void;
  resetCard: (id: string) => void;
  setRules: (rules: Rules) => void;
  saveDeck: (deck: SavedDeck) => void;
  deleteDeck: (id: string) => void;
  selectDeck: (id: string) => void;
  toggle: (key: 'duels' | 'danger' | 'fancy' | 'halfRate' | 'chatOff') => void;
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
      lines: {},
      setLine: (key, lang, text) =>
        set((s) => {
          const own = { ...s.lines[key], [lang]: text ?? undefined };
          const lines = { ...s.lines, [key]: own };
          if (own.en === undefined && own.es === undefined) delete lines[key];
          return { lines };
        }),
      config: DEFAULT_CONFIG,
      decks: [STARTER],
      activeDeck: STARTER.id,
      duels: true,
      danger: false,
      difficulty: 'normal',
      fancy: true,
      halfRate: false,
      chatOff: false,
      setDifficulty: (difficulty) => set({ difficulty }),
      storageFull: false,
      volumes: { menu: 0.7, battle: 0.5, sfx: 0.35 },
      settingsOpen: false,
      settingsTab: 'options',
      setVolume: (key, value) => set((s) => ({ volumes: { ...s.volumes, [key]: value } })),
      openSettings: (settingsOpen, settingsTab = 'options') => set({ settingsOpen, settingsTab }),
      player: '',
      welcomed: false,
      accountOpen: false,
      avatar: '',
      avatarOpen: false,
      setAvatar: (avatar) => set({ avatar, avatarOpen: false }),
      openAvatar: (avatarOpen) => set({ avatarOpen, settingsOpen: false }),
      tutorialOpen: false,
      setPlayer: (player) => set({ player, accountOpen: false }),
      openAccount: (accountOpen) => set({ accountOpen, settingsOpen: false }),
      openTutorial: (tutorialOpen) => set({ tutorialOpen, settingsOpen: false }),
      go: (screen) => set({ screen, deckNotice: false }),
      deckNotice: false,
      fixDeck: () => set({ screen: 'decks', deckNotice: true }),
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
        const { edits, rules, lines, decks } = get();
        return JSON.stringify({ game: 'crown-nemesis', version: DATA_VERSION, edits, rules, lines, decks }, null, 2);
      },
      importData: (json) => {
        try {
          const data = JSON.parse(json);
          if (data.game !== 'crown-nemesis' || typeof data.edits !== 'object') return false;
          const cards = Object.fromEntries(Object.entries(data.edits as Record<string, CardDef>).filter(([, c]) => isCard(c)));
          const old = upgrade(data.version ?? 0, cards, data.rules && { ...DEFAULT_RULES, ...data.rules });
          set({
            edits: old.cards,
            rules: old.rules ?? DEFAULT_RULES,
            lines: data.lines ?? get().lines,
            decks: Array.isArray(data.decks) && data.decks.length ? data.decks.map((d: SavedDeck) => refill(d)) : get().decks,
          });
          return true;
        } catch {
          return false;
        }
      },
      resetAll: () => set({ edits: {}, rules: DEFAULT_RULES, lines: {}, decks: [STARTER], activeDeck: STARTER.id }),
    }),
    {
      name: 'crown-nemesis',
      version: DATA_VERSION,
      migrate: (saved, version) => {
        const data = saved as Partial<AppState>;
        const old = upgrade(version, data.edits ?? {}, data.rules);
        return { ...data, edits: old.cards, rules: old.rules, decks: data.decks?.map((d) => renamed(version < 6 ? recrowned(refill(d), STARTER) : refill(d), STARTER)), ...(version < 9 && data.volumes && { volumes: hushed(version < 5 ? quieter(data.volumes) : data.volumes) }) } as AppState;
      },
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
      partialize: ({ config, edits, rules, lines, decks, activeDeck, duels, danger, difficulty, fancy, halfRate, chatOff, volumes, player, avatar, welcomed }) => ({ config, edits, rules, lines, decks, activeDeck, duels, danger, difficulty, fancy, halfRate, chatOff, volumes, player, avatar, welcomed }),
      merge: (saved, current) => {
        const data = (saved ?? {}) as Partial<AppState>;
        return { ...current, ...data, rules: { ...DEFAULT_RULES, ...data.rules }, config: cleanConfig(data.config ?? DEFAULT_CONFIG) };
      },
    },
  ),
);

const isCard = (c: CardDef) => !!c && typeof c.id === 'string' && typeof c.name === 'string' && !!c.art && Array.isArray(c.keywords);

/** The one player who sees the Workshop. */
export const isAdmin = (name: string) => name.toLowerCase() === 'jaredartt';

export const libraryWith = (edits: Record<string, CardDef>): Library => ({ ...DEFAULT_LIBRARY, ...edits });

export function currentCtx(): Ctx {
  const { edits, rules, config } = useApp.getState();
  return onBoard({ lib: libraryWith(edits), rules }, config);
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
