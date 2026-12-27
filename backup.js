// Automatic backup: encrypts a full copy of the data on this device and sends it to the owner's
// private server (see server/worker.js). Nothing here touches the page; app.js draws the screens.

const ITERATIONS = 600000;
const MAGIC = 'MTB1';
const HEADER = 4 + 1 + 4 + 16 + 16 + 12; // magic, flags, iterations, salt, check, iv
const GZIP = 1;
const SEND_DELAY = 15000;
const MAX_BODY = 1900000;

export class BackupError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

// ---------- device storage (IndexedDB, roomier than localStorage) ----------
let dbPromise = null;
function openDB() {
  dbPromise ||= new Promise((resolve, reject) => {
    const req = indexedDB.open('money-tracker', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}
async function kv(mode, run) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', mode);
    const req = run(tx.objectStore('kv'));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('Storage is not available'));
  });
}
export const kvGet = (key) => kv('readonly', (s) => s.get(key));
export const kvSet = (key, value) => kv('readwrite', (s) => s.put(value, key));
export const kvDelete = (key) => kv('readwrite', (s) => s.delete(key));

// ---------- encryption ----------
const enc = new TextEncoder(), dec = new TextDecoder();
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
const same = (a, b) => hex(a) === hex(b);

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}
const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

// Turns the password into a key that this browser can use but never reveal, plus a check value
// that tells a wrong password apart from a damaged backup.
async function deriveKey(password, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, 512));
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { key, salt, iterations, check: bits.slice(32, 48) };
}
const newKey = (password) => deriveKey(password, crypto.getRandomValues(new Uint8Array(16)), ITERATIONS);

async function seal(text, k) {
  let body = enc.encode(text), flags = 0;
  if (typeof CompressionStream === 'function') { body = await pipe(body, new CompressionStream('gzip')); flags = GZIP; }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const header = new Uint8Array(HEADER);
  header.set(enc.encode(MAGIC), 0);
  header[4] = flags;
  new DataView(header.buffer).setUint32(5, k.iterations);
  header.set(k.salt, 9); header.set(k.check, 25); header.set(iv, 41);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: header }, k.key, body));
  const all = new Uint8Array(HEADER + cipher.length);
  all.set(header, 0); all.set(cipher, HEADER);
  return toBase64(all);
}

const damagedError = () => new BackupError('damaged', 'This backup is damaged and can\'t be opened. Try another one.');

function readSealed(text) {
  let all;
  try { all = fromBase64(text.trim()); } catch { throw damagedError(); }
  if (all.length <= HEADER + 16 || dec.decode(all.slice(0, 4)) !== MAGIC) throw damagedError();
  const iterations = new DataView(all.buffer).getUint32(5);
  if (iterations < 100000 || iterations > 5000000) throw damagedError();
  return { header: all.slice(0, HEADER), flags: all[4], iterations, salt: all.slice(9, 25), check: all.slice(25, 41), iv: all.slice(41, 53), cipher: all.slice(HEADER) };
}

async function unseal(sealed, key) {
  try {
    let body = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.iv, additionalData: sealed.header }, key, sealed.cipher));
    if (sealed.flags & GZIP) body = await pipe(body, new DecompressionStream('gzip'));
    return JSON.parse(dec.decode(body));
  } catch { throw damagedError(); }
}

// ---------- server ----------
async function call(config, path, options = {}) {
  let res;
  try {
    res = await fetch(config.url + path, {
      ...options, cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(45000),
      headers: { ...options.headers, Authorization: `Bearer ${config.token}` },
    });
  } catch {
    throw navigator.onLine === false
      ? new BackupError('offline', 'You\'re offline.')
      : new BackupError('network', 'The backup server couldn\'t be reached.');
  }
  if (res.ok) return res;
  const info = await res.json().catch(() => ({}));
  if (res.status === 401) throw new BackupError('passcode', 'The server didn\'t accept the passcode.');
  if (res.status === 429) throw new BackupError('locked', 'Too many wrong passcodes. Try again in 15 minutes.');
  if (res.status === 413) throw new BackupError('too-big', 'Your data is now too big for the backup server.');
  if (info.error === 'missing') throw new BackupError('missing', 'That backup is no longer on the server.');
  if (info.error === 'setup') throw new BackupError('setup', `The server isn't set up yet. ${info.message}`);
  throw new BackupError('server', `The backup server had a problem (${res.status}).`);
}

function cleanURL(value) {
  const text = value.trim();
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
    if (url.protocol === 'https:' || url.hostname === 'localhost') return url.origin;
  } catch {}
  throw new BackupError('url', 'Check the server address. It should look like https://money-backup.yourname.workers.dev');
}

// ---------- state ----------
let hooks = null, config = null, status = {};
let timer = null, retryTimer = null, retries = 0, running = null, again = false, attempt = null;

export const cloudConnected = () => !!config;
export const cloudStatus = () => ({ ...status, busy: !!running });

async function setStatus(patch) {
  status = { ...status, ...patch };
  hooks.changed();
  try { await kvSet('status', status); } catch (e) { console.error(e); }
}

// hooks: read() gives { text, count, ready }, changed() redraws the status.
export async function startCloud(h) {
  hooks = h;
  try {
    config = (await kvGet('config')) || null;
    status = (await kvGet('status')) || {};
  } catch (e) { console.error(e); }
  document.addEventListener('visibilitychange', () => { if (config) send(); });
  window.addEventListener('online', () => { if (config) send(); });
  hooks.changed();
  if (config) schedule(2000);
}

