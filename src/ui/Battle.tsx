/** The 2D heads-up display over the 3D battlefield. */
import {
  IconArrowBackUp, IconCards, IconCheck, IconCoinFilled, IconEye, IconFlag, IconHourglass, IconRefresh, IconSettings, IconShield, IconSparkles, IconSwords, IconX,
} from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { describeAbility } from '../engine/describe';
import { cardOf, maxLife, stat, statusesOf, unitById } from '../engine/query';
import type { Side } from '../engine/types';
import type { Stage } from '../scene/stage';
import { useApp } from '../store/app';
import {
  cancel, canSwap, chooseMenu, clearPinned, clickHand, confirm, endDrag, endTurn, hoverHand, leaveBattle, menuOptions, moveDrag, pressSwap,
  refresh, startBattle, startDrag, TURN_WARNING, useBattle,
} from '../store/battle';
import { Art, CardFace } from './CardFace';
import { rich } from './marks';
import { History } from './History';
import { Zooms } from './Zoom';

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

/** Press a card and pull: past a few pixels it leaves the hand and follows the pointer onto the board. */
function useCardDrag() {
  const press = useRef<{ id: string; king: boolean; x: number; y: number; dragging: boolean } | null>(null);
  const dragged = useRef(false);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const p = press.current;
      if (!p) return;
      if (!p.dragging) {
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 9) return;
        p.dragging = true;
        startDrag(p.id, p.king, e.clientX, e.clientY, e.pointerType !== 'mouse');
      }
      moveDrag(e.clientX, e.clientY);
    };
    const up = (e: PointerEvent) => {
      const p = press.current;
      press.current = null;
      if (!p?.dragging) return;
      // the click that follows a drag is not a click
      dragged.current = true;
      setTimeout(() => (dragged.current = false), 0);
      const ghost = document.querySelector('.ghost-card .card');
      endDrag(e.type === 'pointerup', ghost?.getBoundingClientRect() ?? null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, []);

  return {
    handlers: (id: string, king: boolean) => ({
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button === 0) press.current = { id, king, x: e.clientX, y: e.clientY, dragging: false };
      },
    }),
    click: (run: () => void) => !dragged.current && run(),
  };
}

