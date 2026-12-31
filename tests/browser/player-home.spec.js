import { test, expect } from './fixtures.js';
test('Player Home lists the formats; TRIACE and Ladder open with All Formats always visible', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('heading', { name: 'Player Home' })).toBeVisible();
  await expect(page.getByText('Coming Soon', { exact: true })).toHaveCount(1);
  await expect(page.getByRole('link', { name: /^Active KOC/ })).toHaveAttribute('href', '/koc/');   // KOC is its own page; the Coming Soon card (PO) is not a link
  await page.getByRole('link', { name: /Active TRIACE 2.0/ }).click();
  await expect(page).toHaveURL(/\/triace\/$/);
  await expect(page.locator('.court-art')).toBeVisible();
  await expect(page.getByRole('navigation', {name:'Club'})).toBeVisible();
  await page.getByRole('link', { name: 'All Formats', exact: true }).click();
  await page.getByRole('link', { name: /Active Singles Ladder/ }).click();
  await expect(page).toHaveURL(/\/ladder$/);
  await expect(page.getByRole('heading', { name: 'Singles Ladder', exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Ladder navigation' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'All Formats', exact: true })).toBeVisible();
});
test('direct URLs work on refresh; PO is reserved', async ({ page }) => {
  for (const [path, heading] of [['/home', 'Player Home'], ['/ladder', 'Singles Ladder'], ['/ladder/rules', 'Singles Ladder'], ['/po', /PO is coming soon/]]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
  }
  await page.goto('/rules');
  await expect(page.getByText('Official tournament rules').first()).toBeVisible();
});
test('existing TRIACE pages still open from their own navigation', async ({ page }) => {
  await page.goto('/rules');
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  for (const [link, url] of [['Tier list', /\/tiers$/], ['League', /\/league$/], ['Players', /\/players$/], ['Rankings', /\/rankings$/], ['Champions', /\/champions$/]]) {
    await nav.getByRole('link', { name: link }).click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole('link', { name: 'All Formats', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  }
  await page.goto('/captain');
  await expect(page.getByRole('form', { name: 'Captain sign in' })).toBeVisible();
});
test('admin login opens Player Home with organizer navigation', async ({ page }) => {
  await page.goto('/admin/login');
  await page.getByLabel('Username or email').fill('reddi2026');
  await page.getByLabel('Password', { exact: true }).fill('local-e2e-test-password');
  await page.getByRole('button', { name: 'Sign in ↗', exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('link', { name: 'Ladder admin dashboard →' })).toBeVisible();
  await page.getByRole('link', { name: 'TRIACE organizer dashboard →' }).click();
  await expect(page).toHaveURL(/\/admin$/);
});

test('season shortcuts keep the schedule and score links working', async ({ page }) => {
  await page.goto('/schedule?group=B');
  await expect(page).toHaveURL(/\/triace\/schedule\.html\?group=B$/);
  await expect(page.getByRole('heading', {name:'Schedule',level:1})).toBeVisible();
  await page.goto('/scoring');
  await expect(page).toHaveURL(/\/triace\/scoring\.html$/);
  await expect(page.getByRole('heading', {name:'Enter score',level:1})).toBeVisible();
});
