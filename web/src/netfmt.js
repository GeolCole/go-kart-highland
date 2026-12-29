// Racing over the network: message format and the rules of the lobby. No imports, no DOM, no timers, so the same file runs in the game (game/src/netfmt.js), in the
// Cloudflare Worker (web/src/netfmt.js is an exact copy, checked by web/test/copy.mjs) and in the tests.
export const PROTO = 1, MAX = 12, STEPS = 960, HZ = 15;             // protocol number (both sides must have the same); karts in a race; physics steps a second; own state this often a second
export const RULES = {                                              // milliseconds
  count: 120e3, soon: 10e3, now: 5e3,                               // countdown from the first "ready"; when all are ready; when the host says "now"
  lead: 4500, quali: 120e3, wait: 7e3, grid: 9e3,                   // before qualifying begins; its longest duration; how long computer drivers may still finish; the list of times is shown
  lap: 95e3, flag: 75e3, tail: 6e3, result: 25e3,                   // longest race = laps x this; after the winner; computer drivers after the last person; the result is shown
  keep: 15e3, silent: 1300, leave: 4e3, hello: 10e3,                // a place is kept this long; no state from a driver: absent; a kart whose driver left stays this long; time to say who you are
};
export const SET0 = { laps: 3, fill: 8, level: 'mixed', nohelp: false }, LEVELS = ['mixed', 'novice', 'club', 'elite'];
export const CLOSE = { twice: 4001, full: 4002, version: 4003, silent: 4004, rude: 4005, left: 4006 };             // after 4001, 4002, 4003 and 4006 the game does not come back by itself
export const BOX = [-75, 85, -92, 88];                              // m, everything a kart can reach
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, whole = (x, a, b, d) => { x = Math.round(+x); return Number.isFinite(x) ? clamp(x, a, b) : d; };

