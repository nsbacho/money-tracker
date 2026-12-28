// Problem 4: damaged or unsafe backup files and saved data.
import { test, expect, sample, rule, entry, PASSCODE, PASSWORD } from './helpers.js';

const good = () => sample({ transactions: [entry({ note: 'Lunch' }), entry({ note: 'Dinner' })], recurring: [rule({ start: '2026-04-01' })] });
const broken = (change) => { const d = good(); change(d); return d; };
const BAD = {
  'a recurring rule of only {id:"x"}': (d) => { d.recurring = [{ id: 'x' }]; },
  'a rule that repeats every 0 months': (d) => { d.recurring[0].every = 0; },
  'a rule with an unknown unit': (d) => { d.recurring[0].unit = 'fortnight'; },
  'a rule with an impossible start date': (d) => { d.recurring[0].start = '2026-02-31'; },
  'a rule with a bad end date': (d) => { d.recurring[0].end = 'never'; },
  'a rule with a negative count': (d) => { d.recurring[0].count = -1; },
  'a rule with a huge count': (d) => { d.recurring[0].count = 1e300; },
  'a rule with an amount in words': (d) => { d.recurring[0].amount = 'ten'; },
  'a rule that is a transfer': (d) => { d.recurring[0].type = 'transfer'; },
  'an entry without a date': (d) => { delete d.transactions[1].date; },
  'an entry on 2026-13-01': (d) => { d.transactions[1].date = '2026-13-01'; },
  'an entry with HTML as its date': (d) => { d.transactions[1].date = '"><img src=x onerror="window.hacked=1">'; },
  'an entry with an amount in text': (d) => { d.transactions[1].amount = '1000'; },
  'an entry without an amount': (d) => { d.transactions[1].amount = null; },
  'an entry with a negative amount': (d) => { d.transactions[1].amount = -5; },
  'an entry of an unknown type': (d) => { d.transactions[1].type = 'gift'; },
  'an entry with an object as its id': (d) => { d.transactions[1].id = {}; },
  'an entry with a number as its note': (d) => { d.transactions[1].note = 5; },
  'an account without an id': (d) => { delete d.accounts[0].id; },
  'two accounts with the same id': (d) => { d.accounts[1].id = 'cash'; },
  'an account with a balance in text': (d) => { d.accounts[0].initial = '12.5'; },
  'a category without a name': (d) => { delete d.categories[0].name; },
  'a category of an unknown type': (d) => { d.categories[0].type = 'x'; },
  'HTML as the currency': (d) => { d.settings.currency = '<img src=x onerror="window.hacked=1">'; },
  'no currency': (d) => { d.settings.currency = null; },
  'settings that are a list': (d) => { d.settings = []; },
  'a version in text': (d) => { d.version = 'two'; },
};

for (const [what, change] of Object.entries(BAD)) {
  test(`4: a file with ${what} is refused, and the same saved data opens the recovery screen`, async ({ app }) => {
    await app.open(good());
    const before = await app.raw();
    await app.restoreFile(broken(change));
    await expect.poll(() => app.dialogs.length).toBeGreaterThan(0);
    expect(app.dialogs).toHaveLength(1);
    expect(app.dialogs[0]).toContain('Could not restore');
    expect(await app.raw()).toBe(before);
    await app.launch();
    await expect(app.page.locator('.chart-center')).toBeVisible();

    const bad = JSON.stringify(broken(change));
    await app.open(bad);
    await expect(app.page.getByText('Your data can\'t be read')).toBeVisible();
    expect(await app.raw()).toBe(bad);
    expect(await app.page.evaluate(() => window.hacked)).toBeUndefined();
  });
}

test('4: a damaged undo copy is refused with current data untouched', async ({ app }) => {
  await app.open(good());
  await app.page.evaluate((text) => new Promise((done, fail) => {
    const req = indexedDB.open('money-tracker', 1);
    req.onsuccess = () => {
      const tx = req.result.transaction('kv', 'readwrite');
      tx.objectStore('kv').put({ at: Date.now(), count: 2, text }, 'undo');
      tx.oncomplete = done; tx.onerror = fail;
    };
  }), JSON.stringify(broken(BAD['a recurring rule of only {id:"x"}'])));
  await app.launch();
  const before = await app.raw();
  await app.tab('settings');
  await app.action('undo-restore').click();
  await expect.poll(() => app.dialogs.length).toBeGreaterThan(0);
  expect(app.dialogs[0]).toContain('Could not undo');
  expect(await app.raw()).toBe(before);
});

test('4: a damaged cloud backup is refused with current data untouched', async ({ app, site, backupServer }) => {
  // Send a damaged copy, properly encrypted, from a blank page. The app is then connected too.
  await app.page.goto(`${site.origin}/blank`);
  await app.page.evaluate(async ([url, passcode, password, text]) => {
    const cloud = await import('/money-tracker/backup.js');
    await cloud.startCloud({ read: () => ({ text, count: 1, ready: true }), changed() {} });
    await cloud.connect({ url, passcode, password });
    if (!await cloud.send(true)) throw new Error('not sent');
  }, [backupServer.url, PASSCODE, PASSWORD, JSON.stringify(broken(BAD['a recurring rule of only {id:"x"}']))]);
  await app.open(good());
  const before = await app.raw();
  await app.tab('settings');
  await app.action('cloud-restore').click();
  await app.action('cloud-open').last().click();
  await expect(app.page.getByRole('alert')).toContainText('Recurring payment 1');
  expect(app.dialogs).toEqual([]);
  expect(await app.raw()).toBe(before);
});

