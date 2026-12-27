// Money — a personal expense tracker. All data stays on this device (localStorage).

import { ICONS } from './icons.js';

const KEY = 'money-tracker-v1';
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

function parseAmount(str) {
  const s = String(str).replace(/,/g, '.').replace(/[×x]/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\s/g, '');
  if (!s || !/^[\d.+\-*/()]+$/.test(s)) return NaN;
  try {
    const v = Function(`"use strict";return (${s})`)();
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
function defaultData() {
  const cat = (type, name, icon, color) => ({ id: uid(), type, name, icon, color, archived: false });
  return {
    version: 1,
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

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    if (raw !== null) return readData(raw);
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
  for (const k of ['accounts', 'categories', 'transactions', 'recurring']) {
    if (d[k] !== undefined && !(Array.isArray(d[k]) && d[k].every(isObject))) throw new Error(`The ${k} are damaged`);
  }
  return migrate(d);
}
function migrate(d) {
  const base = defaultData();
  d.settings = { ...base.settings, ...(d.settings || {}) };
  for (const k of ['accounts', 'categories', 'transactions', 'recurring']) if (!Array.isArray(d[k])) d[k] = [];
  for (const item of [...d.categories, ...d.accounts]) {
    if (!ICONS[item.icon]) item.icon = EMOJI_TO_ICON[item.icon] || 'tag';
  }
  return d;
}
function save() {
  if (damaged) return;
  try { localStorage.setItem(KEY, JSON.stringify(data)); }
  catch (e) { alert('Could not save. Storage may be full.\n' + e.message); }
}

let data = load();
const byId = (list, id) => data[list].find((x) => x.id === id);
const activeCats = (type) => data.categories.filter((c) => c.type === type && !c.archived);
const activeAccounts = () => data.accounts.filter((a) => !a.archived);

// ---------- recurring ----------
function occurrence(rule, i) { return addUnits(rule.start, rule.unit, i * rule.every); }

function runRecurring() {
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
        date, note: r.note, recurringId: r.id, created: Date.now(),
      });
      r.count++; added++;
    }
  }
  if (added) { save(); toast(`Added ${added} recurring ${added === 1 ? 'entry' : 'entries'}`); }
  return added;
}

function nextDate(rule) {
  const d = occurrence(rule, rule.count);
  return rule.end && d > rule.end ? null : d;
}

// count of occurrences dated on or before today, so editing a rule never back-fills
function countThroughToday(rule) {
  const today = todayISO();
  let i = 0;
  while (i < 5000) {
    const d = occurrence(rule, i);
    if (d > today || (rule.end && d > rule.end)) break;
    i++;
  }
  return i;
}

const UNIT_LABEL = { day: ['day', 'days', 'Daily'], week: ['week', 'weeks', 'Weekly'], month: ['month', 'months', 'Monthly'], year: ['year', 'years', 'Yearly'] };
function ruleSummary(r) {
  const [one, many, adverb] = UNIT_LABEL[r.unit];
  return r.every === 1 ? adverb : `Every ${r.every} ${many}`;
}

