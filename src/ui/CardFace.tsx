/** A card: poker-shaped art, cost and life hanging in the corner, then its name, power and numbers. */
import { IconHeartFilled, IconShoe, IconSword, IconTarget } from '@tabler/icons-react';
import { useState, type CSSProperties } from 'react';
import { describeOne, KEYWORDS } from '../engine/describe';
import { abilitiesOf } from '../engine/query';
import type { CardDef, Crop, Ctx, StatusDef } from '../engine/types';
import { ART_RATIO, cropRect, frameRect } from '../scene/textures';
import { rich, statusMark, Word, type Mark } from './marks';

const DETAIL_RATIO = 5 / 6; // tall, so the character is not cut off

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

/** Picture above, then name, numbers in equal boxes, and each power in its own block. */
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
  // the word being explained, and which block it was tapped in: the explanation opens just above that one
  const [told, setTold] = useState<{ mark: Mark; at: string } | null>(null);
  const tell = (at: string) => (mark: Mark) => setTold((was) => (was?.at === at && was.mark.key === mark.key ? null : { mark, at }));
  const explain = (at: string) =>
    told?.at === at && (
      <button
        type="button"
        className="explain"
        style={{ ['--c' as string]: told.mark.color }}
        onClick={(e) => {
          e.stopPropagation();
          setTold(null);
        }}
      >
        <i className="chip" style={{ background: told.mark.color }}>
          {told.mark.icon}
        </i>
        <span>
          <b>{told.mark.label}</b>
          {told.mark.about}
        </span>
      </button>
    );
  // with an explanation open, a tap elsewhere on the card closes that and nothing more
  const shut = (e: React.MouseEvent) => {
    e.stopPropagation();
    setTold(null);
  };
  return (
    <div className={`card detail type-${card.type} ${className}`} onClick={told ? shut : undefined}>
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
            {explain(`ability-${i}`)}
            <p>
              {card.type !== 'item' && <small>{ab.kind}</small>}
              {rich(ctx, describeOne(ctx, card.type, ab), tell(`ability-${i}`))}
            </p>
          </section>
        ))}
        {extras.map((text) => (
          <section className="power" key={text}>
            {explain(text)}
            <p>
              <small>passive</small>
              {rich(ctx, text, tell(text))}
            </p>
          </section>
        ))}
        {statuses.length > 0 && (
          <section className="power">
            {explain('now')}
            <p>
              <small>now</small>
              {statuses.map((d) => (
                <Word key={d.id} mark={statusMark(d)} text={d.name} tell={tell('now')} />
              ))}
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
