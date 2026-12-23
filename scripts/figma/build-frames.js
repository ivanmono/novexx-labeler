/* global figma */
/**
 * Figma-side builder (runs inside the Desktop Bridge plugin via `figma_execute`).
 * Input: `CAPTURES` = [{ name, w, h, root }] produced by serialize-dom.js, `PAGE` = page name.
 * Output: one top-level frame per capture on PAGE, laid out in a row; frames with the same
 * name are replaced in place (position kept) unless they carry pluginData hmi.handEdited.
 *
 * Plain Plugin API only (no helper wrappers): set fontName before characters, async font loads.
 */
// eslint-disable-next-line no-unused-vars
async function buildFrames(CAPTURES, PAGE, { gap = 80, components = false } = {}) {
  // ---- colour parsing -------------------------------------------------------------------
  const parseColor = (s) => {
    if (!s) return null;
    let m = s.match(/rgba?\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\s*\)/);
    if (m) return { r: +m[1] / 255, g: +m[2] / 255, b: +m[3] / 255, a: m[4] == null ? 1 : +m[4] };
    m = s.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/);
    if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] == null ? 1 : +m[4] };
    m = s.match(/^#([0-9a-f]{6})$/i);
    if (m)
      return {
        r: parseInt(m[1].slice(0, 2), 16) / 255,
        g: parseInt(m[1].slice(2, 4), 16) / 255,
        b: parseInt(m[1].slice(4, 6), 16) / 255,
        a: 1,
      };
    m = s.match(/^okl(ab|ch)\(\s*([\d.]+)%?\s+(-?[\d.]+)\s+(-?[\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/);
    if (m) {
      // Tailwind's colour-mix output (bg-status-error/15 …): oklab/oklch → sRGB
      let L = +m[2],
        A = +m[3],
        B = +m[4];
      if (m[1] === 'ch') {
        const h = (B * Math.PI) / 180;
        [A, B] = [A * Math.cos(h), A * Math.sin(h)];
      }
      const l_ = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3,
        m_ = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3,
        s_ = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
      const gam = (x) =>
        Math.min(1, Math.max(0, x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055));
      return {
        r: gam(4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_),
        g: gam(-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_),
        b: gam(-0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_),
        a: m[5] == null ? 1 : +m[5],
      };
    }
    if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    return null;
  };
  const solid = (c) =>
    c && c.a > 0 ? { type: 'SOLID', color: { r: c.r, g: c.g, b: c.b }, opacity: c.a } : null;

  // split on commas that are not inside parentheses
  const splitTop = (s) => {
    const out = [];
    let depth = 0;
    let cur = '';
    for (const ch of s) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) {
        out.push(cur.trim());
        cur = '';
      } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  };
  const invert = ([[a, b, c], [d, e, f]]) => {
    const det = a * e - b * d;
    return [
      [e / det, -b / det, (b * f - c * e) / det],
      [-d / det, a / det, (c * d - a * f) / det],
    ];
  };
  // `tokens[i]` (from the serializer) binds stop i to a colour/gradient/* variable
  const parseStops = (parts, tokens = []) =>
    parts.map((p, i) => {
      const m = p.match(/^(.*?)(?:\s+([\d.]+)%)?$/);
      const c = parseColor(m[1].trim()) || { r: 0, g: 0, b: 0, a: 1 };
      const pos = m[2] != null ? +m[2] / 100 : i / Math.max(1, parts.length - 1);
      const stop = { position: pos, color: { r: c.r, g: c.g, b: c.b, a: c.a } };
      const v = tokens[i] && variables.get(tokens[i]);
      if (v) stop.boundVariables = { color: { type: 'VARIABLE_ALIAS', id: v.id } };
      return stop;
    });
  const gradientPaint = (css, w, h, tokens) => {
    let m = css.match(/^linear-gradient\((.*)\)$/);
    if (m) {
      const parts = splitTop(m[1]);
      let deg = 180;
      if (/deg$/.test(parts[0])) deg = parseFloat(parts.shift());
      else if (/^to /.test(parts[0])) {
        const d = parts.shift();
        deg = { 'to top': 0, 'to right': 90, 'to bottom': 180, 'to left': 270 }[d] ?? 180;
      }
      const th = (deg * Math.PI) / 180;
      const dir = { x: Math.sin(th), y: -Math.cos(th) };
      const len = Math.abs(w * dir.x) + Math.abs(h * dir.y);
      const s = { x: w / 2 - (dir.x * len) / 2, y: h / 2 - (dir.y * len) / 2 };
      // layer (0..1) → gradient space; the angle holds in pixels, so w and h scale each axis
      const ax = (w * dir.x) / len,
        ay = (h * dir.y) / len,
        bx = (-w * dir.y) / len,
        by = (h * dir.x) / len;
      return {
        type: 'GRADIENT_LINEAR',
        gradientTransform: [
          [ax, ay, -(s.x * dir.x + s.y * dir.y) / len],
          [bx, by, 0.5 - (bx + by) / 2],
        ],
        gradientStops: parseStops(parts, tokens),
      };
    }
    m = css.match(/^radial-gradient\((.*)\)$/);
    if (m) {
      const parts = splitTop(m[1]);
      let rx = 0.5,
        ry = 0.5,
        cx = 0.5,
        cy = 0.5;
      const head = parts[0];
      if (/closest-side/.test(head)) parts.shift();
      else if (/%|at /.test(head) && !parseColor(head.split(' ')[0])) {
        parts.shift();
        const size = head.match(/^([\d.]+)%\s+([\d.]+)%/);
        if (size) {
          rx = +size[1] / 100;
          ry = +size[2] / 100;
        }
        const at = head.match(/at\s+([\d.]+)%\s+([\d.]+)%/);
        if (at) {
          cx = +at[1] / 100;
          cy = +at[2] / 100;
        }
      }
      const M = [
        [2 * rx, 0, cx - rx],
        [0, 2 * ry, cy - ry],
      ];
      return {
        type: 'GRADIENT_RADIAL',
        gradientTransform: invert(M),
        gradientStops: parseStops(parts, tokens),
      };
    }
    return null;
  };
  const shadowEffects = (css) =>
    splitTop(css)
      .map((s) => {
        const col = s.match(/(rgba?\([^)]*\)|color\([^)]*\))/);
        const nums = s
          .replace(col ? col[0] : '', '')
          .replace('inset', '')
          .trim()
          .split(/\s+/)
          .map(parseFloat);
        const c = parseColor(col ? col[0] : 'rgba(0,0,0,0.25)');
        if (!c || c.a === 0 || nums.length < 2) return null;
        return {
          type: /\binset\b/.test(s) ? 'INNER_SHADOW' : 'DROP_SHADOW',
          color: { r: c.r, g: c.g, b: c.b, a: c.a },
          offset: { x: nums[0], y: nums[1] },
          radius: nums[2] || 0,
          spread: nums[3] || 0,
          visible: true,
          blendMode: 'NORMAL',
        };
      })
      .filter(Boolean);

  // ---- fonts ------------------------------------------------------------------------------
  const STYLE_BY_WEIGHT = {
    300: 'Light',
    400: 'Regular',
    500: 'Medium',
    600: 'SemiBold',
    700: 'Bold',
    800: 'ExtraBold',
    900: 'Black',
  };
  const fontCache = new Map();
  async function font(family, weight, italic) {
    const key = `${family}|${weight}|${italic}`;
    if (fontCache.has(key)) return fontCache.get(key);
    const style = (STYLE_BY_WEIGHT[weight] || 'Regular') + (italic ? ' Italic' : '');
    const candidates = [
      { family, style },
      { family, style: style.replace('SemiBold', 'Semi Bold') },
      { family, style: style.replace('SemiBold', 'Semibold') }, // Ioskeley Mono spelling (DT-51)
      { family: 'Inter', style: style.replace('ExtraBold', 'Extra Bold') },
      { family: 'Inter', style: 'Regular' },
    ];
    for (const f of candidates) {
      try {
        await figma.loadFontAsync(f);
        fontCache.set(key, f);
        return f;
      } catch (e) {
        /* try next */
      }
    }
    throw new Error('no font');
  }

  // ---- tokens: bind Figma variables / text styles where the serializer named one -----------
  // (variables, textStyles and colourCollection are loaded in the page section below, before build runs)
  const boundSolid = (c, token, alpha) => {
    // a tint has a variable of its own that carries the alpha, so it follows the theme (P4-16)
    const tint = token && alpha < 1 && variables.get(`colour/tint/${token.slice(7).replace('/', '-')}-${Math.round(alpha * 100)}`);
    if (tint) return figma.variables.setBoundVariableForPaint({ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }, 'color', tint);
    const v = token && variables.get(token);
    if (!v) return solid(c);
    // translucent fills stay unbound: Figma resets a bound paint's opacity to 1 on a mode change or a
    // copy, so a 15 % tint would turn solid (2026-11-10). The colour is the resolved token value.
    if (alpha != null && alpha < 1) return solid(c ? { ...c, a: alpha } : null);
    const base = c || { r: 0, g: 0, b: 0, a: 1 };
    const paint = {
      type: 'SOLID',
      color: { r: base.r, g: base.g, b: base.b },
      opacity: alpha ?? 1,
    };
    return figma.variables.setBoundVariableForPaint(paint, 'color', v);
  };
  /** Assign paints; Figma resets a variable-bound paint's opacity to 1 on assignment, so it is set again after. */
  const setFills = (node, paints) => {
    node.fills = paints;
    if (paints.some((p) => p && p.opacity != null && p.opacity < 1)) {
      node.fills = node.fills.map((p, i) => ({ ...p, opacity: paints[i]?.opacity ?? p.opacity }));
      // setting a variable mode on an ancestor resolves the paints again: keep the opacities to re-apply
      node.setPluginData('hmi.alpha', JSON.stringify(paints.map((p) => p?.opacity ?? 1)));
    }
  };
  /** Re-apply the stored fill opacities under `root` (after a variable mode was set on it). */
  const reapplyAlpha = (root) => {
    for (const n of root.findAll((x) => x.getPluginData('hmi.alpha') !== '')) {
      const ops = JSON.parse(n.getPluginData('hmi.alpha'));
      if (Array.isArray(n.fills)) n.fills = n.fills.map((p, i) => ({ ...p, opacity: ops[i] ?? p.opacity }));
    }
  };
  const bindRadius = (f, token) => {
    const v = variables.get(token);
    if (!v) return;
    for (const k of ['topLeftRadius', 'topRightRadius', 'bottomRightRadius', 'bottomLeftRadius'])
      f.setBoundVariable(k, v);
  };
  const SIZE_TOKEN = {
    18: 'caption',
    20: 'label',
    22: 'body-sm',
    24: 'body',
    28: 'body-lg',
    32: 'title',
    44: 'hero',
    48: 'display',
  };
  /** Exact match → HMI/* text style; otherwise bind font size and family variables (weight stays free). */
  const later = [];
  const flushStyles = () => Promise.all(later.splice(0).map(([t, id]) => t.setTextStyleIdAsync(id)));
  async function applyType(t, fnt) {
    const styleName = (
      (STYLE_BY_WEIGHT[fnt.weight] || 'Regular') + (fnt.italic ? ' Italic' : '')
    ).replace(' ', '');
    const lhPct = fnt.lineHeight ? (fnt.lineHeight / fnt.size) * 100 : null;
    const lsPct = ((fnt.letterSpacing || 0) / fnt.size) * 100;
    const style = textStyles.find(
      (s) =>
        s.fontName.family === fnt.family &&
        s.fontName.style.replace(' ', '').toLowerCase() === styleName.toLowerCase() &&
        s.fontSize === fnt.size &&
        (lhPct == null
          ? s.lineHeight.unit === 'AUTO'
          : s.lineHeight.unit === 'PERCENT' && Math.abs(s.lineHeight.value - lhPct) < 1) &&
        Math.abs((s.letterSpacing.unit === 'PERCENT' ? s.letterSpacing.value : 0) - lsPct) < 0.5,
    );
    if (style && !fnt.mixed) {
      later.push([t, style.id]); // applied together at the end: one wait instead of one per text
      return;
    }
    const sz = variables.get(`type/size/${SIZE_TOKEN[fnt.size]}`);
    if (sz) t.setBoundVariable('fontSize', sz);
    const fam = variables.get(
      fnt.family === 'Ioskeley Mono' || fnt.family === 'Fira Code'
        ? 'type/family/mono'
        : fnt.family === 'Figtree'
          ? 'type/family/sans'
          : '',
    );
    if (fam) t.setBoundVariable('fontFamily', fam);
  }

  // ---- auto layout (full-mode captures: component sheet) -----------------------------------------
  const AXIS = {
    start: 'MIN',
    center: 'CENTER',
    end: 'MAX',
    between: 'SPACE_BETWEEN',
    stretch: 'MIN',
  };
  function applyLayout(f, L, w, h) {
    f.layoutMode = L.dir === 'col' ? 'VERTICAL' : 'HORIZONTAL';
    f.primaryAxisSizingMode = 'FIXED';
    f.counterAxisSizingMode = 'FIXED';
    f.itemSpacing = L.gap;
    [f.paddingTop, f.paddingRight, f.paddingBottom, f.paddingLeft] = L.pad;
    f.primaryAxisAlignItems = AXIS[L.justify] ?? 'MIN';
    f.counterAxisAlignItems = L.align === 'stretch' ? 'MIN' : (AXIS[L.align] ?? 'MIN');
    f.resize(Math.max(0.01, w), Math.max(0.01, h));
    // hug: the serializer saw no explicit size and no stretch/grow from the parent
    const col = L.dir === 'col';
    if (L.minH) f.minHeight = L.minH;
    if (col ? L.hugH : L.hugW) f.primaryAxisSizingMode = 'AUTO';
    if (col ? L.hugW : L.hugH) f.counterAxisSizingMode = 'AUTO';
  }
  function applyChildLayout(c, ch, ox, oy, L) {
    if (ch.abs) {
      c.layoutPositioning = 'ABSOLUTE';
      c.x = ch.x - ox;
      c.y = ch.y - oy;
      return;
    }
    if (ch.grow) c.layoutGrow = 1;
    if (ch.stretch) c.layoutAlign = 'STRETCH';
    // a text run in a stretching column fills the width (so an override wraps instead of overflowing)
    if (c.type === 'TEXT' && L.dir === 'col' && L.align === 'stretch' && !L.hugW)
      c.layoutAlign = 'STRETCH';
  }
  /** Size, paint, layout and children of a frame-like node `n` into an existing frame / component `f`. */
  async function fillFrame(f, n, ox, oy) {
    f.resize(Math.max(0.01, n.w), Math.max(0.01, n.h));
    f.clipsContent = !!n.clip;
    f.opacity = n.opacity ?? 1;
    f.effects = []; // a refilled variant keeps nothing of its old look
    f.strokes = [];
    const fills = [];
    for (const p of n.fills || []) {
      if (p.kind === 'solid') {
        const s = boundSolid(parseColor(p.color), p.token, p.alpha);
        if (s) fills.push(s);
      } else if (p.kind === 'image') {
        splitTop(p.css).forEach((layer, i) => {
          const g = gradientPaint(layer, n.w, n.h, p.stops?.[i] || []);
          if (g) fills.unshift(g); // CSS lists top layer first; Figma paints last on top
        });
      }
    }
    setFills(f, fills);
    const [tl, tr, br, bl] = n.radius || [0, 0, 0, 0];
    f.topLeftRadius = tl;
    f.topRightRadius = tr;
    f.bottomRightRadius = br;
    f.bottomLeftRadius = bl;
    if (n.radiusToken) bindRadius(f, n.radiusToken);
    if (n.layout) applyLayout(f, n.layout, n.w, n.h); // before borders/children: ABSOLUTE needs a layout parent
    if (n.border) {
      const [t, r, b, l] = n.border.widths;
      const tokens = n.border.tokens || [];
      const uniform = t === r && r === b && b === l;
      if (uniform) {
        const c = parseColor(n.border.colors[0]);
        if (c) {
          f.strokes = [boundSolid(c, tokens[0])];
          f.strokeWeight = t;
          f.strokeAlign = 'INSIDE';
        }
      } else {
        // per-side borders → thin rectangles (Figma has per-side weights only on frames with
        // uniform colour, and CSS mixes colours), keep it simple and visible
        // each side stretches along its edge, so an instance wider than its master (a 640 px
        // landscape title bar from a 480 px component) keeps its divider full width
        const sides = [
          [t, 0, 0, n.w, t, n.border.colors[0], tokens[0], { horizontal: 'STRETCH', vertical: 'MIN' }],
          [r, n.w - r, 0, r, n.h, n.border.colors[1], tokens[1], { horizontal: 'MAX', vertical: 'STRETCH' }],
          [b, 0, n.h - b, n.w, b, n.border.colors[2], tokens[2], { horizontal: 'STRETCH', vertical: 'MAX' }],
          [l, 0, 0, l, n.h, n.border.colors[3], tokens[3], { horizontal: 'MIN', vertical: 'STRETCH' }],
        ];
        for (const [wgt, x, y, w, h, col, token, constraints] of sides) {
          if (!wgt) continue;
          const c = parseColor(col);
          if (!c || c.a === 0) continue;
          const rct = figma.createRectangle();
          f.appendChild(rct);
          rct.name = 'border';
          if (n.layout) rct.layoutPositioning = 'ABSOLUTE'; // before x/y: auto layout would move it first
          rct.x = x;
          rct.y = y;
          rct.resize(Math.max(0.01, w), Math.max(0.01, h));
          rct.fills = [boundSolid(c, token)];
          rct.constraints = constraints;
        }
      }
    }
    if (n.edge) {
      const g = gradientPaint(n.edge.css, n.w, n.h);
      if (g) {
        f.strokes = [g];
        f.strokeWeight = n.edge.w;
        f.strokeAlign = 'INSIDE';
      }
    }
    if (n.shadow) {
      // CSS inset shadows: a hard side edge (title-bar branch colour, DT-24) → an edge bar; a
      // uniform hard ring (action pill, DT-47) → an inside stroke. Figma's inner shadow on a
      // frame without fill would paint onto the children instead.
      const eff = shadowEffects(n.shadow);
      f.effects = eff.filter((e) => e.type !== 'INNER_SHADOW' || (e.radius && fills.length)); // soft shading of a filled shape stays
      if (f.effects.some((e) => e.type === 'DROP_SHADOW' && e.spread)) f.clipsContent = true; // Figma ignores spread otherwise
      for (const e of eff.filter((x) => x.type === 'INNER_SHADOW' && !x.radius)) {
        const c = { r: e.color.r, g: e.color.g, b: e.color.b, a: e.color.a };
        if (e.offset.x && !e.offset.y && !e.spread) {
          const rct = figma.createRectangle();
          f.appendChild(rct);
          rct.name = 'edge';
          if (n.layout) rct.layoutPositioning = 'ABSOLUTE';
          const w = Math.abs(e.offset.x);
          rct.x = e.offset.x > 0 ? 0 : n.w - w;
          rct.y = 0;
          rct.resize(w, Math.max(0.01, n.h));
          rct.fills = [boundSolid(c, null)];
          rct.constraints = { horizontal: e.offset.x > 0 ? 'MIN' : 'MAX', vertical: 'STRETCH' };
        } else if (!e.offset.x && !e.offset.y && e.spread) {
          f.strokes = [boundSolid(c, null)];
          f.strokeWeight = e.spread;
          f.strokeAlign = 'INSIDE';
        }
      }
    }
    for (const ch of n.children || []) {
      const c = await build(ch, f, n.x, n.y, n.layout);
      if (c && n.layout && ch.type !== 'light') applyChildLayout(c, ch, n.x, n.y, n.layout);
    }
    return f;
  }

  // ---- component instances (screen captures: `data-cmp` roots) -----------------------------------
  const variantName = (props) =>
    Object.entries(props || {})
      .map(([k, v]) => `${k}=${v}`)
      .join(', ');
  const componentFor = (set, props) =>
    componentSets.get(set)?.children.find((c) => c.name === variantName(props)) ?? null;
  async function placeInstance(n, parent, ox, oy) {
    const comp = componentFor(n.set, n.props);
    if (!comp)
      throw new Error(`no component ${n.set} / ${variantName(n.props)} — build the set first`);
    const inst = comp.createInstance();
    parent.appendChild(inst);
    inst.name = `${n.set} / ${variantName(n.props)}`;
    inst.x = n.x - ox;
    inst.y = n.y - oy;
    // a component placed narrower or wider than its master (the portrait-sized Sheet and Slider in
    // a 384 px landscape sheet): the layers that span the master's full inner width are collected
    // now, at master size, and set to fill once the instance has the captured width
    const reflow = [];
    if (Math.abs(inst.width - n.w) > 1) {
      const walk = (p) => {
        if (!('children' in p) || !p.layoutMode || p.layoutMode === 'NONE') return;
        const hugs = (p.layoutMode === 'HORIZONTAL' ? p.primaryAxisSizingMode : p.counterAxisSizingMode) === 'AUTO';
        if (hugs && p !== inst) return; // follows its content, not the row (a value at the right edge)
        const inner = p.width - p.paddingLeft - p.paddingRight;
        for (const c of p.children) {
          if (c.layoutPositioning === 'ABSOLUTE') continue;
          if (Math.abs(c.width - inner) < 0.5 && !(c.type === 'TEXT' && c.textAutoResize === 'WIDTH_AND_HEIGHT'))
            reflow.push(c);
          if (c.type !== 'INSTANCE') walk(c);
        }
      };
      walk(inst);
    }
    // size like the browser box, but keep the component's hug axes (they follow the overrides)
    const sizing = (horizontal) =>
      inst.layoutMode === 'NONE'
        ? 'FIXED'
        : (inst.layoutMode === 'HORIZONTAL') === horizontal
          ? inst.primaryAxisSizingMode
          : inst.counterAxisSizingMode;
    const hugW = sizing(true) === 'AUTO';
    const hugH = sizing(false) === 'AUTO';
    const dw = !hugW && Math.abs(inst.width - n.w) > 0.5;
    const dh = !hugH && Math.abs(inst.height - n.h) > 0.5;
    if (dw || dh) {
      inst.resize(dw ? n.w : inst.width, dh ? n.h : inst.height);
      if (hugW) inst.layoutSizingHorizontal = 'HUG';
      if (hugH) inst.layoutSizingVertical = 'HUG';
    }
    if (reflow.length) {
      if (hugW) {
        inst.layoutSizingHorizontal = 'FIXED';
        inst.resize(n.w, inst.height);
      }
      for (const c of reflow) c.layoutSizingHorizontal = 'FILL';
    }
    // overrides, matched in DOM order (the variant was built from the same markup);
    // one Promise.all per kind: sequential awaits of loadFontAsync / getMainComponentAsync hang the bridge
    const texts = inst.findAll((x) => x.type === 'TEXT').slice(0, (n.texts || []).length);
    // null: the variant has this text, the screen does not show it
    // null: the variant has this text, the screen does not show it. A wrapper left without a visible
    // child goes too (an auto-layout frame would keep its height)
    const hide = (x) => {
      x.visible = false;
      const p = x.parent;
      if (p && p !== inst && p.type === 'FRAME' && p.children.every((c) => !c.visible)) hide(p);
    };
    texts.forEach((t, i) => {
      if (n.texts[i] === null) hide(t);
    });
    // parts a screen leaves out (the force column of the read-only IO test)
    for (const name of n.hidden || []) inst.findAll((x) => x.name === name).forEach(hide);
    const changed = texts.filter((t, i) => n.texts[i] != null && t.characters !== n.texts[i]);
    changed.forEach((t) => {
      const s = n.texts[texts.indexOf(t)];
      t.characters = s;
    });
    // a parameter value wraps at its spaces within 45 % of the row; one token (an IP address) never
    // breaks (DT-87). A maximum width cannot be changed on an instance, so the break is written out.
    if (n.set === 'ParamRow' && n.props.Layout === 'row' && texts[2] && /\s/.test(texts[2].characters)) {
      const t = texts[2];
      const max = n.props.Changed === 'yes' ? 124 : 140;
      if (t.width > max) {
        const lines = [];
        for (const w of t.characters.split(/\s+/)) {
          const next = lines.length ? `${lines[lines.length - 1]} ${w}` : w;
          t.characters = next;
          if (lines.length && t.width <= max) lines[lines.length - 1] = next;
          else lines.push(w);
        }
        t.characters = lines.join('\u2028');
      }
    }
    // text the app shrinks to fit (`data-fit`)
    (n.textSizes || []).forEach((z, i) => {
      if (z && texts[i]) texts[i].fontSize = z;
    });
    // the screen wraps a text further than the variant does (a long file name)
    (n.textLines || []).forEach((l, i) => {
      if (l && texts[i] && texts[i].maxLines) texts[i].maxLines = l;
    });
    // text colour overrides (a level-coloured value in a plain row): bound token or plain colour
    (n.textColors || []).forEach((tc, i) => {
      const t = texts[i];
      if (!t || !tc) return;
      const c = parseColor(tc.color);
      const cur = Array.isArray(t.fills) && t.fills[0];
      const curVar = cur && cur.boundVariables && cur.boundVariables.color;
      const want = tc.token && variables.get(tc.token);
      const same = want
        ? !!curVar && curVar.id === want.id
        : !!c &&
          !!cur &&
          cur.type === 'SOLID' &&
          !curVar &&
          Math.abs(cur.color.r - c.r) < 0.01 &&
          Math.abs(cur.color.g - c.g) < 0.01 &&
          Math.abs(cur.color.b - c.b) < 0.01;
      if (!same && (c || want)) setFills(t, [boundSolid(c, tc.token, tc.alpha)]);
    });
    const icons = inst.findAll((x) => x.type === 'INSTANCE' && x.name.startsWith('icon/'));
    const nIcons = Math.min(icons.length, (n.icons || []).length);
    const mains = iconMains.get(comp.id) || [];
    for (let i = 0; i < nIcons; i++) {
      const want = iconComponents.get(`icon/24/${n.icons[i].icon}`);
      const main = mains[i];
      if (want && main && main.id !== want.id) {
        icons[i].swapComponent(want);
        icons[i].name = `icon/${n.icons[i].icon}`;
      }
      const c = parseColor(n.icons[i].color);
      if (c) {
        const paint = boundSolid({ ...c, a: 1 }, n.icons[i].token);
        for (const v of icons[i].findAll((x) => 'strokes' in x)) {
          if (v.strokes.length) { v.strokes = [paint]; v.strokeWeight = n.icons[i].stroke ?? 1.5; } // px width kept at any size (DT-48, DT-64)
          if ('fills' in v && Array.isArray(v.fills) && v.fills.length) v.fills = [paint];
        }
      }
    }
    // layer opacities by name: several layers can share a name (the steppers of the date picker),
    // so an override is applied only when no layer of that name has the opacity already
    for (const o of n.opacities || []) {
      const all = inst.findAll((x) => x.name === o.name);
      if (all.length && !all.some((x) => Math.abs(x.opacity - o.opacity) < 0.01)) all[0].opacity = o.opacity;
    }
    // the instance's own opacity (a disabled Set button, a dimmed start button)
    inst.opacity = n.opacity ?? 1;
    // size overrides for named parts (`data-cmp-part`, e.g. the filled bar of a progress bar)
    for (const s of n.sizes || []) {
      const f = inst.findOne((x) => x.name === s.name);
      if (f && (Math.abs(f.width - s.w) > 0.5 || Math.abs(f.height - s.h) > 0.5))
        f.resize(Math.max(0.01, s.w), Math.max(0.01, s.h));
      // a layer inside an instance keeps its size: let the bar fill its track and pad the track instead
      if (f && Math.abs(f.width - s.w) > 0.5 && f.parent.layoutMode && f.parent.layoutMode !== 'NONE') {
        f.layoutSizingHorizontal = 'FILL';
        f.parent.paddingRight = Math.max(0, f.parent.width - s.w);
      }
    }
    // a card stretched by its grid row (menu tile, quicklink) is taller than its content
    if (hugH && inst.layoutMode === 'VERTICAL' && n.h - inst.height > 1.5 && inst.children.filter((c) => c.visible && c.layoutPositioning !== 'ABSOLUTE').length === 1) {
      inst.resize(inst.width, n.h);
      for (const c of inst.children)
        if (c.type === 'FRAME' && c.layoutPositioning !== 'ABSOLUTE') c.layoutSizingVertical = 'FILL';
    }
    // slots: content a screen puts inside the component (sheet / modal body). The instance takes
    // the captured box, the variant's placeholder grows to the slot height and empties, and the
    // content is built as a sibling on top of the instance.
    if (n.slots && n.slots.length) {
      inst.resize(n.w, n.h);
      for (const s of n.slots) {
        const ph = inst.findOne((x) => x.name === s.name);
        if (ph) {
          for (const c of ph.children || []) c.visible = false;
          // a hugging placeholder would collapse once its children are hidden and pull the footer
          // (the modal's OK button) up into the slot content. A resize does not stick inside an
          // instance, so the placeholder fills the parent's axis instead: header and footer hug,
          // the body takes the rest, which is the captured slot height by construction.
          if (ph.parent?.layoutMode === 'VERTICAL') ph.layoutSizingVertical = 'FILL';
          else if (ph.parent?.layoutMode === 'HORIZONTAL') ph.layoutSizingHorizontal = 'FILL';
          else if (Math.abs(ph.height - s.node.h) > 0.5) ph.resize(ph.width, s.node.h);
        }
        const built = await build(s.node, parent, ox, oy);
        if (built) built.name = `${n.set} / slot ${s.name}`;
      }
    }
    return inst;
  }

  // ---- the light around the start button (DT-89), stopped at LIGHT_ANGLE ------------------------------
  const LIGHT_ANGLE = 45;
  const mix = (a, b, k) => ({ r: a.r + (b.r - a.r) * k, g: a.g + (b.g - a.g) * k, b: a.b + (b.b - a.b) * k });
  /** Closed outline of an arc that swells from w0 (tail, -sweep°) to w1 (tip, 0°) and ends round. */
  const cometPath = (r, sweep, w0, w1, pow) => {
    const out = [],
      inn = [];
    const at = (rad, deg) => {
      const a = ((deg - 90) * Math.PI) / 180;
      return `${(120 + rad * Math.cos(a)).toFixed(2)} ${(120 + rad * Math.sin(a)).toFixed(2)}`;
    };
    for (let i = 0; i <= 60; i++) {
      const k = i / 60,
        w = (w0 + (w1 - w0) * k ** pow) / 2;
      out.push(at(r + w, -sweep * (1 - k)));
      inn.unshift(at(r - w, -sweep * (1 - k)));
    }
    for (let i = 1; i < 6; i++) {
      const a = (i / 6) * Math.PI;
      out.push(`${(120 + (w1 / 2) * Math.sin(a)).toFixed(2)} ${(120 - r - (w1 / 2) * Math.cos(a)).toFixed(2)}`);
    }
    return `M ${out.join(' L ')} L ${inn.join(' L ')} Z`;
  };
  function buildLight(n, parent, ox, oy) {
    const [light, tail, tip, deep] = [n.light, n.tail, n.tip, n.deep].map(parseColor);
    const f = figma.createFrame();
    parent.appendChild(f);
    f.name = n.name;
    f.resize(n.w, n.h);
    f.fills = [];
    f.clipsContent = false;
    if (parent.layoutMode && parent.layoutMode !== 'NONE') f.layoutPositioning = 'ABSOLUTE';
    f.x = n.x - ox;
    f.y = n.y - oy;
    f.opacity = n.opacity ?? 1;
    if (n.part === 'spill') {
      // light that falls on the button's face, turned with the comet
      f.clipsContent = true;
      f.cornerRadius = n.w / 2;
      const a = ((LIGHT_ANGLE - 90) * Math.PI) / 180;
      const e = figma.createEllipse();
      f.appendChild(e);
      e.resize(192, 192);
      e.x = 72 + 73 * Math.cos(a - 0.3) - 96;
      e.y = 72 + 73 * Math.sin(a - 0.3) - 96;
      e.fills = [{ type: 'GRADIENT_RADIAL', gradientTransform: [[1, 0, 0], [0, 1, 0]], gradientStops: [
        { position: 0, color: { ...mix(light, light, 0), a: n.spill } },
        { position: 0.5, color: { ...mix(deep, deep, 0), a: n.far } },
        { position: 1, color: { ...mix(deep, deep, 0), a: 0 } },
      ] }];
      return f;
    }
    if (n.part === 'ring') {
      const e = figma.createEllipse();
      f.appendChild(e);
      e.resize(170, 170);
      e.x = e.y = 35;
      e.fills = [];
      e.strokes = [{ type: 'SOLID', color: mix(light, light, 0), opacity: n.line }];
      e.strokeWeight = 2;
      e.strokeAlign = 'INSIDE';
      return f;
    }
    // orbit: soft glow, comet, thin light on the inner edge; an angular gradient carries colour and fade.
    // Each layer fills the 240 px box (an invisible square keeps the gradient centred on the button).
    const layer = (name, r, sweep, w0, w1, pow, fade, opacity, blur) => {
      const v = figma.createVector();
      f.appendChild(v);
      v.name = name;
      v.vectorPaths = [{ windingRule: 'NONZERO', data: cometPath(r, sweep, w0, w1, pow) }];
      v.strokes = [];
      const steps = [0, 0.25, 0.5, 0.62, 0.8, 1];
      const stops = steps.map((k) => ({
        position: (360 - sweep * (1 - k)) / 360 - 0.02,
        color: { ...(k < 0.62 ? mix(tail, light, k / 0.62) : mix(light, tip, (k - 0.62) / 0.38)), a: k ** fade },
      }));
      stops.unshift({ position: 0, color: { ...mix(tip, tip, 0), a: sweep > 340 ? 0 : 1 } }, { position: 0.02, color: { ...mix(tail, tail, 0), a: 0 } });
      stops.push({ position: 1, color: { ...mix(tip, tip, 0), a: 1 } });
      // angular gradient around the button's centre, starting just past the tip
      const b = { x: v.x, y: v.y, w: v.width, h: v.height };
      const cx = (120 - b.x) / b.w,
        cy = (120 - b.y) / b.h;
      const th = ((-90 + 7.2) * Math.PI) / 180;
      const R = 120;
      const ux = (R * Math.cos(th)) / b.w, uy = (R * Math.sin(th)) / b.h;
      const px = (-R * Math.sin(th)) / b.w, py = (R * Math.cos(th)) / b.h;
      v.fills = [{ type: 'GRADIENT_ANGULAR', gradientTransform: invert([[2 * ux, 2 * px, cx - ux - px], [2 * uy, 2 * py, cy - uy - py]]), gradientStops: stops }];
      v.opacity = opacity;
      if (blur) v.effects = [{ type: 'LAYER_BLUR', blurType: 'NORMAL', radius: blur, visible: true }];
    };
    layer('glow wide', 84, 170, 6, 34, 1, 1.5, 0.45 * n.glow, 22);
    layer('glow near', 84, 220, 3, 12, 1, 1.5, 0.8 * n.glow, 8);
    layer('comet', 84, 300, 1.2, 5.2, 2.2, 1.1, 1, 0);
    layer('rim', 71, 190, 2, 2, 1, 1.4, 1, 0);
    // turn the whole layer around its centre
    const a = (LIGHT_ANGLE * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    f.relativeTransform = [
      [c, -s, n.x - ox + 120 - 120 * c + 120 * s],
      [s, c, n.y - oy + 120 - 120 * s - 120 * c],
    ];
    return f;
  }

  // ---- node creation ------------------------------------------------------------------------
  async function build(n, parent, ox = 0, oy = 0, L = null) {
    if (n.type === 'instance') return placeInstance(n, parent, ox, oy);
    if (n.type === 'light') return buildLight(n, parent, ox, oy);
    if (n.type === 'text') {
      const t = figma.createText();
      parent.appendChild(t);
      t.fontName = await font(n.font.family, n.font.weight, n.font.italic);
      t.characters = n.text;
      t.fontSize = n.font.size;
      if (n.font.lineHeight) t.lineHeight = { value: n.font.lineHeight, unit: 'PIXELS' };
      if (n.font.letterSpacing) t.letterSpacing = { value: n.font.letterSpacing, unit: 'PIXELS' };
      await applyType(t, n.lead ? { ...n.font, mixed: true } : n.font);
      const c = parseColor(n.font.color);
      if (c || n.font.token) setFills(t, [boundSolid(c, n.font.token, n.font.alpha)]);
      // an inline run in front of the text with its own look ("Administrator · password …")
      if (n.lead) {
        const end = n.lead.text.length;
        t.setRangeFontName(0, end, await font(n.lead.font.family, n.lead.font.weight, n.lead.font.italic));
        t.setRangeFontSize(0, end, n.lead.font.size);
        const lc = parseColor(n.lead.font.color);
        t.setRangeFills(0, end, [boundSolid(lc, n.lead.font.token, n.lead.font.alpha)]);
      }
      t.name = n.name;
      const align =
        { left: 'LEFT', start: 'LEFT', center: 'CENTER', right: 'RIGHT', end: 'RIGHT' }[
          n.font.align
        ] || 'LEFT';
      t.textAlignHorizontal = align;
      if (n.vertical) {
        // writing-mode text: one line, rotated into the captured box (Figma rotates counter-clockwise)
        t.textAutoResize = 'WIDTH_AND_HEIGHT';
        t.rotation = n.vertical === 'up' ? 90 : -90;
        t.x = (n.vertical === 'up' ? n.x : n.x + n.w) - ox;
        t.y = (n.vertical === 'up' ? n.y + t.width : n.y) - oy;
        t.opacity = n.opacity ?? 1;
        return t;
      }
      if (n.maxLines && !(L && L.hugW)) {
        // clamped text (line-clamp-n, or a truncating line in a component): fixed box width, auto
        // height up to n lines, ellipsis — overrides wrap and truncate like the browser
        t.textAutoResize = 'HEIGHT';
        t.x = n.boxX - ox;
        t.y = n.y - oy;
        t.resize(n.boxW, n.h);
        t.textAutoResize = 'HEIGHT';
        t.textTruncation = 'ENDING'; // before maxLines: setting truncation resets it to 1
        t.maxLines = n.maxLines;
        t.opacity = n.opacity ?? 1;
        return t;
      }
      const truncated = n.truncate && n.w > n.boxW + 0.5; // only where the browser itself cut the text
      if (n.lines > 1 || truncated) {
        t.textAutoResize = 'HEIGHT';
        // multi-line: the full column (Figma's Figtree is wider), anchored at the box when the box is
        // the wider one — a right-aligned wrapped message keeps its right edge instead of overflowing
        const wide = n.lines > 1 && (n.boxW || 0) >= n.w;
        // left-aligned text keeps its own left edge (the box can carry padding)
        const inset = wide && align === 'LEFT' ? Math.max(0, n.x - n.boxX) : 0;
        t.x = (n.lines > 1 && !wide ? n.x : n.boxX + inset) - ox;
        t.resize(n.lines > 1 ? Math.max(n.w, (n.boxW || 0) - inset) : n.boxW, n.h);
        t.textAutoResize = 'HEIGHT'; // resize() resets auto-resize to NONE; multi-line must keep growing
        t.y = n.y - oy;
        if (truncated) {
          t.textAutoResize = 'NONE';
          t.resize(n.boxW, n.h);
          t.textTruncation = 'ENDING';
        }
      } else {
        t.textAutoResize = 'WIDTH_AND_HEIGHT';
        // anchor by alignment so the glyph box lands where the browser put it
        if (align === 'RIGHT') t.x = n.x + n.w - t.width - ox;
        else if (align === 'CENTER') t.x = n.x + n.w / 2 - t.width / 2 - ox;
        else t.x = n.x - ox;
        t.y = n.y + (n.h - t.height) / 2 - oy;
      }
      t.opacity = n.opacity ?? 1;
      // Figma's font metrics run a little wider than Chromium's: never let a shrink-wrapped clip box cut the glyphs
      if (
        !truncated &&
        parent.type === 'FRAME' &&
        parent.clipsContent &&
        parent.fills.length === 0 &&
        t.x + t.width > parent.width + 0.5
      )
        parent.clipsContent = false;
      return t;
    }
    if (n.type === 'icon') {
      const comp = iconComponents.get(`icon/24/${n.icon}`) || iconComponents.get('icon/24/tbd');
      if (comp) {
        const inst = comp.createInstance();
        parent.appendChild(inst);
        inst.name = n.name;
        if (Math.abs(comp.width - n.w) > 0.01) inst.rescale(n.w / comp.width); // stroke weight is reset to 1.5 below (DT-48)
        inst.x = n.x - ox;
        inst.y = n.y - oy;
        if (n.rot) {
          const th = (-n.rot * Math.PI) / 180; // CSS rotates clockwise, Figma counter-clockwise
          inst.rotation = -n.rot;
          inst.x = n.x + n.w / 2 - ox - (n.w / 2) * Math.cos(th) - (n.h / 2) * Math.sin(th);
          inst.y = n.y + n.h / 2 - oy + (n.w / 2) * Math.sin(th) - (n.h / 2) * Math.cos(th);
        }
        inst.opacity = n.opacity ?? 1;
        const c = parseColor(n.color);
        if (c) {
          const paint = boundSolid({ ...c, a: 1 }, n.token);
          for (const v of inst.findAll((x) => 'strokes' in x)) {
            if (v.strokes.length) { v.strokes = [paint]; v.strokeWeight = n.stroke ?? 1.5; } // icon strokes keep their px width at any size (DT-48, DT-64)
            if ('fills' in v && Array.isArray(v.fills) && v.fills.length) v.fills = [paint];
          }
          if (c.a < 1) inst.opacity = (n.opacity ?? 1) * c.a;
        }
        return inst;
      }
      const f = figma.createFrame();
      parent.appendChild(f);
      f.name = n.name + ' (missing)';
      f.x = n.x - ox;
      f.y = n.y - oy;
      f.resize(n.w, n.h);
      f.fills = [];
      return f;
    }
    if (n.type === 'svg') {
      let g;
      try {
        g = figma.createNodeFromSvg(n.svg);
      } catch (e) {
        g = figma.createFrame();
        g.resize(n.w, n.h);
      }
      parent.appendChild(g);
      g.name = n.name;
      g.x = n.x - ox;
      g.y = n.y - oy;
      if (Math.abs(g.width - n.w) > 0.5 || Math.abs(g.height - n.h) > 0.5) g.resize(n.w, n.h);
      g.opacity = n.opacity ?? 1;
      return g;
    }
    // frame
    const f = figma.createFrame();
    parent.appendChild(f);
    f.name = n.name;
    f.x = n.x - ox;
    f.y = n.y - oy;
    return fillFrame(f, n, n.x, n.y);
  }

  // ---- component sets (page "HMI / 02 Components") --------------------------------------------------
  // One set per `data-cmp` name, one variant per props string. An existing variant is refilled in place
  // (same node id → instances on the screen frames follow); new variants join the existing set.
  async function buildComponentSets(SETS, page) {
    const bySet = new Map();
    for (const s of SETS) {
      if (!bySet.has(s.set)) bySet.set(s.set, []);
      bySet.get(s.set).push(s);
    }
    const results = [];
    let y = page.children.reduce((m, c) => Math.max(m, c.y + c.height + 80), 0);
    for (const [name, variants] of bySet) {
      let set = page.findOne((x) => x.type === 'COMPONENT_SET' && x.name === name);
      const fresh = [];
      for (const v of variants) {
        const vname = variantName(v.props);
        const root = { ...v.root, name: vname, x: 0, y: 0 };
        let comp = set?.children.find((c) => c.name === vname);
        if (comp) {
          for (const ch of [...comp.children]) ch.remove();
          await fillFrame(comp, root, 0, 0);
        } else {
          const f = await build(root, page, 0, 0);
          comp = figma.createComponentFromNode(f);
          comp.name = vname;
          fresh.push(comp);
        }
        comp.setPluginData('hmi.generated', new Date().toISOString());
      }
      if (!set) {
        set = figma.combineAsVariants(fresh, page);
        set.name = name;
        set.layoutMode = 'VERTICAL';
        set.primaryAxisSizingMode = 'AUTO';
        set.counterAxisSizingMode = 'AUTO';
        set.itemSpacing = 24;
        set.paddingTop = set.paddingBottom = set.paddingLeft = set.paddingRight = 24;
        set.x = 0;
        set.y = y;
        y += set.height + 80;
      } else for (const c of fresh) set.appendChild(c);
      set.setPluginData('hmi.generated', new Date().toISOString());
      results.push({ set: name, id: set.id, variants: set.children.map((c) => c.name) });
    }
    return results;
  }

  // ---- page + placement -------------------------------------------------------------------------
  await figma.loadAllPagesAsync();
  const iconComponents = new Map();
  // the app sprite is built from the 24 px / 1.5 px set (docs/FIGMA.md, DT-01)
  const iconsPage = figma.root.children.find((p) => p.name === 'Icons v1 – 24 px');
  if (iconsPage)
    for (const c of iconsPage.findAll(
      (x) => x.type === 'COMPONENT' && x.name.startsWith('icon/24/'),
    ))
      iconComponents.set(c.name, c);
  // tokens (page "HMI / 01 Tokens"): collections HMI Colour (modes Dark/Light), HMI Radius, HMI Type; text styles HMI/*
  const variables = new Map();
  for (const v of await figma.variables.getLocalVariablesAsync()) variables.set(v.name, v);
  const colourCollection = (await figma.variables.getLocalVariableCollectionsAsync()).find(
    (c) => c.name === 'HMI Colour',
  );
  const textStyles = await figma.getLocalTextStylesAsync();
  let page = figma.root.children.find((p) => p.name === PAGE);
  if (!page) {
    page = figma.createPage();
    page.name = PAGE;
  }
  await figma.setCurrentPageAsync(page);
  // component sets for instance placement (and the target of a components build)
  const componentSets = new Map();
  const cmpPage = components
    ? page
    : figma.root.children.find((p) => p.name === 'HMI / 02 Components');
  if (cmpPage)
    for (const s of cmpPage.findAll((x) => x.type === 'COMPONENT_SET'))
      componentSets.set(s.name, s);
  // everything Figma answers asynchronously is asked for once, up front: the fonts of the captures and
  // of the variants they use, and the icons inside those variants (each single wait can take a second)
  const iconMains = new Map();
  {
    const fonts = new Map(),
      used = new Set();
    const walk = (n) => {
      if (n.font) fonts.set(`${n.font.family}|${n.font.weight}|${n.font.italic}`, n.font);
      if (n.type === 'instance') {
        const c = componentFor(n.set, n.props);
        if (!c) throw new Error(`no component ${n.set} / ${variantName(n.props)} — build the set first`);
        used.add(c);
      }
      (n.children || []).forEach(walk);
      (n.slots || []).forEach((s) => walk(s.node));
    };
    CAPTURES.forEach((c) => walk(c.root));
    const inUse = new Map();
    for (const c of used)
      for (const t of c.findAll((x) => x.type === 'TEXT'))
        if (t.fontName !== figma.mixed) inUse.set(JSON.stringify(t.fontName), t.fontName);
    await Promise.all([
      ...[...fonts.values()].map((f) => font(f.family, f.weight, f.italic)),
      ...[...inUse.values()].map((f) => figma.loadFontAsync(f)),
      ...[...used].map(async (c) => {
        const icons = c.findAll((x) => x.type === 'INSTANCE' && x.name.startsWith('icon/'));
        iconMains.set(c.id, await Promise.all(icons.map((i) => i.getMainComponentAsync())));
      }),
    ]);
  }
  if (components) {
    const sets = await buildComponentSets(CAPTURES, page);
    await flushStyles();
    return sets;
  }
  const results = [];
  let cursorX = page.children.reduce((m, c) => Math.max(m, c.x + c.width + gap), 0);
  for (const cap of CAPTURES) {
    const existing = page.children.find((c) => c.name === cap.name);
    let x = cursorX,
      y = 0;
    if (existing) {
      if (existing.getPluginData('hmi.handEdited') === 'true') {
        results.push({ name: cap.name, skipped: 'hand-edited' });
        continue;
      }
      x = existing.x;
      y = existing.y;
      existing.remove();
    } else cursorX += cap.w + gap;
    const root = cap.root;
    root.name = cap.name;
    const frame = await build(root, page, -x, -y); // capture coords are absolute → page position via offset
    // the frame carries its theme as the HMI Colour mode, so a designer can flip Dark ↔ Light on the frame
    const mode = colourCollection?.modes.find(
      (m) => m.name.toLowerCase() === (root.theme || 'dark'),
    );
    if (mode) frame.setExplicitVariableModeForCollection(colourCollection, mode.modeId);
    reapplyAlpha(frame);
    frame.setPluginData('hmi.generated', new Date().toISOString());
    results.push({ name: cap.name, id: frame.id, x, y });
  }
  await flushStyles();
  return results;
}
