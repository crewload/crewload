import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.js';
import { FIXTURES_DIR, SELECTORS, type FixtureFile } from './map-contract.js';

// S2h (test-design A, slice 4): the window of a branch that the markup drew open stays open when the pointer comes into it and leaves it.
// The script of the mock closes a window 400 ms after the pointer leaves it, unless the window is the pinned one (a click or the Enter key pins
// it); the mock pins by the address, the module by the markup (`options.open`, edit E3 of the stamp in packages/map/src/interact.ts), so a window
// drawn open is the pinned one from the start. Without E3 it would shut on the first pass of the pointer.
// The time is the page's, not ours: the clock is installed before the page loads and moved by 450 ms after the pointer has left, so the test never
// waits for a timer to be late or early under the emulation of the image. The test would pass for the wrong reason if the sequence never armed the
// timer (the pointer never entered the window, or left it onto another branch, whose own window would then replace this one), so the twin
// below runs the same sequence on a window that is NOT pinned and must see it close.
// The spec reads every name from the fixtures (packages/map/fixtures): the branch whose window is open is `options.open` of the `branch-window` fixture.
const fixture = (name: string): FixtureFile => JSON.parse(readFileSync(resolve(FIXTURES_DIR, `${name}.json`), 'utf8')) as FixtureFile;
const OPEN_ID = fixture('branch-window').options.open;
if (!OPEN_ID) throw new Error('the branch-window fixture opens no window');
// The script waits 400 ms (WINDOW_JS, `setTimeout(hide, 400)`); the clock moves a little further.
const PAST_THE_TIMER_MS = 450;
const PHONE = { width: 390, height: 844 } as const;
const DESKTOP = { width: 1440, height: 900 } as const;

// A point of the page where the pointer is neither over a branch nor over a window, found by asking the page, not by assuming a corner is empty.
async function pointOutsideEveryBranch(page: Page): Promise<{ x: number; y: number }> {
  const point = await page.evaluate((selector) => {
    const corners = [
      [2, 2],
      [window.innerWidth - 2, 2],
      [2, window.innerHeight - 2],
      [window.innerWidth - 2, window.innerHeight - 2],
    ] as const;
    for (const [x, y] of corners) {
      const hit = document.elementFromPoint(x, y);
      if (!hit?.closest(selector)) return { x, y };
    }
    return null;
  }, SELECTORS.branchOrWindow);
  if (!point) throw new Error('every corner of the viewport is over a branch or a window');
  return point;
}

// The pointer comes into the window and leaves it for a point outside every branch; returns how many times the window saw the pointer leave
// (a counter this test keeps on the element, so the sequence is proved to have run, not assumed).
async function passThroughWindow(page: Page, id: string): Promise<number> {
  const popup = page.locator(SELECTORS.pop(id));
  await popup.evaluate((element) => {
    element.setAttribute('data-test-leaves', '0');
    element.addEventListener('mouseleave', () => {
      element.setAttribute('data-test-leaves', String(Number(element.getAttribute('data-test-leaves')) + 1));
    });
  });
  await popup.locator(SELECTORS.popTitle).hover();
  const away = await pointOutsideEveryBranch(page);
  await page.mouse.move(away.x, away.y);
  return Number(await popup.getAttribute('data-test-leaves'));
}

// `fakeClock`: the page's own clock, moved by the test (S2h waits for a timer of the script); a spec of the keys leaves it real, because the picture moves by requestAnimationFrame.
async function openStandPage(page: Page, name: string, viewport: { width: number; height: number }, fakeClock = true): Promise<void> {
  await page.setViewportSize(viewport);
  if (fakeClock) await page.clock.install();
  await page.goto(`/${name}.html`);
}

