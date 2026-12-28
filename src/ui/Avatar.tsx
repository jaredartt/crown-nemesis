/** Profile pictures: a rhombus cut from any card's art. */
import { IconPencil, IconX } from '@tabler/icons-react';
import { useEffect } from 'react';
import type { CardDef } from '../engine/types';
import { chooseAvatar } from '../net/client';
import { ONLINE_CTX } from '../net/protocol';
import { useApp } from '../store/app';
import { Art } from './CardFace';

export const Avatar = ({ card, className = '' }: { card: CardDef; className?: string }) => (
  <Art card={card} crop={card.art.token} ratio={1} className={`avatar ${className}`} />
);

/** Your picture, pressed to change it. `fallback` is the card shown until you choose one. */
export function AvatarButton({ fallback, large }: { fallback: string; large?: boolean }) {
  const avatar = useApp((s) => s.avatar);
  const open = useApp((s) => s.openAvatar);
  const card = ONLINE_CTX.lib[avatar] ?? ONLINE_CTX.lib[fallback];
  if (!card) return null;
  return (
    <button type="button" className={`avatar-button ${large ? 'large' : ''}`} onClick={() => open(true)} aria-label="Change profile picture" title="Change profile picture">
      <Avatar card={card} />
      <i>
        <IconPencil />
      </i>
    </button>
  );
}

/**
 * Where a face sits in the lattice: rows of `per` with rows of one fewer set into their gaps. Each face
 * spans two columns and two half-height rows, so neighbouring rhombi share their slopes.
 */
export function seat(i: number, per = 4) {
  const n = i % (per * 2 - 1);
  const short = n >= per;
  return { gridRow: `${Math.floor(i / (per * 2 - 1)) * 2 + (short ? 2 : 1)} / span 2`, gridColumn: `${short ? (n - per) * 2 + 2 : n * 2 + 1} / span 2` };
}

export function AvatarPicker() {
  const avatar = useApp((s) => s.avatar);
  const close = () => useApp.getState().openAvatar(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="modal picker" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="sheet" role="dialog" aria-label="Choose a profile picture">
        <header>
          <h2>Picture</h2>
          <button type="button" className="icon-btn" onClick={close} title="Close">
            <IconX />
          </button>
        </header>
        <div className="faces">
          <div>
            {Object.values(ONLINE_CTX.lib).map((card, i) => (
              <button key={card.id} style={seat(i)} className={card.id === avatar ? 'on' : ''} onClick={() => chooseAvatar(card.id)} aria-label={card.name} aria-pressed={card.id === avatar} title={card.name}>
                <Avatar card={card} />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
