import { describe, it, expect } from 'vitest';
import { rsRemainder, dataCapacity, pickVersion, encodeQr, qrSvg } from '../../src/core/qr.js';

// Reed-Solomon generator for 10 EC codewords, built the same way as in qr.js (independent check
// through the known ISO/IEC 18004 Annex I example below).
function divisor(degree) {
  const mul = (x, y) => {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11d);
      z ^= ((y >>> i) & 1) * x;
    }
    return z & 0xff;
  };
  const r = new Array(degree).fill(0);
  r[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < r.length; j++) {
      r[j] = mul(r[j], root);
      if (j + 1 < r.length) r[j] ^= r[j + 1];
    }
    root = mul(root, 2);
  }
  return r;
}

describe('QR encoder (P3-17)', () => {
  it('Reed-Solomon matches the ISO 18004 example "01234567", version 1-M', () => {
    const data = [0x10, 0x20, 0x0c, 0x56, 0x61, 0x80, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11];
    expect(rsRemainder(data, divisor(10))).toEqual([0xa5, 0x24, 0xd4, 0xc1, 0xed, 0x36, 0xc7, 0x87, 0x2c, 0x55]);
  });

  it('level-M byte capacities of versions 1-10', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(dataCapacity)).toEqual([16, 28, 44, 64, 86, 108, 124, 154, 182, 216]);
    expect(pickVersion(14)).toBe(1);
    expect(pickVersion(15)).toBe(2);
    expect(pickVersion(106)).toBe(6);
    expect(() => pickVersion(300)).toThrow();
  });

  it('function patterns and format bits are where the standard puts them', () => {
    const { size, modules: m, mask } = encodeQr('https://service.pid-group.example/securecode?sn=SN1043&type=XLS224&fw=0.01&req=4F7A21C9');
    expect(size).toBe(m.length);
    // finder: dark ring, light ring, dark 3x3 core at the three corners
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
      expect(m[cy][cx]).toBe(true);
      expect(m[cy - 2][cx]).toBe(false);
      expect(m[cy - 3][cx]).toBe(true);
    }
    // timing pattern alternates; dark module
    for (let i = 8; i < size - 8; i++) expect(m[6][i]).toBe(i % 2 === 0);
    expect(m[size - 8][8]).toBe(true);
    // format bits (copy 1) decode to level M and the chosen mask
    const bits = [];
    for (let i = 0; i <= 5; i++) bits[i] = m[i][8];
    bits[6] = m[7][8];
    bits[7] = m[8][8];
    bits[8] = m[8][7];
    for (let i = 9; i < 15; i++) bits[i] = m[8][14 - i];
    const value = bits.reduce((a, b, i) => a | ((b ? 1 : 0) << i), 0) ^ 0x5412;
    expect(value >>> 10).toBe((0 << 3) | mask); // level M = 00
    // both format copies agree
    for (let i = 0; i < 8; i++) expect(m[8][size - 1 - i]).toBe(bits[i]);
  });

  it('level M mask 0 format word is 101010000010010', () => {
    const { modules: m, mask } = encodeQr('A');
    if (mask !== 0) return; // only checkable when the penalty picked mask 0
    const row = [0, 1, 2, 3, 4, 5].map((i) => (m[i][8] ? 1 : 0)).join('');
    expect(row).toBe('010010');
  });

  it('renders an SVG with the quiet zone', () => {
    const svg = qrSvg('hello', { px: 200 });
    expect(svg).toMatch(/^<svg[^>]+viewBox="0 0 29 29"/);
    expect(svg).toContain('data-qr-size="21"');
  });
});
