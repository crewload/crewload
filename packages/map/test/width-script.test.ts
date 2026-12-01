// S1 (slice 3b, third commit of N4): the one script of a map page of the stand, WIDTH_SCRIPT. The specs of the baselines open a page with `?w=<the width of the box the
// mock was shot in>` and compare the box of the stand with that box, so the script has two jobs and this test holds both: the width in the address is put on the root of
// the picture, and anything that is not a width leaves the page as it was drawn (the whole card of the host). It runs here in a bare `node:vm` context with the two
// things it touches, `location` and `document`, so a browser is not needed to tell a number from a string.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { beforeAll, describe, expect, it } from 'vitest';
import { MAP_DIR } from './tsc-helper.js';

let script = '';
beforeAll(async () => {
  const build = (await import(pathToFileURL(join(MAP_DIR, 'harness', 'build.mjs')).href)) as { WIDTH_SCRIPT: string };
  script = build.WIDTH_SCRIPT;
});

// What the script wrote as the width of the picture: the string, or null when it wrote nothing. `picture: false` is a page without the picture.
function widthFor(search: string, picture = true): string | null {
  const root = { style: { width: '' } };
  runInNewContext(script, {
    location: { search },
    document: { querySelector: (selector: string) => (selector === '.cl-artmap' && picture ? root : null) },
  });
  return root.style.width === '' ? null : root.style.width;
}

describe('the width in the address of a stand page (?w=)', () => {
  it.each([
    ['?w=316', '316px'],
    ['?w=946.5', '946.5px'],
    ['?w=1440', '1440px'],
    ['?a=1&w=300', '300px'],
    ['?w=300&a=1', '300px'],
    ['?theme=dark&w=390.25&x=y', '390.25px'],
    ['?w=300&w=abc', '300px'],
  ])('%s puts %s on the root of the picture', (search, want) => {
    expect(widthFor(search)).toBe(want);
  });

  it.each([
    [''],
    ['?w='],
    ['?w=abc'],
    ['?w=0'],
    ['?w=0.5'],
    ['?w=05'],
    ['?w=-5'],
    ['?w=12345'],
    ['?w=1e3'],
    ['?w=300px'],
    ['?w=300abc'],
    ['?w=300;background:red'],
    ['?xw=300'],
    ['?a=1&xw=300'],
    ['?aw=5&bw=6'],
  ])('%s leaves the page as it was drawn', (search) => {
    expect(widthFor(search)).toBeNull();
  });

  it('does nothing, and does not throw, on a page without the picture', () => {
    expect(widthFor('?w=316', false)).toBeNull();
  });

  it('writes only the width of the root of the picture and reads nothing else of the page', () => {
    const touched: string[] = [];
    const style = new Proxy({} as Record<string, string>, {
      set: (target, key: string, value: string) => {
        touched.push(`style.${key}`);
        target[key] = value;
        return true;
      },
    });
    const root = { style };
    runInNewContext(script, { location: { search: '?w=316' }, document: { querySelector: () => root } });
    expect(touched).toEqual(['style.width']);
  });
});
