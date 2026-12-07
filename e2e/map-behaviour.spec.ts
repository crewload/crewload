import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { splitTip } from '../packages/map/src/tip.js';
import { expect, test } from './fixtures.js';
import { FIXTURES_DIR, MOCK_PROVENANCE_FILE, SELECTORS, type FixtureFile, type MockProvenance } from './map-contract.js';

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

// S2a and S2b (test-design A, slice 4, third commit, part a): the pointer on a leaf and the Tab key with the arrow keys.
// Every name comes from the fixture of the `default` page (packages/map/fixtures/n1-default.json): the first node is the core, the nodes that hang on it are the branches in the
// order the picture draws them, the nodes under a branch are its leaves. The test never spells a branch or a session.
const DEFAULT_NODES = fixture('n1-default').model.nodes;
const CORE_ID = DEFAULT_NODES[0]?.id ?? '';
const BRANCH_IDS = DEFAULT_NODES.filter((node) => node.parent === CORE_ID).map((node) => node.id);
if (!CORE_ID || BRANCH_IDS.length < 2) throw new Error('the default fixture needs a core and at least two branches');
const [FIRST_BRANCH, SECOND_BRANCH] = BRANCH_IDS as [string, string];
const descendantsOf = (id: string): string[] => {
  const children = DEFAULT_NODES.filter((node) => node.parent === id).map((node) => node.id);
  return children.flatMap((child) => [child, ...descendantsOf(child)]);
};

interface Lit {
  pictureLit: boolean;
  branches: string[];
  leaves: string[];
  twigs: string[];
  threads: string[];
}

// What the picture lights right now, read from the classes the script sets (the wide picture only; the compact one is hidden at this width).
async function litNow(page: Page): Promise<Lit> {
  return page.locator(SELECTORS.wideSvg).evaluate(
    (svg, s) => {
      const names = (selector: string, attribute: string): string[] => [...svg.querySelectorAll(selector)].map((element) => element.getAttribute(attribute) ?? '').sort();
      return {
        pictureLit: svg.classList.contains('act-on'),
        branches: names(s.litBranch, 'data-cl-branch'),
        leaves: names(s.litLeaf, 'data-lf'),
        twigs: names(s.litTwig, 'data-l'),
        threads: names(s.litThread, 'data-b'),
      };
    },
    { litBranch: SELECTORS.litBranch, litLeaf: SELECTORS.litLeaf, litTwig: SELECTORS.litTwig, litThread: SELECTORS.litThread },
  );
}

// The tip must say the words of the leaf that is LIT (the one the picture decided on after the branch had opened), not of the leaf the pointer first touched: while a branch opens
// it grows around its hub and the leaf under the pointer changes, so the script waits for the end of the opening and then asks which leaf is under the pointer.
async function expectTipOfTheLitLeaf(page: Page, leafId: string): Promise<void> {
  const leaf = page.locator(`${SELECTORS.wideSvg} .lf[data-lf="${leafId}"]`);
  const parts = splitTip((await leaf.getAttribute('data-tip')) ?? '');
  const tip = page.locator(SELECTORS.tip);
  await expect(tip, 'the tip is out of the reading of a screen reader: the leaf carries the same words in its own label').toHaveAttribute('aria-hidden', 'true');
  await expect(tip.locator(SELECTORS.tipHead), 'the first line of the tip is the first part of data-tip of the lit leaf').toHaveText(parts[0] ?? '');
  await expect(tip.locator(SELECTORS.tipLines), 'the other lines are the other parts of data-tip, the empty ones left out').toHaveText(parts.slice(1).filter(Boolean));
}

// A branch is lit when the picture is in the state "something is lit", the branch carries `act`, its thread is a lit one (opacity 1) and every other thread is not (opacity 0).
async function expectOnlyThisBranchLit(page: Page, branchId: string): Promise<Lit> {
  await expect.poll(async () => (await litNow(page)).branches, { message: `the branch ${branchId} is the one lit` }).toEqual([branchId]);
  const lit = await litNow(page);
  expect(lit.pictureLit, 'the picture is in the state of a lit path').toBe(true);
  expect(lit.threads, 'only the thread of this branch is lit').toEqual([branchId]);
  const wide = page.locator(SELECTORS.wideSvg);
  await expect(wide.locator(SELECTORS.thread(branchId)), 'the lit thread is drawn: opacity 1').toHaveCSS('opacity', '1');
  for (const other of BRANCH_IDS.filter((id) => id !== branchId)) {
    await expect(wide.locator(SELECTORS.thread(other)), `the thread of ${other} is not drawn: opacity 0`).toHaveCSS('opacity', '0');
  }
  return lit;
}

