/**
 * Alignment audit inside the page (P4-12): finds content that sits askew.
 *
 *   const issues = await auditAlignment(page);   // [{ kind, path, text, by, … }]
 *
 * kinds
 * - margin: the outermost cards, fields and buttons of a page keep PAGE px to both sides of the area
 * - edge:   boxes stacked in one column share their left and right edges; so do the texts that start
 *           the rows of a list
 * - gap:    equal items (rows, tiles, keys, chips, buttons) have equal gaps and equal sizes across
 * - centre: an icon or label that is centred by its box really is, measured on the drawn letters
 *           (cap height) and on the icon's box, sideways and up and down
 * - inset:  the label of a button keeps INSET px to its sides
 * - line:   an icon beside a one-line label stands on the middle of its letters
 *
 * Measured in CSS px of the unturned page; the 180° variants are the same layout turned.
 */
export const PAGE = 16;
export const INSET = 8;

/**
 * Deviations that stay, with the reason. `most` is the largest deviation it covers in px.
 */
export const EXCEPTIONS = [
  { kind: 'centre', side: 'y', icon: 'menu', most: 2.5, why: 'icon drawing: three lines with more room below than above; same 32 px box and caption as Back' },
  { kind: 'line', icon: 'useradd', most: 2.5, why: 'icon drawing: the person stands low in its 24 px box' },
  { kind: 'line', icon: 'usb', most: 2, why: 'icon drawing: the plug stands low in its 24 px box' },
  { kind: 'line', icon: 'chevron', path: /action=template/, most: 1.5, why: 'the ParamID beside it is set in the code font, whose digits stand 1 px higher in the line' },
  { kind: 'edge', side: 'text', path: /action=openUser/, most: 2, why: 'user list: the level is centred in its round badge, and "L1" is narrower than "L2" to "L4"' },
  { kind: 'margin', side: 'left', path: /quicklinks/, most: 400, why: 'landscape Home: the start column stands to the left of the cards (DT-11, DT-34)' },
  { kind: 'margin', side: 'right', path: /mgmt=/, most: 400, why: 'landscape, account of another administrator: no parameter lists, so the right column is empty' },
];
const kept = (i) => EXCEPTIONS.some((e) => e.kind === i.kind && (!e.side || e.side === i.side) && (!e.icon || e.icon === i.icon) && (!e.path || e.path.test(i.path)) && Math.abs(i.by) <= e.most);

