/**
 * Input validation for the editors (docx §7.3: an invalid entry is explained, never corrected
 * silently). Pure functions; the editors turn the `error` code into a text.
 */

/**
 * Validate a raw numeric entry against a parameter's type and range.
 * @returns {{ ok: boolean, value?: number, error?: 'empty'|'nan'|'integer'|'min'|'max' }}
 */
export function validateNumber(param, raw) {
  const s = String(raw ?? '').trim();
  if (s === '' || s === '-' || s === '.') return { ok: false, error: 'empty' };
  const n = Number(s);
  if (!Number.isFinite(n)) return { ok: false, error: 'nan' };
  if (param.type !== 'Float' && !Number.isInteger(n)) return { ok: false, error: 'integer' };
  if (param.min != null && n < param.min) return { ok: false, error: 'min' };
  if (param.max != null && n > param.max) return { ok: false, error: 'max' };
  return { ok: true, value: n };
}

/** Clamp a value into the parameter range and onto its step (sliders, steppers). */
export function snapToRange(param, value, step = 1) {
  const min = param.min ?? -Infinity;
  const max = param.max ?? Infinity;
  const v = Math.min(max, Math.max(min, value));
  const base = Number.isFinite(min) ? min : 0;
  const snapped = base + Math.round((v - base) / step) * step;
  const decimals = String(step).includes('.') ? String(step).split('.')[1].length : 0;
  return Number(Math.min(max, Math.max(min, snapped)).toFixed(decimals));
}

/** Slider step: the parameter's own step, else 0.5 for floats and 1 for integers. */
export function stepFor(param) {
  if (param.step != null) return param.step;
  return param.type === 'Float' ? 0.5 : 1;
}

/** IPv4 dotted quad. */
export function validateIp(raw) {
  const s = String(raw ?? '').trim();
  const parts = s.split('.');
  if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p) || Number(p) > 255))
    return { ok: false, error: 'ip' };
  return { ok: true, value: parts.map((p) => String(Number(p))).join('.') };
}

/** Free text: trimmed, at most `max` characters (32 when the parameter has no limit). */
export function validateText(param, raw) {
  const s = String(raw ?? '').trim();
  const max = param.max ?? 32;
  if (s.length === 0) return { ok: false, error: 'empty' };
  if (s.length > max) return { ok: false, error: 'max' };
  return { ok: true, value: s };
}

/** "16:20:00" or "16:20" → { h, m }; null when it does not parse. */
export function parseTime(raw) {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(raw ?? '').trim());
  return m ? { h: Number(m[1]), m: Number(m[2]) } : null;
}

/** Info_Time is stored with seconds; the picker edits hours and minutes only. */
export function formatTime({ h, m }) {
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
}

/** "01.01.2027" or "1.1.2027" → { d, m, y }; null when it does not parse. */
export function parseDate(raw) {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(String(raw ?? '').trim());
  return m ? { d: Number(m[1]), m: Number(m[2]), y: Number(m[3]) } : null;
}

export function formatDate({ d, m, y }) {
  return `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`;
}

export function daysInMonth(m, y) {
  return new Date(y, m, 0).getDate();
}

/**
 * Date against the calendar and the parameter range (Info_Date 701: 1.1.2027 – 31.12.2099).
 * @returns {{ ok: boolean, value?: string, error?: 'day'|'min'|'max' }}
 */
export function validateDate(param, { d, m, y }) {
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(m, y)) return { ok: false, error: 'day' };
  const key = (x) => x.y * 10000 + x.m * 100 + x.d;
  const min = parseDate(param.min);
  const max = parseDate(param.max);
  if (min && key({ d, m, y }) < key(min)) return { ok: false, error: 'min' };
  if (max && key({ d, m, y }) > key(max)) return { ok: false, error: 'max' };
  return { ok: true, value: formatDate({ d, m, y }) };
}

// ---- users (docx §8.13, plan P3-14) -----------------------------------------------------------

/** Password policy from User Settings (ParamID 621-625). */
export function passwordPolicy(getParam) {
  return {
    minLength: Math.max(1, Number(getParam(621) ?? 6)),
    small: !!getParam(622),
    capital: !!getParam(623),
    symbol: !!getParam(624),
    number: !!getParam(625),
  };
}

/** Longest password the field takes. */
export const PASSWORD_MAX = 32;

/**
 * Every rule of the policy with whether `pw` meets it, in display order (only the rules that are
 * switched on; the length rule always).
 * @returns {{ ok:boolean, rules:{ key:'length'|'small'|'capital'|'number'|'symbol', ok:boolean, n?:number }[] }}
 */
export function checkPassword(pw, policy) {
  const s = String(pw ?? '');
  const rules = [{ key: 'length', n: policy.minLength, ok: s.length >= policy.minLength }];
  if (policy.small) rules.push({ key: 'small', ok: /\p{Ll}/u.test(s) });
  if (policy.capital) rules.push({ key: 'capital', ok: /\p{Lu}/u.test(s) });
  if (policy.number) rules.push({ key: 'number', ok: /\p{N}/u.test(s) });
  if (policy.symbol) rules.push({ key: 'symbol', ok: /[^\p{L}\p{N}\s]/u.test(s) });
  return { ok: rules.every((r) => r.ok), rules };
}

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 24;

/**
 * User name: 3-24 characters of letters, digits and . _ - (like "m.mustermann"), unique among all
 * accounts including disabled ones (they stay in the audit trail, docx §8.14), case-insensitive.
 * @returns {''|'empty'|'short'|'long'|'chars'|'duplicate'}
 */
export function validateUserName(name, users = []) {
  const s = String(name ?? '').trim();
  if (!s) return 'empty';
  if (s.length < USERNAME_MIN) return 'short';
  if (s.length > USERNAME_MAX) return 'long';
  if (!/^[\p{L}\p{N}._-]+$/u.test(s)) return 'chars';
  if (users.some((u) => String(u.name).toLowerCase() === s.toLowerCase())) return 'duplicate';
  return '';
}

/**
 * New password against the account (P3-16a): not the current one, not one of the last `blocked`
 * (User Settings 620) earlier ones. Policy rules are checked separately (checkPassword).
 * @returns {''|'same'|'reused'}
 */
export function checkPasswordReuse(next, { current, history = [], blocked = 0 }) {
  if (next === current) return 'same';
  if (blocked > 0 && history.slice(0, blocked).includes(next)) return 'reused';
  return '';
}