// The leaf that is lit and the twigs it hangs on: its own and, for a helper, the one of the session it belongs to (`data-parent`).
async function expectLeafAndItsTwigsLit(page: Page, lit: Lit, branchId: string): Promise<string> {
  expect(lit.leaves, 'exactly one leaf is lit').toHaveLength(1);
  const leafId = lit.leaves[0] ?? '';
  expect(descendantsOf(branchId), 'the lit leaf is a leaf of the lit branch').toContain(leafId);
  const parent = await page.locator(`${SELECTORS.wideSvg} .lf[data-lf="${leafId}"]`).getAttribute('data-parent');
  expect(lit.twigs, 'the twigs lit are the ones the leaf hangs on: its own and its session\'s').toEqual([leafId, parent].filter((id): id is string => Boolean(id)).sort());
  return leafId;
}

// A person's pointer: it comes to a leaf of a closed branch, the branch grows around its hub (240 ms), the leaf the pointer touched moves away from under the pointer, which has stopped, and the
// branch shows its own tip after 420 ms (that is the sign the opening is over); the person then brings the pointer to the leaf again, where it is now, and the leaf is lit. A single `hover()`
// would test the script against a pointer that never moves again, which no hand does.
async function hoverLeafOfBranch(page: Page, branchId: string): Promise<void> {
  const leaf = page.locator(SELECTORS.wideBranch(branchId)).locator(SELECTORS.leaf).first();
  await expect(leaf.locator('.orb'), 'the leaf has no ring that circles it: its box stands still for the hover (Q-6)').toHaveCount(0);
  await leaf.hover();
  await expect(page.locator(SELECTORS.tip), 'the branch the pointer came to shows its own tip once it has opened').toBeVisible();
  await leaf.hover();
}

test.describe('the pointer on a leaf', () => {
  test('shows the tip of the lit leaf and lights the path leaf, twig, branch, thread to the core and nothing else, then moves it to the next branch (S2a) @path:map-hover-tip-and-lit-path', async ({ page }) => {
    await openStandPage(page, 'default-dark', DESKTOP, false);
    const tip = page.locator(SELECTORS.tip);
    await expect(tip, 'no tip before the pointer comes').toBeHidden();
    await expect.poll(async () => (await litNow(page)).pictureLit, { message: 'nothing is lit before the pointer comes' }).toBe(false);

    await hoverLeafOfBranch(page, FIRST_BRANCH);
    await expect(tip, 'the pointer on a leaf shows the tip').toBeVisible();
    const first = await expectOnlyThisBranchLit(page, FIRST_BRANCH);
    const firstLeaf = await expectLeafAndItsTwigsLit(page, first, FIRST_BRANCH);
    await expectTipOfTheLitLeaf(page, firstLeaf);

    await hoverLeafOfBranch(page, SECOND_BRANCH);
    const second = await expectOnlyThisBranchLit(page, SECOND_BRANCH);
    const secondLeaf = await expectLeafAndItsTwigsLit(page, second, SECOND_BRANCH);
    await expect(tip, 'the tip is on the leaf of the second branch').toBeVisible();
    await expectTipOfTheLitLeaf(page, secondLeaf);
  });
});

// What the keyboard is on: a guard of the test (a button the test put before or after the picture), the one stop of a branch (its hub) or a leaf.
async function focusedNow(page: Page): Promise<string> {
  return page.evaluate(() => {
    const element = document.activeElement;
    const guard = element?.getAttribute('data-test-guard');
    if (guard) return `guard:${guard}`;
    const branch = element?.closest('[data-cl-branch]')?.getAttribute('data-cl-branch');
    const leaf = element?.closest('.lf')?.getAttribute('data-lf');
    if (leaf) return `leaf:${leaf}`;
    if (branch && element?.closest('.hubb')) return `hub:${branch}`;
    return `other:${element?.tagName ?? 'none'}.${element?.getAttribute('class') ?? ''}`;
  });
}

// The keys go one by one until the focus is where `stop` says or the limit is reached; the sequence is what the focus visited, in order.
async function walk(page: Page, key: string, stop: string): Promise<string[]> {
  const visited: string[] = [];
  for (let step = 0; step < 4 * (DEFAULT_NODES.length + 2); step += 1) {
    await page.keyboard.press(key);
    const now = await focusedNow(page);
    visited.push(now);
    if (now === stop) break;
  }
  return visited;
}

// Two stops of the test, one before and one after the picture, so that "Tab leaves the picture" is something the test can see. They are put in by the test, not by the stand: the DOM of the stand is compared with the mock (S1d).
async function addGuards(page: Page): Promise<void> {
  await page.locator(SELECTORS.map).evaluate((map) => {
    for (const where of ['before', 'after'] as const) {
      const guard = document.createElement('button');
      guard.setAttribute('data-test-guard', where);
      guard.textContent = where;
      if (where === 'before') map.before(guard);
      else map.after(guard);
    }
  });
}

