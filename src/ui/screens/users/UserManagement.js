/**
 * User Management (docx §8.14, plan P3-16a / P3-16b). One screen, two faces decided by the level:
 *
 *   L1 / L2 (this file, P3-16a): the own account only.
 *     - Header: level badge, name, role, when the password was last changed.
 *     - Change password: current → new (live rules from User Settings, 620 blocks earlier ones) →
 *       repeat; the keyboard sits under the field, the check key goes on. Back returns to the
 *       overview, not out of the screen.
 *     - Language for this session: English / Deutsch; says that it goes back to the HMI language on
 *       log-out and is not kept over a restart (the temporary language lives in memory only).
 *     - Disable my account: destructive confirmation that says you are logged out at once and
 *       need an administrator (L3) to enable it again; then disabled, logged, logged out.
 *   L3 (P3-16b, UserAdmin.js): the user list and per-account settings.
 * Level 0 has no access (node accessRead 1).
 */
import { renderPasswordField } from '../LoginScreen.js';
import { mountKeyboard, renderNumpad, mountNumpad } from '../../components/Keyboard.js';
import { renderPasswordRules, renderPwHeading, updatePwHeading } from '../../components/PasswordRules.js';
import { renderListRow } from '../../components/ListRow.js';
import { confirmAction } from '../../components/ConfirmDialog.js';
import { icon } from '../../components/Icon.js';
import { passwordPolicy, checkPassword, checkPasswordReuse, PASSWORD_MAX } from '../../../core/validate.js';
import { currentLanguage, languageFromOption } from '../../../core/i18n.js';
import { fmtDate } from '../../format.js';
import { esc, cx, onAction } from '../../html.js';
import { renderAdmin } from './UserAdmin.js';

const LANGS = [
  { code: 'en', label: 'English' },
  { code: 'de', label: 'Deutsch' },
];
const STEPS = ['current', 'new', 'repeat'];

