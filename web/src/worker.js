// Leaderboard for the kart game. One row per driver (best lap), plus the ghost of that lap. Races over the network: lobby.js. Everything else is static files.
import { Lobby, lobby } from './lobby.js';
export { Lobby };
const LAP_MIN = 47000, LAP_MAX = 180000, TOP = 10, GHOST_MAX = 60000;          // ms, ms, places, bytes
const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*', ...extra } });
const cleanName = s => String(s ?? '').normalize('NFKC').replace(/[^\p{L}\p{N} '\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14);
let ready = null;
const setup = db => ready ??= db.batch([
  db.prepare('CREATE TABLE IF NOT EXISTS best (key TEXT PRIMARY KEY, name TEXT NOT NULL, ms INTEGER NOT NULL, splits TEXT, device TEXT, at INTEGER NOT NULL, ghost BLOB)'),
  db.prepare('CREATE INDEX IF NOT EXISTS best_ms ON best(ms)'),
  db.prepare('CREATE TABLE IF NOT EXISTS laps (id TEXT PRIMARY KEY, key TEXT NOT NULL, ms INTEGER NOT NULL, device TEXT, at INTEGER NOT NULL)'),
]).catch(e => { ready = null; throw e; });
const board = async db => {
  const { results } = await db.prepare('SELECT name, ms, splits, device, at, ghost IS NOT NULL AS g FROM best ORDER BY ms, at LIMIT ?').bind(TOP).all();
  return results.map((r, i) => ({ rank: i + 1, name: r.name, ms: r.ms, splits: r.splits ? JSON.parse(r.splits) : null, device: r.device, when: r.at, ghost: !!r.g }));
};
const b64in = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function submit(req, db) {
  if (+req.headers.get('content-length') > 200000) return json({ error: 'too big' }, 413);
  let q; try { q = await req.json(); } catch { return json({ error: 'not JSON' }, 400); }
  const name = cleanName(q.name), key = name.toLowerCase(), ms = Math.round(+q.ms), id = String(q.id ?? '').slice(0, 40), device = String(q.device ?? '').replace(/[^\w .\-]/g, '').slice(0, 16);
  if (!name) return json({ error: 'name missing' }, 400);
  if (!(ms >= LAP_MIN && ms <= LAP_MAX)) return json({ error: 'time not possible' }, 400);
  if (!/^[\w\-]{8,40}$/.test(id)) return json({ error: 'id missing' }, 400);
  const splits = Array.isArray(q.splits) && q.splits.length <= 8 && q.splits.every(x => Number.isFinite(x) && x > 0) ? q.splits.map(Math.round) : null;
  if (splits && Math.abs(splits.reduce((a, b) => a + b, 0) - ms) > 20) return json({ error: 'splits do not add up' }, 400);
  let ghost = null;
  if (typeof q.ghost === 'string' && q.ghost.length < GHOST_MAX * 1.4) { try { ghost = b64in(q.ghost); } catch { return json({ error: 'ghost unreadable' }, 400); } if (ghost.length > GHOST_MAX) ghost = null; }
  const at = Date.now();
  const seen = await db.prepare('INSERT OR IGNORE INTO laps (id, key, ms, device, at) VALUES (?, ?, ?, ?, ?)').bind(id, key, ms, device, at).run();      // the same lap sent twice counts once
  if (seen.meta.changes) await db.prepare('INSERT INTO best (key, name, ms, splits, device, at, ghost) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT(key) DO UPDATE SET name = ?2, ms = ?3, splits = ?4, device = ?5, at = ?6, ghost = ?7 WHERE ?3 < best.ms')
    .bind(key, name, ms, splits && JSON.stringify(splits), device, at, ghost).run();
  const mine = await db.prepare('SELECT ms FROM best WHERE key = ?').bind(key).first();
  const rank = mine ? (await db.prepare('SELECT COUNT(*) AS n FROM best WHERE ms < ?').bind(mine.ms).first()).n + 1 : null;
  return json({ ok: true, rank, isTop10: rank !== null && rank <= TOP, isBest: mine?.ms === ms, isRecord: rank === 1 && mine.ms === ms, top: await board(db) });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (req.method === 'OPTIONS') return new Response(null, { headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } });
    try {
      if (url.pathname.startsWith('/api/lobby')) return await lobby(req, env, url);
      if (!env.DB) return json({ error: 'no database connected' }, 503);
      await setup(env.DB);
      if (url.pathname === '/api/board' && req.method === 'GET') return json({ top: await board(env.DB), now: Date.now() });
      if (url.pathname === '/api/lap' && req.method === 'POST') return await submit(req, env.DB);
      if (url.pathname === '/api/ghost' && req.method === 'GET') {
        const n = Math.min(TOP, Math.max(1, parseInt(url.searchParams.get('rank') ?? '1', 10) || 1));
        const r = await env.DB.prepare('SELECT name, ms, at, ghost FROM best ORDER BY ms, at LIMIT 1 OFFSET ?').bind(n - 1).first();
        if (!r?.ghost) return json({ error: 'no ghost' }, 404);
        return new Response(new Uint8Array(r.ghost), { headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'x-name, x-ms, x-when', 'x-name': encodeURIComponent(r.name), 'x-ms': String(r.ms), 'x-when': String(r.at) } });
      }
      return json({ error: 'unknown address' }, 404);
    } catch (e) { console.error(e); return json({ error: 'server error' }, 500); }
  },
};
