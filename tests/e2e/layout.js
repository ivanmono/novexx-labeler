/**
 * Layout audit inside the page (P4-02a): finds content that is lost on screen.
 *
 *   const issues = await auditLayout(page);   // [{ kind, text, path, … }]
 *
 * kinds
 * - clipped:   text cut by an ancestor (or itself) that hides overflow (not a scroll area)
 * - truncated: text shortened with an ellipsis (reported; a list may decide it is acceptable)
 * - offscreen: text partly outside the device, not inside a scroll area
 * - covered:   another element is painted over the middle of the text (keyboards, toasts, rails)
 *
 * Scroll areas (overflow auto/scroll) are fine: their content is reachable by scrolling.
 */
export async function auditLayout(page, { root = '.hmi', ignore = '[data-dev], #dev-panel, .toast' } = {}) {
  return page.evaluate(
    ({ rootSel, ignore }) => {
      const out = [];
      const rootEl = document.querySelector(rootSel) ?? document.body;
      const W = innerWidth;
      const H = innerHeight;
      const hides = (v) => v === 'hidden' || v === 'clip';
      const scrolls = (v) => v === 'auto' || v === 'scroll';
      const pathOf = (el) => {
        const p = [];
        for (let n = el; n && n !== rootEl && p.length < 4; n = n.parentElement) {
          const d = [...n.attributes].filter((a) => a.name.startsWith('data-') && a.name !== 'data-cmp-props').map((a) => `${a.name}${a.value ? `=${a.value}` : ''}`)[0];
          p.unshift(n.tagName.toLowerCase() + (d ? `[${d}]` : ''));
        }
        return p.join(' > ');
      };
      const seen = new Set();
      const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
      for (let t = walker.nextNode(); t; t = walker.nextNode()) {
        const s = t.textContent.trim();
        if (!s) continue;
        const el = t.parentElement;
        if (!el || seen.has(el) || el.closest(ignore)) continue;
        seen.add(el);
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || el.closest('[hidden],[aria-hidden="true"],.sr-only')) continue;
        // the text's own box (a range hugs the glyphs, unlike a block element's box)
        const range = document.createRange();
        range.selectNodeContents(t);
        const r = range.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;
        let op = 1;
        for (let n = el; n && n.nodeType === 1; n = n.parentElement) op *= Number(getComputedStyle(n).opacity);
        if (op < 0.05) continue;
        const item = (kind, extra = {}) => out.push({ kind, text: s.slice(0, 50), path: pathOf(el), ...extra });

        // own overflow: ellipsis or hard cut
        const ownHides = hides(cs.overflowX) || hides(cs.overflowY);
        if (ownHides && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) {
          if (cs.textOverflow === 'ellipsis') item('truncated');
          else if (!cs.webkitLineClamp || cs.webkitLineClamp === 'none') item('clipped', { by: 'self' });
          else item('truncated');
          continue;
        }
        // cut by an ancestor; a scroll area ends the search (its content is reachable)
        let inScroll = false;
        let cut = null;
        for (let n = el.parentElement; n && n !== document.documentElement; n = n.parentElement) {
          const ns = getComputedStyle(n);
          const nr = n.getBoundingClientRect();
          if (scrolls(ns.overflowX) || scrolls(ns.overflowY)) {
            inScroll = true;
            break;
          }
          if (hides(ns.overflowX) || hides(ns.overflowY)) {
            const outX = hides(ns.overflowX) && (r.left < nr.left - 1 || r.right > nr.right + 1);
            const outY = hides(ns.overflowY) && (r.top < nr.top - 1 || r.bottom > nr.bottom + 1);
            if (outX || outY) {
              cut = pathOf(n);
              break;
            }
          }
        }
        if (cut) {
          item('clipped', { by: cut });
          continue;
        }
        if (!inScroll && (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1)) {
          item('offscreen', { rect: [r.left, r.top, r.right, r.bottom].map(Math.round) });
          continue;
        }
        // covered: what is painted at the text's centre (skip text scrolled out of its area)
        const cx = (r.left + r.right) / 2;
        const cy = (r.top + r.bottom) / 2;
        if (cx < 0 || cy < 0 || cx > W || cy > H) continue;
        let visibleInScroll = true;
        for (let n = el.parentElement; n && n !== document.documentElement; n = n.parentElement) {
          const ns = getComputedStyle(n);
          if (scrolls(ns.overflowX) || scrolls(ns.overflowY)) {
            const nr = n.getBoundingClientRect();
            if (cy < nr.top || cy > nr.bottom || cx < nr.left || cx > nr.right) visibleInScroll = false;
          }
        }
        if (!visibleInScroll) continue;
        const top = document.elementFromPoint(cx, cy);
        // a sheet or modal over the page covers it on purpose: only a cover within the same layer counts
        const layer = (n) => n?.closest('[data-sheet], [role="dialog"], .modal') ?? null;
        if (top && top !== el && !el.contains(top) && !top.contains(el) && !top.closest(ignore) && layer(top) === layer(el)) {
          item('covered', { by: pathOf(top) });
        }
      }
      return out;
    },
    { rootSel: root, ignore },
  );
}
