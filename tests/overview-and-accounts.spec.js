// Problems 6 and 7: deleted categories on the Overview, and the account filter.
import { test, expect, sample, entry, KEY } from './helpers.js';

const amounts = async (app) => (await app.page.locator('.cat-row .amt').allTextContents()).map((t) => Number(t.replace(/[^\d.]/g, '')) || 0);

test('6: spending in deleted or missing categories is listed, so the list adds up to the total', async ({ app }) => {
  const d = sample({ transactions: [entry({ amount: 1000 }), entry({ amount: 2500, categoryId: 'old' }), entry({ amount: 300, categoryId: 'missing' }), entry({ amount: 200, categoryId: null })] });
  d.categories.push({ id: 'old', type: 'expense', name: 'Hobby', icon: 'ticket', archived: true }, { id: 'unused', type: 'expense', name: 'Unused', icon: 'tag', archived: true });
  await app.open(d);
  await expect(app.page.locator('.chart-center .exp')).toHaveText('$40');
  expect((await amounts(app)).reduce((a, b) => a + b, 0)).toBe(40);
  await expect(app.page.locator('.cat-row', { hasText: 'Hobby' })).toContainText('$25');
  await expect(app.page.locator('.cat-row', { hasText: 'Uncategorised' })).toContainText('$5');
  await expect(app.page.locator('.cat-row', { hasText: 'Unused' })).toHaveCount(0);
  // Nothing can be added to a deleted category by tapping it.
  await app.page.locator('.cat-row', { hasText: 'Hobby' }).click();
  await expect(app.sheet()).toHaveCount(0);
});

test('6: deleting a used category keeps its spending on the Overview', async ({ app }) => {
  await app.open(sample({ transactions: [entry()] }));
  await app.tab('settings');
  await app.action('delete-cat').first().click();
  await app.tab('home');
  await expect(app.page.locator('.cat-row', { hasText: 'Food' })).toContainText('$10');
});

const addsToRealAccount = async (app) => {
  await app.tab('home');
  await expect(app.page.locator('.label-sub')).toHaveCount(0);
  await app.action('new-txn').click();
  await app.keys('5'); await app.sheet().locator('.pick').first().click(); await app.save();
  await expect(app.sheet()).toHaveCount(0);
  const { accounts, transactions } = await app.saved();
  expect(accounts.map((a) => a.id)).toContain(transactions.at(-1).accountId);
};

test('7: erasing resets the account filter', async ({ app }) => {
  await app.open(sample({ transactions: [entry()] }));
  await app.filterAccount('Card');
  await app.tab('settings');
  await app.action('erase').click();
  await expect(app.toast()).toHaveText('All data erased');
  await addsToRealAccount(app);
});

test('7: restoring resets the account filter', async ({ app }) => {
  await app.open(sample({ transactions: [entry()] }));
  await app.filterAccount('Card');
  const other = JSON.parse(JSON.stringify(sample()).replaceAll('"cash"', '"cash2"').replaceAll('"card"', '"card2"'));
  await app.restoreFile(other);
  await expect(app.toast()).toHaveText('Backup restored');
  await addsToRealAccount(app);
});

test('7: starting fresh resets the account filter', async ({ app, context }) => {
  await app.open(sample({ transactions: [entry()] }));
  await app.filterAccount('Card');
  // The recovery screen can only follow a filter if the saved data is damaged while the app is open.
  const other = await context.newPage();
  await other.goto(`${app.site.origin}/blank`);
  await other.evaluate((k) => localStorage.setItem(k, '{damaged'), KEY);
  await app.action('start-fresh').click();
  await expect(app.toast()).toHaveText('Started with empty data');
  await addsToRealAccount(app);
});
