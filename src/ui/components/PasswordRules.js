/**
 * Password rules as live chips (docx §8.13 "live feedback against the rules from User Settings";
 * DT-70): grey while not met, green with a bold check when met, red once the user tried to go on
 * without meeting them (`strict`). Used by Create New User and the own-password change (P3-16a).
 */
import { icon } from './Icon.js';
import { t } from '../../core/i18n.js';
import { esc, cx } from '../html.js';

/** @param {{ ok:boolean, rules:{key:string, ok:boolean, n?:number}[] }} result  from checkPassword */
export function renderPasswordRules(result, { strict = false } = {}) {
  return `<ul class="flex flex-wrap gap-2 px-1" data-pw-rules data-ok="${result.ok}" aria-live="polite">${result.rules
    .map(
      (x) => `<li class="${cx('flex items-center gap-1.5 pl-2 pr-3 pt-[3px] pb-px rounded-pill text-label font-semibold', x.ok ? 'bg-status-run/15 text-status-run-ink' : strict ? 'bg-status-error/15 text-status-error-ink' : 'bg-surface-2 text-muted')}" data-rule="${x.key}" data-met="${x.ok}">${icon(x.ok ? 'check' : 'stop', { size: 18, stroke: x.ok ? 3 : 2 })}${esc(t(`user.rule.${x.key}`, { n: x.n }))}</li>`,
    )
    .join('')}</ul>`;
}
