import { test, expect } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { open } from './helpers.js';

/**
 * Performance budget (P4-06). Run with `npm run test:perf`, never with the normal e2e run.
 * The CPU throttle slows the page's main thread only, not the compositor or the drawing. `cpuPct` is
 * therefore the processor time of all browser processes (100 = one core), measured without the
 * throttle, which itself keeps a core busy. It shows what a board without GPU pays for motion.
 */
const RUNS = Number(process.env.PERF_RUNS ?? 3);
const THROTTLE = Number(process.env.PERF_THROTTLE ?? 4);
const LABEL = process.env.PERF_LABEL ?? 'latest';
const SOAK = Number(process.env.PERF_SOAK ?? 0);
const STRICT = process.env.PERF_STRICT === '1';
const DIST = process.env.PERF_DIST ?? 'dist';
const DIR = 'test-results/perf';

const BUDGET = { homeMs: 2000, tapMs: 100, screenMs: 300, fpsMin: 28 /* 30 by design, DT-103 */, idleTaskMs: 50, writesPerMin: 2, scriptGzipKb: 120 };

const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const round = (n, d = 1) => Number(n.toFixed(d));

function record(project, key, value) {
  mkdirSync(DIR, { recursive: true });
  const file = `${DIR}/${LABEL}.json`;
  const all = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  all.at = new Date().toISOString();
  all.settings = { runs: RUNS, throttle: THROTTLE };
  (all[project] ??= {})[key] = value;
  writeFileSync(file, JSON.stringify(all, null, 2));
  console.log(`[perf] ${project} · ${key}: ${JSON.stringify(value)}`);
}
const budget = (ok, message) => STRICT && expect.soft(ok, message).toBe(true);

