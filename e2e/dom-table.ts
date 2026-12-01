// The table of the DOM of a picture, the same function on the page of the mock (shot) and on the page of the stand (S1d): one row per element that
// carries a data-*, aria-*, role, tabindex, class, hidden or style attribute (the tag and the sorted attributes) and one row per element that holds
// text of its own (the tag and the text). Class and hidden carry the state (a leaf that works or waits, a window that is open or closed). Left out:
// the theme attribute (the stand writes it on the root of the picture, the mock on the page) and the style of the root (the stand sets the width
// of the box there, from the box of the shot: ?w=).
// It runs inside the page, so it must not use anything outside its body.
export function domTable(selector: string): string[] {
  const root = document.querySelector(selector);
  if (!root) throw new Error(`domTable: nothing matches ${selector}`);
  const rows: string[] = [];
  const kept = (name: string): boolean =>
    name.startsWith('data-') || name.startsWith('aria-') || ['role', 'tabindex', 'class', 'hidden', 'style'].includes(name);
  for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) {
    const tag = el.tagName.toLowerCase();
    const attributes = Array.from(el.attributes)
      .filter((a) => a.name !== 'data-theme' && kept(a.name) && !(el === root && a.name === 'style'))
      .map((a) => `${a.name}=${a.value}`)
      .sort();
    if (attributes.length) rows.push(`${tag} ${attributes.join(' ')}`);
    const own = Array.from(el.childNodes)
      .filter((n) => n.nodeType === 3)
      .map((n) => (n.textContent ?? '').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join(' ');
    if (own) rows.push(`${tag}: ${own}`);
  }
  return rows;
}