test.describe('the Tab key and the arrow keys on the picture', () => {
  test('Tab stops once on every branch in the order of the fixture and Shift+Tab goes back; the arrow keys visit every leaf of a branch exactly once without wrapping, Home and End go to the ends (S2b) @path:map-tab-and-arrow-keys', async ({ page }) => {
    await openStandPage(page, 'default-dark', DESKTOP, false);
    await addGuards(page);
    const hubs = BRANCH_IDS.map((id) => `hub:${id}`);

    await page.locator('[data-test-guard="before"]').focus();
    expect(await walk(page, 'Tab', 'guard:after'), 'Tab stops once on every branch, in the order of the fixture, then leaves the picture').toEqual([...hubs, 'guard:after']);
    expect(await walk(page, 'Shift+Tab', 'guard:before'), 'Shift+Tab goes back through the same stops').toEqual([...[...hubs].reverse(), 'guard:before']);

    const branch = page.locator(SELECTORS.wideBranch(FIRST_BRANCH));
    const leavesInDom = await branch.locator(SELECTORS.leaf).evaluateAll((leaves) => leaves.map((leaf) => leaf.getAttribute('data-lf') ?? ''));
    expect([...leavesInDom].sort(), 'the picture draws every session and helper of the branch as a leaf, once').toEqual([...descendantsOf(FIRST_BRANCH)].sort());
    const leafStops = leavesInDom.map((id) => `leaf:${id}`);
    const lastLeaf = leafStops[leafStops.length - 1] ?? '';

    await branch.locator(SELECTORS.hub).focus();
    expect(await focusedNow(page)).toBe(`hub:${FIRST_BRANCH}`);
    expect(await walk(page, 'ArrowRight', lastLeaf), 'ArrowRight visits every leaf of the branch once, in the order of the picture').toEqual(leafStops);
    await page.keyboard.press('ArrowRight');
    expect(await focusedNow(page), 'there is no wrap at the end: ArrowRight on the last leaf stays on it').toBe(lastLeaf);
    await page.keyboard.press('Home');
    expect(await focusedNow(page), 'Home goes to the hub of the branch').toBe(`hub:${FIRST_BRANCH}`);
    await page.keyboard.press('ArrowLeft');
    expect(await focusedNow(page), 'there is no wrap at the start: ArrowLeft on the hub stays on it').toBe(`hub:${FIRST_BRANCH}`);
    await page.keyboard.press('End');
    expect(await focusedNow(page), 'End goes to the last leaf of the branch').toBe(lastLeaf);

    expect(await page.locator(SELECTORS.wideSvg).locator(SELECTORS.tabStops).count(), 'after the walk there is still one stop of Tab per branch (the roving tabindex moved it, did not multiply it)').toBe(BRANCH_IDS.length);
  });

  // E5 (Q-3 of N4): the svg that listens to focusin is a stop of Tab in Chromium, so without E5 the first stop of Tab is the picture itself, at 1440 and at 390 (each picture has its own svg).
  // The attribute is read as an attribute, not as the property `tabIndex`: the property of the root already says -1 without E5, and the root is a stop all the same.
  for (const viewport of [DESKTOP, PHONE]) {
    test(`the root of the picture is not a stop of Tab: both svg say tabindex -1 and the walk of Tab meets only the hubs of the branches, at ${viewport.width} px (S2b) @path:map-tab-and-arrow-keys`, async ({ page }) => {
      await openStandPage(page, 'default-dark', viewport, false);
      await addGuards(page);
      const roots = await page.locator(SELECTORS.rootSvgs).evaluateAll((svgs) => svgs.map((svg) => `${svg.getAttribute('class')}:${svg.getAttribute('tabindex')}`));
      expect(roots, 'the wide and the compact picture each take their root out of the order of Tab').toEqual(['cl-mapsvg cl-art wide:-1', 'cl-mapsvg cl-art compact:-1']);
      await page.locator('[data-test-guard="before"]').focus();
      const visited = await walk(page, 'Tab', 'guard:after');
      expect(visited.filter((stop) => stop.startsWith('other:svg')), 'no stop of Tab is the svg of a picture').toEqual([]);
      expect(visited.filter((stop) => stop.startsWith('hub:')), 'the hubs come in the order of the fixture, one stop each').toEqual(BRANCH_IDS.map((id) => `hub:${id}`));
    });
  }

  // The guard of "no worse than it was" (Q-3; finding N4-38 for the blue frame, which is the founder's question for a later batch): a click of the mouse on an empty place of the picture closes the tip and puts the
  // focus on the root svg (a click focuses an element with a tabindex of -1; without E5 it focused it too), and the next Tab goes to the first hub, not to the leaf where the roving left a 0.
  // No mutant of E5 dies here, because the picture does the same with and without it; the test holds what a click did before E5 and must go on doing. It runs on a fresh page, before the arrow keys.
  test('a click on an empty place of the picture closes the tip and leaves the focus on the root, and the next Tab goes to the first hub (S2b) @path:map-tab-and-arrow-keys', async ({ page }) => {
    await openStandPage(page, 'default-dark', DESKTOP, false);
    await addGuards(page);
    await page.locator('[data-test-guard="before"]').focus();
    await page.keyboard.press('Tab');
    expect(await focusedNow(page), 'the first Tab is the first hub').toBe(`hub:${BRANCH_IDS[0]}`);
    await expect(page.locator(SELECTORS.tip), 'the focus on a hub shows the tip of the branch (the branch opens for 240 ms first)').toBeVisible();
    // A point of the picture where the page answers with the svg itself: found by asking the page over a grid, not by assuming a corner is empty.
    const empty = await page.locator(SELECTORS.wideSvg).evaluate((svg) => {
      const box = svg.getBoundingClientRect();
      for (let y = box.top + 4; y < box.bottom - 4; y += 12) {
        for (let x = box.left + 4; x < box.right - 4; x += 12) {
          if (document.elementFromPoint(x, y) === svg) return { x, y };
        }
      }
      return null;
    });
    if (!empty) throw new Error('no point of the wide picture answers with the svg itself');
    await page.mouse.click(empty.x, empty.y);
    await expect(page.locator(SELECTORS.tip), 'a click on an empty place closes the tip').toBeHidden();
    expect(await focusedNow(page), 'the click leaves the focus on the root of the wide picture').toBe('other:svg.cl-mapsvg cl-art wide');
    await page.keyboard.press('Tab');
    expect(await focusedNow(page), 'the next Tab goes to the first hub').toBe(`hub:${BRANCH_IDS[0]}`);
  });
});

