/**
 * Play an element's CSS animation again: the class that runs it off now, and on again with the next
 * frame. The usual way (off, read offsetWidth, on) makes the browser lay the whole page out there
 * and then, 1 to 5 ms in the middle of a race's frame, and a hit had four or five of them.
 */
const due = new Map(); // element -> the classes to put back
let asked = false;

export function replay(el, cls) {
  if (!el.classList.contains(cls) && !due.has(el)) {
    el.classList.add(cls); // (it wasn't on: nothing to take off first)
    return;
  }
  el.classList.remove(cls);
  if (!due.has(el)) due.set(el, new Set());
  due.get(el).add(cls);
  if (asked) return;
  asked = true;
  requestAnimationFrame(() => {
    asked = false;
    for (const [e, list] of due) e.classList.add(...list);
    due.clear();
  });
}
