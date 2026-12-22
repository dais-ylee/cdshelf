// Dragging with a finger (or a mouse). A press that never moves stays an ordinary tap.
//   ghost: makes a copy that follows the finger (optional)
//   start, move: called with the pointer event while dragging
//   end: called with the last event and whether it was let go (true) or cut short (false)
//   hold: milliseconds a finger has to rest on it before it lifts. Use it for things that sit
//         in the middle of the page, so a swipe that starts on one still scrolls the page.

// While something is being carried, the page under the finger must not scroll.
// This has to be listening before the finger goes down, or phones ignore it.
let carrying = false;
addEventListener('touchmove', (e) => { if (carrying && e.cancelable) e.preventDefault(); }, { passive: false });

export function draggable(el, { ghost, start, move, end, slack = 6, hold = 0 } = {}) {
  el.addEventListener('dragstart', (e) => e.preventDefault());
  // A long press would otherwise open the phone's own menu.
  if (hold) el.addEventListener('contextmenu', (e) => e.preventDefault());

  el.addEventListener('pointerdown', (down) => {
    if (down.pointerType === 'mouse' && down.button !== 0) return;
    const waits = hold > 0 && down.pointerType !== 'mouse';
    let live = false;
    let puppet = null;
    let timer = 0;
    let last = down;
    let creeping = 0;

    // Held near the top or bottom of the screen, the page creeps along, so a thing can be
    // carried to a place that was off the screen when it was picked up.
    const creep = () => {
      const top = 130;
      const bottom = innerHeight - 70;
      const by = last.clientY < top ? -Math.ceil((top - last.clientY) / 7) : last.clientY > bottom ? Math.ceil((last.clientY - bottom) / 7) : 0;
      if (by) {
        scrollBy(0, by);
        if (move) move(last);
      }
      creeping = requestAnimationFrame(creep);
    };

    const lift = (e) => {
      live = true;
      carrying = true;
      creeping = requestAnimationFrame(creep);
      document.body.classList.add('dragging');
      if (ghost) {
        puppet = ghost();
        puppet.classList.add('ghost');
        puppet.style.translate = `${e.clientX}px ${e.clientY}px`;
        document.body.append(puppet);
      }
      if (start) start(e);
    };

    const letGo = () => {
      clearTimeout(timer);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onEnd);
      removeEventListener('pointercancel', onEnd);
    };

    function onMove(e) {
      if (e.pointerId !== down.pointerId) return;
      if (!live) {
        if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < slack) return;
        // The finger moved before the hold was up: that was a swipe to scroll, not a pick-up.
        if (waits) { letGo(); return; }
        lift(e);
      }
      last = e;
      if (puppet) puppet.style.translate = `${e.clientX}px ${e.clientY}px`;
      if (move) move(e);
    }

    function onEnd(e) {
      if (e.pointerId !== down.pointerId) return;
      letGo();
      if (!live) return;
      carrying = false;
      cancelAnimationFrame(creeping);
      document.body.classList.remove('dragging');
      if (puppet) puppet.remove();
      // The browser still sends a click after a drag. Swallow that one.
      const swallow = (click) => { click.stopPropagation(); click.preventDefault(); };
      addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', swallow, true), 80);
      if (end) end(e, e.type === 'pointerup');
    }

    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onEnd);
    addEventListener('pointercancel', onEnd);
    if (waits) {
      timer = setTimeout(() => {
        lift(down);
        if (move) move(down);
        if (navigator.vibrate) navigator.vibrate(12);
      }, hold);
    }
  });
}
