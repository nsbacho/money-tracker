// Money — a personal expense tracker. All data stays on this device (localStorage), plus encrypted
// copies on the owner's own server if automatic backup is turned on.

import { ICONS } from './icons.js';
import * as cloud from './backup.js';

const KEY = 'money-tracker-v1';
const DATA_VERSION = 2; // 2: every entry has a unique id and a "last changed" time (updated)
const ICON_KEYS = Object.keys(ICONS);
// maps the emoji used by version 1 to line icons
const EMOJI_TO_ICON = {'🍔':'utensils','🍜':'soup','☕':'coffee','🍺':'beer','🍷':'wine','🛒':'shopping-cart','🍎':'apple','🚌':'bus','🚗':'car','⛽':'fuel','🚕':'car-taxi-front','✈️':'plane','🏨':'house','🏠':'house','💡':'lightbulb','💧':'droplet','📱':'smartphone','🌐':'wifi','🧾':'receipt','💊':'pill','🏥':'cross','🦷':'stethoscope','🧑‍⚕️':'stethoscope','💪':'dumbbell','👕':'shirt','👟':'footprints','💇':'scissors','✂️':'scissors','🧴':'bath','🎬':'clapperboard','🎮':'gamepad-2','🎵':'music','📚':'book-open','🎓':'graduation-cap','🖥️':'laptop','🎁':'gift','🤝':'hand-heart','❤️':'heart','🛡️':'shield-check','🐾':'paw-print','👶':'baby','🍼':'baby','🧸':'baby','🌱':'sprout','🔧':'wrench','🧹':'sparkles','🏦':'landmark','💳':'credit-card','💵':'banknote','💰':'piggy-bank','💼':'briefcase','📈':'trending-up','🪙':'coins','🏷️':'tag','🎉':'party-popper','⚽':'ticket','🏖️':'tree-palm','⛪':'church','🙏':'church','🚲':'bike','🛵':'bike','🅿️':'parking-meter','📦':'package','❓':'circle-help'};
const CURRENCIES = ['TWD','USD','EUR','GBP','JPY','CNY','HKD','KRW','SGD','AUD','CAD','CHF','NZD','THB','MYR','PHP','VND','IDR','INR'];

// ---------- utilities ----------
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = (n) => String(n).padStart(2, '0');
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayISO = () => toISO(new Date());
const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();

function addUnits(iso, unit, n) {
  const d = fromISO(iso);
  if (unit === 'day') return toISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
  if (unit === 'week') return toISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n));
  const months = unit === 'year' ? 12 * n : n;
  const total = d.getFullYear() * 12 + d.getMonth() + months;
  const y = Math.floor(total / 12), m = total % 12;
  return toISO(new Date(y, m, Math.min(d.getDate(), daysInMonth(y, m))));
}

// Reads a number typed with commas. 12,500 and 1,234.56 use them between thousands, 12,50 as the
// decimal point. Anything unclear, such as 1,23,4 or 12.500, becomes NaN rather than a guess.
function readCommas(num) {
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d{0,2})?$/.test(num)) return num.replace(/,/g, '');
  if (/^\d*,\d{1,2}$/.test(num)) return num.replace(',', '.');
  return /^\d*\.?\d{0,2}$/.test(num) ? num : 'NaN';
}

function parseAmount(str) {
  const s = String(str).replace(/[×x]/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\s/g, '');
  if (!s || !/^[\d.,+\-*/()]+$/.test(s)) return NaN;
  try {
    const v = Function(`"use strict";return (${s.replace(/[\d.,]+/g, readCommas)})`)();
    return Number.isFinite(v) ? Math.round(v * 100) : NaN;
  } catch { return NaN; }
}

function fmt(cents, opts = {}) {
  const v = cents / 100;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency', currency: data.settings.currency,
      minimumFractionDigits: cents % 100 === 0 ? 0 : 2, maximumFractionDigits: 2, ...opts,
    }).format(v);
  } catch { return v.toFixed(2); }
}

function toast(msg) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

// ---------- data ----------
const UNIT_LABEL = { day: ['day', 'days', 'Daily'], week: ['week', 'weeks', 'Weekly'], month: ['month', 'months', 'Monthly'], year: ['year', 'years', 'Yearly'] };
function defaultData() {
  const cat = (type, name, icon, color) => ({ id: uid(), type, name, icon, color, archived: false });
  return {
    version: DATA_VERSION,
    settings: { currency: 'TWD', weekStart: 1, backupReminder: true, backupEvery: 'week' },
    accounts: [
      { id: uid(), name: 'Cash', icon: 'banknote', initial: 0, archived: false },
      { id: uid(), name: 'Card', icon: 'credit-card', initial: 0, archived: false },
    ],
    categories: [
      cat('expense', 'Food', 'utensils', '#f76b15'),
      cat('expense', 'Eating out', 'soup', '#e5484d'),
      cat('expense', 'Groceries', 'shopping-cart', '#46a758'),
      cat('expense', 'Transport', 'bus', '#0090ff'),
      cat('expense', 'Car', 'car', '#3e63dd'),
      cat('expense', 'Home', 'house', '#ad7f58'),
      cat('expense', 'Bills', 'lightbulb', '#ffb224'),
      cat('expense', 'Phone', 'smartphone', '#12a594'),
      cat('expense', 'Health', 'heart-pulse', '#d6409f'),
      cat('expense', 'Clothes', 'shirt', '#8e4ec6'),
      cat('expense', 'Fun', 'clapperboard', '#e5484d'),
      cat('expense', 'Gifts', 'gift', '#d6409f'),
      cat('expense', 'Donations', 'hand-heart', '#30a46c'),
      cat('expense', 'Insurance', 'shield-check', '#3e63dd'),
      cat('expense', 'Travel', 'plane', '#12a594'),
      cat('expense', 'Other', 'package', '#8d8d8d'),
      cat('income', 'Salary', 'briefcase', '#30a46c'),
      cat('income', 'Bonus', 'party-popper', '#ffb224'),
      cat('income', 'Interest', 'landmark', '#0090ff'),
      cat('income', 'Gifts', 'gift', '#d6409f'),
      cat('income', 'Other', 'piggy-bank', '#8d8d8d'),
    ],
    transactions: [],
    recurring: [],
  };
}

// Set when there is saved data that can't be read. Until the user restores a backup or starts
// fresh, save() does nothing and the recovery screen is shown, so the saved data stays untouched.
let damaged = null;
// Set when saved entries are still in the old format, until the user has saved a copy of them.
let upgradePending = false;
// The saved text this tab last read or wrote, to notice when another tab has saved something.
let stored = null;

function load() {
  let raw = null;
  try {
    raw = stored = localStorage.getItem(KEY);
    if (raw !== null) {
      const d = readData(raw);
      upgradePending = (d.version || 1) < DATA_VERSION && d.transactions.length > 0;
      return upgradePending ? d : upgrade(d);
    }
  } catch (e) {
    console.error(e);
    damaged = { raw };
  }
  return defaultData();
}
// Throws if the text isn't complete Money data, rather than filling the gaps with empty lists.
function readData(text) {
  const d = JSON.parse(text);
  const isObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  if (!isObject(d) || !Array.isArray(d.transactions) || !Array.isArray(d.categories)) throw new Error('This is not complete Money data');
  if (d.version > DATA_VERSION) throw new Error('This data was made by a newer version of the app. Update the app first.');
  for (const k of ['accounts', 'categories', 'transactions', 'recurring']) {
    if (d[k] !== undefined && !(Array.isArray(d[k]) && d[k].every(isObject))) throw new Error(`The ${k} are damaged`);
  }
  if (d.settings !== undefined && !isObject(d.settings)) throw new Error('The settings are damaged');
  migrate(d);
  checkFields(d);
  return d;
}

const isText = (x) => typeof x === 'string';
const isNumber = (x) => typeof x === 'number' && Number.isFinite(x);
const missing = (x) => x === undefined || x === null;
const isFlag = (x) => missing(x) || typeof x === 'boolean';
function isDate(s) {
  const [, y, m, d] = (isText(s) && s.match(/^(\d{1,6})-(\d\d)-(\d\d)$/)) || [];
  if (!y || m < 1 || m > 12 || d < 1) return false;
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  return d <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}
// Throws if any value is one the app can't work with, saying where it is. It never changes or
// drops anything. Everything an older version could have saved must pass: fields it left out, and
// links to an account or category that no longer exists.
function checkFields(d) {
  const check = (what, tests) => { for (const [name, ok] of Object.entries(tests)) if (!ok) throw new Error(`${what} has a damaged ${name}`); };
  const s = d.settings;
  check('This data', { version: missing(d.version) || isNumber(d.version) });
  check('This data', {
    currency: isText(s.currency) && /^[A-Za-z]{3}$/.test(s.currency),
    'week start': [0, 1, 2, 3, 4, 5, 6].includes(s.weekStart),
    'backup reminder': isFlag(s.backupReminder) && (missing(s.backupEvery) || isText(s.backupEvery)),
  });
  for (const [list, what] of [['accounts', 'Account'], ['categories', 'Category'], ['recurring', 'Recurring payment']]) {
    const ids = new Set();
    d[list].forEach((x, i) => {
      check(`${what} ${i + 1}`, { id: isText(x.id) && x.id !== '' && !ids.has(x.id) });
      ids.add(x.id);
    });
  }
  d.accounts.forEach((a, i) => check(`Account ${i + 1}`, {
    name: isText(a.name), 'starting balance': missing(a.initial) || isNumber(a.initial), 'deleted mark': isFlag(a.archived),
  }));
  d.categories.forEach((c, i) => check(`Category ${i + 1}`, {
    name: isText(c.name), type: c.type === 'expense' || c.type === 'income', 'deleted mark': isFlag(c.archived),
  }));
  const isLink = (x) => missing(x) || isText(x);
  const shared = (x) => ({
    amount: isNumber(x.amount) && x.amount > 0, note: missing(x.note) || isText(x.note), account: isLink(x.accountId), category: isLink(x.categoryId),
  });
  d.transactions.forEach((t, i) => check(`Transaction ${i + 1}`, {
    id: !t.id || isText(t.id), // upgrade() adds missing ids
    type: ['expense', 'income', 'transfer'].includes(t.type), date: isDate(t.date), ...shared(t),
    'transfer account': isLink(t.toAccountId), 'recurring link': isLink(t.recurringId),
    time: [t.created, t.updated].every((x) => missing(x) || isNumber(x)),
  }));
  d.recurring.forEach((r, i) => {
    const what = `Recurring payment ${i + 1}`;
    check(what, {
      type: r.type === 'expense' || r.type === 'income', ...shared(r), 'pause mark': isFlag(r.paused),
      schedule: Number.isInteger(r.every) && r.every > 0 && Object.hasOwn(UNIT_LABEL, r.unit) && Number.isInteger(r.count) && r.count >= 0,
      'start date': isDate(r.start), 'end date': !r.end || isDate(r.end),
    });
    check(what, { schedule: isDate(occurrence(r, r.count)) });
  });
}
// Brings data from any older version up to date. Only adds what is missing.
function upgrade(d) {
  const ids = new Set();
  for (const t of d.transactions) {
    if (!t.id || ids.has(t.id)) t.id = uid();
    ids.add(t.id);
    if (!t.updated) t.updated = t.created || Date.now();
  }
  d.version = DATA_VERSION;
  return d;
}
function migrate(d) {
  const base = defaultData();
  d.settings = { ...base.settings, ...(d.settings || {}) };
  for (const k of ['accounts', 'categories', 'transactions', 'recurring']) if (!Array.isArray(d[k])) d[k] = [];
  for (const item of [...d.categories, ...d.accounts]) {
    if (!Object.hasOwn(ICONS, item.icon)) item.icon = EMOJI_TO_ICON[item.icon] || 'tag';
  }
  return d;
}
function save() {
  if (damaged) return false;
  const text = JSON.stringify(data);
  try { localStorage.setItem(KEY, text); }
  catch (e) { alert('Could not save. Storage may be full.\n' + e.message); return false; }
  stored = text;
  cloud.dataChanged();
  return true;
}
// Picks up what another open tab has saved. Returns true if there was something new.
function syncTabs() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch {}
  if (raw === null || raw === stored) return false;
  const before = data;
  damaged = null; upgradePending = false;
  data = load();
  const gone = (list, id) => before[list].some((x) => x.id === id) && !byId(list, id);
  if (gone('accounts', ui.account)) ui.account = 'all';
  if (damaged || upgradePending) closeSheet();
  const f = sheetState?.form;
  if (f) {
    // the open form points at an account or category the other tab removed, so it has to be picked again
    let changed = false;
    for (const k of ['accountId', 'toAccountId']) if (gone('accounts', f[k])) { f[k] = activeAccounts().find((a) => a.id !== f.accountId)?.id; changed = true; }
    if (gone('categories', f.categoryId)) { f.categoryId = null; changed = true; }
    if (changed) { sheetState.recheck = true; renderSheet(); }
  }
  return true;
}
// Makes a change and saves it, or leaves everything as it was if it can't be saved. The change is
// made to the newest saved data, so two open tabs never overwrite each other. The function can
// return false to stop. Look things up by id inside it, because the data may just have been reloaded.
function commit(change) {
  syncTabs();
  if (damaged || upgradePending) { render(); return false; }
  const before = JSON.stringify(data);
  if (change() === false) return false;
  if (save()) return true;
  data = JSON.parse(before);
  return false;
}

