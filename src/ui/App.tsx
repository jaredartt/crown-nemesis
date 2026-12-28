import { useEffect, useRef, useState } from 'react';
import { preloadIcons, loadImage } from '../scene/textures';
import { Stage } from '../scene/stage';
import { currentCtx, useApp } from '../store/app';
import { attachStage, startTutorial } from '../store/battle';
import { connect, finishSignIn, hasSession } from '../net/client';
import { takeReturn } from '../net/oauth';
import { Account } from './Account';
import { AvatarPicker } from './Avatar';
import { Battle } from './Battle';
import { DeckBuilder } from './DeckBuilder';
import { STATUS_ICONS } from './icons';
import { Menu } from './Menu';
import { Notices } from './Notices';
import { Season } from './Season';
import { Shop } from './Shop';
import { Social } from './Social';
import { Ranked } from './Ranked';
import { Settings } from './Settings';
import { Update } from './Update';
import { Watch } from './Watch';
import { Workshop } from './Workshop';

export function App() {
  const screen = useApp((s) => s.screen);
  const { settingsOpen, tutorialOpen, accountOpen, avatarOpen } = useApp();
  const host = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);

  const fancy = useApp((s) => s.fancy);
  useEffect(() => stage?.setFancy(fancy), [stage, fancy]);
  const halfRate = useApp((s) => s.halfRate);
  useEffect(() => {
    if (stage) stage.frameCap = halfRate ? 30 : 0;
  }, [stage, halfRate]);

  // the board behind the menus is the one matches are played on
  const boardWidth = useApp((s) => s.config.width);
  const boardHeight = useApp((s) => s.config.height);
  useEffect(() => {
    if (stage && useApp.getState().screen !== 'battle') stage.setBoard(boardWidth, boardHeight);
  }, [stage, boardWidth, boardHeight]);

  // the admin chooses the island's look; it never changes under a match in progress
  const map = useApp((s) => s.config.map);
  useEffect(() => {
    if (screen !== 'battle') stage?.setMap(map);
  }, [stage, map, screen]);

  // asked for from the settings: it starts as soon as the menu is clear
  const openTutorial = useApp((s) => s.openTutorial);
  useEffect(() => {
    if (!tutorialOpen || !stage || screen !== 'menu' || accountOpen) return;
    openTutorial(false);
    startTutorial();
  }, [tutorialOpen, stage, screen, accountOpen, openTutorial]);

  // while you wait for a match the island is filmed behind the screen
  const showcase = screen === 'ranked' || screen === 'informal';
  useEffect(() => stage?.setTour(showcase), [stage, showcase]);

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
      setTimeout(() => {
        if (!live) return;
        const back = takeReturn(); // sent back by Google or Discord
        const { player, welcomed } = useApp.getState();
        // someone new goes straight into the tutorial; the account comes after it
        if (!back && !player && !welcomed && !hasSession()) return startTutorial();
        useApp.getState().go(back ? 'ranked' : 'menu');
        if (back) void finishSignIn(back);
        else if (hasSession()) connect(); // a match left running is picked up again
      }, 350);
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
      {screen === 'shop' && <Shop />}
      {screen === 'season' && <Season />}
      {screen === 'watch' && <Watch />}
      {screen === 'ranked' && <Ranked />}
      {screen === 'informal' && <Ranked casual />}
      {screen === 'social' && <Social />}
      {settingsOpen && <Settings />}
      {screen === 'menu' && accountOpen && <Account />}
      {avatarOpen && <AvatarPicker />}
      <Notices />
      <Update />
    </>
  );
}

function Loading({ progress, failed }: { progress: number; failed: string | null }) {
  const percent = Math.round(Math.min(1, progress) * 100);
  return (
    <div className="loading">
      <div className="emblem">
        <i />
        <i />
      </div>
      <h1>Crown Nemesis</h1>
      <div className="progress" role="progressbar" aria-valuenow={percent}>
        <div style={{ width: `${percent}%` }} />
      </div>
      <p>{failed ?? `${percent}%`}</p>
    </div>
  );
}
