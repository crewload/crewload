// What a page of the specimen of the screen kit looks like, as data: the DOM of its body and the computed styles of every element in
// it, at rest and in the states that only a browser has (hover, focus-visible, an opened disclosure). The same functions read the page
// of the accepted mock (the shot of the baselines) and the page of the kit (the spec), so the two are compared as values, not by eye.
// The two in-page functions must use nothing outside their own body.
import type { Page } from '@playwright/test';

export const STYLE_PROPS = [
  'display', 'position', 'box-sizing', 'width', 'height', 'min-height', 'max-width',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'color', 'background-color', 'background-image',
  'border-top-width', 'border-top-style', 'border-top-color', 'border-right-width', 'border-right-color',
  'border-bottom-width', 'border-bottom-color', 'border-left-width', 'border-left-color', 'border-top-left-radius', 'border-bottom-right-radius',
  'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-transform', 'text-decoration-line', 'text-align', 'white-space',
  'box-shadow', 'opacity', 'cursor', 'outline-style', 'outline-width', 'outline-color', 'outline-offset', 'visibility', 'transform',
  'flex-direction', 'justify-content', 'align-items', 'column-gap', 'row-gap', 'grid-template-columns', 'accent-color',
] as const;

const PSEUDO_PROPS = [
  'content', 'display', 'position', 'width', 'height', 'left', 'top', 'background-color', 'border-top-width', 'border-top-color',
  'border-top-left-radius', 'opacity', 'transform', 'margin-top', 'margin-right',
] as const;

// Without this the value of a transition in the middle of a hover is what gets recorded.
export const STILL_CSS = '*,*::before,*::after{transition:none!important;animation:none!important}';

// The elements the pointer and the keyboard are tried on. Every one is in the specimen markup.
export const HOVER_SELECTORS = [
  '.wa-btn--primary', '.wa-btn--accent-outline', '.wa-btn--neutral-outline', '.app-danger-button', 'a.nav-link', '.aeo-tabs__tab',
  '.theme-switcher', '.cl-switch', '.cl-lk', '.cl-quiet', 'a.tfu-badge', 'input[type=text]', 'summary',
];

export interface KitPicture {
  // one row per element or text of the body (script and style left out)
  dom: string[];
  styles: string[];
  hover: Record<string, string[]>;
  focus: string[];
  open: string[];
}

// One row per element of the body with every attribute (a link keeps only the name of its file and its query), and one row per
// element that holds text of its own; the text of a code block is verbatim.
function domRows(): string[] {
  const rows: string[] = [];
  for (const el of [document.body, ...Array.from(document.body.querySelectorAll('*'))]) {
    const tag = el.tagName.toLowerCase();
    if (tag === 'script' || tag === 'style') continue;
    const attributes = Array.from(el.attributes)
      .map((a) => `${a.name}=${a.name === 'href' ? a.value.replace(/^.*\//, '') : a.value}`)
      .sort();
    rows.push(`${tag} ${attributes.join(' ')}`.trim());
    if (tag === 'pre') {
      rows.push(`${tag}: ${el.textContent ?? ''}`);
      continue;
    }
    const own = Array.from(el.childNodes)
      .filter((n) => n.nodeType === 3)
      .map((n) => (n.textContent ?? '').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join(' ');
    if (own) rows.push(`${tag}: ${own}`);
  }
  return rows;
}

// One row per element (and per drawn ::before / ::after) under `root`, the values in the order of the list of properties.
function styleRows(args: { root: string; index: number; props: readonly string[]; pseudo: readonly string[] }): string[] {
  const found = document.querySelectorAll(args.root)[args.index];
  if (!found) throw new Error(`styleRows: nothing matches ${args.root} [${args.index}]`);
  const rows: string[] = [];
  const all = [found, ...Array.from(found.querySelectorAll('*'))].filter((el) => !['script', 'style'].includes(el.tagName.toLowerCase()));
  all.forEach((el, i) => {
    const name = `${i} ${el.tagName.toLowerCase()}.${el.getAttribute('class') ?? ''}`;
    const own = getComputedStyle(el);
    rows.push(`${name} ${args.props.map((p) => own.getPropertyValue(p)).join('|')}`);
    for (const which of ['::before', '::after']) {
      const drawn = getComputedStyle(el, which);
      const content = drawn.getPropertyValue('content');
      if (content === 'none' || content === 'normal') continue;
      rows.push(`${name}${which} ${args.pseudo.map((p) => drawn.getPropertyValue(p)).join('|')}`);
    }
  });
  return rows;
}

const stylesOf = (page: Page, root: string, index = 0): Promise<string[]> =>
  page.evaluate(styleRows, { root, index, props: STYLE_PROPS, pseudo: PSEUDO_PROPS });

// Reads the page as it stands: the DOM and the styles at rest first, then hover on the first element of each selector, then the keyboard
// through everything that takes focus, then the disclosure opened. The order is fixed, because hover and focus leave marks on the page.
export async function captureKit(page: Page): Promise<KitPicture> {
  await page.addStyleTag({ content: STILL_CSS });
  await page.mouse.move(0, 0);
  const dom = await page.evaluate(domRows);
  const styles = await stylesOf(page, 'body');

  const hover: Record<string, string[]> = {};
  for (const selector of HOVER_SELECTORS) {
    const target = page.locator(selector).first();
    if ((await target.count()) === 0) continue;
    await target.scrollIntoViewIfNeeded();
    await target.hover();
    // the element and everything inside it, and its next sibling (a tooltip of a quiet line is a sibling)
    hover[selector] = await target.evaluate(
      (el, args) => {
        const rows: string[] = [];
        for (const node of [el, ...Array.from(el.querySelectorAll('*')), el.nextElementSibling]) {
          if (!node) continue;
          const own = getComputedStyle(node);
          rows.push(`${node.tagName.toLowerCase()}.${node.getAttribute('class') ?? ''} ${args.map((p) => own.getPropertyValue(p)).join('|')}`);
        }
        return rows;
      },
      [...STYLE_PROPS],
    );
  }
  await page.mouse.move(0, 0);

  const focus: string[] = [];
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
  for (let step = 0; step < 80; step++) {
    await page.keyboard.press('Tab');
    const row = await page.evaluate((props) => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const own = getComputedStyle(el);
      const all = Array.from(document.body.querySelectorAll('*'));
      return `${all.indexOf(el)} ${el.tagName.toLowerCase()}.${el.getAttribute('class') ?? ''} ${el.matches(':focus-visible')} ${props.map((p) => own.getPropertyValue(p)).join('|')}`;
    }, [...STYLE_PROPS]);
    if (row === null) break;
    if (focus.includes(row)) break;
    focus.push(row);
  }
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
  });

  let open: string[] = [];
  const disclosure = page.locator('details').first();
  if ((await disclosure.count()) > 0) {
    await disclosure.locator('summary').click();
    await page.mouse.move(0, 0);
    open = await stylesOf(page, 'details');
  }
  return { dom, styles, hover, focus, open };
}