// Called after every save. Waits a moment so that a burst of changes becomes one copy.
export function dataChanged() { if (config) schedule(SEND_DELAY); }
function schedule(delay) { clearTimeout(timer); timer = setTimeout(() => send(), delay); }

// ---------- sending ----------
// Sends a copy if anything changed since the last one. Resolves to true when a copy was stored.
export function send(manual = false) {
  if (running) { again = true; return running; }
  clearTimeout(timer); clearTimeout(retryTimer);
  running = sendNow(manual).finally(() => {
    running = null;
    hooks.changed();
    if (again) { again = false; schedule(1000); }
  });
  return running;
}

async function sendNow(manual) {
  const { text, count, ready } = hooks.read();
  if (!config || !ready) return false;
  // Never send an empty copy. If there used to be entries, stop and warn instead.
  if (!count) {
    if (status.count && !status.paused) await setStatus({ paused: 'empty' });
    return false;
  }
  if (status.paused) return false;
  if (status.error?.kind === 'passcode' && !manual) return false; // retrying would only lock us out
  const using = config;
  try {
    const hash = await sha256(text);
    if (hash === status.hash && !manual) {
      if (status.error) await setStatus({ error: null });
      return false;
    }
    if (manual) hooks.changed();
    if (attempt?.hash !== hash || attempt.salt !== using.key.salt) {
      const copy = JSON.stringify({ app: 'money-tracker', format: 1, created: new Date().toISOString(), count, data: JSON.parse(text) });
      attempt = { hash, salt: using.key.salt, id: crypto.randomUUID(), body: await seal(copy, using.key) };
    }
    if (attempt.body.length > MAX_BODY) throw new BackupError('too-big', 'Your data is now too big for the backup server.');
    const now = new Date(), pad = (n) => String(n).padStart(2, '0');
    const res = await call(using, '/backups', {
      method: 'POST', body: attempt.body, keepalive: attempt.body.length < 60000,
      headers: { 'Content-Type': 'text/plain', 'X-Backup-Id': attempt.id, 'X-Local-Date': `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` },
    });
    const { created } = await res.json();
    attempt = null; retries = 0;
    if (config !== using) return false;
    await setStatus({ last: created, hash, count, error: null });
    return true;
  } catch (e) {
    console.error(e);
    if (config !== using) return false;
    const known = e instanceof BackupError;
    await setStatus({ error: { kind: known ? e.kind : 'other', message: known ? e.message : 'Something went wrong on this device.', since: status.error?.since || Date.now() } });
    const minutes = e.kind === 'locked' ? 16 : Math.min(15, 2 ** retries++);
    if (e.kind !== 'passcode') retryTimer = setTimeout(() => send(), minutes * 60000);
    return false;
  }
}

export const pauseCloud = (why) => (config ? setStatus({ paused: why }) : null);
// Forgetting the old count means data that is empty on purpose doesn't pause backups again.
export async function resumeCloud() { await setStatus({ paused: null, count: 0, hash: null }); schedule(0); }

// ---------- connecting ----------
// Checks the passcode and, if the server already has backups, the encryption password too.
// Resolves to the number of backups found. Pass startNew to go on although the password doesn't
// open the existing ones.
export async function connect({ url, passcode, password, startNew, mustExist }) {
  const next = { url: cleanURL(url), token: await sha256('money-backup:' + passcode.trim()) };
  const backups = await listFrom(next);
  if (mustExist && !backups.length) throw new BackupError('none', 'There are no backups on this server yet.');
  let count = 0;
  if (backups.length && !startNew) {
    const sealed = readSealed(await (await call(next, `/backups/${backups[0].id}`)).text());
    next.key = await deriveKey(password, sealed.salt, sealed.iterations);
    if (!same(next.key.check, sealed.check)) throw new BackupError('password', 'That encryption password doesn\'t open the backups on this server.');
    count = (await unseal(sealed, next.key.key)).count || 0;
  } else next.key = await newKey(password);
  await kvSet('config', next);
  config = next; attempt = null; retries = 0;
  // With existing backups, an empty phone counts as "suddenly empty" and won't send anything.
  await setStatus({ last: backups[0]?.created || null, hash: null, count, paused: null, error: null });
  return backups.length;
}

export async function disconnect() {
  clearTimeout(timer); clearTimeout(retryTimer);
  await kvDelete('config');
  config = null; attempt = null;
  await setStatus({ last: null, hash: null, count: 0, paused: null, error: null });
}

// ---------- restoring ----------
const listFrom = async (c) => (await (await call(c, '/backups')).json()).backups;
export const listBackups = () => listFrom(config);

// Resolves to { count, created, data }. Asks for a password (kind 'password') if the backup was
// made with a different one than this device uses.
export async function openBackup(id, password) {
  const sealed = readSealed(await (await call(config, `/backups/${id}`)).text());
  let k = config.key;
  if (!same(k.salt, sealed.salt) || !same(k.check, sealed.check)) {
    if (!password) throw new BackupError('need-password', 'This backup was made with a different encryption password.');
    k = await deriveKey(password, sealed.salt, sealed.iterations);
    if (!same(k.check, sealed.check)) throw new BackupError('password', 'That encryption password doesn\'t open this backup.');
  }
  const copy = await unseal(sealed, k.key);
  if (copy?.app !== 'money-tracker' || !copy.data) throw damagedError();
  if (copy.format > 1) throw new BackupError('newer', 'This backup was made by a newer version of the app. Update the app first.');
  return copy;
}
