/** A card as it looks in your hand: poker-shaped, art behind, numbers on rhombi. */
import { IconHeartFilled, IconShoe, IconSword, IconTarget } from '@tabler/icons-react';
import type { CSSProperties } from 'react';
import { describeOne, describeStatus, KEYWORDS } from '../engine/describe';
import { abilitiesOf } from '../engine/query';
import type { CardDef, Crop, Ctx, StatusDef } from '../engine/types';
import { ART_RATIO, cropRect, frameRect } from '../scene/textures';
import { rich, statusesIn, statusMark } from './marks';

const DETAIL_RATIO = 1 / 0.8;
const PLAIN_RATIO = 100 / 120; // the name plate alone is shorter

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
  plain?: boolean; // picture, cost and name only, as in the collection
  className?: string;
}

const Cost = ({ card }: { card: CardDef }) =>
  card.type !== 'king' && !card.token ? (
    <span className="cost" title="Fragments">
      <i>{card.cost}</i>
    </span>
  ) : null;

export function CardFace(props: Props) {
  if (props.detail) return <CardDetail {...props} />;
  const { card, live, plain, className = '' } = props;
  return (
    <div className={`card type-${card.type} ${plain ? 'plain' : ''} ${className}`}>
      {/* the picture stops where the name plate starts, so no face hides behind it */}
      <Art card={card} ratio={plain ? PLAIN_RATIO : ART_RATIO} />
      <Cost card={card} />
      <div className="plate">
        <h4 style={{ fontSize: `${Math.min(10, 118 / Math.max(card.name.length, 1))}cqw` }}>{card.name}</h4>
        {!plain && card.type !== 'item' && <Stats card={card} {...live} />}
        {!plain && card.type === 'item' && <p className="tags">item</p>}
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
  // what is unusual about its numbers, said out loud
  const usual = { crit: Math.round(ctx.rules.critChance * 100), parry: Math.round(ctx.rules.parryChance * 100) };
  const odds = [
    card.crit !== undefined && card.crit !== usual.crit ? `${card.crit}% critical chance` : '',
    card.parry !== undefined && card.parry !== usual.parry ? `${card.parry}% parry chance` : '',
  ].filter(Boolean);
  const extras = [
    ...card.keywords.map((k) => KEYWORDS[k].text),
    ...(odds.length ? [`${odds.join(' and ')}.`] : []),
    ...(card.maxHits ? [`Can only be attacked ${card.maxHits === 1 ? 'once' : `${card.maxHits} times`} a turn.`] : []),
    ...(card.walkable ? [card.oneUse ? 'Cards can end a move on it, which uses it up.' : 'Cards can end a move on it.'] : []),
  ];
  const tags = card.tags.filter((t) => t.toLowerCase() !== card.type);
  const listed = [...statusesIn(ctx, card), ...statuses].filter((d, i, all) => all.findIndex((x) => x.id === d.id) === i);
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
        {abilitiesOf(card).map((ab, i) => (
          <section className="power" key={i}>
            <p>
              {card.type !== 'item' && <small>{ab.kind}</small>}
              {rich(ctx, describeOne(ctx, card.type, ab))}
            </p>
          </section>
        ))}
        {extras.map((text) => (
          <section className="power" key={text}>
            <p>
              <small>passive</small>
              {rich(ctx, text)}
            </p>
          </section>
        ))}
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
