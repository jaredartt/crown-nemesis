/** The front door. The line under the title says what the thing under your pointer does. */
import {
  IconArrowLeft, IconAward, IconBrandDiscord, IconBuildingStore, IconCards, IconEye, IconHammer, IconMusic, IconPlayerPlayFilled, IconRobot, IconSettings, IconSwords, IconTrophy, IconUsers,
} from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { VERSION } from '../data/changelog';
import type { Difficulty } from '../engine/ai';
import { useNet } from '../net/client';
import { online } from '../net/config';
import { current, levelOf } from '../net/season';
import { DISCORD_INVITE } from '../net/oauth';
import { currentCtx, deckProblem, isAdmin, useApp } from '../store/app';
import { startBattle } from '../store/battle';
import { Avatar } from './Avatar';
import { Mark } from './Mark';
import { announce } from '../store/music';

type Panel = 'root' | 'play' | 'bots';

const LEVELS: [Difficulty, string][] = [
  ['easy', 'The bot plays loosely and misses chances.'],
  ['normal', 'A fair fight.'],
  ['hard', 'The bot weighs your answer before it moves.'],
];

const INTRO: Record<Panel, string> = { root: '', play: 'Who do you want to face?', bots: 'How hard should the bot be?' };

export function Menu() {
  const { go, decks, activeDeck, openSettings, openAccount, difficulty, setDifficulty, player, avatar } = useApp();
  const [panel, setPanel] = useState<Panel>('root');
  const [hint, setHint] = useState('');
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
    onPointerEnter: () => setHint(text),
    onPointerLeave: () => setHint(''),
    onFocus: () => setHint(text),
    onBlur: () => setHint(''),
  });
  const versusBot = (level: Difficulty) => {
    setDifficulty(level);
    if (problem) go('decks');
    else startBattle();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { settingsOpen, tutorialOpen } = useApp.getState();
      if (e.key === 'Escape' && !settingsOpen && !tutorialOpen) setPanel((p) => (p === 'bots' ? 'play' : 'root'));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="menu">
      <div className="title">
        <div className="brand">
          <div className="name">
            <Mark className="crest-mark" />
            <h1>
              Crown <span>Nemesis</span>
            </h1>
          </div>
          <button className="version" onClick={() => openSettings(true, 'updates')} aria-label={`Version ${VERSION}: see what changed`}>
            v{VERSION}
          </button>
        </div>
        <p aria-live="polite">{hint || INTRO[panel]}</p>
      </div>
      <nav key={panel}>
        {panel === 'root' && (
          <>
            <button className="btn primary big" onClick={() => open('play')} {...tip('Face another player or a bot.')}>
              <IconPlayerPlayFilled /> Play
            </button>
            <button className="btn big" onClick={() => go('decks')} {...tip('Choose your king and the cards you bring.')}>
              <IconCards /> Decks
            </button>
            <button className="btn big" onClick={() => go('shop')} {...tip('New looks for your cards and board.')}>
              <IconBuildingStore /> Shop
            </button>
            <button className="btn big" onClick={() => go('social')} {...tip('Friends, challenges and past matches.')}>
              <IconUsers /> Social {waiting > 0 && <i className="count">{waiting}</i>}
            </button>
            <button className="btn big" onClick={() => go('watch')} {...tip('Follow matches being played right now.')}>
              <IconEye /> Watch
            </button>
            <div className="tiles">
              <button className="btn big" onClick={() => openSettings(true)} aria-label="Settings" {...tip('Settings: sound, graphics and the tutorial.')}>
                <IconSettings />
              </button>
              <button className="btn big" onClick={announce} aria-label="Music" {...tip('Music: see what is playing and pick another song.')}>
                <IconMusic />
              </button>
              <button className="btn big" onClick={() => go('season')} aria-label="Season pass" {...tip('Season pass: your level and Crowns.')}>
                <IconAward />
              </button>
              {DISCORD_INVITE && (
                <a className="btn big" href={DISCORD_INVITE} target="_blank" rel="noopener noreferrer" aria-label="Discord" {...tip('Join the Crown Nemesis Discord server.')}>
                  <IconBrandDiscord />
                </a>
              )}
              {isAdmin(player) && (
                <button className="btn big" onClick={() => go('workshop')} aria-label="Workshop" {...tip('Workshop: edit cards, abilities and rules.')}>
                  <IconHammer />
                </button>
              )}
            </div>
          </>
        )}
        {panel === 'play' && (
          <>
            <button
              className={`btn primary big ${online ? '' : 'soon'}`}
              onClick={() => (online ? go('ranked') : setHint('Playing against other people is opening soon.'))}
              {...tip(online ? 'Play another person and climb the ladder.' : 'Playing against other people is opening soon.')}
            >
              <IconTrophy /> Ranked {!online && <em>Soon</em>}
            </button>
            {online && (
              <button className="btn big" onClick={() => go('informal')} {...tip('Play another person. Your MMR stays as it is.')}>
                <IconSwords /> Informal
              </button>
            )}
            <button className="btn big" onClick={() => open('bots')} {...tip('Practice against the computer.')}>
              <IconRobot /> Vs bots
            </button>
            <button className="btn big ghost" onClick={() => open('root')}>
              <IconArrowLeft /> Back
            </button>
          </>
        )}
        {panel === 'bots' && (
          <>
            {LEVELS.map(([level, text], i) => (
              <button key={level} className={`btn big level ${difficulty === level ? 'primary' : ''}`} onClick={() => versusBot(level)} {...tip(text)}>
                <span className="pips" aria-hidden>
                  {[0, 1, 2].map((n) => (
                    <i key={n} className={n <= i ? 'on' : ''} />
                  ))}
                </span>
                {level}
              </button>
            ))}
            <button className="btn big ghost" onClick={() => open('play')}>
              <IconArrowLeft /> Back
            </button>
          </>
        )}
        {player ? (
          <button className="profile" onClick={() => openAccount(true)} aria-label="Your profile" {...tip('Your name and profile picture.')}>
            {picture && <Avatar card={picture} />}
            <span>
              <b>{player}</b>
              {purse && (
                <small>
                  Level {levelOf(purse.xp)} · {purse.crowns} {purse.crowns === 1 ? 'Crown' : 'Crowns'}
                </small>
              )}
              <small>{problem ? `${deck.name}: ${problem}` : `Playing with ${deck.name}`}</small>
            </span>
          </button>
        ) : (
          <small>Playing with {deck.name}</small>
        )}
      </nav>
    </div>
  );
}
