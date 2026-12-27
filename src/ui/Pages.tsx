/** The quieter pages reached from the menu. */
import { IconArrowLeft } from '@tabler/icons-react';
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
