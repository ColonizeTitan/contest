// Titan Colonization Plan Contest: Cloudflare Pages worker (advanced mode).
// License: AGPL-3.0-or-later or Apache-2.0, as in the original contest.
//
// Bindings (Pages project > Settings):
//   DB         D1 database, required. Tables are created on the first request.
//   ADMIN_KEY  secret, required for #/admin. Use 16 or more random characters.
//   ESCROW_EMAIL, ESCROW_API_KEY  secrets, optional. The sponsor's own Escrow.com API account.
//   ESCROW_ENV  "production" or "sandbox" (default). Nothing here can fund, accept or release money:
//               the sponsor's staff do that on Escrow.com, and this worker reads the result.

// ---------------------------------------------------------------- SCORING
// This is the contest rule. Change it here; nothing else depends on its internals.
// p:   { judgeSum, judgeN, votes, elo, games }   judgeSum adds each judge's 0-100 mark
// all: { maxVotes, anyJudged, anyVotes, anyGames } over every live plan
// w:   { judges, votes, elo } weights from the admin screen
// Return a number from 0 to 100.
export function contestScore(p, all, w) {
  const parts = [];
  // One imaginary judge at 50 keeps a single generous mark from deciding the contest.
  if (all.anyJudged) parts.push([w.judges, (p.judgeSum + 50) / (p.judgeN + 1)]);
  if (all.anyVotes) parts.push([w.votes, 100 * p.votes / all.maxVotes]);
  // Expected win rate against an average (1000) plan.
  if (all.anyGames) parts.push([w.elo, 100 / (1 + 10 ** ((1000 - p.elo) / 400))]);
  const total = parts.reduce((s, [weight]) => s + weight, 0);
  return total ? parts.reduce((s, [weight, v]) => s + weight * v, 0) / total : 0;
}
// This is the grant rule. Only panel judges' marks count: public votes and ratings never reach it, because
// a prize that depends on popularity can look like a prize that depends on chance. No step is random.
// entries: [{ id, marks: [{ survival, engineering, living, cost }] }]   weights: same four keys, sum > 0
// prizes: whole cents, best first. Returns entries in order with score, rank and prize.
export const CRITERIA = ['survival', 'engineering', 'living', 'cost'];
export function grantResult(entries, weights, prizes, minScore) {
  const total = CRITERIA.reduce((s, k) => s + weights[k], 0), round = (x) => Math.round(x * 1e6) / 1e6;
  const order = [...CRITERIA].sort((a, b) => weights[b] - weights[a]); // ties go to the heaviest criterion first
  const rows = entries.map((e) => {
    const means = Object.fromEntries(CRITERIA.map((k) => [k, round(e.marks.reduce((s, m) => s + m[k], 0) / e.marks.length)]));
    return { id: e.id, means, score: round(CRITERIA.reduce((s, k) => s + weights[k] * means[k] * 10, 0) / total), prize: 0 };
  });
  const cmp = (a, b) => b.score - a.score || order.reduce((d, k) => d || b.means[k] - a.means[k], 0);
  rows.sort((a, b) => cmp(a, b) || a.id - b.id);
  for (let i = 0; i < rows.length;) {
    let j = i; while (j < rows.length && cmp(rows[i], rows[j]) === 0) j++;
    // A full tie shares the prizes of the places it covers, equally, in whole cents.
    const share = Math.floor(prizes.slice(i, j).reduce((s, x) => s + x, 0) / (j - i));
    for (let k = i; k < j; k++) { rows[k].rank = i + 1; rows[k].prize = rows[k].score >= minScore ? share : 0; }
    i = j;
  }
  return rows;
}
const ELO_K = 32;
const DEFAULTS = { weights: { judges: 50, votes: 20, elo: 30 }, deadline: null, closed: false, notice: '', operator: null };

