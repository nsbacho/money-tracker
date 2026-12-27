// Private backup server for the Money app. Runs as a Cloudflare Worker with a D1 database.
//
// It only ever receives encrypted copies: the encryption password never leaves the phone.
// Settings it needs (set in the Cloudflare dashboard, never in this file):
//   DB        D1 database binding
//   PASSCODE  secret, at least 12 characters
//   ALLOWED_ORIGIN  optional, defaults to the address below

const DEFAULT_ORIGIN = 'https://nsbacho.github.io';
const MAX_BODY = 1_900_000; // D1 rows can hold 2 MB
const MIN_PASSCODE = 12;
const MAX_TRIES = 10; // wrong passcodes per address...
const LOCK_MS = 15 * 60 * 1000; // ...before a 15 minute lock

const KEEP_RECENT = 10, KEEP_DAYS = 30, KEEP_MONTHS = 12;

export default {
  async fetch(request, env) {
    const cors = {
      'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || DEFAULT_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Backup-Id, X-Local-Date',
      'Access-Control-Max-Age': '86400',
      'Cache-Control': 'no-store',
      Vary: 'Origin',
    };
    const reply = (body, status = 200) => typeof body === 'string'
      ? new Response(body, { status, headers: { ...cors, 'Content-Type': 'text/plain' } })
      : Response.json(body, { status, headers: cors });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const path = new URL(request.url).pathname;
    try {
      const missing = !env.DB ? 'The database is not connected yet (binding name: DB).'
        : !env.PASSCODE ? 'The passcode is not set yet (secret name: PASSCODE).'
        : env.PASSCODE.length < MIN_PASSCODE ? `The passcode is too short. Use at least ${MIN_PASSCODE} characters.` : null;
      if (path === '/') return reply(missing ? `Money backup server: setup is not finished. ${missing}` : 'Money backup server: ready.');
      if (missing) return reply({ error: 'setup', message: missing }, 503);

      await prepare(env.DB);
      const denied = await checkPasscode(request, env);
      if (denied) return reply({ error: denied }, denied === 'locked' ? 429 : 401);

      if (path === '/backups' && request.method === 'GET') {
        const { results } = await env.DB.prepare('SELECT id, created, size FROM backups ORDER BY created DESC').all();
        return reply({ backups: results });
      }
      if (path === '/backups' && request.method === 'POST') return await store(request, env, reply);
      const match = path.match(/^\/backups\/([\w-]{1,64})$/);
      if (match && request.method === 'GET') {
        const row = await env.DB.prepare('SELECT body FROM backups WHERE id = ?').bind(match[1]).first();
        return row ? reply(row.body) : reply({ error: 'missing' }, 404);
      }
      return reply({ error: 'not-found' }, 404);
    } catch (e) {
      console.error(e);
      return reply({ error: 'server' }, 500);
    }
  },
};

let prepared = false;
async function prepare(db) {
  if (prepared) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS backups (id TEXT PRIMARY KEY, created INTEGER NOT NULL, day TEXT NOT NULL, size INTEGER NOT NULL, body TEXT NOT NULL)'),
    db.prepare('CREATE INDEX IF NOT EXISTS backups_created ON backups (created, day, size)'),
    db.prepare('CREATE TABLE IF NOT EXISTS tries (address TEXT PRIMARY KEY, count INTEGER NOT NULL, since INTEGER NOT NULL)'),
  ]);
  prepared = true;
}

// ---------- passcode ----------
async function sha256(text) { return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))); }

function sameBytes(a, b) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i % b.length];
  return diff === 0;
}

// One home or phone connection usually owns a whole IPv6 /64, so count that as one address.
function addressOf(request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (!ip.includes(':')) return ip;
  const [head, tail = ''] = ip.split('::');
  const left = head ? head.split(':') : [], right = tail ? tail.split(':') : [];
  const groups = ip.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

// Returns null when allowed, otherwise 'locked' or 'passcode'. Each try is counted before it is
// checked, so sending many guesses at once can't get past the limit.
async function checkPasscode(request, env) {
  const address = addressOf(request), now = Date.now();
  const seen = await env.DB.prepare('SELECT count, since FROM tries WHERE address = ?').bind(address).first();
  if (seen && seen.count >= MAX_TRIES && now - seen.since < LOCK_MS) return 'locked';

  const { count } = await env.DB.prepare(`INSERT INTO tries (address, count, since) VALUES (?1, 1, ?2)
    ON CONFLICT (address) DO UPDATE SET
      count = CASE WHEN ?2 - since >= ?3 THEN 1 ELSE count + 1 END,
      since = CASE WHEN ?2 - since >= ?3 THEN ?2 ELSE since END
    RETURNING count`).bind(address, now, LOCK_MS).first();
  if (count > MAX_TRIES) return 'locked';

  const given = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
  const expected = [...await sha256('money-backup:' + env.PASSCODE)].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (!sameBytes(await sha256(given), await sha256(expected))) return 'passcode';
  await env.DB.prepare('DELETE FROM tries WHERE address = ? OR since < ?').bind(address, now - LOCK_MS).run();
  return null;
}

// ---------- storing ----------
async function store(request, env, reply) {
  const id = request.headers.get('X-Backup-Id') || '';
  if (!/^[\w-]{8,64}$/.test(id)) return reply({ error: 'bad-request' }, 400);
  if (Number(request.headers.get('Content-Length')) > MAX_BODY) return reply({ error: 'too-big' }, 413);
  const body = await request.text();
  if (body.length > MAX_BODY) return reply({ error: 'too-big' }, 413);
  // Every encrypted copy starts with the bytes "MTB1", which is "TVRCM" in base64.
  if (body.length < 100 || !body.startsWith('TVRCM')) return reply({ error: 'bad-request' }, 400);

  const now = Date.now();
  const day = localDay(request.headers.get('X-Local-Date'), now);
  // A repeat of a copy that already arrived is ignored, so retries don't create duplicates.
  await env.DB.prepare('INSERT OR IGNORE INTO backups (id, created, day, size, body) VALUES (?, ?, ?, ?, ?)')
    .bind(id, now, day, body.length, body).run();

  const { results } = await env.DB.prepare('SELECT id, created, day FROM backups ORDER BY created DESC').all();
  const drop = toDelete(results, day);
  if (drop.length) await env.DB.batch(drop.map((x) => env.DB.prepare('DELETE FROM backups WHERE id = ?').bind(x)));
  return reply({ id, created: results.find((r) => r.id === id)?.created ?? now });
}

// The phone sends its own date so that "last copy of the day" follows the owner's time zone.
function localDay(value, now) {
  const time = /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? Date.parse(value) : NaN;
  return Math.abs(time - now) < 2 * 86400000 ? value : new Date(now).toISOString().slice(0, 10);
}

// rows: newest first. Keeps the 10 most recent, the last of each day for 30 days and the last of
// each month for 12 months.
export function toDelete(rows, today) {
  const firstDay = new Date(Date.parse(today) - (KEEP_DAYS - 1) * 86400000).toISOString().slice(0, 10);
  const monthNumber = (day) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7));
  const firstMonth = monthNumber(today) - (KEEP_MONTHS - 1);
  const days = new Set(), months = new Set(), drop = [];
  rows.forEach((row, i) => {
    const month = row.day.slice(0, 7);
    let keep = i < KEEP_RECENT;
    if (!days.has(row.day)) { days.add(row.day); if (row.day >= firstDay) keep = true; }
    if (!months.has(month)) { months.add(month); if (monthNumber(row.day) >= firstMonth) keep = true; }
    if (!keep) drop.push(row.id);
  });
  return drop;
}
