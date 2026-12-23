/**
 * Fit text to its box (P4-03): an element marked `data-fit="<min px>"` steps its font size down
 * until its text no longer overflows (one-line ellipsis, or a line clamp with a long word), but not
 * below the minimum. Used where a German word is longer than the box: titles, home tiles, the nav
 * name. Elements sharing `data-fit-group` end at the same size (the smallest any of them needed),
 * so a row of tiles stays even. Re-runs whenever the HMI's DOM changes (screens, language and
 * orientation all re-render).
 */
// the width is exact: half a pixel too much already shows an ellipsis (DT-90)
const cutByEllipsis = (el) => {
  const cs = getComputedStyle(el);
  if (cs.textOverflow !== 'ellipsis' || cs.whiteSpace !== 'nowrap') return false;
  const range = document.createRange();
  range.selectNodeContents(el);
  const text = range.getBoundingClientRect();
  const box = el.getBoundingClientRect();
  // along the line: a vertical label (landscape rails) runs over its height
  return cs.writingMode.startsWith('vertical')
    ? text.height > box.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) + 0.05
    : text.width > box.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 0.05;
};
const overflows = (el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1 || cutByEllipsis(el);

export function fit(el) {
  el.style.fontSize = '';
  const min = Number(el.dataset.fit) || 16;
  let size = parseFloat(getComputedStyle(el).fontSize);
  for (let guard = 0; guard < 24 && size > min && overflows(el); guard++) {
    size = Math.max(min, size - 1);
    el.style.fontSize = `${size}px`;
  }
}

/**
 * A label marked `data-hug` that wraps keeps the full width of its button, so icon and text sit off
 * centre; make it as wide as its longest line (P4-12).
 */
function hug(el) {
  const range = document.createRange();
  range.selectNodeContents(el);
  const text = range.getBoundingClientRect();
  if (text.height > parseFloat(getComputedStyle(el).lineHeight) * 1.5) el.style.width = `${Math.ceil(text.width) + 1}px`;
}

export function fitAll(root = document) {
  const groups = new Map();
  const hugging = root.querySelectorAll('[data-hug]');
  for (const el of hugging) el.style.width = '';
  for (const el of root.querySelectorAll('[data-fit]')) {
    fit(el);
    const g = el.dataset.fitGroup;
    if (g) groups.set(g, [...(groups.get(g) ?? []), el]);
  }
  for (const els of groups.values()) {
    const size = Math.min(...els.map((el) => parseFloat(getComputedStyle(el).fontSize)));
    for (const el of els) el.style.fontSize = `${size}px`;
  }
  hugging.forEach(hug);
}

/** Watch `root` and fit after every change (batched per frame). */
export function watchFit(root) {
  let queued = false;
  const run = () => {
    queued = false;
    fitAll(root);
  };
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(run);
  };
  // style changes made by fit() are attribute mutations and are not observed: no loop
  new MutationObserver(schedule).observe(root, { childList: true, subtree: true, characterData: true });
  addEventListener('resize', schedule);
  // a web font arriving later changes every width without touching the DOM
  document.fonts?.ready.then(schedule);
  document.fonts?.addEventListener?.('loadingdone', schedule);
  schedule();
}
