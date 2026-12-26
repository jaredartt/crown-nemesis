import { IconBook2, IconCards, IconHammer, IconPlayerPlayFilled, IconSettings } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { preloadIcons, loadImage } from '../scene/textures';
import { Stage } from '../scene/stage';
import { currentCtx, deckProblem, useApp } from '../store/app';
import { attachStage, startBattle } from '../store/battle';
import { Battle } from './Battle';
import { DeckBuilder } from './DeckBuilder';
import { STATUS_ICONS } from './icons';
import { Settings } from './Settings';
import { Workshop } from './Workshop';

export function App() {
  const screen = useApp((s) => s.screen);
  const settingsOpen = useApp((s) => s.settingsOpen);
  const host = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);

  const fancy = useApp((s) => s.fancy);
  useEffect(() => stage?.setFancy(fancy), [stage, fancy]);

  // on the menu, slide the diorama to the right of the title
  useEffect(() => {
    if (!stage || screen !== 'menu') return;
    const place = () => stage.setInsets({ top: 0, bottom: 0, left: window.innerWidth > 760 ? window.innerWidth * 0.34 : 0, right: 0 });
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [stage, screen]);

  useEffect(() => {
    let live = true;
    let created: Stage | undefined;
    (async () => {
      try {
        created = new Stage(host.current!);
      } catch {
        return setFailed('This game needs WebGL, and your browser could not start it.');
      }
      const ctx = currentCtx();
      created.ctx = ctx;
      attachStage(created);
      const art = [...new Set(Object.values(ctx.lib).map((c) => c.art.src))];
      // progress: 3D scenery counts for 40%, artwork for 55%, fonts and icons for the rest
      let model = 0;
      let images = 0;
      let rest = 0;
      const report = () => live && setProgress(model * 0.4 + (images / art.length) * 0.55 + rest);
      await Promise.all([
        created.load((k) => {
          model = k;
          report();
        }),
        ...art.map((src) =>
          loadImage(src).then(() => {
            images++;
            report();
          }),
        ),
        Promise.all([
          document.fonts.load('500 32px Cinzel'),
          document.fonts.load('400 16px Lexend'),
          preloadIcons(Object.keys(STATUS_ICONS)),
        ]).then(() => {
          rest = 0.05;
          report();
        }),
      ]).catch(() => live && setFailed('Something did not load. Reload the page to try again.'));
      if (!live) return;
      setStage(created);
      setProgress(1);
      setTimeout(() => live && useApp.getState().go('menu'), 350);
    })();
    return () => {
      live = false;
      created?.dispose();
    };
  }, []);

  return (
    <>
      <div ref={host} className={`stage on-${screen}`} />
      {screen === 'loading' && <Loading progress={progress} failed={failed} />}
      {screen === 'menu' && <Menu />}
      {screen === 'battle' && stage && <Battle stage={stage} />}
      {screen === 'decks' && <DeckBuilder />}
      {screen === 'workshop' && <Workshop />}
      {screen === 'howto' && <HowTo />}
      {settingsOpen && <Settings />}
    </>
  );
}

function Loading({ progress, failed }: { progress: number; failed: string | null }) {
  return (
    <div className="loading">
      <div className="emblem">
        <i />
        <i />
      </div>
      <h1>Crown Nemesis</h1>
      <div className="progress" role="progressbar" aria-valuenow={Math.round(progress * 100)}>
        <div style={{ width: `${progress * 100}%` }} />
      </div>
      <p>{failed ?? `${Math.round(progress * 100)}%`}</p>
    </div>
  );
}

