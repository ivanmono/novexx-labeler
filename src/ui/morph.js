/**
 * Bring a live element in line with a freshly rendered one, changing only what differs. Unlike
 * replacing innerHTML, nodes that stay keep their running CSS animations and transitions: the home
 * screen uses it so that the start button's light stops where it is when the machine pauses.
 * Children are matched by position. `data-static` marks a subtree that never changes; it is skipped.
 */
export function morph(live, fresh) {
  if (live.nodeType !== fresh.nodeType || live.nodeName !== fresh.nodeName) {
    live.replaceWith(fresh);
    return;
  }
  if (live.nodeType !== 1) {
    if (live.nodeValue !== fresh.nodeValue) live.nodeValue = fresh.nodeValue;
    return;
  }
  for (const { name } of [...live.attributes])
    if (!fresh.hasAttribute(name)) live.removeAttribute(name);
  for (const { name, value } of [...fresh.attributes])
    if (live.getAttribute(name) !== value) live.setAttribute(name, value);
  if (live.hasAttribute('data-static')) return;
  const old = [...live.childNodes];
  const next = [...fresh.childNodes];
  next.forEach((node, i) => (old[i] ? morph(old[i], node) : live.append(node)));
  old.slice(next.length).forEach((node) => node.remove());
}
