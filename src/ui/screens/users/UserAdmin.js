/**
 * User Management, L3 face (docx §8.14, plan P3-16b). Rendered by UserManagement.js when the
 * session is L3 or higher; a level change mid-session switches between the faces.
 *
 *   list    Enabled accounts (level badge, name, role, last password change; "you" on the own one),
 *           "Create user", and the disabled accounts in their own section with "Enable" — accounts
 *           are disabled, never deleted. Accounts the session may not edit (another L3 outside an
 *           L4 session) show a lock.
 *   user    One account: password (own: change with the current one; others: set a new one, with
 *           the first-login change flag from User Settings 618), access level (never your own),
 *           auto log-off, language, black- and white-listed ParamIDs, disable / enable. Every change
 *           applies at once and is logged.
 *   reset   New password + repeat for another account, with the live rules.
 *   ids     Add a ParamID to the black- or white-list: number keys, the parameter's name as you type.
 */
import { renderPasswordField } from '../LoginScreen.js';
import { mountKeyboard, renderNumpad, mountNumpad } from '../../components/Keyboard.js';
import { renderPasswordRules, renderPwHeading, updatePwHeading } from '../../components/PasswordRules.js';
import { renderButton } from '../../components/Button.js';
import { confirmAction } from '../../components/ConfirmDialog.js';
import { icon } from '../../components/Icon.js';
import { passwordPolicy, checkPassword, PASSWORD_MAX } from '../../../core/validate.js';
import { canEditUser, canChangeLevel, sortUsers, addParamId, patchUser } from '../../../core/users.js';
import { grantableLevels, LOGOFF_CHOICES, LANGUAGES } from './CreateUser.js';
import { paramLabel, fmtDate } from '../../format.js';
import { esc, cx, onAction } from '../../html.js';