let data = load();
const byId = (list, id) => data[list].find((x) => x.id === id);
const activeCats = (type) => data.categories.filter((c) => c.type === type && !c.archived);
const activeAccounts = () => data.accounts.filter((a) => !a.archived);

// ---------- recurring ----------
function occurrence(rule, i) { return addUnits(rule.start, rule.unit, i * rule.every); }

function runRecurring() {
  let added = 0;
  if (!commit(() => { added = addDueEntries(); return added > 0; })) return 0;
  toast(addedText(added));
  return added;
}
const addedText = (n) => `Added ${n} recurring ${n === 1 ? 'entry' : 'entries'}`;

// Adds every recurring entry that is due, without saving.
function addDueEntries() {
  const today = todayISO();
  let added = 0;
  for (const r of data.recurring) {
    if (r.paused) continue;
    let guard = 0;
    while (guard++ < 2000) {
      const date = occurrence(r, r.count);
      if (date > today || (r.end && date > r.end)) break;
      data.transactions.push({
        id: uid(), type: r.type, amount: r.amount, categoryId: r.categoryId, accountId: r.accountId,
        date, note: r.note, recurringId: r.id, created: Date.now(), updated: Date.now(),
      });
      r.count++; added++;
    }
  }
  return added;
}

function nextDate(rule) {
  const d = occurrence(rule, rule.count);
  return rule.end && d > rule.end ? null : d;
}

// count of occurrences dated on or before a day, so editing a rule never back-fills
function countThrough(rule, day) {
  let i = 0;
  while (i < 100000) {
    const d = occurrence(rule, i);
    if (d > day || (rule.end && d > rule.end)) break;
    i++;
  }
  return i;
}

// Changes a rule. Entries dated before today are never added because of it.
function changeRule(r, fields) {
  const today = todayISO(), yesterday = addUnits(today, 'day', -1);
  const finished = !nextDate(r);
  const todayDone = r.count > 0 && occurrence(r, r.count - 1) >= today;
  const scheduleChanged = r.start !== fields.start || r.unit !== fields.unit || r.every !== fields.every;
  Object.assign(r, fields);
  if (finished) r.count = Math.max(scheduleChanged ? 0 : r.count, countThrough(r, todayDone ? today : yesterday));
  else if (scheduleChanged) r.count = countThrough(r, today);
}

function ruleSummary(r) {
  const [one, many, adverb] = UNIT_LABEL[r.unit];
  return r.every === 1 ? adverb : `Every ${r.every} ${many}`;
}

// ---------- periods ----------
const ui = {
  tab: 'home',
  page: null, // 'setup' or 'restore' while an automatic backup screen covers the app
  periodKind: 'month',
  anchor: todayISO(),
  custom: { start: toISO(new Date(new Date().getFullYear(), new Date().getMonth(), 1)), end: todayISO() },
  account: 'all',
  listType: 'all',
  listMode: 'date',
  search: '',
  catType: 'expense',
};

function periodRange() {
  const a = fromISO(ui.anchor);
  switch (ui.periodKind) {
    case 'day': return { start: ui.anchor, end: ui.anchor };
    case 'week': {
      const offset = (a.getDay() - data.settings.weekStart + 7) % 7;
      const start = toISO(new Date(a.getFullYear(), a.getMonth(), a.getDate() - offset));
      return { start, end: addUnits(start, 'day', 6) };
    }
    case 'month': return { start: toISO(new Date(a.getFullYear(), a.getMonth(), 1)), end: toISO(new Date(a.getFullYear(), a.getMonth() + 1, 0)) };
    case 'year': return { start: `${a.getFullYear()}-01-01`, end: `${a.getFullYear()}-12-31` };
    case 'custom': return { ...ui.custom };
    default: return { start: '0000-01-01', end: '9999-12-31' };
  }
}

function periodLabel() {
  const r = periodRange();
  const d = fromISO(ui.anchor);
  const short = (iso) => fromISO(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  switch (ui.periodKind) {
    case 'day': return ui.anchor === todayISO() ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    case 'week': return `${short(r.start)} – ${short(r.end)}`;
    case 'month': return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    case 'year': return String(d.getFullYear());
    case 'custom': return `${short(r.start)} – ${short(r.end)}`;
    default: return 'All time';
  }
}

function shiftPeriod(dir) {
  const unit = { day: 'day', week: 'week', month: 'month', year: 'year' }[ui.periodKind];
  if (unit) ui.anchor = addUnits(ui.anchor, unit, dir);
  render();
}

function txnsInView() {
  const { start, end } = periodRange();
  return data.transactions.filter((t) => t.date >= start && t.date <= end &&
    (ui.account === 'all' || t.accountId === ui.account || t.toAccountId === ui.account));
}

function accountBalance(accId, through = todayISO()) {
  const acc = byId('accounts', accId);
  let bal = acc ? acc.initial || 0 : 0;
  for (const t of data.transactions) {
    if (t.date > through) continue;
    if (t.type === 'expense' && t.accountId === accId) bal -= t.amount;
    else if (t.type === 'income' && t.accountId === accId) bal += t.amount;
    else if (t.type === 'transfer') {
      if (t.accountId === accId) bal -= t.amount;
      if (t.toAccountId === accId) bal += t.amount;
    }
  }
  return bal;
}

// ---------- shared bits ----------
const svgIcon = (key, size = 22) => `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[key] || ICONS['circle-help']}</svg>`;
const iconHTML = (item, cls = '') => `<span class="icon ${cls}">${svgIcon(item?.icon, cls === 'lg' ? 28 : 22)}</span>`;
const TRANSFER_ITEM = { icon: 'repeat', name: 'Transfers' };
// chart shades: the accent at decreasing strength, by rank
const SHADES = [1, 0.78, 0.6, 0.46, 0.34, 0.24, 0.16];
const shade = (i) => `color-mix(in srgb, var(--chart) ${Math.round(SHADES[Math.min(i, SHADES.length - 1)] * 100)}%, var(--ring))`;

function periodControlsHTML() {
  const canShift = !['all', 'custom'].includes(ui.periodKind);
  const acc = ui.account === 'all' ? '' : byId('accounts', ui.account)?.name;
  return `<div class="period">
    <button class="arrow" data-action="shift" data-dir="-1" aria-label="Previous" ${canShift ? '' : 'style="visibility:hidden"'}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button>
    <button class="label" data-action="open-period">${esc(periodLabel())}${acc ? `<span class="label-sub">${esc(acc)}</span>` : ''}</button>
    <button class="arrow" data-action="shift" data-dir="1" aria-label="Next" ${canShift ? '' : 'style="visibility:hidden"'}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></button>
  </div>`;
}

function sheetPeriod() {
  const kinds = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['all', 'All time'], ['custom', 'Custom']];
  return `<div class="sheet-head"><span></span><span class="title">Show</span><button class="save" data-action="close-sheet">Done</button></div>
    <div class="choice-list card">${kinds.map(([k, l]) => `<button class="row" data-action="period-kind" data-kind="${k}"><span class="main">${l}</span>${ui.periodKind === k ? '<span class="check">✓</span>' : ''}</button>`).join('')}</div>
    ${ui.periodKind === 'custom' ? `<div class="field-row field" style="margin-top:12px">
      <div><label class="hint">From</label><input type="date" data-change="custom-start" value="${esc(ui.custom.start)}"></div>
      <div><label class="hint">To</label><input type="date" data-change="custom-end" value="${esc(ui.custom.end)}"></div></div>` : ''}
    <h2>Account</h2>
    <div class="choice-list card">${[{ id: 'all', name: 'All accounts' }, ...activeAccounts()].map((a) => `<button class="row" data-action="pick-account" data-id="${esc(a.id)}"><span class="main">${esc(a.name)}</span>${ui.account === a.id ? '<span class="check">✓</span>' : ''}</button>`).join('')}</div>`;
}

