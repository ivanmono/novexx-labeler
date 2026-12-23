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
      (x) => `<li class="${cx('flex items-center gap-1.5 pl-2 pr-3 pt-[3px] pb-px rounded-pill text-label font-semibold', x.ok ? 'bg-status-run/15 text-status-run-ink' : strict ? 'bg-status-error/15 text-status-error-ink' : 'bg-surface-2 text-chrome')}" data-rule="${x.key}" data-met="${x.ok}" data-cmp="PasswordRule" data-cmp-props="State=${x.ok ? 'met' : strict ? 'missed' : 'open'}">${icon(x.ok ? 'check' : 'stop', { size: 18, stroke: x.ok ? 3 : 2 })}${esc(t(`user.rule.${x.key}`, { n: x.n }))}</li>`,
    )
    .join('')}</ul>`;
}

/**
 * The line above a password field: what to enter, or — in the same place, in red — what is wrong
 * (no empty error line reserved, so field, rules and keyboard fit the panel; portrait only, the
 * landscape title bar carries the label and errors come as a toast: `updatePwHeading`).
 */
export function renderPwHeading({ label, error = '', caption = false }) {
  return `<div class="px-1 land:hidden min-h-6 [overflow-wrap:anywhere]" data-pw-heading aria-live="polite">${
    error
      ? `<span class="text-label font-semibold text-status-error-ink" data-error>${esc(error)}</span>`
      : `<span class="${caption ? 't-caption text-muted' : 'text-body font-semibold'}">${esc(label)}</span>`
  }</div>`;
}

/** Refresh the heading in place; in landscape (heading hidden) a new error also shows as a toast. */
export function updatePwHeading(el, ctx, { label, error = '', caption = false, announced }) {
  const h = el.querySelector('[data-pw-heading]');
  if (h) h.outerHTML = renderPwHeading({ label, error, caption });
  const landscape = (document.documentElement.dataset.orientation ?? '').startsWith('landscape');
  if (landscape && error && error !== announced) ctx.toast.reject(error);
  return error;
}
