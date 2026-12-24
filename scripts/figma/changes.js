/* global figma */
/**
 * Finds what the designer changed in Figma since the last sync ("sync", see docs/FIGMA.md).
 *
 * Runs inside Figma through `figma_execute`. The source is kept in the file as plugin data `hmi.changes`
 * (after a change here, store it again: docs/FIGMA.md, "Sync from Figma"). Use:
 *   const c = new Function(figma.root.getPluginData('hmi.changes') + '\nreturn hmiChanges;')();
 *   return await c.diff();                        // differences since the baseline
 *   return await c.diff({ page: 'Portrait', offset: 80 });
 *   return await c.compare('<id a>', '<id b>');   // a "- tweak" copy against the frame it came from
 *   return await c.baseline({ note: 'DT-94', keep: ['<id>'] }); // keep = open items, reported again next time
 *
 * Values that follow from something else are left out, so one edit gives one line: the position inside auto
 * layout, hugging and filling sizes, the colour behind a variable, the font behind a text style, and on an
 * instance everything that comes from its component.
 */
// eslint-disable-next-line no-unused-vars
const hmiChanges = (() => {
  const PAGES = (name) => name.startsWith('HMI /') || name.startsWith('Icons v1');
  const PART = 90000; // Figma takes 100 kB per plugin data entry
  const LISTS = ['fills', 'strokes', 'effects']; // each entry carries its own binding, opacity stays visible
  const round = (v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);
  const hash = (s) => {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h;
  };
  const hex = (c) =>
    '#' +
    [c.r, c.g, c.b, ...(c.a === undefined || c.a === 1 ? [] : [c.a])]
      .map((v) =>
        Math.round(v * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');

  /** Any plugin API value as plain data: colours as hex, a bound value as its variable only. */
  function plain(v) {
    if (v === figma.mixed) return 'mixed';
    if (typeof v === 'number') return round(v);
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(plain);
    if (v.type === 'VARIABLE_ALIAS') return '{' + v.id + '}';
    if ('r' in v && 'g' in v && 'b' in v) return hex(v);
    const bound = v.boundVariables || {};
    const out = {};
    for (const k of Object.keys(v)) {
      if (k === 'boundVariables' || v[k] === undefined) continue;
      if (k === 'blendMode' && v[k] === 'NORMAL') continue;
      if ((k === 'visible' || k === 'opacity') && (v[k] === true || v[k] === 1)) continue;
      out[k] = plain(bound[k] || v[k]);
    }
    return out;
  }

  const LAYOUT = [
    'layoutWrap',
    'primaryAxisAlignItems',
    'counterAxisAlignItems',
    'itemSpacing',
    'counterAxisSpacing',
    'paddingTop',
    'paddingRight',
    'paddingBottom',
    'paddingLeft',
    'strokesIncludedInLayout',
  ];
  const RADII = ['topLeftRadius', 'topRightRadius', 'bottomRightRadius', 'bottomLeftRadius'];
  const WEIGHTS = [
    'strokeTopWeight',
    'strokeRightWeight',
    'strokeBottomWeight',
    'strokeLeftWeight',
  ];
  const TEXT = [
    'fontName',
    'fontSize',
    'lineHeight',
    'letterSpacing',
    'textCase',
    'textDecoration',
  ];

  function record(n, parent, index, mainId) {
    const r = { type: n.type, name: n.name, parent: parent ? parent.id : '', index };
    if (n.type === 'PAGE') return r;
    const bound = n.boundVariables || {};
    const put = (k, v, usual) => {
      if (v === undefined) return;
      const p = plain(v);
      if (p === usual || (Array.isArray(p) && !p.length)) return;
      r[k] = p;
    };
    const own = (k, usual) => {
      if (k in n) put(k, k in bound && !LISTS.includes(k) ? bound[k] : n[k], usual);
    };
    const inFlow =
      parent &&
      'layoutMode' in parent &&
      parent.layoutMode !== 'NONE' &&
      n.layoutPositioning !== 'ABSOLUTE';
    if (!inFlow) {
      own('x');
      own('y');
    }
    own('visible', true);

    if (n.type === 'INSTANCE') {
      r.component = mainId || 'missing';
      const props = {};
      for (const [k, p] of Object.entries(n.componentProperties))
        if (p.type !== 'VARIANT') props[k] = plain(p.value);
      if (Object.keys(props).length) r.props = props;
      return r; // overrides are added by addOverrides
    }

    own('opacity', 1);
    own('rotation', 0);
    own('blendMode', 'PASS_THROUGH');
    if ('layoutSizingHorizontal' in n && (inFlow || (n.layoutMode && n.layoutMode !== 'NONE'))) {
      own('layoutSizingHorizontal', 'FIXED');
      own('layoutSizingVertical', 'FIXED');
    }
    const autoText = n.type === 'TEXT' ? n.textAutoResize : '';
    if (n.type !== 'COMPONENT_SET' && n.type !== 'GROUP') {
      if ((n.layoutSizingHorizontal || 'FIXED') === 'FIXED' && autoText !== 'WIDTH_AND_HEIGHT')
        own('width');
      if ((n.layoutSizingVertical || 'FIXED') === 'FIXED' && (!autoText || autoText === 'NONE'))
        own('height');
    }
    for (const k of ['minWidth', 'maxWidth', 'minHeight', 'maxHeight']) own(k, null);
    if (inFlow) own('layoutAlign', 'INHERIT');
    own('layoutPositioning', 'AUTO');
    if (!inFlow && n.constraints)
      put('constraints', n.constraints.horizontal + ' ' + n.constraints.vertical, 'MIN MIN');
    if (n.layoutMode && n.layoutMode !== 'NONE') {
      r.layoutMode = n.layoutMode;
      for (const k of LAYOUT) {
        // with "space between" Figma works the gap out itself
        if (k === 'itemSpacing' && n.primaryAxisAlignItems === 'SPACE_BETWEEN') continue;
        own(k, 0);
      }
    }
    own('clipsContent', false);
    own('isMask', false);
    own('fills');
    own('strokes');
    if (n.strokes && n.strokes.length) {
      if (WEIGHTS[0] in n) for (const k of WEIGHTS) own(k);
      else own('strokeWeight');
      own('strokeAlign');
      own('dashPattern');
      own('strokeCap', 'NONE');
      own('strokeJoin', 'MITER');
    }
    if (RADII[0] in n) for (const k of RADII) own(k, 0);
    own('effects');
    own('effectStyleId', '');
    own('fillStyleId', '');
    own('strokeStyleId', '');
    if (n.explicitVariableModes && Object.keys(n.explicitVariableModes).length)
      put('modes', n.explicitVariableModes);
    if ('vectorPaths' in n) r.shape = hash(JSON.stringify(n.vectorPaths));
    if (n.type === 'COMPONENT_SET' || (n.type === 'COMPONENT' && parent.type !== 'COMPONENT_SET')) {
      const defs = plain(n.componentPropertyDefinitions);
      if (Object.keys(defs).length) r.properties = defs;
    }
    own('componentPropertyReferences', null);
    if (n.type === 'TEXT') {
      own('characters');
      own('textAutoResize');
      own('textAlignHorizontal', 'LEFT');
      own('textAlignVertical', 'TOP');
      own('textTruncation', 'DISABLED');
      own('maxLines', null);
      own('textStyleId', '');
      if (!n.textStyleId) for (const k of TEXT) own(k);
      if ([...TEXT, 'textStyleId', 'fills'].some((k) => n[k] === figma.mixed))
        r.runs = plain(n.getStyledTextSegments(['fontName', 'fontSize', 'textStyleId', 'fills']));
    }
    return r;
  }

  /** What was changed on an instance and inside it, as `<layer id> · <field>`. */
  function overrideValues(inst, main, nodes) {
    const out = {};
    for (const o of inst.overrides) {
      const self = o.id === inst.id;
      const n = self ? inst : nodes.get(o.id);
      if (!n) continue;
      for (const f of o.overriddenFields) {
        let v;
        try {
          v = n[f];
        } catch {
          continue;
        }
        if (v === undefined || typeof v === 'function') continue;
        if (self && ['name', 'x', 'y', 'visible', 'componentProperties'].includes(f)) continue;
        // Figma marks the size as changed along with a text; it counts only when it differs
        if (self && main && (f === 'width' || f === 'height') && round(main[f]) === round(v))
          continue;
        // sizes that come from the content or the parent are results, not edits
        if (f === 'width' && 'layoutSizingHorizontal' in n && n.layoutSizingHorizontal !== 'FIXED')
          continue;
        if (f === 'height' && 'layoutSizingVertical' in n && n.layoutSizingVertical !== 'FIXED')
          continue;
        const bound = n.boundVariables && n.boundVariables[f];
        if (f === 'boundVariables') v = Object.keys(v).length ? v : null;
        const key = self ? f : o.id.slice(o.id.indexOf(';') + 1) + ' · ' + f;
        out[key] = plain(bound && !LISTS.includes(f) ? bound : v);
      }
    }
    return out;
  }

  /** Records of every layer below the given roots. */
  async function readTrees(roots) {
    const list = [];
    const walk = (n, parent, index) => {
      list.push([n, parent, index]);
      if (n.type !== 'INSTANCE' && 'children' in n) n.children.forEach((c, i) => walk(c, n, i));
    };
    for (const [n, parent, index] of roots) walk(n, parent, index);
    const instances = list.filter(([n]) => n.type === 'INSTANCE').map(([n]) => n);
    // one Promise.all each: a loop that awaits one by one never comes back through the bridge
    const mains = await Promise.all(instances.map((n) => n.getMainComponentAsync()));
    const mainOf = new Map(instances.map((n, i) => [n.id, mains[i]]));
    // read from the instance itself: thousands of getNodeByIdAsync calls run into Figma's 10 s limit
    const nodes = new Map();
    for (const n of instances) {
      const wanted = new Set(n.overrides.map((o) => o.id));
      wanted.delete(n.id);
      if (wanted.size) for (const x of n.findAll((l) => wanted.has(l.id))) nodes.set(x.id, x);
    }
    const out = new Map();
    for (const [n, parent, index] of list) {
      const main = mainOf.get(n.id);
      const r = record(n, parent, index, main && main.id);
      if (n.type === 'INSTANCE') Object.assign(r, overrideValues(n, main, nodes));
      out.set(n.id, r);
    }
    return out;
  }

  async function snapshot() {
    const pages = figma.root.children.filter((p) => PAGES(p.name));
    await Promise.all(pages.map((p) => p.loadAsync()));
    const all = await readTrees(pages.map((p) => [p, null, 0]));
    const [cols, vars, text, paint, effect] = await Promise.all([
      figma.variables.getLocalVariableCollectionsAsync(),
      figma.variables.getLocalVariablesAsync(),
      figma.getLocalTextStylesAsync(),
      figma.getLocalPaintStylesAsync(),
      figma.getLocalEffectStylesAsync(),
    ]);
    const modes = new Map();
    for (const c of cols) {
      all.set(c.id, {
        type: 'COLLECTION',
        name: c.name,
        modes: c.modes.map((m) => m.name).join(', '),
      });
      for (const m of c.modes) modes.set(m.modeId, m.name);
    }
    for (const v of vars) {
      const r = { type: 'VARIABLE', name: v.name, collection: v.variableCollectionId };
      for (const [m, value] of Object.entries(v.valuesByMode))
        r['value ' + (modes.get(m) || m)] = plain(value);
      all.set(v.id, r);
    }
    for (const s of [...text, ...paint, ...effect]) {
      const r = { type: s.type + ' STYLE', name: s.name };
      const bound = s.boundVariables || {};
      for (const k of [...TEXT, 'paints', 'effects'])
        if (k in s) r[k] = plain((!LISTS.includes(k) && k !== 'paints' && bound[k]) || s[k]);
      all.set(s.id, r);
    }
    return all;
  }

  /* ---- storage: every distinct value once, a record is a list of indexes --------------------------- */
  function encode(records) {
    const dict = [];
    const seen = new Map();
    const at = (v) => {
      const s = JSON.stringify(v);
      if (!seen.has(s)) seen.set(s, dict.push(v) - 1);
      return seen.get(s);
    };
    const rows = [];
    for (const [id, r] of records) {
      const keys = Object.keys(r);
      rows.push([id, at(keys), ...keys.map((k) => (k === 'index' ? r[k] : at(r[k])))]);
    }
    // plain ASCII, so that a character is a byte
    return JSON.stringify({ dict, rows }).replace(
      /[\u007f-\uffff]/g,
      (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
    );
  }

  function decode(s) {
    const { dict, rows } = JSON.parse(s);
    const out = new Map();
    for (const [id, keys, ...values] of rows) {
      const r = {};
      dict[keys].forEach((k, i) => (r[k] = k === 'index' ? values[i] : dict[values[i]]));
      out.set(id, r);
    }
    return out;
  }

  function load() {
    const meta = JSON.parse(figma.root.getPluginData('hmi.base') || 'null');
    if (!meta) return null;
    let s = '';
    for (let i = 0; i < meta.parts; i++) s += figma.root.getPluginData('hmi.base.' + i);
    if (hash(s) !== meta.hash)
      throw new Error('The stored baseline is damaged; take the version history instead.');
    return { meta, records: decode(s) };
  }

  async function baseline({ note = '', keep = [] } = {}) {
    const now = await snapshot();
    const old = keep.length ? load() : null;
    if (keep.length && !old) throw new Error('keep needs an earlier baseline');
    for (const id of keep) {
      if (!now.has(id) && !old.records.has(id)) throw new Error('unknown id in keep: ' + id);
      if (old.records.has(id)) now.set(id, old.records.get(id));
      else now.delete(id);
    }
    const s = encode(now);
    const parts = Math.ceil(s.length / PART);
    figma.commitUndo(); // the designer's own undo steps stay apart from this
    for (let i = 0; i < parts; i++)
      figma.root.setPluginData('hmi.base.' + i, s.slice(i * PART, (i + 1) * PART));
    for (const k of figma.root.getPluginDataKeys())
      if (/^hmi\.base\.\d+$/.test(k) && Number(k.slice(9)) >= parts)
        figma.root.setPluginData(k, '');
    const meta = {
      at: new Date().toISOString(),
      note,
      keep,
      parts,
      hash: hash(s),
      layers: now.size,
      size: s.length,
    };
    figma.root.setPluginData('hmi.base', JSON.stringify(meta));
    figma.commitUndo();
    load(); // read back: throws when a part did not arrive whole
    return meta;
  }

  /* ---- comparing ------------------------------------------------------------------------------------ */
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  function fieldsOf(a, b) {
    const out = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (k === 'index' || same(a[k], b[k])) continue;
      out[k] = [a[k] === undefined ? '–' : a[k], b[k] === undefined ? '–' : b[k]];
    }
    return out;
  }

  /** Ids in a value become names, so the report can be read. */
  function readable(value, ...maps) {
    const nameOf = (id) => {
      for (const m of maps) if (m.has(id)) return m.get(id).name;
      return id;
    };
    return JSON.parse(
      JSON.stringify(value).replace(
        /VariableID:[\w/:]+|VariableCollectionId:[\w/:]+|S:[0-9a-f]+,[\d:]*/g,
        (id) => JSON.stringify(nameOf(id)).slice(1, -1),
      ),
    );
  }

  async function diff({ page = '', offset = 0, limit = 80 } = {}) {
    const base = load();
    if (!base) throw new Error('No baseline yet: run baseline() first.');
    const old = base.records;
    const now = await snapshot();
    const path = (id, map) => {
      const names = [];
      for (let r = map.get(id); r; r = map.get(r.parent)) names.unshift(r.name);
      return names.join(' › ');
    };
    const size = (id, kids) => 1 + (kids.get(id) || []).reduce((n, c) => n + size(c, kids), 0);
    const childrenOf = (map) => {
      const kids = new Map();
      for (const [id, r] of map) {
        if (!r.parent) continue;
        if (!kids.has(r.parent)) kids.set(r.parent, []);
        kids.get(r.parent).push(id);
      }
      for (const list of kids.values()) list.sort((a, b) => map.get(a).index - map.get(b).index);
      return kids;
    };
    const oldKids = childrenOf(old);
    const nowKids = childrenOf(now);
    const list = [];
    for (const [id, r] of now) {
      const was = old.get(id);
      if (!was) {
        if (!r.parent || old.has(r.parent))
          list.push({
            id,
            what: 'added',
            type: r.type,
            path: path(id, now),
            layers: size(id, nowKids),
          });
        continue;
      }
      const fields = fieldsOf(was, r);
      for (const k of ['parent', 'component'])
        if (fields[k])
          fields[k] = fields[k].map((x) => {
            const m = now.has(x) ? now : old;
            return m.has(x) ? path(x, m) : x;
          });
      const stay = (kids, other) =>
        (kids.get(id) || []).filter((c) => other.has(c) && other.get(c).parent === id);
      const before = stay(oldKids, now);
      const after = stay(nowKids, old);
      if (!same(before, after))
        fields.order = [before.map((c) => old.get(c).name), after.map((c) => now.get(c).name)];
      if (Object.keys(fields).length)
        list.push({
          id,
          what: 'changed',
          type: r.type,
          path: path(id, now),
          fields: readable(fields, now, old),
        });
    }
    for (const [id, r] of old)
      if (!now.has(id) && (!r.parent || now.has(r.parent)))
        list.push({
          id,
          what: 'removed',
          type: r.type,
          path: path(id, old),
          layers: size(id, oldKids),
        });
    const hits = list.filter((x) => x.path.includes(page));
    const byPage = {};
    for (const x of hits) {
      const p =
        x.path.includes(' › ') || x.type === 'PAGE'
          ? x.path.split(' › ')[0]
          : 'Variables and styles';
      byPage[p] = (byPage[p] || 0) + 1;
    }
    return {
      base: base.meta,
      total: hits.length,
      byPage,
      offset,
      changes: hits.slice(offset, offset + limit),
    };
  }

  /** Two frames layer by layer; layers are matched by name and order among equal names. */
  async function compare(idA, idB) {
    const [a, b] = await Promise.all([idA, idB].map((id) => figma.getNodeByIdAsync(id)));
    if (!a || !b) throw new Error('layer not found: ' + (a ? idB : idA));
    const byPath = async (root) => {
      const records = await readTrees([[root, null, 0]]);
      const count = new Map();
      const paths = new Map([[root.id, '']]);
      const out = new Map();
      for (const [id, r] of records) {
        if (id !== root.id) {
          const key = paths.get(r.parent) + ' › ' + r.name;
          const nth = (count.get(key) || 0) + 1;
          count.set(key, nth);
          paths.set(id, nth > 1 ? key + ' #' + nth : key);
        }
        const { parent, ...rest } = r;
        out.set(paths.get(id), { id, parent, rest });
      }
      return out;
    };
    const [A, B, vars] = [
      await byPath(a),
      await byPath(b),
      await figma.variables.getLocalVariablesAsync(),
    ];
    const names = new Map(vars.map((v) => [v.id, v]));
    const changes = [];
    for (const [p, { id, rest }] of B) {
      if (!A.has(p)) changes.push({ id, what: 'added', path: p });
      else {
        const fields = fieldsOf(A.get(p).rest, rest);
        if (p === '') for (const k of ['name', 'x', 'y']) delete fields[k];
        if (Object.keys(fields).length)
          changes.push({ id, what: 'changed', path: p, fields: readable(fields, names) });
      }
    }
    for (const [p, { id }] of A) if (!B.has(p)) changes.push({ id, what: 'removed', path: p });
    return { from: a.name, to: b.name, total: changes.length, changes };
  }

  return { baseline, diff, compare };
})();
