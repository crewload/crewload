import { expect, test, type Locator, type Page } from '@playwright/test';
import { STRINGS } from '../src/strings.js';
import { SELECTORS } from './map-contract.js';
import { agent, startStand, type Stand, type StandOptions } from './server.js';

// The session card of card N6a (design C2, C3, C4, C8, C13; decision Q-2 D5 of the director): the drawer each leaf of the map and each button of
// the panel opens, the keys and the "×" that close it, and where the focus goes then (WAI-ARIA APG Dialog: to the element that opened it, else
// to another element of the same work). The drawers are drawn by the server; only their script is under test here. Linux only: the container
// of scripts/e2e-linux.sh. The mouse on a leaf (C1) and the touch (C11) need the hand of PG-9 and come with the next slice.

const POLL = 15_000; // the poll of 10 s and the time to read the answer
const NO_NOTIFY = { CREWLOAD_NOTIFY: '0' };
const DRAWER = 'aside.cl-drawer';

let stand: Stand | undefined;
let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
});
test.afterEach(async () => {
  await stand?.stop();
  stand = undefined;
  expect(errors, 'no error on the page').toEqual([]);
});

async function open(page: Page, options: StandOptions, folders: number): Promise<Stand> {
  stand = await startStand({ env: NO_NOTIFY, ...options });
  await page.goto(stand.url);
  await expect(page.locator(`${SELECTORS.wideSvg} ${SELECTORS.hub}`)).toHaveCount(folders, { timeout: POLL });
  return stand;
}

// The leaf of the only session of the folder `name` in the wide picture: its branch carries `aria-label` "Folder <name>".
function leafOf(page: Page, name: string): Locator {
  return page.locator(`${SELECTORS.wideSvg} g.br[aria-label="Folder ${name}"] ${SELECTORS.leaf}[data-card]`);
}

// From the hub of the folder, the arrow moves to its first leaf (the roving tabindex of the map); the leaf has the focus then.
async function toLeaf(page: Page, name: string): Promise<string> {
  await page.locator(`${SELECTORS.wideSvg} g.br[aria-label="Folder ${name}"] ${SELECTORS.hub}`).focus();
  await page.keyboard.press('ArrowRight');
  const leaf = leafOf(page, name);
  await expect(leaf, `the arrow puts the focus on the leaf of ${name}`).toBeFocused();
  return (await leaf.getAttribute('data-card')) ?? '';
}

const shown = (page: Page): Locator => page.locator(`${DRAWER}:not([hidden])`);
const closer = (page: Page): Locator => shown(page).locator('[data-close]');

// What has the focus, read once: the key it carries if any, and whether it sits in the drawers, the map or nowhere.
const focus = (page: Page): Promise<{ card: string | null; where: string }> =>
  page.evaluate(() => {
    const el = document.activeElement;
    const where = !el || el === document.body ? 'body' : el.closest('#cards') ? 'cards' : el.closest('#card') ? 'map' : el.closest('#wf') ? 'panel' : 'other';
    return { card: el?.getAttribute('data-card') ?? null, where };
  });

test('C2 + C13a: Enter on a leaf opens its card with the focus on "×", Esc closes it and the focus comes back to the leaf, Space opens it too', async ({ page }) => {
  await open(page, { sessions: [agent('web', 'busy', 1), agent('api', 'busy', 2)] }, 2);
  const key = await toLeaf(page, 'web');
  await expect(shown(page), 'no card is open before a key').toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(shown(page), 'Enter on the leaf opens one card').toHaveCount(1);
  await expect(shown(page)).toHaveAttribute('data-card-id', key);
  await expect(shown(page)).toHaveAttribute('aria-label', `${STRINGS.cardAria}web`);
  await expect(closer(page), 'the focus moves to "×" inside the card (APG)').toBeFocused();
  await page.keyboard.press('Escape');
  await expect(shown(page), 'Esc closes the card').toHaveCount(0);
  expect(await focus(page), 'the focus comes back to the leaf that opened the card').toEqual({ card: key, where: 'map' });
  await page.keyboard.press(' ');
  await expect(shown(page), 'Space on the leaf opens the card').toHaveAttribute('data-card-id', key);
  await expect(closer(page)).toBeFocused();
  expect(await page.evaluate(() => window.scrollY), 'Space does not scroll the page').toBe(0);
});