// S2d and S2e (test-design A, slice 4, fourth commit): the motion of the picture.
// What moves is read from the page the way the mock was read when it was shot (e2e-mock/shoot-mock.spec.ts): `getAnimations({ subtree: true })` on the root of the picture, and the same
// call on the document, so a transition of the page or of the picture that no rule of the picture names would be seen too. Both calls flush the style, so a transition that a class change
// has just started is counted at once.
interface Motion {
  document: number;
  map: number;
}

async function motionNow(page: Page): Promise<Motion> {
  return page.evaluate((root) => ({ document: document.getAnimations().length, map: document.querySelector(root)?.getAnimations({ subtree: true }).length ?? -1 }), SELECTORS.root);
}

// The pointer comes onto a leaf of a closed branch, and the page is read in the same task that sent the event, so no timer and no frame has run since: what the branch is at that instant is
// what the script did synchronously. With no preference the opening runs on frames (240 ms), so the branch has not started to grow; with `reduce` the script jumps to the end at once.
async function pointerOverALeaf(page: Page, branchId: string): Promise<Motion & { transform: string | null }> {
  return page.evaluate(
    ({ branch, leaf, root }) => {
      const branchElement = document.querySelector(branch);
      const leafElement = branchElement?.querySelector(leaf);
      if (!branchElement || !leafElement) throw new Error(`no leaf on the branch ${branch}`);
      leafElement.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
      return {
        transform: branchElement.getAttribute('transform'),
        document: document.getAnimations().length,
        map: document.querySelector(root)?.getAnimations({ subtree: true }).length ?? -1,
      };
    },
    { branch: SELECTORS.wideBranch(branchId), leaf: SELECTORS.leaf, root: SELECTORS.root },
  );
}

// The keyboard comes onto the hub of a branch in the same way (the focus opens the branch as the pointer does).
async function focusTheHub(page: Page, branchId: string): Promise<Motion & { transform: string | null }> {
  return page.evaluate(
    ({ branch, hub, root }) => {
      const branchElement = document.querySelector(branch);
      const hubElement = branchElement?.querySelector<SVGElement>(hub);
      if (!branchElement || !hubElement) throw new Error(`no hub on the branch ${branch}`);
      hubElement.focus();
      return {
        transform: branchElement.getAttribute('transform'),
        document: document.getAnimations().length,
        map: document.querySelector(root)?.getAnimations({ subtree: true }).length ?? -1,
      };
    },
    { branch: SELECTORS.wideBranch(branchId), hub: SELECTORS.hub, root: SELECTORS.root },
  );
}