function txnTitle(t) {
  if (t.type === 'transfer') {
    const a = byId('accounts', t.accountId), b = byId('accounts', t.toAccountId);
    return `${a?.name ?? '?'} → ${b?.name ?? '?'}`;
  }
  return byId('categories', t.categoryId)?.name ?? 'Uncategorised';
}

function txnRowHTML(t) {
  const cat = t.type === 'transfer' ? TRANSFER_ITEM : byId('categories', t.categoryId);
  const acc = byId('accounts', t.accountId);
  const sign = t.type === 'expense' ? '−' : t.type === 'income' ? '+' : '';
  const sub = [t.type !== 'transfer' && acc ? acc.name : '', t.note].filter(Boolean).join(' · ');
  return `<button class="row" data-action="edit-txn" data-id="${esc(t.id)}">
    ${iconHTML(cat, 'sm')}
    <div class="main"><div class="title">${esc(txnTitle(t))}${t.recurringId ? ' <span class="badge">↻</span>' : ''}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>
    <div class="amount ${esc(t.type)}">${sign}${fmt(t.amount)}</div>
  </button>`;
}

// ---------- views ----------
function viewHome() {
  const txns = txnsInView();
  const exp = txns.filter((t) => t.type === 'expense');
  const inc = txns.filter((t) => t.type === 'income');
  const totalExp = exp.reduce((s, t) => s + t.amount, 0);
  const totalInc = inc.reduce((s, t) => s + t.amount, 0);
  const perCat = new Map();
  for (const t of exp) {
    const cid = byId('categories', t.categoryId) ? t.categoryId : null; // null: no longer exists
    perCat.set(cid, (perCat.get(cid) || 0) + t.amount);
  }

  const ranked = [...perCat.entries()].sort((a, b) => b[1] - a[1]);
  const gap = ranked.length > 1 ? 1 : 0;
  let offset = 0;
  const segs = ranked.map(([cid, amt], i) => {
    const pct = Math.max((amt / totalExp) * 100 - gap, 0.3);
    const seg = `<circle r="15.9155" cx="21" cy="21" fill="none" stroke="${shade(i)}" stroke-width="2.4" stroke-dasharray="${pct} ${100 - pct}" stroke-dashoffset="${-offset}"></circle>`;
    offset += pct + gap;
    return seg;
  }).join('');

  const accIds = ui.account === 'all' ? activeAccounts().map((a) => a.id) : [ui.account];
  const balance = accIds.reduce((s, id) => s + accountBalance(id), 0);

  const rankOf = new Map(ranked.map(([cid], i) => [cid, i]));
  const active = activeCats('expense');
  // deleted categories stay in the list while they have spending in this period, so it adds up to the total
  const removed = ranked.filter(([cid]) => !active.some((c) => c.id === cid)).map(([cid]) => ({ ...(byId('categories', cid) || { id: null, name: 'Uncategorised' }), removed: true }));
  const cats = [...active, ...removed].sort((a, b) => (perCat.get(b.id) || 0) - (perCat.get(a.id) || 0));
  const rows = cats.map((c) => {
    const amt = perCat.get(c.id) || 0;
    const color = amt ? `color-mix(in srgb, var(--chart) ${Math.max(55, Math.round(SHADES[Math.min(rankOf.get(c.id), SHADES.length - 1)] * 100))}%, var(--bg))` : 'var(--faint)';
    if (c.removed) return `<div class="cat-row">
      <span style="color:${color}">${svgIcon(c.icon, 22)}</span>
      <span class="name">${esc(c.name)}${c.id === null ? '' : ' <span class="sub">(deleted)</span>'}</span>
      <span class="amt">${fmt(amt)}</span>
    </div>`;
    return `<button class="cat-row ${amt ? '' : 'zero'}" data-action="quick-add" data-cat="${esc(c.id)}">
      <span style="color:${color}">${svgIcon(c.icon, 22)}</span>
      <span class="name">${esc(c.name)}</span>
      <span class="amt">${amt ? fmt(amt) : '–'}</span>
    </button>`;
  }).join('');
  const left = totalInc - totalExp;

  return `
    ${periodControlsHTML()}
    <div class="chart-wrap">
      <svg viewBox="0 0 42 42" aria-hidden="true">
        <circle r="15.9155" cx="21" cy="21" fill="none" stroke="var(--ring)" stroke-width="2.4"></circle>
        ${segs}
      </svg>
      <div class="chart-center">
        <div class="exp">${fmt(totalExp)}</div>
        <div class="small">${totalInc ? (left >= 0 ? `${fmt(left)} left` : `${fmt(-left)} over income`) : 'spent'}</div>
      </div>
    </div>
    <button class="balance-line" data-action="tab" data-tab="list">Balance <b class="${balance < 0 ? 'neg' : ''}">${fmt(balance)}</b></button>
    <div class="cat-list">${rows}</div>`;
}

