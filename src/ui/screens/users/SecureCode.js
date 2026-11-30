/**
 * Secure Code (docx §8.15, plan P3-17): controlled, time-limited Secure Access (L4). Visible from
 * any level (node accessRead 0); the access is bound to the code and its time window, not to a user.
 *
 *   overview  What it is for, first; the state ("Elevated access open until 14:35" with "Close now",
 *             or "No elevated access open"); then two separate paths: 1 Request a code, 2 Enter
 *             the code. "On this device only" marks it as not reachable remotely. While L4 is
 *             open: "Erase data…" as its own flow, apart from the other actions.
 *   request   Confirmed first (requests per day are limited, 901). Then the QR link with the
 *             machine identity and the request number, and in plain text what the code contains
 *             and what happens next. A faint demo line gives the code the service would send.
 *   enter     8-digit field with number keys; a valid code opens L4 for 902 minutes; wrong,
 *             expired or used codes are said inline and logged.
 *   erase     Choose the scope (logs and history / everything), then a destructive confirmation
 *             that names it; the erase itself is logged before a factory reset.
 * Every opening and closing reaches the Diagnosis Logs / audit trail (ctx.log 'secure').
 */
import { renderNumpad, mountNumpad } from '../../components/Keyboard.js';
import { renderButton } from '../../components/Button.js';
import { confirmAction } from '../../components/ConfirmDialog.js';
import { icon } from '../../components/Icon.js';
import { qrSvg } from '../../../core/qr.js';
import { emptyDiag } from '../../../core/diag.js';
import {
  requestId,
  requestUrl,
  serviceCode,
  requestsLeft,
  checkCode,
  CODE_LENGTH,
} from '../../../core/securecode.js';
import { esc, cx, hhmm, onAction } from '../../html.js';

