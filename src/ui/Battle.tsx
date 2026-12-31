/** The 2D heads-up display over the 3D battlefield. */
import {
  IconArrowRight,
  IconCards,
  IconCheck,
  IconCrownFilled,
  IconEye,
  IconHourglass,
  IconLogout,
  IconPlayerPauseFilled,
  IconRefresh,
  IconShield,
  IconShoe,
  IconSparkles,
  IconSwords,
  IconUserPlus,
  IconX,
  IconZoomIn,
  IconZoomOut,
} from '@tabler/icons-react';
import { LESSONS } from '../store/tutorial';
import { Title } from './Title';
import { Guide } from './Guide';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { specialsOf } from '../engine/describe';
import { faceOf, KINGDOMS } from '../data/faces';
import { moveNameOf } from '../lang/card';
import { attackTargets, canAct, cardOf, cardsAlive, maxLife, obstacleTargets, reachable, stat, statusesOf, unitById } from '../engine/query';
import type { Side } from '../engine/types';
import type { Stage } from '../scene/stage';
import { openPlayer, send, useNet } from '../net/client';
import { useApp } from '../store/app';
import { useIntro } from '../store/intro';
import {
  answerDraw, cancel, canSwap, chooseMenu, chooseMove, chosenEnough, clearPinned, clickHand, coachPress, confirm, setListed, endDrag, endTurn, holdCard, hoverHand, keepThrown, leaveBattle, menuOptions, moveDrag, pause, placeGhost, pressSwap,
  refresh, releaseHold, rematch, somethingLeft, startDrag, PLACE_WARNING, TURN_WARNING, useBattle,
} from '../store/battle';
import { Avatar } from './Avatar';
import { Art, CardFace, MoveBlock, iconFor } from './CardFace';

// head and shoulders, for the guide's rhombus
import { Copy } from './Copy';
import { Chat, useUnread } from './Chat';
import { PauseMenu } from './Pause';
import { rich } from './marks';
import { History } from './History';
import { RankLine } from './Rank';
import { ReplayBar } from './ReplayBar';
import { Versus } from './Versus';
import { Zooms } from './Zoom';
import { Fragment } from './Mark';
import { tr, heard } from '../lang';

function useWindowSize() {
  const [size, setSize] = useState([window.innerWidth, window.innerHeight]);
  useEffect(() => {
    const on = () => setSize([window.innerWidth, window.innerHeight]);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
}

/** A phone held sideways: so little height that the hand has to give most of it back to the board.
 *  The same test as the one in ui.css. */
const sideways = (w: number, h: number) => w > h && h <= 500;

const LOG_EDGE = 26; // where the board may begin beside the battle log on an upright phone (its cards start further in)
const TIP_TIME = 1600; // how long a speech bubble stays

export function handCardWidth(w: number, h: number) {
  if (sideways(w, h)) return 72;
  return Math.round(w < 700 ? Math.min(w / 4.45, h * 0.12) : Math.min(150, Math.max(84, h * 0.155)));
}

/**
 * Press a card and pull: past a few pixels it leaves the hand and follows the pointer, onto the board
 * or onto Swap. A finger that stays still instead opens the card to be read, and it stays open.
 */
function useCardDrag() {
  const press = useRef<{ id: string; king: boolean; x: number; y: number; dragging: boolean; held: boolean; timer?: ReturnType<typeof setTimeout> } | null>(null);
  const dragged = useRef(false); // the click that follows a drag or a hold is not a click

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const p = press.current;
      if (!p) return;
      if (!p.dragging) {
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < (p.held ? 24 : 9)) return;
        clearTimeout(p.timer);
        releaseHold();
        p.dragging = true;
        startDrag(p.id, p.king, e.clientX, e.clientY, e.pointerType !== 'mouse');
      }
      moveDrag(e.clientX, e.clientY);
    };
    const up = (e: PointerEvent) => {
      const p = press.current;
      press.current = null;
      if (!p) return;
      clearTimeout(p.timer);
      if (!p.dragging && !p.held) return;
      dragged.current = true;
      if (!p.dragging) return;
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
        if (e.button !== 0) return;
        dragged.current = false;
        const p: NonNullable<typeof press.current> = { id, king, x: e.clientX, y: e.clientY, dragging: false, held: false };
        if (e.pointerType !== 'mouse')
          p.timer = setTimeout(() => {
            p.held = true;
            holdCard({ cardId: id });
          }, 320);
        press.current = p;
      },
    }),
    click: (run: () => void) => !dragged.current && run(),
  };
}

