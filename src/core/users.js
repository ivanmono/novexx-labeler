/**
 * User administration rules (docx §8.14, plan P3-16b). Pure helpers.
 *
 *   - Accounts are disabled, never deleted (audit trail).
 *   - An administrator (L3) edits L1 and L2 accounts and their own; other L3 accounts only inside
 *     an L4 session. Nobody changes their own level (that needs a second administrator).
 *   - Black- / white-listed parameters are ParamID lists; an ID is in at most one of them.
 */

/** May the session at `level` (account `selfId`) edit account `u`? */
export function canEditUser(u, { level, selfId }) {
  if (!u || level < 3) return false;
  if (u.id === selfId) return true;
  return u.level < 3 || level >= 4;
}

/** May the level of `u` be changed by this session? (never your own) */
export const canChangeLevel = (u, ctx) => canEditUser(u, ctx) && u.id !== ctx.selfId;

/** Enabled accounts first by level (high → low) then name; disabled ones separately. */
export function sortUsers(users) {
  const by = (a, b) => b.level - a.level || String(a.name).localeCompare(String(b.name));
  return {
    enabled: users.filter((u) => u.enabled).sort(by),
    disabled: users.filter((u) => !u.enabled).sort(by),
  };
}

/**
 * Add a ParamID to a list. @returns {{ ok:true, list:number[] } | { ok:false, error:'empty'|'unknown'|'twice'|'other' }}
 * @param {'blacklist'|'whitelist'} which
 */
export function addParamId(u, which, raw, paramExists) {
  const id = Number(String(raw ?? '').trim());
  if (!String(raw ?? '').trim() || !Number.isInteger(id)) return { ok: false, error: 'empty' };
  if (!paramExists(id)) return { ok: false, error: 'unknown' };
  const list = u[which] ?? [];
  if (list.includes(id)) return { ok: false, error: 'twice' };
  const other = which === 'blacklist' ? 'whitelist' : 'blacklist';
  if ((u[other] ?? []).includes(id)) return { ok: false, error: 'other' };
  return { ok: true, list: [...list, id].sort((a, b) => a - b) };
}

/** Patch one account in the list (immutably). */
export const patchUser = (users, id, patch) => users.map((u) => (u.id === id ? { ...u, ...patch } : u));
