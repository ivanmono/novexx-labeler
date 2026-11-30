/**
 * WCAG contrast audit inside the page (P4-01a): every visible text node's colour against the colour
 * actually behind it. Backgrounds are composited up the ancestor chain (alpha respected); a gradient
 * background counts by its darkest-for-light / lightest-for-dark stop, i.e. the worst case for the
 * text. Opacity on the element or its ancestors is applied to the text colour. Colours are resolved
 * through a canvas, so oklab(), color(srgb …) and color-mix() from Tailwind v4 all work.
 *
 *   const issues = await auditContrast(page);   // [{ text, ratio, need, fg, bg, path }]
 *
 * Large text (≥ 24 px, or ≥ 18.66 px and bold) needs 3:1, everything else 4.5:1. Disabled controls
 * (aria-disabled, opacity ≤ 0.45 from a disabled state) are reported separately: WCAG exempts them.
 */
export async function auditContrast(page, { root = '.hmi' } = {}) {
  return page.evaluate((rootSel) => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 1;
    const c2 = cv.getContext('2d', { willReadFrequently: true });
    const rgba = (css) => {
      c2.clearRect(0, 0, 1, 1);
      c2.fillStyle = '#000';
      c2.fillStyle = css;
      c2.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = c2.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const over = (top, under) => {
      const a = top[3] + under[3] * (1 - top[3]);
      if (!a) return [0, 0, 0, 0];
      return [0, 1, 2].map((i) => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a).concat(a);
    };
    const lum = ([r, g, b]) => {
      const f = (v) => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (a, b) => {
      const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (l1 + 0.05) / (l2 + 0.05);
    };
    const light = document.documentElement.dataset.theme === 'light';
    const gradientStops = (img) => (img.match(/(rgba?\([^)]*\)|oklab\([^)]*\)|color\([^)]*\)|#[0-9a-f]{3,8})/gi) ?? []).map(rgba);

    // background behind an element: composite from the root down
    const bgOf = (el) => {
      const chain = [];
      for (let n = el; n && n.nodeType === 1; n = n.parentElement) chain.push(n);
      let bg = [255, 255, 255, 1];
      for (const n of chain.reverse()) {
        const cs = getComputedStyle(n);
        const stops = cs.backgroundImage && cs.backgroundImage !== 'none' ? gradientStops(cs.backgroundImage) : [];
        if (stops.length) {
          // worst case for text: the stop closest to the text's own lightness side
          const pick = stops.reduce((w, s) => (light ? (lum(s) < lum(w) ? s : w) : lum(s) > lum(w) ? s : w));
          bg = over(pick, bg);
        }
        const col = rgba(cs.backgroundColor);
        if (col[3] > 0) bg = over(col, bg);
      }
      return bg;
    };
    const opacityOf = (el) => {
      let o = 1;
      for (let n = el; n && n.nodeType === 1; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
      return o;
    };
    const disabledOf = (el) => !!el.closest('[aria-disabled="true"],[disabled],.opacity-40,.opacity-50');

    const root = document.querySelector(rootSel) ?? document.body;
    const out = [];
    const seen = new Set();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const s = t.textContent.trim();
      if (!s) continue;
      const el = t.parentElement;
      if (!el || seen.has(el)) continue;
      seen.add(el);
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || el.closest('[hidden],[aria-hidden="true"]')) continue;
      const op = opacityOf(el);
      if (op < 0.05) continue;
      const bg = bgOf(el.parentElement ?? el);
      const ownBg = rgba(cs.backgroundColor);
      const base = ownBg[3] > 0 ? over(ownBg, bg) : bg;
      const fgRaw = rgba(cs.color);
      const fg = over([fgRaw[0], fgRaw[1], fgRaw[2], fgRaw[3] * op], base);
      const size = parseFloat(cs.fontSize);
      const bold = Number(cs.fontWeight) >= 700;
      const large = size >= 24 || (size >= 18.66 && bold);
      // a lone symbol (★, ✓, •) is a graphic: 3:1 (WCAG 1.4.11)
      const symbol = /^[^\p{L}\p{N}]{1,2}$/u.test(s);
      const need = large || symbol ? 3 : 4.5;
      const cr = ratio(fg, base);
      if (cr + 0.005 < need) {
        const path = [];
        for (let n = el; n && n !== root && path.length < 4; n = n.parentElement) {
          const d = [...n.attributes].filter((a) => a.name.startsWith('data-') && a.name !== 'data-cmp-props').map((a) => `${a.name}${a.value ? `=${a.value}` : ''}`)[0];
          path.unshift(n.tagName.toLowerCase() + (d ? `[${d}]` : ''));
        }
        out.push({
          text: s.slice(0, 40),
          ratio: Math.round(cr * 100) / 100,
          need,
          size,
          fg: `rgb(${fg.slice(0, 3).map(Math.round).join(',')})`,
          bg: `rgb(${base.slice(0, 3).map(Math.round).join(',')})`,
          cls: el.className?.baseVal ?? el.className ?? '',
          path: path.join(' > '),
          disabled: disabledOf(el),
        });
      }
    }
    return out;
  }, root);
}

/**
 * Visit each state in the light theme, audit it and take a screenshot (P4-01a/b).
 * STATES: [name, route, level, step?] — step(page) brings the screen into the state.
 * @returns {Promise<Record<string, object[]|string>>} findings per state (disabled ones dropped)
 */
export async function lightAudit(page, testInfo, STATES, { open, hideDev }) {
  const report = {};
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(20_000); // page loads slow down when many workers run
  for (const [name, route, level, step] of STATES) {
    await page.goto('about:blank');
    await open(page, route, { level, theme: 'light' });
    await page.evaluate(() => window.__hmi.set('theme', 'light'));
    await hideDev(page);
    if (step) await step(page).catch((e) => (report[`${name}-error`] = String(e).slice(0, 160)));
    await page.waitForTimeout(350);
    report[name] = (await auditContrast(page, { root: 'body' })).filter((i) => !i.disabled);
    await page.screenshot({ path: testInfo.outputPath(`${name}.png`) });
  }
  return report;
}
