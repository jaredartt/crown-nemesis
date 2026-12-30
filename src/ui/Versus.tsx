/** The banners that name the two of you before a match. */
import type { CSSProperties } from 'react';
import { cancelIntro, useIntro, type Fighter } from '../store/intro';
import { Avatar } from './Avatar';
import { Title } from './Title';
import { tr } from '../lang';
import { cardName } from '../lang/card';

function Banner({ who, side }: { who: Fighter; side: 0 | 1 }) {
  const crop = who.king.art.card;
  // favour the top of the picture, where faces are
  const style: CSSProperties = { objectPosition: `${crop.x * 100}% ${crop.y * 40}%` };
  return (
    <section className={`versus-half side-${side}`}>
      <div className="versus-art">
        <img src={who.king.art.src} style={style} alt="" draggable={false} />
      </div>
      <i className="versus-lines" />
      <div className="versus-plate">
        <Avatar card={who.face} className="portrait" />
        <div>
          <h2 style={{ fontSize: `min(2.1rem, ${Math.min(7.5, 92 / Math.max(who.name.length, 1))}vw)` }}>{who.name === 'Sparring Bot' ? tr('Sparring Bot') : who.name}</h2>
          <p>
            {cardName(who.king)}
            {who.mmr !== undefined && <b>{who.mmr} MMR</b>}
          </p>
          {who.title && <Title id={who.title} />}
        </div>
      </div>
    </section>
  );
}

export function Versus() {
  const intro = useIntro((s) => s.intro);
  if (!intro) return null;
  return (
    <div key={intro.key} className={`versus-screen ${intro.leaving ? 'leaving' : ''}`} onPointerDown={cancelIntro} role="dialog" aria-label={`${intro.you.name} versus ${intro.rival.name}`}>
      <div className="versus-stage">
        <Banner who={intro.rival} side={1} />
        <Banner who={intro.you} side={0} />
        <div className="versus-seam" />
        <div className="versus-mark">
          <i />
          <i />
          <b>VS</b>
        </div>
        <div className="versus-flash" />
      </div>
      <p className="versus-skip">{tr('Tap to skip')}</p>
    </div>
  );
}
