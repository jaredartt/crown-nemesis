/**
 * Playing with a controller (PS4, PS5, Xbox or any other the browser knows). It drives a pointer of its
 * own, so whatever a mouse can do, the pad can: the left stick moves it, the directions jump from one
 * thing to the next, and the accept button presses, or holds to drag a card. Buttons can be changed in
 * Settings. It does nothing until a controller is touched.
 */
import { create } from 'zustand';

export const PAD_ACTIONS = ['accept', 'cancel', 'prev', 'next', 'end', 'swap', 'pause', 'zoomOut', 'zoomIn'] as const;
export type PadAction = (typeof PAD_ACTIONS)[number];
export type PadMap = Record<PadAction, number>;

// the browser's "standard" layout: 0 ✕, 1 ○, 2 □, 3 △, 4 L1, 5 R1, 6 L2, 7 R2, 9 Options
export const PAD_DEFAULTS: PadMap = { accept: 0, cancel: 1, swap: 2, end: 3, prev: 4, next: 5, zoomOut: 6, zoomIn: 7, pause: 9 };

export const PAD_BUTTONS = ['✕ / A', '○ / B', '□ / X', '△ / Y', 'L1 / LB', 'R1 / RB', 'L2 / LT', 'R2 / RT', 'Share', 'Options', 'L3', 'R3', '↑', '↓', '←', '→', 'PS'];

interface PadState {
  map: PadMap;
  speed: number; // of the pointer, 0.5 to 2
  name: string; // of the controller in use; empty when none has been seen
  waiting: PadAction | null; // the action whose button is being chosen
}

function saved(): Pick<PadState, 'map' | 'speed'> {
  try {
    const kept = JSON.parse(localStorage.getItem('cn-pad') ?? '{}');
    return { map: { ...PAD_DEFAULTS, ...kept.map }, speed: kept.speed ?? 1 };
  } catch {
    return { map: PAD_DEFAULTS, speed: 1 };
  }
}

export const usePad = create<PadState>(() => ({ ...saved(), name: '', waiting: null }));

usePad.subscribe(({ map, speed }) => {
  try {
    localStorage.setItem('cn-pad', JSON.stringify({ map, speed }));
  } catch {
    /* private browsing: it lasts the visit */
  }
});

/** What the game does with the buttons that are not a plain press of the pointer. */
export interface PadGame {
  tiles: () => DOMRect[]; // the board's squares on screen, while a match is on
  inBattle: () => boolean;
  endTurn: () => void;
  swap: () => void;
  pause: () => void;
}

const CLICKABLE = 'button:not(:disabled), a[href], input:not([type="file"]), select, textarea, [role="button"], [role="tab"], [role="option"], .coach, .versus-screen, .guide-dim';
const DEAD = 0.2; // a stick at rest is never quite at zero

