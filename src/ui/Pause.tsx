/** The pause button's menu: everything that is not a move in the match. */
import { IconArrowBackUp, IconFlag, IconHeartHandshake, IconMessage, IconPlayerPlay, IconSettings } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useApp } from '../store/app';
import { canDraw, forfeit, leaveBattle, offerDraw, pause, useBattle } from '../store/battle';
import { openChat, useUnread } from './Chat';
import { Copy } from './Copy';
import { tr } from '../lang';

export function PauseMenu() {
  const { online, coach, replay, offer, shown } = useBattle();
  const openSettings = useApp((s) => s.openSettings);
  const unread = useUnread();
  const [sure, setSure] = useState(false); // forfeiting takes a second press
  const watching = !!replay || online?.side === null;
  const over = shown?.phase === 'over';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || useApp.getState().settingsOpen) return;
      e.stopImmediatePropagation();
      pause(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <div className="pause-window" onPointerDown={(e) => e.target === e.currentTarget && pause(false)}>
      <div role="dialog" aria-label={tr('Match menu')}>
        <button className="btn primary" onClick={() => pause(false)}>
          <IconPlayerPlay />{' '}{tr('Resume')}
        </button>
        <button className="btn" onClick={() => openSettings(true)}>
          <IconSettings />{' '}{tr('Settings')}
        </button>
        {online && !replay && (
          <button
            className="btn"
            onClick={() => {
              openChat();
              pause(false);
            }}
          >
            <IconMessage />{' '}{tr('Chat')}{' '}{unread && <i className="unread" />}
          </button>
        )}
        {online && <Copy className="btn" text={online.match} />}
        {!watching && !coach && !over && (
          <button className="btn" disabled={!canDraw()} onClick={offerDraw}>
            <IconHeartHandshake /> {offer === 'mine' ? tr('Draw offered') : tr('Offer draw')}
          </button>
        )}
        {watching || over ? (
          <button className="btn ghost" onClick={leaveBattle}>
            <IconArrowBackUp />{' '}{tr('Leave')}
          </button>
        ) : (
          <button className={`btn ghost forfeit ${sure ? 'sure' : ''}`} onClick={() => (coach ? leaveBattle() : sure ? forfeit() : setSure(true))} onBlur={() => setSure(false)}>
            <IconFlag /> {coach ? tr('Skip tutorial') : sure ? tr('Sure? Forfeit') : tr('Forfeit')}
          </button>
        )}
      </div>
    </div>
  );
}
