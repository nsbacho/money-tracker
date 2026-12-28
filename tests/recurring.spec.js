// Problem 3: changing the end date of a finished recurring payment. Today is 2026-03-15.
import { test, expect, sample, rule, entry, TODAY } from './helpers.js';

const added = async (app) => (await app.saved()).transactions.filter((t) => t.recurringId).map((t) => t.date).sort();
const past = (dates, id = 'rent-rule') => dates.map((date) => entry({ date, recurringId: id, categoryId: 'rent', amount: 50000 }));
const edit = async (app, changes) => {
  await app.tab('recurring');
  await app.action('edit-rule').first().click();
  for (const [name, value] of Object.entries(changes)) await app.setDate(name, value);
  await app.save();
  await expect(app.sheet()).toHaveCount(0);
};
// Weekly on Sundays, finished on 2026-02-01. 2026-03-15 is also a Sunday.
const finished = () => sample({
  recurring: [rule({ unit: 'week', start: '2026-01-18', end: '2026-02-01', count: 3 })],
  transactions: past(['2026-01-18', '2026-01-25', '2026-02-01']),
});
const OLD = ['2026-01-18', '2026-01-25', '2026-02-01'];

for (const [how, end] of [['removing', ''], ['extending', '2026-12-31']]) {
  test(`3: ${how} the end date adds nothing before today, and today's payment once`, async ({ app }) => {
    await app.open(finished());
    await edit(app, { end });
    await app.launch();
    await app.launch();
    expect(await added(app)).toEqual([...OLD, TODAY]);
    await app.relaunchOn('2026-03-29');
    expect(await added(app)).toEqual([...OLD, TODAY, '2026-03-22', '2026-03-29']);
  });
}

test('3: an extended rule that is not due today waits for its next date', async ({ app }) => {
  await app.open(sample({ recurring: [rule({ end: '2026-01-31', count: 1 })], transactions: past(['2026-01-05']) }));
  await edit(app, { end: '' });
  await app.launch();
  expect(await added(app)).toEqual(['2026-01-05']);
  await app.relaunchOn('2026-04-05');
  expect(await added(app)).toEqual(['2026-01-05', '2026-04-05']);
});

test('3: today\'s payment is not added twice when the rule ends today and is then extended', async ({ app }) => {
  await app.open(sample({ recurring: [rule({ unit: 'week', start: '2026-03-08', end: TODAY })] }));
  expect(await added(app)).toEqual(['2026-03-08', TODAY]);
  await edit(app, { end: '' });
  await app.launch();
  expect(await added(app)).toEqual(['2026-03-08', TODAY]);
});

test('3: extending in two steps, or changing the start date too, still adds nothing before today', async ({ app }) => {
  await app.open(finished());
  await edit(app, { end: '2026-02-20' });
  await app.launch();
  expect(await added(app)).toEqual(OLD);
  await edit(app, { start: '2026-01-19', end: '' }); // now on Mondays
  await app.launch();
  expect(await added(app)).toEqual(OLD);
  await app.relaunchOn('2026-03-16');
  expect(await added(app)).toEqual([...OLD, '2026-03-16']);
});

test('3: ending a running rule early and then extending it adds nothing twice', async ({ app }) => {
  await app.open(sample({ recurring: [rule({ unit: 'week', start: '2026-03-01' })] }));
  const dates = ['2026-03-01', '2026-03-08', TODAY];
  expect(await added(app)).toEqual(dates);
  await edit(app, { end: '2026-03-02' });
  await edit(app, { end: '' });
  await app.launch();
  expect(await added(app)).toEqual(dates);
});

test('3: a new rule with a past start date still adds the entries since then', async ({ app }) => {
  await app.open(sample());
  await app.tab('recurring');
  await app.action('new-rule').click();
  await app.keys('500'); await app.pick('Rent'); await app.field('note').fill('Rent');
  await app.setDate('start', '2026-01-10');
  await expect(app.sheet()).toContainText('entries from then until today will be added');
  await app.save();
  await expect(app.toast()).toHaveText('Added 3 recurring entries');
  expect(await added(app)).toEqual(['2026-01-10', '2026-02-10', '2026-03-10']);
  await app.launch();
  expect(await added(app)).toHaveLength(3);
});

test('changing the date of a running rule does not add a second payment today', async ({ app }) => {
  await app.open(sample({ recurring: [rule({ start: '2026-02-14', count: 2 })], transactions: past(['2026-02-14', '2026-03-14']) }));
  await edit(app, { start: '2026-02-15' });
  await app.launch();
  expect(await added(app)).toEqual(['2026-02-14', '2026-03-14']);
});

test('month-end: the 31st falls back to the last day of shorter months', async ({ app }) => {
  await app.open(sample({ recurring: [rule({ start: '2026-01-31' })] }), '2026-05-31');
  expect(await added(app)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
});

test('month-end: leap years', async ({ app }) => {
  await app.open(sample({ recurring: [rule({ start: '2027-12-31' }), rule({ id: 'yearly', unit: 'year', start: '2024-02-29' })] }), '2028-03-01');
  expect((await app.saved()).transactions.filter((t) => t.recurringId === 'rent-rule').map((t) => t.date)).toEqual(['2027-12-31', '2028-01-31', '2028-02-29']);
  expect((await app.saved()).transactions.filter((t) => t.recurringId === 'yearly').map((t) => t.date)).toEqual(['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']);
});
