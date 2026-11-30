// Small readers of CSS text for the tests of the map module (no parser: the CSS of the picture has no nesting but @media and @keyframes).
// `--name: value;` declarations of one block of variables, in order.
export function declarations(block: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of block.split(';')) {
    const found = /^\s*(--[\w-]+)\s*:\s*([\s\S]+?)\s*$/.exec(part);
    if (found) out.set(found[1] ?? '', found[2] ?? '');
  }
  return out;
}

// The text of the block opened by `header` (balanced braces), without the braces; undefined when there is none.
export function blockOf(css: string, header: string): string | undefined {
  const start = css.indexOf(header);
  if (start < 0) return undefined;
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}' && --depth === 0) return css.slice(open + 1, i);
  }
  return undefined;
}

export const withoutBlock = (css: string, header: string): string => {
  const body = blockOf(css, header);
  return body === undefined ? css : css.replace(`${header}{${body}}`, '');
};
