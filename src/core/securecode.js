/**
 * Secure Code (docx §8.15, plan P3-17): time-limited level-4 access through a code from PID
 * service. Pure helpers; the screen keeps the requests in `settings.secure`.
 *
 *   1. Request: the machine makes a request number and a QR link with its identity
 *      (serial, type, firmware, request number) that pre-fills the service form.
 *   2. PID service answers with an 8-digit code bound to this machine and this request
 *      (simulated here: `serviceCode`, a checksum of request + serial).
 *   3. Enter: a valid code for an open request (≤ 24 h old, not used before) opens L4 for
 *      SecureCode_Session_Minutes (902); it closes by itself, and both are logged.
 *
 * SecureCode_Request_Limit (901) caps the requests per day; 0 = no limit (open point #68).
 */

export const REQUEST_VALID_MS = 24 * 3600_000;
export const CODE_LENGTH = 8;
export const REQUEST_URL = 'https://service.pid-group.example/securecode';

/** FNV-1a 32-bit — enough for a dummy checksum. */
function fnv(s) {
  let h = 0x811c9dc5;
  for (const c of String(s)) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Request number "4F7A-21C9" from the serial and the time. */
export function requestId(serial, at) {
  const h = fnv(`${serial}|${at}`).toString(16).toUpperCase().padStart(8, '0');
  return `${h.slice(0, 4)}-${h.slice(4)}`;
}

/** The answer PID service would give for this request (simulation of the service side). */
export function serviceCode(reqId, serial) {
  return String(fnv(`code|${reqId}|${String(serial).replace(/\s+/g, '')}`) % 10 ** CODE_LENGTH).padStart(CODE_LENGTH, '0');
}

/** The QR link that pre-fills the service form. */
export function requestUrl({ serial, type, fw, reqId }) {
  const q = (v) => encodeURIComponent(String(v ?? '').replace(/\s+/g, ''));
  return `${REQUEST_URL}?sn=${q(serial)}&type=${q(type)}&fw=${q(fw)}&req=${q(reqId)}`;
}

const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
export const requestsToday = (requests, now) => requests.filter((r) => sameDay(r.at, now)).length;

/** Requests left today; Infinity when the limit is 0. */
export function requestsLeft(requests, limit, now) {
  if (!limit) return Infinity;
  return Math.max(0, limit - requestsToday(requests, now));
}

/** "1234 5678" → "12345678"; null when it is not 8 digits. */
export function normaliseCode(raw) {
  const s = String(raw ?? '').replace(/[\s-]/g, '');
  return /^\d{8}$/.test(s) ? s : null;
}

/**
 * Check an entered code against the open requests.
 * @returns {{ ok:true, req:object } | { ok:false, error:'format'|'none'|'wrong'|'expired'|'used' }}
 */
export function checkCode(raw, requests, serial, now) {
  const code = normaliseCode(raw);
  if (!code) return { ok: false, error: 'format' };
  if (!requests.length) return { ok: false, error: 'none' };
  const match = requests.find((r) => serviceCode(r.id, serial) === code);
  if (!match) return { ok: false, error: 'wrong' };
  if (match.usedAt) return { ok: false, error: 'used' };
  if (now - match.at > REQUEST_VALID_MS) return { ok: false, error: 'expired' };
  return { ok: true, req: match };
}

/**
 * Reporting QR (docx §8.11, plan P3-19): fill the URL template (param 906) with the machine
 * identity. Placeholders {serial}, {machine}, {fw}; values URL-encoded, spaces removed.
 * @returns {{ url:string, fields:{key:string, value:string}[], missing:string[] }}
 */
export function fillReportTemplate(template, { serial, machine, fw }) {
  const values = { serial, machine, fw };
  const used = [...String(template ?? '').matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  const missing = used.filter((k) => k in values && !String(values[k] ?? '').trim());
  const url = String(template ?? '').replace(/\{(\w+)\}/g, (all, k) =>
    k in values ? encodeURIComponent(String(values[k] ?? '').replace(/\s+/g, '')) : all,
  );
  return { url, fields: used.filter((k) => k in values).map((key) => ({ key, value: String(values[key] ?? '') })), missing };
}