test.describe('the window of a branch that the markup drew open', () => {
  for (const viewport of [DESKTOP, PHONE]) {
    test(`stays open when the pointer comes into it and leaves it, at ${viewport.width} px (S2h) @path:map-window-pinned-by-markup`, async ({ page }) => {
      await openStandPage(page, 'branch-window-dark', viewport);
      const popup = page.locator(SELECTORS.pop(OPEN_ID));
      await expect(popup, 'the markup draws the window open').toBeVisible();

      const leaves = await passThroughWindow(page, OPEN_ID);
      expect(leaves, 'the pointer entered the window and left it once').toBe(1);
      await page.clock.fastForward(PAST_THE_TIMER_MS);

      await expect(popup, `the window is still open ${PAST_THE_TIMER_MS} ms after the pointer left it (the timer of the script is 400 ms)`).toBeVisible();
      await expect(page.locator(SELECTORS.openPop)).toHaveCount(1);
    });
  }

  // The twin of S2h: the same pass of the pointer through a window that is open but not pinned (the pointer showed it from the button of its branch) must close it.
  // The list of branches is the way to a window by the pointer at the narrow picture; the wide one has no such way, its windows are pinned by a click.
  test('the control: a window the pointer showed, not pinned, closes after the same pass of the pointer (the twin of S2h) @path:map-window-pinned-by-markup', async ({ page }) => {
    await openStandPage(page, 'default-dark', PHONE);
    const popup = page.locator(SELECTORS.pop(OPEN_ID));
    await expect(popup, 'no window is drawn open on this page').toBeHidden();

    await page.locator(SELECTORS.branchButton(OPEN_ID)).hover();
    await expect(popup, 'the pointer on the button of the branch shows its window').toBeVisible();

    const leaves = await passThroughWindow(page, OPEN_ID);
    expect(leaves, 'the pointer entered the window and left it once').toBe(1);
    await page.clock.fastForward(PAST_THE_TIMER_MS);

    await expect(popup, 'a window that is not pinned closes once the timer of the script has run').toBeHidden();
  });
});

// S2c (test-design A, slice 4): the keys. Enter on the hub of a branch opens its window; the arrow key moves to a leaf and shows its tip; the first Escape closes the tip and nothing
// else (the window stays, the focus stays where it was); the second Escape closes the window. A click on the hub opens the window too. In the mock the first Escape closed both
// (N4-01: the handler of the picture hid the tip and let the key go on to the document, where the window script closed the window on the same press); the card and README 3.1 say two presses.
// The picture is the `default` page at 1440; the branch is the one whose window the `branch-window` fixture opens, so the id comes from a fixture, not from this file.
test.describe('the keys of the picture and the window of a branch', () => {
  test('Enter opens the window, the first Escape closes the tip and leaves the window and the focus, the second Escape closes the window (S2c) @path:map-escape-tip-then-window', async ({ page }) => {
    await openStandPage(page, 'default-dark', DESKTOP, false);
    const branch = page.locator(SELECTORS.wideBranch(OPEN_ID));
    const hub = branch.locator(SELECTORS.hub);
    const firstLeaf = branch.locator(SELECTORS.leaf).first();
    const tip = page.locator(SELECTORS.tip);
    const popup = page.locator(SELECTORS.pop(OPEN_ID));
    await expect(popup, 'no window is open before the key').toBeHidden();

    await hub.focus();
    await page.keyboard.press('Enter');
    await expect(popup, 'Enter on the hub of the branch opens its window').toBeVisible();

    await page.keyboard.press('ArrowRight');
    await expect(firstLeaf, 'the arrow key moves the focus to the first leaf').toBeFocused();
    await expect(tip, 'and shows the tip of the leaf').toBeVisible();

    await page.keyboard.press('Escape');
    await expect(tip, 'the first Escape closes the tip').toBeHidden();
    await expect(popup, 'and leaves the window where it is').toBeVisible();
    await expect(firstLeaf, 'and the focus where it was').toBeFocused();

    await page.keyboard.press('Escape');
    await expect(popup, 'the second Escape closes the window').toBeHidden();
  });

  test('a click on the hub of a branch opens its window (S2c) @path:map-window-opens-on-click', async ({ page }) => {
    await openStandPage(page, 'default-dark', DESKTOP, false);
    const popup = page.locator(SELECTORS.pop(OPEN_ID));
    await expect(popup).toBeHidden();
    await page.locator(SELECTORS.wideBranch(OPEN_ID)).locator(SELECTORS.hub).click();
    await expect(popup, 'a click on the hub opens the window of the branch').toBeVisible();
  });
});
