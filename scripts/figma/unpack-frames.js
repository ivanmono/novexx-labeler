function unpackFrames(LIST, DICT, SETS) {
  const seen = new Map();
  const ref = (v) => {
    if (typeof v === 'string' && /^@[0-9a-z]+$/.test(v)) {
      if (!seen.has(v)) seen.set(v, ref(DICT[parseInt(v.slice(1), 36)]));
      return seen.get(v);
    }
    if (Array.isArray(v)) return v.map(ref);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ref(x)]));
    return v;
  };
  const tok = (t) => (t ? (/^radius/.test(t) ? t : 'colour/' + t) : null);
  const colr = (c) => c || '#000000';
  const fill = (p) => (p[0] === 's' ? { kind: 'solid', color: colr(p[1]), token: tok(p[2]), alpha: p[3] ?? null } : { kind: 'image', css: p[1], stops: p[2] || [] });
  const qr = (N, rows) => {
    const big = (s) => [...s].reduce((a, ch) => a * 36n + BigInt(parseInt(ch, 36)), 0n).toString(2).slice(1);
    let d = '';
    rows.split(' ').forEach((r, y) => { for (const m of big(r).matchAll(/1+/g)) d += `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`; });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${N} ${N}" width="248" height="248"><rect width="${N}" height="${N}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  };
  const node = (b, x, y) => {
    const at = { x, y };
    if (b[0] === 'i') {
      const [set, ...vals] = b[1].split('|'), e = b[5] || {};
      return { type: 'instance', ...at, w: b[2], h: b[3], set, props: Object.fromEntries(SETS[set].map((k, i) => [k, vals[i]])), texts: b[4] || [], opacity: e.o ?? 1,
        textColors: (e.c || []).map((c) => c && { color: c[0] || null, token: tok(c[1]), alpha: c[2] ?? null }),
        icons: (e.i || []).map((c) => ({ icon: c[0], color: colr(c[1]), token: tok(c[2]), stroke: c[3] })),
        textLines: e.L, textSizes: e.z, hidden: e.h, opacities: (e.p || []).map(([name, opacity]) => ({ name, opacity })), sizes: (e.s || []).map(([name, w, h]) => ({ name, w, h })),
        slots: (e.S || []).map(([name, dx, dy, s]) => ({ name, node: node(s, x + dx, y + dy) })) };
    }
    if (b[0] === 't') {
      const f = b[4], e = b[5] || {};
      const lf = e.a && e.a[1];
      return { type: 'text', name: b[1], text: b[1], ...at, w: b[2], h: b[3], opacity: e.o ?? 1, lines: e.l || 1, maxLines: e.m, truncate: !!e.t, vertical: e.v, lead: e.a && { text: e.a[0], font: { family: lf[0] || 'Figtree', size: lf[1], weight: lf[2], color: lf[6] || null, token: tok(lf[7]), alpha: lf[8] ?? null } }, boxX: x + (e.b ? e.b[0] : 0), boxW: e.b ? e.b[1] : b[2],
        font: { family: f[0] || 'Figtree', size: f[1], weight: f[2], lineHeight: f[3] || null, letterSpacing: f[4], align: ['left', 'center', 'right'][f[5]], color: f[6] || null, token: tok(f[7]) || (f[6] === 'rgb(2, 2, 2)' ? 'colour/on-level' : null), alpha: f[8] ?? null } };
    }
    if (b[0] === 'c') return { type: 'icon', name: 'icon/' + b[1], icon: b[1], ...at, w: b[2], h: b[3], color: colr(b[4]), token: tok(b[5]), stroke: b[6], opacity: b[7]?.o ?? 1, rot: b[7]?.r };
    if (b[0] === 'q') return { type: 'svg', name: 'QR code', ...at, w: b[1], h: b[2], svg: qr(b[3], b[5]) };
    if (b[0] === 'v') return { type: 'svg', name: 'svg', ...at, w: b[2], h: b[3], svg: b[1], opacity: b[4]?.o ?? 1 };
    if (b[0] === 'l') return { ...b[1], ...at };
    const { o, f, border: bd, ...rest } = b[4], ch = b[5] || [], children = [];
    for (let i = 0; i < ch.length; i += 3) children.push(node(ch[i + 2], x + ch[i], y + ch[i + 1]));
    // list rows carry their divider on the screen, not in the component: every row but the last
    [...children].forEach((c, i, all) => {
      if ((c.set === 'ParamRow' && (c.h === 69 || c.h === 86.6)) || (c.set === 'OptionRow' && all.slice(i + 1).some((d) => d.set === 'OptionRow')))
        children.push({ type: 'frame', name: 'divider', x: c.x, y: c.y + c.h - 1, w: c.w, h: 1, fills: [fill(['s', 0, 'line-soft'])], children: [] });
    });
    const n = { type: 'frame', name: b[1] || 'div', ...at, w: b[2], h: b[3], opacity: o ?? 1, fills: (f || []).map(fill), ...rest, children };
    if (bd) {
      const s = Array.isArray(bd[0]) ? bd : [0, 1, 2, 3].map((i) => [i, ...bd]);
      n.border = { widths: [0, 0, 0, 0], colors: [], tokens: [] };
      for (const [i, w, c, t] of s) { n.border.widths[i] = w; n.border.colors[i] = colr(c); n.border.tokens[i] = tok(t); }
    }
    return n;
  };
  return LIST.map(([name, b]) => ({ name, w: 480, h: 800, theme: 'dark', orientation: 'portrait', root: node(ref(b), 0, 0) }));
}
