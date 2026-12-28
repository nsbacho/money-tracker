// Problem 5: the service worker, and using the app offline.
import { test as base, expect, sample } from './helpers.js';
const test = base.extend({ serviceWorkers: 'allow' });

// Installs the service worker from a blank page, then opens the app. (On a real first visit the app
// reloads itself once when the worker takes over, which would get in the way here.)
const install = async (app, seed = sample()) => {
  await app.page.goto(`${app.site.origin}/blank`);
  await app.page.evaluate(async () => {
    const reg = await navigator.serviceWorker.register('/money-tracker/sw.js', { scope: '/money-tracker/' });
    while (reg.active?.state !== 'activated') await new Promise((done) => { setTimeout(done, 50); });
  });
  await app.open(seed);
  expect(await app.page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
};
const shown = (app) => expect(app.page.locator('.chart-center')).toBeVisible();

test('5: other apps\' caches survive an update, and old money- caches are removed', async ({ app, site }) => {
  await app.page.goto(`${site.origin}/blank`);
  await app.page.evaluate(async () => { for (const name of ['reading-gym-v3', 'other', 'money-v14', 'money-v15']) await (await caches.open(name)).put('/x', new Response('x')); });
  await install(app);
  const names = await app.page.evaluate(() => caches.keys());
  expect(names).toEqual(expect.arrayContaining(['reading-gym-v3', 'other']));
  const own = names.filter((name) => name.startsWith('money-'));
  expect(own).toHaveLength(1);
  expect(Number(own[0].slice('money-v'.length))).toBeGreaterThan(15);
});

test('5: a server error shows the saved copy, and never becomes the offline page', async ({ app, site }) => {
  await install(app);
  site.mode = 503;
  await app.launch(); await shown(app);
  site.mode = 'down';
  await app.launch(); await shown(app);
});

test('5: a "not found" answer is not saved for offline use', async ({ app, site }) => {
  await install(app);
  site.mode = 404;
  await app.page.goto(site.url);
  await expect(app.page.locator('h1')).toHaveText('Server error page');
  site.mode = 'down';
  await app.launch(); await shown(app);
});

test('offline: the app opens and keeps new entries', async ({ app, site }) => {
  await install(app);
  site.mode = 'down';
  await app.launch();
  await app.addExpense({ amount: '42', note: 'On the plane' });
  await app.launch();
  await app.tab('list');
  await expect(app.action('edit-txn')).toContainText('On the plane');
  site.mode = 'ok';
  await app.launch();
  expect((await app.saved()).transactions).toMatchObject([{ amount: 4200 }]);
});