function viewList() {
  const q = ui.search.trim().toLowerCase();
  let txns = txnsInView().filter((t) => ui.listType === 'all' || t.type === ui.listType);
  if (q) txns = txns.filter((t) => `${txnTitle(t)} ${t.note || ''} ${(t.amount / 100).toFixed(2)}`.toLowerCase().includes(q));
  txns.sort((a, b) => (b.date.localeCompare(a.date)) || ((b.created || 0) - (a.created || 0)));

  const types = [['all', 'All'], ['expense', 'Spent'], ['income', 'Income'], ['transfer', 'Moves']];
  let body;
  if (!txns.length) {
    body = `<div class="empty">No transactions in this period.</div>`;
  } else if (ui.listMode === 'category') {
    const groups = new Map();
    for (const t of txns) {
      const key = t.type === 'transfer' ? 'transfer' : t.categoryId;
      const g = groups.get(key) || { key, type: t.type, total: 0, n: 0 };
      g.total += t.amount; g.n++;
      groups.set(key, g);
    }
    const arr = [...groups.values()].sort((a, b) => b.total - a.total);
    const rank = new Map(); for (const t of ['expense', 'income']) arr.filter((g) => g.type === t).forEach((g, i) => rank.set(g.key + t, i));
    const expTotal = arr.filter((g) => g.type === 'expense').reduce((s, g) => s + g.total, 0);
    const incTotal = arr.filter((g) => g.type === 'income').reduce((s, g) => s + g.total, 0);
    body = ['expense', 'income', 'transfer'].map((type) => {
      const rows = arr.filter((g) => g.type === type);
      if (!rows.length) return '';
      const total = type === 'expense' ? expTotal : incTotal;
      return `<h2>${type === 'expense' ? 'Expenses' : type === 'income' ? 'Income' : 'Transfers'}</h2><div class="card">${rows.map((g) => {
        const c = g.key === 'transfer' ? TRANSFER_ITEM : (byId('categories', g.key) || { name: 'Uncategorised' });
        const pct = total ? Math.round((g.total / total) * 100) : 0;
        return `<button class="row" data-action="cat-search" data-name="${esc(c.name)}">${iconHTML(c, 'sm')}
          <div class="main"><div class="title">${esc(c.name)} <span class="sub">· ${g.n}</span></div>
          ${type !== 'transfer' ? `<div class="bar"><div style="width:${pct}%;background:${shade(rank.get(g.key + type))}"></div></div>` : ''}</div>
          <div style="text-align:right"><div class="amount ${type}">${fmt(g.total)}</div>${type !== 'transfer' ? `<div class="sub">${pct}%</div>` : ''}</div></button>`;
      }).join('')}</div>`;
    }).join('');
  } else {
    const days = new Map();
    for (const t of txns) { if (!days.has(t.date)) days.set(t.date, []); days.get(t.date).push(t); }
    body = [...days.entries()].map(([date, list]) => {
      const net = list.reduce((s, t) => s + (t.type === 'expense' ? -t.amount : t.type === 'income' ? t.amount : 0), 0);
      const label = fromISO(date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
      return `<div class="day-head"><span>${date === todayISO() ? 'Today' : esc(label)}</span><span>${net ? (net > 0 ? '+' : '−') + fmt(Math.abs(net)) : ''}</span></div>
        <div class="card">${list.map(txnRowHTML).join('')}</div>`;
    }).join('');
  }

  return `
    ${periodControlsHTML()}
    <div class="segmented">${types.map(([k, l]) => `<button data-action="list-type" data-type="${k}" class="${ui.listType === k ? 'active' : ''}">${l}</button>`).join('')}</div>
    <div class="field-row" style="margin-bottom:10px">
      <input class="search" style="margin:0;flex:2" type="search" placeholder="Search notes, categories, amounts" value="${esc(ui.search)}" data-input="search">
      <div class="segmented" style="margin:0;flex:1">
        <button data-action="list-mode" data-mode="date" class="${ui.listMode === 'date' ? 'active' : ''}">Date</button>
        <button data-action="list-mode" data-mode="category" class="${ui.listMode === 'category' ? 'active' : ''}">Cat.</button>
      </div>
    </div>
    <div id="list-body">${body}</div>`;
}

function viewRecurring() {
  const rules = [...data.recurring].sort((a, b) => (a.paused - b.paused) || String(nextDate(a) || '9').localeCompare(String(nextDate(b) || '9')));
  const rows = rules.map((r) => {
    const c = byId('categories', r.categoryId);
    const nd = nextDate(r);
    const status = r.paused ? 'Paused' : nd ? `Next: ${fromISO(nd).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}` : 'Finished';
    return `<button class="row" data-action="edit-rule" data-id="${esc(r.id)}">${iconHTML(c, 'sm')}
      <div class="main"><div class="title">${esc(r.note || c?.name || 'Recurring')}</div><div class="sub">${esc(ruleSummary(r))} · ${esc(status)}</div></div>
      <div class="amount ${esc(r.type)}" style="${r.paused ? 'opacity:.5' : ''}">${r.type === 'expense' ? '−' : '+'}${fmt(r.amount)}</div></button>`;
  }).join('');
  const monthly = data.recurring.filter((r) => !r.paused && nextDate(r)).reduce((s, r) => {
    const perMonth = { day: 30.44, week: 4.345, month: 1, year: 1 / 12 }[r.unit] / r.every;
    return s + (r.type === 'expense' ? 1 : -1) * r.amount * perMonth;
  }, 0);
  return `
    <div class="topbar"><h1>Recurring</h1></div>
    <p class="hint">Enter a regular payment once and it is added for you on each due date. If the app was closed on a due date, the entry is added the next time you open it.</p>
    ${rules.length ? `<div class="card">${rows}</div>
      <p class="hint">Average recurring cost: <b>${fmt(Math.round(monthly))}</b> per month</p>` : `<div class="empty">No recurring payments yet.</div>`}
    <div style="margin-top:16px"><button class="btn" data-action="new-rule">Add recurring payment</button></div>`;
}

function viewSettings() {
  const s = data.settings;
  const catRows = data.categories.filter((c) => c.type === ui.catType && !c.archived).map((c, i) => `
    <div class="row">
      <button style="display:flex;align-items:center;gap:12px;flex:1;min-width:0;text-align:left" data-action="edit-cat" data-id="${esc(c.id)}">${iconHTML(c, 'sm')}<span class="title">${esc(c.name)}</span></button>
      <button class="row-btn" data-action="move-cat" data-id="${esc(c.id)}" aria-label="Move up" ${i > 0 ? '' : 'style="visibility:hidden"'}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button>
      <button class="row-btn" data-action="edit-cat" data-id="${esc(c.id)}" aria-label="Rename"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></button>
      <button class="row-btn danger" data-action="delete-cat" data-id="${esc(c.id)}" aria-label="Delete"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </div>`).join('');
  const accRows = activeAccounts().map((a) => `
    <button class="row" data-action="edit-acc" data-id="${esc(a.id)}">${iconHTML(a, 'sm')}
      <div class="main"><div class="title">${esc(a.name)}</div></div>
      <div class="amount">${fmt(accountBalance(a.id))}</div><span class="chev">›</span></button>`).join('');
  return `
    <div class="topbar"><h1>Settings</h1></div>

    <h2>Categories</h2>
    <div class="segmented">
      <button data-action="cat-type" data-type="expense" class="${ui.catType === 'expense' ? 'active' : ''}">Expense</button>
      <button data-action="cat-type" data-type="income" class="${ui.catType === 'income' ? 'active' : ''}">Income</button>
    </div>
    <p class="hint">Tap a category or ✎ to rename it or change its icon. ✕ deletes it, ↑ moves it up.</p>
    <div class="card">${catRows}</div>
    <div style="margin-top:8px"><button class="btn secondary" data-action="new-cat">Add category</button></div>

    <h2>Accounts</h2>
    <div class="card">${accRows}</div>
    <div style="margin-top:8px"><button class="btn secondary" data-action="new-acc">Add account</button></div>

    <h2>Preferences</h2>
    <div class="card" style="padding:12px 14px">
      <div class="field"><label>Currency</label>
        <select data-change="currency">${[...new Set([s.currency, ...CURRENCIES])].map((c) => `<option ${c === s.currency ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
      <div class="field" style="margin:0"><label>Week starts on</label>
        <select data-change="weekStart"><option value="1" ${s.weekStart === 1 ? 'selected' : ''}>Monday</option><option value="0" ${s.weekStart === 0 ? 'selected' : ''}>Sunday</option></select></div>

    </div>

    <h2>Automatic backup</h2>
    <div id="cloud-box">${cloudBoxHTML()}</div>

    <h2>Your data</h2>
    <p class="hint">${cloud.cloudConnected() ? 'Your data is on this iPhone, with encrypted copies on your backup server.' : 'Everything is stored only on this iPhone.'} Save a file to iCloud Drive now and then as a second safety net. The file is not encrypted, so anyone who opens it can read it. Removing the app from your home screen deletes its data.</p>
    <div class="card" style="padding:12px 14px;margin-bottom:8px">
      <label class="switch-row"><span>Backup reminder</span>
        <input type="checkbox" class="switch" data-change="backupReminder" ${s.backupReminder ? 'checked' : ''}></label>
      ${s.backupReminder ? `<div class="field" style="margin:12px 0 0"><label>Remind me</label>
        <select data-change="backupEvery">${[['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly']].map(([v, l]) => `<option value="${v}" ${s.backupEvery === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` : ''}
      <p class="hint" style="margin:12px 4px 0">Last file saved: ${esc(lastBackupText())}</p>
    </div>
    <button class="btn secondary" data-action="backup">Download all data (file, not encrypted)</button>
    <button class="btn secondary" data-action="restore">Restore from a file</button>
    ${undoButtonHTML()}
    <button class="btn secondary" data-action="export-csv">Export transactions (CSV)</button>
    <button class="btn danger" data-action="erase">Erase all data</button>
    <input type="file" id="restore-file" accept="application/json,.json" hidden>
    <p class="hint" style="text-align:center;margin-top:20px">${data.transactions.length} transactions · ${data.recurring.length} recurring · version ${APP_VERSION}</p>`;
}

// ---------- render ----------
function applyTheme() { document.documentElement.removeAttribute('data-theme'); }

function viewDamaged() {
  return `<h1 style="margin-top:24px">Your data can't be read</h1>
    <p>The data saved on this phone is there, but the app can't open it. Nothing has been changed or deleted.</p>
    <p>If you have a backup, restore it to carry on. Anything you added after that backup won't be in it, so save the damaged data first in case it can be repaired.</p>
    <div style="margin-top:20px">
      <button class="btn" data-action="cloud-restore">Restore from automatic backup</button>
      <button class="btn secondary" data-action="restore">Restore from a file</button>
      ${damaged.raw ? '<button class="btn secondary" data-action="save-damaged">Save damaged data (file)</button>' : ''}
      <button class="btn secondary" data-action="reload">Try again</button>
      <button class="btn danger" data-action="start-fresh">Start with empty data</button>
    </div>
    <input type="file" id="restore-file" accept="application/json,.json" hidden>
    <p class="hint" style="text-align:center;margin-top:20px">version ${APP_VERSION}</p>`;
}

function render() {
  applyTheme();
  $('#tabbar').hidden = !!(damaged || upgradePending || ui.page);
  if (ui.page) { if (!$(`[data-page="${ui.page}"]`)) drawPage(); return; } // keep what's typed
  if (damaged) { $('#app').innerHTML = viewDamaged(); return; }
  if (upgradePending) { $('#app').innerHTML = viewUpgrade(); return; }
  const views = { home: viewHome, list: viewList, recurring: viewRecurring, settings: viewSettings };
  $('#app').innerHTML = (ui.tab === 'home' ? bannerHTML() : '') + views[ui.tab]();
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === ui.tab));
}

// ---------- sheets ----------
let sheetState = null;

// While a sheet is open, pin the page underneath so nothing behind it can scroll or bounce.
let lockedScrollY = 0;
function lockPage() {
  if (document.body.classList.contains('sheet-open')) return;
  lockedScrollY = window.scrollY;
  document.body.style.top = `-${lockedScrollY}px`;
  document.body.classList.add('sheet-open');
}
function unlockPage() {
  if (!document.body.classList.contains('sheet-open')) return;
  document.body.classList.remove('sheet-open');
  document.body.style.top = '';
  window.scrollTo(0, lockedScrollY);
}
function openSheet(state) { sheetState = state; lockPage(); renderSheet(); }
function closeSheet() { sheetState = null; $('#sheet-root').innerHTML = ''; unlockPage(); }

// Stop iOS from rubber-banding the sheet or the page. iOS only lets us cancel a drag before it
// starts scrolling, so we decide at the start of each drag, and also keep the sheet one pixel away
// from its top and bottom edges so a drag there scrolls the sheet instead of bouncing it.
let touchX = 0, touchY = 0;
const canScroll = (el) => el && el.isConnected && el.scrollHeight > el.clientHeight + 1;
document.addEventListener('touchstart', (e) => {
  if (!sheetState || e.touches.length !== 1) return;
  touchX = e.touches[0].clientX;
  touchY = e.touches[0].clientY;
  const sheet = e.target.closest('.sheet');
  if (!canScroll(sheet)) return;
  const max = sheet.scrollHeight - sheet.clientHeight;
  if (sheet.scrollTop <= 0) sheet.scrollTop = 1;
  else if (sheet.scrollTop >= max) sheet.scrollTop = max - 1;
}, { passive: true });
document.addEventListener('touchmove', (e) => {
  if (!sheetState) return;
  if (e.touches.length !== 1) { e.preventDefault(); return; }
  const x = e.touches[0].clientX, y = e.touches[0].clientY;
  const dy = y - touchY;
  touchX = x; touchY = y;
  const sheet = e.target.closest('.sheet');
  if (!canScroll(sheet)) { e.preventDefault(); return; }
  const atTop = sheet.scrollTop <= 0;
  const atBottom = sheet.scrollTop >= sheet.scrollHeight - sheet.clientHeight;
  if ((atTop && dy > 0) || (atBottom && dy < 0)) e.preventDefault();
}, { passive: false });

function renderSheet() {
  if (!sheetState) return;
  const builders = { txn: sheetTxn, rule: sheetRule, cat: sheetCat, acc: sheetAcc, period: sheetPeriod };
  const scrollTop = $('#sheet-root .sheet')?.scrollTop || 0;
  const first = !$('#sheet-root .sheet');
  $('#sheet-root').innerHTML = `<div class="sheet-backdrop ${first ? 'anim' : ''}" data-action="close-sheet"></div><div class="sheet ${first ? 'anim' : ''}">${builders[sheetState.kind]()}</div>`;
  $('#sheet-root .sheet').scrollTop = scrollTop;
}

function sheetHead(title) {
  return `<div class="sheet-head"><button data-action="close-sheet" style="text-align:left">Cancel</button><span class="title">${esc(title)}</span><button class="save" data-action="save-sheet">Save</button></div>`;
}

function categoryPickerHTML(type, selected) {
  return `<div class="pick-grid">${activeCats(type).map((c) => `
    <button class="pick ${c.id === selected ? 'selected' : ''}" data-action="pick" data-field="categoryId" data-value="${esc(c.id)}">${iconHTML(c, 'sm')}<span class="n">${esc(c.name)}</span></button>`).join('')}</div>`;
}

function accountOptions(selected) {
  return data.accounts.filter((a) => !a.archived || a.id === selected).map((a) => `<option value="${esc(a.id)}" ${a.id === selected ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
}

// ---------- calculator keypad ----------
const OPS = ['+', '−', '×', '÷'];
const KEYS = [['C', 'fn'], ['⌫', 'fn'], ['÷', 'op'], ['×', 'op'], ['7'], ['8'], ['9'], ['−', 'op'], ['4'], ['5'], ['6'], ['+', 'op'], ['1'], ['2'], ['3'], ['=', 'eq'], ['0', 'zero'], ['.']];

function calcDisplay(f) {
  const expr = f.amountText || '';
  const hasOp = OPS.some((o) => expr.slice(1).includes(o));
  const v = parseAmount(expr.replace(/[+−×÷.]$/, ''));
  const preview = hasOp && Number.isFinite(v) ? `= ${fmt(v)}` : '';
  return `<div class="calc-expr ${esc(f.type)}">${esc(expr) || '0'}</div><div class="calc-preview">${esc(preview) || esc(data.settings.currency)}</div>`;
}

function calculatorHTML(f) {
  return `<div class="calc-display" id="calc-display">${calcDisplay(f)}</div>
    <div class="calc-pad">${KEYS.map(([k, cls = '']) => `<button class="calc-key ${cls}" data-action="key" data-k="${k}">${k}</button>`).join('')}</div>`;
}

function pressKey(k) {
  const f = sheetState.form;
  let e = f.amountText || '';
  const last = e.slice(-1);
  const lastNum = e.split(/[+−×÷]/).pop();
  if (k === 'C') e = '';
  else if (k === '⌫') e = e.slice(0, -1);
  else if (k === '=') {
    const v = parseAmount(e.replace(/[+−×÷.]$/, ''));
    if (Number.isFinite(v)) e = v > 0 ? String(v / 100) : '';
    else return toast('Check the calculation');
  } else if (OPS.includes(k)) {
    if (!e) return;
    e = OPS.includes(last) || last === '.' ? e.slice(0, -1) + k : e + k;
  } else if (k === '.') {
    if (lastNum.includes('.')) return;
    e += lastNum === '' ? '0.' : '.';
  } else {
    if (/\.\d\d$/.test(lastNum)) return;      // max 2 decimals
    if (lastNum === '0') e = e.slice(0, -1);  // no leading zeros
    e += k;
  }
  if (e.length > 40) return;
  f.amountText = e;
  $('#calc-display').innerHTML = calcDisplay(f);
}

function sheetTxn() {
  const f = sheetState.form;
  const isNew = !sheetState.id;
  const types = [['expense', 'Expense'], ['income', 'Income'], ['transfer', 'Transfer']];
  return `${sheetHead(isNew ? 'New entry' : 'Edit entry')}
    <div class="segmented">${types.map(([k, l]) => `<button data-action="pick" data-field="type" data-value="${k}" class="${f.type === k ? 'active' : ''}">${l}</button>`).join('')}</div>
${calculatorHTML(f)}
    <div class="field"><label>Note</label><input type="text" value="${esc(f.note)}" data-input="note" placeholder="Optional"></div>
    <div class="field"><label>Date</label><input type="date" value="${esc(f.date)}" data-change-form="date"></div>
    ${f.type === 'transfer' ? `
      <div class="field-row field">
        <div><label class="hint">From</label><select data-change-form="accountId">${accountOptions(f.accountId)}</select></div>
        <div><label class="hint">To</label><select data-change-form="toAccountId">${accountOptions(f.toAccountId)}</select></div>
      </div>` : `
      <div class="field"><label>Account</label><select data-change-form="accountId">${accountOptions(f.accountId)}</select></div>
      <div class="field"><label>Category</label>${categoryPickerHTML(f.type, f.categoryId)}</div>`}
    ${f.recurringId ? `<p class="hint">↻ Added automatically by a recurring payment. Edits here change only this entry.</p>` : ''}
    ${isNew && f.type !== 'transfer' ? `<button class="btn secondary" data-action="txn-to-rule">Make this a recurring payment…</button>` : ''}
    ${!isNew ? `<button class="btn danger" data-action="delete-txn">Delete entry</button>` : ''}`;
}

function sheetRule() {
  const f = sheetState.form;
  const isNew = !sheetState.id;
  return `${sheetHead(isNew ? 'New recurring' : 'Edit recurring')}
    <div class="segmented">${[['expense', 'Expense'], ['income', 'Income']].map(([k, l]) => `<button data-action="pick" data-field="type" data-value="${k}" class="${f.type === k ? 'active' : ''}">${l}</button>`).join('')}</div>
${calculatorHTML(f)}
    <div class="field"><label>Name</label><input type="text" value="${esc(f.note)}" data-input="note" placeholder="e.g. Monthly donation"></div>
    <div class="field"><label>Repeats every</label>
      <div class="field-row">
        <input type="number" min="1" max="99" inputmode="numeric" value="${esc(f.every)}" data-input="every" style="flex:0 0 80px">
        <select data-change-form="unit">${['day', 'week', 'month', 'year'].map((u) => `<option value="${u}" ${f.unit === u ? 'selected' : ''}>${UNIT_LABEL[u][f.every == 1 ? 0 : 1]}</option>`).join('')}</select>
      </div></div>
    <div class="field-row field">
      <div><label class="hint">First payment</label><input type="date" value="${esc(f.start)}" data-change-form="start"></div>
      <div><label class="hint">Ends (optional)</label><input type="date" value="${esc(f.end)}" data-change-form="end"></div>
    </div>
    <div class="field"><label>Account</label><select data-change-form="accountId">${accountOptions(f.accountId)}</select></div>
    <div class="field"><label>Category</label>${categoryPickerHTML(f.type, f.categoryId)}</div>
    ${isNew && f.start < todayISO() ? `<p class="hint">The first payment date is in the past, so entries from then until today will be added when you save.</p>` : ''}
    ${!isNew ? `<p class="hint">Changes apply to future entries. Entries already added stay as they are.</p>
      <button class="btn secondary" data-action="toggle-pause">${f.paused ? 'Resume' : 'Pause'}</button>
      <button class="btn danger" data-action="delete-rule">Delete recurring payment</button>` : ''}`;
}

function iconEditorHTML(f) {
  return `
    <div class="field"><label>Icon</label>
      <div class="icon-grid">${ICON_KEYS.map((k) => `<button data-action="pick" data-field="icon" data-value="${k}" class="${f.icon === k ? 'selected' : ''}" aria-label="${k}">${svgIcon(k, 22)}</button>`).join('')}</div></div>`;
}

function sheetCat() {
  const f = sheetState.form;
  return `${sheetHead(sheetState.id ? 'Edit category' : 'New category')}
    <div class="field"><label>Name</label><input type="text" value="${esc(f.name)}" data-input="name" placeholder="Category name"></div>
    ${!sheetState.id ? `<div class="segmented">${[['expense', 'Expense'], ['income', 'Income']].map(([k, l]) => `<button data-action="pick" data-field="type" data-value="${k}" class="${f.type === k ? 'active' : ''}">${l}</button>`).join('')}</div>` : ''}
    ${iconEditorHTML(f)}
    ${sheetState.id ? `<button class="btn danger" data-action="delete-cat">Delete category</button>` : ''}`;
}

function sheetAcc() {
  const f = sheetState.form;
  return `${sheetHead(sheetState.id ? 'Edit account' : 'New account')}
    <div class="field"><label>Name</label><input type="text" value="${esc(f.name)}" data-input="name" placeholder="Account name"></div>
    <div class="field"><label>Starting balance</label><input type="text" inputmode="decimal" value="${esc(f.initialText)}" data-input="initialText" placeholder="0"></div>
    ${iconEditorHTML(f)}
    ${sheetState.id ? `<button class="btn danger" data-action="delete-acc">Delete account</button>` : ''}`;
}

function defaultAccountId() { return ui.account !== 'all' ? ui.account : activeAccounts()[0]?.id; }

function newTxn(type, categoryId) {
  const accs = activeAccounts();
  openSheet({
    kind: 'txn', id: null,
    form: {
      type, amountText: '', categoryId: categoryId || null,
      accountId: defaultAccountId(), toAccountId: accs.find((a) => a.id !== defaultAccountId())?.id || accs[0]?.id,
      date: ui.periodKind === 'day' ? ui.anchor : todayISO(), note: '',
    },
  });
}

function newRule(prefill = {}) {
  openSheet({
    kind: 'rule', id: null,
    form: { type: 'expense', amountText: '', categoryId: null, accountId: defaultAccountId(), note: '', every: 1, unit: 'month', start: todayISO(), end: '', paused: false, ...prefill },
  });
}

function saveSheet() {
  syncTabs();
  if (damaged || upgradePending) return render();
  const s = sheetState, f = s.form;
  if (s.recheck) { s.recheck = false; return toast('Your data changed in another tab. Check the account and category, then save again.'); }
  let ok, message = '';
  if (s.kind === 'txn') {
    const amount = parseAmount(f.amountText);
    if (!(amount > 0)) return toast('Enter an amount');
    if (f.type !== 'transfer' && !f.categoryId) return toast('Pick a category');
    if (f.type === 'transfer' && f.accountId === f.toAccountId) return toast('Choose two different accounts');
    ok = commit(() => {
      let t = byId('transactions', s.id);
      if (!t) { // new, or deleted in another tab while this form was open
        t = { id: s.id || uid(), created: f.created || Date.now() };
        if (f.recurringId) t.recurringId = f.recurringId;
        data.transactions.push(t);
      }
      Object.assign(t, {
        type: f.type, amount, date: f.date || todayISO(), note: f.note.trim(), accountId: f.accountId,
        categoryId: f.type === 'transfer' ? null : f.categoryId, toAccountId: f.type === 'transfer' ? f.toAccountId : null, updated: Date.now(),
      });
    });
    message = s.id ? 'Saved' : `${f.type === 'expense' ? 'Expense' : f.type === 'income' ? 'Income' : 'Transfer'} added`;
  } else if (s.kind === 'rule') {
    const amount = parseAmount(f.amountText);
    const every = Math.max(1, Math.min(99, parseInt(f.every, 10) || 1));
    if (!(amount > 0)) return toast('Enter an amount');
    if (!f.categoryId) return toast('Pick a category');
    if (!f.start) return toast('Pick the first payment date');
    if (f.end && f.end < f.start) return toast('End date is before the first payment');
    const fields = { type: f.type, amount, categoryId: f.categoryId, accountId: f.accountId, note: f.note.trim(), every, unit: f.unit, start: f.start, end: f.end || null, paused: f.paused };
    let added = 0;
    ok = commit(() => {
      added = addDueEntries(); // anything already due under the old schedule
      if (!s.id) data.recurring.push({ id: uid(), count: 0, ...fields });
      else {
        let r = byId('recurring', s.id);
        if (!r) data.recurring.push(r = { id: s.id, count: f.count, start: f.start, unit: f.unit, every }); // deleted in another tab
        changeRule(r, fields);
      }
      added += addDueEntries();
    });
    message = added ? addedText(added) : s.id ? 'Saved' : 'Recurring payment added';
  } else if (s.kind === 'cat') {
    if (!f.name.trim()) return toast('Enter a name');
    ok = commit(() => {
      let c = byId('categories', s.id);
      if (!c) data.categories.push(c = { id: s.id || uid(), archived: false });
      Object.assign(c, { name: f.name.trim(), icon: f.icon || 'tag', type: f.type });
    });
    if (ok) ui.catType = f.type;
  } else if (s.kind === 'acc') {
    if (!f.name.trim()) return toast('Enter a name');
    const initial = f.initialText.trim() ? parseAmount(f.initialText) : 0;
    if (Number.isNaN(initial)) return toast('Check the starting balance. Type it like 12,500 or 12500.50');
    ok = commit(() => {
      let a = byId('accounts', s.id);
      if (!a) data.accounts.push(a = { id: s.id || uid(), archived: false });
      Object.assign(a, { name: f.name.trim(), icon: f.icon || 'wallet', initial });
    });
  }
  if (!ok) return; // save() has said why; keep the form and what was typed
  if (message) toast(message);
  closeSheet(); render();
}

// ---------- backup / export ----------
// Returns false only if the share sheet was cancelled. iOS can't tell us whether the file was
// actually saved, so anything else counts as done.
async function shareOrDownload(filename, text, mime) {
  const file = new File([text], filename, { type: mime });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}

// The last backup time and the "Later" snooze are kept apart from the data, so restoring an
// older backup file doesn't wind them back.
const BACKUP_KEY = 'money-tracker-backup';
const BACKUP_UNITS = { day: 'day', week: 'week', month: 'month' };
function backupState() {
  try { return JSON.parse(localStorage.getItem(BACKUP_KEY)) || {}; } catch { return {}; }
}
function setBackupState(patch) {
  try { localStorage.setItem(BACKUP_KEY, JSON.stringify({ ...backupState(), ...patch })); } catch {}
}

async function backup() {
  const ok = await shareOrDownload(`money-backup-${todayISO()}.json`, JSON.stringify(data, null, 1), 'application/json');
  if (!ok) return false;
  setBackupState({ last: new Date().toISOString(), snoozedUntil: null });
  render();
  return true;
}

// Due when the reminder is on, there is something to lose, and the last backup is older than the chosen interval.
function backupDue() {
  const s = data.settings;
  if (!s.backupReminder || !data.transactions.length) return false;
  const c = cloud.cloudStatus();
  if (cloud.cloudConnected() && !c.error && !c.paused) return false; // automatic backup has it covered
  const { last: lastFile, snoozedUntil } = backupState();
  const last = Math.max(lastFile ? Date.parse(lastFile) : 0, (cloud.cloudConnected() && c.last) || 0);
  const today = todayISO();
  if (snoozedUntil && today < snoozedUntil) return false;
  if (!last) return true;
  return today >= addUnits(toISO(new Date(last)), BACKUP_UNITS[s.backupEvery] || 'week', 1);
}

function lastBackupText() {
  const { last } = backupState();
  if (!last) return 'Never';
  const d = new Date(last);
  const days = Math.round((fromISO(todayISO()) - fromISO(toISO(d))) / 86400000);
  const when = days === 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
  return `${when} · ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

function backupBannerHTML() {
  if (!backupDue()) return '';
  const { last } = backupState();
  return `<div class="banner">
    <div class="banner-text"><b>Time to back up</b><span>${last ? `Last backup: ${esc(lastBackupText().split(' · ')[0].toLowerCase())}.` : 'You haven\'t backed up yet.'} Save a copy to iCloud Drive so your data is safe.</span></div>
    <div class="banner-actions">
      <button class="btn" data-action="backup">Back up now</button>
      <button class="btn secondary" data-action="snooze-backup">Later</button>
    </div>
  </div>`;
}

function csvCell(v) { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }

function exportCSV() {
  const rows = [['Date', 'Type', 'Category', 'Account', 'To account', 'Amount', 'Currency', 'Note', 'Recurring']];
  for (const t of [...data.transactions].sort((a, b) => a.date.localeCompare(b.date))) {
    rows.push([t.date, t.type, t.type === 'transfer' ? '' : byId('categories', t.categoryId)?.name, byId('accounts', t.accountId)?.name,
      t.type === 'transfer' ? byId('accounts', t.toAccountId)?.name : '', (t.amount / 100).toFixed(2), data.settings.currency, t.note, t.recurringId ? 'yes' : '']);
  }
  shareOrDownload(`money-${todayISO()}.csv`, rows.map((r) => r.map(csvCell).join(',')).join('\n'), 'text/csv');
}

function restore(file) {
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const d = upgrade(readData(reader.result));
      if (!confirm(replaceQuestion(d))) return;
      if (await replaceData(d)) toast('Backup restored');
    } catch (e) { alert('Could not restore: ' + e.message); }
  };
  reader.readAsText(file);
}

const entries = (n) => `${n} ${n === 1 ? 'transaction' : 'transactions'}`;
function replaceQuestion(d, when) {
  const now = damaged ? 'The damaged data on this phone' : `The ${entries(data.transactions.length)} on this phone now`;
  return `This backup${when ? ` from ${when}` : ''} has ${entries(d.transactions.length)}.\n\n${now} will be replaced. A copy is kept so you can undo.`;
}

// Swaps in restored data, after putting aside a copy of what is on the phone now.
let undoInfo = null;
async function replaceData(next) {
  syncTabs();
  const before = damaged
    ? damaged.raw && { damaged: true, text: damaged.raw, count: null }
    : data.transactions.length > 0 && { text: JSON.stringify(data), count: data.transactions.length };
  if (before) {
    before.at = Date.now();
    try { await cloud.kvSet('undo', before); undoInfo = { ...before, text: null }; }
    catch (e) { if (!confirm('A copy of your current data could not be kept, so you won\'t be able to undo. Restore anyway?')) return false; }
  }
  const old = { data, damaged, upgradePending };
  data = next; damaged = null; upgradePending = false;
  if (!save()) { ({ data, damaged, upgradePending } = old); render(); return false; }
  if (cloud.cloudStatus().paused) cloud.pauseCloud(null);
  ui.page = null; ui.account = 'all'; render(); window.scrollTo(0, 0);
  return true;
}

function undoButtonHTML() {
  if (!undoInfo) return '';
  return undoInfo.damaged
    ? '<button class="btn secondary" data-action="undo-restore">Save the old damaged data (file)</button>'
    : `<button class="btn secondary" data-action="undo-restore">Undo restore (back to ${entries(undoInfo.count)})</button>`;
}

async function undoRestore() {
  try {
    const copy = await cloud.kvGet('undo');
    if (copy.damaged) { shareOrDownload(`money-damaged-${todayISO()}.txt`, copy.text, 'text/plain'); return; }
    const d = upgrade(readData(copy.text));
    if (!confirm(`Go back to the data from before the restore, ${whenText(copy.at)}? It has ${entries(d.transactions.length)}. What is on this phone now is kept, so you can switch back.`)) return;
    if (await replaceData(d)) toast('Restore undone');
  } catch (e) { alert('Could not undo: ' + e.message); }
}

// ---------- automatic backup: status ----------
function whenText(ms) {
  const d = new Date(ms);
  const days = Math.round((fromISO(todayISO()) - fromISO(toISO(d))) / 86400000);
  const day = days === 0 ? 'today' : days === 1 ? 'yesterday' : `on ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  return `${day} at ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}

const PAUSED_TEXT = {
  empty: 'This phone has no transactions, but your last backup does. Nothing is being sent, and your backups are safe.',
  erased: 'You erased the data on this phone. Nothing is being sent, and your backups are safe.',
};

function cloudText() {
  const c = cloud.cloudStatus();
  const last = c.last ? `Backed up ${whenText(c.last)}` : 'No backup yet';
  const lastLine = c.last ? `Last backup: ${whenText(c.last)}` : 'No backup yet';
  if (c.busy) return { title: 'Backing up…', detail: '' };
  if (c.paused) return { title: 'Paused', detail: `${PAUSED_TEXT[c.paused]} ${lastLine}.`, bad: true };
  if (c.error?.kind === 'offline') return { title: last, detail: 'You\'re offline. New changes will be sent when you\'re connected and the app is open.' };
  if (c.error) return { title: 'Backup failed', detail: `${c.error.message} ${lastLine}.`, bad: true };
  return { title: last, detail: c.last ? '' : 'The first copy is sent shortly after you add something.' };
}

function cloudBoxHTML() {
  if (!cloud.cloudConnected()) return `<p class="hint">Sends an encrypted copy of your data to your own private server shortly after each change.</p>
    <button class="btn secondary" data-action="cloud-setup">Set up automatic backup</button>
    <button class="btn secondary" data-action="cloud-restore">Restore onto this phone</button>`;
  const t = cloudText();
  return `<div class="card" style="padding:12px 16px;margin-bottom:8px" role="status">
      <b${t.bad ? ' style="color:var(--danger)"' : ''}>${esc(t.title)}</b>${t.detail ? `<p class="hint" style="margin:4px 0 0">${esc(t.detail)}</p>` : ''}</div>
    ${cloud.cloudStatus().paused
      ? '<button class="btn secondary" data-action="cloud-resume">Turn automatic backup back on</button>'
      : '<button class="btn secondary" data-action="cloud-now">Back up now</button>'}
    <button class="btn secondary" data-action="cloud-restore">Restore a backup</button>
    <button class="btn secondary" data-action="cloud-setup">Change server or passwords</button>
    <button class="btn danger" data-action="cloud-off">Turn off automatic backup</button>`;
}

// Overview shows a warning when backups stopped: at once if only the user can fix it, otherwise
// after a day of failing.
function cloudBannerHTML() {
  if (!cloud.cloudConnected()) return '';
  const { paused, error } = cloud.cloudStatus();
  const needsUser = error && ['passcode', 'too-big', 'setup'].includes(error.kind);
  if (!paused && !needsUser && !(error && Date.now() - error.since > 86400000)) return '';
  const t = cloudText();
  return `<div class="banner">
    <div class="banner-text"><b>${paused ? 'Automatic backup is paused' : 'Automatic backup isn\'t working'}</b><span>${esc(t.detail)}</span></div>
    <div class="banner-actions">
      ${paused ? '<button class="btn" data-action="cloud-restore">Restore</button><button class="btn secondary" data-action="cloud-resume">Turn on</button>'
        : '<button class="btn" data-action="cloud-now">Try again</button><button class="btn secondary" data-action="backup">Save file</button>'}
    </div>
  </div>`;
}
const bannerHTML = () => cloudBannerHTML() || backupBannerHTML();

// Redraws only the status, so nothing jumps while the user is doing something else.
let shownBanner = '';
function cloudChanged() {
  const banner = bannerHTML();
  const bannerNew = banner !== shownBanner;
  shownBanner = banner;
  if (ui.page || damaged || upgradePending) return;
  if (ui.tab === 'settings' && $('#cloud-box')) $('#cloud-box').innerHTML = cloudBoxHTML();
  else if (ui.tab === 'home' && bannerNew) render();
}

async function backUpNow() {
  if (!data.transactions.length) { toast('There is nothing to back up yet'); return; }
  toast(await cloud.send(true) ? 'Backed up' : 'Backup failed');
}

// ---------- automatic backup: full-page screens ----------
let pageState = {};
function openPage(page, state = {}) { ui.page = page; pageState = state; closeSheet(); $('#tabbar').hidden = true; drawPage(); window.scrollTo(0, 0); }
function closePage() { ui.page = null; render(); window.scrollTo(0, 0); }
function drawPage() {
  $('#app').innerHTML = `<div class="page" data-page="${ui.page}">${ui.page === 'setup' ? viewSetup() : viewCloudRestore()}</div>`;
}

function viewSetup() {
  const field = (id, label, attrs) => `<div class="field"><label for="${id}">${label}</label><input id="${id}" autocapitalize="off" autocorrect="off" spellcheck="false" ${attrs}></div>`;
  return `<h1>${pageState.restoring ? 'Connect to your backups' : 'Automatic backup'}</h1>
    <p class="hint" style="margin:10px 0 18px">${pageState.restoring ? 'Enter the same details you used before. This also turns on automatic backup on this phone.' : 'If your server already has backups, enter the same encryption password you used before.'}</p>
    ${field('c-url', 'Server address', `type="url" inputmode="url" autocomplete="off" placeholder="money-backup.yourname.workers.dev"`)}
    ${field('c-pass', 'Server passcode', 'type="password" autocomplete="off"')}
    ${field('c-pw', 'Encryption password (at least 12 characters)', 'type="password" autocomplete="off"')}
    ${pageState.restoring ? '' : field('c-pw2', 'Encryption password again', 'type="password" autocomplete="off"')}
    <label class="switch-row" style="margin:4px 4px 16px"><span>Show what I type</span><input type="checkbox" class="switch" id="c-show"></label>
    ${pageState.restoring ? '' : `<div class="card" style="padding:14px 16px;margin-bottom:16px">
      <b>Write down the encryption password</b>
      <p class="hint" style="margin:4px 0 12px">Your data is locked with it before it leaves this phone. If you lose it, nobody can recover your backups: not the server, not Cloudflare, not the app.</p>
      <label class="switch-row"><span>I've saved it somewhere safe</span><input type="checkbox" class="switch" id="c-ack"></label></div>`}
    <p id="c-msg" role="alert" style="color:var(--danger);margin:0 4px 12px" hidden></p>
    <button class="btn" data-action="cloud-connect" id="c-go">Connect</button>
    <div id="c-new" hidden><button class="btn danger" data-action="cloud-connect" data-new="1">I lost the old password. Start new backups</button></div>
    <button class="btn secondary" data-action="close-page" style="margin-top:8px">Cancel</button>`;
}

async function connectCloud(startNew) {
  const { restoring } = pageState;
  const val = (id) => $('#' + id)?.value ?? '';
  const say = (msg) => { const m = $('#c-msg'); if (m) { m.textContent = msg; m.hidden = !msg; } };
  if (!val('c-url').trim() || !val('c-pass').trim() || !val('c-pw')) return say('Fill in all the fields.');
  if (val('c-pw').length < 12) return say('The encryption password needs at least 12 characters.');
  if (!restoring && val('c-pw') !== val('c-pw2')) return say('The two encryption passwords don\'t match.');
  if (!restoring && val('c-pw') === val('c-pass').trim()) return say('Use a different encryption password. The server knows the passcode, so it must not be the same.');
  if (!restoring && !$('#c-ack').checked) return say('Save the encryption password somewhere safe first, then turn on the switch.');
  if (startNew && !confirm('New backups will use the password you typed. The older backups stay on the server until they age out, but only the old password can open them.')) return;
  say('');
  const buttons = document.querySelectorAll('.page button');
  const go = $('#c-go');
  buttons.forEach((b) => { b.disabled = true; }); go.textContent = 'Connecting…';
  try {
    const found = await cloud.connect({ url: val('c-url'), passcode: val('c-pass'), password: val('c-pw'), startNew, mustExist: restoring });
    if (restoring || (found && !startNew && (damaged || !data.transactions.length))) openCloudRestore();
    else { closePage(); toast('Automatic backup is on'); cloud.send(); }
  } catch (e) {
    console.error(e);
    buttons.forEach((b) => { b.disabled = false; }); go.textContent = 'Connect';
    say(e instanceof cloud.BackupError ? e.message : 'Something went wrong on this device. ' + e.message);
    $('#c-new').hidden = restoring || !['password', 'damaged'].includes(e.kind);
  }
}

async function openCloudRestore() {
  if (!cloud.cloudConnected()) { openPage('setup', { restoring: true }); return; }
  openPage('restore', { loading: true });
  const mine = pageState;
  try { mine.items = await cloud.listBackups(); }
  catch (e) { mine.error = e.message; }
  mine.loading = false;
  if (pageState === mine && ui.page === 'restore') drawPage();
}

function viewCloudRestore() {
  const { loading, error, items, opening, asking, message } = pageState;
  let body;
  if (loading) body = '<p class="empty">Loading your backups…</p>';
  else if (error) body = `<p class="empty">${esc(error)}</p><button class="btn secondary" data-action="cloud-restore">Try again</button>`;
  else if (!items.length) body = '<p class="empty">There are no backups on the server yet.</p>';
  else body = `<div class="card">${items.map((b) => {
    const d = new Date(b.created);
    return `<button class="row" data-action="cloud-open" data-id="${esc(b.id)}" ${opening ? 'disabled' : ''}><span class="main">${esc(d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))}
      <div class="sub">${esc(d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }))}</div></span><span class="chev">${opening === b.id ? 'Opening…' : '›'}</span></button>`;
  }).join('')}</div>`;
  return `<h1>Restore a backup</h1>
    <p class="hint" style="margin:10px 0 18px">Tap a backup to see how many transactions it has. Nothing changes until you confirm.</p>
    ${message ? `<p role="alert" style="color:var(--danger);margin:0 4px 12px">${esc(message)}</p>` : ''}
    ${asking ? `<div class="card" style="padding:14px 16px;margin-bottom:16px"><div class="field"><label for="r-pw">Encryption password for this backup</label>
      <input id="r-pw" type="password" autocomplete="off" autocapitalize="off"></div>
      <button class="btn" data-action="cloud-open" data-id="${esc(asking)}">Open backup</button></div>` : ''}
    ${body}
    <button class="btn secondary" data-action="close-page" style="margin-top:16px">${damaged ? 'Back' : 'Cancel'}</button>`;
}

async function openCloudBackup(id) {
  const mine = pageState;
  const password = mine.asking === id ? $('#r-pw')?.value : undefined;
  Object.assign(mine, { opening: id, message: '' }); drawPage();
  try {
    const copy = await cloud.openBackup(id, password);
    if (pageState !== mine || ui.page !== 'restore') return;
    const d = upgrade(readData(JSON.stringify(copy.data)));
    mine.opening = null; mine.asking = null; drawPage();
    const item = mine.items.find((b) => b.id === id);
    if (confirm(replaceQuestion(d, whenText(item.created).replace(/^on /, ''))) && await replaceData(d)) toast('Backup restored');
  } catch (e) {
    console.error(e);
    if (pageState !== mine || ui.page !== 'restore') return;
    mine.opening = null;
    mine.asking = ['need-password', 'password'].includes(e.kind) ? id : null;
    mine.message = e.message;
    drawPage(); window.scrollTo(0, 0);
  }
}

// ---------- one-time update of older data ----------
function viewUpgrade() {
  return `<h1 style="margin-top:24px">Save a copy first</h1>
    <p>This version adds a "last changed" time to your ${entries(data.transactions.length)}, so automatic backup and future features can rely on it. No amounts, dates or notes change.</p>
    <p>Save a copy of your data before the update. The file is not encrypted, so keep it somewhere private, such as iCloud Drive.</p>
    <div style="margin-top:20px">
      <button class="btn" data-action="upgrade-save">Save a copy and update</button>
      <button class="btn danger" data-action="upgrade-skip">Update without a copy</button>
    </div>`;
}
function finishUpgrade() {
  if (syncTabs() && !upgradePending) return render(); // another tab has done it
  const old = data;
  data = upgrade(JSON.parse(JSON.stringify(data)));
  if (!save()) { data = old; return; }
  upgradePending = false;
  runRecurring(); render(); toast('Updated');
}

function deleteCategory(cid) {
  const c = byId('categories', cid);
  if (!c) return;
  const used = data.transactions.filter((t) => t.categoryId === cid).length + data.recurring.filter((r) => r.categoryId === cid).length;
  const msg = used
    ? `Delete "${c.name}"? It is used by ${used} ${used === 1 ? 'entry' : 'entries'}. It will disappear from your category lists, and past entries keep their category name.`
    : `Delete "${c.name}"?`;
  if (!confirm(msg)) return;
  if (!commit(() => {
    if (!byId('categories', cid)) return false;
    if ([...data.transactions, ...data.recurring].some((x) => x.categoryId === cid)) byId('categories', cid).archived = true;
    else data.categories = data.categories.filter((x) => x.id !== cid);
  })) return;
  if (sheetState) closeSheet();
  render();
  toast(`Deleted "${c.name}"`);
}

// long-press a category tile on the Overview to edit it
let pressTimer = null, pressFired = false;
document.addEventListener('pointerdown', (e) => {
  const tile = e.target.closest('.cat-row');
  if (!tile?.dataset.cat) return; // deleted categories can't be edited
  pressFired = false;
  pressTimer = setTimeout(() => {
    pressFired = true;
    if (navigator.vibrate) navigator.vibrate(10);
    openSheet({ kind: 'cat', id: tile.dataset.cat, form: { ...byId('categories', tile.dataset.cat) } });
  }, 500);
});
['pointerup', 'pointercancel', 'pointermove'].forEach((ev) => document.addEventListener(ev, (e) => {
  if (ev === 'pointermove' && Math.abs(e.movementX) + Math.abs(e.movementY) < 4) return;
  clearTimeout(pressTimer);
}));
document.addEventListener('contextmenu', (e) => { if (e.target.closest('.cat-row')) e.preventDefault(); });
document.addEventListener('click', (e) => {
  if (pressFired && e.target.closest('.cat-row')) { e.stopImmediatePropagation(); e.preventDefault(); pressFired = false; }
}, true);

// ---------- events ----------
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action], .tabbar button');
  if (!el) return;
  if (el.matches('.tabbar button[data-tab]')) { ui.tab = el.dataset.tab; render(); window.scrollTo(0, 0); return; }
  const { action, id } = el.dataset;
  const f = sheetState?.form;
  switch (action) {
    case 'tab': ui.tab = el.dataset.tab; render(); window.scrollTo(0, 0); break;
    case 'period-kind': ui.periodKind = el.dataset.kind; if (ui.periodKind !== 'custom') ui.anchor = todayISO(); render(); if (ui.periodKind === 'custom') renderSheet(); else closeSheet(); break;
    case 'open-period': openSheet({ kind: 'period' }); break;
    case 'pick-account': ui.account = el.dataset.id; render(); closeSheet(); break;
    case 'period-today': ui.anchor = todayISO(); render(); break;
    case 'shift': shiftPeriod(Number(el.dataset.dir)); break;
    case 'list-type': ui.listType = el.dataset.type; render(); break;
    case 'list-mode': ui.listMode = el.dataset.mode; render(); break;
    case 'cat-search': ui.search = el.dataset.name; ui.listMode = 'date'; render(); break;
    case 'quick-add': newTxn('expense', el.dataset.cat); break;
    case 'new-txn': newTxn(el.dataset.type); break;
    case 'edit-txn': {
      const t = byId('transactions', id);
      openSheet({ kind: 'txn', id, form: { ...t, amountText: String(t.amount / 100), note: t.note || '', toAccountId: t.toAccountId || activeAccounts().find((a) => a.id !== t.accountId)?.id } });
      break;
    }
    case 'delete-txn':
      if (confirm('Delete this entry?')) {
        const gone = sheetState.id;
        if (commit(() => { data.transactions = data.transactions.filter((t) => t.id !== gone); })) { closeSheet(); render(); }
      }
      break;
    case 'txn-to-rule':
      newRule({ type: f.type, amountText: f.amountText, categoryId: f.categoryId, accountId: f.accountId, note: f.note, start: f.date });
      break;
    case 'new-rule': newRule(); break;
    case 'edit-rule': {
      const r = byId('recurring', id);
      openSheet({ kind: 'rule', id, form: { ...r, amountText: String(r.amount / 100), end: r.end || '' } });
      break;
    }
    case 'toggle-pause': {
      const rid = sheetState.id, paused = !f.paused;
      if (commit(() => {
        const r = byId('recurring', rid);
        if (!r) return;
        r.paused = paused;
        if (!paused) r.count = Math.max(r.count, countThrough(r, todayISO())); // don't back-fill the paused stretch
      })) { toast(paused ? 'Paused' : 'Resumed'); closeSheet(); render(); }
      break;
    }
    case 'delete-rule':
      if (confirm('Delete this recurring payment? Entries already added are kept.')) {
        const gone = sheetState.id;
        if (commit(() => { data.recurring = data.recurring.filter((r) => r.id !== gone); })) { closeSheet(); render(); }
      }
      break;
    case 'cat-type': ui.catType = el.dataset.type; render(); break;
    case 'new-cat': openSheet({ kind: 'cat', id: null, form: { name: '', icon: 'tag', type: ui.catType } }); break;
    case 'edit-cat': openSheet({ kind: 'cat', id, form: { ...byId('categories', id) } }); break;
    case 'move-cat': {
      if (commit(() => {
        const list = data.categories;
        const i = list.findIndex((c) => c.id === id);
        let j = i - 1;
        while (j >= 0 && (list[j].type !== list[i].type || list[j].archived)) j--;
        if (j < 0) return false;
        [list[i], list[j]] = [list[j], list[i]];
      })) render();
      break;
    }
    case 'delete-cat': deleteCategory(id || sheetState?.id); break;
    case 'edit-cats': ui.tab = 'settings'; ui.catType = 'expense'; render(); window.scrollTo(0, 0); break;
    case 'new-acc': openSheet({ kind: 'acc', id: null, form: { name: '', icon: 'wallet', initialText: '' } }); break;
    case 'edit-acc': { const a = byId('accounts', id); openSheet({ kind: 'acc', id, form: { ...a, initialText: a.initial ? String(a.initial / 100) : '' } }); break; }
    case 'delete-acc': {
      if (activeAccounts().length <= 1) { toast('You need at least one account'); break; }
      const used = data.transactions.some((t) => t.accountId === sheetState.id || t.toAccountId === sheetState.id);
      if (confirm(used ? 'This account has entries. It will be hidden, and past entries keep it.' : 'Delete this account?')) {
        const gone = sheetState.id;
        const ok = commit(() => {
          if (!byId('accounts', gone) || !activeAccounts().some((a) => a.id !== gone)) return false; // changed in another tab
          if (data.transactions.some((t) => t.accountId === gone || t.toAccountId === gone)) byId('accounts', gone).archived = true;
          else data.accounts = data.accounts.filter((a) => a.id !== gone);
          for (const r of data.recurring) if (r.accountId === gone) r.accountId = activeAccounts()[0].id;
        });
        if (!ok) break;
        if (ui.account === gone) ui.account = 'all';
        closeSheet(); render();
      }
      break;
    }
    case 'pick':
      f[el.dataset.field] = el.dataset.value;
      if (el.dataset.field === 'type' && sheetState.kind !== 'cat') f.categoryId = null;
      renderSheet();
      break;
    case 'key': pressKey(el.dataset.k); break;
    case 'close-sheet': closeSheet(); break;
    case 'save-sheet': saveSheet(); break;
    case 'backup': backup(); break;
    case 'snooze-backup': setBackupState({ snoozedUntil: addUnits(todayISO(), 'day', 1) }); render(); break;
    case 'restore': $('#restore-file').click(); break;
    case 'export-csv': exportCSV(); break;
    case 'undo-restore': undoRestore(); break;
    case 'cloud-setup': openPage('setup'); break;
    case 'cloud-connect': connectCloud(!!el.dataset.new); break;
    case 'cloud-restore': openCloudRestore(); break;
    case 'cloud-open': openCloudBackup(id); break;
    case 'cloud-now': backUpNow(); break;
    case 'cloud-resume': cloud.resumeCloud(); break;
    case 'cloud-off':
      if (confirm('Turn off automatic backup? The copies already on your server are kept.')) cloud.disconnect().then(render);
      break;
    case 'close-page': closePage(); break;
    case 'upgrade-save': backup().then((ok) => { if (ok) finishUpgrade(); }); break;
    case 'upgrade-skip': if (confirm('Update without saving a copy first?')) finishUpgrade(); break;
    case 'save-damaged': shareOrDownload(`money-damaged-${todayISO()}.txt`, damaged.raw, 'text/plain'); break;
    case 'reload': location.reload(); break;
    case 'start-fresh':
      if (confirm('Start with empty data? This permanently deletes the damaged data on this phone. Save it as a file first if you might want it repaired.') && confirm('Are you sure?')) {
        if (syncTabs() && !damaged) { render(); break; } // another tab has repaired it
        const old = { data, damaged };
        damaged = null; data = defaultData();
        if (!save()) { ({ data, damaged } = old); break; }
        if (cloud.cloudStatus().last) cloud.pauseCloud('empty');
        ui.account = 'all'; render(); toast('Started with empty data');
      }
      break;
    case 'erase':
      if (confirm(cloud.cloudConnected() ? 'Erase ALL data on this phone? Automatic backup will pause, and the copies on your server are kept.' : 'Erase ALL data on this phone? This cannot be undone. Make a backup first.') && confirm('Are you sure?')) {
        if (!commit(() => { data = defaultData(); })) break;
        if (cloud.cloudStatus().last) cloud.pauseCloud('erased');
        ui.account = 'all'; render(); toast('All data erased');
      }
      break;
  }
});

document.addEventListener('input', (e) => {
  const key = e.target.dataset.input;
  if (!key) return;
  if (key === 'search') {
    ui.search = e.target.value;
    // re-render only the list body so the keyboard stays open
    const tmp = document.createElement('div'); tmp.innerHTML = viewList();
    $('#list-body').innerHTML = $('#list-body', tmp).innerHTML;
    return;
  }
  if (sheetState) {
    sheetState.form[key] = e.target.value;
    if (key === 'every' && sheetState.kind === 'rule') {
      // refresh previews without losing focus
      const pos = e.target.selectionStart;
      renderSheet();
      const again = document.querySelector(`[data-input="${key}"]`);
      if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch {} }
    }
  }
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'c-show') { document.querySelectorAll('#c-pass, #c-pw, #c-pw2').forEach((i) => { i.type = el.checked ? 'text' : 'password'; }); return; }
  if (el.id === 'restore-file' && el.files[0]) { restore(el.files[0]); el.value = ''; return; }
  const key = el.dataset.change;
  if (key === 'account') ui.account = el.value;
  else if (key === 'custom-start') ui.custom.start = el.value || ui.custom.start;
  else if (key === 'custom-end') ui.custom.end = el.value || ui.custom.end;
  if (key === 'custom-start' || key === 'custom-end') { render(); return; }
  else if (key === 'currency') commit(() => { data.settings.currency = el.value; });
  else if (key === 'weekStart') commit(() => { data.settings.weekStart = Number(el.value); });
  else if (key === 'backupReminder') commit(() => { data.settings.backupReminder = el.checked; });
  else if (key === 'backupEvery') commit(() => { data.settings.backupEvery = el.value; });
    else if (el.dataset.changeForm && sheetState) {
    sheetState.form[el.dataset.changeForm] = el.value;
    renderSheet();
    return;
  } else return;
  render();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    const changed = syncTabs();
    if (runRecurring() || changed || (ui.tab === 'home' && !!bannerHTML() !== !!$('#app .banner'))) render();
    else if (ui.tab === 'home' && ui.anchor !== todayISO() && ui.periodKind === 'day') render();
  }
});

// Another tab saved something: show it here too.
window.addEventListener('storage', (e) => { if (e.key === KEY && syncTabs()) render(); });

// ---------- start ----------
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
const APP_VERSION = '3.1';
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    // check for a new version whenever the app comes back to the foreground
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  // when a new version takes over, reload once so it shows immediately (but not mid-entry)
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    if (sheetState || ui.page) return; // don't interrupt an entry; the new version loads next time
    reloading = true;
    location.reload();
  });
}
save();
runRecurring();
render();
cloud.startCloud({
  read: () => ({ text: JSON.stringify(data), count: data.transactions.length, ready: !damaged && !upgradePending }),
  changed: cloudChanged,
});
cloud.kvGet('undo').then((u) => { if (u) { undoInfo = { ...u, text: null }; if (ui.tab === 'settings') render(); } }).catch(() => {});
