/**
 * A finger has no hover. What it rests on or slides over is marked `data-finger`, with everything round it,
 * and looks as it would under a mouse (vite.config.ts writes every `:hover` style for that mark too).
 */
export function initFinger() {
  let marked: Element[] = [];
  let start: Element | null = null;
  let on: Element | null = null;

  // the menu's phrase listens to the pointer, which stays with what was first touched: tell it of a move
  const told = (from: Element | null, to: Element | null) => {
    if (from?.closest('.menu')) from.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerType: 'touch', relatedTarget: to }));
  };
  const mark = (next: Element | null) => {
    const chain: Element[] = [];
    for (let el = next; el; el = el.parentElement) chain.push(el);
    for (const el of marked) if (!chain.includes(el)) el.removeAttribute('data-finger');
    for (const el of chain) el.setAttribute('data-finger', '');
    marked = chain;
    on = next;
  };
  const under = (e: TouchEvent) => (e.touches.length === 1 ? document.elementFromPoint(e.touches[0].clientX, e.touches[0].clientY) : null);
  const options = { capture: true, passive: true };

  document.addEventListener('touchstart', (e) => mark((start = under(e))), options);
  document.addEventListener(
    'touchmove',
    (e) => {
      const next = under(e);
      if (!on || next === on) return;
      told(on, next);
      mark(next);
    },
    options,
  );
  const lift = () => {
    if (on !== start) told(on, null);
    mark(null);
  };
  document.addEventListener('touchend', lift, options);
  document.addEventListener('touchcancel', lift, options);
  // a list being scrolled is not being pointed at
  document.addEventListener('scroll', lift, options);
}