export function Battle({ stage }: { stage: Stage }) {
  const { state, shown, ctx, busy, selection, banner, duel, swapping, clock, drag, online, coach, replay, paused, offer, pinned, idle } = useBattle();
  const { duels, danger } = useApp();
  const unread = useUnread();
  const lesson = coach ? LESSONS[coach.step] : null;
  const turnsLeft = shown?.phase === 'play' && ctx.rules.turnLimit > 0 ? ctx.rules.turnLimit - shown.turn + 1 : 0;
  // training keeps Swap out of sight until Wuzu gets to it
  const swapKnown = !coach || coach.step >= LESSONS.findIndex((l) => l.order?.do === 'swap');
  const presenting = useIntro((s) => !!s.intro);
  const press = useCoachPress();
  // in the training battle every card but the one asked for is grayed
  const hush = (id: string) => (press ? (press.hand?.includes(id) ? 'coach-card' : 'coach-off') : '');
  const dragging = useCardDrag();
  const [w, h] = useWindowSize();
  const cardW = handCardWidth(w, h);
  const wide = w >= 900;

  // keep the camera's board clear of the two bars, whatever height they come out at
  const top = useRef<HTMLElement>(null);
  const dock = useRef<HTMLElement>(null);
  const [bars, setBars] = useState([64, 180]);
  const inBattle = !!state;
  useEffect(() => {
    if (!top.current || !dock.current) return;
    const watch = new ResizeObserver(() => setBars([top.current!.offsetHeight, dock.current!.offsetHeight]));
    watch.observe(top.current, { box: 'border-box' });
    watch.observe(dock.current, { box: 'border-box' });
    return () => watch.disconnect();
  }, [inBattle]);
  useEffect(() => {
    // Wide screens keep room for the log on the left and the card on the right; an upright phone keeps the
    // log's narrow column on the left. The rival's flags stand just under the top bar. Nothing in a turn moves the view.
    // The tutorial is framed exactly as a match is: Wuzu lies over it, and nothing makes room for them.
    const upright = !wide && h > w;
    const side = wide ? 250 : 2;
    const log = upright ? LOG_EDGE : 0;
    stage.setInsets({ top: bars[0] + 6, bottom: bars[1] + 2, left: side, right: side, log });
    return () => stage.setInsets({ top: 0, bottom: 0, left: 0, right: 0 });
  }, [stage, bars, wide, w, h]);

  // fingers and mice read cards differently
  useEffect(() => {
    const on = (e: PointerEvent) => {
      useBattle.setState({ touch: e.pointerType !== 'mouse' });
      // clicking away puts a clicked card down (the board sorts out its own clicks)
      const kept = (e.target as Element).closest?.('.slot, .zoom, .history, .held-veil, canvas');
      if (!kept && useBattle.getState().pinned) useBattle.setState({ pinned: null });
    };
    window.addEventListener('pointerdown', on, true);
    return () => {
      window.removeEventListener('pointerdown', on, true);
    };
  }, []);

  useEffect(() => {
    stage.duels = duels;
    refresh();
  }, [stage, duels, danger]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (useApp.getState().settingsOpen || useApp.getState().tutorialOpen || useBattle.getState().paused) return;
      if (e.target instanceof HTMLInputElement) return; // typing in the chat
      if (e.key === 'Escape') cancel();
      if (e.key.toLowerCase() === 'e') endTurn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // your king has waited a few seconds to be put down: it says how
  const placing = !!state && online?.side !== null && state.phase === 'placeKing' && state.active === 0;
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!placing || busy || presenting) return void setWaited(false);
    const timer = setTimeout(() => setWaited(true), 4000);
    return () => clearTimeout(timer);
  }, [placing, busy, presenting]);

  if (!state || !shown) return null;
  const me = state.players[0];
  const watching = online?.side === null;
  const myTurn = !watching && state.phase === 'play' && state.active === 0 && !busy;
  const over = shown.phase === 'over';
  const selectedCard = selection?.kind === 'hand' ? ctx.lib[selection.cardId] : null;

  let hint = '';
  if (watching) hint = '';
  else if (online && state.phase === 'placeKing' && !placing) hint = tr('Waiting for your rival');
  else if (drag?.swap) hint = tr('Let go to swap');
  else if (swapping) hint = tr('Pick a card to swap');
  else if (selectedCard && selectedCard.cost > me.coins) hint = tr('{name} needs {cost} fragments', { name: selectedCard.name, cost: selectedCard.cost });
  else if (selectedCard) hint = selectedCard.type === 'item' ? tr('Choose a target') : tr('Choose a tile next to an ally');
  else if (selection?.kind === 'unit' && (selection.mode === 'move' || selection.mode === 'walk')) hint = tr('Choose where to move');
  else if (selection?.kind === 'unit' && selection.mode === 'attack' && selection.target === null) hint = tr('Choose an enemy');

  const swappable = !!drag && !drag.king && canSwap();

  // what the tip is about, for its bubble to point at
  const tipAt = (): Spot | null => {
    const edge = (found: string, under = false): Spot | null => {
      const r = document.querySelector(found)?.getBoundingClientRect();
      return r ? { x: r.left + r.width / 2, y: under ? r.bottom : r.top, under } : null;
    };
    if (online && state.phase === 'placeKing' && !placing) return edge('.topbar .king-bar.side-1', true);
    if (drag?.swap) return edge('.tray .btn.swap');
    if (selectedCard && selectedCard.cost > me.coins) return edge('.tray .coins');
    return (swapping ? null : stage.litSpot()) ?? edge('.dock .hand');
  };
  // the turn is never passed for you; the button shines when that is all there is left to do
  const spent = myTurn && !coach && state.phase === 'play' && !state.pending && !somethingLeft(ctx, state);

  return (
    <>
    <Versus />
    <div
      className={`battle ${over && !replay ? 'ended' : ''} ${presenting ? 'presenting' : ''} ${watching ? 'spectating' : ''} ${lesson?.fragments ? 'teach-fragments' : ''}`}
      style={{ ['--hand-w' as string]: `${cardW}px`, ['--top-h' as string]: `${bars[0]}px`, ['--dock-h' as string]: `${bars[1]}px` }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* both kings along the top, you on the left, and the way out between them */}
      <header className="topbar" ref={top}>
        <KingBar side={0} />
        <button className="pause" onClick={() => pause(true)} aria-label={tr('Pause')}>
          <IconPlayerPauseFilled />
          {unread && <i className="unread" />}
        </button>
        <KingBar side={1} />
        {/* for the last seconds the black bar reaches down to count them */}
        {clock !== null && !over && (
          <div className={`turn-clock ${clock <= 5 ? 'urgent' : ''}`} role="timer" aria-label={tr('Time left in your turn')}>
            <div>
              <i style={{ width: `${(clock / (state.phase === 'placeKing' ? PLACE_WARNING : TURN_WARNING)) * 100}%` }} />
            </div>
            <b>{Math.ceil(clock)}</b>
          </div>
        )}
      </header>
      {online && !replay && <Chat />}
      {/* the last five turns are counted off under the pause button, for both players */}
      {turnsLeft > 0 && turnsLeft <= 5 && !over && (
        <div key={turnsLeft} className="turns-left" role="status">
          <b>{turnsLeft === 1 ? tr('Last turn') : tr('{n} turns left', { n: turnsLeft })}</b>
          <small>{tr('Most cards alive wins')}</small>
        </div>
      )}
      {/* a turn was left to run out: this one must not be */}
      {idle > 0 && !over && !watching && state.phase === 'play' && state.active === 0 && (
        <div className="idle-warning" role="alert">
          <b>{tr('Are you still there?')}</b>
          <small>{tr('Do nothing this turn and you lose the match')}</small>
        </div>
      )}
      {paused && <PauseMenu />}
      {offer === 'theirs' && !over && (
        <div className="draw-offer" role="alertdialog" aria-label={tr('Draw offer')}>
          <p>{online?.names[1]}{' '}{tr('offers a draw')}</p>
          <button className="btn small primary" onClick={() => answerDraw(true)}>
            {tr('Accept')}
          </button>
          <button className="btn small ghost" onClick={() => answerDraw(false)}>
            {tr('Decline')}
          </button>
        </div>
      )}

      {/* the wheel and a pinch do the same; these are for finding it */}
      <div className="zoom-buttons">
        <button className="icon-btn" onClick={() => stage.zoom(1.3)} title={tr('Zoom in')}>
          <IconZoomIn />
        </button>
        <button className="icon-btn" onClick={() => stage.zoom(1 / 1.3)} title={tr('Zoom out')}>
          <IconZoomOut />
        </button>
      </div>

      <History />
      <Zooms stage={stage} wide={wide} />
      {drag && (
        <div
          className={`ghost-card ${drag.touch ? 'touch' : ''} ${drag.over ? 'over' : ''} ${drag.swap ? 'swap' : ''}`}
          ref={placeGhost}
        >
          <CardFace card={ctx.lib[drag.cardId]} ctx={ctx} detail />
        </div>
      )}

      {!duel && !over && <ActionMenu stage={stage} />}
      {!duel && <ForecastPanel />}
      {duel && <DuelHud />}

      {banner && !over && (
        <div key={banner.key} className={`banner ${banner.kind} side-${banner.side}`}>
          <span>{heard(banner.text)}</span>
        </div>
      )}

      {/* one place for what to do next */}
      <div className="status">
        {hint && !busy && !coach && wide && <div className="hint">{hint}</div>}
        {!over && <Aiming />}
        {!over && <Thrown />}
      </div>

      {hint && !busy && !coach && !wide && !over && <Tip text={hint} about={selection} at={tipAt} />}
      {lesson && !busy && !over && <Guide />}

      {/* your hand, and under it the bar: fragments, end turn, swap */}
      <footer className={`dock ${replay ? 'replaying' : ''}`} ref={dock} onPointerDown={(e) => e.target === e.currentTarget && clearPinned()}>
        <div className="hand" hidden={watching}>
          {placing && (
            <button
              className={`slot king ${drag?.king ? 'lifted' : ''} ${hush(me.kingId)}`}
              data-hand={me.kingId}
              {...dragging.handlers(me.kingId, true)}
              onClick={(e) => dragging.click(() => clickHand(me.kingId, e.currentTarget))}
              onPointerEnter={(e) => e.pointerType === 'mouse' && hoverHand(me.kingId)}
              onPointerLeave={() => hoverHand(null)}
            >
              <CardFace card={ctx.lib[me.kingId]} ctx={ctx} />
              {/* not while the king is being pressed, read or carried */}
              {waited && !coach && !drag && pinned?.cardId !== me.kingId && <span className="king-says">{tr('Drag your king onto your front row')}</span>}
            </button>
          )}
          {state.phase !== 'placeKing' && me.hand.map((id) => {
            const card = ctx.lib[id];
            const picked = selection?.kind === 'hand' && selection.cardId === id;
            return (
              <button
                key={id}
                className={`slot ${picked ? 'picked' : ''} ${card.cost > me.coins ? 'poor' : ''} ${drag?.cardId === id ? 'lifted' : ''} ${hush(id)}`}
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
        <div className="tray">
          {replay ? (
            <ReplayBar />
          ) : watching ? (
            <p className="watching">
              <IconEye />{' '}{tr('Watching')}
            </p>
          ) : (
            <>
              <Wallet coins={me.coins} />
              <div>
                <button className={`btn primary end ${spent || press?.button === 'end' ? 'done' : ''}`} {...teach(press, 'end', !myTurn)} onClick={endTurn}>
                  {state.active === 1 && state.phase === 'play' ? (
                    <>
                      <IconHourglass />{' '}{tr('Enemy')}
                    </>
                  ) : (
                    <>{tr('End turn')}</>
                  )}
                </button>
              </div>
              <div>
                {ctx.rules.cyclesPerTurn > 0 && swapKnown && (
                  <button
                    className={`btn ghost swap ${swapping || (selection?.kind === 'hand' && canSwap()) ? 'on' : ''} ${swappable ? 'target' : ''} ${drag?.swap ? 'drop' : ''}`}
                    {...teach(press, 'swap', !canSwap())}
                    onClick={pressSwap}
                    title={tr('Trade a card in your hand for a new draw')}
                  >
                    <IconRefresh />{' '}{tr('Swap')}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </footer>

      {over && !replay && <Result />}
    </div>
    </>
  );
}

/** What the match did to your MMR. */
function Change({ mmr, delta, bot }: { mmr: number; delta: number; bot: boolean }) {
  const me = useNet((s) => s.me);
  return (
    <>
      <p className="change">
        MMR {mmr} <b className={delta >= 0 ? 'up' : 'down'}>{delta >= 0 ? '+' : ''}{delta}</b>
      </p>
      {me && <RankLine mmr={mmr} played={me.record.games} />}
      {bot && <p className="fine">{tr('Against a bot, so it counts for half.')}</p>}
    </>
  );
}

const ENDINGS = { resign: '{name} resigned.', left: '{name} left the match.', timeout: '{name} ran out of time.', draw: '{name} agreed to a draw.', cancelled: '{name} did not place a king.' };

/** Your fragments. When more come in, as they do at the start of your turn, the whole piece swells, a light
 *  crosses it and the number gained floats up, so it is not missed. */
function Wallet({ coins }: { coins: number }) {
  const before = useRef(coins);
  const [gain, setGain] = useState({ n: 0, times: 0 });
  useEffect(() => {
    const n = coins - before.current;
    before.current = coins;
    if (n > 0) setGain((g) => ({ n, times: g.times + 1 }));
  }, [coins]);
  return (
    <div className="wallet">
      <div key={`box-${gain.times}`} className={`coins ${gain.times ? 'gained' : ''}`} title={tr('Your fragments')}>
        <Fragment />
        <b key={coins}>{coins}</b>
      </div>
      {gain.times > 0 && (
        <em key={`got-${gain.times}`} className="got" aria-hidden>
          +{gain.n}
        </em>
      )}
    </div>
  );
}

/** The end of a match, laid over the board as the last blow left it. */
function Result() {
  const { shown, online, coach, gaveUp, timedOut, again } = useBattle();
  if (coach)
    return (
      <div className="result won">
        <header>
          <h1>{tr('Victory')}</h1>
          <p>{tr('You did it! That was some great playing.')}</p>
        </header>
        <footer>
          <div className="row">
            <button className="btn primary" onClick={leaveBattle}>
              {tr('Play')}
            </button>
          </div>
        </footer>
      </div>
    );
  const winner = shown!.winner;
  const watching = online?.side === null;
  const drawn = winner === null;
  const won = winner === 0;
  const loser = online ? online.names[won ? 1 : 0] : '';
  const reason = online?.ended?.reason ?? timedOut ?? (gaveUp ? 'resign' : 'king');
  const title = reason === 'cancelled' ? tr('Match cancelled') : drawn ? tr('Draw') : watching ? tr('{name} wins', { name: online!.names[winner] }) : won ? tr('Victory') : tr('Defeat');
  let line = won ? tr('The enemy king has fallen.') : tr('Your king has fallen.');
  if (reason === 'cancelled') {
    // it was the turn of whoever never moved
    line = watching ? tr('A king was never placed.') : shown!.active === 0 ? tr('You did not place your king in time.') : tr('Your rival did not place a king in time.');
  } else if (shown!.byLimit) {
    const more = drawn ? tr('Both sides kept as many cards.') : watching ? tr('{name} kept more cards.', { name: online!.names[winner] }) : won ? tr('You kept more cards.') : tr('Your rival kept more cards.');
    line = tr('The turns ran out. {more}', { more });
  } else if (drawn) line = tr('Both sides agreed to a draw.');
  else if (watching) line = reason === 'king' ? tr("{name}'s king has fallen.", { name: loser }) : tr(ENDINGS[reason as keyof typeof ENDINGS], { name: loser });
  else if (reason !== 'king') line = won ? tr(ENDINGS[reason as keyof typeof ENDINGS], { name: loser }) : reason === 'resign' ? tr('You resigned.') : reason === 'left' ? tr('You were away too long.') : tr('You ran out of time.');
  const ranked = !!online?.ended && !watching && !online.casual && !online.friendly;
  const unranked = !!online && !watching && (online.casual || online.friendly);
  const gain = online?.ended?.gain;
  const answer = online?.rematch;
  const rival = online?.names[1] ?? '';

  return (
    <div className={`result ${watching || drawn ? 'watched' : won ? 'won' : 'lost'}`}>
      <header>
        <h1>{title}</h1>
        <p>{line}</p>
      </header>
      <footer>
        {(ranked || unranked || gain) && (
          <div className="tally">
            {ranked && <Change mmr={online!.mmr[0]} delta={online!.ended!.delta} bot={online!.bot} />}
            {unranked && <p className="fine">{online!.casual ? tr('Informal match: your MMR stays as it is.') : tr('Friendly match: your MMR stays as it is.')}</p>}
            {gain && (
              <p className="gain">
                +{gain.xp} XP
                {gain.crowns > 0 && (
                  <b>
                    <IconCrownFilled /> +{gain.crowns}
                  </b>
                )}
                {gain.levelUp && <em>{tr('Level {n}!', { n: gain.level })}</em>}
              </p>
            )}
          </div>
        )}
        {(answer === 'offered' || answer === 'gone') && <p className="note">{answer === 'offered' ? tr('{name} wants a rematch.', { name: rival }) : tr('{name} has left.', { name: rival })}</p>}
        <div className="row">
          {watching ? (
            <>
              <button className="btn primary" onClick={leaveBattle}>
                {tr('More matches')}
              </button>
              {online && <Copy className="btn ghost" text={online.match} />}
            </>
          ) : (
            <>
              {/* a computer is met once more, and no more */}
              {!(again && (!online || online.bot)) && (
                <button className="btn primary" disabled={answer === 'asked' || answer === 'gone'} onClick={rematch}>
                  <IconRefresh /> {answer === 'asked' ? tr('Waiting…') : tr('Rematch')}
                </button>
              )}
              {online && !online.bot && <AddFriend name={rival} />}
              <button
                className="btn to-menu"
                onClick={() => {
                  leaveBattle();
                  useApp.getState().go('menu');
                }}
              >
                <IconLogout />{' '}{tr('Menu')}
              </button>
              {online && <Copy className="btn ghost" text={online.match} />}
            </>
          )}
        </div>
      </footer>
    </div>
  );
}

/** Ask the person you just played to be a friend, or say yes if they already asked. */
function AddFriend({ name }: { name: string }) {
  const social = useNet((s) => s.social);
  const [asked, setAsked] = useState(false);
  useEffect(() => send({ t: 'social' }), []);
  const key = name.toLowerCase();
  const among = (list: { name: string }[]) => list.some((p) => p.name.toLowerCase() === key);
  if (!social || among(social.friends) || social.blocked.some((b) => b.toLowerCase() === key)) return null;
  const sent = asked || among(social.outgoing);
  return (
    <button
      className="btn"
      disabled={sent}
      onClick={() => {
        setAsked(true);
        send({ t: 'friend', name });
      }}
    >
      {sent ? <IconCheck /> : <IconUserPlus />} {sent ? tr('Request sent') : among(social.incoming) ? tr('Accept friend') : tr('Add friend')}
    </button>
  );
}

function KingBar({ side }: { side: Side }) {
  const { shown, ctx, online, rival } = useBattle();
  const mine = useApp((s) => s.avatar);
  const player = useApp((s) => s.player);
  const king = shown?.units.find((u) => u.owner === side && cardOf(ctx, u).type === 'king');
  const kingCard = shown ? ctx.lib[shown.players[side].kingId] : null;
  if (!shown || !kingCard) return null;
  const max = king ? maxLife(ctx, king) : kingCard.life;
  const life = king ? king.life : shown.phase === 'placeKing' ? max : 0;
  const name = online ? online.names[side] : side === 0 ? player || tr('You') : (rival ? (rival.name === 'Sparring Bot' ? tr('Sparring Bot') : rival.name) : tr('Rival'));
  const face = online ? online.avatars[side] : side === 0 ? mine : (rival?.avatar ?? '');
  // your own has nothing to show until you have an account
  const open = side === 0 && !online && !player ? undefined : () => openPlayer(name, face || kingCard.id);
  const left = cardsAlive(ctx, shown, side);
  return (
    <div className={`king-bar side-${side}`} role="button" tabIndex={0} aria-label={tr('{name}’s profile', { name })} onClick={open} onKeyDown={(e) => e.key === 'Enter' && open?.()}>
      {/* the cards still alive, on the outer side of each picture */}
      <div className="alive" title={tr('Cards still alive')}>
        <IconCards />
        <b key={left}>{left}</b>
      </div>
      {/* the picture each one chose; their king until they have */}
      <Avatar card={ctx.lib[face] ?? kingCard} className="portrait" />
      <div>
        <h3 className="versus">
          <span>{name}</span>
          {online && <small>{online.mmr[side]}</small>}
          {online && <Title id={online.titles[side]} />}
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

/** Whether the card is now waiting for you to point at something. */
function aims(sel: { mode: string }) {
  return sel.mode === 'walk' || sel.mode === 'attack' || sel.mode === 'protect' || (sel.mode === 'ability' && !!menuOptions()?.ability?.needsPick);
}

/** While choosing a target: what the ability does, and the way back, under the board. */
/** The training battle's next press, kept up to date. */
function useCoachPress() {
  useBattle((s) => s.coach);
  useBattle((s) => s.selection);
  useBattle((s) => s.shown);
  useBattle((s) => s.listed);
  useBattle((s) => s.busy);
  return coachPress();
}

/** On a button: lit if the training battle asks for it now, grayed if it asks for something else. */
const teach = (press: ReturnType<typeof coachPress>, button: string, off = false) => ({
  disabled: off || (!!press && press.button !== button),
  'data-press': press?.button === button || undefined,
});

function Aiming() {
  const { selection: sel, busy, ctx } = useBattle();
  const press = useCoachPress();
  if (sel?.kind !== 'unit' || sel.mode === 'move' || busy || !aims(sel)) return null;
  if (sel.mode === 'attack' && sel.target !== null) return null;
  const options = menuOptions();
  if (!options) return null;
  const second = sel.mode === 'ability' && cardOf(ctx, options.unit).ability?.who === 'two' && sel.target !== null && sel.also == null;
  const used = specialsOf(ctx, cardOf(ctx, options.unit)).find((p) => p.ability?.kind === 'ability');
  return (
    <div className="aim">
      {sel.mode === 'ability' && <p>{second ? tr('Now pick the second card.') : rich(ctx, used?.text ?? '')}</p>}
      {/* once everything is picked, the orders sit beside the card */}
      {!chosenEnough(sel) && (
        <div>
          <button className="btn small ghost" disabled={!!press} onClick={cancel}>
            <IconX />{' '}{tr('Back')}
          </button>
        </div>
      )}
    </div>
  );
}

/** A card has been thrown off a trap: say whose choice it is. */
function Thrown() {
  const { shown, busy, online } = useBattle();
  if (!shown?.pending || busy || shown.phase !== 'play') return null;
  const yours = shown.pending.side === 0 && online?.side !== null;
  return (
    <div className="aim">
      <p>{yours ? tr('Choose where it lands.') : tr('Waiting for where it lands.')}</p>
      {yours && (
        <button className="pill" onClick={keepThrown}>
          {tr('Leave it there')}
        </button>
      )}
    </div>
  );
}

/** The orders for the unit that just moved, listed right beside it. */
function ActionMenu({ stage }: { stage: Stage }) {
  const { selection, busy, ctx, drag } = useBattle();
  const ref = useRef<HTMLDivElement>(null);
  // It is up as soon as your card is clicked, where it stands or after a move. While a target is being
  // chosen it gets out of the way, so it never covers one (see Aiming).
  const sel = selection?.kind === 'unit' && !busy && !drag && (!aims(selection) || chosenEnough(selection)) ? selection : null;

  // follow the card as the camera drifts
  useEffect(() => {
    if (!sel) return;
    let frame = 0;
    // the tiles worth leaving uncovered: the one being taught, its target, anything it could reach,
    // the other cards, and where it may still move
    const wanted: [{ x: number; y: number }, number][] = [];
    const add = (t: { x: number; y: number }, weight: number) => wanted.push([t, weight]);
    const { shown, ctx: c, coach } = useBattle.getState();
    const unit = shown && unitById(shown, sel.uid);
    const taught = coach && coachPress()?.tile;
    if (taught) add({ x: taught[0], y: taught[1] }, 1000);
    if (shown && unit) {
      const prey = sel.target !== null ? (unitById(shown, sel.target) ?? shown.obstacles.find((o) => o.uid === sel.target)) : sel.tile;
      if (prey) add(prey, 100);
      add(sel.to, 100);
      for (const t of [...attackTargets(c, shown, { ...unit, ...sel.to }), ...obstacleTargets(c, shown, { ...unit, ...sel.to })]) add(t, 10);
      for (const other of shown.units) if (other.uid !== unit.uid) add(other, 5);
      if (sel.mode === 'move' && !unit.moved)
        for (const key of reachable(c, shown, unit).keys()) {
          const [x, y] = key.split(',').map(Number);
          add({ x, y }, 1);
        }
    }
    const place = () => {
      frame = requestAnimationFrame(place);
      const el = ref.current;
      if (!el) return;
      const tile = stage.tileRect(sel.to.x, sel.to.y);
      const { offsetWidth: w, offsetHeight: h } = el;
      // on a phone the forecast lies along the bottom; stay above it
      const panel = document.querySelector('.forecast')?.getBoundingClientRect();
      const floor = panel && panel.top > window.innerHeight / 2 ? panel.top : window.innerHeight;
      // Beside the card, or else under or over it: wherever it hides the fewest tiles you may want to tap.
      const fit = (x: number, y: number) => ({
        x: Math.max(6, Math.min(x, window.innerWidth - w - 6)),
        y: Math.max(58, Math.min(y, floor - h - 8)),
      });
      const middle = tile.left + tile.width / 2 - w / 2;
      const beside = tile.top + tile.height / 2 - h / 2;
      const spots = [fit(tile.right + 6, beside), fit(tile.left - 6 - w, beside), fit(middle, tile.bottom + 6), fit(middle, tile.top - 6 - h)];
      const hides = (at: { x: number; y: number }) =>
        wanted.reduce((n, [t, weight]) => {
          const r = stage.tileRect(t.x, t.y);
          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          return n + (cx > at.x && cx < at.x + w && cy > at.y && cy < at.y + h ? weight : 0);
        }, 0);
      const score = spots.map(hides);
      const best = spots[score.indexOf(Math.min(...score))];
      el.dataset.side = best.x + w / 2 > tile.left + tile.width / 2 ? 'right' : 'left';
      el.style.transform = `translate(${best.x}px, ${best.y}px)`;
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [sel, stage]);

  // the list of what this card can use, opened by Action; it belongs to the card it was opened for
  const listed = useBattle((s) => s.listed);
  useEffect(() => {
    if (!sel || sel.mode !== 'menu' && sel.mode !== 'move') setListed(null);
  }, [sel]);
  const press = useCoachPress();

  if (!sel) return null;
  const options = menuOptions();
  if (!options) return null;
  const card = cardOf(ctx, options.unit);
  const used = specialsOf(ctx, card).find((p) => p.ability?.kind === 'ability');
  const resting = sel.mode === 'menu' || sel.mode === 'move';
  const listing = resting && listed === sel.uid;
  const strength = stat(ctx, useBattle.getState().shown!, options.unit, 'strength');
  const kingdom = KINGDOMS.find((k) => k.id === faceOf(card).kingdom) ?? KINGDOMS[0];

  return (
    <div className="action-menu" ref={ref}>
      {/* keyed by step, so each new list opens with its own motion */}
      <div className={`list ${listing ? 'uses' : ''}`} key={`${sel.uid}-${sel.mode}-${listing}`}>
        {resting && !listing && (
          <>
            {options.move && (
              <button {...teach(press, 'move')} onClick={chooseMove}>
                <IconShoe />{' '}{tr('Move')}
              </button>
            )}
            {(strength > 0 || options.ability) && (
              <button {...teach(press, 'action')} onClick={() => setListed(sel.uid)}>
                <IconSwords />{' '}{tr('Action')}
              </button>
            )}
            {options.protect && (
              <button {...teach(press, 'defend')} onClick={() => chooseMenu('defend')} title={tr('An ally next to this card takes less damage until your next turn')}>
                <IconShield />{' '}{tr('Protect')}
              </button>
            )}
            <button {...teach(press, 'wait')} onClick={() => chooseMenu('wait')}>
              <IconCheck />{' '}{tr('Wait')}
            </button>
          </>
        )}
        {listing && (
          // the plain attack, then the special move, drawn as on the card; passives are always on, so they are not listed
          <div className="fc-foot" style={{ ['--kingdom' as string]: kingdom.color }}>
            <button className="use" {...teach(press, 'attack', !options.attack)} onClick={() => chooseMenu('attack')}>
              <section className="fc-move hits">
                <MoveBlock icon={faceOf(card).moveIcon} />
                <div>
                  <h5>{moveNameOf(card, faceOf(card).moveName)}</h5>
                  <p>{tr('Reach')} {stat(ctx, useBattle.getState().shown!, options.unit, 'reach')}</p>
                </div>
                <b className="fc-num fc-hits" title={tr('Attack')}>{strength}</b>
              </section>
            </button>
            {options.ability && used && (
              <button className="use" {...teach(press, 'ability', !options.ability.ready)} onClick={() => chooseMenu('ability')}>
                <section className={`fc-special ${used.hits !== null ? 'hits' : ''}`}>
                  <MoveBlock icon={faceOf(card).specialIcon ?? (used.ability ? iconFor(used.ability) : 'shield')} tall />
                  <div>
                    <h5>{used.name}</h5>
                    <p>{rich(ctx, used.text)}</p>
                  </div>
                  {used.hits !== null && <b className="fc-num fc-hits">{used.hits}</b>}
                </section>
              </button>
            )}
          </div>
        )}
        {sel.mode === 'ability' && used && !chosenEnough(sel) && <p>{rich(ctx, used.text)}</p>}
        {(sel.mode === 'attack' || sel.mode === 'ability') && (
          <button className="go" {...teach(press, 'confirm')} onClick={confirm}>
            <IconCheck />{' '}{tr('Confirm')}
          </button>
        )}
        <button className="back" disabled={!!press} onClick={listing ? () => setListed(null) : cancel}>
          <IconX />{' '}{tr('Cancel')}
        </button>
      </div>
    </div>
  );
}

/** The combat forecast: you on the left, your target on the right, what each will do between them. */
function ForecastPanel() {
  const { forecast, busy, selection, shown, ctx } = useBattle();
  if (!forecast || busy || selection?.kind !== 'unit' || !shown) return null;
  const { attacker, defender } = forecast;
  const head = (f: typeof attacker, team: 'ally' | 'foe') => (
    <div className={`fore-who ${team}`}>
      {f.cardId ? <Avatar card={ctx.lib[f.cardId]} /> : <span className="rock" aria-hidden />}
      <strong>{f.name}</strong>
      {f.high === 0 ? <em>KO</em> : f.low === 0 ? <em>{tr('May fall')}</em> : null}
      <LifeBar life={f.before} ghost={f.after} max={Math.max(f.max, f.before)} side={team === 'ally' ? 0 : 1} />
    </div>
  );
  const strike = (f: typeof attacker) => (f.damage === null ? '–' : f.blows > 1 ? `${f.damage} ×${f.blows}` : f.damage);
  const percent = (v: number | null) => (v === null ? '–' : `${v}%`);
  const rows = [
    [tr('HP'), ...[attacker, defender].map((f) => (
      <>
        {f.before}
        <i>→</i>
        <b className={f.after < f.before ? 'down' : ''}>{f.after}</b>
      </>
    ))],
    [tr('Dmg'), strike(attacker), strike(defender)],
    [tr('Hit'), percent(attacker.hit), percent(defender.hit)],
    [tr('Crit'), percent(attacker.crit), percent(defender.crit)],
  ] as const;
  return (
    <div className="forecast" role="group" aria-label={tr('Combat forecast')}>
      {head(attacker, 'ally')}
      {head(defender, 'foe')}
      <table>
        <tbody>
          {rows.map(([label, mine, theirs]) => (
            <tr key={label}>
              <td>{mine}</td>
              <th scope="row">{label}</th>
              <td>{theirs}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        {forecast.strikesFirst ? tr('The target strikes first. ') : ''}
        {forecast.spread > 0 ? tr('Damage can vary by {n}.', { n: forecast.spread }) : ''}
      </p>
    </div>
  );
}

const KINDS = { king: 'King', unit: 'Unit', structure: 'Structure', item: 'Item' };

interface Spot {
  x: number;
  y: number;
  under?: boolean; // the bubble hangs below what it points at
}

/** A speech bubble pointing at what it is about. It goes after a moment, or at the next touch. */
function Tip({ text, about, at }: { text: string; about: unknown; at: () => Spot | null }) {
  const [spot, setSpot] = useState<Spot | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    setSpot(at());
    const gone = () => setSpot(null);
    const timer = setTimeout(gone, TIP_TIME);
    window.addEventListener('pointerdown', gone, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', gone, true);
    };
  }, [text, about]);
  // kept on the screen, its tail still on the spot
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !spot) return;
    const left = Math.max(8, Math.min(spot.x - el.offsetWidth / 2, window.innerWidth - el.offsetWidth - 8));
    el.style.left = `${left}px`;
    el.style.setProperty('--tail', `${spot.x - left}px`);
  }, [spot, text]);
  if (!spot) return null;
  return (
    <div ref={box} className={`tip-bubble ${spot.under ? 'under' : ''}`} style={{ top: spot.y }} role="status">
      {text}
    </div>
  );
}

function DuelHud() {
  const duel = useBattle((s) => s.duel)!;
  return (
    <div className="duel">
      {duel.map((d, i) => (
        <div key={i} className={`fighter side-${d.owner} ${i ? 'right' : 'left'}`} style={{ left: d.x, top: d.y, width: Math.max(120, d.w) }}>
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
