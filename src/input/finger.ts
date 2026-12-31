/**
 * A finger has no hover. What it rests on or slides over is marked `data-finger`, and ui.css tints a marked
 * button: lighter, or darker if it is marked `light` for being white already. Nothing moves.
 */
type Listen = (under: Element | null) => void;
const listeners = new Set<Listen>();

/** For what a hover does besides looks: told each time the finger is on something else, and null once lifted. */
export function onFinger(listen: Listen) {
  listeners.add(listen);
  return () => void listeners.delete(listen);
}

/** Whether what a button is drawn on is white, or near it. */
function isLight(button: Element) {
  for (let el: Element | null = button; el; el = el.parentElement) {
    const [r, g, b, a = 1] = (getComputedStyle(el).backgroundColor.match(/[\d.]+/g) ?? []).map(Number);
    if (a > 0.5) return 0.299 * r + 0.587 * g + 0.114 * b > 160;
  }
  return false;
}

/** What a finger is left alone on: what is typed in or picked from, and links. */
const NATIVE = 'input, textarea, select, label, a[href], [contenteditable]';

function scrolls(on: Element) {
  for (let el: Element | null = on; el; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (style.touchAction === 'none') return false;
    if (/auto|scroll/.test(style.overflowX + style.overflowY) && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) return true;
  }
  return false;
}

/**
 * An iPhone brings up its magnifying glass under a finger that rests, whatever the style says. Only refusing
 * the touch stops that, which also loses the click and scrolling: so not in anything that scrolls, and the
 * click is sent by hand when a finger lifts without having moved. Pointer events carry on as they were.
 */
function holdStill() {
  let tap: { finger: number; on: Element; x: number; y: number } | null = null;
  const passive = { capture: true, passive: true };
  document.addEventListener(
    'touchstart',
    (e) => {
      const on = e.target as Element;
      const touch = e.changedTouches[0];
      tap = null;
      // with the keyboard up the phone is left to put it away
      if (!e.cancelable || document.activeElement?.matches('input, textarea') || on.closest(NATIVE) || scrolls(on)) return;
      e.preventDefault();
      if (e.touches.length === 1) tap = { finger: touch.identifier, on, x: touch.clientX, y: touch.clientY };
    },
    { capture: true, passive: false },
  );
  document.addEventListener(
    'touchmove',
    (e) => {
      if (tap && Math.hypot(e.touches[0].clientX - tap.x, e.touches[0].clientY - tap.y) > 10) tap = null;
    },
    passive,
  );
  document.addEventListener('touchcancel', () => (tap = null), passive);
  document.addEventListener(
    'touchend',
    (e) => {
      const touch = e.changedTouches[0];
      const done = tap;
      tap = null;
      if (!done || touch.identifier !== done.finger || !done.on.isConnected) return;
      done.on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, detail: 1, clientX: touch.clientX, clientY: touch.clientY }));
    },
    { capture: true },
  );
}

export function initFinger() {
  holdStill();
  let marked: Element[] = [];
  let on: Element | null = null;

  const mark = (next: Element | null) => {
    if (next === on) return;
    const chain: Element[] = [];
    for (let el = next; el; el = el.parentElement) chain.push(el);
    for (const el of marked) if (!chain.includes(el)) el.removeAttribute('data-finger');
    for (const el of chain) if (!el.hasAttribute('data-finger')) el.setAttribute('data-finger', el.matches('button, a.btn') && isLight(el) ? 'light' : '');
    marked = chain;
    on = next;
    listeners.forEach((listen) => listen(next));
  };
  // touch events, not pointer ones: those stop as soon as the browser thinks of scrolling
  const under = (e: TouchEvent) => mark(e.touches.length === 1 ? document.elementFromPoint(e.touches[0].clientX, e.touches[0].clientY) : null);
  const lift = () => mark(null);
  const options = { capture: true, passive: true };

  document.addEventListener('touchstart', under, options);
  document.addEventListener('touchmove', under, options);
  document.addEventListener('touchend', lift, options);
  document.addEventListener('touchcancel', lift, options);
  // a list being scrolled is not being pointed at
  document.addEventListener('scroll', lift, options);
}
