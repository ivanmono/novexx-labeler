/**
 * WCAG contrast audit inside the page (P4-01a, P4-10): text, icons and the drawn parts of controls,
 * each against the colour actually behind it.
 *
 *   const { issues, counts } = await audit(page, { kinds: ['text', 'icon', 'control'] });
 *
 * Background: composited down the ancestor chain in paint order (colour, then gradient on top; alpha
 * and opacity respected). The page's radial gradient is evaluated where the element sits; any other
 * gradient counts by its lightest and darkest stop, whichever reads worse.
 * Colours are resolved through a canvas, so oklab(), color(srgb …) and color-mix() all work.
 *
 * What is measured, and what it needs:
 *   text     every visible text node: 4.5:1; large text (≥ 24 px, or ≥ 18.66 px bold) and lone symbols 3:1
 *   icon     every sprite icon: 3:1 (WCAG 1.4.11)
 *   control  3:1 — every shape without content (status dots, stripes, bars, switch knobs, slider fill),
 *            every box with a border of 2 px or more all round (radio marks), switch tracks, the slider
 *            thumb, entry fields and the unlabelled space key. A shape passes by its border or its
 *            fill, whichever reads better; a new component is measured without being registered here.
 *
 * Not measured: disabled controls (WCAG exempts them) and the decoration in DECORATION. Buttons that
 * carry a text label or an icon are identified by it, so their fill is not measured. Known low values
 * that stay are in EXCEPTIONS, each with its reason.
 *
 * Long screens are scrolled through step by step; each step is audited.
 */

/** Shapes that carry no meaning: [selector, reason]. */
export const DECORATION = [
  ['.h-px, .list-end span', 'rule beside the "End of list" text'],
  ['.slider__ticks span', 'tick marks; value, minimum and maximum are written out'],
  ['.slider__thumb-inner', 'inside of the thumb, measured with it as one shape'],
  ['.sheet__grip', 'grip mark; the sheet closes with its close button'],
  ['.start-spill, .start-bloom', 'light around the start button; the state is written below it'],
];

/** Findings that stay: { kind, match(issue), reason }. */
export const EXCEPTIONS = [
  {
    kind: 'control',
    match: (i) => /\bstatus-dot\b/.test(i.cls),
    reason: 'dot beside its written state; docx §5.2 keeps the status hue the same in both themes',
  },
  {
    kind: 'control',
    match: (i) => /\bnav-bar__line\b/.test(i.cls),
    reason: 'repeats the state written in the status bar; same hue rule (docx §5.2)',
  },
  {
    kind: 'control',
    match: (i) => /\bslider__fill\b/.test(i.cls),
    reason: 'light: yellow and green thirds (DT-45); the outlined thumb and the written value show the position',
  },
];

const WAIT_THEME = 200; // colour transitions are at most 120 ms

