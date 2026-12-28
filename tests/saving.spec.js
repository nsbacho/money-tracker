// Problems 8 and 9: saving that fails, and two open tabs.
import { test, expect, App, sample, entry, rule, TODAY } from './helpers.js';

test('8: a failed save keeps the form, and a retry adds one entry', async ({ app }) => {
  await app.open(sample());
  await app.fillExpense({ amount: '12.5', note: 'Coffee beans' });
  await app.failSaves(true);
  await app.save();
  await expect.poll(() => app.dialogs.length).toBe(1);
  expect(app.dialogs[0]).toContain('Could not save');
  await expect(app.toast()).toHaveCount(0);
  await expect(app.field('note')).toHaveValue('Coffee beans');
  await expect(app.page.locator('.calc-expr')).toHaveText('12.5');
  await expect(app.sheet().locator('.pick.selected')).toHaveText('Food');
  await app.save(); // still failing
  await expect.poll(() => app.dialogs.length).toBe(2);
  await app.failSaves(false);
  await app.save();
  await expect(app.toast()).toHaveText('Expense added');
  expect((await app.saved()).transactions).toMatchObject([{ amount: 1250, note: 'Coffee beans' }]);
});

test('8: after a failed save, cancelling leaves nothing behind', async ({ app }) => {
  await app.open(sample());
  await app.fillExpense();
  await app.failSaves(true);
  await app.save();
  await app.action('close-sheet').last().click();
  await app.tab('list');
  await expect(app.action('edit-txn')).toHaveCount(0);
});

test('8: a failed edit, delete, account or recurring payment is not half-saved', async ({ app }) => {
  await app.open(sample({ transactions: [entry({ note: 'Before' })] }));
  const before = await app.raw();
  await app.failSaves(true);
  await app.tab('list');
  await app.action('edit-txn').click();
  await app.field('note').fill('After'); await app.save();
  await expect(app.field('note')).toHaveValue('After');
  await app.action('delete-txn').click();
  await app.action('close-sheet').last().click();
  await expect(app.action('edit-txn')).toContainText('Before');

  await app.tab('settings');
  await app.action('new-acc').click();
  await app.field('name').fill('Savings'); await app.save();
  await expect(app.field('name')).toHaveValue('Savings');
  await app.action('close-sheet').last().click();
  await expect(app.page.getByText('Savings')).toHaveCount(0);

  await app.tab('recurring');
  await app.action('new-rule').click();
  await app.keys('9'); await app.pick('Rent'); await app.setDate('start', '2026-02-01'); await app.save();
  await expect(app.page.locator('.calc-expr')).toHaveText('9');
  await app.failSaves(false);
  await app.save();
  await expect(app.toast()).toHaveText('Added 2 recurring entries');
  const { transactions, recurring } = await app.saved();
  expect(recurring).toHaveLength(1);
  expect(transactions).toHaveLength(3);
  expect(JSON.stringify(transactions[0])).toBe(JSON.stringify(JSON.parse(before).transactions[0]));
});

test('8: a failed erase keeps everything', async ({ app }) => {
  await app.open(sample({ transactions: [entry({ note: 'Keep me' })] }));
  await app.failSaves(true);
  await app.tab('settings');
  await app.action('erase').click();
  await app.tab('list');
  await expect(app.action('edit-txn')).toContainText('Keep me');
});

const twoTabs = async (app, context, seed) => {
  await app.open(seed);
  const second = new App(await context.newPage(), app.site);
  await second.launch();
  return second;
};

test('9: entries added in two open tabs are both kept', async ({ app, context }) => {
  const second = await twoTabs(app, context, sample());
  await second.fillExpense({ note: 'From tab 2' }); // the form is already open...
  await app.addExpense({ note: 'From tab 1' }); // ...when the other tab saves
  await second.save();
  await expect(second.sheet()).toHaveCount(0);
  await app.addExpense({ note: 'Tab 1 again' });
  expect((await app.saved()).transactions.map((t) => t.note)).toEqual(['From tab 1', 'From tab 2', 'Tab 1 again']);
  await second.tab('list');
  await expect(second.action('edit-txn')).toHaveCount(3); // shown without reloading
});

test('9: editing in one tab and changing settings in the other keeps both', async ({ app, context }) => {
  const second = await twoTabs(app, context, sample({ transactions: [entry({ note: 'Old' })] }));
  await second.tab('settings');
  await app.tab('list');
  await app.action('edit-txn').click();
  await app.field('note').fill('New'); await app.save();
  await expect(app.sheet()).toHaveCount(0);
  await second.page.locator('[data-change="currency"]').selectOption('EUR');
  expect(await app.saved()).toMatchObject({ settings: { currency: 'EUR' }, transactions: [{ note: 'New' }] });
});

test('9: saving an edit after the other tab deleted the entry keeps what was typed', async ({ app, context }) => {
  const second = await twoTabs(app, context, sample({ transactions: [entry({ note: 'Old' })] }));
  await second.tab('list');
  await second.action('edit-txn').click();
  await second.field('note').fill('Still wanted');
  await app.tab('list');
  await app.action('edit-txn').click();
  await app.action('delete-txn').click();
  await expect(app.action('edit-txn')).toHaveCount(0);
  await second.save();
  await expect(second.sheet()).toHaveCount(0);
  expect((await app.saved()).transactions).toMatchObject([{ note: 'Still wanted' }]);
});

test('9: a form left open while the other tab erases asks for a new account and category', async ({ app, context }) => {
  const second = await twoTabs(app, context, sample({ transactions: [entry()] }));
  await second.fillExpense({ amount: '30', note: 'Typed before the erase' });
  await app.tab('settings');
  await app.action('erase').click();
  await expect(app.toast()).toHaveText('All data erased');
  await second.save();
  await expect(second.toast()).toBeVisible();
  await expect(second.field('note')).toHaveValue('Typed before the erase');
  expect((await app.saved()).transactions).toEqual([]);
  await second.sheet().locator('.pick').first().click();
  await second.save();
  await expect(second.sheet()).toHaveCount(0);
  const { accounts, transactions } = await app.saved();
  expect(transactions).toMatchObject([{ amount: 3000, note: 'Typed before the erase' }]);
  expect(accounts.map((a) => a.id)).toContain(transactions[0].accountId);
});

test('9: two tabs add a recurring payment only once', async ({ app, context }) => {
  const second = await twoTabs(app, context, sample({ recurring: [rule({ start: '2026-03-16' })] }));
  await app.page.clock.setFixedTime(new Date('2026-03-16T10:00:00+08:00'));
  for (const tab of [app, second]) await tab.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  expect((await app.saved()).transactions).toMatchObject([{ date: '2026-03-16' }]);
  expect(TODAY < '2026-03-16').toBe(true);
});
