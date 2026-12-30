import { useEffect } from 'react';
import { tr } from '../lang';
import { PAD_ACTIONS, PAD_BUTTONS, PAD_DEFAULTS, usePad, type PadAction } from '../input/gamepad';

const NAMES: Record<PadAction, string> = {
  accept: 'Press (cards: pick up, put down)',
  cancel: 'Cancel / back',
  prev: 'Previous tab',
  next: 'Next tab',
  end: 'End turn',
  swap: 'Swap',
  pause: 'Pause',
  zoomOut: 'Zoom out',
  zoomIn: 'Zoom in',
};

/** Settings → Controller: what each button does, and how fast the pointer goes. */
export function PadSettings() {
  const { map, speed, name, waiting } = usePad();
  useEffect(() => () => usePad.setState({ waiting: null }), []);
  return (
    <div className="pad-settings">
      <p className="fine">{name ? tr('Controller connected.') : tr('Connect a controller (cable or Bluetooth) and press any of its buttons.')}</p>
      <p className="fine">{tr('Left stick: move the pointer freely. D-pad: jump between buttons and squares. Right stick: scroll.')}</p>
      {PAD_ACTIONS.map((action) => (
        <div className="pad-row" key={action}>
          <span>{tr(NAMES[action])}</span>
          <button type="button" className={waiting === action ? 'on' : ''} disabled={!name} onClick={() => setTimeout(() => usePad.setState({ waiting: action }), 50)}>
            {waiting === action ? tr('Press a button…') : (PAD_BUTTONS[map[action]] ?? map[action])}
          </button>
        </div>
      ))}
      <label>
        <span>{tr('Pointer speed')}</span>
        <input type="range" min={50} max={200} step={10} style={{ ['--v' as string]: (speed - 0.5) / 1.5 }} value={Math.round(speed * 100)} onChange={(e) => usePad.setState({ speed: +e.target.value / 100 })} />
        <b>{Math.round(speed * 100)}</b>
      </label>
      <button type="button" className="btn small ghost" onClick={() => usePad.setState({ map: PAD_DEFAULTS, speed: 1 })}>
        {tr('Default buttons')}
      </button>
    </div>
  );
}
