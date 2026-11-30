// S8j (slice 3a-ii, part v-ii-2c of N4): the list of links that takes the place of the picture on a narrow screen, built from data. The
// byte-for-byte match with the mock is checked by the script of the card (verify-port-3aiic); here each piece keeps its own promise.
import { describe, expect, it } from 'vitest';
import { listHtml, type ListItem } from '../src/list.js';

const items: ListItem[] = [
  { id: 'north', name: 'North', state: 'waiting', text: 'first line' },
  { id: '4-more-folders', name: '4 more folders', state: 'working', text: 'second line' },
];

describe('the list of links is made of the words of the caller (S8j)', () => {
  it('the exact bytes: one item for each branch, the mark of its state, the name on a button, the second line under it', () => {
    const html = listHtml(items);
    expect(html.startsWith('<ul class="cl-blist">')).toBe(true);
    expect(html.endsWith('</li></ul>')).toBe(true);
    expect(html).toContain('<li class="cl-bl"><span><svg class="cl-ic cl-mapsvg" width="16" height="16" viewBox="0 0 16 16"');
    expect(html).toContain('<span class="cl-bx"><button type="button" class="cl-lk" data-branch="north">North</button><br><span class="t2 sm">first line</span></span></li>');
    expect(html).toContain('<span class="cl-bx"><button type="button" class="cl-lk" data-branch="4-more-folders">4 more folders</button><br><span class="t2 sm">second line</span></span></li>');
  });

  it('the button asks for the branch by its id, not by its name: the name has spaces, the id has none', () => {
    const html = listHtml(items);
    expect([...html.matchAll(/data-branch="([^"]*)"/g)].map((m) => m[1])).toEqual(['north', '4-more-folders']);
  });

  it('the items keep the order of the caller, one `li` each', () => {
    const html = listHtml([...items, { id: 'z', name: 'Z', state: 'done', text: 'third' }]);
    expect([...html.matchAll(/data-branch="([^"]*)"/g)].map((m) => m[1])).toEqual(['north', '4-more-folders', 'z']);
    expect(html.match(/<li /g)?.length).toBe(3);
  });

  it('the mark of an item is the mark of its state: a waiting item and a working item are not drawn alike', () => {
    const marks = [...listHtml(items).matchAll(/<span>(<svg[\s\S]*?<\/svg>)<\/span>/g)].map((m) => m[1]);
    expect(marks.length).toBe(2);
    expect(marks[0]).not.toBe(marks[1]);
  });

  it('no item, no list: nothing is drawn, not even an empty `ul`', () => {
    expect(listHtml([])).toBe('');
  });

  it('a word of the caller never becomes markup, in the name, in the second line or in the id', () => {
    const evil = '"><img src=x onerror=alert(1)>';
    const html = listHtml([{ id: `a${evil}`, name: `<script>x</script>${evil}`, state: 'idle', text: `<b>${evil}</b>` }]);
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('data-branch="a&quot;&gt;&lt;img');
  });
});
