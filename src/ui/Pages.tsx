/** The quieter pages reached from the menu. */
import { IconArrowLeft } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useApp } from '../store/app';
import { tr } from '../lang';

/** `showcase` leaves the board in view behind, filmed by the stage. */
export function Page({ title, children, showcase = false }: { title: string; children: ReactNode; showcase?: boolean }) {
  const go = useApp((s) => s.go);
  return (
    <div className={`page ${showcase ? 'showcase' : ''}`}>
      <header>
        <button className="btn ghost small" onClick={() => go('menu')} data-pad-back>
          <IconArrowLeft />{' '}{tr('Menu')}
        </button>
        <h2>{title}</h2>
      </header>
      {children}
    </div>
  );
}