export function startGamepad(game: PadGame): () => void {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return () => {};
  const dot = document.createElement('div');
  dot.className = 'pad-cursor';
  dot.hidden = true;
  document.body.append(dot);

  let x = window.innerWidth / 2;
  let y = window.innerHeight / 2;
  let over: Element | null = null;
  // `carry`: a card from the hand, which stays in the pointer after the button is let go, until it is pressed again
  let held: { target: Element; x: number; y: number; moved: boolean; carry: boolean; again: boolean } | null = null;
  let before: boolean[] = [];
  let repeat = 0; // when a direction held down jumps again
  let last = performance.now();
  let frame = 0;
  let ownEvent = false;

  const init = (extra: PointerEventInit = {}): PointerEventInit => ({
    bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true,
    button: -1, buttons: held ? 1 : 0, ...extra,
  });
  const fire = (target: Element, type: string, extra?: PointerEventInit) => {
    ownEvent = true;
    target.dispatchEvent(new PointerEvent(type, init(extra)));
    ownEvent = false;
  };

  /** The pointer is where it is: tell what is under it. */
  const point = () => {
    dot.style.transform = `translate(${x}px, ${y}px)`;
    const now = document.elementFromPoint(x, y);
    if (now !== over) {
      over?.closest(CLICKABLE)?.classList.remove('pad-over');
      if (over) fire(over, 'pointerout', { relatedTarget: now });
      if (now) fire(now, 'pointerover', { relatedTarget: over });
      now?.closest(CLICKABLE)?.classList.add('pad-over');
      over = now;
    }
    // (a card being carried may have left the page: the window still has to hear of it)
    const target = held ? (held.target.isConnected ? held.target : document.body) : now;
    if (target) fire(target, 'pointermove');
    if (held && Math.hypot(x - held.x, y - held.y) > 9) held.moved = true;
  };

  const show = () => {
    if (!dot.hidden) return;
    dot.hidden = false;
    document.documentElement.classList.add('padding');
  };
  const hide = () => {
    drop();
    dot.hidden = true;
    document.documentElement.classList.remove('padding');
    over?.closest(CLICKABLE)?.classList.remove('pad-over');
  };
  const mouse = (e: PointerEvent) => !ownEvent && e.isTrusted && hide();
  window.addEventListener('pointermove', mouse, true);

  /** Everything that can be pressed and is not behind something else, by its middle. */
  const targets = () => {
    const found: { x: number; y: number }[] = [];
    const add = (r: DOMRect, mine: (at: Element) => boolean) => {
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      if (r.width < 2 || r.height < 2 || cx < 0 || cy < 0 || cx > window.innerWidth || cy > window.innerHeight) return;
      const at = document.elementFromPoint(cx, cy);
      if (at && mine(at)) found.push({ x: cx, y: cy });
    };
    document.querySelectorAll(CLICKABLE).forEach((el) => add(el.getBoundingClientRect(), (at) => el.contains(at)));
    game.tiles().forEach((r) => add(r, (at) => at instanceof HTMLCanvasElement));
    return found;
  };

  const jump = (dx: number, dy: number) => {
    // a slider under the pointer takes left and right for itself
    const slider = over?.closest<HTMLInputElement>('input[type="range"]');
    if (slider && dx) {
      const step = (Number(slider.max || 100) - Number(slider.min || 0)) / 20;
      return setValue(slider, String(Number(slider.value) + dx * step));
    }
    let best: { x: number; y: number } | null = null;
    let score = Infinity;
    for (const t of targets()) {
      const along = (t.x - x) * dx + (t.y - y) * dy;
      const across = Math.abs((t.x - x) * dy) + Math.abs((t.y - y) * dx);
      if (along < 6) continue;
      const cost = along + across * 2.5;
      if (cost < score) [best, score] = [t, cost];
    }
    if (best) [x, y] = [best.x, best.y];
    point();
  };

  // React hears a change only if the value is set the way the browser sets it
  const setValue = (el: HTMLInputElement | HTMLSelectElement, value: string) => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  };

  const press = () => {
    const target = document.elementFromPoint(x, y);
    if (!target) return;
    held = { target, x, y, moved: false, carry: !!target.closest('[data-hand]'), again: false };
    fire(target, 'pointerdown', { button: 0, buttons: 1 });
  };

  const release = () => {
    if (!held) return;
    const { target, moved } = held;
    fire(target.isConnected ? target : document.body, 'pointerup', { button: 0, buttons: 0 });
    held = null;
    if (moved || !target.isConnected) return;
    const list = target.closest('select');
    if (list) return setValue(list, list.options[(list.selectedIndex + 1) % list.options.length].value);
    target.closest<HTMLElement>('input, textarea')?.focus();
    ownEvent = true;
    (target as HTMLElement).click?.() ?? target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    ownEvent = false;
    // what was pressed may have changed what is under the pointer
    setTimeout(point, 60);
  };

  /** Whatever is being carried goes back where it was. */
  const drop = () => {
    if (!held) return;
    fire(held.target.isConnected ? held.target : document.body, 'pointercancel', { button: 0, buttons: 0 });
    held = null;
  };

  /** The next tab along, in whichever row of tabs is on top. In a match with none, the next card in hand. */
  const tab = (step: number) => {
    const rows = [...document.querySelectorAll('[role="tablist"], nav.pills')].filter((row) => {
      const r = row.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return r.width > 0 && at && row.contains(at);
    });
    const row = rows[rows.length - 1];
    const items = row ? [...row.querySelectorAll<HTMLElement>('button:not(.add)')] : [...document.querySelectorAll<HTMLElement>('.dock .slot')];
    if (!items.length) return;
    const on = items.findIndex((b) =>
      row ? b.getAttribute('aria-selected') === 'true' || b.classList.contains('on') : (() => { const r = b.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; })(),
    );
    const next = items[(on + step + items.length) % items.length];
    const r = next.getBoundingClientRect();
    [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
    if (row) next.click();
    point();
  };

  const back = () => {
    if (held) return drop();
    // the way back or the close button that nothing covers; without one, what the Escape key would do
    const way = [...document.querySelectorAll<HTMLElement>('[data-pad-back]')].find((el) => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return r.width > 0 && !!top && el.contains(top);
    });
    if (way) return way.click();
    const at = document.activeElement ?? document.body;
    at.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  };

  const zoom = (by: number) => {
    const canvas = document.querySelector('.stage canvas');
    canvas?.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaY: by }));
  };

  const scroll = (by: number) => {
    let el = document.elementFromPoint(x, y);
    while (el && !(el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
    el?.scrollBy(0, by);
  };

  const curve = (v: number) => (Math.abs(v) < DEAD ? 0 : Math.sign(v) * ((Math.abs(v) - DEAD) / (1 - DEAD)) ** 1.6);

  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const pad = [...navigator.getGamepads()].find((p) => p?.connected);
    const { map, speed, waiting, name } = usePad.getState();
    if (!pad) {
      if (name) usePad.setState({ name: '', waiting: null });
      if (!dot.hidden) hide();
      return;
    }
    if (name !== pad.id) usePad.setState({ name: pad.id });
    const down = pad.buttons.map((b) => b.pressed || b.value > 0.5);
    const pressed = (i: number) => down[i] && !before[i];
    const [lx = 0, ly = 0, , ry = 0] = pad.axes;

    if (waiting) {
      const chosen = down.findIndex((d, i) => d && !before[i]);
      // two actions never share a button: the one that had it takes the old one
      if (chosen >= 0) {
        const had = PAD_ACTIONS.find((a) => map[a] === chosen);
        usePad.setState({ map: { ...map, ...(had ? { [had]: map[waiting] } : {}), [waiting]: chosen }, waiting: null });
      }
      before = down;
      return;
    }

    // the dead zone is round, so a diagonal goes exactly where the stick points
    const push = Math.hypot(lx, ly);
    const far = curve(Math.min(1, push));
    const mx = push ? (lx / push) * far : 0;
    const my = push ? (ly / push) * far : 0;
    const dx = down[15] ? 1 : down[14] ? -1 : 0;
    const dy = down[13] ? 1 : down[12] ? -1 : 0;
    if (mx || my || dx || dy || down.some(Boolean) || Math.abs(ry) > DEAD) {
      if (dot.hidden) {
        show();
        point();
      }
    }

    if (mx || my) {
      x = Math.max(0, Math.min(window.innerWidth - 1, x + mx * 1100 * speed * dt));
      y = Math.max(0, Math.min(window.innerHeight - 1, y + my * 1100 * speed * dt));
      point();
    }
    if ((dx || dy) && now >= repeat) {
      jump(dx, dx ? 0 : dy);
      repeat = now + (before[12] || before[13] || before[14] || before[15] ? 130 : 320);
    }
    if (!dx && !dy) repeat = 0;
    if (curve(ry)) scroll(curve(ry) * 900 * dt);

    if (pressed(map.accept)) {
      if (held) held.again = true;
      else press();
    }
    // a card picked up and not yet moved stays in the pointer; dragged, or pressed again, it is put down
    // (only as the button comes up: a card already in the pointer is moved with the button free)
    if (held && before[map.accept] && !down[map.accept] && (!held.carry || held.moved || held.again)) release();
    if (pressed(map.cancel)) back();
    if (pressed(map.prev)) tab(-1);
    if (pressed(map.next)) tab(1);
    if (game.inBattle()) {
      if (pressed(map.end)) game.endTurn();
      if (pressed(map.swap)) game.swap();
      if (pressed(map.pause)) game.pause();
    }
    if (down[map.zoomIn]) zoom(-500 * dt);
    if (down[map.zoomOut]) zoom(500 * dt);
    before = down;
  };
  frame = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('pointermove', mouse, true);
    hide();
    dot.remove();
  };
}
