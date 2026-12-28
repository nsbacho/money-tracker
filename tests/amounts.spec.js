// Problem 1: commas in starting balances, and the keypad calculator.
import { test, expect, sample } from './helpers.js';

const newAccount = async (app, text) => {
  await app.open(sample());
  await app.tab('settings');
  await app.action('new-acc').click();
  await app.field('name').fill('Savings');
  await app.field('initialText').fill(text);
  await app.save();
};

for (const [typed, cents] of [
  ['1,000', 100000], ['12,500', 1250000], ['1,234.56', 123456], ['1,234,567', 123456700],
  ['12,50', 1250], ['0,5', 50], ['12.5', 1250], ['-500', -50000], ['-12,500', -1250000], ['12500', 1250000], ['', 0],
]) {
  test(`1: starting balance "${typed}" is saved as ${cents / 100}`, async ({ app }) => {
    await newAccount(app, typed);
    await expect(app.sheet()).toHaveCount(0);
    expect((await app.saved()).accounts.at(-1)).toMatchObject({ name: 'Savings', initial: cents });
  });
}

for (const typed of ['1,23,4', '12,3456', '1,234,56', '0,500', '1,2345.6', '12.500', 'abc']) {
  test(`1: unclear starting balance "${typed}" is refused with a message`, async ({ app }) => {
    await newAccount(app, typed);
    await expect(app.toast()).toContainText('starting balance');
    await expect(app.field('initialText')).toHaveValue(typed);
    expect((await app.saved()).accounts).toHaveLength(2);
  });
}

test('1: a balance that was already saved is not changed', async ({ app }) => {
  const data = sample();
  data.accounts[0].initial = 1250; // what 12,500 used to become
  await app.open(data);
  expect((await app.saved()).accounts[0].initial).toBe(1250);
});

for (const [keys, expected] of [['12+3×2', 1800], ['10÷4', 250], ['7.559', 755], ['100−30.5', 6950], ['1000000', 100000000]]) {
  test(`keypad: ${keys} is saved as ${expected / 100}`, async ({ app }) => {
    await app.open(sample());
    await app.addExpense({ amount: keys });
    expect((await app.saved()).transactions[0].amount).toBe(expected);
  });
}

test('keypad: = shows the result, and ⌫ and C clear', async ({ app }) => {
  await app.open(sample());
  await app.action('new-txn').click();
  const shown = app.page.locator('.calc-expr');
  await app.keys('12+3='); await expect(shown).toHaveText('15');
  await app.keys('⌫'); await expect(shown).toHaveText('1');
  await app.keys('C'); await expect(shown).toHaveText('0');
});
