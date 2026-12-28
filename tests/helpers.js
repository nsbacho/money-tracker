// Shared set-up for the browser tests. Every test gets its own copy of the app on its own local
// address, so nothing is shared between tests. All data is made up, and any request that would
// leave this computer is blocked and fails the test.
import { test as base, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as workerFile from '../server/worker.js';

// APP_DIR lets the same tests run against another copy of the app, such as an older version.
const APP_DIR = process.env.APP_DIR || fileURLToPath(new URL('..', import.meta.url));
export const KEY = 'money-tracker-v1';
export const TODAY = '2026-03-15';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

// worker.js has no package.json beside it, so Node may wrap what it exports once more.
const backupWorker = workerFile.default.fetch ? workerFile.default : workerFile.default.default;

const listen = (server) => new Promise((resolve) => { server.listen(0, 'localhost', () => resolve(server.address().port)); });
const close = (server) => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });

// ---------- the app's web server ----------
// mode: 'ok', 'down' (connections are dropped, like being offline) or a status code to answer with.
async function startSite() {
  const site = { mode: 'ok' };
  const server = createServer(async (req, res) => {
    if (site.mode === 'down') { req.socket.destroy(); return; }
    if (site.mode !== 'ok') { res.writeHead(site.mode, { 'Content-Type': 'text/html' }).end('<h1>Server error page</h1>'); return; }
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path === '/blank') { res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!DOCTYPE html><title>Blank</title>'); return; }
    try {
      if (!path.startsWith('/money-tracker/')) throw new Error('not found');
      const file = path.slice('/money-tracker/'.length) || 'index.html';
      const body = await readFile(join(APP_DIR, normalize('/' + file)));
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'text/plain' }).end(body);
    } catch { res.writeHead(404, { 'Content-Type': 'text/html' }).end('<h1>Not found page</h1>'); }
  });
  site.origin = `http://localhost:${await listen(server)}`;
  site.url = `${site.origin}/money-tracker/`;
  site.close = () => close(server);
  return site;
}

// ---------- a local copy of the backup server ----------
export const PASSCODE = 'made-up-passcode-1';
export const PASSWORD = 'made-up-password-1';

// The parts of Cloudflare's D1 database that worker.js uses, on an in-memory SQLite database.
const sqlite = new DatabaseSync(':memory:');
const statement = (sql, args = []) => ({
  bind: (...values) => statement(sql, values),
  first: async () => sqlite.prepare(sql).get(...args) ?? null,
  all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
  run: async () => { sqlite.prepare(sql).run(...args); },
});
const DB = {
  prepare: (sql) => statement(sql),
  batch: async (list) => { for (const s of list) await s.run(); },
};

async function startBackupServer(allowedOrigin) {
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const hasBody = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    const request = new Request(`http://localhost${req.url}`, { method: req.method, headers: req.headers, body: hasBody ? Buffer.concat(chunks) : undefined });
    const reply = await backupWorker.fetch(request, { DB, PASSCODE, ALLOWED_ORIGIN: allowedOrigin });
    res.writeHead(reply.status, Object.fromEntries(reply.headers)).end(Buffer.from(await reply.arrayBuffer()));
  });
  const url = `http://localhost:${await listen(server)}`;
  await fetch(`${url}/backups`); // creates the tables
  sqlite.exec('DELETE FROM backups; DELETE FROM tries');
  return {
    url,
    rows: () => sqlite.prepare('SELECT * FROM backups ORDER BY created').all(),
    add: (id, body, created = Date.now()) => sqlite.prepare('INSERT INTO backups (id, created, day, size, body) VALUES (?, ?, ?, ?, ?)').run(id, created, TODAY, body.length, body),
    close: () => close(server),
  };
}

// ---------- made-up data ----------
let n = 0;
export const entry = (fields = {}) => ({
  id: `t${++n}`, type: 'expense', amount: 1000, categoryId: 'food', accountId: 'cash', toAccountId: null,
  date: '2026-03-10', note: '', created: 1000 + n, updated: 1000 + n, ...fields,
});
export const rule = (fields = {}) => ({
  id: 'rent-rule', count: 0, type: 'expense', amount: 50000, categoryId: 'rent', accountId: 'cash', note: 'Rent',
  every: 1, unit: 'month', start: '2026-01-05', end: null, paused: false, ...fields,
});
export const sample = (fields = {}) => ({
  version: 2,
  settings: { currency: 'USD', weekStart: 1, backupReminder: false, backupEvery: 'week' },
  accounts: [
    { id: 'cash', name: 'Cash', icon: 'banknote', initial: 0, archived: false },
    { id: 'card', name: 'Card', icon: 'credit-card', initial: 0, archived: false },
  ],
  categories: [
    { id: 'food', type: 'expense', name: 'Food', icon: 'utensils', color: '#f76b15', archived: false },
    { id: 'rent', type: 'expense', name: 'Rent', icon: 'house', color: '#ad7f58', archived: false },
    { id: 'pay', type: 'income', name: 'Salary', icon: 'briefcase', color: '#30a46c', archived: false },
  ],
  transactions: [], recurring: [], ...fields,
});

