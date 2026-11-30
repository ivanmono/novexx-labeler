/**
 * Create New User (docx §8.13, plan P3-14): name, password, access level, auto log-off, language.
 *
 *   - Name and password are fields that unfold the keyboard below them (the other fields fold away
 *     meanwhile, as on Reporting); the check key folds it back.
 *   - Password: masked, with the visibility toggle and letter / number keys of the login field, and
 *     the rules from User Settings (621-625) as a live checklist under it.
 *   - Access level: only the levels the creator may hand out (up to their own, at most L3).
 *   - Auto log-off and language: choice chips; language defaults to the HMI language.
 *   - Save is enabled only when every rule is met; tapping it before shows what is missing per
 *     field. A duplicate name is rejected inline as you type.
 *   - Cancel, back, menu and user ask before the entry is lost (ctx.leaveGuard).
 * After saving: the account is in the user list (login, User Management) and in the log.
 * Access L3 (node accessRead / accessAction).
 */
import { renderTextField } from '../../components/AlphaKeyboard.js';
import { mountKeyboard, renderNumpad, mountNumpad } from '../../components/Keyboard.js';
import { renderPasswordField } from '../LoginScreen.js';
import { renderButton } from '../../components/Button.js';
import { confirmAction } from '../../components/ConfirmDialog.js';
import { icon } from '../../components/Icon.js';
import { canActNode } from '../../../core/access.js';
import {
  passwordPolicy,
  checkPassword,
  validateUserName,
  PASSWORD_MAX,
  USERNAME_MAX,
} from '../../../core/validate.js';
import { esc, cx, onAction } from '../../html.js';

export const LOGOFF_CHOICES = [0, 5, 10, 15, 30, 60];
export const LANGUAGES = [501, 502];

/** Levels a creator at `level` may hand out: 1 … own level, never above 3 (L4 is a session, not an account). */
export const grantableLevels = (level) => [1, 2, 3].filter((l) => l <= Math.min(level, 3));

