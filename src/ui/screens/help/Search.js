/**
 * Search (docx §8.12, §6.2, plan P3-20): reach a parameter without walking the menu tree.
 *
 *   - Search field first; tapping it unfolds the alphabetical keyboard (its 123 layout gives the
 *     digits for IDs), the check key folds it away. Results from the second character, live.
 *   - Rows: name, ParamID, the menu path of the screen it lives on, the current value. Only what
 *     the level may read and what is currently shown (core/search.js).
 *   - States: before typing, one character, no match, too many (first 30 and "type more").
 *   - A result opens the screen that holds the parameter, scrolled to the row, which flashes once
 *     (not a detached editor). Back returns here with the same query and position.
 */
import { renderTextField } from '../../components/AlphaKeyboard.js';
import { mountKeyboard } from '../../components/Keyboard.js';
import { renderPlaceholder } from '../../components/Placeholder.js';
import { renderListEnd, mountScrollHint } from '../../components/ListRow.js';
import { icon } from '../../components/Icon.js';
import { canReadParam } from '../../../core/access.js';
import { parseCondition, evalCondition } from '../../../core/conditions.js';
import { tIn } from '../../../core/i18n.js';
import { searchParams, SEARCH_MIN, SEARCH_LIMIT } from '../../../core/search.js';
import { formatParamValue, paramLabel } from '../../format.js';
import { esc, cx, onAction } from '../../html.js';

// kept while the app runs, so Back from a result shows the same search
const last = { query: '', scroll: 0 };