export function renderAdmin(ctx, info, opts, rerender) {
  const node = ctx.node(info.arg);
  const mode = opts.mode ?? 'list';
  const uid = opts.uid ?? null;
  const which = opts.which ?? 'blacklist';
  const session = ctx.store.get('session');
  const selfId = session.user?.id ?? null;
  const rights = { level: ctx.level, selfId };
  const users = () => ctx.store.get('users');
  const target = () => users().find((u) => u.id === uid) ?? null;
  const today = () => new Date().toISOString().slice(0, 10);

  const save = (patch, logText) => {
    ctx.store.replace('users', patchUser(users(), uid, patch));
    ctx.log('user', logText);
  };

  // ---- list ----------------------------------------------------------------------------------------
  const badge = (u, size = 'size-12') =>
    `<span class="${cx('grid place-items-center rounded-pill text-black font-bold shrink-0', size, `bg-level-${u.level}`, !u.enabled && 'opacity-40')}">${esc(`L${u.level}`)}</span>`;

  const userRow = (u, last) => {
    const editable = canEditUser(u, rights);
    return `<button type="button" class="${cx('pressable w-full text-left flex items-center gap-3 pl-4 pr-3 py-2.5 min-h-touch-row', !last && 'border-b border-line-soft')}" data-action="openUser" data-uid="${esc(u.id)}" data-user-row="${esc(u.name)}" ${editable ? '' : 'data-readonly="true"'}>
        ${badge(u)}
        <span class="flex-1 min-w-0 flex flex-col">
          <span class="flex items-baseline gap-2 min-w-0"><span class="min-w-0 text-body font-semibold leading-tight [overflow-wrap:anywhere]">${esc(u.name)}</span>${u.id === selfId ? `<span class="t-caption text-brand-hi shrink-0">${esc(ctx.t('admin.you'))}</span>` : ''}</span>
          <span class="text-label text-muted break-words"><span class="text-level-${u.level} font-semibold">${esc(ctx.t(`level.${u.level}`))}</span> · ${esc(ctx.t('admin.pwDate', { date: u.lastPasswordChange ? fmtDate(u.lastPasswordChange) : '—' }))}</span>
        </span>
        ${u.enabled ? icon(editable ? 'chevron' : 'lock', { size: 22, class: 'text-faint shrink-0' }) : `<span class="pressable px-3 min-h-[52px] grid place-items-center rounded-md bg-surface-2 text-label font-semibold" data-action="enable" data-uid="${esc(u.id)}">${esc(ctx.t('admin.enable'))}</span>`}
      </button>`;
  };

  const listView = () => {
    const { enabled, disabled } = sortUsers(users());
    return `
      <div class="flex-1 min-h-0 scroll-y p-4 pb-8 land:pb-4 flex flex-col gap-3" data-mgmt="admin">
        <div class="flex items-center gap-3 px-1">
          <span class="text-label text-muted flex-1" data-user-count>${esc(ctx.t('admin.count', { n: enabled.length }))}</span>
        </div>
        <div class="card-border"><div class="py-1" data-users-enabled>${enabled.map((u, i) => userRow(u, i === enabled.length - 1)).join('')}</div></div>
        <button type="button" class="card-border pressable text-left" data-action="create"><div class="flex items-center gap-3 px-4 min-h-touch-row">${icon('useradd', { size: 28, class: 'text-branch-usermgmt' })}<span class="flex-1 text-body font-semibold">${esc(ctx.t('screen.createuser'))}</span>${icon('chevron', { size: 22, class: 'text-faint' })}</div></button>
        ${
          disabled.length
            ? `<div class="t-caption text-muted px-1 pt-1">${esc(ctx.t('admin.disabled', { n: disabled.length }))}</div>
        <div class="card-border"><div class="py-1" data-users-disabled>${disabled.map((u, i) => userRow(u, i === disabled.length - 1)).join('')}</div></div>
        <p class="text-label text-faint px-1">${esc(ctx.t('admin.neverDeleted'))}</p>`
            : ''
        }
      </div>`;
  };

  // ---- one account ---------------------------------------------------------------------------------
  const chips = (field, options, current, text, enabled = true) => `
      <div class="flex flex-col gap-2" data-field-${field}>
        <div class="t-caption text-muted px-1">${esc(ctx.t(`user.${field}`))}</div>
        <div class="flex flex-wrap gap-2" role="radiogroup">${options
          .map(
            (o) => `<button type="button" role="radio" aria-checked="${o === current}" ${enabled ? '' : 'data-locked="true"'} class="${cx('pressable min-h-touch-row min-w-[96px] px-4 rounded-md text-body font-semibold grid place-items-center', o === current ? 'bg-brand-deep text-on-brand-deep' : 'bg-surface-2 text-text', !enabled && 'opacity-40')}" data-action="${enabled ? 'set' : 'setLocked'}" data-field="${field}" data-value="${o}">${esc(text(o))}</button>`,
          )
          .join('')}</div>
      </div>`;

  const idList = (u, key) => {
    const ids = u[key] ?? [];
    return `
      <div class="flex flex-col gap-2" data-idlist="${key}">
        <div class="t-caption text-muted px-1">${esc(ctx.t(`admin.${key}`))}</div>
        <p class="text-label text-faint px-1 -mt-1">${esc(ctx.t(`admin.${key}Hint`))}</p>
        <div class="flex flex-wrap gap-2">
          ${ids
            .map((id) => {
              const p = ctx.param(id);
              return `<button type="button" class="pressable flex items-center gap-2 pl-3 pr-2 py-1.5 min-h-[52px] rounded-md bg-surface-2 text-label max-w-full" data-action="removeId" data-which="${key}" data-pid="${id}" aria-label="${esc(ctx.t('admin.removeId', { id }))}"><span class="t-param text-text">${id}</span><span class="min-w-0 text-left leading-snug text-muted break-words">${esc(p ? paramLabel(ctx, p) : '')}</span>${icon('stop', { size: 18, class: 'text-faint shrink-0' })}</button>`;
            })
            .join('')}
          <button type="button" class="pressable flex items-center gap-2 px-3 min-h-[52px] rounded-md border-2 border-dashed border-line text-label font-semibold text-text" data-action="addId" data-which="${key}">${icon('plus', { size: 20 })}${esc(ctx.t('admin.addId'))}</button>
        </div>
      </div>`;
  };

  const userView = () => {
    const u = target();
    if (!u) return listView();
    const self = u.id === selfId;
    const editable = canEditUser(u, rights);
    const levelOk = canChangeLevel(u, rights);
    const levels = [...new Set([...grantableLevels(ctx.level), u.level])].sort();
    return `
      <div class="flex-1 min-h-0 scroll-y p-4 pb-8 land:pb-4 grid grid-cols-1 land:grid-cols-2 gap-x-4 gap-y-4 content-start" data-mgmt="user" data-uid="${esc(u.id)}" data-editable="${editable}">
        <div class="flex flex-col gap-4">
          <div class="card-border"><div class="flex items-center gap-4 p-4">
            ${badge(u, 'size-14 text-body-lg')}
            <div class="min-w-0 flex flex-col gap-0.5">
              <div class="text-title font-bold leading-tight [overflow-wrap:anywhere]">${esc(u.name)}${self ? ` <span class="t-caption text-brand-hi align-middle">${esc(ctx.t('admin.you'))}</span>` : ''}</div>
              <div class="text-label text-muted">${esc(ctx.t('admin.pwDate', { date: u.lastPasswordChange ? fmtDate(u.lastPasswordChange) : '—' }))}${u.mustChangePassword ? ` · <span class="text-status-warning-ink font-semibold">${esc(ctx.t('admin.mustChange'))}</span>` : ''}</div>
              ${u.enabled ? '' : `<div class="text-label text-status-error-ink font-semibold">${esc(ctx.t('admin.isDisabled', { date: u.disabledAt ? fmtDate(u.disabledAt) : '—' }))}</div>`}
            </div>
          </div></div>
          ${editable ? '' : `<p class="flex items-start gap-2 text-label text-muted px-1" data-readonly-note>${icon('lock', { size: 22, class: 'shrink-0' })}<span>${esc(ctx.t('admin.readOnly'))}</span></p>`}
          ${editable ? `<div class="grid">${renderButton({ label: ctx.t(self ? 'mgmt.changePassword' : 'admin.setPassword'), action: 'password', tone: 'secondary', icon: 'lock' })}</div>` : ''}
          ${chips('level', levels, u.level, (l) => `L${l} ${ctx.t(`level.${l}`)}`, levelOk)}
          ${editable && self ? `<p class="text-label text-faint px-1 -mt-2">${esc(ctx.t('admin.ownLevel'))}</p>` : ''}
          ${chips('logoff', LOGOFF_CHOICES, u.autoLogoffMin, (m) => (m ? ctx.t('user.minutes', { n: m }) : ctx.t('user.logoffOff')), editable)}
          ${chips('language', LANGUAGES, u.language, (id) => ctx.t(`user.lang.${id}`), editable)}
        </div>
        <div class="flex flex-col gap-4">
          ${editable ? idList(u, 'blacklist') : ''}
          ${editable ? idList(u, 'whitelist') : ''}
          ${
            editable
              ? `<div class="grid">${renderButton({ label: ctx.t(u.enabled ? (self ? 'mgmt.disable' : 'admin.disable') : 'admin.enable'), action: u.enabled ? 'disable' : 'enableOne', tone: u.enabled ? 'danger' : 'primary', icon: u.enabled ? 'stop' : 'check', iconStroke: u.enabled ? null : 3 })}</div>`
              : ''
          }
        </div>
      </div>`;
  };

  // ---- entry views (password reset, ID) ------------------------------------------------------------
  const entry = { new: '', repeat: '', id: '' };
  let step = 'new';
  let error = '';
  let announced = '';
  let strict = false;
  let show = false;
  let keyMode = 'abc';
  const policy = () => passwordPolicy(ctx.store.getParam);
  const masked = (s) => (show ? s : '•'.repeat(s.length)) || ' ';

  const resetView = () => `
      <div class="flex-1 min-h-0 flex flex-col gap-2 land:gap-1 px-4 pt-3 land:pt-1.5" data-mgmt="reset" data-step="${step}">
        ${renderPwHeading({ label: `${target()?.name ?? ''} · ${ctx.t(`mgmt.pw.${step}`)}`, error, caption: true })}
        <div data-pw-host>${renderPasswordField({ value: masked(entry[step]), shown: show, modeLabel: keyMode === 'num' ? 'ABC' : '123', errorLine: false })}</div>
        ${step === 'new' ? renderPasswordRules(checkPassword(entry.new, policy()), { strict }) : ''}
        <div class="${step === 'new' ? '' : 'mt-4 land:mt-0'}" data-keys></div>
      </div>`;

  const idPreview = () => {
    const p = entry.id ? ctx.param(Number(entry.id)) : null;
    return p ? paramLabel(ctx, p) : entry.id ? ctx.t('admin.idUnknown') : ctx.t('admin.idHint');
  };
  const idsView = () => `
      <div class="flex-1 min-h-0 flex flex-col gap-2 px-4 pt-3 land:pt-1.5" data-mgmt="ids" data-which="${which}">
        <div class="t-caption text-muted px-1 land:hidden">${esc(target()?.name ?? '')} · ${esc(ctx.t(`admin.${which}`))}</div>
        <div class="card-border field-border"><div class="flex items-center gap-3 px-4 h-16">
          <span class="t-param text-body-sm leading-[35px] w-[5ch] ${entry.id ? 'text-text' : 'text-faint/60'}" data-id-entry>${esc(entry.id || 'ID')}</span>
          <span class="flex-1 min-w-0 text-label text-muted truncate" data-id-preview>${esc(idPreview())}</span>
        </div></div>
        <div class="text-label text-status-error-ink font-semibold min-h-6 px-1" data-error aria-live="polite">${esc(error)}</div>
        <div data-keys></div>
      </div>`;

  const view = () => (mode === 'user' ? userView() : mode === 'reset' ? resetView() : mode === 'ids' ? idsView() : listView());
  const title = () =>
    mode === 'list' ? ctx.t(`screen.${node.id}`) : mode === 'ids' ? ctx.t(`admin.${which}`) : mode === 'reset' ? ctx.t('admin.setPassword') : (target()?.name ?? ctx.t(`screen.${node.id}`));

  ctx.shell.setScreen({
    title: title(),
    subtitle: mode === 'reset' && (document.documentElement.dataset.orientation ?? '').startsWith('landscape') ? `${target()?.name ?? ''} · ${ctx.t(`mgmt.pw.${step}`)}` : null,
    branch: node.branch,
    html: view(),
    mount(el) {
      let keysOff = null;
      const go = (o) => rerender(o);
      const refresh = () => {
        if (mode === 'reset') {
          el.querySelector('[data-pw-host]').innerHTML = renderPasswordField({ value: masked(entry[step]), shown: show, modeLabel: keyMode === 'num' ? 'ABC' : '123', errorLine: false });
          const r = el.querySelector('[data-pw-rules]');
          if (r) r.outerHTML = renderPasswordRules(checkPassword(entry.new, policy()), { strict });
        } else if (mode === 'ids') {
          const e = el.querySelector('[data-id-entry]');
          e.textContent = entry.id || 'ID';
          e.classList.toggle('text-faint/60', !entry.id);
          e.classList.toggle('text-text', !!entry.id);
          el.querySelector('[data-id-preview]').textContent = idPreview();
        }
        if (mode === 'reset') announced = updatePwHeading(el, ctx, { label: `${target()?.name ?? ''} · ${ctx.t(`mgmt.pw.${step}`)}`, error, caption: true, announced });
        else el.querySelector('[data-error]').textContent = error;
      };
      const field = () => (mode === 'ids' ? 'id' : step);
      const typed = (k) => {
        if (mode === 'ids' && entry.id.length >= 4) return;
        if (mode === 'reset' && (k === ' ' || entry[step].length >= PASSWORD_MAX)) return k === ' ' && ctx.toast.reject(ctx.t('user.noSpaces'));
        entry[field()] += k;
        error = '';
        refresh();
      };
      const erase = () => {
        entry[field()] = entry[field()].slice(0, -1);
        error = '';
        refresh();
      };
      const submit = () => {
        const u = target();
        if (!u) return;
        if (mode === 'ids') {
          const r = addParamId(u, which, entry.id, (id) => !!ctx.param(id));
          if (!r.ok) {
            error = ctx.t(`admin.idError.${r.error}`, { id: entry.id });
            return refresh();
          }
          save({ [which]: r.list }, `${which === 'blacklist' ? 'Black' : 'White'}-list ${u.name}: + ${entry.id}`);
          ctx.toast.ok(ctx.t('admin.idAdded', { id: entry.id }));
          return go({ mode: 'user', uid });
        }
        if (step === 'new') {
          if (!checkPassword(entry.new, policy()).ok) {
            strict = true;
            error = ctx.t('user.pwIncomplete');
            return refresh();
          }
          step = 'repeat';
          error = '';
          return draw();
        }
        if (entry.repeat !== entry.new) {
          error = ctx.t('mgmt.err.repeat');
          entry.repeat = '';
          return refresh();
        }
        save(
          { password: entry.new, passwordHistory: [u.password, ...(u.passwordHistory ?? [])].slice(0, 10), lastPasswordChange: today(), mustChangePassword: !!ctx.store.getParam(618) },
          `Password set by ${session.user?.name ?? 'L' + ctx.level}: ${u.name}`,
        );
        ctx.toast.ok(ctx.t('admin.pwSet', { name: u.name }));
        go({ mode: 'user', uid });
      };
      const mountKeys = () => {
        keysOff?.();
        const host = el.querySelector('[data-keys]');
        if (!host) return;
        host.innerHTML = '';
        if (mode === 'ids' || keyMode === 'num') {
          host.innerHTML = renderNumpad({ enterIcon: 'check', pin: true });
          keysOff = mountNumpad(host, { onInput: typed, onBackspace: erase, onEnter: submit });
        } else {
          keysOff = mountKeyboard(host, { layout: 'lower', enterIcon: 'check', onInput: typed, onBackspace: erase, onEnter: submit }).dispose;
        }
      };
      const draw = () => {
        keysOff?.();
        keysOff = null;
        // a change on the account keeps the page where it is
        const top = el.querySelector('[data-mgmt]')?.scrollTop ?? 0;
        const same = el.querySelector('[data-mgmt]')?.dataset.mgmt;
        el.innerHTML = view();
        const sc = el.querySelector('[data-mgmt]');
        if (sc && same === sc.dataset.mgmt) sc.scrollTop = top;
        if (mode === 'reset' || mode === 'ids') mountKeys();
      };
      draw();

      // back steps up one level inside the screen: entry → account → list → out
      const guard = () => {
        if (mode === 'list') return Promise.resolve(true);
        go(mode === 'user' ? { mode: 'list' } : { mode: 'user', uid });
        return Promise.resolve(false);
      };
      ctx.leaveGuard = guard;
      const offUsers = ctx.store.subscribe((s) => s.users, () => (mode === 'list' || mode === 'user') && draw());
      // a level change mid-session switches the face (below L3: the own account)
      const offLevel = ctx.store.subscribe((s) => s.session.level, () => rerender({}));

      const offAction = onAction(el, {
        openUser: (btn) => go({ mode: 'user', uid: btn.dataset.uid }),
        create: () => {
          ctx.leaveGuard = null;
          ctx.goScreen('createuser');
        },
        enable: async (btn) => {
          const u = users().find((x) => x.id === btn.dataset.uid);
          if (!u) return;
          if (!canEditUser(u, rights)) return ctx.toast.reject(ctx.t('toast.needsLevel', { n: 4 }));
          ctx.store.replace('users', patchUser(users(), u.id, { enabled: true, disabledAt: null, disabledBy: null }));
          ctx.log('user', `Account enabled: ${u.name}`);
          ctx.toast.ok(ctx.t('admin.enabled', { name: u.name }));
        },
        enableOne: () => {
          const u = target();
          save({ enabled: true, disabledAt: null, disabledBy: null }, `Account enabled: ${u.name}`);
          ctx.toast.ok(ctx.t('admin.enabled', { name: u.name }));
        },
        set: (btn) => {
          const u = target();
          const key = { level: 'level', logoff: 'autoLogoffMin', language: 'language' }[btn.dataset.field];
          const v = Number(btn.dataset.value);
          if (u[key] === v) return;
          save({ [key]: v }, `${u.name}: ${key} ${u[key]} → ${v}`);
        },
        setLocked: () => ctx.toast.reject(ctx.t(target()?.id === selfId ? 'admin.ownLevel' : 'admin.readOnly')),
        password: () => {
          const u = target();
          if (u.id === selfId) return rerender({ face: 'own', mode: 'password' });
          go({ mode: 'reset', uid });
        },
        addId: (btn) => go({ mode: 'ids', uid, which: btn.dataset.which }),
        removeId: (btn) => {
          const u = target();
          const key = btn.dataset.which;
          const id = Number(btn.dataset.pid);
          save({ [key]: (u[key] ?? []).filter((x) => x !== id) }, `${key === 'blacklist' ? 'Black' : 'White'}-list ${u.name}: − ${id}`);
        },
        disable: async () => {
          const u = target();
          const self = u.id === selfId;
          const ok = await confirmAction(ctx, {
            title: ctx.t(self ? 'mgmt.disableTitle' : 'admin.disableTitle', { name: u.name }),
            text: ctx.t(self ? 'mgmt.disableBody' : 'admin.disableBody', { name: u.name }),
            okLabel: ctx.t(self ? 'mgmt.disableOk' : 'admin.disable'),
            destructive: true,
          });
          if (!ok) return;
          save({ enabled: false, disabledAt: today(), disabledBy: session.user?.name ?? null }, `Account disabled: ${u.name}`);
          if (self) {
            ctx.leaveGuard = null;
            return ctx.logout();
          }
          ctx.toast.ok(ctx.t('admin.disabledToast', { name: u.name }));
        },
        toggleShow: () => {
          show = !show;
          refresh();
        },
        mode: () => {
          keyMode = keyMode === 'num' ? 'abc' : 'num';
          refresh();
          mountKeys();
        },
      });
      return () => {
        keysOff?.();
        offUsers();
        offLevel();
        offAction();
        if (ctx.leaveGuard === guard) ctx.leaveGuard = null;
      };
    },
  });
}
