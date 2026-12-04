// Press-and-drag reordering for cards, steps, rows and lists (the web's ReorderArea.qml).
//   mouse: a click is a click; drag past 6 px moves the item; hold ~0.5 s still = long press.
//   touch: a tap is a tap; hold ~0.35 s to lift the item (a small buzz), then drag it; lifting
//          and letting go without moving = long press. A quick swipe still scrolls the page.
// The item follows the finger; an accent line shows where it will land. Nothing else moves
// until the drop (as on the desktop), so there are no jumping rows.

let drag = null;   // the one gesture in progress

// Touch: once an item is lifted, stop the page from scrolling under the finger.
document.addEventListener("touchmove", (e) => { if (drag && drag.lifted) e.preventDefault(); }, { passive: false });
document.addEventListener("contextmenu", (e) => { if (drag) e.preventDefault(); });

const HOLD_TOUCH = 350, HOLD_MOUSE = 500, SLOP = 6;

/**
 * Call from onPointerDown on a handle (a title, a step, a card's edge).
 *   item:      the element that moves (its siblings matching `selector` are the drop targets)
 *   index:     its position among them
 *   onDrop(from, to): `to` is its new position
 *   onTap(), onLongPress(): optional
 */
export function pressToDrag(e, { item, selector, index, onDrop, onTap, onLongPress, canDrag = true }) {
  if (e.button !== undefined && e.button !== 0) return;
  if (drag) end(null);
  const container = item.parentElement;
  const touch = e.pointerType === "touch" || e.pointerType === "pen";
  const scroller = item.closest(".scroll, .side-list, .page-scroll") || document.scrollingElement;
  drag = {
    item, container, selector, index, onDrop, onTap, onLongPress, canDrag, touch, scroller,
    id: e.pointerId, x0: e.clientX, y0: e.clientY, y: e.clientY, scroll0: scroller.scrollTop,
    moved: false, lifted: false, dragging: false, longPressed: false, line: null, to: index, raf: 0,
  };
  const d = drag;
  d.timer = setTimeout(() => {
    if (drag !== d || d.moved) return;
    if (d.touch) {
      if (!d.canDrag && !d.onLongPress) return;
      d.lifted = true;
      if (d.canDrag) item.classList.add("lifted");
      try { navigator.vibrate && navigator.vibrate(8); } catch { /* not allowed */ }
    } else if (d.onLongPress) {
      d.longPressed = true;
      const f = d.onLongPress;
      end(null);
      f();
    }
  }, touch ? HOLD_TOUCH : HOLD_MOUSE);
  if (!touch) { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* fine */ } }
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", cancel, true);
}

function move(e) {
  const d = drag;
  if (!d || e.pointerId !== d.id) return;
  d.y = e.clientY;
  const far = Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > SLOP;
  if (!d.dragging) {
    if (!far) return;
    d.moved = true;
    if (d.touch && !d.lifted) { end(null); return; }   // a swipe: the page scrolls
    if (!d.canDrag) { if (d.touch) e.preventDefault(); return; }
    clearTimeout(d.timer);
    d.dragging = true;
    d.item.classList.add("lifted");
    d.line = document.createElement("div");
    d.line.className = "drop-line";
    d.container.appendChild(d.line);
    document.body.style.userSelect = "none";
    autoScroll();
  }
  e.preventDefault();
  place();
}

function place() {
  const d = drag;
  if (!d || !d.dragging) return;
  const dy = d.y - d.y0 + (d.scroller.scrollTop - d.scroll0);
  d.item.style.transform = `translateY(${dy}px) scale(1.02)`;
  const others = [...d.container.children].filter((el) => el !== d.item && el.matches(d.selector));
  let to = 0;
  for (const el of others) {
    const r = el.getBoundingClientRect();
    if (d.y > r.top + r.height / 2) to++;
  }
  d.to = to;
  const cr = d.container.getBoundingClientRect();
  let y;
  if (!others.length) y = d.item.offsetTop;
  else if (to === 0) y = others[0].getBoundingClientRect().top - cr.top - 4;
  else y = others[to - 1].getBoundingClientRect().bottom - cr.top + 4;
  d.line.style.top = y + "px";
}

function autoScroll() {
  const d = drag;
  if (!d || !d.dragging) return;
  const s = d.scroller, r = s === document.scrollingElement ? { top: 0, bottom: innerHeight } : s.getBoundingClientRect();
  const edge = 48;
  let v = 0;
  if (d.y < r.top + edge) v = -Math.ceil((r.top + edge - d.y) / 6);
  else if (d.y > r.bottom - edge) v = Math.ceil((d.y - (r.bottom - edge)) / 6);
  if (v) { s.scrollTop += v; place(); }
  d.raf = requestAnimationFrame(autoScroll);
}

function up(e) {
  const d = drag;
  if (!d || e.pointerId !== d.id) return;
  if (d.dragging) {
    e.preventDefault();
    const { index, to, onDrop } = d;
    end(null);
    swallowClick();
    if (to !== index) onDrop(index, to);
    return;
  }
  if (d.lifted && !d.moved) {
    e.preventDefault();
    const f = d.onLongPress;
    end(null);
    swallowClick();
    if (f) f();
    return;
  }
  const tap = !d.moved && !d.longPressed ? d.onTap : null;
  end(null);
  if (tap) tap(e);
}

// The click that may follow a drag or a long press must not also open/edit what's under it.
function swallowClick() {
  const stop = (c) => { c.stopPropagation(); c.preventDefault(); };
  window.addEventListener("click", stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 400);
}

function cancel(e) { if (drag && e.pointerId === drag.id) end(null); }

function end() {
  const d = drag;
  if (!d) return;
  clearTimeout(d.timer);
  cancelAnimationFrame(d.raf);
  d.item.classList.remove("lifted");
  d.item.style.transform = "";
  if (d.line) d.line.remove();
  document.body.style.userSelect = "";
  window.removeEventListener("pointermove", move, true);
  window.removeEventListener("pointerup", up, true);
  window.removeEventListener("pointercancel", cancel, true);
  drag = null;
}

/** ids with the item at `from` moved to `to`. */
export function moved(ids, from, to) {
  const out = [...ids];
  const [x] = out.splice(from, 1);
  out.splice(to, 0, x);
  return out;
}
