/**
 * Pack screen captures into short frame descriptions for the Figma bridge (P4-16): shared values go through a
 * fixed dictionary (pack-dict.json, stored in Figma as `hmi.dict`), component content is left out. 87 frames
 * are about 70 kB instead of 420 kB. unpack-frames.js is the other half and runs in Figma.
 *
 *   node scripts/figma/pack.mjs <captureDir> <outDir>             pack every dark portrait capture
 *   node scripts/figma/pack.mjs --print <outDir> <frame> [more…]  checksum + payload of a batch
 *
 * <captureDir> also needs components.json (capture.mjs --components). The dictionary must stay as it is in
 * Figma: a new one makes every stored `hmi.src` unreadable.
 */
import fs from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
if (args[0] === '--print') {
  const s = `[${args
    .slice(2)
    .map((f) => fs.readFileSync(resolve(args[1], f + '.json'), 'utf8'))
    .join(',')}]`;
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  console.log('HASH', h, s.length);
  console.log(s);
  process.exit(0);
}
const [inDir, outDir] = args;
const comps = new Map();
const setKeys = {};
const CS = JSON.parse(fs.readFileSync(resolve(inDir, 'components.json')));
const kids = (n) => [...(n.children || []), ...(n.slots || []).map((s) => s.node)];
for (const v of CS) {
  setKeys[v.set] = Object.keys(v.props);
  const T = [],
    I = [],
    P = new Map();
  const w = (n) => {
    if (n.type === 'text') T.push(n);
    if (n.type === 'icon') I.push(n);
    P.set(n.name, (P.get(n.name) || []).concat(n));
    kids(n).forEach(w);
  };
  w(v.root);
  comps.set(v.set + '|' + Object.values(v.props).join('|'), { T, I, P });
}
const R = (x) => Math.round(x * 10) / 10;
const stats = {};
const col = (c, t, a) => (t && !(a < 1) ? undefined : c);
const shortTok = (t) => t && t.replace(/^colour\//, '');
const hexish = (c) => c;
const fill = (p) =>
  p.kind === 'solid'
    ? [
        's',
        col(p.color, p.token, p.alpha) ?? 0,
        shortTok(p.token) || 0,
        ...(p.alpha != null && p.alpha < 1 ? [p.alpha] : []),
      ]
    : ['g', p.css, (p.stops || []).some((s) => s && s.some(Boolean)) ? p.stops : 0];
const FK = 'opacity radius radiusToken layout border edge shadow clip grow stretch abs'.split(' ');
const qr = (svg) => {
  const m = svg.match(/viewBox="0 0 (\d+) \1" width="(\d+)"/);
  const N = +m[1];
  const g = Array.from({ length: N }, () => Array(N).fill(0));
  for (const q of svg.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g))
    for (let i = 0; i < +q[3]; i++) g[+q[2]][+q[1] + i] = 1;
  return [N, +m[2], g.map((r) => BigInt('0b1' + r.join('')).toString(36)).join(' ')];
};
let trimmed = 0;
// live typing changes the field but not its marker: take the state from what the field shows
const fixInput = (n) => {
  if (n.set !== 'Input') return n;
  let t = [...(n.texts || [])],
    c = [...(n.textColors || [])];
  const k = n.props.Kind;
  let st = n.props.State;
  const last = c[t.length - 1];
  const err = t.length > 1 && last && /error/.test(last.token || '');
  const ph = c[0] && /faint/.test(c[0].token || '');
  if (k === 'password') st = err ? 'error' : t.length > 1 || /^•/.test(t[0]) ? 'filled' : 'empty';
  else if (k === 'number') st = err ? 'error' : ph ? 'empty' : 'filled';
  else if (k === 'text') {
    st = err ? 'error' : ph ? 'empty' : 'filled';
    const need = st === 'error' ? 3 : 2;
    if (t.length < need) {
      t.splice(1, 0, null);
      c.splice(1, 0, null);
    }
  }
  return { ...n, props: { ...n.props, State: st }, texts: t, textColors: c };
};
// texts the variant has and the screen does not → null (hidden); texts only the screen has → siblings on top
const align = (n, d) => {
  let t = [...(n.texts || [])],
    c = [...(n.textColors || [])],
    extra = [];
  const all = [];
  const w = (k) => {
    if (k.type === 'text') all.push(k);
    kids(k).forEach(w);
  };
  (n.children || []).forEach(w);
  const cut = (i, want) => {
    const x = all.find((q) => q.text === t[i]);
    if (x) extra.push(x);
    else console.log('no node for', t[i]);
    t.splice(i, 1);
    c.splice(i, 1);
  };
  if (n.set === 'Modal' && t.length < d.T.length && n.slots?.length) {
    t.splice(1, 0, null);
    c.splice(1, 0, null);
  }
  if (n.set === 'ParamRow') {
    const i = t.indexOf('★');
    if (i >= 0) cut(i);
  }
  if (n.set === 'MenuTile' && t.length > d.T.length) cut(1);
  if (n.set === 'Placeholder' && t.length > d.T.length) {
    const i = t.length - 1;
    const name = t[i];
    t.splice(i, 1);
    c.splice(i, 1);
    const f = (q) => {
      for (const k of q.children || []) {
        if (k.type === 'frame' && /^action/.test(k.name)) return k;
        const z = f(k);
        if (z) return z;
      }
    };
    const b = f(n);
    if (b) n = { ...n, h: b.y - 16 + 24 - n.y };
    if (b) extra.push(b);
    else console.log('no button', JSON.stringify(n).slice(0, 900));
  }
  if (!['Sheet', 'Input'].includes(n.set))
    while (t.length < d.T.length) {
      t.push(null);
      c.push(null);
    }
  return { n: { ...n, texts: t, textColors: c }, extra };
};
const extras = (n) => {
  if (n.type !== 'instance') return [];
  n = fixInput(n);
  const d = comps.get(n.set + '|' + Object.values(n.props).join('|'));
  return align(n, d).extra;
};
// a long file name breaks after any hyphen in the browser, in Figma only where a letter follows
const brk = (t) => t && t.replace(/\S{21,}/g, (w) => w.replace(/-(?=\d)/g, '-\u200b'));
const font = (f) => [
  f.family === 'Figtree' ? 0 : f.family,
  f.size,
  f.weight,
  f.lineHeight || 0,
  f.letterSpacing || 0,
  { left: 0, start: 0, center: 1, right: 2, end: 2 }[f.align] ?? 0,
  col(f.color, f.token, f.alpha) ?? 0,
  shortTok(f.token) || 0,
  ...(f.alpha != null && f.alpha < 1 ? [f.alpha] : []),
];
// two inline runs of one line ("Administrator · password …", "160 ms") become one text with a leading run
const joins = (a, b) =>
  a?.type === 'text' &&
  !/^\d+\.$/.test(a.text) &&
  b?.type === 'text' &&
  a.lines === 1 &&
  !a.vertical &&
  (a.opacity ?? 1) === (b.opacity ?? 1) &&
  a.y < b.y + b.h &&
  b.y < a.y + a.h &&
  (b.lines > 1
    ? b.boxX <= a.x + 1 && b.y <= a.y + 4 && a.x + a.w < b.boxX + b.boxW
    : Math.abs(b.x - a.x - a.w) < 7.5);