// ---------- driving the app ----------
export class App {
  constructor(page, site) {
    this.page = page; this.site = site;
    this.dialogs = []; // the text of every pop-up
    this.answer = true; // what to press on them
    page.on('dialog', (d) => { this.dialogs.push(d.message()); return this.answer ? d.accept() : d.dismiss(); });
  }
  // Puts data on the phone (an object or raw text) before the app starts, then opens it.
  async open(seed, today = TODAY) {
    await this.page.clock.setFixedTime(new Date(`${today}T10:00:00+08:00`));
    if (seed !== undefined) {
      await this.page.goto(`${this.site.origin}/blank`);
      await this.page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, typeof seed === 'string' ? seed : JSON.stringify(seed)]);
    }
    await this.launch();
  }
  async launch() { await this.page.goto(this.site.url); await expect(this.page.locator('#app')).not.toBeEmpty(); }
  async relaunchOn(day) { await this.page.clock.setFixedTime(new Date(`${day}T10:00:00+08:00`)); await this.launch(); }
  raw() { return this.page.evaluate((k) => localStorage.getItem(k), KEY); }
  async saved() { return JSON.parse(await this.raw()); }
  action(name, more = '') { return this.page.locator(`[data-action="${name}"]${more}`); }
  tab(name) { return this.page.locator(`#tabbar [data-tab="${name}"]`).click(); }
  sheet() { return this.page.locator('#sheet-root .sheet'); }
  toast() { return this.page.locator('.toast'); }
  async keys(text) { for (const k of text) await this.sheet().locator(`[data-k="${k}"]`).click(); }
  save() { return this.action('save-sheet').click(); }
  pick(category) { return this.sheet().locator('.pick', { hasText: category }).click(); }
  field(name) { return this.sheet().locator(`[data-input="${name}"]`); }
  date(name) { return this.sheet().locator(`[data-change-form="${name}"]`); }
  async setDate(name, value) { await this.date(name).fill(value); await this.date(name).dispatchEvent('change'); }
  async fillExpense({ amount = '25', category = 'Food', note = '' } = {}) {
    await this.action('new-txn').click();
    await this.keys(amount); await this.pick(category); await this.field('note').fill(note);
  }
  async addExpense(fields) { await this.fillExpense(fields); await this.save(); await expect(this.sheet()).toHaveCount(0); }
  async restoreFile(content) {
    if (!await this.page.locator('#restore-file').count()) await this.tab('settings');
    const text = typeof content === 'string' ? content : JSON.stringify(content);
    await this.page.locator('#restore-file').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  }
  async filterAccount(name) {
    await this.tab('home');
    await this.action('open-period').click();
    await this.sheet().locator('[data-action="pick-account"]', { hasText: name }).click();
  }
  // Makes the phone refuse to save the app's data, as if its storage were full.
  failSaves(on) {
    return this.page.evaluate(([key, fail]) => {
      Storage.prototype.realSetItem ||= Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (fail && k === key) throw new DOMException('Made-up full storage', 'QuotaExceededError');
        return this.realSetItem(k, v);
      };
    }, [KEY, on]);
  }
}

const local = (url) => new URL(url).hostname === 'localhost' || /^(blob|data|about):/.test(url);
async function keepLocal(context, outside) {
  context.on('request', (r) => { if (!local(r.url())) outside.push(r.url()); });
  await context.route((url) => !local(url.href), (route) => route.abort());
}

export const test = base.extend({
  serviceWorkers: 'block', // only the offline tests turn this on
  outside: async ({}, use) => {
    const outside = [];
    await use(outside);
    expect(outside, 'requests that would have left this computer').toEqual([]);
  },
  context: async ({ context, outside }, use) => { await keepLocal(context, outside); await use(context); },
  site: async ({}, use) => { const site = await startSite(); await use(site); await site.close(); },
  app: async ({ page, site }, use) => { await use(new App(page, site)); },
  // A second phone, with nothing on it.
  secondPhone: async ({ browser, contextOptions, site, outside }, use) => {
    const context = await browser.newContext({ ...contextOptions, serviceWorkers: 'block' });
    await keepLocal(context, outside);
    await use(new App(await context.newPage(), site));
    await context.close();
  },
  backupServer: async ({ site }, use) => { const s = await startBackupServer(site.origin); await use(s); await s.close(); },
});
export { expect };