function Menu() {
  const { go, decks, activeDeck, openSettings, difficulty, setDifficulty } = useApp();
  const deck = decks.find((d) => d.id === activeDeck) ?? decks[0];
  const problem = deckProblem(currentCtx(), deck);
  return (
    <div className="menu">
      <div className="title">
        <h1>
          Crown <span>Nemesis</span>
        </h1>
        <p>Fell the other king.</p>
      </div>
      <nav>
        <button className="btn primary big" onClick={() => (problem ? go('decks') : startBattle())}>
          <IconPlayerPlayFilled /> Play
        </button>
        <div className="levels" role="radiogroup" aria-label="Difficulty">
          {(['easy', 'normal', 'hard'] as const).map((level) => (
            <button key={level} role="radio" aria-checked={difficulty === level} className={`pill ${difficulty === level ? 'on' : ''}`} onClick={() => setDifficulty(level)}>
              {level}
            </button>
          ))}
        </div>
        <button className="btn big" onClick={() => go('decks')}>
          <IconCards /> Decks
        </button>
        <button className="btn big" onClick={() => go('workshop')}>
          <IconHammer /> Workshop
        </button>
        <button className="btn big" onClick={() => go('howto')}>
          <IconBook2 /> How to play
        </button>
        <button className="btn big" onClick={() => openSettings(true)}>
          <IconSettings /> Settings
        </button>
        <small>{problem ? `${deck.name}: ${problem}` : `Playing with ${deck.name}`}</small>
      </nav>
    </div>
  );
}

function HowTo() {
  const { go, rules } = useApp();
  const sections: [string, string[]][] = [
    ['The goal', ['Defeat the enemy king or queen. That is the only way to win.']],
    [
      'Your turn',
      [
        `You gain ${rules.coinsPerTurn} coins, and your hand refills to ${rules.handSize}. Coins you do not spend are kept.`,
        'Drag a card onto the board, or click it and then the tile. Units and structures go next to one of yours, and most wait a turn before acting.',
        'Items can be used on any valid target, then go back into your deck.',
        'Each unit may move, then attack, use its ability, protect an ally next to it (that ally takes half damage until your next turn) or wait.',
        `You may swap ${rules.cyclesPerTurn === 1 ? 'one card' : `${rules.cyclesPerTurn} cards`} from your hand for a new draw each turn.`,
        'Who goes first is random. Your turn ends by itself when there is nothing left to do.',
      ],
    ],
    [
      'Fighting',
      [
        'An attack deals full strength.',
        'If the target can reach back, it counters with half its strength, rounded up.',
        'Tap an enemy to see the forecast before you commit.',
      ],
    ],
    ['Statuses', rules.statuses.map((s) => `${s.name}: ${statusLine(s)}`)],
    [
      'Cards return',
      ['Defeated cards and used items go back into your deck. A card that just returned is very unlikely to come up again soon, and its chance grows with every card you play.'],
    ],
    ['Controls', ['Right-click or Esc steps back. E ends your turn.', 'Click while a fight plays to speed it up.', 'You have one minute for each turn. A bar appears for the last 15 seconds.']],
  ];
  return (
    <div className="page howto">
      <header>
        <button className="btn ghost small" onClick={() => go('menu')}>
          ← Menu
        </button>
        <h2>How to play</h2>
      </header>
      <div className="howto-grid">
        {sections.map(([title, lines]) => (
          <section key={title} className="block">
            <h3>{title}</h3>
            <div>
              {lines.map((l) => (
                <p key={l}>{l}</p>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function statusLine(s: ReturnType<typeof currentCtx>['rules']['statuses'][number]) {
  const parts: string[] = [];
  if (s.turnStartDamage) parts.push(`loses ${s.turnStartDamage} life at the start of its turn`);
  if (s.strikeSelfDamage) parts.push(`loses ${s.strikeSelfDamage} life each time it strikes`);
  if (s.bonusDamageTaken) parts.push(`takes ${s.bonusDamageTaken} more from attacks and abilities`);
  if (s.damageTakenMultiplier !== 1) parts.push(`takes ${Math.round(s.damageTakenMultiplier * 100)}% damage`);
  if (s.blocksAction) parts.push('cannot act or counter');
  return `${parts.join(', ') || 'no effect by itself'}.`;
}