test.describe('reduced motion', () => {
  test('under reduce nothing animates after the load, the pointer and the focus, and a branch is at its final size at once; with no preference the same event starts it small and the frames take it to the same size (S2d) @path:map-reduced-motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openStandPage(page, 'default-dark', DESKTOP, false);
    expect(await motionNow(page), 'under reduce no animation and no transition runs after the load').toEqual({ document: 0, map: 0 });

    const pointer = await pointerOverALeaf(page, FIRST_BRANCH);
    expect({ document: pointer.document, map: pointer.map }, 'the pointer on a leaf starts no animation and no transition (the thread lights at once)').toEqual({ document: 0, map: 0 });
    expect(pointer.transform, 'the branch the pointer came to is already at its final size, the same instant').toMatch(/^translate\(.+\) scale\(\d/);
    const final = pointer.transform;

    const focus = await focusTheHub(page, SECOND_BRANCH);
    expect({ document: focus.document, map: focus.map }, 'the focus on a hub starts no animation and no transition').toEqual({ document: 0, map: 0 });
    expect(focus.transform, 'the branch the focus came to is at its final size at once').toMatch(/^translate\(.+\) scale\(\d/);
    expect(await page.locator(SELECTORS.wideBranch(FIRST_BRANCH)).getAttribute('transform'), 'and the branch the pointer left has already gone back to its own size').toBeNull();

    // The control: the same page and the same event with no preference. It starts at its own size and reaches the size the reduced page jumped to, so the "final size" above is the one the frames end on.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openStandPage(page, 'default-dark', DESKTOP, false);
    const running = await motionNow(page);
    expect(running.document, 'with no preference the picture does move after the load (the control: the zero above is the preference, not an empty page)').toBeGreaterThan(0);
    expect(running.map, 'and what moves is inside the picture').toBeGreaterThan(0);
    const started = await pointerOverALeaf(page, FIRST_BRANCH);
    expect(started.transform, 'with no preference the branch has not started to grow at the instant of the event').toBeNull();
    await expect.poll(() => page.locator(SELECTORS.wideBranch(FIRST_BRANCH)).getAttribute('transform'), { message: 'the frames take the branch to the size the reduced page jumped to' }).toBe(final);
  });
});

// S2e: the ceiling of moving things. The core breathes (1), a glint runs along the thread of every branch that has something working, a pulse rings on every leaf that waits (waits for you, waits
// for review), and orbits go round some of the working leaves; the module counts them and stops the orbits when the sum would pass the ceiling (24, `bloom.mjs:287-295` of the mock and the card).
// The `default` scene is the mock's own count; a scene with forty working leaves on three branches and nothing that waits is the case where the orbits alone must meet the ceiling, not pass it.
const provenance = JSON.parse(readFileSync(resolve(MOCK_PROVENANCE_FILE), 'utf8')) as MockProvenance;
const MOTION_CEILING = 24;
const BUSY = fixture('busy').model.nodes;
const BUSY_BRANCHES = BUSY.filter((node) => node.parent === BUSY[0]?.id);

test.describe('the ceiling of moving things', () => {
  test('the busy scene is what the test says: forty working leaves on at most three branches and nothing that waits (the control of S2e)', () => {
    const leaves = BUSY.filter((node) => BUSY_BRANCHES.some((branch) => branch.id === node.parent));
    expect(leaves.filter((node) => node.state === 'working').length, 'working leaves').toBe(40);
    expect(BUSY.filter((node) => node.state === 'waiting' || node.state === 'review'), 'no node waits').toEqual([]);
    expect(BUSY_BRANCHES.length, 'branches').toBeLessThanOrEqual(3);
  });

  for (const viewport of [DESKTOP, PHONE]) {
    test(`the default scene moves exactly what the mock moved, and the busy scene moves exactly the ceiling, at ${viewport.width} px (S2e) @path:map-motion-ceiling`, async ({ page }) => {
      const mock = provenance.shots.find((shot) => shot.scene === 'default' && shot.theme === 'dark' && shot.viewport.width === viewport.width);
      if (!mock) throw new Error(`the mock was not shot at ${viewport.width} px`);
      await openStandPage(page, 'default-dark', viewport, false);
      expect((await motionNow(page)).map, 'the default scene: the animations under the root = the count the mock was shot with').toBe(mock.animations);

      await openStandPage(page, 'busy-dark', viewport, false);
      const busy = await motionNow(page);
      expect(busy.map, 'forty working leaves: the glints, the pulses and the orbits fill the ceiling and stop at it').toBe(MOTION_CEILING);
      expect(busy.document, 'and nothing else on the page moves').toBe(MOTION_CEILING);
    });
  }
});

// S2g and S2f (test-design A, slice 4, fifth commit): the hit pads of the leaves and the touch on the compact picture.
// A pad is the transparent circle round a leaf that the pointer and the finger land on (`.lhit`); the script grows the pads of an open cluster to 24.8 px (12.4 px of radius on the screen) and
// opens the cluster far enough that neighbouring pads do not run into each other (WCAG 2.2 SC 2.5.8, README 3.3: the 24 px were so far only a calculation). The test measures them on the page:
// the box of every pad on the screen, not the radius of the script, so a wrong scale of the picture would show too. The names (the branch, its leaves) come from the fixture of the page.
const PAD_MIN_PX = 24;

interface Pad {
  leaf: string;
  width: number;
  height: number;
  x: number;
  y: number;
}

async function padsOf(page: Page, svgSelector: string, branchId: string): Promise<Pad[]> {
  return page.locator(`${svgSelector} [data-cl-branch="${branchId}"]`).evaluate(
    (branch, hit) =>
      [...branch.querySelectorAll(hit)].map((pad) => {
        const box = pad.getBoundingClientRect();
        return { leaf: pad.closest('.lf')?.getAttribute('data-lf') ?? '', width: box.width, height: box.height, x: box.x + box.width / 2, y: box.y + box.height / 2 };
      }),
    SELECTORS.hit,
  );
}

function closestPair(pads: Pad[]): { distance: number; pair: string } {
  let closest = { distance: Number.POSITIVE_INFINITY, pair: '' };
  pads.forEach((a, i) => {
    for (const b of pads.slice(i + 1)) {
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (distance < closest.distance) closest = { distance, pair: `${a.leaf} and ${b.leaf}` };
    }
  });
  return closest;
}

// A cluster that is open: every pad is at least 24 x 24 and no two centres are closer than 24 px. `leaves` is what the branch draws, so a pad missing from the measure shows as a count.
function expectPadsOfAnOpenCluster(pads: Pad[], leaves: number, where: string): void {
  expect(pads.length, `${where}: one pad per leaf of the branch (a branch measured with a pad too few would pass for nothing)`).toBe(leaves);
  expect(leaves, `${where}: a branch of one leaf has no distance to measure`).toBeGreaterThanOrEqual(2);
  for (const pad of pads) {
    expect(pad.width, `${where}: the pad of ${pad.leaf} is at least ${PAD_MIN_PX} px wide`).toBeGreaterThanOrEqual(PAD_MIN_PX);
    expect(pad.height, `${where}: the pad of ${pad.leaf} is at least ${PAD_MIN_PX} px high`).toBeGreaterThanOrEqual(PAD_MIN_PX);
  }
  const closest = closestPair(pads);
  expect(closest.distance, `${where}: no two centres closer than ${PAD_MIN_PX} px (the closest are ${closest.pair})`).toBeGreaterThanOrEqual(PAD_MIN_PX);
}

const viewBoxNow = (page: Page): Promise<number[]> =>
  page.locator(SELECTORS.compactSvg).evaluate((svg: SVGSVGElement) => [svg.viewBox.baseVal.x, svg.viewBox.baseVal.y, svg.viewBox.baseVal.width, svg.viewBox.baseVal.height]);

// The viewBox moves for a few frames after a zoom; it has settled when two reads 150 ms apart agree.
async function viewBoxSettled(page: Page): Promise<number[]> {
  let previous = '';
  await expect.poll(async () => {
    const now = JSON.stringify(await viewBoxNow(page));
    const same = now === previous;
    previous = now;
    return same;
  }, { message: 'the viewBox of the compact picture stops moving', intervals: [150], timeout: 10_000 }).toBe(true);
  return JSON.parse(previous) as number[];
}

// A finger or a pointer on a cluster of the picture a phone shows. Before the zoom the leaves and the hub of the compact picture take no events (art.ts: `.compact:not(.zoomed) .lf, .hubb`),
// so what the finger meets is the glow of the branch, which sits on the branch; the test touches the place of the hub, as a person does, and lets the page decide who answers.
async function touchPlaceOfTheHub(page: Page, branchId: string): Promise<{ x: number; y: number }> {
  const box = await page.locator(`${SELECTORS.compactSvg} [data-cl-branch="${branchId}"]`).locator(SELECTORS.hub).boundingBox();
  if (!box) throw new Error(`the hub of ${branchId} has no box on the compact picture`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test.describe('the hit pads of an open cluster (WCAG 2.5.8)', () => {
  test('at 1440 px the pads of an open cluster are 24 px and the centres are 24 px apart (S2g) @path:map-hit-pads-24px', async ({ page }) => {
    await openStandPage(page, 'default-dark', DESKTOP, false);
    const leaves = await page.locator(SELECTORS.wideBranch(FIRST_BRANCH)).locator(SELECTORS.leaf).count();
    const closed = await padsOf(page, SELECTORS.wideSvg, FIRST_BRANCH);
    expect(Math.min(...closed.map((pad) => pad.width)), 'the control: a closed cluster has pads under 24 px, so the pads measured below are the script\'s work').toBeLessThan(PAD_MIN_PX);
    await hoverLeafOfBranch(page, FIRST_BRANCH);
    expectPadsOfAnOpenCluster(await padsOf(page, SELECTORS.wideSvg, FIRST_BRANCH), leaves, '1440');
  });

  test('at 390 px the pads of a cluster the picture has zoomed onto are 24 px and the centres are 24 px apart (S2g) @path:map-hit-pads-24px', async ({ page }) => {
    await openStandPage(page, 'default-dark', PHONE, false);
    const leaves = await page.locator(`${SELECTORS.compactSvg} [data-cl-branch="${FIRST_BRANCH}"]`).locator(SELECTORS.leaf).count();
    const closed = await padsOf(page, SELECTORS.compactSvg, FIRST_BRANCH);
    expect(Math.min(...closed.map((pad) => pad.width)), 'the control: before the zoom the pads are under 24 px').toBeLessThan(PAD_MIN_PX);
    const place = await touchPlaceOfTheHub(page, FIRST_BRANCH);
    await page.mouse.click(place.x, place.y);
    await expect(page.locator(SELECTORS.zoomOut), 'the click on the cluster zooms onto it and shows the button for the whole map').toBeVisible();
    await viewBoxSettled(page);
    expectPadsOfAnOpenCluster(await padsOf(page, SELECTORS.compactSvg, FIRST_BRANCH), leaves, '390 after the zoom');
  });
});

// S2f: the same picture under a finger. A touch on a cluster zooms the viewBox onto it and shows "Whole map"; on a leaf the first touch shows its tip and does not activate it, the second touch on the
// same leaf does (a click that reaches the page with the card of the leaf); Escape and the button give the whole map back. The card of a leaf is read from `data-card`, which the page's own click
// would use (the stand has no card to open): a listener on the document in the bubbling phase sees a click only when the picture let it through, so a click the picture held back is not counted.
async function listenForCardClicks(page: Page): Promise<void> {
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { __cardClicks: string[] }).__cardClicks = seen;
    document.addEventListener('click', (event) => {
      const card = (event.target as Element | null)?.closest('[data-card]')?.getAttribute('data-card');
      if (card) seen.push(card);
    });
  });
}

