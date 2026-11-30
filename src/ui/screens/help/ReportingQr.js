/**
 * Reporting QR (docx §8.11, plan P3-19): hand the machine context to PID's service report form on
 * a phone without typing. Marked as a preview: the function is planned for a later firmware.
 *
 *   - QR code (≥ 200 px; 248 px, white tile, quiet zone) built from the URL template (param 906)
 *     filled with the machine identity; rebuilt when the template or the identity changes.
 *   - In plain text: what scanning does, and the machine data that goes into the link (shown, so
 *     the user knows what is shared; no personal data), plus the link itself.
 *   - No serial number set: no code, a note instead (docx open question).
 *   - "Link template" opens the 906 editor at L3 (locked with a toast below).
 * Access L1 (node accessRead).
 */
import { qrSvg } from '../../../core/qr.js';
import { fillReportTemplate } from '../../../core/securecode.js';
import { canWriteParam } from '../../../core/access.js';
import { openEditor } from '../../editors.js';
import { icon } from '../../components/Icon.js';
import { esc, cx, onAction } from '../../html.js';

const TEMPLATE = 906;

export function render(ctx, info) {
  const node = ctx.node(info.arg);
  const build = () => {
    const id = ctx.store.get('machine')?.identity ?? {};
    return fillReportTemplate(ctx.store.getParam(TEMPLATE), { serial: id.serial, machine: id.type, fw: id.firmware });
  };

  const view = () => {
    const r = build();
    const param = ctx.param(TEMPLATE);
    const canEdit = param && canWriteParam(param, ctx.level);
    const qr = r.missing.length
      ? `<div class="size-[248px] shrink-0 rounded-md border-2 border-dashed border-line grid place-items-center text-center p-4 text-label text-muted" data-qr-missing>${esc(ctx.t('rqr.missing', { fields: r.missing.map((k) => ctx.t(`rqr.field.${k}`)).join(', ') }))}</div>`
      : `<div class="rounded-md overflow-hidden bg-white p-1 shrink-0 [&>svg]:block" data-qr-host>${qrSvg(r.url, { px: 248, label: ctx.t('rqr.qrLabel') })}</div>`;
    return `
      <div class="flex-1 min-h-0 scroll-y p-3 pb-8 land:pb-3 flex flex-col land:flex-row items-center land:items-start gap-4" data-rqr>
        ${qr}
        <div class="flex flex-col gap-3 w-full land:flex-1 land:min-w-0 shrink-0">
          <div class="flex items-center gap-2"><span class="text-body font-semibold flex-1">${esc(ctx.t('rqr.what'))}</span><span class="t-caption px-2 pt-[3px] pb-px rounded-pill bg-status-warning/20 text-status-warning-ink shrink-0" data-preview>${esc(ctx.t('rqr.preview'))}</span></div>
          <p class="text-label text-muted leading-snug" data-rqr-explain>${esc(ctx.t('rqr.explain'))}</p>
          <div class="card-border"><div class="py-1" data-rqr-fields>
            <div class="t-caption text-muted px-4 pt-2 pb-1">${esc(ctx.t('rqr.shared'))}</div>
            ${r.fields
              .map(
                (f, i) => `<div class="${cx('flex items-baseline gap-3 px-4 py-2', i < r.fields.length - 1 && 'border-b border-line-soft')}" data-field="${f.key}">
                  <span class="flex-1 text-label text-muted">${esc(ctx.t(`rqr.field.${f.key}`))}</span>
                  <span class="t-param text-label ${f.value ? 'text-text' : 'text-status-warning-ink'}">${esc(f.value || '—')}</span>
                </div>`,
              )
              .join('')}
          </div></div>
          <p class="font-mono text-label tracking-normal text-faint break-all leading-snug" data-rqr-url>${esc(r.url)}</p>
          <button type="button" class="pressable card-border text-left" data-action="${canEdit ? 'template' : 'templateLocked'}">
            <div class="flex items-center gap-3 px-4 min-h-touch-row">${icon(canEdit ? 'settings' : 'lock', { size: 24, class: 'text-muted shrink-0' })}<span class="flex-1 text-label font-semibold">${esc(ctx.t('rqr.template'))}</span><span class="t-param text-caption text-faint">906</span>${icon('chevron', { size: 22, class: 'text-faint' })}</div>
          </button>
        </div>
      </div>`;
  };

  ctx.shell.setScreen({
    title: ctx.t(`screen.${node.id}`),
    branch: node.branch,
    html: view(),
    mount(el) {
      const redraw = () => {
        el.innerHTML = view();
      };
      // the code is rebuilt when the template or the machine identity changes (docx §8.11)
      const offParam = ctx.store.onParam(TEMPLATE, redraw);
      const offMachine = ctx.store.subscribe((s) => JSON.stringify(s.machine?.identity ?? {}), redraw);
      const offLevel = ctx.store.subscribe((s) => s.session.level, redraw);
      const offAction = onAction(el, {
        template: (btn) => openEditor(ctx, ctx.param(TEMPLATE), btn),
        templateLocked: () => ctx.toast.reject(ctx.t('toast.needsLevel', { n: 3 })),
      });
      return () => {
        offParam?.();
        offMachine();
        offLevel();
        offAction();
      };
    },
  });
}
