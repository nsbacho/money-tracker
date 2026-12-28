// Everyday use: adding, editing and deleting entries, and transfers.
import { test, expect, sample, entry } from './helpers.js';

test('a new phone starts with the default categories and no entries', async ({ app }) => {
  await app.open();
  await expect(app.page.locator('.chart-center .exp')).toContainText('0');
  const saved = await app.saved();
  expect(saved.transactions).toEqual([]);
  expect(saved.accounts.map((a) => a.name)).toEqual(['Cash', 'Card']);
});

test('add, edit and delete an entry', async ({ app }) => {
  await app.open(sample());
  await app.addExpense({ amount: '25', note: 'Lunch' });
  await expect(app.toast()).toHaveText('Expense added');
  await expect(app.page.locator('.chart-center .exp')).toHaveText('$25');
  await app.tab('list');
  await app.action('edit-txn').click();
  await app.keys('C30'); await app.pick('Rent'); await app.field('note').fill('Dinner'); await app.setDate('date', '2026-03-02');
  await app.save();
  await expect(app.toast()).toHaveText('Saved');
  await app.launch();
  expect((await app.saved()).transactions).toMatchObject([{ type: 'expense', amount: 3000, categoryId: 'rent', accountId: 'cash', note: 'Dinner', date: '2026-03-02' }]);
  await app.tab('list');
  await app.action('edit-txn').click();
  app.answer = false; await app.action('delete-txn').click();
  expect((await app.saved()).transactions).toHaveLength(1);
  app.answer = true; await app.action('delete-txn').click();
  await expect(app.action('edit-txn')).toHaveCount(0);
  expect((await app.saved()).transactions).toEqual([]);
});

test('income and transfers change the right balances', async ({ app }) => {
  await app.open(sample());
  await app.action('new-txn').click();
  await app.sheet().getByRole('button', { name: 'Income', exact: true }).click();
  await app.keys('200'); await app.pick('Salary'); await app.save();
  await expect(app.toast()).toHaveText('Income added');
  await app.action('new-txn').click();
  await app.sheet().getByRole('button', { name: 'Transfer', exact: true }).click();
  await app.keys('75');
  await app.date('toAccountId').selectOption('cash');
  await app.save();
  await expect(app.toast()).toHaveText('Choose two different accounts');
  await app.date('toAccountId').selectOption('card');
  await app.save();
  await expect(app.toast()).toHaveText('Transfer added');
  expect((await app.saved()).transactions[1]).toMatchObject({ type: 'transfer', amount: 7500, accountId: 'cash', toAccountId: 'card', categoryId: null });
  await app.tab('settings');
  await expect(app.action('edit-acc', ':has-text("Cash")')).toContainText('$125');
  await expect(app.action('edit-acc', ':has-text("Card")')).toContainText('$75');
});

test('an entry needs an amount and a category', async ({ app }) => {
  await app.open(sample());
  await app.action('new-txn').click();
  await app.save(); await expect(app.toast()).toHaveText('Enter an amount');
  await app.keys('5');
  await app.save(); await expect(app.toast()).toHaveText('Pick a category');
  expect((await app.saved()).transactions).toEqual([]);
});

test('a file backup can be restored, and the restore undone', async ({ app }) => {
  await app.open(sample({ transactions: [entry({ note: 'Now' })] }));
  await app.restoreFile(sample({ transactions: [entry({ note: 'Then' }), entry({ note: 'Then 2' })] }));
  await expect(app.toast()).toHaveText('Backup restored');
  expect(app.dialogs[0]).toContain('This backup has 2 transactions');
  expect((await app.saved()).transactions.map((t) => t.note)).toEqual(['Then', 'Then 2']);
  await app.tab('settings');
  await app.action('undo-restore').click();
  await expect(app.toast()).toHaveText('Restore undone');
  expect((await app.saved()).transactions.map((t) => t.note)).toEqual(['Now']);
});
