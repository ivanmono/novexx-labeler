/**
 * Setup wizard (docx §8.16, plan P3-21): guides an application engineer through the first start.
 *
 *   - Starts by itself at the very first start (after the boot, settings.firstStartDone false) and
 *     can be run again from Service (tile injected in app.js, L3).
 *   - Step 1: the level-3 password — the current (delivery) password, then a new one with the live
 *     rules, then repeat. It cannot be skipped; at the first start it also logs the engineer in.
 *   - Parameter steps: what the step is for, which entries are required, the parameter rows with
 *     the same controls as everywhere else (the wizard is a frame, not a second editor). Next
 *     confirms the step; Skip only when nothing in it is required.
 *   - Every step shows "Step n of m · x %" with a bar. Back and forward keep the entries.
 *   - Summary: per step and parameter changed (old → new) / confirmed / skipped; a group opens its
 *     step again. Finish needs every required step done.
 *   - At the first start the wizard cannot be left (ctx.busy) until it is finished; from Service,
 *     leaving asks first (changes made so far stay).
 */
import { renderPasswordField } from '../LoginScreen.js';
import { mountKeyboard, renderNumpad, mountNumpad } from '../../components/Keyboard.js';
import { renderPasswordRules, renderPwHeading, updatePwHeading } from '../../components/PasswordRules.js';
import { renderParamRow } from '../../components/ParamRow.js';
import { renderButton } from '../../components/Button.js';
import { renderProgressBar } from '../StartupScreen.js';
import { confirmAction } from '../../components/ConfirmDialog.js';
import { openHelp } from '../../components/HelpModal.js';
import { icon } from '../../components/Icon.js';
import { listRows } from '../ParamListScreen.js';
import { openEditor } from '../../editors.js';
import { passwordPolicy, checkPassword, checkPasswordReuse, PASSWORD_MAX } from '../../../core/validate.js';
import { patchUser } from '../../../core/users.js';
import { WIZARD_STEPS, stepCount, isMandatory, progress, startRun, summary, canFinish, wizardParamIds } from '../../../core/wizard.js';
import { formatParamValue, paramLabel } from '../../format.js';
import { esc, cx, onAction } from '../../html.js';

let run = null; // the current run, kept while the app runs (back and forward keep entries)

/** Tests / dev: forget the current run. */
export function resetWizard() {
  run = null;
}