export function render(ctx, info) {
  const node = ctx.node(info.arg);
  let query = last.query;
  let keyboard = !query; // a fresh search starts with the keyboard open
  let kb = null;

  const pathOf = (screenId) => {
    const out = [];
    for (let n = ctx.node(screenId); n && n.id !== 'root'; n = n.parent ? ctx.node(n.parent) : null) out.unshift(ctx.t(`screen.${n.id}`));
    return out.join(' › ');
  };
  const run = () =>
    searchParams(ctx.data.params, query, {
      canRead: (p) => canReadParam(p, ctx.level),
      visible: (p) => !p.cond || evalCondition(parseCondition(p.cond), ctx.store.getParam),
      // the shown label (TextResID key) and the generated name, in both languages: many TextResIDs
      // have no German text yet, the generated names do
      labels: (p) => [...new Set([p.labelKey, `param.${p.id}`].flatMap((k) => [tIn('en', k), tIn('de', k)]))],
    });

  const row = ({ param: p }, last) => {
    const screen = p.screens[0];
    const home = ctx.node(screen);
    return `<button type="button" class="${cx('pressable w-full text-left flex items-center gap-3 px-4 py-2.5 min-h-touch-row', !last && 'border-b border-line-soft')}" data-action="open" data-pid="${p.id}" data-screen="${esc(screen)}">
        <span class="flex-1 min-w-0 flex flex-col gap-0.5">
          <span class="flex items-baseline gap-2 min-w-0"><span class="text-label font-semibold break-words min-w-0">${esc(paramLabel(ctx, p))}</span><span class="t-param text-caption text-faint shrink-0">${p.id}</span></span>
          <span class="text-label break-words text-branch-${esc(home?.branch ?? 'settings')}" data-path>${esc(pathOf(screen))}</span>
        </span>
        <span class="text-label font-semibold text-right shrink-0 max-w-[40%] break-words line-clamp-2" data-value>${esc(formatParamValue(ctx, p))}</span>
        ${icon('chevron', { size: 22, class: 'text-faint shrink-0' })}
      </button>`;
  };

  const listHtml = () => {
    const q = query.trim();
    if (!q)
      return renderPlaceholder({ kind: 'empty', icon: 'search', title: ctx.t('search.start'), text: ctx.t('search.startHint') });
    const r = run();
    if (r.tooShort) return `<p class="t-caption text-muted px-1 py-3" data-search-count>${esc(ctx.t('search.minChars', { n: SEARCH_MIN }))}</p>`;
    if (!r.total)
      return renderPlaceholder({ kind: 'empty', icon: 'search', title: ctx.t('search.noMatch', { q }), text: ctx.t('search.noMatchHint') });
    const head =
      r.total > SEARCH_LIMIT
        ? `<p class="text-label text-status-warning-ink font-semibold px-1 pb-2" data-search-count data-too-many>${esc(ctx.t('search.tooMany', { n: SEARCH_LIMIT, total: r.total }))}</p>`
        : `<p class="t-caption text-muted px-1 pb-2" data-search-count>${esc(ctx.t(r.total === 1 ? 'search.one' : 'search.count', { n: r.total }))}</p>`;
    return `${head}<div class="card-border"><div class="py-1" data-results>${r.results.map((x, i) => row(x, i === r.results.length - 1)).join('')}</div></div>${renderListEnd()}`;
  };

  const view = () => `
      <div class="flex-1 min-h-0 flex flex-col" data-search>
        <div class="px-3 pt-3">
          <div class="pressable" data-action="type" role="search" data-search-field>${renderTextField({ value: query, placeholder: ctx.t('search.placeholder') })}</div>
          <div data-keys ${keyboard ? '' : 'hidden'}></div>
        </div>
        <div class="scroll-hint flex-1 min-h-0 mt-1">
          <div class="scroll-y h-full px-3 pb-4" data-scroll>${listHtml()}</div>
        </div>
      </div>`;

  ctx.shell.setScreen({
    title: ctx.t(`screen.${node.id}`),
    branch: node.branch,
    html: view(),
    mount(el) {
      let hint = () => {};
      const fieldText = () => {
        const f = el.querySelector('[data-entry]');
        f.textContent = query || ctx.t('search.placeholder');
        f.classList.toggle('text-faint/60', !query);
        f.classList.toggle('text-text', !!query);
      };
      const drawList = () => {
        const sc = el.querySelector('[data-scroll]');
        hint();
        sc.innerHTML = listHtml();
        sc.scrollTop = 0;
        hint = mountScrollHint(sc);
      };
      const openKeys = () => {
        const host = el.querySelector('[data-keys]');
        host.hidden = false;
        kb = mountKeyboard(host, {
          layout: 'lower',
          enterIcon: 'check',
          onInput: (k) => {
            if (query.length >= 40) return;
            query += k;
            last.query = query;
            fieldText();
            drawList();
          },
          onBackspace: () => {
            query = query.slice(0, -1);
            last.query = query;
            fieldText();
            drawList();
          },
          onEnter: () => {
            keyboard = false;
            redraw();
          },
        });
      };
      const redraw = () => {
        kb?.dispose();
        kb = null;
        hint();
        el.innerHTML = view();
        fieldText();
        const sc = el.querySelector('[data-scroll]');
        hint = mountScrollHint(sc);
        if (keyboard) openKeys();
      };
      redraw();
      // back from a result: the same list at the same place
      if (!keyboard && last.scroll) el.querySelector('[data-scroll]').scrollTop = last.scroll;
      const offLevel = ctx.store.subscribe((s) => s.session.level, () => (keyboard ? drawList() : redraw()));
      const offAction = onAction(el, {
        type: () => {
          if (keyboard) return;
          keyboard = true;
          redraw();
        },
        open: (btn) => {
          last.scroll = el.querySelector('[data-scroll]')?.scrollTop ?? 0;
          ctx.highlight = Number(btn.dataset.pid);
          ctx.goScreen(btn.dataset.screen);
        },
      });
      return () => {
        kb?.dispose();
        hint();
        offLevel();
        offAction();
      };
    },
  });
}

/** Tests: start a fresh search. */
export function resetSearch() {
  last.query = '';
  last.scroll = 0;
}
