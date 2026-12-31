/** Profile pictures: a rhombus cut from a king's or a unit's art. */
import { IconPencil, IconX } from '@tabler/icons-react';
import { useEffect } from 'react';
import type { CardDef } from '../engine/types';
import { chooseAvatar } from '../net/client';
import { useApp, currentCtx } from '../store/app';
import { Art } from './CardFace';
import { tr } from '../lang';
import { cardName } from '../lang/card';

export const Avatar = ({ card, className = '' }: { card: CardDef; className?: string }) => (
  <Art card={card} crop={card.art.token} ratio={1} className={`avatar ${className}`} />
);

/** Your picture, pressed to change it. `fallback` is the card shown until you choose one. */
export function AvatarButton({ fallback, large }: { fallback: string; large?: boolean }) {
  const avatar = useApp((s) => s.avatar);
  const open = useApp((s) => s.openAvatar);
  const card = currentCtx().lib[avatar] ?? currentCtx().lib[fallback];
  if (!card) return null;
  return (
    <button type="button" className={`avatar-button ${large ? 'large' : ''}`} onClick={() => open(true)} aria-label={tr('Change profile picture')} title={tr('Change profile picture')}>
      <Avatar card={card} />
      <i>
        <IconPencil />
      </i>
    </button>
  );
}

/** Kings and units, once they have a drawing: a card still waiting for one borrows the powder keg's. */
export const hasFace = (card: CardDef) => (card.type === 'king' || card.type === 'unit') && !card.art.src.includes('powder-keg');

/**
 * Where a face sits in the lattice: rows of four with rows of three set into their gaps. Each face spans
 * two of the eight columns and two half-height rows, so neighbouring rhombi share their slopes.
 */
function seat(i: number) {
  const n = i % 7;
  const short = n >= 4;
  return { gridRow: `${Math.floor(i / 7) * 2 + (short ? 2 : 1)} / span 2`, gridColumn: `${short ? (n - 4) * 2 + 2 : n * 2 + 1} / span 2` };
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
      <div className="sheet" role="dialog" aria-label={tr('Choose a profile picture')}>
        <header>
          <h2>{tr('Picture')}</h2>
          <button type="button" className="icon-btn" onClick={close} title={tr('Close')} data-pad-back>
            <IconX />
          </button>
        </header>
        <div className="faces">
          <div>
            {Object.values(currentCtx().lib).filter(hasFace).map((card, i) => (
              <button key={card.id} style={seat(i)} className={card.id === avatar ? 'on' : ''} onClick={() => chooseAvatar(card.id)} aria-label={cardName(card)} aria-pressed={card.id === avatar} title={card.name}>
                <Avatar card={card} />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