export function render(ctx, info, opts = {}) {
  // L3 and above: the administration face (P3-16b); the own password change keeps the own face
  if (ctx.level >= 3 && opts.face !== 'own') return renderAdmin(ctx, info, opts, (o) => render(ctx, info, o));
  const { arg } = info;
  const node = ctx.node(arg);
  const session = ctx.store.get('session');
  const account = () => ctx.store.get('users').find((u) => u.id === session.user?.id) ?? null;

  const mode = opts.mode ?? 'overview'; // overview | password
  let step = 0;
  const entry = { current: '', new: '', repeat: '' };
  let error = '';
  let announced = '';
  let show = false;
  let keyMode = 'abc';
  let strict = false;

  const hmiLang = () => languageFromOption(Number(ctx.store.getParam(500)));
  const policy = () => passwordPolicy(ctx.store.getParam);
  const masked = (s) => (show ? s : '•'.repeat(s.length)) || ' ';

  // ---- overview --------------------------------------------------------------------------------
  const header = (u) => `
      <div class="card-border"><div class="flex items-center gap-4 p-4">
        <span class="grid place-items-center size-14 rounded-pill bg-level-${u.level} text-black font-bold text-body-lg shrink-0">${esc(`L${u.level}`)}</span>
        <div class="min-w-0 flex flex-col gap-0.5">
          <div class="text-title font-bold leading-tight [overflow-wrap:anywhere]" data-account-name>${esc(u.name)}</div>
          <div class="text-label font-semibold text-level-${u.level}">${esc(`L${u.level} · ${ctx.t(`level.${u.level}`)}`)}</div>
          <div class="text-label text-muted" data-pw-changed>${esc(ctx.t('mgmt.pwChanged', { date: u.lastPasswordChange ? fmtDate(u.lastPasswordChange) : '—' }))}</div>
        </div>
      </div></div>`;

  const languageCard = () => {
    const cur = currentLanguage();
    const temp = cur !== hmiLang();
    const hmiLabel = LANGS.find((l) => l.code === hmiLang())?.label ?? hmiLang();
    return `
      <section class="card-border self-start" data-temp-language data-active="${temp}"><div class="p-4 flex flex-col gap-3">
        <div class="flex items-center gap-3">${icon('country', { size: 28, class: 'text-branch-usermgmt shrink-0' })}<span class="text-body font-semibold flex-1">${esc(ctx.t('mgmt.language'))}</span></div>
        <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="${esc(ctx.t('mgmt.language'))}">${LANGS.map(
          (l) => `<button type="button" role="radio" aria-checked="${l.code === cur}" class="${cx('pressable min-h-touch-row rounded-md text-body font-semibold', l.code === cur ? 'bg-brand-deep text-on-brand-deep' : 'bg-surface-2 text-text')}" data-action="lang" data-lang="${l.code}">${esc(l.label)}</button>`,
        ).join('')}</div>
        <p class="flex items-start gap-2 text-label text-muted leading-snug" data-lang-note>${icon('help', { size: 22, class: 'shrink-0 mt-px' })}<span>${esc(ctx.t(temp ? 'mgmt.langTemp' : 'mgmt.langNote', { lang: hmiLabel }))}</span></p>
      </div></section>`;
  };

  const overview = () => {
    if (ctx.level < 1)
      return `<div class="flex-1 grid place-items-center text-center text-muted text-body p-6" data-mgmt-locked>${esc(ctx.t('toast.needsLevel', { n: 1 }))}</div>`;
    const u = account();
    if (!u)
      return `<div class="flex-1 grid place-items-center text-center text-muted text-body p-6" data-mgmt-noaccount>${esc(ctx.t('mgmt.noAccount'))}</div>`;
    return `
      <div class="flex-1 min-h-0 scroll-y p-4 pb-8 land:pb-4 grid grid-cols-1 land:grid-cols-2 gap-3 content-start" data-mgmt="own">
        <div class="flex flex-col gap-3">
          ${header(u)}
          <div class="card-border"><div class="py-1">
            ${renderListRow({ kind: 'nav', title: ctx.t('mgmt.changePassword'), icon: 'lock', action: 'changePassword', id: 'pw' })}
            ${renderListRow({ kind: 'nav', title: ctx.t('mgmt.disable'), meta: ctx.t('mgmt.disableMeta'), icon: 'stop', action: 'disable', id: 'disable', last: true })}
          </div></div>
        </div>
        ${languageCard()}
      </div>`;
  };

  // ---- change password ---------------------------------------------------------------------------
  const passwordView = () => {
    const key = STEPS[step];
    const rules = key === 'new' ? renderPasswordRules(checkPassword(entry.new, policy()), { strict }) : '';
    return `
      <div class="flex-1 min-h-0 flex flex-col gap-2 land:gap-1 px-4 pt-3 land:pt-1.5" data-mgmt="password" data-step="${key}">
        ${renderPwHeading({ label: `${ctx.t('mgmt.step', { n: step + 1, of: STEPS.length })} · ${ctx.t(`mgmt.pw.${key}`)}`, error, caption: true })}
        <div data-pw-host>${renderPasswordField({ value: masked(entry[key]), shown: show, modeLabel: keyMode === 'num' ? 'ABC' : '123', errorLine: false })}</div>
        ${rules}
        <div class="${key === 'new' ? '' : 'mt-4 land:mt-0'}" data-keys></div>
      </div>`;
  };

  const view = () => (mode === 'password' ? passwordView() : overview());

  ctx.shell.setScreen({
    title: ctx.t(mode === 'password' ? 'mgmt.changePassword' : `screen.${node.id}`),
    // landscape hides the step line above the field: the title bar says which step
    subtitle: mode === 'password' && (document.documentElement.dataset.orientation ?? '').startsWith('landscape') ? `${ctx.t('mgmt.step', { n: step + 1, of: STEPS.length })} · ${ctx.t(`mgmt.pw.${STEPS[step]}`)}` : null,
    branch: node.branch,
    html: view(),
    mount(el) {
      let keysOff = null;
      const key = () => STEPS[step];
      const refresh = () => {
        el.querySelector('[data-pw-host]').innerHTML = renderPasswordField({ value: masked(entry[key()]), shown: show, modeLabel: keyMode === 'num' ? 'ABC' : '123', errorLine: false });
        const r = el.querySelector('[data-pw-rules]');
        if (r) r.outerHTML = renderPasswordRules(checkPassword(entry.new, policy()), { strict });
        announced = updatePwHeading(el, ctx, { label: `${ctx.t('mgmt.step', { n: step + 1, of: STEPS.length })} · ${ctx.t(`mgmt.pw.${key()}`)}`, error, caption: true, announced });
      };
      const typed = (k) => {
        if (k === ' ') return ctx.toast.reject(ctx.t('user.noSpaces'));
        if (entry[key()].length >= PASSWORD_MAX) return;
        entry[key()] += k;
        error = '';
        refresh();
      };
      const erase = () => {
        entry[key()] = entry[key()].slice(0, -1);
        error = '';
        refresh();
      };
      const next = () => {
        const u = account();
        if (!u) return;
        if (key() === 'current') {
          if (entry.current !== u.password) {
            error = ctx.t('mgmt.err.current');
            entry.current = '';
            ctx.log('loginFailed', `${u.name} (password change)`);
            return refresh();
          }
        } else if (key() === 'new') {
          const rules = checkPassword(entry.new, policy());
          if (!rules.ok) {
            strict = true;
            error = ctx.t('user.pwIncomplete');
            return refresh();
          }
          const reuse = checkPasswordReuse(entry.new, { current: u.password, history: u.passwordHistory ?? [], blocked: Number(ctx.store.getParam(620) ?? 0) });
          if (reuse) {
            error = ctx.t(`mgmt.err.${reuse}`, { n: Number(ctx.store.getParam(620) ?? 0) });
            return refresh();
          }
        } else {
          if (entry.repeat !== entry.new) {
            error = ctx.t('mgmt.err.repeat');
            entry.repeat = '';
            return refresh();
          }
          const today = new Date().toISOString().slice(0, 10);
          ctx.store.replace(
            'users',
            ctx.store.get('users').map((x) =>
              x.id === u.id
                ? { ...x, password: entry.new, passwordHistory: [x.password, ...(x.passwordHistory ?? [])].slice(0, 10), lastPasswordChange: today, mustChangePassword: false }
                : x,
            ),
          );
          ctx.log('user', `Password changed: ${u.name}`);
          ctx.toast.ok(ctx.t('mgmt.pwDone'));
          return close();
        }
        step++;
        error = '';
        draw();
      };
      const mountKeys = () => {
        keysOff?.();
        const host = el.querySelector('[data-keys]');
        if (!host) return;
        host.innerHTML = '';
        if (keyMode === 'num') {
          host.innerHTML = renderNumpad({ enterIcon: 'check', pin: true });
          keysOff = mountNumpad(host, { onInput: typed, onBackspace: erase, onEnter: next });
        } else {
          keysOff = mountKeyboard(host, { layout: 'lower', enterIcon: 'check', onInput: typed, onBackspace: erase, onEnter: next }).dispose;
        }
      };
      const draw = () => {
        keysOff?.();
        keysOff = null;
        el.innerHTML = view();
        if (mode === 'password') mountKeys();
      };
      // back during the password change returns to the overview instead of leaving the screen
      const guard = () => {
        if (mode !== 'password') return Promise.resolve(true);
        close();
        return Promise.resolve(false);
      };
      const close = () => render(ctx, info);
      draw();
      ctx.leaveGuard = guard;

      const offLevel = ctx.store.subscribe((s) => s.session.level, () => render(ctx, info));
      const offAction = onAction(el, {
        changePassword: () => render(ctx, info, { mode: 'password' }),
        lang: (btn) => {
          const code = btn.dataset.lang;
          ctx.setTemporaryLanguage(code === hmiLang() ? null : code);
          ctx.log('user', `Session language: ${code}`);
        },
        disable: async () => {
          const u = account();
          if (!u) return;
          const ok = await confirmAction(ctx, {
            title: ctx.t('mgmt.disableTitle'),
            text: ctx.t('mgmt.disableBody', { name: u.name }),
            okLabel: ctx.t('mgmt.disableOk'),
            destructive: true,
          });
          if (!ok) return;
          ctx.store.replace('users', ctx.store.get('users').map((x) => (x.id === u.id ? { ...x, enabled: false, disabledAt: new Date().toISOString().slice(0, 10), disabledBy: u.name } : x)));
          ctx.log('user', `Account disabled by its owner: ${u.name}`);
          ctx.leaveGuard = null;
          ctx.logout();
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
        offLevel();
        offAction();
        if (ctx.leaveGuard === guard) ctx.leaveGuard = null;
      };
    },
  });

}