// ---------- periods ----------
const ui = {
  tab: 'home',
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
      <div><label class="hint">From</label><input type="date" data-change="custom-start" value="${ui.custom.start}"></div>
      <div><label class="hint">To</label><input type="date" data-change="custom-end" value="${ui.custom.end}"></div></div>` : ''}
    <h2>Account</h2>
    <div class="choice-list card">${[{ id: 'all', name: 'All accounts' }, ...activeAccounts()].map((a) => `<button class="row" data-action="pick-account" data-id="${a.id}"><span class="main">${esc(a.name)}</span>${ui.account === a.id ? '<span class="check">✓</span>' : ''}</button>`).join('')}</div>`;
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
  return `<button class="row" data-action="edit-txn" data-id="${t.id}">
    ${iconHTML(cat, 'sm')}
    <div class="main"><div class="title">${esc(txnTitle(t))}${t.recurringId ? ' <span class="badge">↻</span>' : ''}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>
    <div class="amount ${t.type}">${sign}${fmt(t.amount)}</div>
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
  for (const t of exp) perCat.set(t.categoryId, (perCat.get(t.categoryId) || 0) + t.amount);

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
  const cats = activeCats('expense').slice().sort((a, b) => (perCat.get(b.id) || 0) - (perCat.get(a.id) || 0));
  const rows = cats.map((c) => {
    const amt = perCat.get(c.id) || 0;
    const color = amt ? `color-mix(in srgb, var(--chart) ${Math.max(55, Math.round(SHADES[Math.min(rankOf.get(c.id), SHADES.length - 1)] * 100))}%, var(--bg))` : 'var(--faint)';
    return `<button class="cat-row ${amt ? '' : 'zero'}" data-action="quick-add" data-cat="${c.id}">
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
    return `<button class="row" data-action="edit-rule" data-id="${r.id}">${iconHTML(c, 'sm')}
      <div class="main"><div class="title">${esc(r.note || c?.name || 'Recurring')}</div><div class="sub">${esc(ruleSummary(r))} · ${esc(status)}</div></div>
      <div class="amount ${r.type}" style="${r.paused ? 'opacity:.5' : ''}">${r.type === 'expense' ? '−' : '+'}${fmt(r.amount)}</div></button>`;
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
      <button style="display:flex;align-items:center;gap:12px;flex:1;min-width:0;text-align:left" data-action="edit-cat" data-id="${c.id}">${iconHTML(c, 'sm')}<span class="title">${esc(c.name)}</span></button>
      <button class="row-btn" data-action="move-cat" data-id="${c.id}" aria-label="Move up" ${i > 0 ? '' : 'style="visibility:hidden"'}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button>
      <button class="row-btn" data-action="edit-cat" data-id="${c.id}" aria-label="Rename"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></button>
      <button class="row-btn danger" data-action="delete-cat" data-id="${c.id}" aria-label="Delete"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </div>`).join('');
  const accRows = activeAccounts().map((a) => `
    <button class="row" data-action="edit-acc" data-id="${a.id}">${iconHTML(a, 'sm')}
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
        <select data-change="currency">${[...new Set([s.currency, ...CURRENCIES])].map((c) => `<option ${c === s.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
      <div class="field" style="margin:0"><label>Week starts on</label>
        <select data-change="weekStart"><option value="1" ${s.weekStart === 1 ? 'selected' : ''}>Monday</option><option value="0" ${s.weekStart === 0 ? 'selected' : ''}>Sunday</option></select></div>

    </div>

    <h2>Your data</h2>
    <p class="hint">Everything is stored only on this iPhone. Back up regularly and save the file to iCloud Drive. Removing the app from your home screen deletes its data.</p>
    <div class="card" style="padding:12px 14px;margin-bottom:8px">
      <label class="switch-row"><span>Backup reminder</span>
        <input type="checkbox" class="switch" data-change="backupReminder" ${s.backupReminder ? 'checked' : ''}></label>
      ${s.backupReminder ? `<div class="field" style="margin:12px 0 0"><label>Remind me</label>
        <select data-change="backupEvery">${[['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly']].map(([v, l]) => `<option value="${v}" ${s.backupEvery === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` : ''}
      <p class="hint" style="margin:12px 4px 0">Last backed up: ${esc(lastBackupText())}</p>
    </div>
    <button class="btn secondary" data-action="backup">Back up (save file)</button>
    <button class="btn secondary" data-action="restore">Restore from backup</button>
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
    <p>If you have a backup file, restore it to carry on. Anything you added after that backup won't be in it, so save the damaged data first in case it can be repaired.</p>
    <div style="margin-top:20px">
      <button class="btn" data-action="restore">Restore from backup</button>
      ${damaged.raw ? '<button class="btn secondary" data-action="save-damaged">Save damaged data (file)</button>' : ''}
      <button class="btn secondary" data-action="reload">Try again</button>
      <button class="btn danger" data-action="start-fresh">Start with empty data</button>
    </div>
    <input type="file" id="restore-file" accept="application/json,.json" hidden>
    <p class="hint" style="text-align:center;margin-top:20px">version ${APP_VERSION}</p>`;
}

function render() {
  applyTheme();
  $('#tabbar').hidden = !!damaged;
  if (damaged) { $('#app').innerHTML = viewDamaged(); return; }
  const views = { home: viewHome, list: viewList, recurring: viewRecurring, settings: viewSettings };
  $('#app').innerHTML = (ui.tab === 'home' ? backupBannerHTML() : '') + views[ui.tab]();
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
    <button class="pick ${c.id === selected ? 'selected' : ''}" data-action="pick" data-field="categoryId" data-value="${c.id}">${iconHTML(c, 'sm')}<span class="n">${esc(c.name)}</span></button>`).join('')}</div>`;
}

function accountOptions(selected) {
  return data.accounts.filter((a) => !a.archived || a.id === selected).map((a) => `<option value="${a.id}" ${a.id === selected ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
}

// ---------- calculator keypad ----------
const OPS = ['+', '−', '×', '÷'];
const KEYS = [['C', 'fn'], ['⌫', 'fn'], ['÷', 'op'], ['×', 'op'], ['7'], ['8'], ['9'], ['−', 'op'], ['4'], ['5'], ['6'], ['+', 'op'], ['1'], ['2'], ['3'], ['=', 'eq'], ['0', 'zero'], ['.']];

function calcDisplay(f) {
  const expr = f.amountText || '';
  const hasOp = OPS.some((o) => expr.slice(1).includes(o));
  const v = parseAmount(expr.replace(/[+−×÷.]$/, ''));
  const preview = hasOp && Number.isFinite(v) ? `= ${fmt(v)}` : '';
  return `<div class="calc-expr ${f.type}">${esc(expr) || '0'}</div><div class="calc-preview">${esc(preview) || esc(data.settings.currency)}</div>`;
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
    <div class="field"><label>Date</label><input type="date" value="${f.date}" data-change-form="date"></div>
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
        <input type="number" min="1" max="99" inputmode="numeric" value="${f.every}" data-input="every" style="flex:0 0 80px">
        <select data-change-form="unit">${['day', 'week', 'month', 'year'].map((u) => `<option value="${u}" ${f.unit === u ? 'selected' : ''}>${UNIT_LABEL[u][f.every == 1 ? 0 : 1]}</option>`).join('')}</select>
      </div></div>
    <div class="field-row field">
      <div><label class="hint">First payment</label><input type="date" value="${f.start}" data-change-form="start"></div>
      <div><label class="hint">Ends (optional)</label><input type="date" value="${f.end || ''}" data-change-form="end"></div>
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
  const s = sheetState, f = s.form;
  if (s.kind === 'txn') {
    const amount = parseAmount(f.amountText);
    if (!(amount > 0)) return toast('Enter an amount');
    if (f.type !== 'transfer' && !f.categoryId) return toast('Pick a category');
    if (f.type === 'transfer' && f.accountId === f.toAccountId) return toast('Choose two different accounts');
    const t = s.id ? byId('transactions', s.id) : { id: uid(), created: Date.now() };
    Object.assign(t, {
      type: f.type, amount, date: f.date || todayISO(), note: f.note.trim(), accountId: f.accountId,
      categoryId: f.type === 'transfer' ? null : f.categoryId, toAccountId: f.type === 'transfer' ? f.toAccountId : null,
    });
    if (!s.id) data.transactions.push(t);
    toast(s.id ? 'Saved' : `${f.type === 'expense' ? 'Expense' : f.type === 'income' ? 'Income' : 'Transfer'} added`);
  } else if (s.kind === 'rule') {
    const amount = parseAmount(f.amountText);
    const every = Math.max(1, Math.min(99, parseInt(f.every, 10) || 1));
    if (!(amount > 0)) return toast('Enter an amount');
    if (!f.categoryId) return toast('Pick a category');
    if (!f.start) return toast('Pick the first payment date');
    if (f.end && f.end < f.start) return toast('End date is before the first payment');
    const fields = { type: f.type, amount, categoryId: f.categoryId, accountId: f.accountId, note: f.note.trim(), every, unit: f.unit, start: f.start, end: f.end || null, paused: f.paused };
    if (s.id) {
      const r = byId('recurring', s.id);
      const scheduleChanged = r.start !== fields.start || r.unit !== fields.unit || r.every !== fields.every;
      Object.assign(r, fields);
      if (scheduleChanged) r.count = countThroughToday(r);
      toast('Saved');
    } else {
      data.recurring.push({ id: uid(), count: 0, ...fields });
    }
    save();
    if (!s.id && !runRecurring()) toast('Recurring payment added');
  } else if (s.kind === 'cat') {
    if (!f.name.trim()) return toast('Enter a name');
    const c = s.id ? byId('categories', s.id) : { id: uid(), archived: false };
    Object.assign(c, { name: f.name.trim(), icon: f.icon || 'tag', type: f.type });
    if (!s.id) data.categories.push(c);
    ui.catType = f.type;
  } else if (s.kind === 'acc') {
    if (!f.name.trim()) return toast('Enter a name');
    const initial = f.initialText.trim() ? parseAmount(f.initialText) : 0;
    if (Number.isNaN(initial)) return toast('Starting balance is not a number');
    const a = s.id ? byId('accounts', s.id) : { id: uid(), archived: false };
    Object.assign(a, { name: f.name.trim(), icon: f.icon || 'wallet', initial });
    if (!s.id) data.accounts.push(a);
  }
  save(); closeSheet(); render();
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
  if (!ok) return;
  setBackupState({ last: new Date().toISOString(), snoozedUntil: null });
  render();
}

// Due when the reminder is on, there is something to lose, and the last backup is older than the chosen interval.
function backupDue() {
  const s = data.settings;
  if (!s.backupReminder || !data.transactions.length) return false;
  const { last, snoozedUntil } = backupState();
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
  reader.onload = () => {
    try {
      const d = readData(reader.result);
      if (!confirm(`Replace everything on this phone with this backup (${d.transactions.length} transactions)?`)) return;
      damaged = null; data = d; save(); render(); toast('Backup restored');
    } catch (e) { alert('Could not restore: ' + e.message); }
  };
  reader.readAsText(file);
}

function deleteCategory(cid) {
  const c = byId('categories', cid);
  if (!c) return;
  const used = data.transactions.filter((t) => t.categoryId === cid).length + data.recurring.filter((r) => r.categoryId === cid).length;
  const msg = used
    ? `Delete "${c.name}"? It is used by ${used} ${used === 1 ? 'entry' : 'entries'}. It will disappear from your category lists, and past entries keep their category name.`
    : `Delete "${c.name}"?`;
  if (!confirm(msg)) return;
  if (used) c.archived = true;
  else data.categories = data.categories.filter((x) => x.id !== cid);
  save();
  if (sheetState) closeSheet();
  render();
  toast(`Deleted "${c.name}"`);
}

// long-press a category tile on the Overview to edit it
let pressTimer = null, pressFired = false;
document.addEventListener('pointerdown', (e) => {
  const tile = e.target.closest('.cat-row');
  if (!tile) return;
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
      if (confirm('Delete this entry?')) { data.transactions = data.transactions.filter((t) => t.id !== sheetState.id); save(); closeSheet(); render(); }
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
      const r = byId('recurring', sheetState.id);
      r.paused = !r.paused;
      if (!r.paused) r.count = Math.max(r.count, countThroughToday(r)); // don't back-fill the paused stretch
      save(); toast(r.paused ? 'Paused' : 'Resumed'); closeSheet(); render();
      break;
    }
    case 'delete-rule':
      if (confirm('Delete this recurring payment? Entries already added are kept.')) {
        data.recurring = data.recurring.filter((r) => r.id !== sheetState.id); save(); closeSheet(); render();
      }
      break;
    case 'cat-type': ui.catType = el.dataset.type; render(); break;
    case 'new-cat': openSheet({ kind: 'cat', id: null, form: { name: '', icon: 'tag', type: ui.catType } }); break;
    case 'edit-cat': openSheet({ kind: 'cat', id, form: { ...byId('categories', id) } }); break;
    case 'move-cat': {
      const list = data.categories;
      const i = list.findIndex((c) => c.id === id);
      let j = i - 1;
      while (j >= 0 && (list[j].type !== list[i].type || list[j].archived)) j--;
      if (j >= 0) { [list[i], list[j]] = [list[j], list[i]]; save(); render(); }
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
        if (used) byId('accounts', sheetState.id).archived = true;
        else data.accounts = data.accounts.filter((a) => a.id !== sheetState.id);
        for (const r of data.recurring) if (r.accountId === sheetState.id) r.accountId = activeAccounts()[0].id;
        if (ui.account === sheetState.id) ui.account = 'all';
        save(); closeSheet(); render();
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
    case 'save-damaged': shareOrDownload(`money-damaged-${todayISO()}.txt`, damaged.raw, 'text/plain'); break;
    case 'reload': location.reload(); break;
    case 'start-fresh':
      if (confirm('Start with empty data? This permanently deletes the damaged data on this phone. Save it as a file first if you might want it repaired.') && confirm('Are you sure?')) {
        damaged = null; data = defaultData(); save(); render(); toast('Started with empty data');
      }
      break;
    case 'erase':
      if (confirm('Erase ALL data on this phone? This cannot be undone. Make a backup first.') && confirm('Are you sure?')) {
        data = defaultData(); save(); render(); toast('All data erased');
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
  if (el.id === 'restore-file' && el.files[0]) { restore(el.files[0]); el.value = ''; return; }
  const key = el.dataset.change;
  if (key === 'account') ui.account = el.value;
  else if (key === 'custom-start') ui.custom.start = el.value || ui.custom.start;
  else if (key === 'custom-end') ui.custom.end = el.value || ui.custom.end;
  if (key === 'custom-start' || key === 'custom-end') { render(); return; }
  else if (key === 'currency') { data.settings.currency = el.value; save(); }
  else if (key === 'weekStart') { data.settings.weekStart = Number(el.value); save(); }
  else if (key === 'backupReminder') { data.settings.backupReminder = el.checked; save(); }
  else if (key === 'backupEvery') { data.settings.backupEvery = el.value; save(); }
    else if (el.dataset.changeForm && sheetState) {
    sheetState.form[el.dataset.changeForm] = el.value;
    renderSheet();
    return;
  } else return;
  render();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (runRecurring() || (ui.tab === 'home' && backupDue() !== !!$('#app .banner'))) render();
    else if (ui.tab === 'home' && ui.anchor !== todayISO() && ui.periodKind === 'day') render();
  }
});

// ---------- start ----------
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
const APP_VERSION = '2.8';
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    // check for a new version whenever the app comes back to the foreground
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  // when a new version takes over, reload once so it shows immediately (but not mid-entry)
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    if (sheetState) return; // don't interrupt an entry; the new version loads next time
    reloading = true;
    location.reload();
  });
}
save();
runRecurring();
render();
