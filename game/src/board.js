// Leaderboard, driver names and ghosts. Two stores behind one interface: LOCAL (this device: localStorage for the list, IndexedDB for the ghosts, memory when
// both are blocked) and REMOTE (the game's own small server, see web/src/worker.js). A lap is always kept here first and sent when the server can be reached.
// Two lists of the same kind: the leaderboard, and board.help = laps with driving help (help 1 to 3) or softer tyre walls (walls 1 soft, 2 bumpers), which has the same functions.
// submit({ ..., help, walls }) finds the right one by itself.
import { decode, DEFAULT } from './avatar.js';
import { plan } from './track.js';

// '' = this device only. The web build talks to the address it was loaded from; the one-file build can be given an address here.
export const BOARD_URL = typeof __BOARD__ !== 'undefined' ? __BOARD__ : '';
const WEB = typeof __WEB__ !== 'undefined' && __WEB__, KEY = 'highlands-board-1', KEYH = 'highlands-board-help-1', TOP = 10, MAXN = 14;
export const cleanName = (s) => String(s ?? '').normalize('NFKC').replace(/[^\p{L}\p{N} '\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, MAXN), keyOf = (n) => cleanName(n).toLowerCase();
const uid = () => { try { return crypto.randomUUID(); } catch (e) { return 'lap-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12); } };
const aid = (r) => { const n = (x, m) => Math.max(0, Math.min(m, Math.round(+x) || 0)), help = n(r.help, 3), walls = n(r.walls, 2); return { help: help || walls ? help : 1, walls }; };      // what a lap was driven with, for the second list
const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };

// ------------------------------------------------------------------ ghost: 20 samples a second, 12 bytes each, about 12 kB a lap
const HEAD = 16, HZ = 20, CX = Math.round((Math.min(...plan.x) + Math.max(...plan.x)) / 2), CY = Math.round((Math.min(...plan.y) + Math.max(...plan.y)) / 2);
export function packGhost(R, T, look = '') { // R = LapRec (time in slot 0), F = slots of x, y, h, v, steer, thr, brk
  const n = Math.ceil(T * HZ) + 1, a = new Int16Array(HEAD + n * 6), F = R.F; a[0] = 0x4b48; a[1] = 1; a[2] = HZ; a[3] = n; const ms = Math.round(T * 1000); a[4] = ms % 10000; a[5] = Math.floor(ms / 10000); for (let i = 0; i < 20; i++) a[6 + (i >> 1)] |= (look.charCodeAt(i) || 0) << (i & 1 ? 8 : 0);
  let j = 0; for (let i = 0; i < n; i++) { const t = i / HZ; while (j < R.n - 2 && R.get(j + 1, 0) < t) j++; const b = j + 1, a_ = t > R.get(b, 0) ? Math.max(0, b - 5) : j, t0 = R.get(a_, 0), t1 = R.get(b, 0), u = t1 > t0 ? (t - t0) / (t1 - t0) : 0, f = (k) => { const p = R.get(a_, k); return p + (R.get(b, k) - p) * u; }; const o = HEAD + i * 6; let h = f(F.h); h = Math.atan2(Math.sin(h), Math.cos(h)); a[o] = Math.round((f(F.x) - CX) * 200); a[o + 1] = Math.round((f(F.y) - CY) * 200); a[o + 2] = Math.round(h * 10000); a[o + 3] = Math.round(f(F.steer) * 20000); a[o + 4] = Math.round(Math.max(0, Math.min(1, f(F.thr))) * 100) | Math.round(Math.max(0, Math.min(1, f(F.brk))) * 100) << 8; a[o + 5] = Math.round(f(F.v) * 1000); }
  return new Uint8Array(a.buffer);
}
export class GhostLap {
  constructor(u8) { const c = u8.slice(), a = this.a = new Int16Array(c.buffer, 0, c.length >> 1); if (a[0] !== 0x4b48 || a[1] !== 1 || a.length < HEAD + 12 || a.length < HEAD + a[3] * 6) throw new Error('not a ghost'); this.hz = a[2]; this.n = a[3]; this.T = (a[4] + a[5] * 10000) / 1000; let s = ''; for (let i = 0; i < 20; i++) { const c = (a[6 + (i >> 1)] >> (i & 1 ? 8 : 0)) & 255; if (c) s += String.fromCharCode(c); } this.look = s ? decode(s) : { ...DEFAULT }; const h = this.h = new Float64Array(this.n); for (let i = 0; i < this.n; i++) { h[i] = a[HEAD + i * 6 + 2] / 10000; if (i) { while (h[i] - h[i - 1] > Math.PI) h[i] -= 2 * Math.PI; while (h[i] - h[i - 1] < -Math.PI) h[i] += 2 * Math.PI; } } }
  g(i, k) { return this.a[HEAD + (i < 0 ? 0 : i >= this.n ? this.n - 1 : i) * 6 + k]; }
  // smooth between the samples: the curve through four neighbours (Catmull-Rom)
  at(t, q) {
    t = Math.max(0, Math.min(this.T, t)); const p = t * this.hz, i = Math.min(this.n - 2, Math.floor(p)), last = i === this.n - 2, u = p - i, c = (k, s) => { const b = this.g(i, k), d = this.g(i + 1, k), a = i ? this.g(i - 1, k) : 2 * b - d, e = last ? 2 * d - b : this.g(i + 2, k); return (b + .5 * u * (d - a + u * (2 * a - 5 * b + 4 * d - e + u * (3 * (b - d) + e - a)))) / s; }, l = (k, s) => (this.g(i, k) + (this.g(i + 1, k) - this.g(i, k)) * u) / s;
    q.x = CX + c(0, 200); q.y = CY + c(1, 200); const H = this.h, h0 = H[i], h1 = H[i + 1], hm = i ? H[i - 1] : 2 * h0 - h1, hp = last ? 2 * h1 - h0 : H[i + 2]; q.h = h0 + .5 * u * (h1 - hm + u * (2 * hm - 5 * h0 + 4 * h1 - hp + u * (3 * (h0 - h1) + hp - hm))); q.r = ((h1 - h0) * (1 - Math.abs(u - .5)) + (u < .5 ? h0 - hm : hp - h1) * Math.abs(u - .5)) * this.hz; q.v = q.vx = l(5, 1000); q.ax = (this.g(i + 1, 5) - this.g(i, 5)) / 1000 * this.hz; q.steer = c(3, 20000); const A = this.g(i, 4), B = this.g(i + 1, 4); q.thr = ((A & 255) + ((B & 255) - (A & 255)) * u) / 100; q.brk = ((A >> 8) + ((B >> 8) - (A >> 8)) * u) / 100; q.ay = q.v * q.r; return q;
  }
}

// ------------------------------------------------------------------ small key-value store for the ghosts
class Vault {
  constructor() { this.mem = new Map(); this.db = null; }
  open() { return this.p ??= new Promise((ok) => { try { const r = indexedDB.open('highlands-kart', 1); r.onupgradeneeded = () => r.result.createObjectStore('ghosts'); r.onsuccess = () => { this.db = r.result; ok(); }; r.onerror = r.onblocked = () => ok(); } catch (e) { ok(); } setTimeout(ok, 1500); }); }
  async set(k, u) { this.mem.set(k, u); await this.open(); if (this.db) try { this.db.transaction('ghosts', 'readwrite').objectStore('ghosts').put(u, k); } catch (e) { /* stays in memory */ } }
  async get(k) { if (this.mem.has(k)) return this.mem.get(k); await this.open(); if (!this.db) return null; return new Promise((ok) => { try { const r = this.db.transaction('ghosts').objectStore('ghosts').get(k); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); } catch (e) { ok(null); } }); }
  async wipe() { this.mem.clear(); await this.open(); if (this.db) try { this.db.transaction('ghosts', 'readwrite').objectStore('ghosts').clear(); } catch (e) { /* nothing to delete */ } }
}
export class Board {
  // main = the leaderboard, when this is the list of laps with help. That one keeps its laps under a name of its own: a page of version 0.8.1 on the same device would send them as laps without help.
  // can = the server has shown that it has this list; one from before has not, then the laps wait here
  constructor(o = {}, main = null) { this.main = main; this.can = !main; this.url = o.url ?? BOARD_URL; this.on_ = o.remote ?? (WEB || !!this.url); this.store = o.store || null; this.fetch = o.fetch || ((...a) => fetch(...a)); this.f = []; this.v = main ? main.v : new Vault(); this.d = main ? { list: [], queue: [], far: null } : { list: [], queue: [], name: '', names: [], far: null }; this.far = null; this.busy = false; this.state = this.on_ ? 'wait' : 'local'; this.help = main ? null : new Board(o, this); }
  init() { try { const s = this.store || localStorage; this.store = s; const q = JSON.parse(s.getItem(this.main ? KEYH : KEY) || 'null'); if (q && Array.isArray(q.list)) Object.assign(this.d, q); for (const k of ['list', 'queue', 'names']) this.d[k] = Array.isArray(this.d[k]) ? this.d[k].filter(Boolean) : []; } catch (e) { this.store = null; } this.far = this.d.far; if (this.main) return this; this.help.init(); if (this.on_) { this.refresh(); if (typeof addEventListener === 'function') addEventListener('online', () => this.refresh()); } return this; }
  save() { try { if (this.store) this.store.setItem(this.main ? KEYH : KEY, JSON.stringify(this.d)); } catch (e) { /* full or private: goes on in memory */ } }
  on(ev, fn) { (this.main || this).f.push(fn); return this; } tell() { for (const f of (this.main || this).f) f(); }
  get online() { return this.state === 'ok'; }
  // ---------------------------------------------------------------- names
  player() { return (this.main || this).d.name; } names() { return this.d.names.slice(0, 6); }
  setPlayer(n) { n = cleanName(n); if (!n) return ''; this.d.name = n; this.d.names = [n, ...this.d.names.filter(q => keyOf(q) !== keyOf(n))].slice(0, 8); this.save(); this.tell(); return n; }
  // ---------------------------------------------------------------- the list: one row per driver, best lap. The server's list plus laps that are not sent yet
  rows() { const m = new Map(); if (this.on_ && this.far) for (const r of this.far) m.set(keyOf(r.name), { ...r, src: 'far', farRank: r.rank }); for (const r of this.on_ && this.far ? this.d.queue : this.d.list) { const k = keyOf(r.name), o = m.get(k); if (!o || r.ms < o.ms) m.set(k, this.here(r)); }
    if (this.on_ && this.far && this.far.length >= TOP) for (const r of this.d.list) { const k = keyOf(r.name); if (!m.has(k) && r.ms >= this.far[TOP - 1].ms) m.set(k, this.here(r)); }      // slower than the ten that the server sends: the own lap from this device
    return [...m.values()].sort((a, b) => a.ms - b.ms || a.when - b.when).map((r, i) => ({ ...r, rank: i + 1 })); }
  here(r) { return { name: r.name, ms: r.ms, when: r.when, device: r.device, ghost: true, src: 'here', ...(this.main ? aid(r) : {}) }; }
  top10() { return this.rows().slice(0, TOP); }
  mine(name = this.player()) { return this.rows().find(r => keyOf(r.name) === keyOf(name)) || null; }
  // what a lap of ms by name would be right now, without storing it
  place(ms, name = this.player()) { const r = this.rows(), k = keyOf(name), own = r.find(q => keyOf(q.name) === k), better = !own || ms < own.ms, rank = r.filter(q => keyOf(q.name) !== k && q.ms <= ms).length + 1; return { rank, isBest: better, isTop10: better && rank <= TOP, isRecord: better && rank === 1 }; }
  submit({ name = this.player(), ms, splits = null, ghost = null, device = '', when = Date.now(), help = 0, walls = 0 }) {
    if ((help > 0 || walls > 0) && this.help) return this.help.submit({ name, ms, splits, ghost, device, when, help, walls }); name = cleanName(name) || 'Driver'; ms = Math.round(ms); const k = keyOf(name), res = this.place(ms, name), id = uid(); if (!res.isBest) return res; const row = { id, name, ms, splits, device, when, ...(this.main ? aid({ help, walls }) : {}) }, own = this.d.list.findIndex(q => keyOf(q.name) === k); if (own < 0 || ms < this.d.list[own].ms) { if (own >= 0) this.d.list.splice(own, 1); this.d.list.push(row); this.d.list.sort((a, b) => a.ms - b.ms); this.d.list.length = Math.min(this.d.list.length, 60); if (ghost) this.v.set(this.gk(k), ghost); }
    if (this.on_) { this.d.queue = this.d.queue.filter(q => keyOf(q.name) !== k || q.ms < ms); this.d.queue.push(row); if (ghost) this.v.set('q:' + id, ghost); if (this.can) this.flush(); else this.main.refresh(); } this.save(); this.tell(); return res;
  }
  // ---------------------------------------------------------------- server
  async call(path, o = {}) { const c = new AbortController(), t = setTimeout(() => c.abort(), 9000); try { return await this.fetch(this.url + path, { ...o, signal: c.signal }); } finally { clearTimeout(t); } }
  async refresh() { if (this.main) return this.main.refresh(); if (!this.on_) return; const H = this.help; await this.flush(); try { const r = await this.call('/api/board'); if (!r.ok) throw new Error(r.status); const q = await r.json(); this.take(q.top); this.state = 'ok'; H.can = Array.isArray(q.help); H.take(q.help); H.state = H.can ? 'ok' : 'off'; } catch (e) { this.state = H.state = 'off'; } this.tell(); await H.flush(); }
  take(top) { if (!Array.isArray(top)) return; this.far = this.d.far = top.filter(r => r && r.ms > 0).map(r => ({ name: cleanName(r.name) || 'Driver', ms: +r.ms, when: +r.when || 0, device: String(r.device || ''), ghost: !!r.ghost, ...(this.main ? aid(r) : {}) })).sort((a, b) => a.ms - b.ms).map((r, i) => ({ ...r, rank: i + 1 })); this.save(); }
  async flush() {
    if (!this.on_ || !this.can || this.busy || !this.d.queue.length) return; this.busy = true; try { while (this.d.queue.length) { const q = this.d.queue[0], g = await this.v.get('q:' + q.id), r = await this.call(this.main ? '/api/lap/help' : '/api/lap', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: q.id, name: q.name, ms: q.ms, splits: q.splits, device: q.device, help: q.help, walls: q.walls, ghost: g ? b64(g) : undefined }) }); if (r.status >= 500) throw new Error(r.status); if (this.main && r.status === 404) { this.can = false; throw new Error(404); } const a = await r.json().catch(() => ({})); this.d.queue = this.d.queue.filter(p => p.id !== q.id); if (r.ok) { this.take(this.main ? a.help : a.top); this.state = 'ok'; } this.save(); this.tell(); } } catch (e) { this.state = 'off'; } this.busy = false;
  }
  gk(k) { return (this.main ? 'h:' : 'g:') + k; }
  // ghost of the driver at a place of the list shown on screen
  async ghost(rank = 1) {
    const r = this.rows()[rank - 1]; if (!r) return null; let u = await this.v.get(this.gk(keyOf(r.name))); const fits = (g) => { try { const q = new GhostLap(g); return Math.abs(q.T * 1000 - r.ms) < 2 ? q : null; } catch (e) { return null; } }; let q = u && fits(u); if (!q && r.src === 'far' && r.ghost) { try { const a = await this.call('/api/ghost?rank=' + r.farRank + (this.main ? '&help=1' : '')); if (a.ok) { u = new Uint8Array(await a.arrayBuffer()); q = fits(u); if (q) this.v.set(this.gk(keyOf(r.name)), u); } } catch (e) { /* offline */ } } return q ? { name: r.name, ms: r.ms, lap: q } : null;
  }
  wipe() { this.d.list = []; this.d.queue = []; this.save(); if (this.main) return; this.help.wipe(); this.v.wipe(); this.tell(); }
}
