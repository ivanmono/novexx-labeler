import { test, expect } from '@playwright/test';
import { open } from './helpers.js';

// DT-89: the light around the start button turns only while the machine runs, and stops in place
const state = (page, s) => page.evaluate((v) => window.__hmi.set('state', v), s);
const lights = (page) =>
  page.evaluate(() =>
    ['.start-orbit', '.start-spill'].map((q) => {
      const a = document
        .querySelector(q)
        .getAnimations()
        .find((x) => x.animationName === 'start-orbit');
      return a && { at: Math.round(a.currentTime), state: a.playState };
    }),
  );

test('the light circles while running, stops where it is on pause and goes on from there', async ({
  page,
}) => {
  await open(page, 'home', { level: 2 });
  await state(page, 'run');
  await expect(page.locator('.start-stage')).toHaveAttribute('data-light', 'run');
  await expect.poll(async () => (await lights(page))[0].at).toBeGreaterThan(300);
  const [orbit, spill] = await lights(page);
  expect(orbit.state).toBe('running');
  expect(spill.at).toBe(orbit.at); // inner and outer light in step

  await state(page, 'pause');
  await expect(page.locator('.start-stage')).toHaveAttribute('data-light', 'pause');
  const [stopped] = await lights(page);
  expect(stopped.state).toBe('paused');
  expect(stopped.at).toBeGreaterThanOrEqual(orbit.at); // not back at the start
  await page.waitForTimeout(150);
  expect((await lights(page))[0].at).toBe(stopped.at);

  await state(page, 'run');
  await expect.poll(async () => (await lights(page))[0].at).toBeGreaterThan(stopped.at);
});

test('running: only the light moves, in 30 steps per second (DT-103)', async ({ page }) => {
  await open(page, 'home', { level: 2 });
  await state(page, 'run');
  await expect(page.locator('.start-stage')).toHaveAttribute('data-light', 'run');
  const moving = await page.evaluate(() =>
    document
      .querySelector('.hmi')
      .getAnimations({ subtree: true })
      .filter((a) => a.animationName && a.playState === 'running')
      .map(
        (a) => `${a.animationName} ${getComputedStyle(a.effect.target).animationTimingFunction}`,
      ),
  );
  expect(moving).toEqual(['start-orbit steps(120)', 'start-orbit steps(120)']);
});

test('warning and alarm: no circling light, the ring pulses with the glow', async ({ page }) => {
  await open(page, 'home', { level: 2 });
  for (const [s, ms] of [
    ['warning', 1600],
    ['alarm', 800],
  ]) {
    await state(page, s);
    await expect(page.locator('.start-stage')).toHaveAttribute('data-light', s);
    await expect(page.locator('.start-orbit')).toHaveCSS('opacity', '0');
    const pulses = await page.evaluate(() => {
      const of = (n) => ({ ms: n.effect.getTiming().duration, at: n.currentTime });
      const all = document.querySelector('.start-stage').getAnimations({ subtree: true });
      return all.filter((a) => a.animationName === 'hmi-glow-pulse').map(of);
    });
    expect(pulses.map((p) => p.ms)).toEqual([ms, ms]);
    expect(Math.abs(pulses[0].at - pulses[1].at)).toBeLessThan(20);
  }
});

test('reduced motion: nothing on the home screen moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'home', { level: 2 });
  for (const s of ['run', 'alarm']) {
    await state(page, s);
    await expect(page.locator('.start-stage')).toHaveAttribute('data-light', s);
    const running = await page.evaluate(() =>
      document
        .querySelector('.hmi')
        .getAnimations({ subtree: true })
        .filter((a) => a.animationName)
        .map((a) => a.animationName),
    );
    expect(running).toEqual([]);
  }
});
