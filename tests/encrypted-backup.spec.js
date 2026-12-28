// Encrypted automatic backup and restore, against a local copy of server/worker.js.
import { readFileSync } from 'node:fs';
import { test, expect, sample, entry, PASSCODE, PASSWORD } from './helpers.js';

const fill = async (app, backupServer, { password = PASSWORD, passcode = PASSCODE } = {}) => {
  await app.page.locator('#c-url').fill(backupServer.url);
  await app.page.locator('#c-pass').fill(passcode);
  await app.page.locator('#c-pw').fill(password);
};
const setUp = async (app, backupServer) => {
  await app.tab('settings');
  await app.action('cloud-setup').click();
  await fill(app, backupServer);
  await app.page.locator('#c-pw2').fill(PASSWORD);
  await app.page.locator('#c-ack').check();
  await app.page.locator('#c-go').click();
};
const restoreOnNewPhone = async (app, backupServer, options) => {
  await app.tab('settings');
  await app.action('cloud-restore').click();
  await fill(app, backupServer, options);
  await app.page.locator('#c-go').click();
};

test('a backup is encrypted, and can be restored on a new phone', async ({ app, secondPhone: second, backupServer }) => {
  await app.open(sample({ transactions: [entry({ note: 'Secret lunch', amount: 1234 })] }));
  await setUp(app, backupServer);
  await expect.poll(() => backupServer.rows().length).toBe(1);
  const { body } = backupServer.rows()[0];
  expect(body.startsWith('TVRCM')).toBe(true);
  expect(Buffer.from(body, 'base64').toString('latin1')).not.toContain('Secret lunch');

  await second.open();
  await restoreOnNewPhone(second, backupServer, { password: 'the-wrong-password' });
  await expect(second.page.locator('#c-msg')).toContainText('doesn\'t open the backups');
  await fill(second, backupServer);
  await second.page.locator('#c-go').click();
  await second.action('cloud-open').click();
  await expect(second.toast()).toHaveText('Backup restored');
  expect((await second.saved()).transactions).toEqual((await app.saved()).transactions);
});

test('"Back up now" sends a new copy, and a wrong passcode is refused', async ({ app, backupServer }) => {
  await app.open(sample({ transactions: [entry()] }));
  await app.tab('settings');
  await app.action('cloud-restore').click();
  await fill(app, backupServer, { passcode: 'not-the-passcode' });
  await app.page.locator('#c-go').click();
  await expect(app.page.locator('#c-msg')).toContainText('didn\'t accept the passcode');
  await app.action('close-page').click();
  await setUp(app, backupServer);
  await expect.poll(() => backupServer.rows().length).toBe(1);
  await app.addExpense();
  await app.tab('settings');
  await app.action('cloud-now').click();
  await expect(app.toast()).toHaveText('Backed up');
  expect(backupServer.rows()).toHaveLength(2);
});

test('a backup made by version 3.0 still opens', async ({ app, backupServer }) => {
  backupServer.add('made-by-version-3-0', readFileSync(new URL('fixtures/backup-made-by-3.0.txt', import.meta.url), 'utf8').trim());
  await app.open();
  await restoreOnNewPhone(app, backupServer);
  await app.action('cloud-open').click();
  await expect(app.toast()).toHaveText('Backup restored');
  expect((await app.saved()).transactions).toMatchObject([{ note: 'Made with 3.0', amount: 4321, date: '2026-03-01' }]);
});
