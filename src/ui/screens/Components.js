/**
 * Components sheet (dev route #/components): every component that is a Figma component set, in
 * every state, each root tagged `data-cmp="<Set>" data-cmp-props="Prop=value,…"` by the component
 * itself. `scripts/figma/capture.mjs --components` serializes this page and the builder turns each
 * tagged root into a variant on "HMI / 02 Components" (docs/FIGMA.md). Keep the states here in
 * sync with the variants the screens use.
 */
import { esc } from '../html.js';
import { renderStatusBar } from '../shell/StatusBar.js';
import { renderNavBar } from '../shell/NavBar.js';
import { renderQuickCard, renderQuickEmpty } from './HomeScreen.js';
import { renderTitleBar } from '../shell/TitleBar.js';
import { renderToast } from '../shell/Toast.js';
import { renderModal } from '../shell/ModalHost.js';
import { renderSheet } from '../shell/SheetHost.js';
import { renderStartButton, renderStatePill } from './HomeScreen.js';
import { renderProfileRow, renderPasswordField } from './LoginScreen.js';
import { renderNumericField, numericErrorText } from '../components/NumericKeypad.js';
import { renderTextField } from '../components/AlphaKeyboard.js';
import { renderListRow, renderListEnd } from '../components/ListRow.js';
import { renderSwitch, renderTableRow, renderTableHeader } from '../components/TableRow.js';
import { renderCommentField } from './service/Reporting.js';
import { renderPasswordRules } from '../components/PasswordRules.js';
import { renderProgressResult } from '../components/ProgressResult.js';
import { renderPlaceholder } from '../components/Placeholder.js';
import { renderPathBar } from '../components/FileBrowser.js';
import { renderProgressBar } from './StartupScreen.js';
import { renderButton } from '../components/Button.js';
import { renderKey, renderNumpadKey } from '../components/Keyboard.js';
import { icon } from '../components/Icon.js';
import { statusOf } from '../shell/StatusBar.js';
import { renderMenuTile } from '../components/MenuTile.js';
import { renderPager } from '../components/Pager.js';
import { tileFor } from './MenuScreen.js';
import { renderParamRow } from '../components/ParamRow.js';
import { renderGroupHeader } from '../components/GroupHeader.js';
import { renderOptionRow } from '../components/SelectionList.js';
import { renderSlider } from '../components/Slider.js';
import { renderDateTimePicker, pickerError } from '../components/DateTimePicker.js';
import menuTree from '../../data/menu-tree.json';

const machine = (state, extra = {}) => ({
  booted: true,
  state,
  errors: [],
  warnings: [],
  standby: false,
  ...extra,
});
export const STATUS_STATES = {
  booting: machine('online', { booted: false }),
  ready: machine('online'),
  run: machine('run'),
  pause: machine('pause'),
  warning: machine('warning', { warnings: [{ code: 'W-012' }] }),
  alarm: machine('alarm', { errors: [{ code: 'E-114' }] }),
  standby: machine('online', { standby: true }),
  offline: machine('offline'),
};
/** nav-bar line colour → a machine state that produces it */
const LINE_MACHINE = {
  run: STATUS_STATES.ready,
  standby: STATUS_STATES.pause,
  warning: STATUS_STATES.warning,
  error: STATUS_STATES.alarm,
};
const USER_BY_LEVEL = [null, 's.operator', 'a.supervisor', 'm.mustermann', 'm.mustermann'];

/** Combinations the screens use beyond the basic ones (P4-16). */
const LIST_ROW_EXTRA = [
  { kind: 'select', last: true },
  { kind: 'select', tag: 'Loaded' },
  { kind: 'select', tag: 'Loaded', state: 'selected' },
  { kind: 'select', icon: 'file', last: true },
  { kind: 'select', icon: 'file', last: true, state: 'disabled' },
  { kind: 'nav', icon: 'lock', last: true },
];
const PARAM_CARDS = [{}, { changed: true, value: '45 m/min', defaultText: 'Default 30 m/min' }];

const section = (title, items) => `
  <section class="flex flex-col gap-3" data-cmp-section="${esc(title)}">
    <h2 class="t-caption text-muted">${esc(title)}</h2>
    ${items.join('')}
  </section>`;

