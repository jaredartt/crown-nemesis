/** Choosing a battle effect: the whole library as moving pictures, with the one in hand playing live. */
import { IconCheck, IconX } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FX, FX_GROUPS, NONE, STRIP_FRAMES, resolveFx, strip, stripSeconds, type FxInfo } from '../data/fx';
import { loadFx, loadRuntime, speedOf } from '../scene/vfx';
import { tr } from '../lang';

/** A small picture of an effect playing over and over. Only the ones on screen are loaded. */
function Moving({ info }: { info: FxInfo }) {
  const box = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting), { rootMargin: '80px' });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return (
    <i
      ref={box}
      className="fx-anim"
      style={seen ? { backgroundImage: `url(${strip(info.id)})`, backgroundSize: `${STRIP_FRAMES * 100}% 100%`, animation: `fx-strip ${stripSeconds(info)}s steps(${STRIP_FRAMES}, jump-none) infinite` } : undefined}
    />
  );
}

/** One effect playing over and over, seen from about where the board camera stands. */
function Preview({ info, light }: { info?: FxInfo; light: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const shown = useRef(info);
  const paper = useRef(light);
  shown.current = info;
  paper.current = light;

  useEffect(() => {
    let frame = 0;
    let over = false;
    let context: effekseer.EffekseerContext | undefined;
    const gl = canvas.current!.getContext('webgl2', { alpha: false, antialias: true });
    void loadRuntime().then((ok) => {
      if (!ok || over || !gl) return;
      const ctx = (context = effekseer.createContext());
      ctx.init(gl, { instanceMaxCount: 4000, squareMaxCount: 8000 });
      const loaded = new Map<string, effekseer.EffekseerEffect | null>();
      let playing: FxInfo | undefined;
      let handle: effekseer.EffekseerHandle | null = null;
      let age = 0;
      let last = performance.now();
      const loop = (now: number) => {
        frame = requestAnimationFrame(loop);
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const want = shown.current;
        if (want && !loaded.has(want.id)) {
          loaded.set(want.id, null);
          void loadFx(ctx, want).then((effect) => !over && loaded.set(want.id, effect));
        }
        age += dt;
        const effect = want && loaded.get(want.id);
        // start afresh when another is picked, and again a moment after it ends
        const done = playing && (playing.loop ? age > 4 : age > playing.len / 60 / speedOf(playing) + 0.5 && !handle?.exists);
        if (want !== playing || done) {
          ctx.stopAll();
          handle = null;
          playing = undefined;
          if (want && effect) {
            handle = ctx.play(effect, 0, 0, 0);
            handle?.setSpeed(speedOf(want));
            playing = want;
            age = 0;
          }
        }
        const { width, height } = gl.canvas;
        gl.viewport(0, 0, width, height);
        const shade = paper.current ? [0.93, 0.93, 0.95] : [0.16, 0.145, 0.22];
        gl.clearColor(shade[0], shade[1], shade[2], 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        if (!playing) return;
        const far = 4000;
        const f = 1 / Math.tan(Math.PI / 12);
        const d = playing.r * 5;
        ctx.setProjectionMatrix(new Float32Array([f, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + 0.5) / (0.5 - far), -1, 0, 0, far / (0.5 - far), 0]));
        ctx.setCameraLookAt(0, d * 0.45, d * 0.9, 0, d * 0.04, 0, 0, 1, 0);
        ctx.update(dt * 60);
        ctx.draw();
      };
      frame = requestAnimationFrame(loop);
    });
    return () => {
      over = true;
      cancelAnimationFrame(frame);
      if (context) effekseer.releaseContext(context);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, []);

  return <canvas ref={canvas} width={440} height={440} className="fx-stage" aria-label={info ? `${info.name} playing` : tr('No effect')} />;
}

interface PickerProps {
  title: string;
  value: string | undefined;
  /** What leaving it alone means, and what that plays. */
  auto: { label: string; id?: string };
  onChange: (value: string | undefined) => void;
  onClose: () => void;
}

function Picker({ title, value, auto, onChange, onClose }: PickerProps) {
  const [pick, setPick] = useState(value === NONE ? NONE : (resolveFx(value)?.info.id ?? ''));
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');
  const [light, setLight] = useState(false);
  const all = useMemo(() => Object.values(FX), []);
  const found = all.filter((f) => (!group || f.group === group) && `${f.name} ${f.pack} ${f.group}`.toLowerCase().includes(query.trim().toLowerCase()));
  const info = pick === NONE ? undefined : FX[pick || (auto.id ?? '')];
  const use = (choice: string) => {
    onChange(choice || undefined);
    onClose();
  };

  return createPortal(
    <div className="fx-picker" role="dialog" aria-label={title}>
      <header>
        <h3>{title}</h3>
        <input placeholder={tr('Search {n} effects', { n: all.length })} value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="icon-btn" onClick={onClose} title={tr('Close')} data-pad-back>
          <IconX />
        </button>
      </header>
      <aside>
        <Preview info={info} light={light} />
        <div className="fx-about">
          <strong>{pick === NONE ? tr('No effect') : info ? info.name : auto.label}</strong>
          {info && (
            <small>
              {pick ? '' : `${auto.label} · `}
              {info.group} · {info.pack}
            </small>
          )}
        </div>
        <div className="row">
          <button className="btn small primary" onClick={() => use(pick)}>
            <IconCheck />{' '}{tr('Use this')}
          </button>
          <button className={`pill ${light ? 'on' : ''}`} onClick={() => setLight(!light)} aria-pressed={light}>
            {tr('On white')}
          </button>
        </div>
      </aside>
      <section>
        <nav>
          {['', ...FX_GROUPS].map((g) => (
            <button key={g} className={`pill ${group === g ? 'on' : ''}`} onClick={() => setGroup(g)}>
              {g || tr('All')}
            </button>
          ))}
        </nav>
        <ul>
          <li>
            <button className={`fx-tile ${pick === '' ? 'on' : ''}`} onClick={() => setPick('')} onDoubleClick={() => use('')}>
              {FX[auto.id ?? ''] ? <Moving key={auto.id} info={FX[auto.id!]} /> : <i className="fx-anim" />}
              <span>{auto.label}</span>
            </button>
          </li>
          <li>
            <button className={`fx-tile words ${pick === NONE ? 'on' : ''}`} onClick={() => setPick(NONE)} onDoubleClick={() => use(NONE)}>
              {tr('No effect')}
            </button>
          </li>
          {found.map((f) => (
            <li key={f.id}>
              <button className={`fx-tile ${pick === f.id ? 'on' : ''}`} onClick={() => setPick(f.id)} onDoubleClick={() => use(f.id)} title={`${f.name} · ${f.pack}`}>
                <Moving info={f} />
                <span>{f.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>,
    document.body,
  );
}

/** The button that shows what is chosen and opens the library. */
export function FxField({ label, value, auto, onChange }: Omit<PickerProps, 'title' | 'onClose'> & { label: string }) {
  const [open, setOpen] = useState(false);
  const info = value === NONE ? undefined : (resolveFx(value)?.info ?? FX[auto.id ?? '']);
  const chosen = value === NONE ? tr('No effect') : resolveFx(value) ? info!.name : auto.label;
  return (
    <div className="fx-field">
      <span>{label}</span>
      <button type="button" onClick={() => setOpen(true)}>
        {info ? <Moving key={info.id} info={info} /> : <i className="fx-anim" />}
        {chosen}
      </button>
      {open && <Picker title={label} value={value} auto={auto} onChange={onChange} onClose={() => setOpen(false)} />}
    </div>
  );
}
