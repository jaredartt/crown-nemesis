/** The controls of a recorded match: play, pause, a turn back or forward, or drag to any turn. */
import { IconPlayerPauseFilled, IconPlayerPlayFilled, IconPlayerSkipBackFilled, IconPlayerSkipForwardFilled } from '@tabler/icons-react';
import { turnStops } from '../net/social';
import { seekReplay, speedReplay, stepReplay, toggleReplay, useBattle } from '../store/battle';
import { tr } from '../lang';

export function ReplayBar() {
  const replay = useBattle((s) => s.replay)!;
  const state = useBattle((s) => s.state)!;
  const stops = turnStops(replay.data);
  const total = replay.data.turns;
  // which stop we are at or past
  const here = stops.reduce((n, s, i) => (s <= replay.at ? i : n), 0);
  const done = replay.at >= replay.data.frames.length;
  const label = done ? (replay.data.winner === null ? tr('Draw') : tr('{name} won', { name: replay.data.names[replay.data.winner] })) : state.turn < 1 ? tr('Kings') : tr('Turn {n} / {total}', { n: state.turn, total });

  return (
    <div className="replay-bar">
      <div className="timeline">
        <input
          type="range"
          min={0}
          max={stops.length - 1}
          value={here}
          onChange={(e) => seekReplay(stops[Number(e.target.value)])}
          aria-label={tr('Turn')}
          aria-valuetext={label}
          style={{ ['--done' as string]: `${(here / Math.max(1, stops.length - 1)) * 100}%` }}
        />
        <b>{label}</b>
      </div>
      <div className="commands">
        <button className="btn ghost small" onClick={() => stepReplay(-1)} disabled={replay.at === 0} aria-label={tr('Previous turn')}>
          <IconPlayerSkipBackFilled />
        </button>
        <button className="btn primary" onClick={toggleReplay}>
          {replay.playing ? <IconPlayerPauseFilled /> : <IconPlayerPlayFilled />} {replay.playing ? tr('Pause') : done ? tr('Again') : tr('Play')}
        </button>
        <button className="btn ghost small" onClick={() => stepReplay(1)} disabled={done} aria-label={tr('Next turn')}>
          <IconPlayerSkipForwardFilled />
        </button>
        <button className="btn ghost small speed" onClick={speedReplay} aria-label={`Speed ${replay.speed} times`}>
          {replay.speed}×
        </button>
      </div>
    </div>
  );
}
