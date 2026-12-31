/** The front door. The line above the buttons says what the thing under your pointer does. */
import {
  IconArrowLeft, IconAward, IconBrandDiscord, IconBuildingStore, IconCards, IconCrownFilled, IconEye, IconHammer, IconPlayerPlayFilled, IconPower, IconRobot, IconSettings, IconSwords, IconTrophy, IconTrophyFilled, IconUsers,
} from '@tabler/icons-react';
import { useEffect, useState, type ReactNode, useRef, type PointerEvent } from 'react';
import { VERSION } from '../data/changelog';
import type { Difficulty } from '../engine/ai';
import { useNet } from '../net/client';
import { online } from '../net/config';
import { MAX_LEVEL } from '../net/settings';
import { current, levelOf, XP_PER_LEVEL } from '../net/season';
import { DISCORD_INVITE } from '../net/oauth';
import { currentCtx, deckProblem, isAdmin, useApp } from '../store/app';
import { startBattle } from '../store/battle';
import { Avatar } from './Avatar';
import { Art } from './CardFace';
import { Mark } from './Mark';
import { Quit } from './Quit';
import { tr, heard } from '../lang';
import { onFinger } from '../input/finger';

type Panel = 'root' | 'play' | 'bots';
const FACE_RATIO = 15 / 4; // the shape of the drawing at the right end of a front button (ui.css has the same)

const LEVELS: [Difficulty, string][] = [
  ['easy', 'The bot plays loosely and misses chances.'],
  ['normal', 'A fair fight.'],
  ['hard', 'The bot weighs your answer before it moves.'],
];

/** Whose drawing fills each of the front buttons. */
const FACES = { play: 'mako', decks: 'eva', shop: 'umiro', social: 'anna-unno', watch: 'wuzu' } as const;

/** Hovering pushes a button aside: a rhomboid of this colour grows where it was. */
const PUSH_MS = 550; // as long as --glide in ui.css

function Push({ colour, className = '', children }: { colour: string; className?: string; children: ReactNode }) {
  // pushed by hand, not by :hover, so that a quick pass of the pointer still plays the whole push before it goes back
  const [out, setOut] = useState(false);
  const since = useRef(0);
  const back = useRef<number>(undefined);
  useEffect(() => () => clearTimeout(back.current), []);
  const enter = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return; // under a finger a button does not move
    clearTimeout(back.current);
    if (!out) since.current = performance.now();
    setOut(true);
  };
  const leave = () => {
    back.current = window.setTimeout(() => setOut(false), Math.max(0, since.current + PUSH_MS - performance.now()));
  };
  return (
    // the rhomboid is part of the button: a click on it counts
    <span className={`push ${colour} ${className} ${out ? 'out' : ''}`} onPointerEnter={enter} onPointerLeave={leave} onClick={(e) => e.target === e.currentTarget && e.currentTarget.querySelector<HTMLElement>('button, a')?.click()}>
      {children}
    </span>
  );
}

const INTRO: Record<Panel, string> = { root: '', play: '', bots: 'How hard should the bot be?' };