export function render(ctx, info) {
  const { arg } = info;
  const node = ctx.node(arg);
  const policy = passwordPolicy(ctx.store.getParam);
  const levels = grantableLevels(ctx.level);
  const form = {
    name: '',
    password: '',
    level: levels[0] ?? 1,
    logoff: 10,
    language: LANGUAGES.includes(Number(ctx.store.getParam(500))) ? Number(ctx.store.getParam(500)) : 501,
  };
  const initial = { ...form };
  let editing = null; // 'name' | 'password' | null
  let show = false;
  let keyMode = 'abc'; // password keys: 'abc' | 'num'
  let touched = false; // after a first Save attempt every field shows what is missing
  let nameTouched = false;

  const users = () => ctx.store.get('users');
  const nameError = () => validateUserName(form.name, users());
  const pw = () => checkPassword(form.password, policy);
  const valid = () => !nameError() && pw().ok;
  const dirty = () => Object.keys(form).some((k) => form[k] !== initial[k]);
  const masked = () => (show ? form.password : '•'.repeat(form.password.length)) || ' ';

  // ---- pieces ----------------------------------------------------------------------------------
  const label = (key, extra = '') =>
    `<div class="t-caption text-muted px-1 ${extra}">${esc(ctx.t(key))}</div>`;

  const nameField = () => {
    const err = nameError();
    const showErr = err && (nameTouched || touched) && !(err === 'empty' && !touched);
    return `
      <div class="flex flex-col gap-2" data-field-name>
        ${label('user.name', editing ? 'land:hidden' : '')}
        <div class="pressable" data-action="edit" data-edit="name">${renderTextField({
          value: form.name,
          placeholder: ctx.t('user.namePlaceholder'),
          max: USERNAME_MAX,
          error: showErr ? ctx.t(`user.nameError.${err}`, { name: form.name.trim() }) : null,
        })}</div>
      </div>`;
  };

  const rules = () => {
    const r = pw();
    return `<ul class="flex flex-wrap gap-2 px-1" data-pw-rules data-ok="${r.ok}" aria-live="polite">${r.rules
      .map(
        (x) => `<li class="${cx('flex items-center gap-1.5 pl-2 pr-3 pt-[3px] pb-px rounded-pill text-label font-semibold', x.ok ? 'bg-status-run/15 text-status-run-ink' : touched ? 'bg-status-error/15 text-status-error-ink' : 'bg-surface-2 text-muted')}" data-rule="${x.key}" data-met="${x.ok}">${icon(x.ok ? 'check' : 'stop', { size: 18, stroke: x.ok ? 3 : 2 })}${esc(ctx.t(`user.rule.${x.key}`, { n: x.n }))}</li>`,
      )
      .join('')}</ul>`;
  };

  const passwordField = () => `
      <div class="flex flex-col gap-2" data-field-password>
        ${label('user.password', editing ? 'land:hidden' : '')}
        <div class="pressable" data-action="edit" data-edit="password" data-pw-host>${renderPasswordField({ value: masked(), shown: show, modeLabel: keyMode === 'num' ? 'ABC' : '123', errorLine: false })}</div>
        ${rules()}
      </div>`;

  const chips = (name, options, current, text) => `
      <div class="flex flex-col gap-2" data-field-${name}>
        ${label(`user.${name}`)}
        <div class="flex flex-wrap gap-2" role="radiogroup" aria-label="${esc(ctx.t(`user.${name}`))}">${options
          .map(
            (o) => `<button type="button" role="radio" aria-checked="${o === current}" class="${cx('pressable min-h-touch-row min-w-[96px] px-4 rounded-md text-body font-semibold grid place-items-center', o === current ? 'bg-brand text-on-brand' : 'bg-surface-2 text-text')}" data-action="choose" data-field="${name}" data-value="${o}">${esc(text(o))}</button>`,
          )
          .join('')}</div>
      </div>`;

  const footer = () => {
    const ok = valid();
    return `
      <div class="px-3 pt-2 pb-8 land:pb-3 border-t border-line-soft grid grid-cols-2 gap-3" data-user-actions>
        ${renderButton({ label: ctx.t('action.cancel'), action: 'cancel', tone: 'secondary' })}
        <div class="${cx('grid', !ok && 'opacity-40')}" data-save-state="${ok ? 'ready' : 'blocked'}">${renderButton({ label: ctx.t('user.save'), action: ok ? 'save' : 'saveBlocked', tone: 'primary', icon: 'check', iconStroke: 3 })}</div>
      </div>`;
  };

  const view = () => {
    if (!canActNode(node, ctx.level))
      return `<div class="flex-1 grid place-items-center text-center text-muted text-body p-6" data-user-locked>${esc(ctx.t('toast.needsLevel', { n: node.accessAction ?? 3 }))}</div>`;
    if (editing)
      return `
      <div class="flex-1 min-h-0 flex flex-col gap-2 land:gap-1 px-3 pt-3 land:pt-1.5 [&_[data-field-password]]:land:gap-1" data-create-user data-editing="${editing}">
        ${editing === 'name' ? nameField() : passwordField()}
        <div data-keys></div>
      </div>`;
    return `
      <div class="flex-1 min-h-0 flex flex-col" data-create-user>
        <div class="scroll-y flex-1 min-h-0 px-3 pt-3 pb-4 grid grid-cols-1 land:grid-cols-2 gap-x-4 gap-y-4 content-start">
          <div class="flex flex-col gap-4">${nameField()}${passwordField()}</div>
          <div class="flex flex-col gap-4">
            ${chips('level', levels, form.level, (l) => `L${l} ${ctx.t(`level.${l}`)}`)}
            ${chips('logoff', LOGOFF_CHOICES, form.logoff, (m) => (m ? ctx.t('user.minutes', { n: m }) : ctx.t('user.logoffOff')))}
            ${chips('language', LANGUAGES, form.language, (id) => ctx.t(`user.lang.${id}`))}
          </div>
        </div>
        ${footer()}
      </div>`;
  };

  ctx.shell.setScreen({
    title: ctx.t(`screen.${node.id}`),
    branch: node.branch,
    html: view(),
    mount(el) {
      let keysOff = null;
      const refreshField = () => {
        if (editing === 'name') {
          const host = el.querySelector('[data-field-name]');
          if (host) host.outerHTML = nameField();
        } else if (editing === 'password') {
          el.querySelector('[data-pw-host]').innerHTML = renderPasswordField({ value: masked(), shown: show, modeLabel: keyMode === 'num' ? 'ABC' : '123', errorLine: false });
          el.querySelector('[data-pw-rules]').outerHTML = rules();
        }
      };
      const typed = (k) => {
        if (editing === 'name') {
          if (form.name.length >= USERNAME_MAX) return;
          form.name += k;
          nameTouched = true;
        } else {
          if (form.password.length >= PASSWORD_MAX) return;
          if (k === ' ') return ctx.toast.reject(ctx.t('user.noSpaces'));
          form.password += k;
        }
        refreshField();
      };
      const erase = () => {
        if (editing === 'name') form.name = form.name.slice(0, -1);
        else form.password = form.password.slice(0, -1);
        refreshField();
      };
      const done = () => {
        editing = null;
        redraw();
      };
      const mountKeys = () => {
        keysOff?.();
        const host = el.querySelector('[data-keys]');
        host.innerHTML = '';
        if (editing === 'password' && keyMode === 'num') {
          host.innerHTML = renderNumpad({ enterIcon: 'check', pin: true });
          keysOff = mountNumpad(host, { onInput: typed, onBackspace: erase, onEnter: done });
        } else {
          const kb = mountKeyboard(host, { layout: 'lower', enterIcon: 'check', onInput: typed, onBackspace: erase, onEnter: done });
          keysOff = kb.dispose;
        }
        refreshField();
      };
      const redraw = () => {
        keysOff?.();
        keysOff = null;
        el.innerHTML = view();
        if (editing) mountKeys();
      };
      redraw();

      // leaving with an entry asks first (Cancel, back, menu, user)
      const askLeave = () =>
        dirty()
          ? confirmAction(ctx, {
              title: ctx.t('user.discardTitle'),
              text: ctx.t('user.discardBody'),
              okLabel: ctx.t('user.discard'),
              cancelLabel: ctx.t('user.keepEditing'),
              destructive: true,
            })
          : Promise.resolve(true);
      ctx.leaveGuard = askLeave;
      // logging in or out here switches between the form and the locked notice (levels change too)
      const offLevel = ctx.store.subscribe((s) => s.session.level, () => render(ctx, info));

      const offAction = onAction(el, {
        edit: (btn) => {
          if (editing) return;
          editing = btn.dataset.edit;
          redraw();
        },
        toggleShow: () => {
          show = !show;
          if (!editing) {
            el.querySelector('[data-pw-host]').innerHTML = renderPasswordField({ value: masked(), shown: show, modeLabel: keyMode === 'num' ? 'ABC' : '123', errorLine: false });
            return;
          }
          refreshField();
        },
        mode: () => {
          if (editing !== 'password') {
            editing = 'password';
            return redraw();
          }
          keyMode = keyMode === 'num' ? 'abc' : 'num';
          mountKeys();
        },
        choose: (btn) => {
          const v = Number(btn.dataset.value);
          form[btn.dataset.field] = v;
          redraw();
        },
        cancel: () =>
          askLeave().then((ok) => {
            if (!ok) return;
            ctx.leaveGuard = null;
            ctx.goScreen(node.parent ?? 'usermgmt');
          }),
        saveBlocked: () => {
          touched = true;
          redraw();
          const err = nameError();
          ctx.toast.reject(err ? ctx.t(`user.nameError.${err}`, { name: form.name.trim() }) : ctx.t('user.pwIncomplete'));
        },
        save: () => {
          if (!valid()) return;
          const name = form.name.trim();
          const user = {
            id: `u${Date.now().toString(36)}`,
            name,
            level: form.level,
            password: form.password, // prototype only: the device keeps a hash (open point #61)
            autoLogoffMin: form.logoff,
            language: form.language,
            lastPasswordChange: new Date().toISOString().slice(0, 10),
            mustChangePassword: !!ctx.store.getParam(618),
            enabled: true,
            blacklist: [],
            whitelist: [],
            createdBy: ctx.store.get('session').user?.name ?? null,
          };
          ctx.store.replace('users', [...users(), user]);
          ctx.log('user', `User created: ${name} (L${user.level})`);
          ctx.leaveGuard = null;
          ctx.toast.ok(ctx.t('user.created', { name }));
          ctx.goScreen(node.parent ?? 'usermgmt');
        },
      });
      return () => {
        keysOff?.();
        offAction();
        offLevel();
        if (ctx.leaveGuard === askLeave) ctx.leaveGuard = null;
      };
    },
  });
}