export async function auditAlignment(page, { root = '.hmi', ignore = '[data-dev], #dev-panel, .sr-only', margin = PAGE } = {}) {
  const found = await page.evaluate(
    ({ rootSel, ignore, margin, inset }) => {
      const out = [];
      const rootEl = document.querySelector(rootSel) ?? document.body;
      const px = (v) => parseFloat(v) || 0;
      const round = (v) => Math.round(v * 10) / 10;
      const styles = new Map();
      const css = (el) => {
        if (!styles.has(el)) styles.set(el, getComputedStyle(el));
        return styles.get(el);
      };
      const rect = (el) => el.getBoundingClientRect();
      const nameOf = (el) => {
        const d = [...el.attributes].filter((a) => a.name.startsWith('data-') && a.name !== 'data-cmp-props').map((a) => `[${a.name.slice(5)}${a.value ? `=${a.value}` : ''}]`)[0];
        return el.tagName.toLowerCase() + (d ?? (el.classList?.[0] ? `.${el.classList[0]}` : ''));
      };
      const pathOf = (el) => {
        const p = [];
        for (let n = el; n && n !== rootEl && p.length < 3; n = n.parentElement) p.unshift(nameOf(n));
        return p.join(' > ');
      };
      const textOf = (el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
      const shown = (el) => {
        if (el.closest(ignore)) return false;
        const s = css(el);
        const r = rect(el);
        return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0.5 && r.height > 0.5;
      };
      // a sheet, dialog or stand-by layer covers the page: only the top layer is looked at (and the bars)
      const layers = [...rootEl.querySelectorAll('[data-sheet], .modal, [data-error-overlay], [data-standby]')].filter(shown);
      const top = layers.at(-1) ?? rootEl;
      const all = [...top.querySelectorAll('*')].filter((el) => !el.closest('svg svg, defs') && shown(el) && !(el.closest('svg') && el.tagName !== 'svg'));
      const flow = (el) => !['absolute', 'fixed'].includes(css(el).position);
      const drawn = (el) => {
        const s = css(el);
        const fill = (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent') || s.backgroundImage !== 'none';
        return fill || s.boxShadow !== 'none' || (px(s.borderLeftWidth) > 0 && px(s.borderRightWidth) > 0 && px(s.borderTopWidth) > 0);
      };
      const vertical = (el) => css(el).writingMode.startsWith('vertical');

      // ---- what is drawn: letters from cap height to baseline, icons by their box
      const canvas = document.createElement('canvas').getContext('2d');
      const metrics = new Map();
      const fontOf = (el) => {
        const s = css(el);
        const key = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
        if (!metrics.has(key)) {
          canvas.font = key;
          const m = canvas.measureText('H');
          metrics.set(key, { asc: m.fontBoundingBoxAscent, cap: m.actualBoundingBoxAscent });
        }
        return metrics.get(key);
      };
      const letters = (el) => {
        let box = null;
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let t = walker.nextNode(); t; t = walker.nextNode()) {
          if (!t.textContent.trim() || !shown(t.parentElement)) continue;
          let placed = false; // text placed on its own (the user name under the badge) is not part of the box
          for (let n = t.parentElement; n && n !== el; n = n.parentElement) if (!flow(n)) placed = true;
          if (placed) continue;
          const f = fontOf(t.parentElement);
          const range = document.createRange();
          const raw = t.textContent;
          range.setStart(t, raw.length - raw.trimStart().length);
          range.setEnd(t, raw.trimEnd().length);
          const spacing = px(css(t.parentElement).letterSpacing);
          for (const r of range.getClientRects()) {
            if (r.width < 0.5) continue;
            const base = r.top + f.asc;
            const l = { left: r.left, right: r.right - spacing, top: base - f.cap, bottom: base, lines: 1 };
            if (!box) box = l;
            else {
              if (l.top > box.bottom - 2) box.lines += 1;
              box.left = Math.min(box.left, l.left);
              box.right = Math.max(box.right, l.right);
              box.top = Math.min(box.top, l.top);
              box.bottom = Math.max(box.bottom, l.bottom);
            }
          }
        }
        return box;
      };
      // an icon by its strokes, not by its box: the art leaves different room on each side
      const inkOf = (svg) => {
        const use = svg.querySelector('use');
        const m = use?.getScreenCTM();
        if (!m) return rect(svg);
        const b = use.getBBox();
        const pts = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].map(([x, y]) => new DOMPoint(x, y).matrixTransform(m));
        return { left: Math.min(...pts.map((p) => p.x)), right: Math.max(...pts.map((p) => p.x)), top: Math.min(...pts.map((p) => p.y)), bottom: Math.max(...pts.map((p) => p.y)) };
      };
      const mid = (r) => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });

      // ---- margin
      const area = rootEl.querySelector('.hmi__main');
      if (area && !top.matches('.modal, [data-standby]')) {
        const a = rect(area);
        const boxes = all.filter((el) => (area.contains(el) || layers.includes(top)) && (drawn(el) || el.tagName === 'BUTTON' || el.matches('[data-tiles]')) && !el.closest('header, .home__banner, .home__center, .sheet__backdrop, .scroll-hint__more, .toast'));
        const scrollX = (el) => { for (let n = el.parentElement; n && n !== top; n = n.parentElement) if (['auto', 'scroll'].includes(css(n).overflowX) && n.scrollWidth > n.clientWidth + 1) return true; return false; };
        const outer = boxes.filter((el) => rect(el).width < a.width - 2 && !scrollX(el) && !boxes.some((o) => o !== el && o.contains(el) && rect(o).width < a.width - 2));
        if (outer.length) {
          const l = outer.reduce((m, el) => (rect(el).left < rect(m).left ? el : m));
          const r = outer.reduce((m, el) => (rect(el).right > rect(m).right ? el : m));
          const gl = rect(l).left - a.left;
          const gr = a.right - rect(r).right;
          const centred = Math.abs(gl - gr) <= 1 && gl > margin; // a message or logo in the middle of the page
          if (!centred && Math.abs(gl - margin) > 1) out.push({ kind: 'margin', side: 'left', by: round(gl), path: pathOf(l), text: textOf(l) });
          if (!centred && Math.abs(gr - margin) > 1) out.push({ kind: 'margin', side: 'right', by: round(gr), path: pathOf(r), text: textOf(r) });
        }
      }

      // ---- edges and gaps among the children of one parent
      const same = (a, b) => a.tagName === b.tagName && (a.dataset.cmp ?? '') === (b.dataset.cmp ?? '') && (a.classList[0] ?? '') === (b.classList[0] ?? '');
      for (const parent of all.filter((el) => el.tagName !== 'svg')) {
        const kids = [...parent.children].filter((k) => all.includes(k) && flow(k) && k.tagName !== 'svg');
        if (kids.length < 2) continue;
        // a wrapped line starts below the first item of the line before; centred columns have no common edge
        const wraps = css(parent).flexWrap === 'wrap' || css(parent).display.includes('grid');
        const boxes = css(parent).alignItems === 'center' && css(parent).flexDirection.startsWith('column') ? [] : kids.filter(drawn).filter((k, i, a) => !wraps || i === 0 || rect(k).top >= rect(a[i - 1]).bottom - 1);
        for (let i = 1; i < boxes.length; i++) {
          const [p, q] = [rect(boxes[i - 1]), rect(boxes[i])];
          const stacked = q.top >= p.bottom - 1;
          const beside = q.left >= p.right - 1;
          if (stacked && !beside && Math.min(p.right, q.right) - Math.max(p.left, q.left) > 0) {
            if (Math.abs(p.left - q.left) > 1) out.push({ kind: 'edge', side: 'left', by: round(q.left - p.left), path: pathOf(boxes[i]), text: textOf(boxes[i]) });
            else if (!wraps && Math.abs(p.right - q.right) > 1 && Math.min(p.width, q.width) > rect(parent).width * 0.6) out.push({ kind: 'edge', side: 'right', by: round(q.right - p.right), path: pathOf(boxes[i]), text: textOf(boxes[i]) });
          }
        }
        // runs of equal items
        const run = kids.filter((k) => same(k, kids[0]));
        if (run.length === kids.length && kids.length > 2) {
          const gaps = { x: [], y: [] };
          for (let i = 1; i < run.length; i++) {
            const [p, q] = [rect(run[i - 1]), rect(run[i])];
            if (q.left >= p.right - 1 && q.top < p.bottom - 1) gaps.x.push(q.left - p.right);
            else if (q.top >= p.bottom - 1) gaps.y.push(q.top - Math.max(...run.slice(0, i).map((k) => rect(k).bottom)));
          }
          for (const d of ['x', 'y']) {
            const spread = Math.max(...gaps[d]) - Math.min(...gaps[d]);
            if (gaps[d].length > 1 && spread > 1 && !(d === 'x' && css(parent).justifyContent.startsWith('space'))) out.push({ kind: 'gap', side: d, by: gaps[d].map(round).join(' '), path: pathOf(parent), text: textOf(parent) });
          }
        }
      }
      // rows of a list: the texts at the left start on one line (indented rows are marked)
      for (const list of all.filter((el) => el.tagName !== 'svg' && el.tagName !== 'NAV')) {
        const rows = [...list.children].filter((k) => all.includes(k) && rect(k).width > rect(list).width - 4 && flow(k) && k.matches('[data-cmp], [data-action], [data-err], .io-header')).filter((k, i, a) => i === 0 || rect(k).top - rect(a[i - 1]).bottom < 2);
        if (rows.length < 3) continue;
        const starts = rows
          .filter((r) => !r.querySelector('[data-indent-mark]') && !r.matches('[data-list-end], .list-end'))
          .map((r) => ({ r, l: letters(r) }))
          .filter((x) => x.l);
        const count = new Map();
        for (const s of starts) count.set(Math.round(s.l.left), (count.get(Math.round(s.l.left)) ?? 0) + 1);
        const main = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
        for (const s of starts) if (Math.abs(s.l.left - main) > 1.5 && Math.abs(s.l.left - main) < 24) out.push({ kind: 'edge', side: 'text', by: round(s.l.left - main), path: pathOf(s.r), text: textOf(s.r) });
      }

      // ---- centring inside a box
      for (const box of all) {
        if (box.tagName === 'svg' || vertical(box)) continue;
        const s = css(box);
        const small = rect(box).height <= 130;
        if (!small || !drawn(box) && !box.matches('button')) continue;
        const kids = [...box.children].filter((k) => shown(k) && flow(k));
        // a card's inner surface is judged instead of its ring
        if (kids.length === 1 && kids[0].tagName !== 'svg' && rect(kids[0]).height > rect(box).height * 0.9 && !css(box).display.includes('flex')) continue;
        const text = letters(box);
        const flex = s.display.includes('flex');
        const grid = s.display.includes('grid');
        const button = box.tagName === 'BUTTON' && !flex && !grid;
        const column = flex && s.flexDirection.startsWith('column');
        const byX = (flex && (column ? s.alignItems : s.justifyContent) === 'center') || (grid && s.justifyItems === 'center') || (!flex && !grid && s.textAlign === 'center');
        const byY = (flex && (column ? s.justifyContent : s.alignItems) === 'center') || (grid && s.alignItems === 'center') || button || (!flex && !grid && rect(box).height < 48 && !kids.some((k) => css(k).display === 'block'));
        const svgs = [...box.querySelectorAll('svg')].filter(shown).map(column ? inkOf : rect);
        const r = rect(box);
        const parts = [...svgs, ...(text ? [text] : [])];
        if (!parts.length) continue;
        const u = parts.reduce((m, p) => ({ left: Math.min(m.left, p.left), right: Math.max(m.right, p.right), top: Math.min(m.top, p.top), bottom: Math.max(m.bottom, p.bottom) }), { left: 1e9, right: -1e9, top: 1e9, bottom: -1e9 });
        const c = mid(u);
        const b = mid(r);
        if (byX && Math.abs(c.x - b.x) > 1) out.push({ kind: 'centre', side: 'x', by: round(c.x - b.x), path: pathOf(box), text: textOf(box) });
        if (byY && !(text?.lines > 1) && Math.abs(c.y - b.y) > 1) out.push({ kind: 'centre', side: 'y', by: round(c.y - b.y), icon: box.querySelector('svg')?.dataset.icon, path: pathOf(box), text: textOf(box), size: round(r.height) });
      }

      // ---- values and arrows of parameter rows end on one line, also from card to card
      const ends = [...top.querySelectorAll('[data-row]')].filter(shown).map((r) => ({ r, svg: [...r.querySelectorAll('svg')].filter(shown).at(-1) })).filter((x) => x.svg && ['chevron', 'lock'].includes(x.svg.dataset.icon));
      for (const x of ends) {
        const d = rect(x.svg).right - rect(ends[0].svg).right;
        if (Math.abs(d) > 1 && Math.abs(rect(x.r).right - rect(ends[0].r).right) <= 1) out.push({ kind: 'edge', side: 'value', by: round(d), path: pathOf(x.r), text: textOf(x.r) });
      }

      // ---- rows: what they hold stands in their middle
      for (const row of all.filter((el) => el.tagName !== 'svg' && css(el).display.includes('flex') && !css(el).flexDirection.startsWith('column') && px(css(el).minHeight) >= 40 && !vertical(el))) {
        const kids = [...row.children].filter((k) => shown(k) && flow(k)).map(rect);
        if (!kids.length) continue;
        const r = rect(row);
        const above = Math.min(...kids.map((k) => k.top)) - r.top - px(css(row).borderTopWidth);
        const below = r.bottom - px(css(row).borderBottomWidth) - Math.max(...kids.map((k) => k.bottom));
        if (Math.abs(above - below) > 3) out.push({ kind: 'centre', side: 'row', by: round((above - below) / 2), path: pathOf(row), text: textOf(row) });
      }

      // ---- a label keeps INSET px to the sides of its button
      for (const b of all.filter((el) => el.tagName === 'BUTTON' && drawn(el) && !el.matches('.key') && !vertical(el))) {
        const parts = [letters(b), ...[...b.querySelectorAll('svg')].filter(shown).map(rect)].filter(Boolean);
        if (!parts.length || rect(b).width < 100) continue;
        const room = Math.min(...parts.map((p) => p.left)) - rect(b).left;
        const room2 = rect(b).right - Math.max(...parts.map((p) => p.right));
        if (Math.min(room, room2) < inset) out.push({ kind: 'inset', by: round(Math.min(room, room2)), path: pathOf(b), text: textOf(b) });
      }

      // ---- icon and label on one line
      for (const svg of all.filter((el) => el.tagName === 'svg')) {
        const row = svg.parentElement;
        const s = css(row);
        if (!(s.display.includes('flex') && !s.flexDirection.startsWith('column')) || vertical(row)) continue;
        for (const k of [svg.previousElementSibling, svg.nextElementSibling]) {
          if (!k || k.tagName === 'svg' || !shown(k)) continue;
          const l = letters(k);
          if (!l || l.lines > 1 || k.children.length > 1) continue;
          const d = mid(inkOf(svg)).y - mid(l).y;
          if (Math.abs(d) > 1) out.push({ kind: 'line', by: round(d), icon: svg.dataset.icon, path: pathOf(svg), text: textOf(k) });
        }
      }
      return out;
    },
    { rootSel: root, ignore, margin, inset: INSET },
  );
  return found.filter((i) => !kept(i));
}