const join = (a, b) => {
  console.log('join', a.text, '+', b.text);
  const x = Math.min(a.x, b.x);
  return {
    ...b,
    lead: [a.text + ' ', a.font],
    text: a.text + ' ' + b.text,
    x,
    y: Math.min(a.y, b.y),
    w: b.lines > 1 ? Math.max(b.w, b.x + b.w - x) : b.x + b.w - x,
    h: Math.max(a.y + a.h, b.y + b.h) - Math.min(a.y, b.y),
    font: { ...b.font, align: a.font.align },
  };
};
const visible = (n) =>
  n.fills?.length || n.border || n.edge || n.shadow || n.clip || (n.opacity ?? 1) < 1;
const inter = (a, n) => {
  const x = Math.max(a[0], n.x),
    y = Math.max(a[1], n.y);
  return [x, y, Math.min(a[2], n.x + n.w), Math.min(a[3], n.y + n.h)];
};
const out = (c, n) =>
  n.x >= c[2] - 0.5 || n.y >= c[3] - 0.5 || n.x + n.w <= c[0] + 0.5 || n.y + n.h <= c[1] + 0.5;
const body = (n, clip) => {
  const x = {};
  if ((n.opacity ?? 1) !== 1) x.o = Math.round(n.opacity * 100) / 100;
  if (n.type === 'instance') {
    n = fixInput(n);
    const key = n.set + '|' + Object.values(n.props).join('|');
    const d = comps.get(key);
    if (!d) throw new Error('variant ' + key);
    const raw = [];
    const wt = (k) => {
      if (k.type === 'text') raw.push(k);
      kids(k).forEach(wt);
    };
    (n.children || []).forEach(wt);
    n = align(n, d).n;
    let t = n.texts.map(brk);
    const ln = t.map((s, i) => {
      const q = raw.find((z) => brk(z.text) === s);
      const m = d.T[i]?.maxLines;
      return q && m && q.lines > m ? q.lines : 0;
    });
    if (ln.some(Boolean)) x.L = ln;
    const zs = t.map((s, i) => {
      const q = raw.find((z) => brk(z.text) === s);
      const m = d.T[i];
      return s && q && m && !/^•/.test(s) && q.font.size !== m.font.size ? q.font.size : 0;
    });
    if (zs.some(Boolean)) x.z = zs;
    if (
      n.set === 'TableRow' &&
      (n.children || []).some((k) => k.x - n.x > 300 && !/force/.test(k.name))
    )
      x.h = ['force'];
    if (t.length !== d.T.length)
      console.log(
        'texts',
        key,
        JSON.stringify(t),
        'default',
        JSON.stringify(d.T.map((x) => x.text)),
      );
    if ((n.icons || []).length !== d.I.length)
      console.log(
        'icons',
        key,
        (n.icons || []).map((i) => i.icon).join(),
        'default',
        d.I.map((i) => i.icon).join(),
      );
    if (t.length <= d.T.length && t.every((s, i) => s === d.T[i].text)) t = 0;
    const tc = (n.textColors || []).map((c, i) => {
      const f = d.T[i]?.font;
      if (
        !c ||
        (f && (c.token || c.color) === (f.token || f.color) && (c.alpha ?? 1) === (f.alpha ?? 1))
      )
        return 0;
      return [
        col(c.color, c.token, c.alpha) ?? 0,
        shortTok(c.token) || 0,
        ...(c.alpha != null && c.alpha < 1 ? [c.alpha] : []),
      ];
    });
    if (tc.some(Boolean)) x.c = tc;
    const ic = n.icons || [];
    if (
      ic.some((c, i) => {
        const e = d.I[i];
        return (
          !e ||
          e.icon !== c.icon ||
          (e.token || e.color) !== (c.token || c.color) ||
          e.stroke !== c.stroke
        );
      })
    )
      x.i = ic.map((c) => [
        c.icon,
        col(c.color, c.token) ?? 0,
        shortTok(c.token) || 0,
        c.stroke ?? 1.5,
      ]);
    const op = (n.opacities || []).filter(
      (o) => !(d.P.get(o.name) || []).some((e) => Math.abs((e.opacity ?? 1) - o.opacity) < 0.01),
    );
    if (op.length) x.p = op.map((o) => [o.name, o.opacity]);
    const sz = (n.sizes || []).filter(
      (o) =>
        !(d.P.get(o.name) || []).some(
          (e) => Math.abs(e.w - o.w) < 0.6 && Math.abs(e.h - o.h) < 0.6,
        ),
    );
    if (sz.length) x.s = sz.map((o) => [o.name, R(o.w), R(o.h)]);
    if (n.slots?.length)
      x.S = n.slots.map((s) => [s.name, R(s.node.x - n.x), R(s.node.y - n.y), body(s.node, clip)]);
    return ['i', key, R(n.w), R(n.h), t, ...(Object.keys(x).length ? [x] : [])];
  }
  if (n.type === 'text') {
    if (n.vertical) x.v = n.vertical;
    if (n.maxLines) x.m = n.maxLines;
    if (n.lines > 1) x.l = n.lines;
    if (n.truncate && n.w > n.boxW + 0.5) x.t = 1;
    if (n.lead) x.a = [n.lead[0], font(n.lead[1])];
    if (x.m || x.l || x.t) x.b = [R(n.boxX - n.x), R(n.boxW)];
    const f = n.font;
    return [
      't',
      brk(n.text),
      R(n.w),
      R(n.h),
      [
        f.family === 'Figtree' ? 0 : f.family,
        f.size,
        f.weight,
        f.lineHeight || 0,
        f.letterSpacing || 0,
        { left: 0, start: 0, center: 1, right: 2, end: 2 }[f.align] ?? 0,
        col(f.color, f.token, f.alpha) ?? 0,
        shortTok(f.token) || 0,
        ...(f.alpha != null && f.alpha < 1 ? [f.alpha] : []),
      ],
      ...(Object.keys(x).length ? [x] : []),
    ];
  }
  if (n.type === 'icon') {
    if (n.rot) x.r = n.rot;
    return [
      'c',
      n.icon,
      R(n.w),
      R(n.h),
      col(n.color, n.token) ?? 0,
      shortTok(n.token) || 0,
      n.stroke ?? 1.5,
      ...(Object.keys(x).length ? [x] : []),
    ];
  }
  if (n.type === 'svg') {
    if (/data-qr=/.test(n.svg)) return ['q', R(n.w), R(n.h), ...qr(n.svg)];
    return ['v', n.svg, R(n.w), R(n.h), ...(x.o ? [x] : [])];
  }
  if (n.type === 'light')
    return ['l', Object.fromEntries(Object.entries(n).filter(([k]) => k !== 'x' && k !== 'y'))];
  const c2 = n.clip ? inter(clip, n) : clip;
  for (const k of FK) {
    const v = n[k];
    if (k === 'opacity' || v == null || v === false || (k === 'radius' && v.every((z) => z === 0)))
      continue;
    x[k] = v;
  }
  if (n.fills?.length) x.f = n.fills.map(fill);
  if (x.border)
    x.border = n.border.widths.every((w, i, a) => w === a[0])
      ? [
          n.border.widths[0],
          col(n.border.colors[0], n.border.tokens?.[0]) ?? 0,
          shortTok(n.border.tokens?.[0]) || 0,
        ]
      : n.border.widths.flatMap((w, i) =>
          w
            ? [
                [
                  i,
                  w,
                  col(n.border.colors[i], n.border.tokens?.[i]) ?? 0,
                  shortTok(n.border.tokens?.[i]) || 0,
                ],
              ]
            : [],
        );
  const ch = [];
  const flat = [];
  const add = (p) => {
    for (const k of p.children || []) {
      if (out(c2, k) && k.w > 0 && k.type !== 'light') {
        trimmed++;
        continue;
      }
      if (
        k.type === 'frame' &&
        /^(div|span|p|ul|li|section|label|button|h\d)$/.test(k.name) &&
        !visible(k) &&
        !k.layout &&
        !k.abs &&
        !p.layout
      ) {
        add(k);
        continue;
      }
      const l = flat[flat.length - 1];
      if (!p.layout && joins(l, k)) {
        flat[flat.length - 1] = join(l, k);
        continue;
      }
      flat.push(
        k.type === 'frame' && k.stretch && k.layout?.hugW && !p.layout
          ? { ...k, layout: { ...k.layout, hugW: false } }
          : k,
      );
      for (const e of extras(k))
        flat.push(
          e.type === 'frame' && e.stretch && e.layout
            ? { ...e, layout: { ...e.layout, hugW: false } }
            : e,
        );
    }
  };
  add(n);
  for (const k of flat) ch.push(R(k.x - n.x), R(k.y - n.y), body(k, c2));
  return [
    'f',
    /^(div|span)$/.test(n.name) ? 0 : n.name,
    R(n.w),
    R(n.h),
    x,
    ...(ch.length ? [ch] : []),
  ];
};
const frames = fs
  .readdirSync(inDir)
  .filter((f) => /-dark-portrait-.*\.json$/.test(f))
  .map((f) => {
    const c = JSON.parse(fs.readFileSync(resolve(inDir, f), 'utf8'));
    return [f.replace('-dark-portrait', ''), c.name, body(c.root, [0, 0, 480, 800])];
  });