// ================================================================ text
export const cleanName = (s) => String(s ?? '').normalize('NFKC').replace(/[^\p{L}\p{N} '\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14).trim();     // the leaderboard's filter
export const cleanLook = (s) => typeof s === 'string' && /^1[0-9a-z]{15,23}$/.test(s) ? s : '';                    // avatar.js encode()
// The kart everybody has who has not chosen one: orange, number 48. In a room only one can look like that, the others get a colour and a number of their own (avatar.js: number, colour, second colour). STOCK = the end of encode(DEFAULT)
export const LOOK0 = '105113c0110021480001', STOCK = LOOK0.slice(14), KARTS = [STOCK, ...['070901', '230401', '110601', '051101', '270201', '311001', '640801', '160501', '030104', '920701', '880301'].map(t => t.slice(0, 2) + (+t.slice(2, 4)).toString(36).padStart(2, '0') + t.slice(4))];
export const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';                      // no I, no O
export const cleanCode = (s) => { const t = String(s ?? '').trim().toUpperCase(); return t.length === 4 && [...t].every(c => ABC.includes(c)) ? t : ''; };
export const newCode = (rnd = Math.random) => { let s = ''; for (let i = 0; i < 4; i++) s += ABC[Math.floor(rnd() * 24) % 24]; return s; };

// ================================================================ numbers: binary, little endian
// state   [1][count][race u16][step u32] then per kart 23 bytes. Own kart alone: 31 bytes. `step` = physics steps since the start of the session, so the time is exact
// time    [2][my clock f64]  answer  [2][my clock f64][server clock f64]
// hit     [3][from][to][closing speed .1 m/s][race u16][step u32][length u16][push on `to`: dvx dvy mm/s, turn mrad/s, i16 each][place on `to` and on `from`, cm, 4 x i8]
export const T_STATE = 1, T_TIME = 2, T_HIT = 3, HEAD = 8, REC = 23, HIT = 22;
const TURN = 65536 / (2 * Math.PI), i16 = (x) => { x = Math.round(x); return x > 32767 ? 32767 : x < -32768 ? -32768 : x === x ? x : 0; }, u8 = (x) => { x = Math.round(x); return x > 255 ? 255 : x > 0 ? x : 0; };
// ghost = my own kart cannot be touched yet (back again, but another one stands in the same place)
export const F = { done: 1, rev: 2, marshal: 4, absent: 8, cheer: 16, help: 5, walls: 7, ghost: 1024, menu: 512 };         // help, walls = the places of two bits each: driving help (0 to 3) and softer tyre walls (0 to 2) in use; menu = his menu is open
export function head(v, count, race, step) { v.setUint8(0, T_STATE); v.setUint8(1, count); v.setUint16(2, race, true); v.setUint32(4, step, true); }
// z = x y heading u v yaw-rate wheel throttle brake (as in the physics), S = distance since the start line, c = what hands and feet want
export function put(v, o, i, z, S, c, lock, f) {
  v.setUint8(o, i | (f & 15) << 4); v.setUint8(o + 1, f >> 4); v.setUint16(o + 2, clamp(Math.round((S + 600) * 9), 0, 65535), true); v.setInt16(o + 4, i16(z[0] * 250), true); v.setInt16(o + 6, i16(z[1] * 250), true); v.setUint16(o + 8, Math.round(z[2] * TURN) & 65535, true);
  v.setInt16(o + 10, i16(z[3] * 1000), true); v.setInt16(o + 12, i16(z[4] * 1000), true); v.setInt16(o + 14, i16(z[5] * 1000), true); v.setInt16(o + 16, i16(z[6] * 1e4), true); v.setInt8(o + 18, clamp(Math.round(c.steer * 230), -127, 127)); v.setUint8(o + 19, u8(c.thr * 255)); v.setUint8(o + 20, u8(c.brk * 255)); v.setUint8(o + 21, u8(z[7] * 15) | u8(z[8] * 15) << 4); v.setUint8(o + 22, u8(lock * 255));
}
export const slotOf = (v, o) => v.getUint8(o) & 15, wayOf = (v, o) => v.getUint16(o + 2, true) / 9 - 600;
export function get(v, o, r = {}) {
  const a = v.getUint8(o); r.i = a & 15; r.f = a >> 4 | v.getUint8(o + 1) << 4; r.S = v.getUint16(o + 2, true) / 9 - 600; r.x = v.getInt16(o + 4, true) / 250; r.y = v.getInt16(o + 6, true) / 250; r.h = v.getUint16(o + 8, true) / TURN; r.u = v.getInt16(o + 10, true) / 1000; r.v = v.getInt16(o + 12, true) / 1000; r.r = v.getInt16(o + 14, true) / 1000; r.st = v.getInt16(o + 16, true) / 1e4;
  r.cs = v.getInt8(o + 18) / 230; r.ct = v.getUint8(o + 19) / 255; r.cb = v.getUint8(o + 20) / 255; const p = v.getUint8(o + 21); r.at = (p & 15) / 15; r.ab = (p >> 4) / 15; r.lock = v.getUint8(o + 22) / 255; return r;
}
export const inBox = (v, o) => { const x = v.getInt16(o + 4, true) / 250, y = v.getInt16(o + 6, true) / 250; return x > BOX[0] && x < BOX[1] && y > BOX[2] && y < BOX[3] && Math.abs(v.getInt16(o + 10, true)) < 25000 && Math.abs(v.getInt16(o + 12, true)) < 20000; };
export function putHit(h) { const b = new ArrayBuffer(HIT), v = new DataView(b), c = (x) => clamp(Math.round(x * 100), -127, 127); v.setUint8(0, T_HIT); v.setUint8(1, h.i); v.setUint8(2, h.j); v.setUint8(3, u8(h.v * 10)); v.setUint16(4, h.race, true); v.setUint32(6, h.n, true); v.setUint16(10, clamp(Math.round(h.len), 0, 65535), true); v.setInt16(12, i16(h.x * 1000), true); v.setInt16(14, i16(h.y * 1000), true); v.setInt16(16, i16(h.w * 1000), true); v.setInt8(18, c(h.bx)); v.setInt8(19, c(h.by)); v.setInt8(20, c(h.ax)); v.setInt8(21, c(h.ay)); return b; }
export const getHit = (v) => ({ i: v.getUint8(1), j: v.getUint8(2), v: v.getUint8(3) / 10, race: v.getUint16(4, true), n: v.getUint32(6, true), len: v.getUint16(10, true), x: v.getInt16(12, true) / 1000, y: v.getInt16(14, true) / 1000, w: v.getInt16(16, true) / 1000, bx: v.getInt8(18) / 100, by: v.getInt8(19) / 100, ax: v.getInt8(20) / 100, ay: v.getInt8(21) / 100 });
export function askTime(c) { const b = new ArrayBuffer(9), v = new DataView(b); v.setUint8(0, T_TIME); v.setFloat64(1, c, true); return b; }
const view = (d) => d instanceof ArrayBuffer ? new DataView(d) : new DataView(d.buffer, d.byteOffset, d.byteLength);
export { view as viewOf };

// ================================================================ the room: who is there, who is ready, what happens when
// Whoever runs it gives `io`: now() ms, send(link, data), close(link, code, why), alarm(at | 0), save(state | null), tag(link, p), rnd(). `link` = one connection, any object.
// Everything in `s` is plain data and survives a restart of the server. Times are server time in ms.
// phases: lobby -> count (t1 = end) -> quali (t0 = start, t1 = latest end) -> grid (t1 = start of the race) -> race (t0, t1) -> result (t1 = end) -> lobby
const wear = (q) => q.dye ? (q.look || LOOK0).slice(0, 14) + q.dye : q.look, kart = (q) => (wear(q) || LOOK0).slice(14), stock = (q) => (q.look || LOOK0).slice(14) === STOCK;       // the look the others see, its number and colours, has not chosen a kart
export class Room {
  constructor(io, old) {
    this.io = io; this.link = new Map(); this.by = new Map(); this.seen = new Map(); this.S = new Float64Array(MAX); this.al = -1; this.n = { in: 0, state: 0, out: 0, bad: 0 }; this.tw = 0; this.tb = 0;
    this.s = old && old.v === PROTO ? old : { v: PROTO, code: io.code || '', ph: 'lobby', t0: 0, t1: 0, soon: 0, hurry: 0, set: { ...SET0 }, ppl: [], np: 0, nr: 0, ses: null, last: null };
  }
  // ---------------------------------------------------------------- connections
  add(l, at) { const k = { p: 0, tok: 90, txt: 30, t: this.io.now(), bad: 0, at }; this.link.set(l, k); return k; }                 // at: since when the connection is open
  open(l) { this.add(l, this.io.now()); this.plan(); }
  again(l, p, at) { const k = this.add(l, at || this.io.now()); if (!this.who(p)) return; k.p = p; this.by.set(p, l); }                     // after the server slept: the same connections. Then wake()
  wake() { const now = this.io.now(); for (const q of this.s.ppl) { if (!this.by.has(q.p) && q.on) this.off(q, now); this.seen.set(q.p, now); } if (this.s.ppl.length) this.tick(); else this.plan(); }     // after a restart: whoever is not connected has 15 s to come back
  who(p) { return this.s.ppl.find(q => q.p === p); }
  get now() { return this.io.now(); }
  busy() { return !!this.s.ses && this.s.ph !== 'lobby' && this.s.ph !== 'count'; }                                              // karts are on the track (after the race as well, until everybody is back in the lobby)
  host() { const P = this.s.ppl, q = P.find(q => q.on && !q.abs) || P.find(q => q.on); return q ? q.p : 0; }                     // P is in order of arrival: longest connected first
  sim() { if (!this.busy()) return 0; const q = this.s.ppl.find(q => q.slot >= 0 && q.on && !q.abs && !this.s.ses.out[q.slot]); return q ? q.p : 0; }     // the driver whose computer also moves the computer drivers
  owner(i) { const s = this.s.ses; if (!s || i >= s.count || s.out[i]) return 0; const k = s.karts[i]; if (k) { const q = this.who(k.p); if (q && q.slot === i && q.on && !q.abs) return q.p; } return this.sim(); }

  text(l, o) { this.n.out++; this.io.send(l, JSON.stringify(o)); }
  all(o, but) { const t = JSON.stringify(o); for (const [p, l] of this.by) if (p !== but) { this.n.out++; this.io.send(l, t); } }
  // no number and no colour twice: whoever has not chosen a kart gets a free one and keeps it, he only makes room for somebody who has chosen. Nobody changes while he is driving. (dye: null = none given yet, '' = the orange 48)
  dye() { const P = this.s.ppl, has = (L, t, a) => L.some(x => kart(x).slice(a, a + 2) === t.slice(a, a + 2)), free = (L, t) => !has(L, t, 0) && !has(L, t, 2); for (const q of P) if (!stock(q)) q.dye = null; for (const q of P) { if (!stock(q) || q.slot >= 0) continue; const O = P.filter(x => x !== q), neu = q.dye == null; if (free(neu ? O : O.filter(x => !stock(x)), kart(q))) { q.dye = q.dye || ''; continue; } const c = KARTS.find(t => free(O, t)) || KARTS.find(t => !has(O, t, 2)) || STOCK; let n = c.slice(0, 2); for (let a = 12; has(O, n, 0) && a < 99; a++) n = String(a); q.dye = n + c.slice(2) === STOCK ? '' : n + c.slice(2); } }
  view() { const s = this.s; return { k: 'room', now: this.now, code: s.code, ph: s.ph, t0: s.t0, t1: s.t1, set: s.set, host: this.host(), sim: this.sim(), ppl: s.ppl.map(q => ({ p: q.p, name: q.name, look: wear(q), ready: q.ready, ...(q.auto ? { auto: 1 } : {}), on: q.on, abs: q.abs, slot: q.slot, best: q.best, help: q.help || 0, walls: q.walls || 0 })), ses: s.ses, last: s.last }; }
  push() { this.all(this.view()); this.io.save(this.s.ppl.length ? this.s : null); this.plan(); }
  // the next moment something happens without anybody sending a message
  plan() { const s = this.s; let at = Infinity; if (s.ph !== 'lobby') at = s.t1; if (s.ses && s.ses.te && s.ph !== 'result') at = Math.min(at, s.ses.te); for (const q of s.ppl) if (q.abs && q.gone) at = Math.min(at, q.gone + q.keep); for (const [, k] of this.link) if (!k.p) at = Math.min(at, k.at + RULES.hello); if (at === Infinity) at = 0; if (at) at = Math.max(Math.ceil(at), this.now + 5); if (at !== this.al) { this.al = at; this.io.alarm(at); } }

  // ---------------------------------------------------------------- messages
  msg(l, d) {
    const k = this.link.get(l), now = this.now; if (!k) return; this.n.in++;
    k.tok = Math.min(90, k.tok + (now - k.t) * .045); k.txt = Math.min(30, k.txt + (now - k.t) * .004); k.t = now; if (k.tok < 1 || typeof d === 'string' && k.txt < 1) { this.n.bad++; if (++k.bad > 600) this.io.close(l, CLOSE.rude, 'too many messages'); return; } k.tok--;                // 45 a second, 90 at once; texts 4 a second, 30 at once
    const x = k.p && this.who(k.p); if (x && x.abs && x.gone && x.on && !x.hid && !x.left && now > x.gone) x.gone = now;         // his computer cannot keep up, but it is still talking to us: his place is not given away
    if (typeof d !== 'string') { const v = view(d); if (v.byteLength < 9) return; const t = v.getUint8(0); if (t === T_TIME && v.byteLength === 9) { const b = new ArrayBuffer(17), w = new DataView(b); w.setUint8(0, T_TIME); w.setFloat64(1, v.getFloat64(1, true), true); w.setFloat64(9, now, true); this.n.out++; this.io.send(l, b); } else if (t === T_STATE && k.p) this.state(k.p, v, d, now); else if (t === T_HIT && k.p) this.hit(k.p, v, d); if (now >= this.tw) { this.tw = now + 250; this.watch(now); } return; }
    if (d === 'ping') { this.n.out++; return this.io.send(l, 'pong'); } k.txt--; if (d.length > 1200) { this.n.bad++; return; } let m; try { m = JSON.parse(d); } catch { this.n.bad++; return; } if (!m || typeof m !== 'object') return; if (m.k === 'join') return this.join(l, k, m, now); const q = this.who(k.p); if (!q) return;
    const s = this.s; if (m.k === 'ready') { if (s.ph === 'result' && m.on) this.lobby(); const run = this.busy() && q.slot >= 0 && !s.ses.out[q.slot]; if (q.ready === !!m.on && !q.auto || run && !(s.ph === 'race' && s.ses.fin[q.slot])) return; q.ready = !!m.on; q.auto = false; if (run) { if (!q.abs) this.off(q, now, true); q.keep = RULES.leave; } this.count(now); this.push(); }          // during a race: for the next one. Whoever has finished and says so is back in the lobby, his computer moves no karts any more
    else if (m.k === 'set') { if (q.p !== this.host() || this.busy() && s.ph !== 'result') return; s.set = { laps: whole(m.laps, 1, 10, s.set.laps), fill: whole(m.fill, 0, MAX, s.set.fill), level: LEVELS.includes(m.level) ? m.level : s.set.level, nohelp: typeof m.nohelp === 'boolean' ? m.nohelp : !!s.set.nohelp }; this.push(); }
    else if (m.k === 'go') { if (q.p === this.host() && q.ready && s.ph === 'count') { s.t1 = s.soon = Math.min(s.t1, now + RULES.now); s.hurry = 1; this.push(); } }
    else if (m.k === 'look') { if (m.name !== undefined) q.name = this.unique(cleanName(m.name) || q.name, q); q.look = cleanLook(m.look) || q.look; this.dye(); q.help = whole(m.help, 0, 3, q.help); q.walls = whole(m.walls, 0, 2, q.walls); this.push(); }
    else if (m.k === 'away') { q.hid = true; if (!q.abs) { this.off(q, now, true); this.count(now); this.push(); } }
    else if (m.k === 'here') { q.hid = false; if (q.abs) { q.abs = false; q.gone = 0; this.seen.set(q.p, now + 400); this.count(now); this.push(); } }
    else if (m.k === 'lap') this.lap(q, m, now);
    else if (m.k === 'leave') { this.leave(q, now); this.io.close(l, CLOSE.left, 'left'); this.drop(l); this.push(); }
  }
  unique(n, me) { const has = (x) => this.s.ppl.some(q => q !== me && q.name.toLowerCase() === x.toLowerCase()); if (!has(n)) return n; for (let i = 2; i < 99; i++) { const t = `${n.slice(0, 13 - String(i).length).trim()} ${i}`; if (!has(t)) return t; } return n; }
  join(l, k, m, now) {
    const s = this.s; if (m.v !== PROTO) { this.text(l, { k: 'no', why: 'version' }); return this.io.close(l, CLOSE.version, 'version'); } const id = String(m.id ?? ''); if (!/^[\w\-]{8,40}$/.test(id) || k.p) return;
    let q = s.ppl.find(x => x.id === id); if (q) { const o = this.by.get(q.p); if (o && o !== l) { this.text(o, { k: 'no', why: 'twice' }); this.io.close(o, CLOSE.twice, 'opened somewhere else'); this.link.delete(o); } q.on = true; if (m.name) q.name = this.unique(cleanName(m.name) || q.name, q); q.look = cleanLook(m.look) || q.look; this.dye(); q.help = whole(m.help, 0, 3, q.help); q.walls = whole(m.walls, 0, 2, q.walls); q.left = q.hid = false; if (!this.busy() || q.slot < 0) { q.abs = false; q.gone = 0; } else if (!q.abs) { q.abs = true; q.gone = now; q.keep = RULES.keep; } }         // back again. In a race his kart is handed over when his game says "here"
    else { if (s.ppl.length >= MAX) { this.text(l, { k: 'no', why: 'full' }); return this.io.close(l, CLOSE.full, 'full'); } if (!s.ppl.length) s.set = { ...SET0 }; q = { p: ++s.np, id, name: '', look: cleanLook(m.look), help: whole(m.help, 0, 3, 0), walls: whole(m.walls, 0, 2, 0), ready: false, on: true, abs: false, hid: false, gone: 0, keep: RULES.keep, slot: -1, best: 0 }; q.name = this.unique(cleanName(m.name) || 'Driver', q); if (this.busy()) q.ready = q.auto = true; s.ppl.push(q); this.dye(); }          // somebody who comes while the others are driving is in the next race without doing anything. auto: he does not start the clock, the others do
    k.p = q.p; this.by.set(q.p, l); this.io.tag(l, q.p); this.seen.set(q.p, now); this.text(l, { k: 'hi', p: q.p, now }); if (this.busy() && now > s.t0) this.text(l, this.way()); this.count(now); this.push();
  }
  closed(l) { const k = this.link.get(l); this.link.delete(l); if (!k || !k.p || this.by.get(k.p) !== l) return; this.by.delete(k.p); const q = this.who(k.p); if (q) { this.off(q, this.now); this.count(this.now); this.push(); } }
  drop(l) { const k = this.link.get(l); this.link.delete(l); if (k && this.by.get(k.p) === l) this.by.delete(k.p); }
  // absent: connection gone, page in the background, or no word from a driver
  off(q, now, still) { if (!still) q.on = false; if (!q.abs) { q.abs = true; q.gone = this.busy() ? Math.max(now, this.s.t0) : now; q.keep = RULES.keep; } if (still && !this.busy()) q.gone = 0; else if (!q.gone) q.gone = now; }                 // in the lobby a page in the background stays on the list as long as it is connected
  leave(q, now) { const s = this.s; if (this.busy() && q.slot >= 0) { q.on = false; q.abs = true; q.gone = now; q.keep = RULES.leave; q.left = true; } else s.ppl = s.ppl.filter(x => x !== q); this.count(now); if (this.busy()) this.check(now); }

  // ---------------------------------------------------------------- lobby
  count(now) {
    const s = this.s; if (s.ph !== 'lobby' && s.ph !== 'count') return; const here = s.ppl.filter(q => q.on); if (here.every(q => q.auto)) for (const q of here) q.ready = q.auto = false; const rd = here.filter(q => q.ready), act = here.filter(q => !q.abs);
    if (!rd.some(q => !q.auto)) { s.ph = 'lobby'; s.t0 = s.t1 = s.soon = 0; s.hurry = 0; return; } if (s.ph === 'lobby') { s.ph = 'count'; s.t0 = now; s.t1 = now + RULES.count; s.soon = 0; s.hurry = 0; }
    if (s.hurry) return; if (act.length > 1 && act.every(q => q.ready)) { if (!s.soon) s.soon = Math.min(s.t0 + RULES.count, now + RULES.soon); s.t1 = s.soon; } else { s.soon = 0; s.t1 = s.t0 + RULES.count; }              // somebody new arrives: back to the two minutes
  }
  lobby() { const s = this.s; s.ph = 'lobby'; s.t0 = s.t1 = s.soon = 0; s.ses = null; for (const q of s.ppl) { q.slot = -1; if (q.on) { q.abs = !!q.hid; q.gone = 0; } } s.ppl = s.ppl.filter(q => !q.left && (q.on || this.now - q.gone < q.keep)); this.dye(); }          // who said "ready" during the race still is: call count() afterwards
  start(now) {
    const s = this.s, R = s.ppl.filter(q => q.on && q.ready && !(q.auto && q.abs)); if (!R.length) return this.lobby(); R.sort((a, b) => (a.best || 1e9) - (b.best || 1e9) || a.p - b.p);                // the quicker ones first, so that nobody has to pass in his qualifying lap
    const n = clamp(s.set.fill, R.length, MAX); s.nr = s.nr % 65535 + 1; s.last = null; for (const q of s.ppl) { q.slot = -1; q.ready = q.auto = false; } R.forEach((q, i) => { q.slot = i; });
    s.ses = { n: s.nr, mode: 'quali', seed: 1 + Math.floor(this.io.rnd() * 9e5), laps: s.set.laps, level: s.set.level, nohelp: !!s.set.nohelp, count: n, karts: R.map(q => ({ p: q.p, name: q.name, look: wear(q) })), grid: null, lap: Array.from({ length: n }, () => []), fin: new Array(n).fill(0), pen: new Array(n).fill(0), out: new Array(n).fill(0), te: 0, q: null };
    s.ph = 'quali'; s.t0 = now + RULES.lead; s.t1 = s.t0 + RULES.quali; this.begin(s.t0);
  }
  begin(t0) { for (const q of this.s.ppl) { this.seen.set(q.p, t0 + 700); if (q.abs && q.slot >= 0) q.gone = Math.max(q.gone, t0); } this.S.fill(-600); this.tb = 0; }

  // ---------------------------------------------------------------- driving: states go to everybody else as they are, after a look at who sends them
  state(p, v, d, now) {
    const s = this.s, ses = s.ses; this.n.state++; if (!ses || !this.busy() || v.getUint16(2, true) !== ses.n) return; const n = v.getUint8(1); if (n < 1 || n > ses.count || v.byteLength !== HEAD + n * REC || v.getUint32(4, true) > STEPS * 3600) { this.n.bad++; return; }
    let ok = 0; for (let j = 0, o = HEAD; j < n; j++, o += REC) { const i = slotOf(v, o); if (this.owner(i) === p && inBox(v, o)) { this.S[i] = wayOf(v, o); ok++; } } if (!ok) return; const q = this.who(p); if (q && q.slot >= 0 && !q.abs) this.seen.set(p, Math.max(now, this.seen.get(p) || 0));
    if (ok < n) { const u = new Uint8Array(HEAD + ok * REC), a = new Uint8Array(v.buffer, v.byteOffset, v.byteLength); u.set(a.subarray(0, HEAD)); u[1] = ok; let w = HEAD; for (let j = 0, o = HEAD; j < n; j++, o += REC) if (this.owner(slotOf(v, o)) === p && inBox(v, o)) { u.set(a.subarray(o, o + REC), w); w += REC; } d = u.buffer; }          // karts that are not his (any more) are left out
    for (const [r, l] of this.by) if (r !== p) { const x = this.who(r); if (x && x.slot >= 0) { this.n.out++; this.io.send(l, d); } }
    if (now >= this.tb) { this.tb = now + 2000; let t = null; for (const [r, l] of this.by) { const x = this.who(r); if (x && x.slot < 0) { t ??= JSON.stringify(this.way()); this.n.out++; this.io.send(l, t); } } }      // for those who only watch: distances, every two seconds
  }
  way() { return { k: 'way', S: Array.from(this.S.subarray(0, this.s.ses.count), x => Math.round(x)) }; }
  hit(p, v, d) { const s = this.s.ses; if (!s || !this.busy() || v.byteLength !== HIT || v.getUint16(4, true) !== s.n) return; const h = getHit(v); if (h.i >= s.count || h.j >= s.count || this.owner(h.i) !== p || Math.hypot(h.x, h.y) > 20 || Math.abs(h.w) > 30) { this.n.bad++; return; } const o = this.owner(h.j), l = o !== p && this.by.get(o); if (l) { this.n.out++; this.io.send(l, d); } }
  watch(now) { if (!this.busy() || now < this.s.t0 || this.s.ph === 'result') { if (this.al > 0 && now > this.al + 50) this.tick(); return; } let c = false; for (const q of this.s.ppl) if (q.slot >= 0 && !q.abs && !this.s.ses.out[q.slot] && now - (this.seen.get(q.p) || 0) > RULES.silent) { this.off(q, now, true); c = true; } if (c) this.push(); if (this.al > 0 && now > this.al + 50) this.tick(); }
  // {n race, i kart, c laps done, t this lap ms, T time since the start of the session ms, f 1 = finished, tot race time ms, pen s}
  lap(q, m, now) {
    const s = this.s, e = s.ses; if (!e || !this.busy() || m.n !== e.n) return; const i = whole(m.i, 0, MAX, 99), t = whole(m.t, 0, 1e6, 0), c = whole(m.c, 0, 99, 0); if (i >= e.count || this.owner(i) !== q.p || e.fin[i]) return;
    if (c === e.lap[i].length + 1) { if (t < 40000 || t > 400000 || c > (e.mode === 'quali' ? 1 : e.laps)) { this.n.bad++; return; } e.lap[i].push(t); } else if (c !== e.lap[i].length || !m.f) return; e.pen[i] = whole(m.pen, 0, 120, 0); if (m.f) { e.fin[i] = Math.max(1, whole(m.tot, 1, 4e6, 1)); if (e.mode === 'race' && !e.first) { e.first = i + 1; s.t1 = Math.min(s.t1, now + RULES.flag); } const k = e.karts[i], x = k && this.who(k.p); if (x && e.lap[i].length) x.best = Math.min(x.best || 1e9, ...e.lap[i]); }
    this.all({ k: 'lap', n: e.n, i, c, t, T: whole(m.T, 0, 4e6, 0), f: m.f ? 1 : 0, tot: e.fin[i], pen: e.pen[i] }, q.p); if (m.f) { this.io.save(s); if (this.check(now)) this.push(); else this.plan(); }
  }
  // is this part over? The persons count; computer drivers get a little time to finish
  check(now) {
    const s = this.s, e = s.ses; if (s.ph !== 'quali' && s.ph !== 'race') return false; let ppl = 0, ai = 0, here = 0; for (let i = 0; i < e.count; i++) { if (e.karts[i] && !e.out[i]) here++; if (e.fin[i] || e.out[i]) continue; if (e.karts[i]) ppl++; else ai++; } if (!here) { this.lobby(); this.count(now); return true; }
    if (ppl) { e.te = 0; if (now < s.t1) return false; } else if (ai && now < s.t1) { if (!e.te) e.te = now + (s.ph === 'quali' ? RULES.wait : RULES.tail); if (now < e.te) return false; } if (s.ph === 'quali') this.grid(now); else this.over(now); return true;
  }
  grid(now) {
    const s = this.s, e = s.ses, R = this.rows(); e.q = R; e.grid = R.map(r => r.i); e.mode = 'race'; s.nr = s.nr % 65535 + 1; e.n = s.nr; e.first = 0; e.te = 0; for (let i = 0; i < e.count; i++) { e.lap[i] = []; e.fin[i] = 0; e.pen[i] = 0; }
    s.ph = 'grid'; s.t1 = now + RULES.grid; s.t0 = s.t1; this.begin(s.t0);
  }
  // order: qualifying by time, race by laps and time, then by distance
  rows() {
    const e = this.s.ses, R = []; for (let i = 0; i < e.count; i++) { const L = e.lap[i]; R.push({ i, laps: L.length, time: e.fin[i] || null, best: L.length ? Math.min(...L) : null, pen: e.pen[i], times: L.slice(), out: e.out[i], S: Math.round(this.S[i]) }); }
    if (e.mode === 'quali') R.sort((a, b) => a.out - b.out || (a.best ?? 1e9) - (b.best ?? 1e9) || b.S - a.S || a.i - b.i); else R.sort((a, b) => !!b.time - !!a.time || (a.time ? b.laps - a.laps || a.time - b.time : a.out - b.out || b.S - a.S || a.i - b.i)); R.forEach((r, p) => { r.place = p + 1; }); return R;
  }
  over(now) { const s = this.s; s.last = { n: s.ses.n, laps: s.ses.laps, count: s.ses.count, karts: s.ses.karts, seed: s.ses.seed, level: s.ses.level, rows: this.rows() }; s.ph = 'result'; s.t1 = now + RULES.result; s.t0 = now; }
  // ---------------------------------------------------------------- the clock
  tick() {
    const s = this.s, now = this.now + 2; let c = false; this.al = -1;
    for (const [l, k] of this.link) if (!k.p && now - k.at > RULES.hello) { this.io.close(l, CLOSE.silent, 'no word'); this.link.delete(l); }
    for (const q of [...s.ppl]) if (q.abs && q.gone && now - q.gone >= q.keep) { if (this.busy() && q.slot >= 0 && !s.ses.out[q.slot]) { s.ses.out[q.slot] = 1; c = true; } if (!this.busy() || q.slot < 0 || !q.on) { if (!q.on) { s.ppl = s.ppl.filter(x => x !== q); this.seen.delete(q.p); } c = true; } if (q.on) { q.gone = 0; if (q.ready) q.abs = !!q.hid; else if (this.busy() && q.slot >= 0 && !s.ses.fin[q.slot]) q.ready = q.auto = true; q.slot = -1; } }
    if (c) { this.count(now); if (this.busy()) this.check(now); } const ph = s.ph; if (ph === 'count' && now >= s.t1) { this.start(now); c = true; } else if (ph === 'grid' && now >= s.t1) { s.ph = 'race'; s.t1 = s.t0 + 20e3 + s.ses.laps * RULES.lap; c = true; } else if ((ph === 'quali' || ph === 'race') && s.ph === ph) { if (this.check(now)) c = true; } else if (ph === 'result' && now >= s.t1) { this.lobby(); this.count(now); c = true; }
    if (c) this.push(); else this.plan();
  }
}
