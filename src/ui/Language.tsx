import { IconCaretDownFilled, IconCheck } from '@tabler/icons-react';
import { useState } from 'react';
import spain from 'flag-icons/flags/4x3/es.svg';
import states from 'flag-icons/flags/4x3/us.svg';
import { LANGS, setLang, tr, useLang, type Lang } from '../lang';

const FLAGS: Record<Lang, string> = { en: states, es: spain };

/** The language picker: the one in use, and the list of them under it, each with its flag. */
export function Language() {
  const lang = useLang((s) => s.lang);
  const [open, setOpen] = useState(false);
  const flag = (id: Lang) => <img src={FLAGS[id]} alt="" />;
  return (
    <div className="language">
      <span>{tr('Language')}</span>
      <div>
        <button type="button" className="language-on" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
          {flag(lang)}
          {LANGS.find((l) => l.id === lang)!.name}
          <IconCaretDownFilled />
        </button>
        {open && (
          <ul role="listbox">
            {LANGS.map((l) => (
              <li key={l.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={l.id === lang}
                  onClick={() => {
                    setLang(l.id);
                    setOpen(false);
                  }}
                >
                  {flag(l.id)}
                  {l.name}
                  {l.id === lang && <IconCheck />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