export function render(ctx, info, opts = {}) {
  const node = ctx.node(info.arg);
  const mode = opts.mode ?? 'overview';
  const go = (o) => render(ctx, info, o);
  const machine = () => ctx.store.get('machine')?.identity ?? {};
  const secure = () => ctx.store.get('settings').secure ?? { requests: [] };
  const setSecure = (patch) => ctx.store.set('settings', { secure: { ...secure(), ...patch } });
  const limit = () => Number(ctx.store.getParam(901) ?? 0);
  const minutes = () => Number(ctx.store.getParam(902) ?? 30);
  const session = () => ctx.store.get('session');
  const open = () => session().level === 4 && !!session().elevatedUntil;

  // ---- overview --------------------------------------------------------------------------------------
  const state = () =>
    open()
      ? `<section class="card-border card-border--strong" data-secure-state="open"><div class="flex items-center gap-3 p-4">
          <span class="grid place-items-center size-12 rounded-pill bg-level-4 text-black font-bold shrink-0">L4</span>
          <div class="flex-1 min-w-0"><div class="text-body font-semibold text-level-4" data-open-until>${esc(ctx.t('secure.openUntil', { time: hhmm(session().elevatedUntil) }))}</div><div class="text-label text-muted">${esc(ctx.t('secure.closesItself'))}</div></div>
          <button type="button" class="pressable shrink-0 px-4 min-h-touch-row rounded-md bg-surface-2 text-label font-semibold" data-action="close">${esc(ctx.t('secure.closeNow'))}</button>
        </div></section>`
      : `<section class="card-border" data-secure-state="closed"><div class="flex items-center gap-3 px-4 py-3">${icon('lock', { size: 26, class: 'text-muted shrink-0' })}<span class="text-body text-muted">${esc(ctx.t('secure.closed'))}</span></div></section>`;

  const path = (n, action, title, text, ic) => `
      <button type="button" class="card-border pressable text-left" data-action="${action}">
        <div class="flex items-center gap-4 p-4 min-h-[96px]">
          <span class="grid place-items-center size-12 rounded-pill bg-surface-2 text-title font-bold shrink-0">${n}</span>
          <span class="flex-1 min-w-0 flex flex-col gap-0.5"><span class="text-body font-semibold">${esc(title)}</span><span class="text-label text-muted leading-snug">${esc(text)}</span></span>
          ${icon(ic, { size: 28, class: 'text-branch-usermgmt shrink-0' })}
        </div>
      </button>`;

  const overview = () => {
    const left = requestsLeft(secure().requests, limit(), Date.now());
    return `
      <div class="flex-1 min-h-0 scroll-y p-3 pb-8 land:pb-3 grid grid-cols-1 land:grid-cols-2 gap-3 content-start" data-secure="overview">
        <div class="flex flex-col gap-3">
          <section class="card-border" data-secure-explain><div class="p-4 flex flex-col gap-2">
            <div class="flex flex-wrap items-center gap-2"><span class="text-body font-semibold flex-[1_1_auto]">${esc(ctx.t('secure.what'))}</span><span class="t-caption px-2 pt-[3px] pb-px rounded-pill bg-surface-2 text-chrome shrink-0" data-device-only>${esc(ctx.t('secure.deviceOnly'))}</span></div>
            <p class="text-label text-muted leading-snug">${esc(ctx.t('secure.explain', { min: minutes() }))}</p>
          </div></section>
          ${state()}
        </div>
        <div class="flex flex-col gap-3">
          ${path(1, 'request', ctx.t('secure.request'), left === Infinity ? ctx.t('secure.requestHint') : ctx.t('secure.requestLeft', { n: left, of: limit() }), 'qr')}
          ${path(2, 'enter', ctx.t('secure.enter'), ctx.t('secure.enterHint'), 'securecode')}
          ${
            open()
              ? `<button type="button" class="pressable mt-2 flex items-center gap-3 px-4 min-h-touch-row rounded-md border-2 border-status-error/50 text-status-error-ink text-body font-semibold" data-action="erase">${icon('alarm', { size: 24, class: 'shrink-0' })}<span class="flex-1 text-left">${esc(ctx.t('secure.erase'))}</span>${icon('chevron', { size: 22 })}</button>`
              : ''
          }
        </div>
      </div>`;
  };

  // ---- request ---------------------------------------------------------------------------------------
  const requestView = () => {
    const req = secure().requests.at(-1);
    if (!req) return overview();
    const id = machine();
    const url = requestUrl({ serial: id.serial, type: id.type, fw: id.firmware, reqId: req.id });
    return `
      <div class="flex-1 min-h-0 scroll-y p-3 pb-8 land:pb-3 flex flex-col land:flex-row items-center land:items-start gap-4" data-secure="request" data-req="${esc(req.id)}">
        <div class="rounded-md overflow-hidden bg-white p-1 shrink-0 [&>svg]:block" data-qr-host>${qrSvg(url, { px: 248, label: ctx.t('secure.qrLabel') })}</div>
        <div class="flex flex-col gap-3 w-full land:flex-1 land:min-w-0 shrink-0">
          <div><div class="t-caption text-muted">${esc(ctx.t('secure.reqNo'))}</div><div class="t-param text-title" data-req-id>${esc(req.id)}</div></div>
          <ol class="flex flex-col gap-1.5 list-decimal pl-6 text-label leading-snug">
            <li>${esc(ctx.t('secure.step1'))}</li>
            <li>${esc(ctx.t('secure.step2'))}</li>
            <li>${esc(ctx.t('secure.step3'))}</li>
          </ol>
          <p class="text-label text-muted leading-snug" data-qr-contains>${esc(ctx.t('secure.contains', { serial: id.serial, type: id.type, fw: id.firmware }))}</p>
          <div class="grid">${renderButton({ label: ctx.t('secure.enterNow'), action: 'enter', tone: 'primary', icon: 'securecode' })}</div>
          <p class="t-caption text-faint" data-demo-code>${esc(ctx.t('secure.demo', { code: serviceCode(req.id, id.serial) }))}</p>
        </div>
      </div>`;
  };

  // ---- enter -----------------------------------------------------------------------------------------
  let code = '';
  let error = '';
  const shown = () => (code + '·'.repeat(CODE_LENGTH - code.length)).replace(/^(.{4})/, '$1 ');
  const enterView = () => `
      <div class="flex-1 min-h-0 flex flex-col gap-2 px-3 pt-3 land:pt-1.5" data-secure="enter">
        <div class="t-caption text-muted px-1 land:hidden">${esc(ctx.t('secure.codeLabel'))}</div>
        <div class="card-border card-border--strong"><div class="flex items-center justify-center px-4 h-16">
          <span class="t-param text-title tracking-[0.25em] ${code ? 'text-text' : 'text-faint/60'}" data-code>${esc(shown())}</span>
        </div></div>
        <div class="text-label text-status-error-ink font-semibold min-h-6 px-1" data-error aria-live="polite">${esc(error)}</div>
        <div data-keys></div>
      </div>`;

  // ---- erase -----------------------------------------------------------------------------------------
  const scope = opts.scope ?? 'logs';
  const eraseView = () => `
      <div class="flex-1 min-h-0 scroll-y p-3 pb-8 land:pb-3 flex flex-col gap-3" data-secure="erase">
        <p class="flex items-start gap-2 text-label text-status-error-ink font-semibold leading-snug">${icon('alarm', { size: 22, class: 'shrink-0 mt-px' })}<span>${esc(ctx.t('secure.eraseWarn'))}</span></p>
        <div class="flex flex-col gap-2" role="radiogroup">${['logs', 'all']
          .map(
            (k) => `<button type="button" role="radio" aria-checked="${k === scope}" class="${cx('pressable card-border text-left', k === scope && 'card-border--strong')}" data-action="scope" data-scope="${k}">
              <div class="flex items-start gap-3 p-4"><span class="${cx('mt-1 grid place-items-center size-7 rounded-pill border-2 shrink-0', k === scope ? 'border-status-error bg-status-error text-white' : 'border-line')}">${k === scope ? icon('check', { size: 18, stroke: 3 }) : ''}</span>
              <span class="flex flex-col gap-1"><span class="text-body font-semibold">${esc(ctx.t(`secure.scope.${k}`))}</span><span class="text-label text-muted leading-snug">${esc(ctx.t(`secure.scopeHint.${k}`))}</span></span></div>
            </button>`,
          )
          .join('')}</div>
        <div class="mt-auto grid">${renderButton({ label: ctx.t('secure.eraseGo'), action: 'eraseGo', tone: 'danger', icon: 'alarm' })}</div>
      </div>`;

  const view = () => (mode === 'request' ? requestView() : mode === 'enter' ? enterView() : mode === 'erase' ? eraseView() : overview());
  const titleKey = { overview: `screen.${node.id}`, request: 'secure.request', enter: 'secure.enter', erase: 'secure.erase' }[mode];

  ctx.shell.setScreen({
    title: ctx.t(titleKey),
    branch: node.branch,
    html: view(),
    mount(el) {
      let keysOff = null;
      const refresh = () => {
        const c = el.querySelector('[data-code]');
        c.textContent = shown();
        c.classList.toggle('text-faint/60', !code);
        c.classList.toggle('text-text', !!code);
        el.querySelector('[data-error]').textContent = error;
      };
      if (mode === 'enter') {
        const host = el.querySelector('[data-keys]');
        host.innerHTML = renderNumpad({ enterIcon: 'check', pin: true });
        keysOff = mountNumpad(host, {
          onInput: (k) => {
            if (code.length >= CODE_LENGTH) return;
            code += k;
            error = '';
            refresh();
          },
          onBackspace: () => {
            code = code.slice(0, -1);
            error = '';
            refresh();
          },
          onEnter: () => {
            const r = checkCode(code, secure().requests, machine().serial, Date.now());
            if (!r.ok) {
              error = ctx.t(`secure.err.${r.error}`);
              ctx.log('secure', `Code refused (${r.error})`);
              code = '';
              return refresh();
            }
            setSecure({ requests: secure().requests.map((x) => (x.id === r.req.id ? { ...x, usedAt: Date.now() } : x)) });
            ctx.elevate(minutes());
            ctx.log('secure', `Code accepted for request ${r.req.id}`);
            ctx.toast.ok(ctx.t('secure.opened', { time: hhmm(session().elevatedUntil) }));
            go({});
          },
        });
      }
      // a running window updates the state line; it closes by itself (app interval)
      const offSession = ctx.store.subscribe((s) => [s.session.level, s.session.elevatedUntil].join('|'), () => mode === 'overview' && go({}));
      // back inside the flow returns to the overview
      const guard = () => {
        if (mode === 'overview') return Promise.resolve(true);
        go({});
        return Promise.resolve(false);
      };
      ctx.leaveGuard = guard;

      const offAction = onAction(el, {
        request: async () => {
          const left = requestsLeft(secure().requests, limit(), Date.now());
          if (left === 0) return ctx.toast.reject(ctx.t('secure.noneLeft', { of: limit() }));
          const ok = await confirmAction(ctx, {
            title: ctx.t('secure.requestTitle'),
            text: left === Infinity ? ctx.t('secure.requestBody') : ctx.t('secure.requestBodyLimited', { n: left, of: limit() }),
            okLabel: ctx.t('secure.requestOk'),
          });
          if (!ok) return;
          const at = Date.now();
          const id = requestId(machine().serial, at);
          setSecure({ requests: [...secure().requests, { id, at }].slice(-20) });
          ctx.log('secure', `Code requested: ${id}`);
          go({ mode: 'request' });
        },
        enter: () => go({ mode: 'enter' }),
        close: () => {
          ctx.closeElevation('closed by hand');
          ctx.toast.ok(ctx.t('secure.closedToast'));
        },
        erase: () => go({ mode: 'erase' }),
        scope: (btn) => go({ mode: 'erase', scope: btn.dataset.scope }),
        eraseGo: async () => {
          if (!open()) return ctx.toast.reject(ctx.t('toast.needsLevel', { n: 4 }));
          const ok = await confirmAction(ctx, {
            title: ctx.t('secure.eraseTitle'),
            text: ctx.t(`secure.eraseBody.${scope}`),
            okLabel: ctx.t('secure.eraseOk'),
            destructive: true,
          });
          if (!ok) return;
          if (scope === 'all') {
            ctx.log('secure', 'Data erase: everything (factory reset)');
            ctx.leaveGuard = null;
            return ctx.factoryReset();
          }
          ctx.store.replace('logs', []);
          ctx.store.replace('errorlog', []);
          ctx.store.replace('diag', emptyDiag());
          ctx.log('secure', 'Data erase: logs and error history');
          ctx.toast.ok(ctx.t('secure.erased'));
          go({});
        },
      });
      return () => {
        keysOff?.();
        offSession();
        offAction();
        if (ctx.leaveGuard === guard) ctx.leaveGuard = null;
      };
    },
  });
}
