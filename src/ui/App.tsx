import { useEffect, useRef, useState } from 'react';
import { boot } from '../boot';
import { preloadIcons, loadImage } from '../scene/textures';
import { Stage } from '../scene/stage';
import { currentCtx, useApp } from '../store/app';
import { attachStage, endTurn, openMatch, pause, pressSwap, startTutorial, useBattle } from '../store/battle';
import { startGamepad } from '../input/gamepad';
import { connect, finishSignIn, hasSession } from '../net/client';
import { arrivedBy } from '../net/arrival';
import { takeReturn } from '../net/oauth';
import { Account } from './Account';
import { PlayerWindow } from './PlayerWindow';
import { AvatarPicker } from './Avatar';
import { Battle } from './Battle';
import { DeckBuilder } from './DeckBuilder';
import { STATUS_ICONS } from './icons';
import { Menu } from './Menu';
import { Leaderboard } from './Leaderboard';
import { MusicToast } from './Music';
import { Notices } from './Notices';
import { Season } from './Season';
import { Shop } from './Shop';
import { Social } from './Social';
import { Ranked } from './Ranked';
import { Settings } from './Settings';
import { Update } from './Update';
import { Watch } from './Watch';
import { Workshop } from './Workshop';
import { tr, useLang } from '../lang';

export function App() {
  const screen = useApp((s) => s.screen);
  useLang((s) => s.lang); // a change of language redraws everything
  const { settingsOpen, tutorialOpen, accountOpen, avatarOpen } = useApp();
  const host = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);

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
        return boot.fail(tr('This game needs WebGL, and your browser could not start it.'));
      }
      const ctx = currentCtx();
      created.ctx = ctx;
      attachStage(created);
      const art = [...new Set(Object.values(ctx.lib).map((c) => c.art.src))];
      // progress: 3D scenery counts for 40%, artwork for 55%, fonts and icons for the rest
      let model = 0;
      let images = 0;
      let rest = 0;
      let failed = false;
      const report = () => live && boot.progress(model * 0.4 + (images / art.length) * 0.55 + rest);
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
      ]).catch(() => {
        failed = true;
        if (live) boot.fail(tr('Something did not load. Reload the page to try again.'));
      });
      if (!live || failed) return;
      setStage(created);
      void boot.done().then(async () => {
        if (!live) return;
        created!.morning(); // the loading screen used none of the day
        const back = takeReturn(); // sent back by Google or Discord
        const match = arrivedBy(); // opened from a match link
        const { player, welcomed } = useApp.getState();
        // someone new goes straight into the tutorial; the account comes after it
        if (!back && !match && !player && !welcomed && !hasSession()) return startTutorial();
        useApp.getState().go(back && !match ? 'ranked' : 'menu');
        if (back) await finishSignIn(back);
        else if (hasSession()) connect(); // a match left running is picked up again
        if (match) await openMatch(match);
      });
    })();
    return () => {
      live = false;
      created?.dispose();
    };
  }, []);

  // a controller, if there is one
  useEffect(() => {
    if (!stage) return;
    const inBattle = () => useApp.getState().screen === 'battle';
    return startGamepad({
      tiles: () => (inBattle() ? stage.tileRects() : []),
      inBattle,
      endTurn,
      swap: pressSwap,
      pause: () => pause(!useBattle.getState().paused),
    });
  }, [stage]);

  return (
    <>
      <div ref={host} className={`stage on-${screen}`} />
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
      {screen === 'leaderboard' && <Leaderboard />}
      {settingsOpen && <Settings />}
      {screen !== 'battle' && screen !== 'loading' && accountOpen && <Account />}
      <PlayerWindow />
      {avatarOpen && <AvatarPicker />}
      <MusicToast />
      <Notices />
      <Update />
    </>
  );
}
