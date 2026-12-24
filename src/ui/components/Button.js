/**
 * Primary / secondary / danger button (docx §5.4 touch targets: 60 px high). Figma component set
 * `Button · Tone=secondary|primary|danger × Icon=yes|no|end`; the label is an override. Dialog buttons
 * inside the Modal keep their own markup (they belong to that set).
 */
import { icon } from './Icon.js';
import { esc, cx } from '../html.js';

const TONE = {
  secondary: 'btn-secondary bg-surface-2',
  primary: 'bg-brand-deep text-on-brand-deep',
  danger: 'bg-status-error-fill text-white',
};

export function renderButton({
  label,
  action,
  tone = 'secondary',
  icon: iconName = null,
  iconStroke = null, // e.g. 3 for the bold confirm check (DT-65)
  iconEnd = false, // after the label (the arrow of "Next")
  extra = '',
}) {
  const glyph = iconName ? icon(iconName, { size: 24, ...(iconStroke ? { stroke: iconStroke } : {}) }) : '';
  return `<button type="button" class="${cx('pressable h-touch px-3 rounded-md text-body font-semibold flex items-center justify-center gap-2', TONE[tone] ?? TONE.secondary, extra)}" data-action="${esc(action)}" data-cmp="Button" data-cmp-props="Tone=${tone},Icon=${iconName ? (iconEnd ? 'end' : 'yes') : 'no'}">${iconEnd ? '' : glyph}<span class="min-w-0 line-clamp-2" data-fit="16" data-hug>${esc(label)}</span>${iconEnd ? glyph : ''}</button>`;
}
