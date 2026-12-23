/**
 * Control check inside the page (P4-13): long content must not move, cover or push away what the
 * user taps. Complements `auditLayout` (layout.js), which looks at texts only.
 *
 *   const issues = await auditControls(page);   // [{ kind, text, path, … }]
 *
 * kinds
 * - bars:     status bar, main area and navigation bar no longer fill the display edge to edge, or the
 *             three navigation buttons are no longer equally large
 * - outside:  a control reaches past the display, or past the sides of its scroll area
 * - overlaps: two controls of the same layer lie on top of each other
 * - sideways: a scroll area that scrolls up and down can also be pushed sideways
 */
export async function auditControls(page) {
  return page.evaluate(() => {
    const out = [];
    const root = document.querySelector('.hmi');
    const W = innerWidth;
    const H = innerHeight;
    const scrolls = (n) => /auto|scroll/.test(getComputedStyle(n).overflowY);
    const name = (n) => [...n.attributes].filter((a) => /^data-(?!cmp|fit|hug)/.test(a.name)).map((a) => `${a.name}=${a.value}`.slice(0, 40)).join(' ') || n.className.toString().slice(0, 40);
    const text = (n) => n.textContent.trim().replace(/\s+/g, ' ').slice(0, 40);
    const round = (r) => [r.left, r.top, r.right, r.bottom].map(Math.round).join(', ');

    if (root.dataset.bars !== 'off') {
      const [status, main, nav] = ['.hmi__status', '.hmi__main', '.hmi__nav'].map((s) => root.querySelector(s).getBoundingClientRect());
      const area = [status, main, nav].reduce((a, r) => a + r.width * r.height, 0);
      for (const [n, r] of Object.entries({ status, main, nav }))
        if (r.left < -0.5 || r.top < -0.5 || r.right > W + 0.5 || r.bottom > H + 0.5) out.push({ kind: 'bars', text: n, path: n, rect: round(r) });
      if (Math.abs(area - W * H) > W + H) out.push({ kind: 'bars', text: 'gap or overlap', path: '.hmi' });
      const upright = nav.height > nav.width;
      const sizes = [...root.querySelectorAll('.hmi__nav > button')].map((b) => b.getBoundingClientRect()[upright ? 'height' : 'width']);
      if (Math.max(...sizes) - Math.min(...sizes) > 1) out.push({ kind: 'bars', text: `navigation buttons ${sizes.map(Math.round).join(' / ')}`, path: 'nav' });
    }

    const layer = (n) => n.closest('[data-standby], .modal, [data-error-overlay], [data-sheet]') ?? root;
    const controls = [];
    for (const b of root.querySelectorAll('button, [role="switch"]')) {
      const r = b.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || getComputedStyle(b).visibility === 'hidden') continue;
      let box = { left: 0, top: 0, right: W, bottom: H };
      let scroller = null;
      for (let n = b.parentElement; n && n !== root; n = n.parentElement)
        if (scrolls(n)) {
          scroller = n;
          box = n.getBoundingClientRect();
          break;
        }
      // (in portrait the navigation buttons are 88 px high in the 80 px bar: 8 px of touch area below the glass)
      const sides = r.left < box.left - 1 || r.right > box.right + 1;
      if (sides || (!scroller && !b.closest('nav') && (r.top < -1 || r.bottom > H + 1))) out.push({ kind: 'outside', text: text(b), path: name(b), rect: round(r) });
      // only the part that can be seen takes a tap
      const seen = { left: Math.max(r.left, box.left), top: Math.max(r.top, box.top), right: Math.min(r.right, box.right), bottom: Math.min(r.bottom, box.bottom) };
      if (seen.right - seen.left > 1 && seen.bottom - seen.top > 1) controls.push({ b, seen, layer: layer(b) });
    }
    for (let i = 0; i < controls.length; i++)
      for (let k = i + 1; k < controls.length; k++) {
        const [a, c] = [controls[i], controls[k]];
        if (a.layer !== c.layer || a.b.contains(c.b) || c.b.contains(a.b)) continue;
        const x = Math.min(a.seen.right, c.seen.right) - Math.max(a.seen.left, c.seen.left);
        const y = Math.min(a.seen.bottom, c.seen.bottom) - Math.max(a.seen.top, c.seen.top);
        if (x > 1 && y > 1) out.push({ kind: 'overlaps', text: `${text(a.b)} / ${text(c.b)}`, path: `${name(a.b)} / ${name(c.b)}`, by: `${Math.round(x)} × ${Math.round(y)}` });
      }
    for (const n of root.querySelectorAll('*'))
      if (scrolls(n) && n.clientWidth && n.scrollWidth > n.clientWidth + 1) out.push({ kind: 'sideways', text: text(n), path: name(n), by: n.scrollWidth - n.clientWidth });
    return out;
  });
}