export function Menu() {
  const { go, fixDeck, decks, activeDeck, openSettings, openAccount, difficulty, setDifficulty, player, avatar } = useApp();
  const [panel, setPanel] = useState<Panel>('root');
  const [hint, setHint] = useState('');
  // the phrase on show: kept after the pointer leaves, so that it can fade away; `turn` starts a new one from nothing
  const [said, setSaid] = useState({ text: '', turn: 0 });
  const phrase = hint || tr(INTRO[panel]);
  if (phrase && phrase !== said.text) setSaid({ text: phrase, turn: said.turn + 1 });
  const [quitting, setQuitting] = useState(false);
  const deck = decks.find((d) => d.id === activeDeck) ?? decks[0];
  const ctx = currentCtx();
  const problem = deckProblem(ctx, deck);
  const picture = ctx.lib[avatar] ?? ctx.lib[deck.kingId];
  const me = useNet((s) => s.me);
  // somebody is waiting on an answer from you
  const waiting = useNet((s) => (s.social ? s.social.incoming.length + s.social.challenges.length : 0));
  const purse = me ? current(me.purse, Date.now()) : null;

  const open = (next: Panel) => {
    setHint('');
    setPanel(next);
  };
  const tip = (text: string) => ({
    'data-hint': text,
    onPointerEnter: (e: React.PointerEvent) => e.pointerType !== 'touch' && setHint(text),
    onPointerLeave: (e: React.PointerEvent) => e.pointerType !== 'touch' && setHint(''),
    onFocus: () => setHint(text),
    onBlur: () => setHint(''),
  });
  const versusBot = (level: Difficulty) => {
    setDifficulty(level);
    if (problem) fixDeck();
    else startBattle();
  };

  // a finger's phrase follows it from button to button (the rhomboid beside one counts as the button)
  useEffect(() => onFinger((el) => setHint(el?.closest('.menu .push')?.querySelector<HTMLElement>('[data-hint]')?.dataset.hint ?? '')), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { settingsOpen, tutorialOpen } = useApp.getState();
      if (e.key === 'Escape' && !settingsOpen && !tutorialOpen) setPanel((p) => (p === 'bots' ? 'play' : 'root'));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /** A front button: a drawing clipped into its right end. */
  const front = (key: keyof typeof FACES, icon: ReactNode, label: ReactNode, onClick: () => void, hintText: string) => {
    const face = ctx.lib[FACES[key]];
    return (
      <Push colour={{ play: 'red', decks: 'green', shop: 'purple', social: 'blue', watch: 'yellow' }[key]}>
        <button className="btn big toned" data-pad-start={key === 'play' || undefined} onClick={onClick} {...tip(hintText)}>
          {face && <Art card={face} crop={{ ...face.art.token, zoom: 1 }} ratio={FACE_RATIO} className="face-in" />}
          {icon} {label}
        </button>
      </Push>
    );
  };
  const xp = purse?.xp ?? 0;
  const level = levelOf(xp);
  const into = level >= MAX_LEVEL ? XP_PER_LEVEL : xp % XP_PER_LEVEL;

  return (
    <>
    <div className="menu">
      <div className="title">
        {/* the same logo as the loading screen's: index.html has its looks */}
        <div className="lockup">
          <Mark className="crest-mark" />
          <h1>
            <span>Crown</span>
            <span>
              Nemesis
              <span className="after">
                <button className="version" onClick={() => openSettings(true, 'updates')} aria-label={`Version ${VERSION}: see what changed`}>
                  v{VERSION}
                </button>
              </span>
            </span>
          </h1>
        </div>
      </div>
      <div className="front">
        <p className={`tip ${phrase ? 'on' : ''}`} aria-live="polite">
          <span key={said.turn}>{said.text}</span>
        </p>
        <nav key={panel}>
        {panel === 'root' && (
          <>
            {front('play', <IconPlayerPlayFilled />, tr('Play'), () => open('play'), tr('Fight for your kingdom.'))}
            {front('decks', <IconCards />, tr('Kingdoms'), () => go('decks'), tr('Build your kingdom.'))}
            {front('shop', <IconBuildingStore />, tr('Shop'), () => go('shop'), tr('Buy cards, cosmetics, and more.'))}
            {front('social', <IconUsers />, <>{tr('Social')}{' '}{waiting > 0 && <i className="count">{waiting}</i>}</>, () => go('social'), tr('Add friends and challenge them.'))}
            {front('watch', <IconEye />, tr('Watch'), () => go('watch'), tr('Watch players fight for glory.'))}
            <Push colour="white" className="half">
              <button className="btn big quit" onClick={() => setQuitting(true)} {...tip(tr('It closes the tab.'))}>
                <IconPower />{' '}{tr('Quit game')}
              </button>
            </Push>
          </>
        )}
        {panel === 'play' && (
          <>
            <Push colour="red">
              <button
                className={`btn big ${online ? '' : 'soon'}`}
                onClick={() => (online ? go('ranked') : setHint(tr('Playing against other people is opening soon.')))}
                {...tip(online ? tr('Play another person and climb the ladder.') : tr('Playing against other people is opening soon.'))}
              >
                <IconTrophy />{' '}{tr('Ranked')}{' '}{!online && <em>{tr('Soon')}</em>}
              </button>
            </Push>
            {online && (
              <Push colour="blue">
                <button className="btn big" onClick={() => go('informal')} {...tip(tr('Play another person. Your MMR stays as it is.'))}>
                  <IconSwords />{' '}{tr('Informal')}
                </button>
              </Push>
            )}
            <Push colour="green">
              <button className="btn big" onClick={() => open('bots')} {...tip(tr('Practice against the computer.'))}>
                <IconRobot />{' '}{tr('Vs bots')}
              </button>
            </Push>
            <Push colour="gray" className="back">
              <button data-pad-back className="btn big ghost" onClick={() => open('root')} {...tip(tr('Back to the main menu.'))}>
                <IconArrowLeft />{' '}{tr('Back')}
              </button>
            </Push>
          </>
        )}
        {panel === 'bots' && (
          <>
            {LEVELS.map(([level, text], i) => (
              <Push colour="green" key={level}>
                <button className={`btn big level ${difficulty === level ? 'primary' : ''}`} onClick={() => versusBot(level)} {...tip(tr(text))}>
                  <span className="pips" aria-hidden>
                    {[0, 1, 2].map((n) => (
                      <i key={n} className={n <= i ? 'on' : ''} />
                    ))}
                  </span>
                  {tr(level)}
                </button>
              </Push>
            ))}
            <Push colour="gray" className="back">
              <button data-pad-back className="btn big ghost" onClick={() => open('play')} {...tip(tr('Back to choosing who to face.'))}>
                <IconArrowLeft />{' '}{tr('Back')}
              </button>
            </Push>
          </>
        )}
        </nav>
      </div>

      <Push colour="blue" className="me-push">
        <button className="me-card" onClick={() => openAccount(true)} aria-label={tr('Your profile')} {...tip(tr('Modify your profile and see your stats.'))}>
          {picture && <Avatar card={picture} />}
          {purse && (
            <span className="crowns" aria-label={`${purse.crowns} Crowns`}>
              <IconCrownFilled /> {purse.crowns}
            </span>
          )}
          <span>
            <b>{player || tr('Sign in')}</b>
            <small className="deck">{problem ? `${heard(deck.name)}: ${heard(problem)}` : heard(deck.name)}</small>
            <span className="xp" role="progressbar" aria-valuenow={into} aria-valuemax={XP_PER_LEVEL} aria-label={tr('Experience')}>
              <i className={into > 0 ? 'lit' : ''} style={{ width: `${(into / XP_PER_LEVEL) * 100}%` }} />
            </span>
            <small className="lv">
              <span>{tr('Level')}{' '}{level}</span>
              <span className="of">{level >= MAX_LEVEL ? tr('Top level') : `${into} / ${XP_PER_LEVEL} XP`}</span>
            </small>
          </span>
        </button>
      </Push>

      <div className="corner">
        <Push colour="purple">
          <button className="btn big ghost" onClick={() => go('season')} aria-label={tr('Season pass')} {...tip(tr('Season pass: your level and Crowns.'))}>
            <IconAward />
          </button>
        </Push>
        <Push colour="purple">
          <button className="btn big ghost" onClick={() => go('leaderboard')} aria-label={tr('Leaderboard')} {...tip(tr('Leaderboard: see where everyone stands.'))}>
            <IconTrophyFilled />
          </button>
        </Push>
        <Push colour="purple">
          <button className="btn big ghost" onClick={() => openSettings(true)} aria-label={tr('Settings')} {...tip(tr('Settings: sound, graphics and the tutorial.'))}>
            <IconSettings />
          </button>
        </Push>
        {DISCORD_INVITE && (
          <Push colour="purple">
            <a className="btn big ghost" href={DISCORD_INVITE} target="_blank" rel="noopener noreferrer" aria-label={tr('Discord')} {...tip(tr('Join the Crown Nemesis Discord server.'))}>
              <IconBrandDiscord />
            </a>
          </Push>
        )}
        {(me ? me.admin : isAdmin(player)) && (
          <Push colour="purple">
            <button className="btn big ghost" onClick={() => go('workshop')} aria-label={tr('Workbench')} {...tip(tr('Workbench: edit cards, abilities and rules.'))}>
              <IconHammer />
            </button>
          </Push>
        )}
      </div>
    </div>
    {quitting && <Quit onStay={() => setQuitting(false)} />}
    </>
  );
}
