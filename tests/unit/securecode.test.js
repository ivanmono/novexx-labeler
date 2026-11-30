import { describe, it, expect } from 'vitest';
import {
  requestId,
  serviceCode,
  requestUrl,
  requestsLeft,
  normaliseCode,
  checkCode,
  REQUEST_VALID_MS,
} from '../../src/core/securecode.js';

describe('secure code (P3-17)', () => {
  const now = new Date(2026, 10, 30, 10, 0).getTime();
  const id = requestId('SN 1043', now);

  it('request numbers and service codes are stable and bound to the machine', () => {
    expect(id).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect(requestId('SN 1043', now)).toBe(id);
    expect(serviceCode(id, 'SN 1043')).toMatch(/^\d{8}$/);
    expect(serviceCode(id, 'SN 1043')).not.toBe(serviceCode(id, 'SN 0988'));
  });

  it('the link carries serial, type, firmware and request, no spaces', () => {
    expect(requestUrl({ serial: 'SN 1043', type: 'XLS 224', fw: '0.01', reqId: id })).toBe(
      `https://service.pid-group.example/securecode?sn=SN1043&type=XLS224&fw=0.01&req=${id}`,
    );
  });

  it('requests per day: limited, 0 = no limit', () => {
    const reqs = [{ at: now - 3600_000 }, { at: now - 86_400_000 * 2 }];
    expect(requestsLeft(reqs, 3, now)).toBe(2);
    expect(requestsLeft(reqs, 1, now)).toBe(0);
    expect(requestsLeft(reqs, 0, now)).toBe(Infinity);
  });

  it('checks codes: format, match, used, expired', () => {
    const code = serviceCode(id, 'SN 1043');
    const reqs = [{ id, at: now }];
    expect(normaliseCode(`${code.slice(0, 4)} ${code.slice(4)}`)).toBe(code);
    expect(checkCode('123', reqs, 'SN 1043', now)).toEqual({ ok: false, error: 'format' });
    expect(checkCode(code, [], 'SN 1043', now)).toEqual({ ok: false, error: 'none' });
    expect(checkCode('00000000', reqs, 'SN 1043', now).error).toBe('wrong');
    expect(checkCode(code, reqs, 'SN 1043', now)).toEqual({ ok: true, req: reqs[0] });
    expect(checkCode(code, [{ ...reqs[0], usedAt: now }], 'SN 1043', now).error).toBe('used');
    expect(checkCode(code, reqs, 'SN 1043', now + REQUEST_VALID_MS + 1).error).toBe('expired');
  });
});

import { fillReportTemplate } from '../../src/core/securecode.js';

describe('reporting QR template (P3-19)', () => {
  const tpl = 'https://partner.pid-group.example/report?sn={serial}&type={machine}&fw={fw}';
  it('fills serial, machine and firmware, URL-encoded without spaces', () => {
    const r = fillReportTemplate(tpl, { serial: 'SN 1043', machine: 'XLS 224', fw: '0.01' });
    expect(r.url).toBe('https://partner.pid-group.example/report?sn=SN1043&type=XLS224&fw=0.01');
    expect(r.fields.map((f) => f.key)).toEqual(['serial', 'machine', 'fw']);
    expect(r.missing).toEqual([]);
  });
  it('reports missing values and leaves unknown placeholders', () => {
    const r = fillReportTemplate(`${tpl}&x={other}`, { serial: '', machine: 'XLS 224', fw: '0.01' });
    expect(r.missing).toEqual(['serial']);
    expect(r.url).toContain('x={other}');
  });
});
