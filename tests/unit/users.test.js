import { describe, it, expect } from 'vitest';
import { canEditUser, canChangeLevel, sortUsers, addParamId, patchUser } from '../../src/core/users.js';

const u = (id, level, extra = {}) => ({ id, name: id, level, enabled: true, blacklist: [], whitelist: [], ...extra });

describe('user administration rules (P3-16b)', () => {
  it('L3 edits L1, L2 and own; other L3 only in an L4 session; never below L3', () => {
    const me = { level: 3, selfId: 'me' };
    expect(canEditUser(u('a', 1), me)).toBe(true);
    expect(canEditUser(u('b', 2), me)).toBe(true);
    expect(canEditUser(u('me', 3), me)).toBe(true);
    expect(canEditUser(u('other', 3), me)).toBe(false);
    expect(canEditUser(u('other', 3), { level: 4, selfId: 'me' })).toBe(true);
    expect(canEditUser(u('a', 1), { level: 2, selfId: 'x' })).toBe(false);
  });

  it('nobody changes their own level', () => {
    expect(canChangeLevel(u('me', 3), { level: 3, selfId: 'me' })).toBe(false);
    expect(canChangeLevel(u('a', 1), { level: 3, selfId: 'me' })).toBe(true);
  });

  it('sorts enabled by level then name, disabled apart', () => {
    const { enabled, disabled } = sortUsers([u('b', 1), u('a', 1), u('z', 3), u('x', 1, { enabled: false })]);
    expect(enabled.map((x) => x.id)).toEqual(['z', 'a', 'b']);
    expect(disabled.map((x) => x.id)).toEqual(['x']);
  });

  it('ParamID lists: known IDs, once, in one list only', () => {
    const exists = (id) => [117, 122].includes(id);
    const user = u('a', 1, { whitelist: [122] });
    expect(addParamId(user, 'blacklist', '117', exists)).toEqual({ ok: true, list: [117] });
    expect(addParamId(user, 'blacklist', '', exists)).toEqual({ ok: false, error: 'empty' });
    expect(addParamId(user, 'blacklist', '9999', exists)).toEqual({ ok: false, error: 'unknown' });
    expect(addParamId(user, 'blacklist', '122', exists)).toEqual({ ok: false, error: 'other' });
    expect(addParamId({ ...user, blacklist: [117] }, 'blacklist', '117', exists)).toEqual({ ok: false, error: 'twice' });
  });

  it('patches one account immutably', () => {
    const list = [u('a', 1), u('b', 2)];
    const next = patchUser(list, 'b', { level: 1 });
    expect(next[1].level).toBe(1);
    expect(list[1].level).toBe(2);
    expect(next[0]).toBe(list[0]);
  });
});