export function Battle({ stage }: { stage: Stage }) {
  const { state, shown, ctx, busy, selection, banner, duel, swapping, clock, drag, ending, online } = useBattle();
  const { duels, danger, openSettings } = useApp();
  const dragging = useCardDrag();
  const [w, h] = useWindowSize();
  const cardW = handCardWidth(w, h);
  const wide = w >= 900;

  // keep the camera's board clear of the HUD
  useEffect(() => {
    // room for the history on the left and the card on the right; nothing that happens in a turn moves the view
    stage.setInsets({ top: wide ? 76 : 92, bottom: cardW * 1.4 + (wide ? 92 : 84), left: wide ? 250 : 42, right: wide ? 250 : 6 });
    return () => stage.setInsets({ top: 0, bottom: 0, left: 0, right: 0 });
  }, [stage, cardW, wide]);

  useEffect(() => {
    stage.duels = duels;
    refresh();
  }, [stage, duels, danger]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (useApp.getState().settingsOpen || useApp.getState().tutorialOpen) return;
      if (e.key === 'Escape') cancel();
      if (e.key.toLowerCase() === 'e') endTurn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!state || !shown) return null;
  const me = state.players[0];
  const foe = state.players[1];
  const watching = online?.side === null;
  const myTurn = !watching && state.phase === 'play' && state.active === 0 && !busy;
  const over = shown.phase === 'over';
  const selectedCard = selection?.kind === 'hand' ? ctx.lib[selection.cardId] : null;
  const placing = !watching && state.phase === 'placeKing' && state.active === 0;

  let hint = '';
  if (watching) hint = '';
  else if (online && state.phase === 'placeKing' && !placing) hint = 'Waiting for your rival';
  else if (placing) hint = 'Drag your king onto your front row';
  else if (ending) hint = 'Nothing left to do. Ending your turn';
  else if (swapping) hint = 'Pick a card to swap';
  else if (selectedCard && selectedCard.cost > me.coins) hint = `${selectedCard.name} needs ${selectedCard.cost} coins`;
  else if (selectedCard) hint = selectedCard.type === 'item' ? 'Choose a target' : 'Choose a tile next to an ally';
  else if (selection?.kind === 'unit' && selection.mode === 'move') hint = 'Choose where to move';
  else if (selection?.kind === 'unit' && selection.mode === 'attack' && selection.target === null) hint = 'Choose an enemy';

  return (
    <div className={`battle ${watching ? 'spectating' : ''}`} style={{ ['--hand-w' as string]: `${cardW}px` }}>
      <header>
        <LeaveButton />
        <KingBar side={1} />
        <div className="toggles">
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
      <Zooms stage={stage} wide={wide} />
      {drag && (
        <div
          className={`ghost-card ${drag.touch ? 'touch' : ''} ${drag.over ? 'over' : ''}`}
          style={{ left: drag.x, top: drag.y, ['--lean' as string]: `${drag.lean}deg` }}
        >
          <CardFace card={ctx.lib[drag.cardId]} ctx={ctx} />
        </div>
      )}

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
          {!watching && (
            <div className="coins" title="Your coins">
              <IconCoinFilled />
              <b key={me.coins}>{me.coins}</b>
            </div>
          )}
        </div>
        {watching && (
          <p className="watching">
            <IconEye /> Watching
          </p>
        )}
        <div className="hand" hidden={watching}>
          {placing && (
            <button
              className={`slot king ${drag?.king ? 'lifted' : ''}`}
              data-hand={me.kingId}
              {...dragging.handlers(me.kingId, true)}
              onClick={(e) => dragging.click(() => clickHand(me.kingId, e.currentTarget))}
              onPointerEnter={(e) => e.pointerType === 'mouse' && hoverHand(me.kingId)}
              onPointerLeave={() => hoverHand(null)}
            >
              <CardFace card={ctx.lib[me.kingId]} ctx={ctx} />
            </button>
          )}
          {state.phase !== 'placeKing' && me.hand.map((id) => {
            const card = ctx.lib[id];
            const picked = selection?.kind === 'hand' && selection.cardId === id;
            return (
              <button
                key={id}
                className={`slot ${picked ? 'picked' : ''} ${card.cost > me.coins ? 'poor' : ''} ${drag?.cardId === id ? 'lifted' : ''}`}
                data-hand={id}
                {...dragging.handlers(id, false)}
                onClick={(e) => dragging.click(() => clickHand(id, e.currentTarget))}
                onPointerEnter={(e) => e.pointerType === 'mouse' && hoverHand(id)}
                onPointerLeave={() => hoverHand(null)}
              >
                <CardFace card={card} ctx={ctx} />
              </button>
            );
          })}
          {state.phase !== 'placeKing' && Array.from({ length: Math.max(0, ctx.rules.handSize - me.hand.length) }, (_, i) => (
            <div className="slot empty" key={`e${i}`} />
          ))}
        </div>
        <div className="commands" hidden={watching}>
          {ctx.rules.cyclesPerTurn > 0 && (
            <button
              className={`btn ghost small swap ${swapping || (selection?.kind === 'hand' && canSwap()) ? 'on' : ''}`}
              disabled={!canSwap()}
              onClick={pressSwap}
              title="Trade a card in your hand for a new draw"
            >
              <IconRefresh /> <span>Swap</span>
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
        </div>
        <div className="foe-info" title="Enemy coins and cards" hidden={watching}>
          <span>
            <IconCoinFilled /> {foe.coins}
          </span>
          <span>
            <IconCards /> {foe.hand.length}
          </span>
        </div>
      </footer>

      {over && <Result />}
    </div>
  );
}

/** Back to the menu. Against a person that gives the match up, so it takes a second press. */
function LeaveButton() {
  const { online } = useBattle();
  const [sure, setSure] = useState(false);
  const resigns = !!online && online.side !== null && !online.ended;
  return (
    <button className={`btn ghost small leave ${sure ? 'sure' : ''}`} onClick={() => (resigns && !sure ? setSure(true) : leaveBattle())} onBlur={() => setSure(false)} title={resigns ? 'Resign' : 'Leave'}>
      {resigns ? <IconFlag /> : <IconArrowBackUp />} {sure ? 'Resign?' : resigns ? 'Resign' : online ? 'Leave' : 'Menu'}
    </button>
  );
}

const ENDINGS = { resign: 'resigned', left: 'left the match', timeout: 'ran out of time' };

function Result() {
  const { shown, online } = useBattle();
  const winner = shown!.winner!;
  const watching = online?.side === null;
  const won = winner === 0;
  const loser = online ? online.names[won ? 1 : 0] : '';
  const reason = online?.ended?.reason ?? 'king';
  const title = watching ? `${online!.names[winner]} wins` : won ? 'Victory' : 'Defeat';
  let line = won ? 'The enemy king has fallen.' : 'Your king has fallen.';
  if (watching) line = reason === 'king' ? `${loser}'s king has fallen.` : `${loser} ${ENDINGS[reason]}.`;
  else if (reason !== 'king') line = won ? `${loser} ${ENDINGS[reason]}.` : reason === 'resign' ? 'You resigned.' : reason === 'left' ? 'You were away too long.' : 'You ran out of time.';
  return (
    <div className={`result side-${winner}`}>
      <div>
        <h1>{title}</h1>
        <p>{line}</p>
        {online?.ended && !watching && (
          <p className="change">
            Rating {online.ratings[0]} <b className={online.ended.delta >= 0 ? 'up' : 'down'}>{online.ended.delta >= 0 ? '+' : ''}{online.ended.delta}</b>
          </p>
        )}
        <div className="row">
          <button className="btn primary" onClick={online ? leaveBattle : startBattle}>
            {!online ? 'Play again' : watching ? 'More matches' : 'Play again'}
          </button>
          {!online && (
            <button className="btn" onClick={leaveBattle}>
              Menu
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function KingBar({ side }: { side: Side }) {
  const { shown, ctx, duel, online } = useBattle();
  const king = shown?.units.find((u) => u.owner === side && cardOf(ctx, u).type === 'king');
  const kingCard = shown ? ctx.lib[shown.players[side].kingId] : null;
  if (!shown || !kingCard) return null;
  const max = king ? maxLife(ctx, king) : kingCard.life;
  const life = king ? king.life : shown.phase === 'placeKing' ? max : 0;
  return (
    <div className={`king-bar side-${side} ${duel ? 'hidden' : ''}`}>
      <Art card={kingCard} crop={kingCard.art.token} ratio={1} className="portrait" />
      <div>
        <h3>
          {online ? online.names[side] : side === 0 ? 'You' : 'Rival'} · {kingCard.name}
        </h3>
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

/** The orders for the unit that just moved, listed right beside it. */
function ActionMenu({ stage }: { stage: Stage }) {
  const { selection, busy, ctx } = useBattle();
  const ref = useRef<HTMLDivElement>(null);
  const sel = selection?.kind === 'unit' && selection.mode !== 'move' && !busy ? selection : null;

  // follow the card as the camera drifts
  useEffect(() => {
    if (!sel) return;
    let frame = 0;
    const place = () => {
      frame = requestAnimationFrame(place);
      const el = ref.current;
      if (!el) return;
      const tile = stage.tileRect(sel.to.x, sel.to.y);
      const { offsetWidth: w, offsetHeight: h } = el;
      const right = tile.right + 6 + w <= window.innerWidth - 6;
      const x = right ? tile.right + 6 : Math.max(6, tile.left - 6 - w);
      const y = Math.max(58, Math.min(tile.top + tile.height / 2 - h / 2, window.innerHeight - h - 8));
      el.dataset.side = right ? 'right' : 'left';
      el.style.transform = `translate(${x}px, ${y}px)`;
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
      {/* keyed by step, so each new list opens with its own motion */}
      <div className="list" key={`${sel.uid}-${sel.mode}`}>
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
            {options.protect && (
              <button onClick={() => chooseMenu('defend')} title="An ally next to this card takes less damage until your next turn">
                <IconShield /> Protect
              </button>
            )}
            <button onClick={() => chooseMenu('wait')}>
              <IconCheck /> Wait
            </button>
          </>
        )}
        {sel.mode === 'ability' && ab && <p>{rich(ctx, describeAbility(ctx, cardOf(ctx, options.unit)))}</p>}
        {sel.mode === 'protect' && <p>Choose an ally next to this card</p>}
        {needsConfirm && (
          <button className="go" disabled={!locked} onClick={confirm}>
            <IconCheck /> {locked ? 'Confirm' : 'Pick a target'}
          </button>
        )}
        <button className="back" onClick={cancel}>
          <IconX /> Back
        </button>
      </div>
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