export function render(ctx) {
  const getParam = ctx.store.getParam;
  const statusBars = Object.values(STATUS_STATES).map(
    (m) =>
      `<div class="w-[480px] h-status grid [grid-template-areas:'status']">${renderStatusBar({ machine: m, getParam, session: {}, orientation: 'portrait' })}</div>`,
  );
  // landscape rails: the wrapper carries data-orientation, so the landscape CSS applies to it alone
  const rails = (o, area, html) =>
    `<div data-orientation="${o}" class="w-bar h-[480px] grid [grid-template-areas:'${area}']">${html}</div>`;
  const railRow = (items) => `<div class="flex flex-wrap gap-4">${items.join('')}</div>`;
  for (const o of ['landscape-lh', 'landscape-rh'])
    statusBars.push(
      railRow(
        Object.values(STATUS_STATES).map((m) =>
          rails(
            o,
            'status',
            renderStatusBar({ machine: m, getParam, session: {}, orientation: o }),
          ),
        ),
      ),
    );
  // what the bar can show besides the state (portrait): USB drive, recording, elevated access
  const usb = { ...STATUS_STATES.ready, usb: true };
  const recording = (id) => (id === 900 ? true : getParam(id));
  const elevated = { level: 4, elevatedUntil: new Date(2026, 0, 1, 10, 25).getTime() };
  for (const o of [
    ...Object.keys(STATUS_STATES).map((k) => ({ machine: { ...STATUS_STATES[k], usb: true } })),
    { machine: STATUS_STATES.ready, getParam: recording },
    { machine: STATUS_STATES.ready, session: elevated },
    { machine: usb, getParam: recording },
    { machine: usb, session: elevated },
    { machine: STATUS_STATES.ready, getParam: recording, session: elevated },
    { machine: usb, getParam: recording, session: elevated },
  ])
    statusBars.push(
      `<div class="w-[480px] h-status grid [grid-template-areas:'status']">${renderStatusBar({ getParam, session: {}, orientation: 'portrait', ...o })}</div>`,
    );
  const navBars = [];
  for (const level of [0, 1, 2, 3, 4])
    for (const line of Object.keys(LINE_MACHINE))
      navBars.push(
        `<div class="w-[480px] h-bar grid [grid-template-areas:'nav'] mt-5">${renderNavBar({ level, userName: USER_BY_LEVEL[level], canBack: true, machine: LINE_MACHINE[line], orientation: 'portrait' })}</div>`,
      );
  for (const o of ['landscape-lh', 'landscape-rh'])
    navBars.push(
      railRow(
        [0, 1, 2, 3, 4].flatMap((level) =>
          Object.keys(LINE_MACHINE).map((line) =>
            rails(
              o,
              'nav',
              renderNavBar({
                level,
                userName: USER_BY_LEVEL[level],
                canBack: true,
                machine: LINE_MACHINE[line],
                orientation: o,
              }),
            ),
          ),
        ),
      ),
    );
  const quickParam = ctx.param(Number(getParam(614)) || 122);
  const quickCards = [
    `<div class="w-[218px] grid">${renderQuickCard(ctx, quickParam, { landscape: false })}</div>`,
    `<div class="w-[218px] grid">${renderQuickEmpty(ctx, { landscape: false })}</div>`,
    // landscape home (DT-11): one wide row per card; row-tight while the error banner shows
    `<div data-orientation="landscape-lh" class="w-[368px] grid">${renderQuickCard(ctx, quickParam, { landscape: true })}</div>`,
    `<div data-orientation="landscape-lh" class="w-[368px] grid">${renderQuickCard(ctx, quickParam, { landscape: true, tight: true })}</div>`,
  ];
  // TitleBar · Back × Subtitle, plus one branch-marked variant per main-menu branch
  const titleBars = [
    { title: ctx.t('login.title') },
    { title: ctx.t('login.title'), subtitle: 's.operator · L1 Operator' },
    { title: menuTree.title ?? 'Main menu', back: false },
    ...menuTree.children.map((m) => ({ title: m.title, branch: m.branch })),
    ...['production', 'service', 'settings'].map((branch) => ({ title: 'Select Format', subtitle: '5 formats', branch })),
    { title: 'Firmware update', back: false, branch: 'service' },
  ].map((p) => `<div class="w-[480px] grid">${renderTitleBar(p)}</div>`);
  const toasts = [
    renderToast({ text: ctx.t('toast.saved'), kind: 'ok' }),
    renderToast({ text: ctx.t('toast.needsLevel', { n: 3 }), kind: 'reject' }),
  ].map((h) => `<div class="flex">${h}</div>`);
  const body = (text) => `<p>${esc(text)}</p>`;
  const modals = [
    { kind: 'info', body: body('Format Bottle 330 ml loaded.') },
    {
      kind: 'error',
      title: 'E-207',
      body: body('Missing label at the dispensing edge. Check the label roll and the sensor.'),
    },
    {
      kind: 'confirm',
      title: ctx.t('home.start'),
      body: body('Start the machine? Labels are dispensed as soon as the start sensor triggers.'),
      okLabel: ctx.t('action.confirm'),
    },
    {
      kind: 'confirm',
      destructive: true,
      title: ctx.t('action.overwrite'),
      body: body('Bottle 330 ml will be overwritten with the live values. 12 parameters differ.'),
      okLabel: ctx.t('action.overwrite'),
    },
    {
      kind: 'help',
      title: 'Fixed Speed',
      body: body(
        'Dispensing speed used when Speed Selection is set to Fixed. The help text is shown in full; longer texts scroll.',
      ),
    },
    // the modal root is a full-screen overlay (absolute, inset 0): in flow here, or the five samples cover the sheet
  ].map((m) => `<div class="w-[440px] grid [&>.modal]:static [&>.modal]:p-0 [&>.modal]:bg-transparent">${renderModal(m)}</div>`);
  const sheets = [
    // the sheet root is an overlay anchored to its nearest positioned box: keep it inside the sample
    `<div class="relative w-[480px] h-[240px] overflow-hidden">${renderSheet({ title: 'Fixed Speed', body: '<div class="text-muted text-body-sm py-6 text-center">editor content</div>' })}</div>`,
    // editors open as a page (DT-28, DT-33): the panel under the page's own title bar
    `<div class="relative w-[480px] h-[320px]">${renderSheet({ page: true, title: 'Fixed Speed', body: '<div class="text-muted text-body-sm py-6 text-center">editor content</div>' })}</div>`,
  ];
  const startButtons = [
    [STATUS_STATES.ready, 0],
    [STATUS_STATES.ready, 1],
    [STATUS_STATES.run, 1],
    [STATUS_STATES.alarm, 0],
    [STATUS_STATES.alarm, 1],
    [STATUS_STATES.pause, 0],
    [STATUS_STATES.pause, 1],
    [STATUS_STATES.warning, 0],
    [STATUS_STATES.warning, 1],
    // `.home`: the soft light behind the running button belongs to the home screen
  ].map(([m, level]) => `<div class="home flex p-32">${renderStartButton(ctx, m, level)}</div>`);
  const pills = Object.values(STATUS_STATES).map(
    (m) => `<div class="flex">${renderStatePill(ctx, statusOf(m))}</div>`,
  );
  const sampleUser = (level, enabled) => ({
    id: `sample-${level}`,
    name: USER_BY_LEVEL[level],
    level,
    enabled,
  });
  const profileRows = [];
  for (const level of [1, 2, 3, 4])
    for (const enabled of [true, false])
      profileRows.push(
        `<div class="w-[448px] grid">${renderProfileRow(ctx, sampleUser(level, enabled))}</div>`,
      );
  // ListRow · Kind × State × Icon × Divider (P3-01): the combinations the screens use
  const card = (h) =>
    `<div class="w-[448px] grid"><div class="card-border"><div class="py-1">${h}</div></div></div>`;
  const fmt = { title: 'Standard 100x50', meta: '12.09.26 · L3' };
  const file = { title: 'XLS22x_v1.01.fw', meta: '18.4 MB · 21.09.26', icon: 'file' };
  const listRows = [
    renderListRow({
      kind: 'value',
      title: ctx.t('user.level'),
      valueHtml: `<span class="text-level-1">${esc(`L1 · ${ctx.t('level.1')}`)}</span>`,
    }),
    renderListRow({
      kind: 'value',
      title: ctx.t('user.autoLogoff'),
      value: ctx.t('user.minutes', { n: 5 }),
      last: true,
    }),
    renderListRow({
      kind: 'nav',
      title: 'archive',
      meta: ctx.t('files.folder'),
      icon: 'files',
    }),
    renderListRow({
      kind: 'nav',
      title: 'archive',
      meta: ctx.t('files.folder'),
      icon: 'files',
      state: 'disabled',
    }),
    renderListRow({ kind: 'nav', title: ctx.t('user.manage'), meta: 'L3' }),
    renderListRow({ kind: 'select', ...fmt }),
    renderListRow({ kind: 'select', ...fmt, state: 'selected' }),
    renderListRow({ kind: 'select', ...fmt, state: 'disabled' }),
    renderListRow({ kind: 'select', ...file }),
    renderListRow({ kind: 'select', ...file, state: 'selected' }),
    renderListRow({ kind: 'select', ...file, state: 'disabled' }),
    ...LIST_ROW_EXTRA.map((r) => renderListRow({ title: 'Standard 100x50', meta: '12.09.26 · L3', ...r })),
  ].map(card);
  const listEnd = [`<div class="w-[448px] grid">${renderListEnd()}</div>`];
  const io = (o) =>
    card(
      renderTableRow({
        pin: o.kind === 'input' ? 'IN 1' : 'OUT 1',
        label: o.kind === 'input' ? 'Start sensor' : 'Printer start',
        canForce: true,
        ...o,
      }),
    );
  const tableRows = [
    card(renderTableHeader()),
    io({ kind: 'input', high: true }),
    io({ kind: 'input', high: false }),
    io({ kind: 'output', high: true }),
    io({ kind: 'output', high: false }),
    io({ kind: 'output', high: true, forced: true }),
    io({ kind: 'output', high: false, forced: true }),
  ];
  const progressViews = [
    renderProgressResult({
      state: 'running',
      title: 'Installing firmware',
      phase: 'Writing image · step 2 of 4',
      value: 0.42,
      warning: 'Do not remove the USB drive or switch off the machine.',
    }),
    renderProgressResult({
      state: 'success',
      title: 'Firmware installed',
      message: 'Version 1.01 is installed. Restart the machine to use it.',
      actions: [{ label: 'Restart machine', action: 'noop', tone: 'primary' }],
    }),
    renderProgressResult({
      state: 'failure',
      title: 'Update failed',
      message: 'The image was rejected: its signature is not valid.',
      steps: [
        'Copy the firmware file again from the PID download area.',
        'Try the update again. Version 1.00 is still installed.',
      ],
      actions: [
        { label: ctx.t('action.close'), action: 'noop' },
        { label: ctx.t('action.retry'), action: 'noop', tone: 'primary' },
      ],
    }),
  ].map((h) => `<div class="w-[448px] grid">${h}</div>`);
  const placeholders = [
    renderPlaceholder({
      kind: 'empty',
      icon: 'recipe',
      title: 'No format stored yet',
      text: 'Save the current settings as a format to see it here.',
    }),
    renderPlaceholder({ kind: 'loading' }),
    renderPlaceholder({
      kind: 'error',
      text: 'The format list could not be read from the internal storage.',
    }),
  ].map((h) => `<div class="w-[448px] grid">${h}</div>`);
  const pathBars = [`<div class="w-[448px] grid">${renderPathBar(['USB', 'firmware'])}</div>`];
  const buttons = [
    renderButton({ label: ctx.t('user.logout'), action: 'noop', icon: 'lock' }),
    renderButton({ label: ctx.t('home.ackWarnings'), action: 'noop' }),
    renderButton({ label: ctx.t('home.start'), action: 'noop', tone: 'primary' }),
    renderButton({ label: ctx.t('picker.set'), action: 'noop', tone: 'primary', icon: 'check', iconStroke: 3 }),
    renderButton({ label: ctx.t('wizard.next'), action: 'noop', tone: 'primary', icon: 'chevron', iconStroke: 2, iconEnd: true }),
    renderButton({ label: ctx.t('home.resetAlarm'), action: 'noop', tone: 'danger' }),
    renderButton({ label: ctx.t('home.resetAlarm'), action: 'noop', tone: 'danger', icon: 'alarm' }),
  ].map((h) => `<div class="w-[448px] grid">${h}</div>`);
  const keys = [
    renderKey('q'),
    renderKey('123'),
    renderKey('⌫'),
    renderKey('␣'),
    renderKey('↵', { enterIcon: 'check' }),
    renderKey('↵'),
  ].map((h) => `<div class="w-9 h-[52px] grid">${h}</div>`);
  const numpadKeys = [
    renderNumpadKey('7', 'bg-key text-title t-param'),
    renderNumpadKey('C', 'bg-surface-2 text-body-sm'),
    renderNumpadKey('⌫', 'bg-surface-2', icon('back', { size: 24 })),
    renderNumpadKey('↵', 'bg-brand-deep text-on-brand-deep', icon('check', { size: 32, stroke: 3 })),
  ].map((h) => `<div class="w-[110px] h-[60px] grid">${h}</div>`);
  const progress = [
    renderProgressBar({ value: 0.45 }),
    renderProgressBar({ value: 0.6, tone: 'error' }),
  ].map((h) => `<div class="w-[320px] grid">${h}</div>`);
  const menuTiles = [
    { ...tileFor(ctx, ctx.node('speed')), disabled: false },
    { ...tileFor(ctx, ctx.node('buscard')), disabled: true, subtitle: ctx.t('menu.optionMissing') },
    { ...tileFor(ctx, ctx.node('ref-mio')), disabled: false },
    { ...tileFor(ctx, ctx.node('ref-mio')), disabled: true, subtitle: ctx.t('menu.optionMissing') },
  ].map((tile) => `<div class="w-[218px] grid">${renderMenuTile(tile)}</div>`);
  const pagers = [0, 1, 2].map(
    (page) => `<div class="w-[448px] grid">${renderPager({ page, pages: 3 })}</div>`,
  );
  const row = (over) => ({
    pid: 122,
    label: ctx.t('tr10'),
    value: '30 m/min',
    ...over,
  });
  // every State × Indent × Changed with the help mark, plus one row without it (screens use Help=yes)
  const paramRows = [];
  for (const state of ['default', 'locked', 'readonly', 'action'])
    for (const indent of [0, 1, 2])
      for (const changed of [false, true])
        paramRows.push(
          row({
            indent,
            changed,
            help: true,
            locked: state === 'locked',
            needLevel: state === 'locked' ? 2 : null,
            readOnly: state === 'readonly',
            live: state === 'readonly',
            action: state === 'action',
            value: state === 'action' ? '' : changed ? '45 m/min' : '30 m/min',
          }),
        );
  paramRows.push(row({ help: false }));
  const paramRowHtml = paramRows.map(
    (r) => `<div class="w-[448px] grid">${renderParamRow({ ...r, last: true })}</div>`,
  );
  // the card face (Favourites, User modified): the screen above the name
  for (const o of PARAM_CARDS)
    paramRowHtml.push(
      `<div class="w-[448px] grid"><div class="card-border"><div>${renderParamRow({ ...row({ help: true, context: { label: 'Speed', branch: 'settings' }, ...o }), last: true })}</div></div></div>`,
    );
  const groupHeaders = [`<div class="w-[448px] grid">${renderGroupHeader('Information')}</div>`];
  const optionRows = [
    renderOptionRow({
      id: 119,
      label: ctx.t(ctx.option(119).labelKey),
      selected: true,
      last: true,
    }),
    renderOptionRow({
      id: 120,
      label: ctx.t(ctx.option(120).labelKey),
      selected: false,
      last: true,
    }),
  ].map((h) => `<div class="w-[448px] grid">${h}</div>`);
  const sliderParam = ctx.param(122);
  const sliders = [30, 1, 60].map(
    (v) => `<div class="w-[448px] grid">${renderSlider(sliderParam, v)}</div>`,
  );
  const timeParam = ctx.param(700);
  const dateParam = ctx.param(701);
  const pickers = [
    [timeParam, { h: 16, m: 20 }],
    [dateParam, { d: 1, m: 1, y: 2027 }],
    [dateParam, { d: 31, m: 2, y: 2027 }],
  ].map(
    ([p, v]) =>
      `<div class="w-[448px] grid">${renderDateTimePicker(p, v, { error: pickerError(p, v) })}</div>`,
  );
  const numParam = ctx.param(117);
  const inputs = [
    renderNumericField(numParam, { entry: '', current: 250 }),
    renderNumericField(numParam, { entry: '250' }),
    renderNumericField(numParam, { entry: '3000', error: numericErrorText(numParam, 'max') }),
    renderTextField({ value: '', placeholder: 'Jakobs XLS 224', max: 32 }),
    renderTextField({ value: 'Jakobs XLS 224', max: 32 }),
    renderTextField({ value: '192.168.0.', max: 15, error: ctx.t('edit.invalidIp') }),
    renderPasswordField({ value: ' ' }),
    renderPasswordField({ value: '••••' }),
    renderPasswordField({ value: ' ', error: ctx.t('login.wrong') }),
    renderCommentField(ctx, { comment: '' }),
    renderCommentField(ctx, { comment: 'Roller replaced' }),
  ].map((h) => `<div class="w-[448px] grid">${h}</div>`);
  const switches = [
    { on: true },
    { on: false },
    { on: true, disabled: true },
    { on: false, disabled: true },
    { on: true, teal: true },
    { on: true, disabled: true, teal: true },
  ].map((o) => `<div class="flex">${renderSwitch(o)}</div>`);
  const pwRules = [
    renderPasswordRules({ ok: true, rules: [{ key: 'length', ok: true, n: 8 }] }),
    renderPasswordRules({ ok: false, rules: [{ key: 'length', ok: false, n: 8 }] }),
    renderPasswordRules({ ok: false, rules: [{ key: 'length', ok: false, n: 8 }] }, { strict: true }),
  ];
  ctx.shell.setScreen({
    title: 'Components',
    back: true,
    bars: true,
    html: `
      <div class="scroll-y flex-1 p-4 flex flex-col gap-8" data-components>
        ${section('StatusBar · State', statusBars)}
        ${section('NavBar · Level × Line', navBars)}
        ${section('QuicklinkCard · State', quickCards)}
        ${section('TitleBar · Back × Subtitle × Branch', titleBars)}
        ${section('Toast · Kind', toasts)}
        ${section('Modal · Kind × Destructive', modals)}
        ${section('Sheet', sheets)}
        ${section('StartButton · Machine × Locked', startButtons)}
        ${section('StatePill · State', pills)}
        ${section('ProfileRow · Level × Enabled', profileRows)}
        ${section('ListRow · Kind × State × Icon × Divider', listRows)}
        ${section('ListEnd', listEnd)}
        ${section('TableHeader · TableRow · Kind × Value × Forced', tableRows)}
        ${section('ProgressResult · State', progressViews)}
        ${section('Placeholder · Kind', placeholders)}
        ${section('PathBar', pathBars)}
        ${section('Button · Tone × Icon', buttons)}
        ${section('Key · Kind × Content', keys)}
        ${section('NumpadKey · Kind × Content', numpadKeys)}
        ${section('ProgressBar · Tone', progress)}
        ${section('MenuTile · State × Link', menuTiles)}
        ${section('Pager · Position', pagers)}
        ${section('ParamRow · State × Indent × Changed', paramRowHtml)}
        ${section('GroupHeader', groupHeaders)}
        ${section('OptionRow · Selected', optionRows)}
        ${section('Slider · State', sliders)}
        ${section('DateTimePicker · Kind × State', pickers)}
        ${section('Input · Kind × State', inputs)}
        ${section('Switch · On × Enabled', switches)}
        ${section('PasswordRule · State', pwRules)}
      </div>`,
  });
}
