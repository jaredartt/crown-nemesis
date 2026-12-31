/** A card, poker shaped. */
import { IconShoe, IconTarget } from '@tabler/icons-react';
import { useState, type CSSProperties } from 'react';
import { specialsOf } from '../engine/describe';
import type { AbilityDef, CardDef, Crop, Ctx, StatusDef } from '../engine/types';
import { faceOf, KINGDOMS } from '../data/faces';
import { moveIcon } from './moveIcons';
import { cropRect, frameRect } from '../scene/textures';
import { rich, statusMark, Word, type Mark } from './marks';
import { tr } from '../lang';
import { cardName, flavorOf, moveNameOf } from '../lang/card';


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

interface Props {
  card: CardDef;
  ctx: Ctx;
  detail?: boolean; // the large reading card
  live?: Live;
  statuses?: StatusDef[]; // what the unit on the board has right now
  className?: string;
}

/**
 * The card in the hand is the reading card made small and cut down to its top and its move and reach, so
 * the drawing has the rest. Pointing at it or holding it brings up the whole card.
 */
export function CardFace(props: Props) {
  return <Face {...props} />;
}

/** What a special move does to decide its icon when none was chosen. */
export function iconFor(ab: AbilityDef): string {
  const types = ab.effects.map((e) => e.type);
  if (types.includes('damage') || types.includes('strike')) return 'flame';
  if (types.includes('heal')) return 'droplet';
  if (types.includes('status')) return 'skull';
  if (types.includes('refresh')) return 'wind';
  return 'sparkles';
}

const asset = (path: string) => `${import.meta.env.BASE_URL}${path}`;

/** The coloured square beside a move, with its white icon. */
export function MoveBlock({ icon, tall = false }: { icon: string; tall?: boolean }) {
  const Icon = moveIcon(icon);
  return (
    <i className={`fc-block ${tall ? 'tall' : ''}`} style={{ ['--tex' as string]: `url(${asset(tall ? 'card/tex-tall.png' : 'card/tex-square.png')})` }}>
      <Icon />
    </i>
  );
}

/**
 * The reading card, poker shaped, after the printed design: the drawing to the edges, emblem and name on a
 * white bar, fragments and life top right, then the move and each special move at the foot.
 */
function Face({ card, ctx, detail, live, statuses = [], className = '' }: Props) {
  const face = faceOf(card);
  const kingdom = KINGDOMS.find((k) => k.id === face.kingdom) ?? KINGDOMS[0];
  const specials = specialsOf(ctx, card).map((p) => ({
    ...p,
    icon: face.specialIcon ?? (p.ability ? iconFor(p.ability) : 'shield'),
  }));
  const plays = card.type !== 'item';
  // the word being explained and where on the card it stands: the bubble points at it
  const [told, setTold] = useState<{ mark: Mark; x: number; y: number } | null>(null);
  const ask = (mark: Mark | null, el?: HTMLElement) => {
    const card = el?.closest('.card');
    if (!mark || !el || !card) return setTold(null);
    const c = card.getBoundingClientRect();
    // a word broken over two lines is pointed at on its first
    const w = el.getClientRects()[0];
    setTold({ mark, x: ((w.left + w.width / 2 - c.left) / c.width) * 100, y: ((w.top - c.top) / c.height) * 100 });
  };
  const tell = detail ? ask : undefined;
  // with an explanation open, a tap elsewhere on the card closes that and nothing more
  const shut = (e: React.MouseEvent) => {
    e.stopPropagation();
    setTold(null);
  };
  const tone_ = (key: keyof Live) => tone(live?.[key] ?? card[key], card[key]);
  // move and reach: in the bottom corners of the hand's card, in a row on top of the moves on the reading card
  const range = plays && (
    <div className="fc-range">
      {card.type !== 'structure' && (
        <span className="move" title={tr('Move')}>
          <IconShoe />
          <b className={tone_('speed')}>{live?.speed ?? card.speed}</b>
        </span>
      )}
      <span className="reach" title={tr('Reach')}>
        <IconTarget />
        <b className={tone_('reach')}>{live?.reach ?? card.reach}</b>
      </span>
    </div>
  );
  return (
    <div className={`card detail ${detail ? '' : 'brief'} type-${card.type} ${className}`} onClick={told ? shut : undefined} style={{ ['--kingdom' as string]: kingdom.color }}>
      <Art card={card} ratio={5 / 7} crop={{ x: card.art.card.x, y: 0.5, zoom: 1, ...card.art.tall }} />
      <div className="fc-top">
        <div className="fc-name">
          <span className="fc-emblem" style={{ ['--tex' as string]: `url(${asset('card/tex-square.png')})` }} title={kingdom.name}>
            <img src={asset(`kingdoms/${kingdom.id}.png`)} alt={kingdom.name} />
          </span>
          <h4 style={{ fontSize: `${Math.min(4.65, 52 / Math.max(cardName(card).length, 1))}cqw` }}>{cardName(card)}</h4>
        </div>
        {(plays || (card.type !== 'king' && !card.token)) && (
          <div className="fc-corner">
            {card.type !== 'king' && !card.token && (
              <b className="fc-num cost" title={tr('Fragments')}>
                <i className="fc-gem" />
                {card.cost}
              </b>
            )}
            {plays && (
              <b className={`fc-num hp ${tone(live?.life ?? card.life, card.life)}`} title={tr('Life')}>
                {live?.life ?? card.life}
              </b>
            )}
          </div>
        )}
      </div>
      <p className="fc-tag" hidden={!detail || (!face.number && !face.flavor)}>{[face.number ? String(face.number).padStart(3, '0') : '', flavorOf(card, face.flavor)].filter(Boolean).join(' | ')}</p>
      {!detail && range}
      {detail && (
      <div className="fc-foot">
        {statuses.length > 0 && (
          <section className="fc-now">
                        <p>
              {statuses.map((d) => (
                <Word key={d.id} mark={statusMark(d)} text={tr(d.name)} tell={tell} />
              ))}
            </p>
          </section>
        )}
        {range}
        {plays && (card.type !== 'structure' || card.strength > 0) && (
          <section className="fc-move hits">
            <MoveBlock icon={face.moveIcon} />
            <h5>{moveNameOf(card, face.moveName)}</h5>
            <b className={`fc-num fc-hits ${tone_('strength')}`} title={tr('Attack')}>
              {live?.strength ?? card.strength}
            </b>
          </section>
        )}
        {specials.map((p, i) => (
          <section className={`fc-special ${p.hits !== null ? 'hits' : ''}`} key={p.key}>
                        <MoveBlock icon={p.icon} tall />
            <div>
              <h5>{p.name}</h5>
              <p>{rich(ctx, p.text, tell)}</p>
            </div>
            {p.hits !== null && <b className="fc-num fc-hits">{p.hits}</b>}
          </section>
        ))}
      </div>
      )}
      {told && (
        <div className="bubble" role="tooltip" style={{ ['--x' as string]: `${told.x}cqw`, ['--c' as string]: told.mark.color, bottom: `${100 - told.y}%` }}>
          <i className="chip" style={{ background: told.mark.color }}>
            {told.mark.icon}
          </i>
          <span>
            <b>{told.mark.label}</b>
            {told.mark.about}
          </span>
        </div>
      )}
      {detail && <small className="fc-mark">{tr('Crown Nemesis™ 2026 | by Jaredartt')}</small>}
    </div>
  );
}
