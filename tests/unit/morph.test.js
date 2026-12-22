// In-place update used by the home screen (DT-89)
import { describe, it, expect } from 'vitest';
import { morph } from '../../src/ui/morph.js';

const parse = (html) => {
  const t = document.createElement('template');
  t.innerHTML = html;
  return t.content.firstElementChild;
};
const run = (from, to) => {
  const host = document.createElement('div');
  host.append(parse(from));
  const live = host.firstElementChild;
  morph(live, parse(to));
  return { host, live };
};

describe('morph', () => {
  it('ends with the markup of the fresh element', () => {
    const cases = [
      ['<div a="1" b="2"><p>x</p></div>', '<div b="3" c="4"><p>y</p><i>z</i></div>'],
      ['<div><p>x</p><i>z</i>tail</div>', '<div><p>x</p></div>'],
      ['<div><p>x</p><i>z</i></div>', '<div><i>x</i><p class="q"><b>z</b></p></div>'],
      ['<div>text</div>', '<div><p>x</p></div>'],
    ];
    for (const [from, to] of cases) expect(run(from, to).host.innerHTML).toBe(to);
  });
  it('keeps the nodes that stay', () => {
    const host = document.createElement('div');
    host.append(parse('<div data-state="run"><b><s></s></b><i>1</i></div>'));
    const kept = host.querySelector('s');
    morph(
      host.firstElementChild,
      parse('<div data-state="pause"><b class="x"><s></s></b><i>2</i><u></u></div>'),
    );
    expect(host.querySelector('s')).toBe(kept);
    expect(host.innerHTML).toBe(
      '<div data-state="pause"><b class="x"><s></s></b><i>2</i><u></u></div>',
    );
  });
  it('replaces a root of another kind and skips static subtrees', () => {
    expect(run('<div>a</div>', '<p>a</p>').host.innerHTML).toBe('<p>a</p>');
    expect(run('<div data-static="">a</div>', '<div data-static="">b</div>').host.innerHTML).toBe(
      '<div data-static="">a</div>',
    );
  });
});
