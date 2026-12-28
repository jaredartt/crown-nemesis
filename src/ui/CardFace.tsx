/** A card: poker-shaped art, cost and life hanging in the corner, then its name, power and numbers. */
import { IconHeartFilled, IconShoe, IconSword, IconTarget } from '@tabler/icons-react';
import type { CSSProperties } from 'react';
import { describeOne, describeStatus, KEYWORDS } from '../engine/describe';
import { abilitiesOf } from '../engine/query';
import type { CardDef, Crop, Ctx, StatusDef } from '../engine/types';
import { ART_RATIO, cropRect, frameRect } from '../scene/textures';
import { rich, statusesIn, statusMark } from './marks';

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

type Live = { life: number; strength: number; speed: number; reach: number };
const tone = (now: number, base: number) => (now > base ? 'up' : now < base ? 'down' : '');

/** Attack, move and reach, along the foot of a card. Life hangs on its ribbon instead. */
function Stats({ card, live }: { card: CardDef; live?: Live }) {
  const numbers = [
    ['Attack', IconSword, live?.strength ?? card.strength, card.strength],
    ...(card.type !== 'structure' ? [['Move', IconShoe, live?.speed ?? card.speed, card.speed] as const] : []),
    ['Reach', IconTarget, live?.reach ?? card.reach, card.reach],
  ] as const;
  return (
    <div className="stats">
      {numbers.map(([label, Icon, now, base]) => (
        <span key={label} title={label}>
          <Icon />
          <b className={tone(now, base)}>{now}</b>
        </span>
      ))}
    </div>
  );
}

/** The corner: what it costs, and under that its life on a swallow-tailed ribbon. */
function Badges({ card, life }: { card: CardDef; life?: number }) {
  const costs = card.type !== 'king' && !card.token;
  return (
    <div className="badges">
      {costs && (
        <span className="cost" title="Fragments">
          <i>{card.cost}</i>
        </span>
      )}
      {card.type !== 'item' && (
        <span className="hp" title="Life">
          <IconHeartFilled />
          <b className={tone(life ?? card.life, card.life)}>{life ?? card.life}</b>
        </span>
      )}
    </div>
  );
}

/** What it can do, on the card itself: its first power by name, spelt out where there is room. */
function Power({ card, ctx }: { card: CardDef; ctx: Ctx }) {
  const powers = [
    ...abilitiesOf(card).map((ab) => ({ name: ab.name, text: describeOne(ctx, card.type, ab) })),
    ...card.keywords.map((k) => ({ name: KEYWORDS[k].name, text: KEYWORDS[k].text })),
  ];
  if (!powers.length) return null;
  const [first, ...more] = powers;
  return (
    <div className="ability">
      <strong>
        {first.name}
        {more.length > 0 && <i> +{more.length}</i>}
      </strong>
      <p>{rich(ctx, first.text)}</p>
    </div>
  );
}

interface Props {
  card: CardDef;
  ctx: Ctx;
  detail?: boolean; // the large reading card
  live?: Live;
  statuses?: StatusDef[]; // what the unit on the board has right now
  className?: string;
}

export function CardFace(props: Props) {
  if (props.detail) return <CardDetail {...props} />;
  const { card, ctx, live, className = '' } = props;
  return (
    <div className={`card type-${card.type} ${className}`}>
      {/* the picture stops where the name plate starts, so no face hides behind it */}
      <Art card={card} ratio={ART_RATIO} />
      <Badges card={card} life={live?.life} />
      <div className="plate">
        <h4 style={{ fontSize: `${Math.min(10, 118 / Math.max(card.name.length, 1))}cqw` }}>{card.name}</h4>
        <Power card={card} ctx={ctx} />
        {card.type !== 'item' ? <Stats card={card} live={live} /> : <p className="tags">item</p>}
      </div>
    </div>
  );
}

const STATS = [
  ['strength', 'Attack', IconSword],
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
        <Badges card={card} life={live?.life} />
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
