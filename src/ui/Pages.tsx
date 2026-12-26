/** The quieter pages reached from the menu. */
import { IconArrowLeft, IconCards, IconFlag, IconMap2 } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useApp } from '../store/app';

export function Page({ title, children }: { title: string; children: ReactNode }) {
  const go = useApp((s) => s.go);
  return (
    <div className="page">
      <header>
        <button className="btn ghost small" onClick={() => go('menu')}>
          <IconArrowLeft /> Menu
        </button>
        <h2>{title}</h2>
      </header>
      {children}
    </div>
  );
}

export function Shop() {
  const shelves = [
    [IconCards, 'Card backs', 'A new face for your deck.'],
    [IconMap2, 'Boards', 'Other places to fight.'],
    [IconFlag, 'Banners', 'Your colours and torches.'],
  ] as const;
  return (
    <Page title="Shop">
      <div className="empty">
        <p>The shop is not open yet. Every card is already yours.</p>
        <div className="shelves">
          {shelves.map(([Icon, name, text]) => (
            <section key={name}>
              <Icon />
              <h3>{name}</h3>
              <p>{text}</p>
              <em>Soon</em>
            </section>
          ))}
        </div>
      </div>
    </Page>
  );
}
