import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createStore } from '../../src/core/store.js';
import { createSimulator } from '../../src/core/simulator.js';

// the test environment has no localStorage; persist.js looks for it when it is loaded
const data = new Map();
const localStorage = {
  getItem: (k) => data.get(k) ?? null,
  setItem: (k, v) => void data.set(k, String(v)),
  removeItem: (k) => void data.delete(k),
};
vi.stubGlobal('localStorage', localStorage);
const { autoSave, loadSnapshot, factoryReset } = await import('../../src/core/persist.js');

// P4-06: what a user changes is saved at once, the running machine's counters only now and then
describe('auto-save', () => {
  let store;
  let stop;
  beforeEach(() => {
    vi.useFakeTimers();
    data.clear();
    store = createStore({ params: { 122: 30, 709: 0 }, favourites: [] });
    stop = autoSave(store);
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  it('saves a user change after 300 ms', () => {
    store.setParam(122, 35, { source: 'ui' });
    vi.advanceTimersByTime(299);
    expect(loadSnapshot()).toBeNull();
    vi.advanceTimersByTime(1);
    expect(loadSnapshot().params['122']).toBe(35);
  });

  it('saves the other slices after 300 ms too', () => {
    store.replace('favourites', [122]);
    vi.advanceTimersByTime(300);
    expect(loadSnapshot().favourites).toEqual([122]);
  });

  it('a running machine is saved at most twice a minute', () => {
    const sim = createSimulator(store, { machine: {}, now: () => Date.now() });
    sim.skipBoot();
    sim.command('Run');
    const write = vi.spyOn(localStorage, 'setItem');
    sim.start();
    vi.advanceTimersByTime(60_000);
    sim.stop();
    expect(store.getParam(709)).toBeGreaterThan(0);
    expect(write.mock.calls.length).toBeGreaterThan(0);
    expect(write.mock.calls.length).toBeLessThanOrEqual(2);
    write.mockRestore();
  });

  it('a user change also saves the counters that were waiting', () => {
    store.setParam(709, 7, { source: 'live' });
    store.setParam(122, 40);
    vi.advanceTimersByTime(300);
    expect(loadSnapshot().params).toEqual({ 122: 40, 709: 7 });
  });

  it('leaving the page saves what is still waiting', () => {
    store.setParam(709, 5, { source: 'live' });
    expect(loadSnapshot()).toBeNull();
    window.dispatchEvent(new Event('pagehide'));
    expect(loadSnapshot().params['709']).toBe(5);
  });

  it('a factory reset stays empty when the page is left', () => {
    store.setParam(122, 50);
    vi.advanceTimersByTime(300);
    store.setParam(709, 5, { source: 'live' });
    factoryReset();
    store.setParam(709, 6, { source: 'live' });
    window.dispatchEvent(new Event('pagehide'));
    expect(loadSnapshot()).toBeNull();
  });
});
