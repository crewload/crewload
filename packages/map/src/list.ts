// The list of links of the branches: under the picture, and on a narrow screen in place of it (the CSS of the map decides which one is
// seen). One item for each branch: the mark of its state, the name on a button that asks for the branch, a second line. Every word comes
// from the caller and goes through the escape; the module has no word of its own.
import type { NodeState } from './types.js';
import { icon } from './icon.js';
import { esc } from './svg.js';

// One branch as an item of the list. `id` is what the button asks for (the id of the branch, as the caller gave it), `name` its label.
export interface ListItem {
  readonly id: string;
  readonly name: string;
  readonly state: NodeState;
  readonly text: string;
}

// No item, no list: not even an empty `ul` is drawn.
export function listHtml(items: readonly ListItem[]): string {
  if (items.length === 0) return '';
  const lis = items
    .map((i) => `<li class="cl-bl"><span>${icon(i.state)}</span><span class="cl-bx"><button type="button" class="cl-lk" data-branch="${esc(i.id)}">${esc(i.name)}</button><br><span class="t2 sm">${esc(i.text)}</span></span></li>`)
    .join('');
  return `<ul class="cl-blist">${lis}</ul>`;
}