async function prepare(page) {
  await page.addInitScript(() => {
    window.__writes = 0;
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (...a) {
      window.__writes++;
      return set.apply(this, a);
    };
    const seen = () => {
      if (document.querySelector('[data-home]')) requestAnimationFrame(() => setTimeout(() => (window.__homeAt = performance.now())));
      else requestAnimationFrame(seen);
    };
    requestAnimationFrame(seen);
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  return cdp;
}

const metrics = async (cdp) =>
  Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
const cpuTime = async (b) =>
  (await b.send('SystemInfo.getProcessInfo')).processInfo.reduce((s, p) => s + p.cpuTime, 0);

/** Frames that reached the screen, per second, from a browser trace (requestAnimationFrame does not see CSS animations). */
async function fps(browser, page, ms) {
  await browser.startTracing(page, { categories: ['disabled-by-default-devtools.timeline.frame', 'devtools.timeline.frame'] });
  await page.waitForTimeout(ms);
  const { traceEvents } = JSON.parse((await browser.stopTracing()).toString());
  const at = traceEvents.filter((e) => e.name === 'DrawFrame').map((e) => e.ts).sort((a, b) => a - b);
  return at.length < 2 ? 0 : (at.length - 1) / ((at.at(-1) - at[0]) / 1e6);
}

test('bundle size', () => {
  test.skip(test.info().project.name !== 'portrait');
  const files = readdirSync(`${DIST}/assets`);
  const html = readFileSync(`${DIST}/index.html`, 'utf8');
  const kb = (list) => round(list.reduce((s, f) => s + gzipSync(readFileSync(`${DIST}/assets/${f}`)).length, 0) / 1024);
  const js = files.filter((f) => f.endsWith('.js'));
  const value = {
    firstScriptGzipKb: kb(js.filter((f) => html.includes(f))),
    allScriptsGzipKb: kb(js),
    cssGzipKb: kb(files.filter((f) => f.endsWith('.css'))),
    sourceMaps: files.filter((f) => f.endsWith('.map')).length,
  };
  record('build', 'size', value);
  budget(value.firstScriptGzipKb < BUDGET.scriptGzipKb, 'script size');
});

test('first load', async ({ browser }, info) => {
  const home = [];
  const fcp = [];
  for (let i = 0; i < RUNS; i++) {
    const context = await browser.newContext(info.project.use);
    const page = await context.newPage();
    await prepare(page);
    await page.goto('/?nosplash#/home');
    await page.waitForFunction(() => window.__homeAt);
    home.push(await page.evaluate(() => window.__homeAt));
    fcp.push(await page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0));
    await context.close();
  }
  const value = { homeMs: round(median(home), 0), firstPaintMs: round(median(fcp), 0) };
  record(info.project.name, 'load', value);
  budget(value.homeMs < BUDGET.homeMs, 'home usable');
});

const SCENES = [
  ['home ready', 'home', null],
  ['home running', 'home', 'run'],
  ['home alarm', 'home', 'alarm'],
  ['list running', 'screen/speed', 'run'],
  ['io test running', 'screen/iotest', 'run'],
];
for (const [name, route, state] of SCENES) {
  test(`steady: ${name}`, async ({ page, browser }, info) => {
    test.skip(info.project.name === 'landscape', 'portrait covers it; motion is the same');
    const cdp = await prepare(page);
    const root = await browser.newBrowserCDPSession();
    await open(page, route, { level: 3, state });
    await page.waitForTimeout(1500); // first saves and transitions are over
    const w0 = await page.evaluate(() => window.__writes);
    const start = Date.now();
    // main thread, throttled: one machine tick per window
    const runs = [];
    for (let i = 0; i < RUNS; i++) {
      const a = await metrics(cdp);
      await page.waitForTimeout(1000);
      const b = await metrics(cdp);
      const per = (k) => ((b[k] - a[k]) / (b.Timestamp - a.Timestamp)) * 1000;
      runs.push({
        taskMs: per('TaskDuration'),
        scriptMs: per('ScriptDuration'),
        layoutMs: per('LayoutDuration') + per('RecalcStyleDuration'),
      });
    }
    // all processes, unthrottled
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.waitForTimeout(200);
    const [c0, t0] = [await cpuTime(root), Date.now()];
    await page.waitForTimeout(3000);
    const cpuPct = ((await cpuTime(root)) - c0) / ((Date.now() - t0) / 1000) * 100;
    const writes = ((await page.evaluate(() => window.__writes)) - w0) / ((Date.now() - start) / 60_000);
    const value = Object.fromEntries(Object.keys(runs[0]).map((k) => [k, round(median(runs.map((r) => r[k])))]));
    Object.assign(value, { cpuPct: round(cpuPct), writesPerMin: round(writes), fps: round(await fps(browser, page, 1500)) });
    record(info.project.name, name, value);
    if (state == null) budget(value.taskMs < BUDGET.idleTaskMs, 'main-thread work');
    if (name === 'home running') budget(value.fps >= BUDGET.fpsMin, 'frame rate');
  });
}

/** Time from starting `act` until the frame showing its result has been handed over for drawing. */
const timed = (page, act, arg) =>
  page.evaluate(
    async ([src, a]) => {
      const t0 = performance.now();
      new Function('arg', src)(a);
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
      return performance.now() - t0;
    },
    [act, arg],
  );

test('screen changes and taps', async ({ page }, info) => {
  await prepare(page);
  await open(page, 'home', { level: 3, state: 'run' });
  await page.waitForTimeout(1500);
  const screens = {};
  for (const route of ['screen/root', 'screen/settings', 'screen/speed', 'screen/label', 'screen/selectformat', 'screen/iotest', 'screen/errorhistory', 'screen/usermanage', 'screen/search', 'home']) {
    const t = [];
    for (let i = 0; i < RUNS; i++) {
      await page.evaluate((r) => window.__hmi.go(r), route === 'screen/root' ? 'screen/service' : 'screen/root');
      await page.waitForTimeout(60);
      t.push(await timed(page, 'window.__hmi.go(arg)', route));
      await page.waitForTimeout(60);
    }
    screens[route] = round(median(t), 0);
  }
  const worstScreen = Math.max(...Object.values(screens));
  record(info.project.name, 'screens', { ...screens, worst: worstScreen });

  const click = 'document.querySelector(arg).click()';
  const keys = [];
  await page.evaluate(() => window.__hmi.go('screen/search'));
  await page.waitForTimeout(300);
  for (let i = 0; i < RUNS; i++) {
    for (const k of ['e', 'n', '⌫', '⌫']) {
      keys.push(await timed(page, click, `[data-keys] [data-key="${k}"]`));
      await page.waitForTimeout(80);
    }
  }
  const pause = [];
  await page.evaluate(() => window.__hmi.go('home'));
  await page.waitForTimeout(300);
  for (let i = 0; i < RUNS; i++) {
    pause.push(await timed(page, click, '[data-action="toggle"]')); // running → pause
    await page.waitForTimeout(60);
    await page.evaluate(() => window.__hmi.set('state', 'run'));
    await page.waitForTimeout(60);
  }
  const value = { searchKeyMedian: round(median(keys), 0), searchKeyWorst: round(Math.max(...keys), 0), pauseMedian: round(median(pause), 0) };
  record(info.project.name, 'taps', value);
  budget(worstScreen < BUDGET.screenMs, 'screen change');
  budget(value.searchKeyMedian < BUDGET.tapMs && value.pauseMedian < BUDGET.tapMs, 'tap');
});

test('soak: memory and storage writes', async ({ page }, info) => {
  test.skip(!SOAK || info.project.name !== 'portrait', 'set PERF_SOAK=<minutes>');
  test.setTimeout((SOAK + 3) * 60_000);
  const cdp = await prepare(page);
  await open(page, 'home', { level: 3, state: 'run' });
  await page.waitForTimeout(3000);
  const samples = [];
  const w0 = await page.evaluate(() => window.__writes);
  for (let i = 0; i <= SOAK; i++) {
    if (i) await page.waitForTimeout(60_000);
    await cdp.send('HeapProfiler.collectGarbage');
    const m = await metrics(cdp);
    samples.push({ min: i, heapKb: Math.round(m.JSHeapUsedSize / 1024), nodes: m.Nodes, listeners: m.JSEventListeners });
  }
  const writes = (await page.evaluate(() => window.__writes)) - w0;
  const snapshotKb = await page.evaluate(() => Math.round(localStorage.getItem('novexx-hmi').length / 1024));
  record('portrait', 'soak', { minutes: SOAK, writesPerMin: round(writes / SOAK), snapshotKb, samples });
  budget(writes / SOAK <= BUDGET.writesPerMin, 'storage writes');
});
