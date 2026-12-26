/** A card as it looks in your hand: poker-shaped, art behind, numbers on rhombi. */
import { IconHeartFilled, IconShoe, IconSword, IconTarget } from '@tabler/icons-react';
import type { CSSProperties } from 'react';
import { describeAbility, KEYWORDS } from '../engine/describe';
import type { CardDef, Crop, Ctx } from '../engine/types';
import { cropRect } from '../scene/textures';

export function Art({ card, crop, ratio = 5 / 7, className = '' }: { card: CardDef; crop?: Crop; ratio?: number; className?: string }) {
  const cw = ratio * 100;
  const ch = 100;
  const r = cropRect(card.art, crop ?? card.art.card, cw, ch);
  const style: CSSProperties = {
    width: `${(r.w / cw) * 100}%`,
    height: `${(r.h / ch) * 100}%`,
    left: `${(r.x / cw) * 100}%`,
    top: `${(r.y / ch) * 100}%`,
  };
  return (
    <div className={`art ${className}`}>
      <img src={card.art.src} style={style} alt="" draggable={false} />
    </div>
  );
}

export function Stats({ card, life, strength, speed, reach }: { card: CardDef; life?: number; strength?: number; speed?: number; reach?: number }) {
  const value = (now: number | undefined, base: number) => {
    const v = now ?? base;
    return <b className={v > base ? 'up' : v < base ? 'down' : ''}>{v}</b>;
  };
  return (
    <div className="stats">
      <span title="Strength">
        <IconSword />
        {value(strength, card.strength)}
      </span>
      <span title="Life">
        <IconHeartFilled />
        {value(life, card.life)}
      </span>
      {card.type !== 'structure' && (
        <span title="Speed">
          <IconShoe />
          {value(speed, card.speed)}
        </span>
      )}
      <span title="Reach">
        <IconTarget />
        {value(reach, card.reach)}
      </span>
    </div>
  );
}

interface Props {
  card: CardDef;
  ctx: Ctx;
  detail?: boolean; // show rules text
  live?: { life: number; strength: number; speed: number; reach: number };
  className?: string;
}

export function CardFace({ card, ctx, detail, live, className = '' }: Props) {
  const text = describeAbility(ctx, card);
  return (
    <div className={`card type-${card.type} ${detail ? 'detail' : ''} ${className}`}>
      <Art card={card} ratio={5 / 7} />
      {card.type !== 'king' && !card.token && (
        <span className="cost" title="Coins">
          <i>{card.cost}</i>
        </span>
      )}
      <div className="plate">
        <h4 style={{ fontSize: `${Math.min(10, 118 / Math.max(card.name.length, 1))}cqw` }}>{card.name}</h4>
        {detail && (
          <>
            <p className="tags">
              {card.type}
              {card.tags.filter((t) => t.toLowerCase() !== card.type).map((t) => ` · ${t}`)}
            </p>
            {card.ability && (
              <p className="rule">
                <em>{card.ability.name}</em>
                {card.type !== 'item' && <small>{card.ability.kind}</small>}
                {text}
              </p>
            )}
            {card.keywords.map((k) => (
              <p className="rule" key={k}>
                <em>{KEYWORDS[k].name}</em>
                {KEYWORDS[k].text}
              </p>
            ))}
          </>
        )}
        {card.type !== 'item' && <Stats card={card} {...live} />}
        {card.type === 'item' && !detail && <p className="tags">item</p>}
      </div>
    </div>
  );
}
