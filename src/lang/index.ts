/**
 * The game's two languages. English is what the code says; `es.ts` holds the Spanish of each line, looked
 * up by the English one, so a line with no Spanish yet still reads. `{name}` marks a part filled in.
 */
import { create } from 'zustand';
import { CARDS_ES } from './cards.es';
import { ES } from './es';

export const LANGS = [
  { id: 'en', name: 'English' },
  { id: 'es', name: 'Español' },
] as const;

export type Lang = (typeof LANGS)[number]['id'];

function saved(): Lang {
  try {
    const kept = localStorage.getItem('cn-lang');
    if (kept) return kept === 'es' ? 'es' : 'en';
  } catch {
    /* private browsing */
  }
  return 'en';
}

export const useLang = create<{ lang: Lang }>(() => ({ lang: saved() }));
if (typeof document !== 'undefined') document.documentElement.lang = saved();

export function setLang(lang: Lang) {
  try {
    localStorage.setItem('cn-lang', lang);
  } catch {
    /* private browsing: it lasts the visit */
  }
  document.documentElement.lang = lang;
  useLang.setState({ lang });
}

export const spanish = () => useLang.getState().lang === 'es';

export function tr(line: string, parts?: Record<string, string | number>): string {
  const said = spanish() ? (ES[line] ?? line) : line;
  return parts ? said.replace(/\{(\w+)\}/g, (all, key) => (key in parts ? String(parts[key]) : all)) : said;
}

let patterns: [RegExp, string[], string][] | null = null;

/**
 * For a sentence made somewhere else, in English: a banner over the board, a message from the server, a
 * name the game gave. Known lines, also those with a name or a number in them, come back in Spanish.
 */
export function heard(line: string): string {
  if (!spanish() || !line) return line;
  const whole = CARDS_ES[line] ?? ES[line];
  if (whole) return whole;
  patterns ??= Object.keys(ES)
    .filter((k) => /\{\w+\}/.test(k))
    .sort((a, b) => b.replace(/\{\w+\}/g, '').length - a.replace(/\{\w+\}/g, '').length)
    .map((k) => {
      const names: string[] = [];
      const source = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{(\w+)\\\}/g, (_, n) => (names.push(n), '(.+?)'));
      return [new RegExp(`^${source}$`), names, k];
    });
  for (const [find, names, key] of patterns) {
    const m = line.match(find);
    if (m) return tr(key, Object.fromEntries(names.map((n, i) => [n, CARDS_ES[m[i + 1]] ?? ES[m[i + 1]] ?? m[i + 1]])));
  }
  return line;
}

/** A rank or league by name ("Gold II"): the metal in Spanish, the number as it is. */
export const rankName = (name: string) => name.replace(/\b(Unranked|Bronze|Silver|Gold|Platinum|Diamond|Grand Champion|Champion|Legend)\b/g, (word) => tr(word));
