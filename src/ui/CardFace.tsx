/** A card as it looks in your hand: poker-shaped, art behind, numbers on rhombi. */
import { IconHeartFilled, IconShoe, IconSword, IconTarget } from '@tabler/icons-react';
import type { CSSProperties } from 'react';
import { describeAbility, describeStatus, KEYWORDS } from '../engine/describe';
import type { CardDef, Crop, Ctx, StatusDef } from '../engine/types';
import { ART_RATIO, cropRect, frameRect } from '../scene/textures';
import { cardMarks, keywordMark, rich, statusesIn, statusMark } from './marks';

const DETAIL_RATIO = 1 / 0.8;

export function Art({ card, crop, ratio = 5 / 7, className = '' }: { card: CardDef; crop?: Crop; ratio?: number; className?: string }) {
  const cw = ratio * 100;
  const ch = 100;
  const r = crop && crop !== card.art.card ? cropRect(card.art, crop, cw, ch) : frameRect(card.art, card.art.card, cw, ch);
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
  detail?: boolean; // the large reading card
  live?: { life: number; strength: number; speed: number; reach: number };
  statuses?: StatusDef[]; // what the unit on the board has right now
  className?: string;
}

const Cost = ({ card }: { card: CardDef }) =>
  card.type !== 'king' && !card.token ? (
    <span className="cost" title="Coins">
      <i>{card.cost}</i>
    </span>
  ) : null;

export function CardFace(props: Props) {
  if (props.detail) return <CardDetail {...props} />;
  const { card, ctx, live, className = '' } = props;
  const marks = [...card.keywords.map((k) => keywordMark(k, KEYWORDS[k].name)), ...cardMarks(ctx, card)];
  return (
    <div className={`card type-${card.type} ${className}`}>
      {/* the picture stops where the name plate starts, so no face hides behind it */}
      <Art card={card} ratio={ART_RATIO} />
      <Cost card={card} />
      {marks.length > 0 && (
        <span className="marks">
          {marks.slice(0, 3).map((m) => (
            <i key={m.key} title={m.label} style={{ background: m.color }}>
              {m.icon}
            </i>
          ))}
        </span>
      )}
      <div className="plate">
        <h4 style={{ fontSize: `${Math.min(10, 118 / Math.max(card.name.length, 1))}cqw` }}>{card.name}</h4>
        {card.type !== 'item' && <Stats card={card} {...live} />}
        {card.type === 'item' && <p className="tags">item</p>}
      </div>
    </div>
  );
}

const STATS = [
  ['strength', 'Attack', IconSword],
  ['life', 'Life', IconHeartFilled],
  ['speed', 'Move', IconShoe],
  ['reach', 'Reach', IconTarget],
] as const;

/** Picture above, then name, numbers in four equal boxes, and each power in its own block. */
function CardDetail({ card, ctx, live, statuses = [], className = '' }: Props) {
  const text = describeAbility(ctx, card);
  const tags = card.tags.filter((t) => t.toLowerCase() !== card.type);
  const listed = [...statusesIn(ctx, card), ...statuses].filter((d, i, all) => all.findIndex((x) => x.id === d.id) === i);
  const marks = cardMarks(ctx, card);
  return (
    <div className={`card detail type-${card.type} ${className}`}>
      <div className="showcase">
        <Art card={card} ratio={DETAIL_RATIO} />
        <Cost card={card} />
      </div>
      <div className="info">
        <h4 style={{ fontSize: `${Math.min(9, 140 / Math.max(card.name.length, 1))}cqw` }}>{card.name}</h4>
        <p className="tags">{[card.type, ...tags].join(' · ')}</p>
        {card.type !== 'item' && (
          <dl className="statline">
            {STATS.filter(([key]) => key !== 'speed' || card.type !== 'structure').map(([key, label, Icon]) => {
              const now = live?.[key] ?? card[key];
              return (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd className={now > card[key] ? 'up' : now < card[key] ? 'down' : ''}>
                    <Icon />
                    {now}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
        {card.ability && (
          <section className="power">
            <header>
              {marks.map((m) => (
                <i key={m.key} className="chip" title={m.label} style={{ background: m.color }}>
                  {m.icon}
                </i>
              ))}
              <em>{card.ability.name}</em>
              {card.type !== 'item' && <small>{card.ability.kind}</small>}
            </header>
            <p>{rich(ctx, text)}</p>
          </section>
        )}
        {card.keywords.map((k) => {
          const mark = keywordMark(k, KEYWORDS[k].name);
          return (
            <section className="power" key={k}>
              <header>
                <i className="chip" style={{ background: mark.color }}>
                  {mark.icon}
                </i>
                <em>{mark.label}</em>
              </header>
              <p>{rich(ctx, KEYWORDS[k].text)}</p>
            </section>
          );
        })}
        {listed.length > 0 && (
          <ul className="glossary">
            {listed.map((d) => {
              const mark = statusMark(d);
              return (
                <li key={d.id} className={statuses.some((s) => s.id === d.id) ? 'now' : ''} style={{ ['--c' as string]: d.color }}>
                  <i className="chip" style={{ background: d.color }}>
                    {mark.icon}
                  </i>
                  <span>
                    <b>{d.name}</b>
                    {describeStatus(d)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
