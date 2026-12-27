/** Card backs, bought with Crowns. */
import { IconArrowRight, IconCheck, IconCrown } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { connect, hasSession, send, useNet } from '../net/client';
import { CARD_BACKS } from '../net/backs';
import { online } from '../net/config';
import { useApp } from '../store/app';
import { sfx } from '../audio/audio';
import { Back } from './Back';
import { Page } from './Pages';

export function Shop() {
  const go = useApp((s) => s.go);
  const me = useNet((s) => s.me);
  const [sure, setSure] = useState<string | null>(null); // the back waiting for a second tap
  const crowns = me?.purse.crowns ?? 0;

  useEffect(() => {
    if (online && hasSession()) connect();
  }, []);

  return (
    <Page title="Shop">
      <div className="empty shop">
        <div className="purse">
          <IconCrown />
          <b>{crowns}</b>
          <small>Crowns</small>
        </div>
        <ul className="backs">
          {CARD_BACKS.map((back) => {
            const owned = !back.price || !!me?.backs.includes(back.id);
            return (
              <li key={back.id}>
                <Back id={back.id} />
                <h3>{back.name}</h3>
                {owned ? (
                  <em>
                    <IconCheck /> Owned
                  </em>
                ) : (
                  <button
                    className={`btn small ${sure === back.id ? 'primary' : ''}`}
                    disabled={!me || crowns < back.price}
                    onClick={() => {
                      if (sure !== back.id) return setSure(back.id);
                      setSure(null);
                      sfx('coins');
                      send({ t: 'buy', back: back.id });
                    }}
                    onBlur={() => setSure(null)}
                  >
                    {sure === back.id ? 'Buy?' : <IconCrown />} {back.price}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <p className="fine">Win ranked matches and level up to earn Crowns. Choose a back for each deck in Decks.</p>
        {!me && online && !hasSession() && (
          <button className="btn primary" onClick={() => go('ranked')}>
            Sign in to buy <IconArrowRight />
          </button>
        )}
      </div>
    </Page>
  );
}