test('C3: "×" closes the card; a second leaf opened over the first leaves one card, the second one', async ({ page }) => {
  await open(page, { sessions: [agent('web', 'busy', 1), agent('api', 'busy', 2)] }, 2);
  const web = await toLeaf(page, 'web');
  await page.keyboard.press('Enter');
  await closer(page).click();
  await expect(shown(page), '"×" closes the card').toHaveCount(0);
  expect(await focus(page), 'and the focus comes back to the leaf').toEqual({ card: web, where: 'map' });
  await page.keyboard.press('Enter');
  await expect(shown(page)).toHaveAttribute('data-card-id', web);
  const api = await toLeaf(page, 'api');
  await page.keyboard.press('Enter');
  await expect(shown(page), 'one card is open').toHaveCount(1);
  await expect(shown(page), 'the card of the second leaf').toHaveAttribute('data-card-id', api);
  expect(api).not.toBe(web);
});

test('C4 + C13c: the button of each row of "Waiting for you" opens the card of its own session; "×" puts the focus back on that button', async ({ page }) => {
  await open(page, { sessions: [agent('api', 'waiting', 1), agent('ops', 'waiting', 2)] }, 2);
  const buttons = page.locator('#wf li [data-card]');
  await expect(buttons, 'a button in each row').toHaveCount(2);
  await expect(buttons.first()).toHaveText(STRINGS.openCard);
  const row = page.locator('#wf li').filter({ has: page.locator('b', { hasText: /^ops$/ }) });
  await row.locator('[data-card]').click();
  await expect(shown(page), 'the button opens one card').toHaveCount(1);
  await expect(shown(page)).toHaveAttribute('aria-label', `${STRINGS.cardAria}ops`);
  const key = await leafOf(page, 'ops').getAttribute('data-card');
  await expect(shown(page), 'the card of the button is the card of the leaf of the same session').toHaveAttribute('data-card-id', key ?? '');
  await expect(shown(page).locator('.tfu-badge')).toHaveText(STRINGS.stateWord.waiting);
  await expect(shown(page).locator('h2')).toHaveText(STRINGS.cardWaitingTitle);
  const text = (await shown(page).textContent()) ?? '';
  for (const word of ['synthetic question', 'synthetic name']) expect(text, `the card does not say ${JSON.stringify(word)}`).not.toContain(word);
  await expect(closer(page)).toBeFocused();
  await closer(page).click();
  await expect(shown(page)).toHaveCount(0);
  expect(await focus(page), 'the focus comes back to the button that opened the card').toEqual({ card: key, where: 'panel' });
});

test('C13d: Esc while the focus is outside the card closes it and leaves the focus where it is', async ({ page }) => {
  await open(page, { sessions: [agent('api', 'waiting', 1)] }, 1);
  await page.locator('#wf li [data-card]').click();
  await expect(closer(page)).toBeFocused();
  // The drawer stands over the right column (`position: fixed`), so the click goes to the name in the header, above the drawer.
  await page.locator('.cl-wordmark').click();
  expect((await focus(page)).where, 'a click on the name in the header takes the focus out of the card').toBe('body');
  await page.keyboard.press('Escape');
  await expect(shown(page), 'Esc closes the card').toHaveCount(0);
  expect((await focus(page)).where, 'the focus did not move').toBe('body');
});

test('C8: the card of a session that leaves the frame closes, and the focus goes to the first stop of the map', async ({ page }) => {
  const live = await open(page, { sessions: [agent('web', 'busy', 1), agent('api', 'busy', 2)] }, 2);
  await toLeaf(page, 'api');
  await page.keyboard.press('Enter');
  await expect(closer(page)).toBeFocused();
  live.setSessions([agent('web', 'busy', 1)]);
  await expect(page.locator(`${SELECTORS.wideSvg} ${SELECTORS.hub}`), 'the folder of the session left the map').toHaveCount(1, { timeout: POLL });
  await expect(shown(page), 'its card closed').toHaveCount(0);
  await expect(page.locator(DRAWER), 'and is gone from the page').toHaveCount(1);
  await expect
    .poll(() => page.evaluate(() => {
      const el = document.activeElement;
      return el !== null && el.matches('#card [tabindex="0"]') && el.getClientRects().length > 0;
    }), {
      message: 'the focus is on the first stop of Tab of the map, in the picture shown',
    })
    .toBe(true);
});