export function render(ctx, info, opts = {}) {
  const node = ctx.node(info.arg);
  if (!run || opts.restart) run = startRun(ctx.store.getParam, ctx.store.get('settings').firstStartDone ? 'service' : 'first');
  const first = run.from === 'first';
  const step = WIZARD_STEPS[run.step];
  const go = (o = {}) => render(ctx, info, o);

  // the level-3 account the password step is about
  const account = () => {
    const users = ctx.store.get('users');
    const self = ctx.store.get('session').user;
    if (!first && self) return users.find((u) => u.id === self.id) ?? null;
    return users.filter((u) => u.level === 3 && u.enabled).sort((a, b) => String(a.id).localeCompare(String(b.id)))[0] ?? null;
  };

  // ---- shared pieces ---------------------------------------------------------------------------------
  const header = () => {
    const pct = progress(run.status);
    const n = Math.min(run.step + 1, stepCount());
    return `
      <div class="flex flex-col gap-2 px-1" data-wizard-progress="${pct}">
        <div class="flex items-baseline gap-3"><span class="t-caption text-muted flex-1 min-w-0 break-words">${esc(step.key === 'summary' ? ctx.t('wizard.summary') : ctx.t('wizard.stepOf', { n, of: stepCount() }))}</span><span class="t-param text-label text-text">${pct} %</span></div>
        ${renderProgressBar({ value: pct / 100 })}
      </div>`;
  };
  const intro = () => `
      <div class="flex flex-col gap-1 px-1">
        <h2 class="text-title font-bold leading-tight" data-fit="18">${esc(ctx.t(`wizard.${step.key}.title`))}</h2>
        <p class="text-label text-muted leading-snug" data-step-purpose>${esc(ctx.t(`wizard.${step.key}.purpose`))}</p>
        ${
          step.params && isMandatory(step)
            ? `<p class="text-label font-semibold text-status-warning-ink" data-required>${esc(ctx.t('wizard.required', { list: step.params.filter((p) => p.mandatory).map((p) => paramLabel(ctx, ctx.param(p.id))).join(', ') }))}</p>`
            : ''
        }
      </div>`;
  const footer = () => {
    const back = run.step > 0 ? renderButton({ label: ctx.t('wizard.back'), action: 'prev', tone: 'secondary', icon: 'back' }) : '<span></span>';
    const skip = step.params && !isMandatory(step) ? renderButton({ label: ctx.t('wizard.skip'), action: 'skip', tone: 'secondary' }) : '<span></span>';
    const next =
      step.key === 'summary'
        ? `<div class="${cx('grid', !canFinish(run) && 'opacity-40')}">${renderButton({ label: ctx.t('wizard.finish'), action: canFinish(run) ? 'finish' : 'finishBlocked', tone: 'primary', icon: 'check', iconStroke: 3 })}</div>`
        : `<button type="button" class="pressable h-touch rounded-md bg-brand-deep text-on-brand-deep text-body font-semibold flex items-center justify-center gap-2" data-action="next" data-cmp="Button" data-cmp-props="Tone=primary,Icon=yes"><span>${esc(ctx.t('wizard.next'))}</span>${icon('chevron', { size: 24, stroke: 2 })}</button>`;
    return `<div class="px-4 pt-2 pb-8 land:pb-3 border-t border-line-soft grid grid-cols-3 gap-3" data-wizard-nav>${back}${skip}${next}</div>`;
  };

  // ---- password step -----------------------------------------------------------------------------------
  const pw = run.pw ?? (run.pw = { phase: 'current', current: '', new: '', repeat: '', error: '', show: false, keyMode: 'abc', strict: false });
  const policy = () => passwordPolicy(ctx.store.getParam);
  const masked = (s) => (pw.show ? s : '•'.repeat(s.length)) || ' ';
  const passwordView = () => {
    const u = account();
    if (run.status.password === 'done')
      return `
      <div class="flex-1 min-h-0 flex flex-col" data-wizard="password" data-pw-done>
        <div class="scroll-y flex-1 min-h-0 p-4 flex flex-col gap-4">${header()}${intro()}
          <div class="card-border"><div class="flex items-center gap-3 p-4">${icon('check', { size: 28, stroke: 3, class: 'text-status-run-ink shrink-0' })}<span class="text-body">${esc(ctx.t('wizard.pwDone', { name: u?.name ?? '' }))}</span></div></div>
        </div>${footer()}
      </div>`;
    return `
      <div class="flex-1 min-h-0 flex flex-col gap-2 land:gap-1 px-4 pt-3 land:pt-1.5" data-wizard="password" data-phase="${pw.phase}">
        <div class="land:hidden flex flex-col gap-2">${header()}</div>
        ${renderPwHeading({ label: ctx.t(`wizard.pw.${pw.phase}`, { name: u?.name ?? '' }), error: pw.error })}
        <div data-pw-host>${renderPasswordField({ value: masked(pw[pw.phase]), shown: pw.show, modeLabel: pw.keyMode === 'num' ? 'ABC' : '123', errorLine: false })}</div>
        ${pw.phase === 'new' ? renderPasswordRules(checkPassword(pw.new, policy()), { strict: pw.strict }) : ''}
        <div class="${pw.phase === 'new' ? '' : 'mt-4 land:mt-0'}" data-keys></div>
      </div>`;
  };

  // ---- parameter step ------------------------------------------------------------------------------------
  const paramRows = () =>
    listRows(
      { items: step.params.map((p) => ({ pid: p.id, indent: 0, status: 'defined' })) },
      {
        level: Math.max(ctx.level, 3), // the wizard runs as level 3 (first start: before any login)
        getParam: ctx.store.getParam,
        param: ctx.param,
        label: (p) => paramLabel(ctx, p),
        value: (p) => formatParamValue(ctx, p),
        favourites: [],
      },
    );
  // landscape: what the step is for on the left, the rows scrolling on the right
  const frame = (key, rows) => `
      <div class="flex-1 min-h-0 flex flex-col" data-wizard="${key}">
        <div class="flex-1 min-h-0 flex flex-col land:flex-row gap-4 land:gap-5 p-4 land:pb-2">
          <div class="flex flex-col gap-4 land:gap-3 land:w-[38%] shrink-0 land:min-h-0 land:overflow-y-auto">${header()}${intro()}</div>
          <div class="scroll-y flex-1 min-h-0 flex flex-col gap-3" data-scroll>${rows}</div>
        </div>
        ${footer()}
      </div>`;
  const paramView = () => frame(step.key, `<div class="card-border"><div class="py-1" data-wizard-rows>${paramRows().map(renderParamRow).join('')}</div></div>`);

  // ---- summary ------------------------------------------------------------------------------------------
  const chip = (status) => {
    const tone = { changed: 'bg-brand/20 text-brand-hi', confirmed: 'bg-status-run/15 text-status-run-ink', skipped: 'bg-status-warning/20 text-status-warning-ink', open: 'bg-surface-2 text-muted', done: 'bg-status-run/15 text-status-run-ink' }[status];
    return `<span class="${cx('t-caption px-2 pt-[3px] pb-px rounded-pill shrink-0', tone)}" data-status="${status}">${esc(ctx.t(`wizard.status.${status}`))}</span>`;
  };
  const summaryView = () => {
    const groups = summary(run, ctx.store.getParam);
    const fmt = (id, v) => formatParamValue(ctx, ctx.param(id), v);
    return frame('summary', `
          <div class="card-border"><div class="flex items-center gap-3 px-4 py-3" data-sum="password"><span class="flex-1 text-label font-semibold">${esc(ctx.t('wizard.password.title'))}</span>${chip(run.status.password === 'done' ? 'changed' : 'open')}</div></div>
          ${groups
            .map(
              (g) => `<div class="card-border"><div class="py-1" data-sum="${g.key}">
                <button type="button" class="pressable w-full text-left flex items-center gap-3 px-4 py-2 border-b border-line-soft" data-action="jump" data-step="${g.key}"><span class="flex-1 t-caption text-muted">${esc(ctx.t(`wizard.${g.key}.title`))}</span>${chip(g.status === 'open' ? 'open' : g.status === 'skipped' ? 'skipped' : 'done')}${icon('chevron', { size: 20, class: 'text-faint' })}</button>
                ${g.params
                  .map(
                    (p, i) => `<div class="${cx('flex items-center gap-3 px-4 py-2', i < g.params.length - 1 && 'border-b border-line-soft')}" data-sum-param="${p.id}">
                      <span class="flex-1 min-w-0 flex flex-col"><span class="text-label break-words">${esc(paramLabel(ctx, ctx.param(p.id)))}${p.mandatory ? ' *' : ''}</span>
                      <span class="font-mono text-label tracking-normal text-faint break-words">${p.status === 'changed' ? `${esc(fmt(p.id, p.before))} → ${esc(fmt(p.id, p.now))}` : esc(fmt(p.id, p.now))}</span></span>
                      ${chip(p.status)}
                    </div>`,
                  )
                  .join('')}
              </div></div>`,
            )
            .join('')}
          ${canFinish(run) ? '' : `<p class="text-label text-status-warning-ink font-semibold px-1" data-finish-blocked>${esc(ctx.t('wizard.finishBlocked'))}</p>`}`);
  };

  const view = () => {
    if (!first && ctx.level < 3)
      return `<div class="flex-1 grid place-items-center text-center text-muted text-body p-6" data-wizard-locked>${esc(ctx.t('toast.needsLevel', { n: 3 }))}</div>`;
    return step.key === 'password' ? passwordView() : step.key === 'summary' ? summaryView() : paramView();
  };

  // first start: the wizard cannot be left until it is finished
  ctx.busy = first ? ctx.t('wizard.finishFirst') : null;

  ctx.shell.setScreen({
    title: ctx.t('screen.wizard'),
    // landscape hides the line above the password field: the title bar says what to enter
    subtitle: step.key === 'password' && run.status.password !== 'done' && (document.documentElement.dataset.orientation ?? '').startsWith('landscape') ? ctx.t(`wizard.pw.${pw.phase}`, { name: account()?.name ?? '' }) : null,
    back: !first,
    branch: node?.branch ?? 'service',
    html: view(),
    mount(el) {
      let keysOff = null;
      const refreshPw = () => {
        el.querySelector('[data-pw-host]').innerHTML = renderPasswordField({ value: masked(pw[pw.phase]), shown: pw.show, modeLabel: pw.keyMode === 'num' ? 'ABC' : '123', errorLine: false });
        const r = el.querySelector('[data-pw-rules]');
        if (r) r.outerHTML = renderPasswordRules(checkPassword(pw.new, policy()), { strict: pw.strict });
        pw.announced = updatePwHeading(el, ctx, { label: ctx.t(`wizard.pw.${pw.phase}`, { name: account()?.name ?? '' }), error: pw.error, announced: pw.announced });
      };
      const typed = (k) => {
        if (k === ' ') return ctx.toast.reject(ctx.t('user.noSpaces'));
        if (pw[pw.phase].length >= PASSWORD_MAX) return;
        pw[pw.phase] += k;
        pw.error = '';
        refreshPw();
      };
      const erase = () => {
        pw[pw.phase] = pw[pw.phase].slice(0, -1);
        pw.error = '';
        refreshPw();
      };
      const pwNext = () => {
        const u = account();
        if (!u) return;
        if (pw.phase === 'current') {
          if (pw.current !== u.password) {
            pw.error = ctx.t('mgmt.err.current');
            pw.current = '';
            ctx.log('loginFailed', `${u.name} (setup wizard)`);
            return refreshPw();
          }
          pw.phase = 'new';
        } else if (pw.phase === 'new') {
          if (!checkPassword(pw.new, policy()).ok) {
            pw.strict = true;
            pw.error = ctx.t('user.pwIncomplete');
            return refreshPw();
          }
          const reuse = checkPasswordReuse(pw.new, { current: u.password, history: u.passwordHistory ?? [], blocked: Number(ctx.store.getParam(620) ?? 0) });
          if (reuse) {
            pw.error = ctx.t(`mgmt.err.${reuse}`, { n: Number(ctx.store.getParam(620) ?? 0) });
            return refreshPw();
          }
          pw.phase = 'repeat';
        } else {
          if (pw.repeat !== pw.new) {
            pw.error = ctx.t('mgmt.err.repeat');
            pw.repeat = '';
            return refreshPw();
          }
          ctx.store.replace(
            'users',
            patchUser(ctx.store.get('users'), u.id, { password: pw.new, passwordHistory: [u.password, ...(u.passwordHistory ?? [])].slice(0, 10), lastPasswordChange: new Date().toISOString().slice(0, 10), mustChangePassword: false }),
          );
          ctx.log('user', `Setup wizard: level-3 password reset for ${u.name}`);
          if (first && ctx.store.get('session').user?.id !== u.id) ctx.login(u);
          run.status.password = 'done';
          run.pw = null;
          run.step = 1;
          return go();
        }
        pw.error = '';
        go();
      };
      const mountKeys = () => {
        keysOff?.();
        const host = el.querySelector('[data-keys]');
        if (!host) return;
        host.innerHTML = '';
        if (pw.keyMode === 'num') {
          host.innerHTML = renderNumpad({ enterIcon: 'check', pin: true });
          keysOff = mountNumpad(host, { onInput: typed, onBackspace: erase, onEnter: pwNext });
        } else {
          keysOff = mountKeyboard(host, { layout: 'lower', enterIcon: 'check', onInput: typed, onBackspace: erase, onEnter: pwNext }).dispose;
        }
      };
      if (step.key === 'password' && run.status.password !== 'done') mountKeys();

      // values edited in a step refresh its rows in place (scroll kept)
      const ids = new Set(wizardParamIds());
      const offParams = ctx.store.onAnyParam((id) => {
        if (!ids.has(Number(id)) || !step.params) return;
        const sc = el.querySelector('[data-scroll]');
        const top = sc?.scrollTop ?? 0;
        const host = el.querySelector('[data-wizard-rows]');
        if (host) host.innerHTML = paramRows().map(renderParamRow).join('');
        if (sc) sc.scrollTop = top;
      });

      // from Service: leaving asks first; at the first start back / menu are refused (ctx.busy)
      const guard = () =>
        first
          ? Promise.resolve(false)
          : confirmAction(ctx, { title: ctx.t('wizard.leaveTitle'), text: ctx.t('wizard.leaveBody'), okLabel: ctx.t('wizard.leave') }).then((ok) => {
              if (ok) run = null;
              return ok;
            });
      ctx.leaveGuard = guard;

      const offAction = onAction(el, {
        next: () => {
          if (step.params) run.status[step.key] = 'done';
          run.step = Math.min(run.step + 1, WIZARD_STEPS.length - 1);
          go();
        },
        prev: () => {
          run.step = Math.max(0, run.step - 1);
          go();
        },
        skip: () => {
          if (isMandatory(step)) return;
          run.status[step.key] = 'skipped';
          run.step += 1;
          go();
        },
        jump: (btn) => {
          run.step = WIZARD_STEPS.findIndex((s) => s.key === btn.dataset.step);
          go();
        },
        edit: (btn) => {
          const p = ctx.param(btn.dataset.pid);
          if (p) openEditor(ctx, p, btn);
        },
        locked: (btn) => ctx.toast.reject(ctx.t('toast.needsLevel', { n: btn.dataset.needLevel })),
        help: (btn) => {
          const p = ctx.param(btn.dataset.helpFor);
          if (p) openHelp(ctx, p);
        },
        toggleShow: () => {
          pw.show = !pw.show;
          refreshPw();
        },
        mode: () => {
          pw.keyMode = pw.keyMode === 'num' ? 'abc' : 'num';
          refreshPw();
          mountKeys();
        },
        finishBlocked: () => ctx.toast.reject(ctx.t('wizard.finishBlocked')),
        finish: () => {
          const wasFirst = first;
          const skipped = Object.entries(run.status).filter(([, v]) => v === 'skipped').map(([k]) => k);
          ctx.store.set('settings', { firstStartDone: true });
          ctx.log('user', `Setup wizard finished${skipped.length ? ` (skipped: ${skipped.join(', ')})` : ''}`);
          run = null;
          ctx.busy = null;
          ctx.leaveGuard = null;
          ctx.toast.ok(ctx.t('wizard.done'));
          if (wasFirst) ctx.router.reset('home');
          else ctx.goScreen('service');
        },
      });
      return () => {
        keysOff?.();
        offParams();
        offAction();
        if (ctx.leaveGuard === guard) ctx.leaveGuard = null;
        if (ctx.busy === ctx.t('wizard.finishFirst') && !run) ctx.busy = null;
      };
    },
  });
}
