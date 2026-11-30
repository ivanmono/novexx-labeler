import { describe, it, expect } from 'vitest';
import { searchParams, SEARCH_LIMIT } from '../../src/core/search.js';

const p = (id, name, labels, extra = {}) => ({ id, name, labels, screens: ['label'], ...extra });
const params = [
  p(117, 'Label_Length', ['Label Length', 'Etikettenlänge']),
  p(1170, 'Other', ['Something', 'Etwas']),
  p(176, 'Max_label_length', ['Label Maximum Length', 'Maximale Etikettenlänge']),
  p(300, 'Secret', ['Secret length', 'Geheim'], { secret: true }),
  p(301, 'Nowhere', ['Label nowhere', 'Nirgends'], { screens: [] }),
];
const env = (extra = {}) => ({
  canRead: (x) => !x.secret,
  labels: (x) => x.labels,
  ...extra,
});

describe('parameter search (P3-20)', () => {
  it('starts at the second character', () => {
    expect(searchParams(params, 'l', env()).tooShort).toBe(true);
    expect(searchParams(params, 'la', env()).tooShort).toBe(false);
  });

  it('IDs: exact first, then prefix', () => {
    const r = searchParams(params, '117', env());
    expect(r.results.map((x) => x.param.id)).toEqual([117, 1170]);
  });

  it('names in both languages, umlauts and underscores folded', () => {
    expect(searchParams(params, 'etikettenlange', env()).results.map((x) => x.param.id)).toEqual([117, 176]);
    expect(searchParams(params, 'max label', env()).results.map((x) => x.param.id)).toEqual([176]);
    expect(searchParams(params, 'length', env()).results[0].param.id).toBe(117);
  });

  it('leaves out what the level may not read, what is hidden and what lives on no screen', () => {
    const ids = searchParams(params, 'l', { ...env(), limit: 99 }).results;
    expect(ids).toEqual([]);
    const r = searchParams(params, 'le', env({ visible: (x) => x.id !== 176 })).results.map((x) => x.param.id);
    expect(r).toContain(117);
    expect(r).not.toContain(176); // condition false
    expect(r).not.toContain(300); // not readable
    expect(r).not.toContain(301); // on no screen
  });

  it('caps the results and reports the total', () => {
    const many = Array.from({ length: SEARCH_LIMIT + 7 }, (_, i) => p(1000 + i, `Param_${i}`, [`Speed ${i}`, `Tempo ${i}`]));
    const r = searchParams(many, 'speed', env());
    expect(r.results).toHaveLength(SEARCH_LIMIT);
    expect(r.total).toBe(SEARCH_LIMIT + 7);
  });
});