// ---------------------------------------------------------------- SCHEMA
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, name_lc TEXT NOT NULL UNIQUE,
     key_hash TEXT NOT NULL UNIQUE, email TEXT, is_judge INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS plans (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, parent_id INTEGER,
     status TEXT NOT NULL DEFAULT 'pending', live_rev INTEGER, elo REAL NOT NULL DEFAULT 1000,
     games INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS revisions (id INTEGER PRIMARY KEY, plan_id INTEGER NOT NULL, title TEXT NOT NULL,
     base TEXT NOT NULL, summary TEXT NOT NULL, mods TEXT NOT NULL, risks TEXT NOT NULL, params TEXT NOT NULL,
     status TEXT NOT NULL DEFAULT 'pending', note TEXT, created INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS revisions_plan ON revisions(plan_id)`,
  `CREATE INDEX IF NOT EXISTS revisions_status ON revisions(status)`,
  `CREATE TABLE IF NOT EXISTS votes (plan_id INTEGER NOT NULL, user_id INTEGER NOT NULL, PRIMARY KEY (plan_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS marks (plan_id INTEGER NOT NULL, user_id INTEGER NOT NULL, survival INTEGER NOT NULL,
     engineering INTEGER NOT NULL, living INTEGER NOT NULL, cost INTEGER NOT NULL, PRIMARY KEY (plan_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS matches (user_id INTEGER NOT NULL, lo INTEGER NOT NULL, hi INTEGER NOT NULL,
     winner INTEGER, created INTEGER NOT NULL, PRIMARY KEY (user_id, lo, hi))`,
  `CREATE TABLE IF NOT EXISTS open_pairs (user_id INTEGER PRIMARY KEY, a INTEGER NOT NULL, b INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS bids (user_id INTEGER PRIMARY KEY, price INTEGER NOT NULL, passengers INTEGER NOT NULL,
     depart TEXT, ret TEXT, updated INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY, plan_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
     body TEXT NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS comments_plan ON comments(plan_id)`,
  `CREATE TABLE IF NOT EXISTS counters (name TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (name, day))`,
  `CREATE TABLE IF NOT EXISTS hits (name TEXT NOT NULL, day TEXT NOT NULL, visitor TEXT NOT NULL, PRIMARY KEY (name, day, visitor))`,
  `CREATE TABLE IF NOT EXISTS rates (k TEXT NOT NULL, win INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (k, win))`,
  // Version 2: decisions made in the story, and grants. Money is always whole US cents.
  `CREATE TABLE IF NOT EXISTS paths (rev_id INTEGER PRIMARY KEY, path TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS officers (user_id INTEGER PRIMARY KEY, created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS attestations (item TEXT PRIMARY KEY, user_id INTEGER NOT NULL, note TEXT NOT NULL, created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS rounds (id INTEGER PRIMARY KEY, status TEXT NOT NULL DEFAULT 'draft', config TEXT NOT NULL,
     rules_hash TEXT, result TEXT, created INTEGER NOT NULL, opened INTEGER, decided INTEGER)`,
  `CREATE TABLE IF NOT EXISTS panel (round_id INTEGER NOT NULL, user_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'invited',
     disclosure TEXT, PRIMARY KEY (round_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS entries (id INTEGER PRIMARY KEY, round_id INTEGER NOT NULL, plan_id INTEGER NOT NULL, rev_id INTEGER NOT NULL,
     user_id INTEGER NOT NULL, region TEXT NOT NULL, own_work TEXT NOT NULL, rules_hash TEXT NOT NULL,
     status TEXT NOT NULL DEFAULT 'entered', reason TEXT, created INTEGER NOT NULL, UNIQUE (round_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS panel_marks (entry_id INTEGER NOT NULL, user_id INTEGER NOT NULL, survival INTEGER, engineering INTEGER,
     living INTEGER, cost INTEGER, reason TEXT NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (entry_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS gifts (id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, cents INTEGER NOT NULL, public_name TEXT, email TEXT NOT NULL,
     country TEXT NOT NULL, relation TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'promised', created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ledger (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, pool INTEGER NOT NULL, escrow INTEGER NOT NULL,
     label TEXT NOT NULL, external_ref TEXT NOT NULL, gift_id INTEGER, award_id INTEGER, created INTEGER NOT NULL)`,
  `CREATE TRIGGER IF NOT EXISTS ledger_no_update BEFORE UPDATE ON ledger BEGIN SELECT RAISE(ABORT, 'The ledger is append-only'); END`,
  `CREATE TRIGGER IF NOT EXISTS ledger_no_delete BEFORE DELETE ON ledger BEGIN SELECT RAISE(ABORT, 'The ledger is append-only'); END`,
  `CREATE TABLE IF NOT EXISTS awards (id INTEGER PRIMARY KEY, round_id INTEGER NOT NULL, entry_id INTEGER NOT NULL UNIQUE, user_id INTEGER NOT NULL,
     cents INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'offered', legal_name TEXT, address TEXT, country TEXT, escrow_email TEXT, relation TEXT,
     checks TEXT, provider TEXT, escrow_ref TEXT, created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS milestones (id INTEGER PRIMARY KEY, award_id INTEGER NOT NULL, n INTEGER NOT NULL, title TEXT NOT NULL, proof TEXT NOT NULL,
     cents INTEGER NOT NULL, due TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'planned', evidence TEXT, note TEXT)`,
  `CREATE TABLE IF NOT EXISTS challenges (id INTEGER PRIMARY KEY, round_id INTEGER NOT NULL, user_id INTEGER NOT NULL, body TEXT NOT NULL,
     answer TEXT, created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS proposals (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, ref INTEGER NOT NULL, hash TEXT NOT NULL, summary TEXT NOT NULL,
     user_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open', created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS once (k TEXT PRIMARY KEY)`,
  `CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, data TEXT NOT NULL,
     prev TEXT NOT NULL UNIQUE, hash TEXT NOT NULL UNIQUE)`,
  `CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'The audit log is append-only'); END`,
  `CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'The audit log is append-only'); END`,
];
const JOBS = ['power', 'ice', 'food', 'fuel', 'homes', 'science'];

// ---------------------------------------------------------------- HELPERS
class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new Fail(status, message); };
const now = () => Date.now();
const today = () => new Date().toISOString().slice(0, 10);
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const randomHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));

function newKey() { // 125 bits, in groups that a person can copy by hand
  const abc = 'abcdefghjkmnpqrstuvwxyz023456789'; // no i, l or o
  const chars = [...crypto.getRandomValues(new Uint8Array(25))].map((b) => abc[b & 31]).join('');
  return 'titan-' + chars.match(/.{5}/g).join('-');
}

const SECURITY = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY, ...headers },
});

function text(v, name, max, min = 0) {
  if (v == null) v = '';
  if (typeof v !== 'string') fail(400, `${name} must be text.`);
  v = v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim();
  if (v.length < min) fail(400, min === 1 ? `${name} is required.` : `${name} needs at least ${min} characters.`);
  if (v.length > max) fail(400, `${name} is limited to ${max} characters.`);
  return v;
}
function int(v, name, lo, hi) {
  const n = Number(v);
  if (v === null || v === '' || typeof v === 'boolean' || !Number.isInteger(n) || n < lo || n > hi) {
    fail(400, `${name} must be a whole number from ${lo.toLocaleString('en-US')} to ${hi.toLocaleString('en-US')}.`);
  }
  return n;
}
function day(v, name) {
  if (v == null || v === '') return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)) ||
      new Date(v).toISOString().slice(0, 10) !== v) fail(400, `${name} must be a real date.`);
  return v;
}
function params(v) { // simulation settings: numbers, booleans and short words only
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail(400, 'The plan has no simulation settings.');
  const out = {}, keys = Object.keys(v);
  if (keys.length > 60) fail(400, 'The plan has too many simulation settings.');
  for (const k of keys) {
    const x = v[k];
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,23}$/.test(k)) fail(400, 'A simulation setting has a bad name.');
    if (typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x)) || (typeof x === 'string' && /^[a-z0-9]{1,16}$/.test(x))) out[k] = x;
    else fail(400, `The setting ${k} has a bad value.`);
  }
  return JSON.stringify(out);
}

function storyPath(v) { // [{ s: scene, c: choice, set: { setting: value } }], replayed by the editor
  if (v == null) return null;
  if (typeof v !== 'object' || !Array.isArray(v.steps) || v.steps.length > 40) fail(400, 'The story decisions are not valid.');
  const id = (x) => typeof x === 'string' && /^[a-z0-9]{1,16}$/.test(x) ? x : fail(400, 'The story decisions are not valid.');
  return v.steps.length ? JSON.stringify({ start: JSON.parse(params(v.start)), steps: v.steps.map((x) => ({ s: id(x.s), c: id(x.c), set: JSON.parse(params(x.set || {})) })) }) : null;
}

let ready = null; // one check per isolate
async function init(db) {
  const get = (k) => db.prepare(`SELECT v FROM meta WHERE k = ?`).bind(k).first('v').catch(() => null);
  if (await get('schema') !== '2') { // new database, or one from version 1: every statement is safe to repeat
    await db.batch([...SCHEMA.map((q) => db.prepare(q)),
      db.prepare(`INSERT OR IGNORE INTO meta (k, v) VALUES ('salt', ?)`).bind(randomHex(16)),
      db.prepare(`INSERT OR REPLACE INTO meta (k, v) VALUES ('schema', '2')`)]);
  }
  return get('salt');
}

async function limit(c, bucket, max, seconds) {
  const win = Math.floor(now() / 1000 / seconds);
  // The address is stored only as a salted hash, and old rows are removed.
  const k = `${bucket}:${(await sha(c.salt + c.ip)).slice(0, 24)}`;
  const n = await c.db.prepare(`INSERT INTO rates (k, win, n) VALUES (?, ?, 1)
    ON CONFLICT (k, win) DO UPDATE SET n = n + 1 RETURNING n`).bind(k, win).first('n');
  if (n === 1 && Math.random() < 0.1) { // keep address hashes and daily shift records for about two days only
    const s = now() / 1000;
    await c.db.batch([c.db.prepare(`DELETE FROM rates WHERE (win < 100000 AND win < ?) OR (win >= 100000 AND win < ?)`).bind(Math.floor(s / 86400) - 1, Math.floor(s / 3600) - 48),
      c.db.prepare(`DELETE FROM hits WHERE day != 'ever' AND day < ?`).bind(new Date(now() - 2 * 864e5).toISOString().slice(0, 10))]);
  }
  if (n > max) fail(429, 'Too many requests from your network. Try again later.');
}

async function settings(db) {
  const v = await db.prepare(`SELECT v FROM meta WHERE k = 'settings'`).first('v');
  const s = { ...DEFAULTS, ...(v ? JSON.parse(v) : {}) };
  s.open = !s.closed && !(s.deadline && today() > s.deadline);
  return s;
}
const needOpen = async (c) => { if (!(await settings(c.db)).open) fail(403, 'The contest is closed.'); };

async function user(c, required = true) {
  const m = /^Bearer (titan-[a-z0-9-]{20,40})$/.exec(c.req.headers.get('Authorization') || '');
  const u = m && await c.db.prepare(`SELECT id, name, email, is_judge FROM users WHERE key_hash = ?`).bind(await sha(m[1])).first();
  if (!u && required) fail(401, 'Sign in with your name and secret key first.');
  return u || null;
}
async function admin(c) {
  const want = c.env.ADMIN_KEY;
  if (!want || want.length < 16) fail(503, 'Set an ADMIN_KEY secret of 16 or more characters in the Pages settings, then redeploy.');
  const got = c.req.headers.get('X-Admin-Key') || '';
  // Equal-length hashes, compared without an early exit.
  const [a, b] = await Promise.all([sha(want), sha(got)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  if (diff) { await limit(c, 'admin', 10, 3600); fail(401, 'That admin key is not correct.'); }
}

// ---------------------------------------------------------------- COUNTERS
async function counters(db) {
  const { results } = await db.prepare(`SELECT name, day, count FROM counters ORDER BY day`).all();
  const out = Object.fromEntries(['boarded', ...JOBS].map((n) => [n, { count: 0, history: [] }]));
  for (const r of results) if (out[r.name]) { out[r.name].count += r.count; out[r.name].history.push({ day: r.day, count: r.count }); }
  return out;
}
async function visitorState(c) {
  const { results } = await c.db.prepare(`SELECT name FROM hits WHERE visitor = ? AND day IN (?, 'ever')`).bind(c.visitor, today()).all();
  const names = results.map((r) => r.name);
  return { boarded: names.includes('boarded'), shifts: names.filter((n) => n !== 'boarded') };
}
async function count(c, name, once) {
  await limit(c, 'count', 60, 86400);
  const r = await c.db.prepare(`INSERT OR IGNORE INTO hits (name, day, visitor) VALUES (?, ?, ?)`)
    .bind(name, once ? 'ever' : today(), c.visitor).run();
  const incremented = r.meta.changes === 1;
  if (incremented) await c.db.prepare(`INSERT INTO counters (name, day, count) VALUES (?, ?, 1)
    ON CONFLICT (name, day) DO UPDATE SET count = count + 1`).bind(name, today()).run();
  return { incremented, today: today(), counters: await counters(c.db), you: await visitorState(c) };
}

// ---------------------------------------------------------------- PLANS
const PLAN_SQL = `SELECT p.id, p.parent_id, p.elo, p.games, p.created, p.user_id, u.name AS author,
    r.id AS rev, r.title, r.base, r.summary, r.params, r.created AS updated,
    (SELECT COUNT(*) FROM votes v WHERE v.plan_id = p.id) AS votes,
    (SELECT COUNT(*) FROM marks m WHERE m.plan_id = p.id) AS judgeN,
    (SELECT COALESCE(SUM((survival + engineering + living + cost) * 2.5), 0) FROM marks m WHERE m.plan_id = p.id) AS judgeSum,
    (SELECT COUNT(*) FROM comments k WHERE k.plan_id = p.id AND k.status = 'live') AS comments
  FROM plans p JOIN users u ON u.id = p.user_id JOIN revisions r ON r.id = p.live_rev
  WHERE p.status = 'live'`;

async function ranked(db) {
  const [{ results }, s] = await Promise.all([db.prepare(PLAN_SQL + ' LIMIT 1000').all(), settings(db)]);
  const all = {
    maxVotes: Math.max(1, ...results.map((p) => p.votes)),
    anyJudged: results.some((p) => p.judgeN), anyVotes: results.some((p) => p.votes), anyGames: results.some((p) => p.games),
  };
  for (const p of results) {
    p.score = Math.round(contestScore(p, all, s.weights) * 10) / 10;
    p.judge = p.judgeN ? Math.round(p.judgeSum / p.judgeN) : null;
    p.elo = Math.round(p.elo);
    p.params = JSON.parse(p.params);
  }
  return results.sort((a, b) => b.score - a.score || b.elo - a.elo || a.id - b.id);
}

function revisionInput(b) {
  return [text(b.title, 'The title', 120, 3), text(b.base, 'The base plan', 24, 1), text(b.summary, 'The summary', 4000, 1),
    text(b.mods, 'The changes', 20000), text(b.risks, 'The risk analysis', 20000, 1), params(b.params)];
}
const addRevision = (db, plan, f, path) => [db.prepare(`INSERT INTO revisions (plan_id, title, base, summary, mods, risks, params, created)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(plan, ...f, now()),
  ...(path ? [db.prepare(`INSERT INTO paths (rev_id, path) SELECT MAX(id), ? FROM revisions WHERE plan_id = ?`).bind(path, plan)] : [])];
const livePlan = async (c, id) => await c.db.prepare(`SELECT * FROM plans WHERE id = ? AND status = 'live'`).bind(id).first() || fail(404, 'That plan is not public.');

async function planDetail(c, id) {
  const me = await user(c, false);
  const row = await c.db.prepare(`SELECT p.*, u.name AS author FROM plans p JOIN users u ON u.id = p.user_id WHERE p.id = ?`).bind(id).first();
  const mine = !!(me && row && row.user_id === me.id);
  if (!row || (row.status !== 'live' && !mine)) fail(404, 'That plan is not public.');
  const revs = (await c.db.prepare(`SELECT r.id, title, base, summary, mods, risks, params, status, note, created, x.path FROM revisions r LEFT JOIN paths x ON x.rev_id = r.id
    WHERE plan_id = ? ${mine ? '' : `AND status = 'live'`} ORDER BY r.id DESC LIMIT 50`).bind(id).all()).results;
  for (const r of revs) { r.params = JSON.parse(r.params); r.path = r.path && JSON.parse(r.path); }
  const comments = (await c.db.prepare(`SELECT k.id, k.body, k.created, k.status, u.name AS author FROM comments k JOIN users u ON u.id = k.user_id
    WHERE k.plan_id = ? AND (k.status = 'live' OR (k.status = 'pending' AND k.user_id = ?)) ORDER BY k.id LIMIT 300`).bind(id, me ? me.id : 0).all()).results;
  const list = await ranked(c.db), at = list.findIndex((p) => p.id === id);
  const parent = row.parent_id && list.find((p) => p.id === row.parent_id);
  return {
    id, author: row.author, mine, status: row.status, live_rev: row.live_rev, revisions: revs, comments,
    standing: at < 0 ? null : { rank: at + 1, of: list.length, score: list[at].score, votes: list[at].votes, judge: list[at].judge, judgeN: list[at].judgeN, elo: list[at].elo, games: list[at].games },
    parent: parent ? { id: parent.id, title: parent.title } : null,
    forks: list.filter((p) => p.parent_id === id).map((p) => ({ id: p.id, title: p.title })),
    voted: me ? !!(await c.db.prepare(`SELECT 1 AS x FROM votes WHERE plan_id = ? AND user_id = ?`).bind(id, me.id).first()) : false,
    mark: me && me.is_judge ? await c.db.prepare(`SELECT survival, engineering, living, cost FROM marks WHERE plan_id = ? AND user_id = ?`).bind(id, me.id).first() : null,
  };
}

// ---------------------------------------------------------------- PAIRWISE
async function pair(c, me) {
  const list = (await ranked(c.db)).filter((p) => p.user_id !== me.id);
  const byId = new Map(list.map((p) => [p.id, p]));
  const show = (a, b) => ({ a: byId.get(a), b: byId.get(b) });
  const open = await c.db.prepare(`SELECT a, b FROM open_pairs WHERE user_id = ?`).bind(me.id).first();
  if (open && byId.has(open.a) && byId.has(open.b)) return show(open.a, open.b);
  const done = new Set((await c.db.prepare(`SELECT lo, hi FROM matches WHERE user_id = ?`).bind(me.id).all()).results.map((m) => `${m.lo}:${m.hi}`));
  // The least-compared plans go first; the server chooses, so nobody can pick a match-up.
  const order = list.map((p) => ({ id: p.id, k: p.games + Math.random() })).sort((x, y) => x.k - y.k);
  for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) {
    const [a, b] = Math.random() < 0.5 ? [order[i].id, order[j].id] : [order[j].id, order[i].id];
    if (done.has(`${Math.min(a, b)}:${Math.max(a, b)}`)) continue;
    await c.db.prepare(`INSERT OR REPLACE INTO open_pairs (user_id, a, b) VALUES (?, ?, ?)`).bind(me.id, a, b).run();
    return show(a, b);
  }
  return { a: null, b: null, compared: done.size };
}
async function decide(c, me, choice) {
  if (!['a', 'b', 'tie'].includes(choice)) fail(400, 'Choose one of the two plans, or a tie.');
  // Deleting the row claims the pair, so a double click cannot count twice.
  const o = await c.db.prepare(`DELETE FROM open_pairs WHERE user_id = ? RETURNING a, b`).bind(me.id).first();
  if (!o) fail(409, 'That comparison is no longer open. Load a new pair.');
  const [a, b] = await Promise.all([o.a, o.b].map((id) => c.db.prepare(`SELECT id, elo FROM plans WHERE id = ? AND status = 'live'`).bind(id).first()));
  if (!a || !b) fail(409, 'One of those plans was withdrawn. Load a new pair.');
  const expected = 1 / (1 + 10 ** ((b.elo - a.elo) / 400));
  const delta = ELO_K * ((choice === 'a' ? 1 : choice === 'b' ? 0 : 0.5) - expected);
  await c.db.batch([ // additive, so simultaneous comparisons do not overwrite each other
    c.db.prepare(`INSERT INTO matches (user_id, lo, hi, winner, created) VALUES (?, ?, ?, ?, ?)`)
      .bind(me.id, Math.min(a.id, b.id), Math.max(a.id, b.id), choice === 'tie' ? null : choice === 'a' ? a.id : b.id, now()),
    c.db.prepare(`UPDATE plans SET elo = elo + ?, games = games + 1 WHERE id = ?`).bind(delta, a.id),
    c.db.prepare(`UPDATE plans SET elo = elo - ?, games = games + 1 WHERE id = ?`).bind(delta, b.id),
  ]);
  return pair(c, me);
}

// ---------------------------------------------------------------- BIDS
async function bids(c) {
  const me = await user(c, false);
  const { results } = await c.db.prepare(`SELECT user_id, price, passengers, depart, ret FROM bids ORDER BY price DESC LIMIT 2000`).all();
  const strip = ({ user_id, ...b }) => b;
  const mine = me && results.find((b) => b.user_id === me.id);
  return { bids: results.map(strip), mine: mine ? strip(mine) : null,
    seats: results.reduce((s, b) => s + b.passengers, 0), total: results.reduce((s, b) => s + b.price * b.passengers, 0) };
}

// ---------------------------------------------------------------- GRANTS
// The site records decisions and money movements that happen elsewhere. It never holds or moves money.
export const CHECKS = {
  custody: 'A named organization holds the donation pool in its own account. This website never holds it.',
  charity: 'The organization is registered, or exempt, in every place where it asks for donations.',
  platform: 'A lawyer has decided whether this website must register as a fundraising platform (for example, California Government Code 12599.9).',
  escrow: 'The escrow agent is licensed or exempt, and has agreed in writing to hold milestone grants from this program.',
  rules: 'A lawyer has reviewed the official rules, the list of eligible places, and the way winners are chosen.',
  selection: 'The way winners are chosen meets the organization\'s own duties for grants to individuals, including any IRS advance approval.',
  fee: 'A lawyer has reviewed the award fee, the written agreement that it is paid under, and whether it makes anyone a paid fundraiser who must register.',
  tax: 'Somebody is named to collect tax forms outside this website and to file the information returns.',
  sanctions: 'Somebody is named to check each recipient against sanctions lists before any payment.',
  privacy: 'There is a written policy on who can see recipients\' names and addresses, and for how long they are kept.',
};
// The award fee pays for running the contest. It is a percentage of each grant, added on top, so it never makes a
// grant smaller. It is fixed before donations open and is charged only when a grant is funded.
const MAX_FEE_BPS = 2000; // 20%
const awardFee = (cents, sponsor) => Math.round(cents * ((sponsor && sponsor.fee_bps) || 0) / 10000);
const LIVE_AWARD = `('offered', 'accepted', 'cleared', 'escrow')`; // promised, but not yet in escrow
const usdText = (cents) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
const rows = async (c, sql, ...b) => (await c.db.prepare(sql).bind(...b).all()).results;
const one = (c, sql, ...b) => c.db.prepare(sql).bind(...b).first();

// Every grant change goes through here. The audit row must follow the newest one, so if anybody else
// changed something after `build` made its checks, the whole batch is undone and the checks run again.
async function transact(c, who, build) {
  const actor = typeof who === 'string' ? who : `user ${who.id}`; // people appear by number, never by name
  for (let i = 0; i < 12; i++) {
    const prev = await c.db.prepare(`SELECT hash FROM audit ORDER BY id DESC LIMIT 1`).first('hash') || 'start';
    const { action, data, stmts, result, once } = await build(), at = now(), text = JSON.stringify(data);
    const hash = await sha([prev, at, actor, action, text].join('\n'));
    try {
      await c.db.batch([c.db.prepare(`INSERT INTO audit (at, actor, action, data, prev, hash) VALUES (?, ?, ?, ?, ?, ?)`).bind(at, actor, action, text, prev, hash),
        ...(once ? [c.db.prepare(`INSERT INTO once (k) VALUES (?)`).bind(once)] : []), ...stmts]);
      return typeof result === 'function' ? result() : result;
    } catch (e) {
      if (/once\.k/.test(e.message)) fail(409, 'That was already done.');
      if (!/audit\.(prev|hash)/.test(e.message)) throw e;
      await new Promise((r) => setTimeout(r, 15 + Math.random() * 60 * (i + 1)));
    }
  }
  fail(503, 'The records are busy. Try again.');
}
async function officer(c) {
  const me = await user(c);
  if (!await one(c, `SELECT 1 AS x FROM officers WHERE user_id = ?`, me.id)) fail(403, 'Only grant officers can do that.');
  return me;
}
async function balances(c) {
  const b = await one(c, `SELECT COALESCE(SUM(pool), 0) AS pool, COALESCE(SUM(escrow), 0) AS escrow,
    COALESCE(SUM(CASE WHEN kind = 'gift' THEN pool END), 0) AS given, COALESCE(SUM(CASE WHEN kind = 'paid' THEN -escrow END), 0) AS paid,
    COALESCE(SUM(CASE WHEN kind = 'award_fee' THEN -pool END), 0) AS award_fees FROM ledger`), sponsor = (await program(c)).sponsor;
  const open = (await rows(c, `SELECT id, status, config FROM rounds WHERE status IN ('open', 'decided')`)).map((r) => ({ ...r, config: JSON.parse(r.config) }));
  const promised = await one(c, `SELECT COALESCE(SUM(cents), 0) AS n FROM awards WHERE status IN ${LIVE_AWARD}`), withFee = (x) => x + awardFee(x, sponsor);
  b.reserved = withFee(promised.n) + open.reduce((s, r) => s + r.config.fee_reserve + (r.status === 'open' ? withFee(r.config.prizes.reduce((a, x) => a + x, 0)) : 0), 0);
  b.free = b.pool - b.reserved;
  return b;
}
async function program(c) {
  const v = await one(c, `SELECT v FROM meta WHERE k = 'sponsor'`), a = await rows(c, `SELECT a.item, a.note, a.created, u.name FROM attestations a JOIN users u ON u.id = a.user_id`);
  const sponsor = v ? JSON.parse(v.v) : null;
  return { sponsor, checks: Object.entries(CHECKS).map(([item, label]) => ({ item, label, done: a.find((x) => x.item === item) || null })), active: !!(sponsor && sponsor.active) };
}
const needProgram = async (c) => { const p = await program(c); if (!p.active) fail(403, 'The grant program is not active. Its sponsor, legal checks and approvals are not complete.'); return p; };
const web = (v, name, need) => { const t = text(v, name, 500, need ? 1 : 0); if (t && !/^https:\/\/[^\s]+$/.test(t)) fail(400, `${name} must start with https://`); return t; };
const cents = (v, name, lo = 1, hi = 1e10) => int(v, name, lo, hi);
const regions = (v, name, min) => { const l = text(v, name, 2000, min).toUpperCase().split(/[\s,;]+/).filter(Boolean); for (const x of l) if (!/^[A-Z]{2}(-[A-Z0-9]{1,3})?$/.test(x)) fail(400, `${name}: "${x}" is not a place code. Use codes such as US, US-CA or CA-QC.`); return l; };
const inRegion = (list, r) => list.includes(r) || list.includes(r.slice(0, 2));

function roundInput(b) {
  const r = { title: text(b.title, 'The title', 120, 3), purpose: text(b.purpose, 'The purpose', 2000, 20), opens: day(b.opens, 'The opening date'), closes: day(b.closes, 'The closing date'), decide_by: day(b.decide_by, 'The decision date'),
    prizes: (Array.isArray(b.prizes) ? b.prizes : []).map((x) => cents(x, 'Each grant')), fee_reserve: cents(b.fee_reserve ?? 0, 'The fee reserve', 0),
    min_score: int(b.min_score, 'The lowest score', 0, 100), min_judges: int(b.min_judges, 'The number of judges', 3, 25), min_age: int(b.min_age, 'The minimum age', 18, 99), appeal_days: int(b.appeal_days, 'The challenge period', 7, 90),
    weights: Object.fromEntries(CRITERIA.map((k) => [k, int((b.weights || {})[k], `The ${k} weight`, 0, 100)])), eligible: regions(b.eligible, 'Eligible places', 2), excluded: regions(b.excluded, 'Excluded places', 0),
    milestones: (Array.isArray(b.milestones) ? b.milestones : []).map((m) => ({ title: text(m.title, 'The milestone title', 100, 3), proof: text(m.proof, 'The milestone evidence', 500, 5), pct: int(m.pct, 'The milestone share', 1, 100), days: int(m.days, 'The milestone time', 1, 1825) })), extra: text(b.extra, 'The extra rules', 20000) };
  if (!r.opens || !r.closes || !r.decide_by || !(r.opens < r.closes && r.closes < r.decide_by)) fail(400, 'The dates must be in order: opening, closing, decision.');
  if (!r.prizes.length || r.prizes.length > 20 || r.prizes.some((x, i) => i && x > r.prizes[i - 1])) fail(400, 'Give 1 to 20 grants, largest first.');
  if (!CRITERIA.some((k) => r.weights[k])) fail(400, 'At least one criterion must have a weight.');
  if (!r.milestones.length || r.milestones.length > 10 || r.milestones.reduce((s, m) => s + m.pct, 0) !== 100) fail(400, 'The milestone shares must add up to 100%.');
  if (r.milestones.some((m, i) => i && m.days <= r.milestones[i - 1].days)) fail(400, 'Each milestone must be later than the one before it.');
  return r;
}
const rulesHash = (config, sponsor) => sha(JSON.stringify([config, sponsor.name, sponsor.address, sponsor.escrow_agent, sponsor.fee_bps, sponsor.fee_to]));

async function roundRow(c, id, ...states) {
  const r = await one(c, `SELECT * FROM rounds WHERE id = ?`, id) || fail(404, 'There is no such round.');
  if (states.length && !states.includes(r.status)) fail(409, `That is not possible while the round is ${r.status}.`);
  r.config = JSON.parse(r.config); r.result = r.result && JSON.parse(r.result); return r;
}
// What still blocks a decision. It reports counts and names, never marks.
async function progress(c, r) {
  const entries = await rows(c, `SELECT id, status, user_id FROM entries WHERE round_id = ? AND status != 'withdrawn'`, r.id);
  const judges = await rows(c, `SELECT p.user_id, u.name, p.status FROM panel p JOIN users u ON u.id = p.user_id WHERE p.round_id = ?`, r.id);
  const marks = await rows(c, `SELECT m.entry_id, m.user_id, m.status FROM panel_marks m JOIN entries e ON e.id = m.entry_id WHERE e.round_id = ?`, r.id);
  const active = judges.filter((j) => j.status === 'active'), ok = entries.filter((e) => e.status === 'eligible'), missing = [];
  if (entries.some((e) => e.status === 'entered')) missing.push(`${entries.filter((e) => e.status === 'entered').length} entries have no eligibility decision`);
  for (const j of active) { const left = ok.filter((e) => !marks.some((m) => m.entry_id === e.id && m.user_id === j.user_id && m.status !== 'draft')).length; j.left = left; if (left) missing.push(`${j.name} has ${left} entries to mark`); }
  const thin = ok.filter((e) => marks.filter((m) => m.entry_id === e.id && m.status === 'final' && active.some((j) => j.user_id === m.user_id)).length < r.config.min_judges);
  if (thin.length) missing.push(`${thin.length} entries have marks from fewer than ${r.config.min_judges} judges`);
  if (!ok.length) missing.push('no entry is eligible');
  if (today() <= r.config.closes) missing.push('the closing date has not passed');
  return { entries: entries.length, eligible: ok.length, judges, missing };
}

// ---- steps that need two officers. check() runs when it is proposed and again when it is approved.
const STEPS = {
  activate: { summary: () => 'Activate the grant program with the sponsor, legal checks and escrow agent as they are now', async check(c) {
    const p = await program(c); if (!p.sponsor) fail(409, 'Enter the sponsor first.'); if (p.sponsor.active) fail(409, 'The program is already active.');
    if (!(await settings(c.db)).operator) fail(409, 'The administrator must enter the site operator first, because the terms and the privacy policy name it.');
    const left = p.checks.filter((x) => !x.done); if (left.length) fail(409, `${left.length} legal checks are not complete.`);
    return { state: [p.sponsor, p.checks], stmts: () => [c.db.prepare(`UPDATE meta SET v = ? WHERE k = 'sponsor'`).bind(JSON.stringify({ ...p.sponsor, active: true }))] }; } },
  open: { summary: (r) => `Open the round "${r.config.title}" with ${usdText(r.config.prizes.reduce((a, x) => a + x, 0))} in grants`, async check(c, id) {
    const p = await needProgram(c), r = await roundRow(c, id, 'draft'), b = await balances(c), grants = r.config.prizes.reduce((a, x) => a + x, 0), need = grants + awardFee(grants, p.sponsor) + r.config.fee_reserve;
    if (b.free < need) fail(409, `The pool has ${usdText(b.free)} free, but this round needs ${usdText(need)}, with the award fee and the escrow fee reserve. Grants are promised only from money already received.`);
    const n = (await rows(c, `SELECT 1 AS x FROM panel WHERE round_id = ? AND status = 'active'`, id)).length; if (n < r.config.min_judges) fail(409, `${n} judges have accepted, and the round needs ${r.config.min_judges}.`);
    if (today() > r.config.closes) fail(409, 'The closing date has already passed.');
    return { r, state: r.config, stmts: async () => [c.db.prepare(`UPDATE rounds SET status = 'open', opened = ?, rules_hash = ? WHERE id = ?`).bind(now(), await rulesHash(r.config, p.sponsor), id)] }; } },
  decide: { summary: (r) => `Count the marks and publish the result of "${r.config.title}" (neither officer can see the scores first)`, async check(c, id) {
    await needProgram(c); const r = await roundRow(c, id, 'open'), p = await progress(c, r); if (p.missing.length) fail(409, `The round cannot be decided yet: ${p.missing.join('; ')}.`);
    return { r, state: [r.config, p.entries, p.eligible], async stmts() {
      const m = await rows(c, `SELECT m.*, e.user_id AS entrant FROM panel_marks m JOIN entries e ON e.id = m.entry_id JOIN panel p ON p.round_id = e.round_id AND p.user_id = m.user_id
        WHERE e.round_id = ? AND e.status = 'eligible' AND m.status = 'final' AND p.status = 'active'`, id);
      const ids = [...new Set(m.map((x) => x.entry_id))], res = grantResult(ids.map((e) => ({ id: e, marks: m.filter((x) => x.entry_id === e) })), r.config.weights, r.config.prizes, r.config.min_score), out = [];
      out.push(c.db.prepare(`UPDATE rounds SET status = 'decided', decided = ?, result = ? WHERE id = ?`).bind(now(), JSON.stringify(res), id));
      for (const x of res.filter((x) => x.prize)) {
        out.push(c.db.prepare(`INSERT INTO awards (round_id, entry_id, user_id, cents, created) VALUES (?, ?, ?, ?, ?)`).bind(id, x.id, m.find((y) => y.entry_id === x.id).entrant, x.prize, now()));
        let left = x.prize; r.config.milestones.forEach((s, i) => { const part = i === r.config.milestones.length - 1 ? left : Math.floor(x.prize * s.pct / 100); left -= part;
          const due = new Date(now() + (r.config.appeal_days + s.days) * 864e5).toISOString().slice(0, 10);
          out.push(c.db.prepare(`INSERT INTO milestones (award_id, n, title, proof, cents, due) SELECT id, ?, ?, ?, ?, ? FROM awards WHERE entry_id = ?`).bind(i + 1, s.title, s.proof, part, due, x.id)); });
      }
      return out; } }; } },
  cancel: { summary: (r) => `Cancel the round "${r.config.title}" without grants`, async check(c, id) { const r = await roundRow(c, id, 'draft', 'open'); return { r, state: r.config, stmts: () => [c.db.prepare(`UPDATE rounds SET status = 'cancelled' WHERE id = ?`).bind(id)] }; } },
  milestone: { summary: (x) => `Approve milestone ${x.m.n}, "${x.m.title}", for ${usdText(x.m.cents)} of grant ${x.a.id}`, async check(c, id) {
    const m = await one(c, `SELECT * FROM milestones WHERE id = ?`, id) || fail(404, 'There is no such milestone.'), a = await one(c, `SELECT a.*, u.name AS author FROM awards a JOIN users u ON u.id = a.user_id WHERE a.id = ?`, m.award_id);
    if (a.status !== 'funded') fail(409, 'The escrow is not funded yet.'); if (m.status !== 'submitted') fail(409, 'The recipient has not submitted evidence for this milestone.');
    if (await one(c, `SELECT 1 AS x FROM milestones WHERE award_id = ? AND n < ? AND status NOT IN ('approved', 'paid')`, a.id, m.n)) fail(409, 'An earlier milestone is not approved yet.');
    return { r: { m, a }, state: m, stmts: () => [c.db.prepare(`UPDATE milestones SET status = 'approved' WHERE id = ?`).bind(id)] }; } },
  refund: { summary: (g) => `Record a refund of ${usdText(g.cents)} for donation ${g.code}`, async check(c, id) {
    const g = await one(c, `SELECT * FROM gifts WHERE id = ?`, id) || fail(404, 'There is no such donation.'); if (g.status !== 'received') fail(409, 'That donation was not received, or was already refunded.');
    const row = await one(c, `SELECT pool, external_ref FROM ledger WHERE gift_id = ? AND kind = 'gift'`, id); if ((await balances(c)).free < row.pool) fail(409, 'That money is reserved for an open round.');
    g.cents = row.pool; return { r: g, state: g, stmts: () => [c.db.prepare(`UPDATE gifts SET status = 'refunded' WHERE id = ?`).bind(id), money(c, 'refund', -row.pool, 0, 'Refund to a donor', `refund of ${row.external_ref}`, id, null)] }; } },
};
const money = (c, kind, pool, escrow, label, ref, gift, award) => c.db.prepare(`INSERT INTO ledger (kind, pool, escrow, label, external_ref, gift_id, award_id, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(kind, pool, escrow, label, ref, gift, award, now());
async function propose(c, me, kind, ref) {
  const step = Object.hasOwn(STEPS, kind) ? STEPS[kind] : fail(400, 'That step does not exist.');
  return transact(c, me, async () => { const x = await step.check(c, ref), hash = await sha(JSON.stringify(x.state)), summary = step.summary(x.r);
    if (await one(c, `SELECT 1 AS x FROM proposals WHERE kind = ? AND ref = ? AND status = 'open' AND hash = ?`, kind, ref, hash)) fail(409, 'This is already waiting for a second officer.');
    return { action: 'proposed', data: { step: kind, ref, summary }, result: { ok: true }, stmts: [c.db.prepare(`UPDATE proposals SET status = 'replaced' WHERE kind = ? AND ref = ? AND status = 'open'`).bind(kind, ref), c.db.prepare(`INSERT INTO proposals (kind, ref, hash, summary, user_id, created) VALUES (?, ?, ?, ?, ?, ?)`).bind(kind, ref, hash, summary, me.id, now())] }; });
}
async function approve(c, me, id, ok) {
  return transact(c, me, async () => {
    const p = await one(c, `SELECT * FROM proposals WHERE id = ? AND status = 'open'`, id) || fail(409, 'That proposal is no longer open.');
    if (!ok) return { action: 'rejected', data: { step: p.kind, ref: p.ref }, stmts: [c.db.prepare(`UPDATE proposals SET status = 'rejected' WHERE id = ?`).bind(id)], result: { ok: true } };
    if (p.user_id === me.id) fail(403, 'A different officer must approve this. Nobody can approve their own proposal.');
    if (!await one(c, `SELECT 1 AS x FROM officers WHERE user_id = ?`, p.user_id)) fail(409, 'The person who proposed this is no longer an officer.');
    const x = await STEPS[p.kind].check(c, p.ref); if (await sha(JSON.stringify(x.state)) !== p.hash) fail(409, 'The details changed after this was proposed. Propose it again.');
    return { action: 'approved', data: { step: p.kind, ref: p.ref, summary: p.summary }, once: `proposal:${id}`, stmts: [c.db.prepare(`UPDATE proposals SET status = 'done' WHERE id = ?`).bind(id), ...await x.stmts()], result: { ok: true } };
  });
}

// ---- Escrow.com. Creating a transaction is an invitation to both sides; it moves no money.
const escrowOn = (env) => !!(env.ESCROW_EMAIL && env.ESCROW_API_KEY);
async function escrowApi(c, path, body) {
  const base = c.env.ESCROW_BASE || (c.env.ESCROW_ENV === 'production' ? 'https://api.escrow.com' : 'https://api.escrow-sandbox.com');
  const r = await fetch(`${base}/2017-09-01/${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Basic ' + btoa(`${c.env.ESCROW_EMAIL}:${c.env.ESCROW_API_KEY}`), 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000) })
    .catch(() => fail(502, 'Escrow.com did not answer. Try again.'));
  if (r.status === 404 && !body) return null;
  if (!r.ok) { console.error('escrow', r.status, (await r.text()).slice(0, 500)); fail(502, `Escrow.com refused the request (${r.status}). Check the account and the recipient's email address.`); }
  return r.json();
}
async function clearToFund(c, a) { // everything that must be true before money goes into escrow
  await needProgram(c); const r = await roundRow(c, a.round_id, 'decided');
  if (a.status !== 'cleared') fail(409, 'The recipient has not accepted, or the checks on the recipient are not complete.');
  if (now() < r.decided + r.config.appeal_days * 864e5) fail(409, `The challenge period ends on ${new Date(r.decided + r.config.appeal_days * 864e5).toISOString().slice(0, 10)}.`);
  if (await one(c, `SELECT 1 AS x FROM challenges WHERE round_id = ? AND answer IS NULL`, r.id)) fail(409, 'A challenge to this round has no answer yet.');
  return r;
}
const awardRow = async (c, id) => await one(c, `SELECT * FROM awards WHERE id = ?`, id) || fail(404, 'There is no such grant.');
async function escrowOpen(c, me, id) {
  if (!escrowOn(c.env)) fail(503, 'Escrow.com is not connected. Set ESCROW_EMAIL and ESCROW_API_KEY, or record another agent\'s escrow by hand.');
  const a = await awardRow(c, id), r = await clearToFund(c, a), ms = await rows(c, `SELECT * FROM milestones WHERE award_id = ? ORDER BY n`, id), ref = `titan-grant-${(await sha(c.salt + ':' + id)).slice(0, 12)}`;
  // The reference finds a transaction from an earlier try that we did not hear back about.
  const tx = await escrowApi(c, `transaction/reference/${ref}`) || await escrowApi(c, 'transaction', { reference: ref, currency: 'usd', description: `${r.config.title}: grant to ${a.legal_name}`,
    parties: [{ role: 'buyer', customer: 'me' }, { role: 'seller', customer: a.escrow_email }],
    items: ms.map((m) => ({ title: `Milestone ${m.n}: ${m.title}`, description: m.proof, type: 'milestone', category: 'milestone', inspection_period: 1209600, quantity: 1,
      schedule: [{ amount: m.cents / 100, payer_customer: 'me', beneficiary_customer: a.escrow_email, due_date: `${m.due}T00:00:00Z` }] })) });
  if (!tx || !tx.id) fail(502, 'Escrow.com sent an unexpected answer.');
  return transact(c, me, async () => { await clearToFund(c, await awardRow(c, id)); return { action: 'escrow opened', data: { grant: id, agent: 'Escrow.com', reference: String(tx.id) }, once: `escrow:${id}`, stmts: [c.db.prepare(`UPDATE awards SET status = 'escrow', provider = 'escrow.com', escrow_ref = ? WHERE id = ?`).bind(String(tx.id), id)], result: { ok: true, reference: tx.id } }; });
}
async function escrowSync(c, actor, id) {
  const a = await awardRow(c, id); if (a.provider !== 'escrow.com' || !['escrow', 'funded'].includes(a.status)) fail(409, 'This grant has no open Escrow.com transaction.');
  const tx = await escrowApi(c, `transaction/${encodeURIComponent(a.escrow_ref)}`), ms = await rows(c, `SELECT * FROM milestones WHERE award_id = ? ORDER BY n`, id), items = (tx && tx.items) || [], changed = [];
  const amount = (it) => Math.round(((it.schedule || []).reduce((s, x) => s + Number(x.amount), 0)) * 100), all = (it, k) => (it.schedule || []).length > 0 && it.schedule.every((x) => x.status && x.status[k] === true);
  if (!tx || String(tx.id) !== a.escrow_ref || tx.currency !== 'usd' || items.length !== ms.length || items.some((it, i) => amount(it) !== ms[i].cents)) fail(409, 'The Escrow.com transaction does not match this grant. Compare the amounts and milestones there.');
  if (a.status === 'escrow' && items.every((it) => all(it, 'secured'))) {
    const mine = new Set((tx.parties || []).filter((p) => p.role === 'buyer').map((p) => p.customer)), fee = Math.round(items.flatMap((it) => it.fees || []).filter((f) => mine.has(f.payer_customer)).reduce((s, f) => s + Number(f.amount || 0), 0) * 100);
    await fund(c, actor, a, a.escrow_ref, fee); changed.push('funded');
  }
  for (const [i, it] of items.entries()) if (ms[i].status !== 'paid' && all(it, 'disbursed_to_beneficiary')) { await paid(c, actor, ms[i], a.escrow_ref); changed.push(`milestone ${i + 1} paid`); }
  if (items.some((it) => it.status && it.status.canceled)) changed.push('cancelled on Escrow.com: use "Return the escrow" to record it');
  return { ok: true, changed, agreed: (tx.parties || []).every((p) => p.agreed) };
}
const fund = async (c, actor, a, ref, fee) => { const sponsor = (await program(c)).sponsor, run = awardFee(a.cents, sponsor); return transact(c, actor, async () => ({ action: 'escrow funded', data: { grant: a.id, amount: a.cents, fee, award_fee: run, reference: ref }, once: `fund:${a.id}`, result: { ok: true },
  stmts: [c.db.prepare(`UPDATE awards SET status = 'funded' WHERE id = ?`).bind(a.id), money(c, 'escrow', -a.cents, a.cents, `Grant ${a.id} moved into escrow`, ref, null, a.id), ...(fee ? [money(c, 'fee', -fee, 0, `Escrow fee for grant ${a.id}`, ref, null, a.id)] : []), ...(run ? [money(c, 'award_fee', -run, 0, `Award fee for grant ${a.id}, to ${sponsor.fee_to}`, ref, null, a.id)] : [])] })); };
const paid = (c, actor, m, ref) => transact(c, actor, async () => { const left = await one(c, `SELECT COUNT(*) AS n FROM milestones WHERE award_id = ? AND status != 'paid' AND id != ?`, m.award_id, m.id), was = await one(c, `SELECT status FROM milestones WHERE id = ?`, m.id);
  return { action: 'milestone paid', data: { grant: m.award_id, milestone: m.n, amount: m.cents, reference: ref, ...(was.status === 'approved' ? {} : { warning: 'paid by the agent before two officers approved it here' }) }, once: `paid:${m.id}`, result: { ok: true },
    stmts: [c.db.prepare(`UPDATE milestones SET status = 'paid' WHERE id = ?`).bind(m.id), money(c, 'paid', 0, -m.cents, `Milestone ${m.n} of grant ${m.award_id} paid`, ref, null, m.award_id), ...(left.n ? [] : [c.db.prepare(`UPDATE awards SET status = 'complete' WHERE id = ?`).bind(m.award_id)])] }; });

// ---- what each person may see
async function roundView(c, id) {
  const me = await user(c, false), r = await roundRow(c, id), off = !!(me && await one(c, `SELECT 1 AS x FROM officers WHERE user_id = ?`, me.id)), seat = me && await one(c, `SELECT status, disclosure FROM panel WHERE round_id = ? AND user_id = ?`, id, me.id);
  if (r.status === 'draft' && !off && !seat) fail(404, 'There is no such round.');
  const done = !!r.result, p = await program(c), es = await rows(c, `SELECT e.id, e.plan_id, e.rev_id, e.user_id, e.status, e.reason, e.region, e.own_work, u.name AS author, v.title, v.summary, v.mods, v.risks, v.params, v.base FROM entries e JOIN users u ON u.id = e.user_id JOIN revisions v ON v.id = e.rev_id WHERE e.round_id = ? AND e.status != 'withdrawn' ORDER BY e.id`, id);
  const marks = done ? await rows(c, `SELECT m.entry_id, m.survival, m.engineering, m.living, m.cost, m.reason, m.status, u.name AS judge FROM panel_marks m JOIN entries e ON e.id = m.entry_id JOIN users u ON u.id = m.user_id WHERE e.round_id = ? AND m.status != 'draft'`, id) : [];
  const mine = me ? await rows(c, `SELECT m.entry_id, m.survival, m.engineering, m.living, m.cost, m.reason, m.status FROM panel_marks m JOIN entries e ON e.id = m.entry_id WHERE e.round_id = ? AND m.user_id = ?`, id, me.id) : [];
  const awards = await rows(c, `SELECT a.id, a.entry_id, a.user_id, a.cents, a.status, a.provider FROM awards a WHERE a.round_id = ?`, id), ms = await rows(c, `SELECT m.id, m.award_id, m.n, m.title, m.proof, m.cents, m.due, m.status, m.evidence, m.note FROM milestones m JOIN awards a ON a.id = m.award_id WHERE a.round_id = ? ORDER BY m.n`, id);
  const entry = es.find((e) => me && e.user_id === me.id), judging = seat && seat.status === 'active' && r.status === 'open' && today() > r.config.closes;
  return { id, status: r.status, config: r.config, rules_hash: r.rules_hash, decided: r.decided, challenge_until: r.decided ? new Date(r.decided + r.config.appeal_days * 864e5).toISOString().slice(0, 10) : null, today: today(), sponsor: p.sponsor, active: p.active,
    accepting: r.status === 'open' && today() >= r.config.opens && today() <= r.config.closes, judges: await rows(c, `SELECT u.name, p.disclosure FROM panel p JOIN users u ON u.id = p.user_id WHERE p.round_id = ? AND p.status = 'active'`, id),
    seat: seat || null, judging: !!judging, officer: off,
    entries: es.filter((e) => e.status !== 'ineligible' || off || (me && e.user_id === me.id)).map((e) => ({ id: e.id, plan_id: e.plan_id, title: e.title, author: e.author, status: e.status, own_work: e.own_work, reason: off || (me && e.user_id === me.id) ? e.reason : undefined, region: off ? e.region : undefined,
      ...(judging || done || off ? { base: e.base, summary: e.summary, mods: e.mods, risks: e.risks, params: JSON.parse(e.params) } : {}), my_mark: mine.find((m) => m.entry_id === e.id) || null, result: done ? r.result.find((x) => x.id === e.id) || null : null, marks: marks.filter((m) => m.entry_id === e.id).map(({ entry_id, ...m }) => m) })),
    my_entry: entry ? entry.id : null, awards: awards.map((a) => ({ id: a.id, entry_id: a.entry_id, cents: a.cents, status: a.status, provider: a.provider, mine: !!(me && a.user_id === me.id), milestones: ms.filter((m) => m.award_id === a.id).map((m) => ({ ...m, evidence: off || (me && a.user_id === me.id) ? m.evidence : undefined, note: off || (me && a.user_id === me.id) ? m.note : undefined })) })),
    challenges: await rows(c, `SELECT c.id, c.body, c.answer, c.created, u.name AS author FROM challenges c JOIN users u ON u.id = c.user_id WHERE c.round_id = ? ORDER BY c.id`, id), progress: off ? await progress(c, r) : undefined };
}

function grantRoutes() {
  return [
    ['GET', '/api/grants', async (c) => {
      const p = await program(c), list = await rows(c, `SELECT r.id, r.status, r.config, (SELECT COUNT(*) FROM entries e WHERE e.round_id = r.id AND e.status != 'withdrawn') AS entries FROM rounds r WHERE status != 'draft' ORDER BY id DESC LIMIT 50`);
      return { ...p, balances: await balances(c), today: today(), escrow_api: escrowOn(c.env), rounds: list.map((r) => { const k = JSON.parse(r.config); return { id: r.id, status: r.status, entries: r.entries, title: k.title, purpose: k.purpose, opens: k.opens, closes: k.closes, decide_by: k.decide_by, total: k.prizes.reduce((a, x) => a + x, 0), grants: k.prizes.length }; }),
        ledger: await rows(c, `SELECT l.id, l.kind, l.pool, l.escrow, l.label, l.created, g.public_name AS donor FROM ledger l LEFT JOIN gifts g ON g.id = l.gift_id ORDER BY l.id DESC LIMIT 200`) };
    }],
    ['GET', '/api/audit', async (c) => { const list = await rows(c, `SELECT id, at, actor, action, data, prev, hash FROM audit ORDER BY id DESC LIMIT 1000`), ids = [...new Set(list.flatMap((x) => [Number(x.actor.slice(5)), JSON.parse(x.data).user]).filter(Number.isInteger))];
      const names = Object.fromEntries((ids.length ? await rows(c, `SELECT id, name FROM users WHERE id IN (SELECT value FROM json_each(?))`, JSON.stringify(ids)) : []).map((u) => [u.id, u.name])); return { rows: list, names }; }],
    ['POST', '/api/gifts', async (c) => {
      const p = await needProgram(c), b = await c.body(), code = 'TITAN-' + randomHex(4).toUpperCase(), email = text(b.email, 'The email address', 200, 5);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'That email address is not complete.');
      const f = [cents(b.cents, 'The amount', 100), text(b.public_name, 'The public name', 80) || null, email, regions(b.country, 'Your place', 2)[0], ['none', 'entrant', 'judge', 'officer', 'family'].includes(b.relation) ? b.relation : fail(400, 'Say whether you have a connection to the contest.')];
      if (b.understand !== true || b.fee_bps !== p.sponsor.fee_bps) fail(400, 'Confirm the statement about chances and the award fee. If the page is old, reload it.');
      await limit(c, 'gift', 20, 86400);
      await c.db.prepare(`INSERT INTO gifts (code, cents, public_name, email, country, relation, created) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(code, ...f, now()).run();
      return { code, how: p.sponsor.how_to_give, url: p.sponsor.give_url };
    }],
    ['GET', '/api/rounds/:id', roundView],
    ['POST', '/api/rounds/:id/enter', async (c, id) => {
      const me = await user(c), b = await c.body(); await needProgram(c);
      const region = regions(b.region, 'Your place', 2)[0], own = text(b.own_work, 'The statement of your own work', 3000, 40);
      for (const k of ['adult', 'own', 'rules', 'conflict']) if (b[k] !== true) fail(400, 'Confirm every statement to enter.');
      return transact(c, me, async () => {
        const r = await roundRow(c, id, 'open'); if (today() < r.config.opens || today() > r.config.closes) fail(403, 'This round is not taking entries today.');
        if (b.rules_hash !== r.rules_hash) fail(409, 'The rules on your screen are not the current rules. Reload the page.');
        if (!inRegion(r.config.eligible, region) || inRegion(r.config.excluded, region)) fail(403, 'People in that place cannot enter this round.');
        if (await one(c, `SELECT 1 AS x FROM officers WHERE user_id = ?1 UNION SELECT 1 FROM panel WHERE round_id = ?2 AND user_id = ?1 AND status IN ('invited', 'active')`, me.id, id)) fail(403, 'Officers and judges cannot enter.');
        const p = await one(c, `SELECT id, live_rev FROM plans WHERE id = ? AND user_id = ? AND status = 'live'`, int(b.plan, 'The plan', 1, 1e12), me.id) || fail(400, 'Choose one of your own public plans.');
        if (await one(c, `SELECT 1 AS x FROM entries WHERE round_id = ? AND user_id = ? AND status = 'ineligible'`, id, me.id)) fail(403, 'Your entry was already found ineligible.');
        return { action: 'entered', data: { round: id, plan: p.id, version: p.live_rev, rules: r.rules_hash }, result: () => roundView(c, id), stmts: [c.db.prepare(`INSERT INTO entries (round_id, plan_id, rev_id, user_id, region, own_work, rules_hash, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
          ON CONFLICT (round_id, user_id) DO UPDATE SET plan_id = ?2, rev_id = ?3, region = ?5, own_work = ?6, rules_hash = ?7, status = 'entered', reason = NULL, created = ?8`).bind(id, p.id, p.live_rev, me.id, region, own, r.rules_hash, now())] };
      });
    }],
    ['DELETE', '/api/rounds/:id/enter', async (c, id) => { const me = await user(c); return transact(c, me, async () => { const r = await roundRow(c, id, 'open'); if (today() > r.config.closes) fail(409, 'Entries are closed, so ask an officer.'); return { action: 'withdrew', data: { round: id }, result: () => roundView(c, id), stmts: [c.db.prepare(`UPDATE entries SET status = 'withdrawn' WHERE round_id = ? AND user_id = ?`).bind(id, me.id)] }; }); }],
    ['POST', '/api/rounds/:id/seat', async (c, id) => {
      const me = await user(c), b = await c.body(), note = text(b.disclosure, 'The disclosure', 2000, b.accept ? 4 : 0);
      if (b.accept && b.fair !== true) fail(400, 'Confirm the judge\'s statement.');
      return transact(c, me, async () => { await roundRow(c, id, 'draft', 'open'); const s = await one(c, `SELECT status FROM panel WHERE round_id = ? AND user_id = ?`, id, me.id); if (!s || s.status !== 'invited') fail(403, 'You have no open invitation to judge this round.');
        return { action: b.accept ? 'accepted a judge seat' : 'declined a judge seat', data: { round: id }, result: { ok: true }, stmts: [c.db.prepare(`UPDATE panel SET status = ?, disclosure = ? WHERE round_id = ? AND user_id = ?`).bind(b.accept ? 'active' : 'declined', note, id, me.id)] }; });
    }],
    ['POST', '/api/entries/:id/mark', async (c, id) => {
      const me = await user(c), b = await c.body(), e = await one(c, `SELECT e.*, p.parent_id FROM entries e JOIN plans p ON p.id = e.plan_id WHERE e.id = ?`, id) || fail(404, 'There is no such entry.'), r = await roundRow(c, e.round_id, 'open');
      if (!await one(c, `SELECT 1 AS x FROM panel WHERE round_id = ? AND user_id = ? AND status = 'active'`, r.id, me.id)) fail(403, 'You are not a judge in this round.');
      if (today() <= r.config.closes) fail(409, 'Judging starts after entries close, so that every entry is judged the same way.');
      if (e.status !== 'eligible') fail(409, 'This entry has no eligibility decision yet.');
      const old = await one(c, `SELECT status FROM panel_marks WHERE entry_id = ? AND user_id = ?`, id, me.id); if (old && old.status !== 'draft') fail(409, 'Your marks for this entry are final.');
      const state = b.recuse ? 'recused' : b.final ? 'final' : 'draft';
      // A judge who wrote the plan that this one was forked from has an interest in it.
      const kin = e.parent_id && await one(c, `SELECT 1 AS x FROM plans WHERE id = ? AND user_id = ?`, e.parent_id, me.id); if (kin && state !== 'recused') fail(409, 'This entry was forked from your own plan, so you must step aside for it.');
      const s = state === 'recused' ? [null, null, null, null] : CRITERIA.map((k) => int(b[k], `The ${k} mark`, 0, 10)), why = text(b.reason, 'The reason', 4000, state === 'draft' ? 0 : state === 'recused' ? 5 : 40);
      const save = c.db.prepare(`INSERT OR REPLACE INTO panel_marks (entry_id, user_id, survival, engineering, living, cost, reason, status, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, me.id, ...s, why, state, now());
      if (state === 'draft') await save.run(); else await transact(c, me, async () => { await roundRow(c, r.id, 'open'); return { action: state === 'final' ? 'marked an entry' : 'stepped aside', data: { round: r.id, entry: id }, stmts: [save], once: `mark:${id}:${me.id}` }; });
      return roundView(c, r.id);
    }],
    ['POST', '/api/rounds/:id/challenge', async (c, id) => {
      const me = await user(c), body = text((await c.body()).body, 'The challenge', 4000, 20);
      return transact(c, me, async () => { const r = await roundRow(c, id, 'decided'); if (now() > r.decided + r.config.appeal_days * 864e5) fail(403, 'The challenge period is over.'); if (!await one(c, `SELECT 1 AS x FROM entries WHERE round_id = ? AND user_id = ?`, id, me.id)) fail(403, 'Only people who entered can challenge the result.');
        if (await one(c, `SELECT 1 AS x FROM challenges WHERE round_id = ? AND user_id = ? AND answer IS NULL`, id, me.id)) fail(409, 'You already have a challenge without an answer.');
        return { action: 'challenged the result', data: { round: id }, result: () => roundView(c, id), stmts: [c.db.prepare(`INSERT INTO challenges (round_id, user_id, body, created) VALUES (?, ?, ?, ?)`).bind(id, me.id, body, now())] }; });
    }],
    ['POST', '/api/awards/:id/answer', async (c, id) => {
      const me = await user(c), b = await c.body(), f = b.accept ? [text(b.legal_name, 'Your legal name', 200, 2), text(b.address, 'Your postal address', 500, 10), regions(b.country, 'Your place', 2)[0], text(b.escrow_email, 'The escrow email address', 200, 5), text(b.relation, 'The statement of relationships', 2000, 4)] : null;
      if (f && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f[3])) fail(400, 'That email address is not complete.');
      return transact(c, me, async () => { const a = await awardRow(c, id); if (a.user_id !== me.id) fail(403, 'This grant is not yours.'); if (a.status !== 'offered') fail(409, 'You have already answered.');
        return { action: b.accept ? 'accepted a grant' : 'declined a grant', data: { grant: id }, result: () => roundView(c, a.round_id), stmts: [f ? c.db.prepare(`UPDATE awards SET status = 'accepted', legal_name = ?, address = ?, country = ?, escrow_email = ?, relation = ? WHERE id = ?`).bind(...f, id) : c.db.prepare(`UPDATE awards SET status = 'declined' WHERE id = ?`).bind(id)] }; });
    }],
    ['POST', '/api/milestones/:id/evidence', async (c, id) => {
      const me = await user(c), body = text((await c.body()).evidence, 'The evidence', 5000, 20);
      return transact(c, me, async () => { const m = await one(c, `SELECT m.*, a.user_id, a.round_id, a.status AS award FROM milestones m JOIN awards a ON a.id = m.award_id WHERE m.id = ?`, id); if (!m || m.user_id !== me.id) fail(403, 'This milestone is not yours.'); if (m.award !== 'funded' || !['planned', 'returned', 'submitted'].includes(m.status)) fail(409, 'You cannot send evidence for this milestone now.');
        return { action: 'sent milestone evidence', data: { grant: m.award_id, milestone: m.n }, result: () => roundView(c, m.round_id), stmts: [c.db.prepare(`UPDATE milestones SET status = 'submitted', evidence = ?, note = NULL WHERE id = ?`).bind(body, id)] }; });
    }],
    ['POST', '/api/hook/escrow', async (c) => { // Escrow.com says that something changed; we ask Escrow.com what
      const b = await c.body(); await limit(c, 'hook', 300, 3600); const a = await one(c, `SELECT id FROM awards WHERE provider = 'escrow.com' AND escrow_ref = ? AND status IN ('escrow', 'funded')`, String(b.transaction_id).slice(0, 30));
      return a ? { ok: true, changed: (await escrowSync(c, 'Escrow.com notice', a.id)).changed } : { ok: true };
    }],

    // ---- officers
    ['GET', '/api/office', async (c) => {
      const me = await officer(c), p = await program(c), rs = await rows(c, `SELECT * FROM rounds ORDER BY id DESC`), out = [];
      for (const r of rs) { r.config = JSON.parse(r.config); delete r.result; out.push({ ...r, progress: await progress(c, r), entries: await rows(c, `SELECT e.id, e.plan_id, e.region, e.status, e.reason, e.own_work, u.name AS author, v.title FROM entries e JOIN users u ON u.id = e.user_id JOIN revisions v ON v.id = e.rev_id WHERE e.round_id = ? AND e.status != 'withdrawn'`, r.id) }); }
      const awards = await rows(c, `SELECT a.*, u.name AS author, u.email FROM awards a JOIN users u ON u.id = a.user_id ORDER BY a.id DESC`), ms = await rows(c, `SELECT * FROM milestones ORDER BY n`), gifts = await rows(c, `SELECT * FROM gifts ORDER BY id DESC LIMIT 500`), staff = await rows(c, `SELECT u.id, u.name, u.email FROM officers o JOIN users u ON u.id = o.user_id UNION SELECT u.id, u.name, u.email FROM panel p JOIN users u ON u.id = p.user_id`);
      return { ...p, me: me.name, balances: await balances(c), escrow_api: escrowOn(c.env), escrow_env: c.env.ESCROW_ENV === 'production' ? 'production' : 'sandbox', rounds: out, gifts,
        awards: awards.map((a) => ({ ...a, checks: a.checks && JSON.parse(a.checks), milestones: ms.filter((m) => m.award_id === a.id), flags: [ // possible relationships, for a person to look at
          ...gifts.filter((g) => g.status === 'received' && [a.email, a.escrow_email].filter(Boolean).some((x) => x.toLowerCase() === g.email.toLowerCase())).map((g) => `The recipient's email matches donation ${g.code}`),
          ...staff.filter((s) => s.id === a.user_id || (s.email && [a.email, a.escrow_email].filter(Boolean).some((x) => x.toLowerCase() === s.email.toLowerCase()))).map((s) => `The recipient's email matches ${s.name}, an officer or judge`)] })),
        proposals: (await rows(c, `SELECT p.id, p.kind, p.ref, p.summary, p.created, u.name AS author, p.user_id FROM proposals p JOIN users u ON u.id = p.user_id WHERE p.status = 'open' ORDER BY p.id`)).map(({ user_id, ...x }) => ({ ...x, mine: user_id === me.id })),
        challenges: await rows(c, `SELECT c.*, u.name AS author FROM challenges c JOIN users u ON u.id = c.user_id WHERE c.answer IS NULL ORDER BY c.id`), officers: (await rows(c, `SELECT u.name FROM officers o JOIN users u ON u.id = o.user_id`)).map((x) => x.name) };
    }],
    ['POST', '/api/office/sponsor', async (c) => {
      const me = await officer(c), b = await c.body(), v = { name: text(b.name, 'The organization', 200, 2), address: text(b.address, 'The address', 400, 10), tax_id: text(b.tax_id, 'The public tax number', 40), kind: text(b.kind, 'The kind of organization', 200, 3), registrations: text(b.registrations, 'The registrations', 1000), email: text(b.email, 'The contact email', 200, 5), policy_url: web(b.policy_url, 'The privacy policy address'),
        how_to_give: text(b.how_to_give, 'The donation instructions', 3000, 10), give_url: web(b.give_url, 'The donation address'), refunds: text(b.refunds, 'The refund policy', 2000, 10), leftover: text(b.leftover, 'The use of leftover money', 1000, 10), escrow_agent: text(b.escrow_agent, 'The escrow agent', 200, 2), escrow_license: text(b.escrow_license, 'The escrow agent\'s license', 300, 2), escrow_url: web(b.escrow_url, 'The escrow agent address'),
        fee_bps: int(b.fee_bps ?? 0, 'The award fee, in hundredths of a percent,', 0, MAX_FEE_BPS), fee_to: text(b.fee_to, 'Who receives the award fee', 200, b.fee_bps ? 2 : 0), fee_use: text(b.fee_use, 'What the award fee pays for', 1000, b.fee_bps ? 10 : 0), active: false };
      return transact(c, me, async () => { if (await one(c, `SELECT 1 AS x FROM rounds WHERE status IN ('open', 'decided')`)) fail(409, 'The sponsor cannot change while a round is running.');
        return { action: 'changed the sponsor', data: { name: v.name, escrow_agent: v.escrow_agent, award_fee_percent: v.fee_bps / 100 }, result: { ok: true }, stmts: [c.db.prepare(`INSERT OR REPLACE INTO meta (k, v) VALUES ('sponsor', ?)`).bind(JSON.stringify(v)), c.db.prepare(`DELETE FROM attestations`)] }; });
    }],
    ['POST', '/api/office/attest', async (c) => {
      const me = await officer(c), b = await c.body(), item = Object.hasOwn(CHECKS, b.item) ? b.item : fail(400, 'That check does not exist.'), note = text(b.note, 'The evidence', 1000, 15);
      return transact(c, me, async () => { const p = await program(c); if (!p.sponsor) fail(409, 'Enter the sponsor first.'); if (p.active) fail(409, 'The program is already active.');
        return { action: 'completed a legal check', data: { item, note }, result: { ok: true }, stmts: [c.db.prepare(`INSERT OR REPLACE INTO attestations (item, user_id, note, created) VALUES (?, ?, ?, ?)`).bind(item, me.id, note, now())] }; });
    }],
    ['POST', '/api/office/round', async (c) => {
      const me = await officer(c), b = await c.body(), cfg = roundInput(b), id = b.id == null ? null : int(b.id, 'The round', 1, 1e12);
      return transact(c, me, async () => { if (id) await roundRow(c, id, 'draft');
        return { action: id ? 'changed a draft round' : 'drafted a round', data: { ...(id ? { round: id } : {}), title: cfg.title }, result: async () => ({ id: id || await c.db.prepare(`SELECT MAX(id) AS id FROM rounds`).first('id') }), stmts: [id ? c.db.prepare(`UPDATE rounds SET config = ? WHERE id = ?`).bind(JSON.stringify(cfg), id) : c.db.prepare(`INSERT INTO rounds (config, created) VALUES (?, ?)`).bind(JSON.stringify(cfg), now())] }; });
    }],
    ['POST', '/api/office/seat', async (c) => {
      const me = await officer(c), b = await c.body(), id = int(b.round, 'The round', 1, 1e12), name = text(b.name, 'The name', 40, 2), why = b.on ? '' : text(b.reason, 'The reason', 500, 5);
      return transact(c, me, async () => { await roundRow(c, id, ...(b.on ? ['draft', 'open'] : ['draft', 'open'])); const u = await one(c, `SELECT id, name FROM users WHERE name_lc = ?`, name.toLowerCase()) || fail(404, 'No account has that name.');
        if (b.on && await one(c, `SELECT 1 AS x FROM officers WHERE user_id = ?1 UNION SELECT 1 FROM entries WHERE round_id = ?2 AND user_id = ?1 AND status != 'withdrawn'`, u.id, id)) fail(409, 'Officers and entrants cannot judge.');
        return { action: b.on ? 'invited a judge' : 'removed a judge', data: { round: id, user: u.id, ...(why ? { reason: why } : {}) }, result: { ok: true }, stmts: [b.on ? c.db.prepare(`INSERT INTO panel (round_id, user_id) VALUES (?, ?) ON CONFLICT (round_id, user_id) DO UPDATE SET status = 'invited' WHERE status != 'active'`).bind(id, u.id) : c.db.prepare(`UPDATE panel SET status = 'removed' WHERE round_id = ? AND user_id = ?`).bind(id, u.id)] }; });
    }],
    ['POST', '/api/office/entry', async (c) => {
      const me = await officer(c), b = await c.body(), id = int(b.id, 'The entry', 1, 1e12), why = text(b.reason, 'The reason', 1000, b.ok ? 0 : 10);
      return transact(c, me, async () => { const e = await one(c, `SELECT * FROM entries WHERE id = ?`, id) || fail(404, 'There is no such entry.'); await roundRow(c, e.round_id, 'open'); if (await one(c, `SELECT 1 AS x FROM panel_marks WHERE entry_id = ? AND status = 'final'`, id)) fail(409, 'Judges have already marked this entry.'); if (e.status === 'withdrawn') fail(409, 'This entry was withdrawn.');
        return { action: b.ok ? 'found an entry eligible' : 'found an entry ineligible', data: { round: e.round_id, entry: id }, result: { ok: true }, stmts: [c.db.prepare(`UPDATE entries SET status = ?, reason = ? WHERE id = ?`).bind(b.ok ? 'eligible' : 'ineligible', why || null, id)] }; });
    }],
    ['POST', '/api/office/gift', async (c) => { // money that the sponsor's bank or processor has confirmed
      const me = await officer(c), b = await c.body(), code = text(b.code, 'The donation code', 20, 5).toUpperCase(), ref = text(b.reference, 'The bank or processor reference', 200, 4), amount = cents(b.cents, 'The amount received');
      return transact(c, me, async () => { await needProgram(c); const g = await one(c, `SELECT * FROM gifts WHERE code = ?`, code) || fail(404, 'No donation has that code.'); if (g.status !== 'promised') fail(409, 'That donation is already recorded.');
        return { action: 'recorded a donation', data: { code, amount }, once: `ref:${ref.toLowerCase()}`, result: { ok: true }, stmts: [c.db.prepare(`UPDATE gifts SET status = 'received' WHERE id = ?`).bind(g.id), money(c, 'gift', amount, 0, 'Donation', ref, g.id, null)] }; });
    }],
    ['POST', '/api/office/propose', async (c) => { const me = await officer(c), b = await c.body(); return propose(c, me, String(b.kind), int(b.ref ?? 0, 'The item', 0, 1e12)); }],
    ['POST', '/api/office/approve', async (c) => { const me = await officer(c), b = await c.body(); return approve(c, me, int(b.id, 'The proposal', 1, 1e12), b.ok === true); }],
    ['POST', '/api/office/clear', async (c) => {
      const me = await officer(c), b = await c.body(), id = int(b.id, 'The grant', 1, 1e12), checks = Object.fromEntries(['tax_form', 'sanctions', 'relationship', 'identity'].map((k) => [k, text(b[k], 'Each check', 500, 5)]));
      return transact(c, me, async () => { const a = await awardRow(c, id); if (a.status !== 'accepted') fail(409, 'The recipient has not accepted yet, or was already cleared.');
        return { action: 'cleared a recipient', data: { grant: id }, result: { ok: true }, stmts: [c.db.prepare(`UPDATE awards SET status = 'cleared', checks = ? WHERE id = ?`).bind(JSON.stringify({ ...checks, by: me.name, at: today() }), id)] }; });
    }],
    ['POST', '/api/office/escrow', async (c) => {
      const me = await officer(c), b = await c.body(), id = int(b.id, 'The grant', 1, 1e12);
      if (b.step === 'open') return escrowOpen(c, me, id);
      if (b.step === 'sync') return escrowSync(c, me, id);
      const ref = text(b.reference, 'The agent\'s reference', 200, 4), a = await awardRow(c, id);
      // The steps below record another agent's written confirmation.
      if (b.step === 'manual') return transact(c, me, async () => { await clearToFund(c, await awardRow(c, id)); const p = await program(c); return { action: 'escrow opened', data: { grant: id, agent: p.sponsor.escrow_agent, reference: ref }, once: `escrow:${id}`, result: { ok: true }, stmts: [c.db.prepare(`UPDATE awards SET status = 'escrow', provider = ?, escrow_ref = ? WHERE id = ?`).bind(p.sponsor.escrow_agent, ref, id)] }; });
      if (b.step === 'returned') return transact(c, me, async () => { const x = await awardRow(c, id), left = (await one(c, `SELECT COALESCE(SUM(escrow), 0) AS n FROM ledger WHERE award_id = ?`, id)).n; if (!['escrow', 'funded'].includes(x.status)) fail(409, 'This grant has no open escrow.');
        const charged = (await one(c, `SELECT COALESCE(-SUM(pool), 0) AS n FROM ledger WHERE award_id = ? AND kind = 'award_fee'`, id)).n, back = Math.round(charged * left / x.cents); return { action: 'escrow returned', data: { grant: id, amount: left, reference: ref }, once: `returned:${id}`, result: { ok: true }, stmts: [c.db.prepare(`UPDATE awards SET status = 'returned' WHERE id = ?`).bind(id), ...(left ? [money(c, 'returned', left, -left, `Escrow for grant ${id} returned to the pool`, ref, null, id)] : []), ...(back ? [money(c, 'award_fee', back, 0, `Award fee given back for the unpaid part of grant ${id}`, ref, null, id)] : [])] }; });
      if (a.provider === 'escrow.com') fail(409, 'Use the update button. Escrow.com reports this itself.');
      if (b.step === 'funded') { if (a.status !== 'escrow') fail(409, 'Open the escrow first.'); return fund(c, me, a, ref, cents(b.fee ?? 0, 'The fee', 0)); }
      if (b.step === 'paid') { const m = await one(c, `SELECT * FROM milestones WHERE id = ? AND award_id = ?`, int(b.milestone, 'The milestone', 1, 1e12), id) || fail(404, 'There is no such milestone.'); if (m.status !== 'approved') fail(409, 'Two officers must approve this milestone first.'); return paid(c, me, m, ref); }
      fail(400, 'That step does not exist.');
    }],
    ['POST', '/api/office/evidence', async (c) => { const me = await officer(c), b = await c.body(), id = int(b.id, 'The milestone', 1, 1e12), note = text(b.note, 'The note', 1000, 10); return transact(c, me, async () => { const m = await one(c, `SELECT * FROM milestones WHERE id = ?`, id); if (!m || m.status !== 'submitted') fail(409, 'There is no evidence to return.'); return { action: 'returned milestone evidence', data: { grant: m.award_id, milestone: m.n }, result: { ok: true }, stmts: [c.db.prepare(`UPDATE milestones SET status = 'returned', note = ? WHERE id = ?`).bind(note, id)] }; }); }],
    ['POST', '/api/office/answer', async (c) => { const me = await officer(c), b = await c.body(), id = int(b.id, 'The challenge', 1, 1e12), answer = text(b.answer, 'The answer', 4000, 20); return transact(c, me, async () => { const x = await one(c, `SELECT * FROM challenges WHERE id = ? AND answer IS NULL`, id) || fail(409, 'That challenge already has an answer.'); return { action: 'answered a challenge', data: { round: x.round_id, challenge: id }, result: { ok: true }, stmts: [c.db.prepare(`UPDATE challenges SET answer = ? WHERE id = ?`).bind(answer, id)] }; }); }],
    ['POST', '/api/office/close', async (c) => { const me = await officer(c), id = int((await c.body()).id, 'The round', 1, 1e12); return transact(c, me, async () => { await roundRow(c, id, 'decided'); if (await one(c, `SELECT 1 AS x FROM awards WHERE round_id = ? AND status IN ('offered', 'accepted', 'cleared', 'escrow', 'funded')`, id)) fail(409, 'Some grants in this round are not finished.'); return { action: 'closed a round', data: { round: id }, result: { ok: true }, stmts: [c.db.prepare(`UPDATE rounds SET status = 'closed' WHERE id = ?`).bind(id)] }; }); }],
    ['GET', '/api/office/records', async (c) => { // recipient, amount, purpose, selection and relationship (the list in Rev. Rul. 56-304)
      await officer(c); const list = await rows(c, `SELECT a.*, u.name AS author, r.config, r.result, r.rules_hash, r.decided FROM awards a JOIN users u ON u.id = a.user_id JOIN rounds r ON r.id = a.round_id ORDER BY a.id`);
      return { records: await Promise.all(list.map(async (a) => { const k = JSON.parse(a.config), res = JSON.parse(a.result).find((x) => x.id === a.entry_id); return { grant: a.id, legal_name: a.legal_name, address: a.address, country: a.country, amount_usd: a.cents / 100, paid_usd: (await one(c, `SELECT COALESCE(-SUM(escrow), 0) AS n FROM ledger WHERE award_id = ? AND kind = 'paid'`, a.id)).n / 100, status: a.status, purpose: `${k.title}: ${k.purpose}`,
        selection: `Ranked ${res.rank} of ${JSON.parse(a.result).length} with ${res.score} of 100 by a judging panel under published rules ${a.rules_hash}, decided ${new Date(a.decided).toISOString().slice(0, 10)}`, relationship: a.relation, checks: a.checks && JSON.parse(a.checks), escrow_agent: a.provider, escrow_reference: a.escrow_ref }; })) };
    }],
  ];
}

// ---------------------------------------------------------------- ROUTES
const routes = [
  ['GET', '/api/state', async (c) => ({ today: today(), settings: await settings(c.db), counters: await counters(c.db), you: await visitorState(c) })],
  ['POST', '/api/board', (c) => count(c, 'boarded', true)],
  ['POST', '/api/shift', async (c) => { const b = await c.body(); if (!JOBS.includes(b.job)) fail(400, 'That job does not exist.'); return count(c, b.job, false); }],

  ['POST', '/api/register', async (c) => {
    const b = await c.body(), name = text(b.name, 'The name', 40, 2).replace(/\s+/g, ' '), agreed = b.agree === true || fail(400, 'Agree to the terms and the privacy policy first.'), email = text(b.email, 'The email address', 200) || null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'That email address is not complete.');
    if (/^deleted person/i.test(name)) fail(400, 'Choose another name.');
    if (await c.db.prepare(`SELECT 1 AS x FROM users WHERE name_lc = ?`).bind(name.toLowerCase()).first()) fail(409, 'That name is taken. Choose another.');
    await limit(c, 'register', 5, 86400);
    const key = newKey();
    const r = await c.db.prepare(`INSERT OR IGNORE INTO users (name, name_lc, key_hash, email, created) VALUES (?, ?, ?, ?, ?)`)
      .bind(name, name.toLowerCase(), await sha(key), email, now()).run();
    if (!r.meta.changes) fail(409, 'That name is taken. Choose another.');
    return { name, key };
  }],
  ['GET', '/api/me', async (c) => {
    const me = await user(c);
    const { results } = await c.db.prepare(`SELECT p.id, p.status, r.title, r.status AS rev_status, r.note, p.live_rev FROM plans p
      JOIN revisions r ON r.id = (SELECT MAX(id) FROM revisions WHERE plan_id = p.id) WHERE p.user_id = ? ORDER BY p.id DESC`).bind(me.id).all();
    const officer = !!(await c.db.prepare(`SELECT 1 AS x FROM officers WHERE user_id = ?`).bind(me.id).first());
    const panels = (await c.db.prepare(`SELECT p.round_id AS id, p.status, r.config FROM panel p JOIN rounds r ON r.id = p.round_id WHERE p.user_id = ? AND r.status IN ('draft', 'open')`).bind(me.id).all()).results
      .map((p) => ({ id: p.id, status: p.status, title: JSON.parse(p.config).title }));
    return { name: me.name, email: me.email, judge: !!me.is_judge, officer, panels, plans: results };
  }],

  ['GET', '/api/me/export', async (c) => {
    const me = await user(c), q = (sql) => c.db.prepare(sql).bind(me.id).all().then((r) => r.results);
    return { account: await c.db.prepare(`SELECT id, name, email, is_judge, created FROM users WHERE id = ?`).bind(me.id).first(), plans: await q(`SELECT * FROM plans WHERE user_id = ?`), versions: await q(`SELECT r.*, x.path FROM revisions r JOIN plans p ON p.id = r.plan_id LEFT JOIN paths x ON x.rev_id = r.id WHERE p.user_id = ?`),
      votes: await q(`SELECT plan_id FROM votes WHERE user_id = ?`), comparisons: await q(`SELECT lo, hi, winner, created FROM matches WHERE user_id = ?`), marks: await q(`SELECT * FROM marks WHERE user_id = ?`), bid: await q(`SELECT * FROM bids WHERE user_id = ?`), comments: await q(`SELECT * FROM comments WHERE user_id = ?`),
      grant_entries: await q(`SELECT * FROM entries WHERE user_id = ?`), judge_seats: await q(`SELECT * FROM panel WHERE user_id = ?`), panel_marks: await q(`SELECT * FROM panel_marks WHERE user_id = ?`), challenges: await q(`SELECT * FROM challenges WHERE user_id = ?`), grants: await q(`SELECT * FROM awards WHERE user_id = ?`), milestones: await q(`SELECT m.* FROM milestones m JOIN awards a ON a.id = m.award_id WHERE a.user_id = ?`),
      donations: me.email ? (await c.db.prepare(`SELECT code, cents, public_name, country, relation, status, created FROM gifts WHERE lower(email) = lower(?)`).bind(me.email).all()).results.length : 0 };
  }],
  ['POST', '/api/me/delete', async (c) => {
    const me = await user(c); if ((await c.body()).confirm !== me.name) fail(400, 'Type your public name exactly to confirm.');
    const busy = await c.db.prepare(`SELECT 1 AS x FROM entries e JOIN rounds r ON r.id = e.round_id WHERE e.user_id = ?1 AND r.status = 'open' AND e.status != 'withdrawn' UNION SELECT 1 FROM panel p JOIN rounds r ON r.id = p.round_id WHERE p.user_id = ?1 AND p.status = 'active' AND r.status = 'open'
      UNION SELECT 1 FROM awards WHERE user_id = ?1 AND status IN ('offered', 'accepted', 'cleared', 'escrow', 'funded') UNION SELECT 1 FROM officers WHERE user_id = ?1`).bind(me.id).first();
    if (busy) fail(409, 'You have an open entry, a judge seat, a grant or an officer role. Finish or give it up first, or ask the operator.');
    // Versions that were judged for a grant stay, because the grant records must show what was judged.
    const free = `(SELECT id FROM revisions WHERE plan_id IN (SELECT id FROM plans WHERE user_id = ?1) AND id NOT IN (SELECT e.rev_id FROM entries e JOIN rounds r ON r.id = e.round_id WHERE r.result IS NOT NULL))`, run = (q) => c.db.prepare(q).bind(me.id);
    await c.db.batch([run(`DELETE FROM paths WHERE rev_id IN ${free}`), run(`UPDATE revisions SET title = 'Deleted plan', summary = '', mods = '', risks = '', params = '{}', note = NULL WHERE id IN ${free}`), run(`UPDATE plans SET status = 'removed' WHERE user_id = ?1`), run(`DELETE FROM votes WHERE user_id = ?1`), run(`DELETE FROM marks WHERE user_id = ?1`), run(`DELETE FROM bids WHERE user_id = ?1`), run(`DELETE FROM open_pairs WHERE user_id = ?1`),
      run(`UPDATE comments SET body = '', status = 'removed' WHERE user_id = ?1`), run(`UPDATE users SET name = 'Deleted person ' || CAST(?1 AS INTEGER), name_lc = 'deleted person ' || CAST(?1 AS INTEGER), email = NULL, is_judge = 0 WHERE id = ?1`), c.db.prepare(`UPDATE users SET key_hash = ? WHERE id = ?`).bind(await sha(randomHex(32)), me.id)]);
    return { ok: true };
  }],

  ['GET', '/api/plans', async (c) => ({ plans: (await ranked(c.db)).map(({ user_id, judgeSum, ...p }) => ({ ...p, summary: p.summary.slice(0, 280) })) })],
  ['POST', '/api/plans', async (c) => {
    const me = await user(c); await needOpen(c);
    const b = await c.body(), f = revisionInput(b), path = storyPath(b.path), parent = b.parent == null ? null : int(b.parent, 'The parent plan', 1, 1e12);
    if (parent) await livePlan(c, parent);
    await limit(c, 'plan', 20, 86400);
    const id = await c.db.prepare(`INSERT INTO plans (user_id, parent_id, created) VALUES (?, ?, ?) RETURNING id`).bind(me.id, parent, now()).first('id');
    await c.db.batch(addRevision(c.db, id, f, path));
    return { id };
  }],
  ['GET', '/api/plans/:id', (c, id) => planDetail(c, id)],
  ['PUT', '/api/plans/:id', async (c, id) => {
    const me = await user(c); await needOpen(c);
    const p = await c.db.prepare(`SELECT id, status FROM plans WHERE id = ? AND user_id = ?`).bind(id, me.id).first();
    if (!p || p.status === 'removed') fail(404, 'You can edit only your own plans.');
    const b = await c.body(), f = revisionInput(b), path = storyPath(b.path);
    await limit(c, 'plan', 20, 86400);
    await c.db.batch([ // the newest edit replaces one that is still waiting
      c.db.prepare(`UPDATE revisions SET status = 'replaced' WHERE plan_id = ? AND status = 'pending'`).bind(id), ...addRevision(c.db, id, f, path)]);
    return { id };
  }],
  ['POST', '/api/plans/:id/vote', async (c, id) => {
    const me = await user(c); await needOpen(c);
    const p = await livePlan(c, id), { on } = await c.body();
    if (p.user_id === me.id) fail(403, 'You cannot vote for your own plan.');
    await limit(c, 'vote', 200, 86400);
    await c.db.prepare(on ? `INSERT OR IGNORE INTO votes (plan_id, user_id) VALUES (?, ?)` : `DELETE FROM votes WHERE plan_id = ? AND user_id = ?`).bind(id, me.id).run();
    return planDetail(c, id);
  }],
  ['POST', '/api/plans/:id/mark', async (c, id) => {
    const me = await user(c); await needOpen(c);
    if (!me.is_judge) fail(403, 'Only judges can mark plans.');
    const p = await livePlan(c, id), b = await c.body();
    if (p.user_id === me.id) fail(403, 'You cannot judge your own plan.');
    await c.db.prepare(`INSERT OR REPLACE INTO marks (plan_id, user_id, survival, engineering, living, cost) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(id, me.id, int(b.survival, 'Survival', 0, 10), int(b.engineering, 'Engineering', 0, 10), int(b.living, 'Living conditions', 0, 10), int(b.cost, 'Cost', 0, 10)).run();
    return planDetail(c, id);
  }],
  ['POST', '/api/plans/:id/comments', async (c, id) => {
    const me = await user(c); await livePlan(c, id);
    const body = text((await c.body()).body, 'The comment', 2000, 1);
    await limit(c, 'comment', 30, 3600);
    // People with something already approved post directly; first comments wait.
    const known = await c.db.prepare(`SELECT 1 AS x FROM plans WHERE user_id = ?1 AND status = 'live'
      UNION SELECT 1 FROM comments WHERE user_id = ?1 AND status = 'live' LIMIT 1`).bind(me.id).first();
    await c.db.prepare(`INSERT INTO comments (plan_id, user_id, body, status, created) VALUES (?, ?, ?, ?, ?)`).bind(id, me.id, body, known ? 'live' : 'pending', now()).run();
    return planDetail(c, id);
  }],

  ['GET', '/api/pair', async (c) => pair(c, await user(c))],
  ['POST', '/api/pair', async (c) => { const me = await user(c); await needOpen(c); return decide(c, me, (await c.body()).choice); }],

  ['GET', '/api/bids', bids],
  ['POST', '/api/bids', async (c) => {
    const me = await user(c); await needOpen(c);
    const b = await c.body(), price = int(b.price, 'The bid', 0, 1e12), passengers = int(b.passengers, 'Passengers', 1, 10000);
    const depart = day(b.depart, 'The departure date'), ret = day(b.ret, 'The return date');
    if (depart && ret && ret <= depart) fail(400, 'The return date must be after the departure date.');
    await c.db.prepare(`INSERT OR REPLACE INTO bids (user_id, price, passengers, depart, ret, updated) VALUES (?, ?, ?, ?, ?, ?)`).bind(me.id, price, passengers, depart, ret, now()).run();
    return bids(c);
  }],
  ['DELETE', '/api/bids', async (c) => { const me = await user(c); await c.db.prepare(`DELETE FROM bids WHERE user_id = ?`).bind(me.id).run(); return bids(c); }],

  ['GET', '/api/admin/queue', async (c) => {
    await admin(c);
    const q = (sql) => c.db.prepare(sql).all().then((r) => r.results);
    return {
      settings: await settings(c.db),
      revisions: (await q(`SELECT r.*, u.name AS author, u.email, p.live_rev FROM revisions r JOIN plans p ON p.id = r.plan_id JOIN users u ON u.id = p.user_id
        WHERE r.status = 'pending' AND p.status != 'removed' ORDER BY r.id LIMIT 100`)).map((r) => ({ ...r, params: JSON.parse(r.params) })),
      comments: await q(`SELECT k.*, u.name AS author FROM comments k JOIN users u ON u.id = k.user_id WHERE k.status = 'pending' ORDER BY k.id LIMIT 200`),
      recent: await q(`SELECT k.*, u.name AS author FROM comments k JOIN users u ON u.id = k.user_id WHERE k.status = 'live' ORDER BY k.id DESC LIMIT 20`),
      judges: (await q(`SELECT name FROM users WHERE is_judge = 1 ORDER BY name`)).map((u) => u.name),
      officers: (await q(`SELECT u.name FROM officers o JOIN users u ON u.id = o.user_id ORDER BY u.name`)).map((u) => u.name),
    };
  }],
  ['POST', '/api/admin/review', async (c) => {
    await admin(c);
    const b = await c.body(), id = int(b.id, 'The revision', 1, 1e12), note = text(b.note, 'The note', 1000) || null;
    const r = await c.db.prepare(`SELECT id, plan_id FROM revisions WHERE id = ? AND status = 'pending'`).bind(id).first() || fail(409, 'That revision is no longer waiting.');
    const set = c.db.prepare(`UPDATE revisions SET status = ?, note = ? WHERE id = ? AND status = 'pending'`).bind(b.ok ? 'live' : 'returned', note, id);
    await c.db.batch(b.ok ? [set, c.db.prepare(`UPDATE plans SET status = 'live', live_rev = ? WHERE id = ? AND status != 'removed'`).bind(id, r.plan_id)] : [set]);
    return { ok: true };
  }],
  ['POST', '/api/admin/comment', async (c) => {
    await admin(c); const b = await c.body();
    await c.db.prepare(`UPDATE comments SET status = ? WHERE id = ?`).bind(b.ok ? 'live' : 'removed', int(b.id, 'The comment', 1, 1e12)).run();
    return { ok: true };
  }],
  ['POST', '/api/admin/remove', async (c) => {
    await admin(c); const id = int((await c.body()).id, 'The plan', 1, 1e12);
    const r = await c.db.prepare(`UPDATE plans SET status = 'removed' WHERE id = ?`).bind(id).run();
    return r.meta.changes ? { ok: true } : fail(404, 'No plan has that number.');
  }],
  ['POST', '/api/admin/judge', async (c) => {
    await admin(c); const b = await c.body(), name = text(b.name, 'The name', 40, 2);
    const r = await c.db.prepare(`UPDATE users SET is_judge = ? WHERE name_lc = ?`).bind(b.on ? 1 : 0, name.toLowerCase()).run();
    return r.meta.changes ? { ok: true } : fail(404, 'No account has that name.');
  }],
  ['POST', '/api/admin/officer', async (c) => {
    await admin(c); const b = await c.body(), name = text(b.name, 'The name', 40, 2);
    const u = await c.db.prepare(`SELECT id, name FROM users WHERE name_lc = ?`).bind(name.toLowerCase()).first() || fail(404, 'No account has that name.');
    return transact(c, 'administrator', async () => ({ action: b.on ? 'officer added' : 'officer removed', data: { user: u.id },
      stmts: [c.db.prepare(b.on ? `INSERT OR IGNORE INTO officers (user_id, created) VALUES (?1, ${now()})` : `DELETE FROM officers WHERE user_id = ?1`).bind(u.id)], result: { ok: true } }));
  }],
  ['POST', '/api/admin/resetkey', async (c) => { // recovery for a person who lost a key
    await admin(c); const name = text((await c.body()).name, 'The name', 40, 2), key = newKey();
    const r = await c.db.prepare(`UPDATE users SET key_hash = ? WHERE name_lc = ?`).bind(await sha(key), name.toLowerCase()).run();
    return r.meta.changes ? { key } : fail(404, 'No account has that name.');
  }],
  ['POST', '/api/admin/settings', async (c) => {
    await admin(c); const b = await c.body(), w = b.weights || {};
    const v = { weights: { judges: int(w.judges, 'The judge weight', 0, 100), votes: int(w.votes, 'The vote weight', 0, 100), elo: int(w.elo, 'The comparison weight', 0, 100) },
      deadline: day(b.deadline, 'The deadline'), closed: !!b.closed, notice: text(b.notice, 'The notice', 500),
      operator: b.operator ? { name: text(b.operator.name, 'The operator', 200, 2), email: text(b.operator.email, 'The contact email', 200, 5), address: text(b.operator.address, 'The operator address', 400), law: text(b.operator.law, 'The governing law', 200) } : null };
    if (!(v.weights.judges + v.weights.votes + v.weights.elo)) fail(400, 'At least one weight must be more than 0.');
    await c.db.prepare(`INSERT OR REPLACE INTO meta (k, v) VALUES ('settings', ?)`).bind(JSON.stringify(v)).run();
    return { settings: await settings(c.db) };
  }],
  ...grantRoutes(),
].map(([method, path, run]) => ({ method, run, re: new RegExp('^' + path.replace(':id', '(\\d{1,12})') + '$') }));

async function api(req, env, url) {
  const hit = routes.filter((r) => r.re.test(url.pathname));
  if (!hit.length) return json({ error: 'No such address.' }, 404);
  const route = hit.find((r) => r.method === req.method);
  if (!route) return json({ error: 'That method is not allowed here.' }, 405);
  if (!env.DB) return json({ error: 'The database is not connected. Bind a D1 database as DB in the Pages settings, then redeploy.', setup: true }, 503);
  if (req.method !== 'GET') {
    const origin = req.headers.get('Origin');
    if (origin && origin !== url.origin) return json({ error: 'Requests from other sites are not accepted.' }, 403);
  }
  const headers = {};
  try {
    ready ||= init(env.DB);
    const c = { req, env, db: env.DB, ip: req.headers.get('CF-Connecting-IP') || 'local' };
    try { c.salt = await ready; } catch (e) { ready = null; throw e; }
    c.visitor = (/(?:^|;\s*)titan_visitor=([0-9a-f]{32})(?:;|$)/.exec(req.headers.get('Cookie') || '') || [])[1];
    if (!c.visitor) {
      c.visitor = randomHex(16);
      if (['/api/state', '/api/board', '/api/shift'].includes(url.pathname)) {
        headers['Set-Cookie'] = `titan_visitor=${c.visitor}; Path=/api; Max-Age=31536000; HttpOnly; SameSite=Lax${url.protocol === 'https:' ? '; Secure' : ''}`;
      }
    }
    c.body = async () => {
      const raw = await req.text();
      if (raw.length > 80000) fail(413, 'That is too long to save.');
      let v; try { v = JSON.parse(raw || '{}'); } catch { fail(400, 'The request was not valid JSON.'); }
      return v && typeof v === 'object' && !Array.isArray(v) ? v : fail(400, 'The request was not valid JSON.');
    };
    const m = route.re.exec(url.pathname);
    return json(await route.run(c, m[1] && Number(m[1])), 200, headers);
  } catch (e) {
    if (e instanceof Fail) return json({ error: e.message }, e.status, headers);
    console.error(e.stack || e);
    return json({ error: 'The server had a problem. Try again in a moment.' }, 500, headers);
  }
}

// ---------------------------------------------------------------- PDFs
// The documents stay in the GitHub repository. GitHub's raw address marks them as downloads, so this passes them on
// with the type that lets a browser show them. Only these names work.
const PDFS = new Set(['Armstrong2017', 'Benton2012', 'Carroll2010', 'ClarkeStation2001', 'Colonized_Interstellar_Vessel', 'Hall2016', 'Longman2013', 'Sorensen2005']);
const PDF_SOURCE = 'https://raw.githubusercontent.com/ColonizeTitan/contest/master/PDFs/';
async function pdf(req, url) {
  const name = (/^\/PDFs\/([A-Za-z0-9_]+)\.pdf$/.exec(url.pathname) || [])[1];
  if (!PDFS.has(name)) return new Response('There is no such document.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY } });
  if (!['GET', 'HEAD'].includes(req.method)) return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  const ask = new Headers({ 'Accept-Encoding': 'identity' }); // viewers read long files in parts
  for (const k of ['Range', 'If-Range', 'If-None-Match']) if (req.headers.get(k)) ask.set(k, req.headers.get(k));
  const from = await fetch(`${PDF_SOURCE}${name}.pdf`, { method: req.method, headers: ask, cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 86400, '400-599': 0 } } }).catch(() => null);
  if (!from || ![200, 206, 304, 416].includes(from.status)) return new Response('This document is not available now. Try again later.', { status: 502, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY } });
  const headers = new Headers({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${name}.pdf"`, 'Cache-Control': 'public, max-age=86400', 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff' });
  for (const k of ['Content-Length', 'Content-Range', 'ETag']) if (from.headers.get(k)) headers.set(k, from.headers.get(k));
  return new Response(from.body, { status: from.status, headers });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) return api(req, env, url);
    if (url.pathname.startsWith('/PDFs/')) return pdf(req, url);
    const res = await env.ASSETS.fetch(req);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(SECURITY)) out.headers.set(k, v);
    return out;
  },
};
