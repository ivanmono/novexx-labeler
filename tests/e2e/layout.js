/**
 * Layout audit inside the page (P4-02a): finds content that is lost on screen.
 *
 *   const issues = await auditLayout(page);   // [{ kind, text, path, … }]
 *
 * kinds
 * - clipped:   text cut by an ancestor (or itself) that hides overflow (not a scroll area)
 * - truncated: text shortened with an ellipsis (reported; a list may decide it is acceptable)
 * - offscreen: text partly outside the device, not inside a scroll area
 * - spills:    text runs out of the nearest box drawn around it (a card, chip or button with a fill
 *              or border), sideways or up and down, e.g. a chip pushed past its card
 * - shifted:   an area that only hides its overflow has been scrolled: the whole screen sits askew
 * - covered:   another element of the same layer is painted over the middle of the text (a sheet,
 *              modal or toast over the page is intended; text inside them is checked like any other)
 *
 * Scroll areas (overflow auto/scroll) are fine: their content is reachable by scrolling.
 */
export async function auditLayout(page, { root = '.hmi', ignore = '[data-dev], #dev-panel' } = {}) {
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
        // a one-line ellipsis (truncate) only loses text sideways; tight line-height overflows vertically harmlessly
        const oneLine = cs.whiteSpace === 'nowrap' || cs.whiteSpace === 'pre';
        // half a pixel too much already shows an ellipsis; measured along the line, which runs over
        // the height in a vertical label (landscape rails)
        const er = el.getBoundingClientRect();
        const over = cs.writingMode.startsWith('vertical')
          ? r.height - (er.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom))
          : r.width - (er.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
        const dots = cs.textOverflow === 'ellipsis' && oneLine && el.childElementCount === 0 && over > 0.05;
        if (ownHides && (dots || el.scrollWidth > el.clientWidth + 1 || (!oneLine && el.scrollHeight > el.clientHeight + 1))) {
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
        // the nearest drawn box around the text: a fill or a border
        // (and that box inside the next one: a chip pushed out of its card)
        const boxOf = (from) => {
          for (let n = from; n && n !== rootEl; n = n.parentElement) {
            const ns = getComputedStyle(n);
            const filled = (ns.backgroundColor !== 'rgba(0, 0, 0, 0)' && ns.backgroundColor !== 'transparent') || ns.backgroundImage !== 'none';
            const bordered = parseFloat(ns.borderLeftWidth) > 0 && parseFloat(ns.borderRightWidth) > 0;
            if (filled || bordered) return n;
          }
          return null;
        };
        let spill = null;
        let inner = r;
        for (let n = el, depth = 0; depth < 2; depth++) {
          const box = boxOf(n);
          if (!box) break;
          const br = box.getBoundingClientRect();
          // up and down by more than 3 px: a glyph box is a little taller than a tight line
          const overX = Math.max(br.left - inner.left, inner.right - br.right);
          // (the level badge sits on the edge of the nav bar by design)
          const onEdge = el.closest('[data-badge]') && box.matches('nav');
          // and content of a scroll area inside the box can be scrolled into it
          let scrolled = false;
          for (let k = n; k && k !== box; k = k.parentElement) if (scrolls(getComputedStyle(k).overflowY)) scrolled = true;
          const overY = onEdge || scrolled || scrolls(getComputedStyle(box).overflowY) ? 0 : Math.max(br.top - inner.top, inner.bottom - br.bottom);
          if (overX > 1 || overY > 3) {
            spill = { box: pathOf(box), over: Math.round(Math.max(overX, overY)) };
            break;
          }
          inner = br;
          n = box.parentElement;
        }
        if (spill) {
          item('spills', spill);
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
        let scroller = null;
        for (let n = el.parentElement; n && n !== document.documentElement; n = n.parentElement) {
          const ns = getComputedStyle(n);
          if (scrolls(ns.overflowX) || scrolls(ns.overflowY)) {
            scroller ??= n;
            const nr = n.getBoundingClientRect();
            if (cy < nr.top || cy > nr.bottom || cx < nr.left || cx > nr.right) visibleInScroll = false;
          }
        }
        if (!visibleInScroll) continue;
        const top = document.elementFromPoint(cx, cy);
        // a sheet, modal or the stand-by layer over the page covers it on purpose: only a cover within
        // the same layer counts
        const layer = (n) => n?.closest('[data-sheet], [role="dialog"], .modal, .toast, [data-standby]') ?? null;
        // something outside a scroll area over its content (the level badge over the list's last row)
        // is fine while the area can still scroll the text clear
        const scrollsClear = scroller && top && !scroller.contains(top) && scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 1;
        if (top && top !== el && !el.contains(top) && !top.contains(el) && !top.closest(ignore) && layer(top) === layer(el) && !scrollsClear) {
          item('covered', { by: pathOf(top) });
        }
      }
      for (const n of [rootEl, ...rootEl.querySelectorAll('*')]) {
        if (!n.scrollTop && !n.scrollLeft) continue;
        const ns = getComputedStyle(n);
        if (!scrolls(ns.overflowX) && !scrolls(ns.overflowY)) out.push({ kind: 'shifted', text: '', path: pathOf(n) || rootSel, by: [n.scrollLeft, n.scrollTop].map(Math.round).join(', ') });
      }
      return out;
    },
    { rootSel: root, ignore },
  );
}

/** Every n-th state, so the walks of one list run in parallel. */
export const chunk = (list, i, n) => list.filter((_, k) => k % n === i);

export const LANDSCAPES = ['landscape-lh', 'landscape-rh', 'landscape-lh-flipped', 'landscape-rh-flipped'];

/**
 * Visit each state in each orientation (all four landscapes unless given), audit the layout and take
 * a screenshot (P4-02a/b; P4-03 runs it in German, portrait and landscape).
 * `audit` takes another check for the same walk (alignment.js, P4-12).
 * STATES: [name, route, level, step?] — step(page) brings the screen into the state.
 * @returns {Promise<Record<string, object[]|string>>} findings per `name--orientation`
 */
export async function landscapeWalk(page, testInfo, STATES, { open, hideDev, orientations = LANDSCAPES, lang = 'en', audit = auditLayout }) {
  const report = {};
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(20_000); // page loads slow down when many workers run
  for (const orientation of orientations) {
    for (const [name, route, level, step] of STATES) {
      const key = `${name}--${orientation}`;
      // a fresh start for every state: earlier states saved data (formats, passwords) in this browser
      await page.goto('/src/data/meta.json');
      await page.evaluate(() => localStorage.clear());
      await open(page, route, { level, orientation, lang });
      await hideDev(page);
      if (step) await step(page).catch((e) => (report[`${key}-error`] = String(e).slice(0, 160)));
      await page.waitForTimeout(300);
      await page.evaluate(() => document.fonts.ready.then(() => true));
      report[key] = await audit(page);
      await page.screenshot({ path: testInfo.outputPath(`${key}.png`) });
    }
  }
  if (process.env.AUDIT_OUT) (await import('node:fs')).writeFileSync(process.env.AUDIT_OUT, JSON.stringify(report, null, 1));
  return report;
}
