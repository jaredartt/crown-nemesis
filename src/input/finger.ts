/**
 * A finger has no hover. What it rests on or slides over is marked `data-finger`, with everything round it,
 * and looks as it would under a mouse (finger-hover.ts writes every `:hover` style for that mark too).
 */
type Listen = (under: Element | null) => void;
const listeners = new Set<Listen>();

/** For what a hover does besides looks: told each time the finger is on something else, and null once lifted. */
export function onFinger(listen: Listen) {
  listeners.add(listen);
  return () => void listeners.delete(listen);
}

export function initFinger() {
  let marked: Element[] = [];
  let on: Element | null = null;

  const mark = (next: Element | null) => {
    if (next === on) return;
    const chain: Element[] = [];
    for (let el = next; el; el = el.parentElement) chain.push(el);
    for (const el of marked) if (!chain.includes(el)) el.removeAttribute('data-finger');
    for (const el of chain) el.setAttribute('data-finger', '');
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