// value → '@<index in base 36>' for everything the dictionary knows
const DICT = JSON.parse(fs.readFileSync(resolve(here, 'pack-dict.json'), 'utf8'));
const seen = new Map();
const open = (v) => {
  if (typeof v === 'string' && /^@[0-9a-z]+$/.test(v)) {
    if (!seen.has(v)) seen.set(v, open(DICT[parseInt(v.slice(1), 36)]));
    return seen.get(v);
  }
  if (Array.isArray(v)) return v.map(open);
  if (v && typeof v === 'object')
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, open(x)]));
  return v;
};
const names = new Map(DICT.map((v, i) => [JSON.stringify(open(v)), '@' + i.toString(36)]));
const enc = (v, top) => {
  if (!v || typeof v !== 'object') return v;
  const s = JSON.stringify(v);
  if (!top && names.has(s)) return names.get(s);
  return Array.isArray(v)
    ? v.map((x) => enc(x))
    : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)]));
};
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(resolve(outDir, '_sets.json'), JSON.stringify(setKeys)); // `hmi.sets` in Figma
let total = 0;
for (const [f, name, b] of frames) {
  const s = JSON.stringify([name, enc(b, true)]);
  fs.writeFileSync(resolve(outDir, f), s);
  total += s.length;
}
console.log(
  `${frames.length} frames, ${total} characters, ${trimmed} layers outside the screen left out`,
);
