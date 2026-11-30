/**
 * Parameter search (docx §8.12, §6.2 "search bypasses the tree", plan P3-20). Pure: the caller
 * passes the parameters, the level check, the condition check and the label lookups.
 *
 *   - From the second character (SEARCH_MIN); over the ParamID and the names: the English and the
 *     German label (both languages are indexed, so a German operator finds "Etikettenlänge" and
 *     "Label length") and the technical name.
 *   - Only parameters the level may read, whose show condition holds and that live on a screen
 *     (a result opens that screen).
 *   - Ranked: exact ID, ID prefix, name starts with, a word starts with, contains; then by ID.
 *   - At most `limit` results; `total` says how many matched.
 */
export const SEARCH_MIN = 2;
export const SEARCH_LIMIT = 30; // a 4.3" panel: more rows than this are better narrowed by typing

const fold = (s) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[_-]+/g, ' ');

/**
 * @param {object[]} params
 * @param {string} query
 * @param {{ canRead:(p)=>boolean, visible?:(p)=>boolean, labels:(p)=>string[], limit?:number }} env
 * @returns {{ results:{ param:object, rank:number }[], total:number, tooShort:boolean }}
 */
export function searchParams(params, query, env) {
  const q = String(query ?? '').trim();
  if (q.length < SEARCH_MIN) return { results: [], total: 0, tooShort: true };
  const fq = fold(q);
  const digits = /^\d+$/.test(q);
  const hits = [];
  for (const p of params) {
    if (!(p.screens ?? []).length) continue;
    if (!env.canRead(p)) continue;
    if (env.visible && !env.visible(p)) continue;
    const id = String(p.id);
    let rank = 0;
    if (digits) {
      if (id === q) rank = 100;
      else if (id.startsWith(q)) rank = 80;
      else if (id.includes(q)) rank = 40;
    }
    for (const label of [...env.labels(p), p.name]) {
      const f = fold(label);
      if (!f) continue;
      if (f.startsWith(fq)) rank = Math.max(rank, 70);
      else if (f.split(' ').some((w) => w.startsWith(fq))) rank = Math.max(rank, 60);
      else if (f.includes(fq)) rank = Math.max(rank, 30);
    }
    if (rank) hits.push({ param: p, rank });
  }
  hits.sort((a, b) => b.rank - a.rank || a.param.id - b.param.id);
  return { results: hits.slice(0, env.limit ?? SEARCH_LIMIT), total: hits.length, tooShort: false };
}
