/** The 2D heads-up display over the 3D battlefield. */
import {
  IconAlertTriangle, IconArrowBackUp, IconCards, IconCheck, IconCoinFilled, IconHourglass, IconMovie, IconMovieOff,
  IconRefresh, IconSettings, IconShield, IconSparkles, IconSwords, IconX,
} from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { describeAbility } from '../engine/describe';
import { cardOf, maxLife, stat, statusesOf, unitById } from '../engine/query';
import type { Side } from '../engine/types';
import type { Stage } from '../scene/stage';
import { useApp } from '../store/app';
import {
  cancel, canSwap, chooseMenu, clearPinned, clickHand, confirm, endTurn, hoverHand, leaveBattle, menuOptions, pressSwap, refresh, startBattle,
  TURN_WARNING, useBattle,
} from '../store/battle';
import { Art, CardFace } from './CardFace';
import { History } from './History';
import { STATUS_ICONS } from './icons';

function useWindowSize() {
  const [size, setSize] = useState([window.innerWidth, window.innerHeight]);
  useEffect(() => {
    const on = () => setSize([window.innerWidth, window.innerHeight]);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
}

export function handCardWidth(w: number, h: number) {
  return Math.round(w < 700 ? Math.min(w / 5.1, h * 0.12) : Math.min(150, Math.max(84, h * 0.155)));
}

export function Battle({ stage }: { stage: Stage }) {
  const { state, shown, ctx, busy, selection, banner, duel, swapping, clock } = useBattle();
  const { duels, danger, toggle, openSettings } = useApp();
  const [w, h] = useWindowSize();
  const cardW = handCardWidth(w, h);
  const wide = w >= 900;

  // keep the camera's board clear of the HUD
  useEffect(() => {
    // room for the history on the left and the card on the right; nothing that happens in a turn moves the view
    stage.setInsets({ top: wide ? 76 : 92, bottom: cardW * 1.4 + (wide ? 36 : 76), left: wide ? 250 : 42, right: wide ? 250 : 6 });
    return () => stage.setInsets({ top: 0, bottom: 0, left: 0, right: 0 });
  }, [stage, cardW, wide]);

  useEffect(() => {
    stage.duels = duels;
    refresh();
  }, [stage, duels, danger]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (useApp.getState().settingsOpen) return;
      if (e.key === 'Escape') cancel();
      if (e.key.toLowerCase() === 'e') endTurn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!state || !shown) return null;
  const me = state.players[0];
  const foe = state.players[1];
  const myTurn = state.phase === 'play' && state.active === 0 && !busy;
  const over = shown.phase === 'over';
  const selectedCard = selection?.kind === 'hand' ? ctx.lib[selection.cardId] : null;
  const swapsLeft = Math.max(0, ctx.rules.cyclesPerTurn - me.cycles);

  let hint = '';
  if (state.phase === 'placeKing') hint = 'Place your king on your front row';
  else if (swapping) hint = 'Pick a card to swap';
  else if (selectedCard && selectedCard.cost > me.coins) hint = `${selectedCard.name} needs ${selectedCard.cost} coins`;
  else if (selectedCard) hint = selectedCard.type === 'item' ? 'Choose a target' : 'Choose a tile next to an ally';
  else if (selection?.kind === 'unit' && selection.mode === 'move') hint = 'Choose where to move';
  else if (selection?.kind === 'unit' && selection.mode === 'attack' && selection.target === null) hint = 'Choose an enemy';

  return (
    <div className="battle" style={{ ['--hand-w' as string]: `${cardW}px` }}>
      <header>
        <button className="btn ghost small" onClick={leaveBattle}>
          <IconArrowBackUp /> Menu
        </button>
        <KingBar side={1} />
        <div className="toggles">
          <button className={`icon-btn ${danger ? 'on' : ''}`} onClick={() => toggle('danger')} title="Show enemy reach">
            <IconAlertTriangle />
          </button>
          <button className={`icon-btn ${duels ? 'on' : ''}`} onClick={() => toggle('duels')} title="Battle scenes">
            {duels ? <IconMovie /> : <IconMovieOff />}
          </button>
          <button className="icon-btn" onClick={() => openSettings(true)} title="Settings">
            <IconSettings />
          </button>
        </div>
      </header>

      {clock !== null && !over && (
        <div className={`turn-clock ${clock <= 5 ? 'urgent' : ''}`} role="timer" aria-label="Time left in your turn">
          <div>
            <i style={{ width: `${(clock / TURN_WARNING) * 100}%` }} />
          </div>
          <b>{Math.ceil(clock)}</b>
        </div>
      )}

      <History />
      <Preview />

      {!duel && <ActionMenu stage={stage} />}
      {!duel && <ForecastPanel />}
      {duel && <DuelHud />}

      {banner && !over && (
        <div key={banner.key} className={`banner ${banner.kind} side-${banner.side}`}>
          <span>{banner.text}</span>
        </div>
      )}

      {hint && !busy && <div className="hint">{hint}</div>}

      <footer onPointerDown={(e) => e.target === e.currentTarget && clearPinned()}>
        <div className="purse">
          <KingBar side={0} />
          <div className="coins" title="Your coins">
            <IconCoinFilled />
            <b key={me.coins}>{me.coins}</b>
          </div>
        </div>
        <div className="hand">
          {me.hand.map((id) => {
            const card = ctx.lib[id];
            const picked = selection?.kind === 'hand' && selection.cardId === id;
            return (
              <button
                key={id}
                className={`slot ${picked ? 'picked' : ''} ${card.cost > me.coins ? 'poor' : ''}`}
                onClick={(e) => clickHand(id, e.currentTarget)}
                onPointerEnter={(e) => e.pointerType === 'mouse' && hoverHand(id)}
                onPointerLeave={() => hoverHand(null)}
              >
                <CardFace card={card} ctx={ctx} />
              </button>
            );
          })}
          {Array.from({ length: Math.max(0, ctx.rules.handSize - me.hand.length) }, (_, i) => (
            <div className="slot empty" key={`e${i}`} />
          ))}
        </div>
        <div className="commands">
          {ctx.rules.cyclesPerTurn > 0 && (
            <button
              className={`btn ghost small swap ${swapping || (selection?.kind === 'hand' && canSwap()) ? 'on' : ''}`}
              disabled={!canSwap()}
              onClick={pressSwap}
              title="Trade a card in your hand for a new draw"
            >
              <IconRefresh /> <span>Swap</span> <b>{swapsLeft}</b>
            </button>
          )}
          <button className="btn primary" disabled={!myTurn} onClick={endTurn}>
            {state.active === 1 && state.phase === 'play' ? (
              <>
                <IconHourglass /> Enemy
              </>
            ) : (
              <>End turn</>
            )}
          </button>
          <div className="foe-info" title="Enemy coins and cards">
            <span>
              <IconCoinFilled /> {foe.coins}
            </span>
            <span>
              <IconCards /> {foe.hand.length}
            </span>
          </div>
        </div>
      </footer>

      {over && (
        <div className={`result side-${shown.winner}`}>
          <div>
            <h1>{shown.winner === 0 ? 'Victory' : 'Defeat'}</h1>
            <p>{shown.winner === 0 ? 'The enemy king has fallen.' : 'Your king has fallen.'}</p>
            <div className="row">
              <button className="btn primary" onClick={startBattle}>
                Play again
              </button>
              <button className="btn" onClick={leaveBattle}>
                Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function KingBar({ side }: { side: Side }) {
  const { shown, ctx, duel } = useBattle();
  const king = shown?.units.find((u) => u.owner === side && cardOf(ctx, u).type === 'king');
  const kingCard = shown ? ctx.lib[shown.players[side].kingId] : null;
  if (!shown || !kingCard) return null;
  const max = king ? maxLife(ctx, king) : kingCard.life;
  const life = king ? king.life : shown.phase === 'placeKing' ? max : 0;
  return (
    <div className={`king-bar side-${side} ${duel ? 'hidden' : ''}`}>
      <Art card={kingCard} crop={kingCard.art.token} ratio={1} className="portrait" />
      <div>
        <h3>{side === 0 ? 'You' : 'Rival'} · {kingCard.name}</h3>
        <LifeBar life={life} max={max} side={side} />
      </div>
    </div>
  );
}

/** A continuous bar. With `ghost`, the part above that value blinks as about to be lost. */
function LifeBar({ life, max, side, ghost }: { life: number; max: number; side: Side; ghost?: number }) {
  const share = (v: number) => `${(Math.max(0, Math.min(v, max)) / Math.max(1, max)) * 100}%`;
  return (
    <div className={`lifebar side-${side}`}>
      {ghost !== undefined && ghost < life && <i className="losing" style={{ width: share(life) }} />}
      <i className="full" style={{ width: share(ghost !== undefined ? Math.min(life, ghost) : life) }} />
    </div>
  );
}

/** The big card on the right: follows the mouse, stays put once clicked. */
function Preview() {
  const { pinned, hoverCard, shown, ctx, duel, busy, history } = useBattle();
  const ref = pinned ?? hoverCard;
  if (!ref || !shown || duel) return null;
  const card = ctx.lib[ref.cardId];
  if (!card) return null;
  const unit = ref.uid !== undefined ? unitById(shown, ref.uid) : undefined;
  if (ref.uid !== undefined && !unit && !busy) return null;
  const live = unit
    ? { life: unit.life, strength: stat(ctx, shown, unit, 'strength'), speed: stat(ctx, shown, unit, 'speed'), reach: stat(ctx, shown, unit, 'reach') }
    : undefined;
  const entry = ref.entry === undefined ? undefined : history.find((h) => h.id === ref.entry);
  return (
    <aside className="preview" key={`${ref.cardId}-${ref.uid ?? ref.entry ?? 'h'}`}>
      <CardFace card={card} ctx={ctx} detail live={live} />
      {entry && (
        <div className={`log side-${entry.side}`}>
          <strong>{entry.title}</strong>
          {entry.results.map((line, i) => (
            <span key={i}>{line}</span>
          ))}
        </div>
      )}
      {unit && statusesOf(ctx, unit).length > 0 && (
        <ul className="status-list">
          {statusesOf(ctx, unit).map((d) => (
            <li key={d.id} style={{ ['--c' as string]: d.color }}>
              <span dangerouslySetInnerHTML={{ __html: STATUS_ICONS[d.icon] ?? '' }} />
              {d.name}
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}

/** Fire Emblem style command list beside the unit that just moved. */
function ActionMenu({ stage }: { stage: Stage }) {
  const { selection, busy, ctx } = useBattle();
  const ref = useRef<HTMLDivElement>(null);
  const sel = selection?.kind === 'unit' && selection.mode !== 'move' && !busy ? selection : null;

  // follow the unit as the camera drifts
  useEffect(() => {
    if (!sel) return;
    let frame = 0;
    const place = () => {
      frame = requestAnimationFrame(place);
      const el = ref.current;
      if (!el) return;
      const p = stage.screenOf(sel.to);
      const width = el.offsetWidth;
      const left = p.x + 56 + width > window.innerWidth - 8 ? p.x - 56 - width : p.x + 56;
      el.style.transform = `translate(${Math.max(8, left)}px, ${Math.min(Math.max(70, p.y - el.offsetHeight / 2), window.innerHeight - el.offsetHeight - 8)}px)`;
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [sel, stage]);

  if (!sel) return null;
  const options = menuOptions();
  if (!options) return null;
  const ab = cardOf(ctx, options.unit).ability;

  let needsConfirm = false;
  let locked = false;
  if (sel.mode === 'ability') {
    needsConfirm = true;
    locked = !options.ability?.needsPick || sel.target !== null || !!sel.tile;
  }
  if (sel.mode === 'attack') {
    needsConfirm = true;
    locked = sel.target !== null;
  }

  return (
    <div className="action-menu" ref={ref}>
      {sel.mode === 'menu' && (
        <>
          {options.attack && (
            <button onClick={() => chooseMenu('attack')}>
              <IconSwords /> Attack
            </button>
          )}
          {options.ability && (
            <button disabled={!options.ability.ready} onClick={() => chooseMenu('ability')}>
              <IconSparkles /> {options.ability.name}
            </button>
          )}
          {options.defend && (
            <button onClick={() => chooseMenu('defend')} title="Take less damage until your next turn">
              <IconShield /> Defend
            </button>
          )}
          <button onClick={() => chooseMenu('wait')}>
            <IconCheck /> Wait
          </button>
        </>
      )}
      {sel.mode === 'ability' && ab && <p>{describeAbility(ctx, cardOf(ctx, options.unit))}</p>}
      {needsConfirm && (
        <button className="go" disabled={!locked} onClick={confirm}>
          <IconCheck /> {locked ? 'Confirm' : 'Pick a target'}
        </button>
      )}
      <button onClick={cancel}>
        <IconX /> Back
      </button>
    </div>
  );
}

function ForecastPanel() {
  const { forecast, busy, selection } = useBattle();
  if (!forecast || busy || selection?.kind !== 'unit') return null;
  const row = (f: typeof forecast.attacker, side: Side, label: string) => (
    <div className={`fore side-${side}`}>
      <small>{label}</small>
      <strong>{f.name}</strong>
      <div className="num">
        {f.before}
        <span>→</span>
        <b className={f.after < f.before ? 'down' : ''}>{f.after}</b>
      </div>
      <LifeBar life={f.before} ghost={f.after} max={Math.max(f.max, f.before)} side={side} />
      {f.after === 0 && <em>Defeated</em>}
    </div>
  );
  return (
    <div className="forecast">
      {row(forecast.attacker, 0, 'Attacker')}
      <div className="vs">
        <IconSwords />
        <small>{forecast.counter ? 'Counter' : 'No counter'}</small>
      </div>
      {row(forecast.defender, 1, 'Target')}
    </div>
  );
}

function DuelHud() {
  const duel = useBattle((s) => s.duel)!;
  return (
    <div className="duel">
      {duel.map((d, i) => (
        <div key={i} className={`fighter side-${d.owner} ${i ? 'right' : 'left'}`}>
          <h3>{d.name}</h3>
          <div className="line">
            <b key={d.life}>{d.life}</b>
            <LifeBar life={d.life} max={Math.max(d.max, d.life)} side={d.owner} />
          </div>
        </div>
      ))}
    </div>
  );
}