test('4: HTML in ids and names is shown as text and never runs, and everything still works', async ({ app }) => {
  const evil = (n) => `${n}"><img src=x onerror="window.hacked=1">`;
  const d = good();
  d.accounts[0].id = evil('a'); d.accounts[0].name = evil('Cash');
  d.categories[0].id = evil('c'); d.categories[0].name = evil('Food');
  Object.assign(d.transactions[0], { id: evil('t'), accountId: evil('a'), categoryId: evil('c'), note: evil('n') });
  Object.assign(d.transactions[1], { type: 'transfer', accountId: evil('a'), toAccountId: 'card', categoryId: null });
  Object.assign(d.recurring[0], { id: evil('r'), accountId: evil('a'), categoryId: evil('c'), note: evil('n') });
  const neverRan = async () => {
    await app.page.waitForTimeout(300); // time for a broken image to load
    expect(await app.page.evaluate(() => window.hacked)).toBeUndefined();
    await expect(app.page.locator('img')).toHaveCount(0);
  };
  await app.open(d);
  for (const tab of ['home', 'list', 'recurring', 'settings']) { await app.tab(tab); await neverRan(); }
  await app.tab('home');
  await app.action('open-period').click();
  await app.sheet().locator('[data-action="pick-account"]').nth(1).click();
  await app.action('quick-add').first().click();
  await app.action('close-sheet').last().click();
  await app.tab('list');
  await app.action('edit-txn').first().click();
  await app.action('close-sheet').last().click();
  await app.action('list-mode', '[data-mode="category"]').click();
  await app.action('list-mode', '[data-mode="date"]').click();
  await app.action('edit-txn', ':has-text("Food")').click();
  await app.field('note').fill('Edited'); await app.save();
  await app.tab('recurring');
  await app.action('edit-rule').click();
  await app.field('note').fill('Edited rule'); await app.save();
  await app.tab('settings');
  await app.action('edit-cat').first().click(); await app.save();
  await app.action('edit-acc').first().click(); await app.save();
  await neverRan();
  const saved = await app.saved();
  expect(saved.transactions[0]).toMatchObject({ id: evil('t'), note: 'Edited' });
  expect(saved.recurring[0].note).toBe('Edited rule');
});

test('4: a file from the first version is accepted with every entry kept', async ({ app }) => {
  const v1 = {
    version: 1,
    settings: { currency: 'TWD', weekStart: 1, theme: 'auto' },
    accounts: [{ id: 'a1', name: 'Cash', icon: '💵', color: '#30a46c', initial: 0, archived: false }, { id: 'a2', name: 'Old', icon: '❓', initial: -500, archived: true }],
    categories: [{ id: 'c1', type: 'expense', name: 'Food', icon: '🍔', color: '#f76b15', archived: false }],
    transactions: [
      { id: 't1', type: 'expense', amount: 12000, categoryId: 'c1', accountId: 'a1', toAccountId: null, date: '2026-01-02', note: 'Noodles', created: 5 },
      { id: 't2', type: 'transfer', amount: 100, categoryId: null, accountId: 'a1', toAccountId: 'a2', date: '2026-01-03', note: '', created: 6 },
      { type: 'expense', amount: 50, categoryId: 'gone', accountId: 'gone', date: '2026-01-04' }, // no id or note, unknown category
      { id: 't2', type: 'income', amount: 70, categoryId: null, accountId: 'a1', date: '2026-01-04', note: '', created: 7 }, // repeated id
      { id: 't5', type: 'expense', amount: 1e41, categoryId: 'c1', accountId: 'a1', date: '2024-02-29', note: 'Silly amount', created: 8, recurringId: 'r0' },
    ],
    recurring: [{ id: 'r1', count: 3, type: 'expense', amount: 300, categoryId: 'c1', accountId: 'a1', note: '', every: 2, unit: 'week', start: '2026-01-01', end: '2026-02-01', paused: false }],
  };
  await app.open(sample());
  await app.restoreFile(v1);
  await expect(app.toast()).toHaveText('Backup restored');
  const saved = await app.saved();
  expect(saved.transactions.map((t) => [t.type, t.amount, t.date])).toEqual(v1.transactions.map((t) => [t.type, t.amount, t.date]));
  expect(new Set(saved.transactions.map((t) => t.id)).size).toBe(5);
  expect(saved.version).toBe(2);
  await app.launch();
  await expect(app.page.locator('.chart-center')).toBeVisible();

  // The same data already on the phone asks to save a copy first, as before.
  await app.open(v1);
  await expect(app.page.getByText('Save a copy first')).toBeVisible();
  await app.action('upgrade-skip').click();
  await expect(app.toast()).toHaveText('Updated');
  expect((await app.saved()).transactions).toHaveLength(5);
});