export async function audit(page, { root = 'body', kinds = ['text'] } = {}) {
  return page.evaluate(
    async ({ rootSel, kinds, decoration }) => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 1;
      const c2 = cv.getContext('2d', { willReadFrequently: true });
      const cache = new Map();
      const rgba = (css) => {
        if (!cache.has(css)) {
          c2.clearRect(0, 0, 1, 1);
          c2.fillStyle = '#000';
          c2.fillStyle = css;
          c2.fillRect(0, 0, 1, 1);
          const [r, g, b, a] = c2.getImageData(0, 0, 1, 1).data;
          cache.set(css, [r, g, b, a / 255]);
        }
        return cache.get(css);
      };
      const fade = (c, o) => [c[0], c[1], c[2], c[3] * o];
      const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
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
      const COLOUR = /(?:rgba?|oklab|oklch|color|hsla?)\([^)]*\)|#[0-9a-f]{3,8}/gi;
      const colours = (s) => (s && s !== 'none' ? (s.match(COLOUR) ?? []).map(rgba) : []);
      const extremes = (list) => {
        const s = [...list].sort((a, b) => lum(a) - lum(b));
        return s.length > 1 ? [s[0], s[s.length - 1]] : s;
      };

      const opacityOf = (el) => {
        let o = 1;
        for (let n = el; n && n.nodeType === 1; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
        return o;
      };
      /** Colours of the page's radial gradient under a rectangle: nearest and farthest from its centre. */
      const radialAt = (img, stops, r) => {
        const g = img.match(/^radial-gradient\(([\d.]+)% ([\d.]+)% at ([\d.]+)% ([\d.]+)%/);
        const box = document.querySelector('.hmi')?.getBoundingClientRect(); // editor pages line up with it
        if (!g || !box || stops.length !== 2) return stops;
        const [rx, ry, cx, cy] = [box.width, box.height, box.width, box.height].map((d, i) => (d * Number(g[i + 1])) / 100);
        const [x, y] = [box.left + cx, box.top + cy];
        const at = (px, py) => Math.min(1, Math.hypot((px - x) / rx, (py - y) / ry));
        const near = at(Math.max(r.left, Math.min(x, r.right)), Math.max(r.top, Math.min(y, r.bottom)));
        const far = Math.max(at(r.left, r.top), at(r.right, r.top), at(r.left, r.bottom), at(r.right, r.bottom));
        return [near, far].map((t) => stops[0].map((v, i) => v + (stops[1][i] - v) * t));
      };
      /** Background layers behind the content, bottom first. A layer that only shows as the border
       *  (clipped to the border box under one clipped to the padding box) is left out. */
      const layersOf = (cs) => {
        const layers = cs.backgroundImage.split(/,\s*(?=(?:repeating-)?(?:linear|radial|conic)-gradient\(|url\(|none)/);
        const clips = cs.backgroundClip.split(/,\s*/);
        const clip = (i) => clips[i % clips.length];
        const inner = layers.some((_, i) => clip(i) === 'padding-box');
        return layers.filter((_, i) => !(inner && clip(i) === 'border-box')).reverse();
      };
      const paint = (n, under, rect) => {
        const cs = getComputedStyle(n);
        const op = opacityOf(n);
        const col = fade(rgba(cs.backgroundColor), op);
        let out = col[3] > 0 ? under.map((u) => over(col, u)) : under;
        for (const layer of layersOf(cs)) {
          const stops = radialAt(layer, colours(layer), rect);
          if (stops.length) out = extremes(out.flatMap((u) => stops.map((s) => over(fade(s, op), u))));
        }
        return extremes(out);
      };
      /** Colours behind the content of `el` (its own background included): darkest and lightest. */
      const behind = (el, rect = el.getBoundingClientRect()) => {
        const chain = [];
        for (let n = el; n && n.nodeType === 1; n = n.parentElement) chain.push(n);
        return chain.reverse().reduce((bg, n) => paint(n, bg, rect), [[255, 255, 255, 1]]);
      };
      /** Worst reading of a colour (alpha allowed) on the given backgrounds. */
      const worst = (col, bgs) =>
        bgs
          .map((bg) => {
            const fg = over(col, bg);
            return { ratio: ratio(fg, bg), fg, bg };
          })
          .reduce((a, b) => (b.ratio < a.ratio ? b : a));
      const best = (list) => list.reduce((a, b) => (b.ratio > a.ratio ? b : a));

      const root = document.querySelector(rootSel) ?? document.body;
      const skip = (el) => !!el.closest('[data-sprite],#dev-panel,script,style');
      const disabled = (el) => !!el.closest('[aria-disabled="true"],[disabled],.opacity-40,.opacity-50');
      const visible = (el) => {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return false;
        let [l, t, rt, b] = [Math.max(0, r.left), Math.max(0, r.top), Math.min(innerWidth, r.right), Math.min(innerHeight, r.bottom)];
        for (let n = el.parentElement; n && n !== document.documentElement; n = n.parentElement) {
          if (getComputedStyle(n).overflow === 'visible') continue;
          const p = n.getBoundingClientRect();
          [l, t, rt, b] = [Math.max(l, p.left), Math.max(t, p.top), Math.min(rt, p.right), Math.min(b, p.bottom)];
        }
        if (rt - l < 1 || b - t < 1) return false;
        return getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden]') && opacityOf(el) >= 0.05;
      };
      const rgb = (c) => `rgb(${c.slice(0, 3).map(Math.round).join(',')})`;
      const pathOf = (el) => {
        const path = [];
        for (let n = el; n && n !== root && path.length < 4; n = n.parentElement) {
          const d = [...n.attributes].find((a) => a.name.startsWith('data-') && a.name !== 'data-cmp-props');
          path.unshift(n.tagName.toLowerCase() + (d ? `[${d.name}${d.value ? `=${d.value}` : ''}]` : ''));
        }
        return path.join(' > ');
      };

      const issues = new Map();
      const measured = { text: new Set(), icon: new Set(), control: new Set() };
      const check = (kind, el, what, m, need) => {
        measured[kind].add(el);
        if (m.ratio + 0.005 >= need) return;
        const i = {
          kind,
          what,
          ratio: Math.round(m.ratio * 100) / 100,
          need,
          fg: rgb(m.fg),
          bg: rgb(m.bg),
          cls: el.className?.baseVal ?? el.className ?? '',
          path: pathOf(el),
        };
        issues.set(`${kind}|${what}|${i.fg}|${i.bg}|${i.path}`, i);
      };

      const textRect = (t) => {
        const range = document.createRange();
        range.selectNodeContents(t);
        return range.getBoundingClientRect();
      };
      const texts = () => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const seen = new Set();
        for (let t = walker.nextNode(); t; t = walker.nextNode()) {
          const s = t.textContent.trim();
          const el = t.parentElement;
          if (!s || !el || seen.has(el)) continue;
          seen.add(el);
          if (skip(el) || disabled(el) || !visible(el)) continue;
          const cs = getComputedStyle(el);
          const size = parseFloat(cs.fontSize);
          const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
          const symbol = /^[^\p{L}\p{N}]{1,2}$/u.test(s); // ★, ✓, • are graphics
          check('text', el, s.slice(0, 40), worst(fade(rgba(cs.color), opacityOf(el)), behind(el, textRect(t))), large || symbol ? 3 : 4.5);
        }
      };

      const icons = () => {
        for (const el of root.querySelectorAll('svg.icon')) {
          if (skip(el) || disabled(el) || !visible(el)) continue;
          const col = fade(rgba(getComputedStyle(el).color), opacityOf(el));
          check('icon', el, el.dataset.icon ?? 'icon', worst(col, behind(el.parentElement, el.getBoundingClientRect())), 3);
        }
      };

      const SIDES = ['Top', 'Right', 'Bottom', 'Left'];
      /** Border and fill of a shape against what surrounds it; the better of the two identifies it. */
      const shape = (el, { ring = false } = {}) => {
        const cs = getComputedStyle(el);
        const op = opacityOf(el);
        const rect = el.getBoundingClientRect();
        const out = behind(el.parentElement, rect);
        const readings = [];
        const add = (c) => c[3] > 0 && readings.push(worst(fade(c, op), out));
        add(rgba(cs.backgroundColor));
        // a line fading out at its ends reads by its strongest stop
        const stops = colours(cs.backgroundImage);
        if (stops.length) {
          const m = stops.filter((s) => s[3] > 0).map((s) => worst(fade(s, op), out));
          if (m.length) readings.push(ring ? m.reduce((a, b) => (b.ratio < a.ratio ? b : a)) : best(m));
        }
        for (const s of SIDES) if (parseFloat(cs[`border${s}Width`]) >= 1 && cs[`border${s}Style`] !== 'none') add(rgba(cs[`border${s}Color`]));
        if (ring && /inset/.test(cs.boxShadow)) colours(cs.boxShadow).slice(0, 1).forEach(add);
        // gradient-ring shapes: the inner surface against the outside counts as the fill
        if (ring && el.firstElementChild && stops.length) {
          const inner = paint(el.firstElementChild, behind(el), rect);
          const m = inner.flatMap((i) => out.map((bg) => ({ ratio: ratio(i, bg), fg: i, bg })));
          readings.push(m.reduce((a, b) => (b.ratio < a.ratio ? b : a)));
        }
        return readings.length ? best(readings) : null;
      };
      const RINGS = [
        ['.hmi-switch__track', 'switch track'],
        ['.slider__thumb', 'slider thumb'],
        ['.field-border, [data-cmp="Input"] .card-border', 'entry field'],
        ['[data-key="␣"]', 'space key'],
      ];
      const decorative = decoration.map(([sel]) => sel).join(',');
      const controls = () => {
        const done = new Set();
        const one = (el, what, opts) => {
          if (done.has(el) || skip(el) || disabled(el) || !visible(el) || el.matches(decorative)) return;
          done.add(el);
          const m = shape(el, opts);
          if (m) check('control', el, what, m, 3);
        };
        for (const [sel, what] of RINGS) for (const el of root.querySelectorAll(sel)) one(el, what, { ring: true });
        for (const el of root.querySelectorAll('*')) {
          if (el.closest('svg') || /^(IMG|INPUT|CANVAS|SCRIPT|STYLE|LINK|BR)$/.test(el.tagName)) continue;
          if (el.textContent.trim()) continue; // identified by its label
          if (!el.childElementCount) one(el, 'mark');
          else if (getComputedStyle(el).borderStyle !== 'none' && SIDES.every((s) => parseFloat(getComputedStyle(el)[`border${s}Width`]) >= 2)) one(el, 'outline');
        }
      };

      const pass = () => {
        if (kinds.includes('text')) texts();
        if (kinds.includes('icon')) icons();
        if (kinds.includes('control')) controls();
      };
      const settle = () => new Promise((r) => setTimeout(r, 30));
      // measure the resting state, not a fade halfway through
      const still = document.createElement('style');
      still.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}';
      document.head.append(still);
      await settle();
      pass();
      let steps = 0;
      const scrollers = [...root.querySelectorAll('*')].filter(
        (n) => n.scrollHeight > n.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(n).overflowY) && visible(n),
      );
      for (const n of scrollers) {
        const start = n.scrollTop;
        const max = n.scrollHeight - n.clientHeight;
        const step = Math.max(40, n.clientHeight * 0.85);
        for (let y = 0; ; y += step) {
          n.scrollTop = Math.min(y, max);
          await settle();
          pass();
          steps++;
          if (y >= max) break;
        }
        n.scrollTop = start;
      }
      still.remove();
      return {
        issues: [...issues.values()],
        counts: { text: measured.text.size, icon: measured.icon.size, control: measured.control.size, steps },
      };
    },
    { rootSel: root, kinds, decoration: DECORATION },
  );
}

