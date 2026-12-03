// K2: the shell of a page of the kit. The caller hands in the theme script and the sheets, so the page names nothing outside
// and holds nothing but what it was given. The expectation is the whole page: anything added to the shell turns it red.
import { describe, expect, it } from 'vitest';
import { page } from '../src/index.js';

const HEAD = '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">\n';

describe('the page shell (K2)', () => {
  it('puts the theme script in the head, before the sheets, and the body of the caller in the body', () => {
    expect(page({ title: 'Kit', body: '<main>a</main>', styles: '.a{}', themeScript: 'theme();' })).toBe(
      `${HEAD}<title>Kit</title>\n<script>theme();</script>\n<style>.a{}</style></head>\n<body>\n<main>a</main>\n</body></html>\n`,
    );
  });
  it('escapes the title and puts the attributes of the caller on the body', () => {
    expect(page({ title: 'A <b> & "c"', body: '', bodyAttrs: 'data-x="1"', styles: '', themeScript: '' })).toBe(
      `${HEAD}<title>A &lt;b&gt; &amp; &quot;c&quot;</title>\n<script></script>\n<style></style></head>\n<body data-x="1">\n\n</body></html>\n`,
    );
  });
});