const cardClicksSoFar = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { __cardClicks: string[] }).__cardClicks);

async function touchIntoTheBranch(page: Page): Promise<number[]> {
  await openStandPage(page, 'default-dark', PHONE, false);
  await listenForCardClicks(page);
  const before = await viewBoxNow(page);
  const place = await touchPlaceOfTheHub(page, FIRST_BRANCH);
  await page.touchscreen.tap(place.x, place.y);
  await expect(page.locator(SELECTORS.zoomOut), 'a touch on a cluster shows the button for the whole map').toBeVisible();
  const zoomed = await viewBoxSettled(page);
  expect(zoomed, 'and moves the viewBox onto the cluster').not.toEqual(before);
  expect(zoomed[2], 'the picture is closer: a narrower part of the scene').toBeLessThan(before[2] ?? 0);
  return before;
}

function expectViewBoxBack(now: number[], before: number[], what: string): void {
  now.forEach((value, index) => expect(value, `${what}: ${['x', 'y', 'width', 'height'][index]} of the viewBox is the whole map's`).toBeCloseTo(before[index] ?? Number.NaN, 0));
}

test.describe('the touch on the compact picture', () => {
  test.use({ hasTouch: true });

  test('a touch on a cluster zooms onto it, the first touch on a leaf shows its tip and holds the card back, the second touch on the same leaf lets the card through (S2f) @path:map-touch-zoom-tip-card', async ({ page }) => {
    await touchIntoTheBranch(page);
    expect(await cardClicksSoFar(page), 'the touch that zoomed did not open a card').toEqual([]);
    const leaf = page.locator(`${SELECTORS.compactSvg} [data-cl-branch="${FIRST_BRANCH}"]`).locator(`${SELECTORS.leaf}[data-card]`).first();
    const card = await leaf.getAttribute('data-card');
    const tipWords = splitTip((await leaf.getAttribute('data-tip')) ?? '');
    if (!card) throw new Error('the first leaf with a card has no card');
    const tipHead = page.locator(SELECTORS.tip).locator(SELECTORS.tipHead);
    await expect(tipHead, 'the zoom shows the tip of the branch first, not the leaf\'s').not.toHaveText(tipWords[0] ?? '');

    await leaf.tap();
    await expect(page.locator(SELECTORS.tip), 'the first touch on a leaf shows its tip').toBeVisible();
    await expect(tipHead, 'the tip is the leaf\'s: its first line is the first part of data-tip').toHaveText(tipWords[0] ?? '');
    expect(await cardClicksSoFar(page), 'and holds the click back: no card yet').toEqual([]);

    await leaf.tap();
    expect(await cardClicksSoFar(page), 'the second touch on the same leaf lets the click through with the card of the leaf').toEqual([card]);
  });

  // The tip is the touch's own (Q-5 of N4). In Chromium a touch focuses a leaf and `focusin` shows the same tip as `pointerdown` does, so the test of the first touch cannot tell the two apart (mutant
  // T3, `showTip` taken out of `pointerdown`, lived through it). After the first Escape has closed the tip the focus stays on the leaf: the next touch on it moves no focus, no `focusin` comes, and
  // only `pointerdown` can show the tip. A browser whose touch does not focus a leaf goes the same way.
  test('after the first Escape closed the tip, a touch on the same leaf, which keeps the focus, shows the tip again by itself and holds the card back, the next touch lets the card through (S2f) @path:map-touch-tip-again-after-escape', async ({ page }) => {
    await touchIntoTheBranch(page);
    const leaf = page.locator(`${SELECTORS.compactSvg} [data-cl-branch="${FIRST_BRANCH}"]`).locator(`${SELECTORS.leaf}[data-card]`).first();
    const card = await leaf.getAttribute('data-card');
    const tipWords = splitTip((await leaf.getAttribute('data-tip')) ?? '');
    if (!card) throw new Error('the first leaf with a card has no card');
    const tipHead = page.locator(SELECTORS.tip).locator(SELECTORS.tipHead);

    await leaf.tap();
    await expect(page.locator(SELECTORS.tip), 'the first touch shows the tip').toBeVisible();
    await expect(leaf, 'and leaves the focus on the leaf').toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator(SELECTORS.tip), 'the first Escape closes the tip').toBeHidden();
    await expect(leaf, 'and the focus stays on the leaf').toBeFocused();

    await page.evaluate(() => {
      const w = window as unknown as { __focusins: number };
      w.__focusins = 0;
      document.addEventListener('focusin', () => { w.__focusins += 1; }, true);
    });
    await leaf.tap();
    await expect(page.locator(SELECTORS.tip), 'the touch on the focused leaf shows the tip again').toBeVisible();
    await expect(tipHead, 'the tip is the leaf\'s: its first line is the first part of data-tip').toHaveText(tipWords[0] ?? '');
    expect(await cardClicksSoFar(page), 'and holds the click back: no card yet').toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { __focusins: number }).__focusins), 'no focusin: the tip is the touch\'s own').toBe(0);
    await expect(leaf, 'the focus did not move').toBeFocused();

    await leaf.tap();
    expect(await cardClicksSoFar(page), 'the next touch on the same leaf lets the click through with the card of the leaf').toEqual([card]);
  });

  test('Escape gives the whole map back: the first closes the tip, the second zooms out (S2f) @path:map-touch-zoom-out-by-escape', async ({ page }) => {
    const before = await touchIntoTheBranch(page);
    const leaf = page.locator(`${SELECTORS.compactSvg} [data-cl-branch="${FIRST_BRANCH}"]`).locator(`${SELECTORS.leaf}[data-card]`).first();
    await leaf.tap();
    await expect(page.locator(SELECTORS.tip)).toBeVisible();
    await expect(leaf, 'the touch left the focus on the leaf, where the keys of a keyboard on the phone go').toBeFocused();

    await page.keyboard.press('Escape');
    await expect(page.locator(SELECTORS.tip), 'the first Escape closes the tip').toBeHidden();
    expect(await viewBoxSettled(page), 'and leaves the view where it is').not.toEqual(before);
    await expect(page.locator(SELECTORS.zoomOut), 'and the button for the whole map').toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator(SELECTORS.zoomOut), 'the second Escape hides the button for the whole map').toBeHidden();
    await expect.poll(async () => (await viewBoxNow(page))[2], { message: 'the view comes back to the whole width of the scene' }).toBeCloseTo(before[2] ?? 0, 0);
    expectViewBoxBack(await viewBoxSettled(page), before, 'the second Escape');
    await expect(page.locator(SELECTORS.tip), 'and no tip of a branch is left on the whole map (read after the view has come back, not before)').toBeHidden();
    // Where the focus goes (WAI-ARIA APG: it stays visible and moves logically; it does not fall to the body or stay on a leaf of a cluster that is no longer open): onto the node of the branch,
    // and the node shows it (WCAG 2.4.7).
    const node = page.locator(`${SELECTORS.compactSvg} [data-cl-branch="${FIRST_BRANCH}"]`).locator(SELECTORS.hub);
    await expect(node, 'the focus is on the node of the branch that was zoomed').toBeFocused();
    expect(await node.evaluate((element) => element.matches(':focus-visible')), 'and the node shows the focus ring').toBe(true);
  });

  // The race (Q-4 of N4): the key comes while the zoom of the focus is still running (the clock of the page is stopped, so the frames have not run). The first zoom's end would show the tip it
  // kept for the branch, and the zoom out must not leave it behind: after the frames have run, the whole map is back, the button is gone, no tip, the focus on the node.
  test('Escape pressed before the zoom has ended still gives the whole map back and leaves no tip (S2f) @path:map-keys-compact-zoom-out-by-escape', async ({ page }) => {
    await openStandPage(page, 'default-dark', PHONE);
    await addGuards(page);
    const clockNow = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(clockNow + 1000);
    const before = await viewBoxNow(page);
    await page.locator('[data-test-guard="before"]').focus();
    await page.keyboard.press('Tab');
    expect(await focusedNow(page), 'the first Tab is the node of the first branch').toBe(`hub:${FIRST_BRANCH}`);
    await expect(page.locator(SELECTORS.zoomOut), 'the control: the zoom has started (the button is there)').toBeVisible();
    expect(await viewBoxNow(page), 'and the frames have not run (the view is still the whole map\'s), so the key comes in the middle of the zoom').toEqual(before);

    await page.keyboard.press('Escape');
    await page.clock.runFor(1000);
    await expect(page.locator(SELECTORS.zoomOut), 'the button for the whole map is gone').toBeHidden();
    expectViewBoxBack(await viewBoxNow(page), before, 'after the frames have run');
    await expect(page.locator(SELECTORS.tip), 'no tip is left on the whole map').toBeHidden();
    await expect(page.locator(`${SELECTORS.compactSvg} [data-cl-branch="${FIRST_BRANCH}"]`).locator(SELECTORS.hub), 'the focus is on the node').toBeFocused();
  });

  test('the button for the whole map gives the whole map back (S2f) @path:map-touch-zoom-out-by-button', async ({ page }) => {
    const before = await touchIntoTheBranch(page);
    await page.locator(SELECTORS.zoomOut).tap();
    await expect(page.locator(SELECTORS.zoomOut), 'the button goes away').toBeHidden();
    await expect.poll(async () => (await viewBoxNow(page))[2], { message: 'the view comes back to the whole width of the scene' }).toBeCloseTo(before[2] ?? 0, 0);
    expectViewBoxBack(await viewBoxSettled(page), before, 'the button');
    await expect(page.locator(SELECTORS.tip), 'and no tip is left on the whole map').toBeHidden();
  });
});