const excepted = (i) => EXCEPTIONS.some((x) => x.kind === i.kind && x.match(i));

/** States of the first audits that the shared Phase 1-2 list does not have. */
export const EXTRA_STATES = [
  ['home-warning', 'home', 2, async (p) => p.evaluate(() => window.__hmi.set('state', 'warning'))],
  ['home-messages', 'home', 2, async (p) => { await p.evaluate(() => window.__hmi.set('state', 'alarm')); await p.locator('[data-action="errors"]').click(); }],
  ['menu-root-l3', 'screen/root', 3],
  ['list-label-l3', 'screen/label', 3],
  ['toast-reject', 'screen/hmi', 1, async (p) => p.evaluate(() => window.__hmi.ctx.toast.reject('Needs access level 3'))],
];

/** Every n-th state, so the audits of one list run in parallel. */
export const chunk = (list, i, n) => list.filter((_, k) => k % n === i);

/**
 * Visit each state, audit it in every theme asked for and take a screenshot (`shots`).
 * STATES: [name, route, level, step?] — step(page) brings the screen into the state.
 * @returns {Promise<{ failing: Record<string, object[]|string>, counts: object }>} findings per
 *   `<state>--<theme>` without the listed exceptions; a step that fails counts as a finding
 */
export async function walk(page, testInfo, STATES, { open, hideDev, themes = ['dark'], kinds = ['text'], shots = true }) {
  const failing = {};
  const total = { text: 0, icon: 0, control: 0, steps: 0 };
  const all = [];
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(20_000); // page loads slow down when many workers run
  for (const [name, route, level, step] of STATES) {
    await page.goto('about:blank');
    await open(page, route, { level, theme: themes[0] });
    await hideDev(page);
    if (step) await step(page).catch((e) => (failing[`${name}-error`] = String(e).slice(0, 160)));
    await page.waitForTimeout(350);
    for (const theme of themes) {
      if (theme !== themes[0]) {
        // only the attribute: the app re-mounts the screen on a theme change and the state would be lost
        await page.evaluate((v) => (document.documentElement.dataset.theme = v), theme);
        await page.waitForTimeout(WAIT_THEME);
      }
      if (shots) await page.screenshot({ path: testInfo.outputPath(`${name}--${theme}.png`) });
      const { issues, counts } = await audit(page, { kinds });
      for (const k of Object.keys(total)) total[k] += counts[k];
      const open_ = issues.filter((i) => !excepted(i));
      if (open_.length) failing[`${name}--${theme}`] = open_;
      all.push(...issues.map((i) => ({ state: name, theme, ...i })));
    }
  }
  if (process.env.AUDIT_OUT) {
    const { writeFileSync } = await import('node:fs');
    writeFileSync(`${process.env.AUDIT_OUT}/${testInfo.testId}.json`, JSON.stringify(all));
  }
  return { failing, counts: total };
}
