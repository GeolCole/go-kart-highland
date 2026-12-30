// Racing over the network: message format and the rules of the lobby. No DOM, no timers, no imports but the rules of the race day (raceday.js, which has none), so the same two files run in the game (game/src),
// in the Cloudflare Worker (web/src/netfmt.js and web/src/raceday.js are exact copies: always change both) and in the tests.
import * as D from './raceday.js';
export const PROTO = 1, MAX = 12, STEPS = 960, HZ = 15;             // protocol number (both sides must have the same); karts in a race; physics steps a second; own state this often a second
export const RULES = {                                              // milliseconds
  count: 120e3, soon: 10e3, now: 5e3,                               // countdown from the first "ready"; when all are ready; when the host says "now"
  lead: 4500, quali: 120e3, wait: 7e3, grid: 9e3,                   // before qualifying begins; its longest duration; how long computer drivers may still finish; the list of times is shown
  lap: 95e3, flag: 75e3, tail: 6e3, result: 25e3,                   // longest race = laps x this; after the winner; computer drivers after the last person; the result is shown
  keep: 15e3, silent: 1300, leave: 4e3, hello: 10e3,                // a place is kept this long; no state from a driver: absent; a kart whose driver left stays this long; time to say who you are
  ahead: 700,                                                       // full race: the lights are announced so long before they begin, so that every page changes over at the same moment
};
export const SET0 = { laps: 3, fill: 8, level: 'mixed', nohelp: false, day: false }, LEVELS = ['mixed', 'novice', 'club', 'elite'];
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
// ghost = my own kart cannot be touched yet (back again, but another one stands in the same place). veil = a ghost by the rule of the race day (stands beside his box, does not go when it is his turn; every kart). There is room for twelve of them (put), all are in use
export const F = { done: 1, rev: 2, marshal: 4, absent: 8, cheer: 16, help: 5, walls: 7, menu: 512, ghost: 1024, veil: 2048 };         // help, walls = the places of two bits each: driving help (0 to 3) and softer tyre walls (0 to 2) in use; menu = his menu is open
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
// Full race (set.day, ses.day = 1): quali = out of the pits, warm-up lap, qualifying lap, lap to the grid, box; no phase `grid`; race = from the lights to the last flag; result = until everybody stands in a lane again.
// Every kart has the number of its part (raceday.js, PART). Its own computer says when it changes; what concerns several karts is decided here, with the functions of raceday.js. ses then also has, one entry a kart:
//   p part, tp when it began, tw when he was waved out, tq when his qualifying lap began, tb since when he stands in his box (ms since t0, 0 = not), seat [lane, place], miss 1 = has missed qualifying; and wv [who was waved last, when], tc = when qualifying was closed (0 = not yet), was = number of the session before
const spotY = (place) => 61.51 - (place - 1) * 2.04;          // the painted places in the lanes of the pits (yard.js spot())
const wear = (q) => q.dye ? (q.look || LOOK0).slice(0, 14) + q.dye : q.look, kart = (q) => (wear(q) || LOOK0).slice(14), stock = (q) => (q.look || LOOK0).slice(14) === STOCK;       // the look the others see, its number and colours, has not chosen a kart
export class Room {
  constructor(io, old) {
    this.io = io; this.link = new Map(); this.by = new Map(); this.seen = new Map(); this.S = new Float64Array(MAX); this.V = new Float64Array(MAX); this.Z = new Array(MAX).fill(null); this.up = new Float64Array(MAX); this.al = -1; this.tk = 0; this.n = { in: 0, state: 0, out: 0, bad: 0 }; this.tw = 0; this.tb = 0;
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
  view() { const s = this.s; return { k: 'room', now: this.now, code: s.code, ph: s.ph, t0: s.t0, t1: s.t1, set: s.set, host: this.host(), sim: this.sim(), ppl: s.ppl.map(q => ({ p: q.p, name: q.name, look: wear(q), ready: q.ready, ...(q.auto ? { auto: 1 } : {}), on: q.on, abs: q.abs, slot: q.slot, best: q.best, help: q.help || 0, walls: q.walls || 0, ...(q.day ? q.day > 1 ? { day: q.day } : {} : { old: 1 }) })), ses: s.ses, last: s.last }; }          // day = what his page knows: 0 = no race day (old), 1 = 0.10.0, 2 = 0.10.4, it says of every kart that it drives whether it is a ghost (veil)
  push() { this.all(this.view()); this.io.save(this.s.ppl.length ? this.s : null); this.plan(); }
  // the next moment something happens without anybody sending a message. After an alarm the next one comes 200 ms later at the earliest: whatever the rules say, they can never call each other in a circle (each alarm is a request and a write)
  plan() { const s = this.s; let at = Infinity; if (s.ph !== 'lobby') at = s.t1; if (s.ses && s.ses.day && this.busy()) at = Math.min(at, this.soonest()); if (s.ses && s.ses.te && s.ph !== 'result') at = Math.min(at, s.ses.te); for (const q of s.ppl) if (q.abs && q.gone) at = Math.min(at, q.gone + q.keep); for (const [, k] of this.link) if (!k.p) at = Math.min(at, k.at + RULES.hello); if (at === Infinity) at = 0; if (at) at = Math.max(Math.ceil(at), this.now + 5, this.tk + 200); if (at !== this.al) { this.al = at; this.io.alarm(at); } }

  // ---------------------------------------------------------------- messages
  msg(l, d) {
    const k = this.link.get(l), now = this.now; if (!k) return; this.n.in++;
    k.tok = Math.min(180, k.tok + (now - k.t) * .045); k.txt = Math.min(30, k.txt + (now - k.t) * .004); k.t = now; const words = typeof d === 'string' && d !== 'ping'; if (words ? k.txt < 1 : k.tok < 1) { this.n.bad++; if (++k.bad > 600) this.io.close(l, CLOSE.rude, 'too many messages'); return; } if (!words) k.tok--;                // states 45 a second, 180 at once (after a hold-up of the line they all arrive together); texts 4 a second, 30 at once, on an account of their own: a lap must never be refused because of the states before it
    const x = k.p && this.who(k.p); if (x && x.abs && x.gone && x.on && !x.hid && !x.left && now > x.gone) x.gone = now;         // his computer cannot keep up, but it is still talking to us: his place is not given away
    if (typeof d !== 'string') { const v = view(d); if (v.byteLength < 9) return; const t = v.getUint8(0); if (t === T_TIME && v.byteLength === 9) { const b = new ArrayBuffer(17), w = new DataView(b); w.setUint8(0, T_TIME); w.setFloat64(1, v.getFloat64(1, true), true); w.setFloat64(9, now, true); this.n.out++; this.io.send(l, b); } else if (t === T_STATE && k.p) this.state(k.p, v, d, now); else if (t === T_HIT && k.p) this.hit(k.p, v, d); if (now >= this.tw) { this.tw = now + 250; this.watch(now); } return; }
    if (d === 'ping') { this.n.out++; return this.io.send(l, 'pong'); } k.txt--; if (d.length > 1200) { this.n.bad++; return; } let m; try { m = JSON.parse(d); } catch { this.n.bad++; return; } if (!m || typeof m !== 'object') return; if (m.k === 'join') return this.join(l, k, m, now); const q = this.who(k.p); if (!q) return;
    const s = this.s; if (m.k === 'ready') { if (this.day_()) return this.next(q, !!m.on, now); if (s.ph === 'result' && m.on) this.lobby(); const run = this.busy() && q.slot >= 0 && !s.ses.out[q.slot]; if (q.ready === !!m.on && !q.auto || run && !(s.ph === 'race' && s.ses.fin[q.slot])) return; q.ready = !!m.on; q.auto = false; if (run) { if (!q.abs) this.off(q, now, true); q.keep = RULES.leave; } this.count(now); this.push(); }          // during a race: for the next one. Whoever has finished and says so is back in the lobby, his computer moves no karts any more
    else if (m.k === 'set') { if (q.p !== this.host() || this.busy() && s.ph !== 'result') return; s.set = { laps: whole(m.laps, 1, 10, s.set.laps), fill: whole(m.fill, 0, MAX, s.set.fill), level: LEVELS.includes(m.level) ? m.level : s.set.level, nohelp: typeof m.nohelp === 'boolean' ? m.nohelp : !!s.set.nohelp, day: typeof m.day === 'boolean' ? m.day : !!s.set.day }; this.push(); }
    else if (m.k === 'go') { if (q.p === this.host() && q.ready && s.ph === 'count') { s.t1 = s.soon = Math.min(s.t1, now + RULES.now); s.hurry = 1; this.push(); } }
    else if (m.k === 'look') { if (m.name !== undefined) q.name = this.unique(cleanName(m.name) || q.name, q); q.look = cleanLook(m.look) || q.look; this.dye(); q.help = whole(m.help, 0, 3, q.help); q.walls = whole(m.walls, 0, 2, q.walls); this.push(); }
    else if (m.k === 'away') { q.hid = true; if (!q.abs) { this.off(q, now, true); this.count(now); this.push(); } }
    else if (m.k === 'here') { q.hid = false; if (q.slot < 0 && !q.free && this.again_(q, now)) return this.push(); if (q.abs) { q.abs = false; q.gone = 0; this.seen.set(q.p, now + 400); this.count(now); this.push(); } }
    else if (m.k === 'lap') this.lap(q, m, now);
    else if (m.k === 'part') this.part(q, m, now);
    else if (m.k === 'home') this.skip(q, now);
    else if (m.k === 'free') { if (this.day_() && q.slot >= 0 && s.ses.p[q.slot] === D.PART.parked) { q.slot = -1; q.abs = !!q.hid; q.gone = 0; q.free = true; this.day(now); this.push(); } }
    else if (m.k === 'leave') { this.leave(q, now); this.io.close(l, CLOSE.left, 'left'); this.drop(l); this.push(); }
  }
  unique(n, me) { const has = (x) => this.s.ppl.some(q => q !== me && q.name.toLowerCase() === x.toLowerCase()); if (!has(n)) return n; for (let i = 2; i < 99; i++) { const t = `${n.slice(0, 13 - String(i).length).trim()} ${i}`; if (!has(t)) return t; } return n; }
  join(l, k, m, now) {
    const s = this.s; if (m.v !== PROTO) { this.text(l, { k: 'no', why: 'version' }); return this.io.close(l, CLOSE.version, 'version'); } const id = String(m.id ?? ''); if (!/^[\w\-]{8,40}$/.test(id) || k.p) return;
    let q = s.ppl.find(x => x.id === id); if (q) { const o = this.by.get(q.p); if (o && o !== l) { this.text(o, { k: 'no', why: 'twice' }); this.io.close(o, CLOSE.twice, 'opened somewhere else'); this.link.delete(o); } q.on = true; if (m.name) q.name = this.unique(cleanName(m.name) || q.name, q); q.look = cleanLook(m.look) || q.look; this.dye(); q.help = whole(m.help, 0, 3, q.help); q.walls = whole(m.walls, 0, 2, q.walls); q.left = q.hid = false; q.day = whole(m.day, 0, 99, 0); if (this.day_() && q.slot >= 0 && !q.day) { s.ses.out[q.slot] = 1; q.slot = -1; } if (!this.busy() || q.slot < 0) { q.abs = false; q.gone = 0; this.again_(q, now); } else if (!q.abs) { q.abs = true; q.gone = now; q.keep = RULES.keep; } }         // back again. In a race his kart is handed over when his game says "here"
    else { if (s.ppl.length >= MAX) { this.text(l, { k: 'no', why: 'full' }); return this.io.close(l, CLOSE.full, 'full'); } if (!s.ppl.length) s.set = { ...SET0, day: !!m.day && !!m.full }; q = { p: ++s.np, id, day: whole(m.day, 0, 99, 0), name: '', look: cleanLook(m.look), help: whole(m.help, 0, 3, 0), walls: whole(m.walls, 0, 2, 0), ready: false, on: true, abs: false, hid: false, gone: 0, keep: RULES.keep, slot: -1, best: 0 }; q.name = this.unique(cleanName(m.name) || 'Driver', q); if (this.busy()) q.ready = q.auto = true; s.ppl.push(q); this.dye(); this.again_(q, now); }          // somebody who comes while the others are driving is in the next race without doing anything. auto: he does not start the clock, the others do
    k.p = q.p; this.by.set(q.p, l); this.io.tag(l, q.p); this.seen.set(q.p, now); this.text(l, { k: 'hi', p: q.p, now }); if (this.busy() && now > s.t0) this.text(l, { ...this.way(), ...(s.ses.day ? { n: s.ses.n, Z: this.Z.slice(0, s.ses.count) } : {}) }); this.count(now); this.push();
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
  lobby() { const s = this.s; if (s.ses && s.ses.day) this.stay(); s.ph = 'lobby'; s.t0 = s.t1 = s.soon = 0; s.ses = null; s.ids = null; for (const q of s.ppl) { q.slot = -1; q.free = false; if (q.on) { q.abs = !!q.hid; q.gone = 0; } } s.ppl = s.ppl.filter(q => !q.left && (q.on || this.now - q.gone < q.keep)); this.dye(); }          // who said "ready" during the race still is: call count() afterwards
  start(now) {
    const s = this.s, R = s.ppl.filter(q => q.on && q.ready && !(q.auto && q.abs)); if (!R.length) return this.lobby(); const day = !!s.set.day && R.every(q => q.day); R.sort((a, b) => (day ? 0 : (a.best || 1e9) - (b.best || 1e9)) || a.p - b.p);                // the quicker ones first, so that nobody has to pass in his qualifying lap. Full race: they leave the pits one after another, as they stand there. A page from before the update cannot do that: then it is a quick race for all
    const n = clamp(s.set.fill, R.length, MAX); s.nr = s.nr % 65535 + 1; s.last = null; for (const q of s.ppl) { q.slot = -1; q.ready = q.auto = false; } R.forEach((q, i) => { q.slot = i; });
    s.ses = { n: s.nr, mode: 'quali', seed: 1 + Math.floor(this.io.rnd() * 9e5), laps: s.set.laps, level: s.set.level, nohelp: !!s.set.nohelp, count: n, karts: R.map(q => ({ p: q.p, name: q.name, look: wear(q) })), grid: null, lap: Array.from({ length: n }, () => []), fin: new Array(n).fill(0), pen: new Array(n).fill(0), out: new Array(n).fill(0), at: new Array(n).fill(0), te: 0, q: null };
    if (day) { const z = () => new Array(n).fill(0); s.fs ||= s.ses.seed; Object.assign(s.ses, { day: 1, fs: s.fs, seat: this.seats(R, n, s.ses.seed), p: z(), tp: z(), tw: z(), tq: z(), tb: z(), miss: z(), wv: null, tc: 0, tl: 0, th: 0, was: 0 }); s.ids = R.map(q => q.id); const K = s.ses.karts.map(k => [k.name, k.look]); s.fk ||= K; if (JSON.stringify(K) !== JSON.stringify(s.fk)) s.ses.fk = s.fk; }          // fs, fk: the computer drivers are dealt once an evening, for the persons of the first race: they stand parked in front of everybody when somebody comes or goes
    s.ph = 'quali'; s.t0 = now + RULES.lead; s.t1 = s.t0 + (day ? 1000 * (D.RULE.wave0 + n * D.RULE.idle + D.RULE.longest + D.RULE.limit + (D.RULE.way || 0) + 20) : RULES.quali); this.begin(s.t0);
  }
  begin(t0) { for (const q of this.s.ppl) { this.seen.set(q.p, t0 + 700); if (q.abs && q.slot >= 0) q.gone = Math.max(q.gone, t0); } this.S.fill(-600); this.V.fill(0); this.Z.fill(null); this.up.fill(0); this.tb = 0; }

  // ---------------------------------------------------------------- driving: states go to everybody else as they are, after a look at who sends them
  state(p, v, d, now) {
    const s = this.s, ses = s.ses; this.n.state++; if (!ses || !this.busy()) return; const id = v.getUint16(2, true), old = id !== ses.n; if (old && !(ses.day && id === ses.was && now < s.t0 + 400)) return; const n = v.getUint8(1);          // old: the lights are announced, but have not begun yet
    if (n < 1 || n > ses.count || v.byteLength !== HEAD + n * REC || v.getUint32(4, true) > STEPS * 3600) { this.n.bad++; return; }
    let ok = 0; for (let j = 0, o = HEAD; j < n; j++, o += REC) { const i = slotOf(v, o); if (this.owner(i) === p && inBox(v, o)) { if (!old) { this.S[i] = wayOf(v, o); if (ses.day) { this.V[i] = Math.abs(v.getInt16(o + 10, true)) / 1000; const y = v.getInt16(o + 6, true) / 250; if (!(now - (this.up[i] || 0) < 3000 && Math.abs(y - spotY(ses.seat[i][1])) > 4)) { const z = this.Z[i] ||= [0, 0, 0]; z[0] = v.getInt16(o + 4, true) / 250; z[1] = y; z[2] = Math.round(v.getUint16(o + 8, true) / TURN * 1000) / 1000; } } } ok++; } } if (!ok) return; const q = this.who(p); if (q && q.slot >= 0 && !q.abs) this.seen.set(p, Math.max(now, this.seen.get(p) || 0));
    if (ok < n) { const u = new Uint8Array(HEAD + ok * REC), a = new Uint8Array(v.buffer, v.byteOffset, v.byteLength); u.set(a.subarray(0, HEAD)); u[1] = ok; let w = HEAD; for (let j = 0, o = HEAD; j < n; j++, o += REC) if (this.owner(slotOf(v, o)) === p && inBox(v, o)) { u.set(a.subarray(o, o + REC), w); w += REC; } d = u.buffer; }          // karts that are not his (any more) are left out
    for (const [r, l] of this.by) if (r !== p) { const x = this.who(r); if (x && x.slot >= 0) { this.n.out++; this.io.send(l, d); } }
    if (now >= this.tb) { this.tb = now + 2000; let t = null; for (const [r, l] of this.by) { const x = this.who(r); if (x && x.slot < 0) { t ??= JSON.stringify(this.way()); this.n.out++; this.io.send(l, t); } } }      // for those who only watch: distances, every two seconds
  }
  way() { return { k: 'way', S: Array.from(this.S.subarray(0, this.s.ses.count), x => Math.round(x)) }; }
  hit(p, v, d) { const s = this.s.ses; if (!s || !this.busy() || v.byteLength !== HIT || v.getUint16(4, true) !== s.n) return; const h = getHit(v); if (h.i >= s.count || h.j >= s.count || this.owner(h.i) !== p || Math.hypot(h.x, h.y) > 20 || Math.abs(h.w) > 30) { this.n.bad++; return; } const o = this.owner(h.j), l = o !== p && this.by.get(o); if (l) { this.n.out++; this.io.send(l, d); } }
  watch(now) { if (this.day_() && now >= this.s.t0) this.day(now); if (!this.busy() || now < this.s.t0 || this.s.ph === 'result' && !this.day_()) { if (this.al > 0 && now > this.al + 50) this.tick(); return; } let c = false; for (const q of this.s.ppl) if (q.slot >= 0 && !q.abs && !this.s.ses.out[q.slot] && now - (this.seen.get(q.p) || 0) > RULES.silent) { this.off(q, now, true); c = true; } if (c) this.push(); if (this.al > 0 && now > this.al + 50) this.tick(); }
  // {n race, i kart, c laps done, t this lap ms, T time since the start of the session ms, f 1 = finished, tot race time ms, pen s}
  lap(q, m, now) {
    const s = this.s, e = s.ses; if (!e || !this.busy() || s.ph === 'result' || m.n !== e.n) return; const i = whole(m.i, 0, MAX, 99), t = whole(m.t, 0, 1e6, 0), c = whole(m.c, 0, 99, 0); if (i >= e.count || this.owner(i) !== q.p || e.fin[i]) return; const at = e.at ||= [], T = whole(m.T, 0, 4e6, 0), f = (m.f || e.day && e.mode === 'quali') && (e.mode !== 'race' || e.first || c >= e.laps) ? 1 : 0;          // at[i] = when his last lap was over. Nobody has finished before the first one has driven all laps
    if (c === e.lap[i].length + 1) { if (t < 40000 || t > (e.day ? 1e6 : 400000) || c > (e.mode === 'quali' ? 1 : e.laps) || T && at[i] && T - at[i] < 40000) { this.n.bad++; return; } e.lap[i].push(t); at[i] = T; if (e.day && e.mode === 'quali') { if (e.miss[i] || e.tc) { e.lap[i].pop(); return; } e.tq[i] = Math.max(1, T - t); } } else if (c !== e.lap[i].length || !f) return; e.pen[i] = whole(m.pen, 0, 120, 0); if (f) { e.fin[i] = Math.max(1, whole(m.tot, 1, 4e6, 1)); if (e.mode === 'race' && !e.first) { e.first = i + 1; s.t1 = Math.min(s.t1, now + (e.day ? 1000 * D.RULE.finish || RULES.flag : RULES.flag)); } const k = e.karts[i], x = k && this.who(k.p); if (x && e.lap[i].length) x.best = Math.min(x.best || 1e9, ...e.lap[i]); if (e.day && e.mode === 'race' && e.p[i] === D.PART.race) { e.p[i] = D.PART.back; e.tp[i] = T; } }
    this.all({ k: 'lap', n: e.n, i, c, t, T, f, tot: e.fin[i], pen: e.pen[i] }, f && q.day > 1 ? 0 : q.p); if (f) {          // (a page of 0.10.4 is told that its finish has been counted)
      this.io.save(s); if (this.check(now)) this.push(); else { if (e.day) this.day(now); this.plan(); } }
  }
  // is this part over? The persons count; computer drivers get a little time to finish. Full race: as long as no person is back in the pits nobody waits for the table, so they finish the race like everybody else
  check(now) {
    const s = this.s, e = s.ses; if (s.ph !== 'quali' && s.ph !== 'race') return false; let ppl = 0, ai = 0, here = 0; for (let i = 0; i < e.count; i++) { if (e.karts[i] && !e.out[i]) here++; if (e.fin[i] || e.out[i]) continue; if (e.karts[i]) ppl++; else ai++; } if (!here) { this.lobby(); this.count(now); return true; } if (e.day && s.ph === 'quali') return false;
    const all = e.day && !e.karts.some((k, i) => k && !e.out[i] && e.p[i] >= D.PART.in); if (ppl) { e.te = 0; if (now < s.t1) return false; } else if (ai && now < s.t1) { if (all) e.te = 0; else if (!e.te) e.te = now + (s.ph === 'quali' ? RULES.wait : RULES.tail); if (!e.te || now < e.te) return false; } if (s.ph === 'quali') this.grid(now); else this.over(now); return true;
  }
  grid(now) {
    const s = this.s, e = s.ses, R = this.rows(); e.q = R; e.grid = R.map(r => r.i); e.mode = 'race'; s.nr = s.nr % 65535 + 1; e.n = s.nr; e.first = 0; e.te = 0; e.at = new Array(e.count).fill(0); for (let i = 0; i < e.count; i++) { e.lap[i] = []; e.fin[i] = 0; e.pen[i] = 0; }
    s.ph = 'grid'; s.t1 = now + RULES.grid; s.t0 = s.t1; this.begin(s.t0);
  }
  // order: qualifying by time, race by laps and time, then by distance. X = rest(), when the race is closed
  rows(X = []) {
    const e = this.s.ses, R = []; for (let i = 0; i < e.count; i++) { const x = X[i], L = x ? [...e.lap[i], x.t] : e.lap[i]; R.push({ i, laps: L.length, time: x ? x.fin : e.fin[i] || null, best: L.length ? Math.min(...L) : null, pen: e.pen[i], times: L.slice(), out: e.out[i], S: Math.round(this.S[i]) }); }
    if (e.mode === 'quali') R.sort((a, b) => a.out - b.out || (a.best ?? 1e9) - (b.best ?? 1e9) || b.S - a.S || a.i - b.i); else R.sort((a, b) => !!b.time - !!a.time || (a.time ? b.laps - a.laps || a.time - b.time : a.out - b.out || b.S - a.S || a.i - b.i)); R.forEach((r, p) => { r.place = p + 1; }); return R;
  }
  // last = the table for those who come later, with everything that fieldOf() needs: it names the drivers who were on the track
  over(now) { const s = this.s, e = s.ses; if (e.day) { e.tl = now - s.t0; for (let i = 0; i < e.count; i++) if (e.p[i] === D.PART.race) { e.p[i] = D.PART.back; e.tp[i] = e.tl; } } s.last = { n: e.n, laps: e.laps, count: e.count, karts: e.karts, seed: e.seed, level: e.level, ...(e.day ? { fs: e.fs } : {}), ...(e.fk ? { fk: e.fk } : {}), rows: this.rows(this.rest(now)) }; s.ph = 'result'; s.t1 = now + RULES.result; if (e.day) s.t1 += 1000 * D.RULE.home; else s.t0 = now; }
  // The race is over because all persons have finished; nobody waits for the computer drivers who are still on their way. In the table they get the time that they would have had at the pace of their laps so far (never faster than their best): X[i] = { t: that lap, fin }.
  // Otherwise somebody who has been lapped was told 8th at the flag, because one of them was still a lap up on him, and then he read 7th in the table. On the track they have not finished: nobody waves the flag for them
  rest(now) {
    const X = [], e = this.s.ses, at = e.at || [], f = e.fin.findIndex((x, i) => x && at[i] > 0), t = now - this.s.t0; if (e.mode !== 'race' || f < 0) return X; const G = at[f] - e.fin[f] + 1000 * e.pen[f], all = e.lap.flat();
    for (let i = 0; i < e.count; i++) { if (e.karts[i] || e.fin[i] || e.out[i]) continue; const A = e.lap[i], n = A.length, B = n ? A : all, a = B.reduce((s, x) => s + x, 0) / B.length, from = n ? at[i] : G + 2000, T = Math.round(Math.max(t + a * clamp(n + 1 - this.S[i] / D.LAP, 0, 1), from + Math.min(...B))); X[i] = { t: T - from, fin: Math.max(1, T - G + 1000 * e.pen[i]) }; }
    return X;
  }
  // ---------------------------------------------------------------- the race day: from the pits back into the pits
  day_() { const e = this.s.ses; return !!e && !!e.day && this.busy(); }
  // the table for raceday.js: one row a kart, seconds since the start of this session. t = now
  K(t = (this.now - this.s.t0) / 1000) { const e = this.s.ses, G = D.PART, x = (t) => t ? t / 1000 : NaN, q = e.mode === 'quali'; return e.p.map((p, i) => { const z = this.Z[i], r = { p, S: this.S[i], v: this.V[i], x: z ? z[0] : -45, y: z ? z[1] : 60, pz: p <= G.out || p >= G.in ? 1 : 0, g: 0, lane: e.seat[i][0], place: e.seat[i][1], tp: e.tp[i] / 1000, tw: x(e.tw[i]), t0: x(e.tq[i]), best: q && e.lap[i].length ? e.lap[i][0] / 1000 : null, tb: x(e.tb[i]), miss: e.miss[i], gone: e.out[i] }; if (D.asleep(r, t)) r.g = 1; return r; }); }
  // everybody hears of a new part. put = his kart has to be put there: into place `q` of lane `l`
  tell(i, but, put) { const e = this.s.ses; this.all({ k: 'part', n: e.n, i, p: e.p[i], T: e.tp[i], ...(e.p[i] >= D.PART.in || put ? { l: e.seat[i][0], q: e.seat[i][1] } : {}), ...(put ? { put: 1 } : {}) }, but); }
  // {n session, i kart, p part, T since when (ms since its start), l lane, q place in it}. A part never goes back, except: out of the box again, and out of the way in again
  part(q, m, now) {
    const s = this.s, e = s.ses, P = D.PART; if (!this.day_()) return; const i = whole(m.i, 0, MAX, 99), p = whole(m.p, 0, 10, 0); if (i >= e.count || this.owner(i) !== q.p) return; if (m.n !== e.n) { if (m.n === e.was && now < s.t0 + 400) this.all({ k: 'part', n: m.n, i, p, T: whole(m.T, 0, 4e6, 0) }, q.p); return; }
    const a = e.p[i], T = clamp(whole(m.T, 0, 4e6, now - s.t0), 0, Math.max(1, now - s.t0 + 100)); if (p === a) { if (p === P.parked) return; } else if (e.mode === 'quali' ? a < P.called || p > P.box || p < a && !(a === P.box && p === P.set) : p < P.back || p < a && !(a === P.in && p === P.back) || a === P.race && !e.fin[i] && s.ph !== 'result') { this.n.bad++; return; }
    e.p[i] = p; e.tp[i] = T; if (p === P.quali) e.tq[i] = Math.max(1, T); e.tb[i] = p === P.box ? Math.max(1, T) : 0; let twice = false; if (p >= P.in) { const l = whole(m.l, 1, 3, e.seat[i][0]); let n = whole(m.q, 1, 8, 1); if (p === P.parked) while (n < 24 && e.p.some((x, j) => x === p && j !== i && !e.out[j] && e.seat[j][0] === l && e.seat[j][1] === n)) { n++; twice = true; } e.seat[i] = [l, n]; } this.tell(i, twice ? 0 : q.p); this.io.save(s); this.day(now); this.home_(now);
  }
  // everything that concerns several karts at once
  day(now) {
    const s = this.s, e = s.ses, P = D.PART, ms = now - s.t0, t = ms / 1000; if (ms < 0) return; const K = this.K(t);
    if (e.mode === 'quali') {
      for (let i = 0; i < K.length; i++) if (!e.miss[i] && !e.out[i] && D.missed(K[i], t)) e.miss[i] = K[i].miss = 1;
      const w = D.wave(K, t, e.wv && { i: e.wv[0], t: e.wv[1] / 1000 }); if (w >= 0) { e.wv = [w, ms]; e.p[w] = K[w].p = P.called; e.tp[w] = e.tw[w] = Math.max(1, ms); K[w].tp = K[w].tw = t; this.tell(w); this.io.save(s); this.plan(); }
      if (!e.tc && D.closed(K, t, e.wv ? e.wv[1] / 1000 : 0)) { e.tc = Math.max(1, ms); const o = D.placing(K, t, true).map(r => r.i); for (let i = 0; i < e.count; i++) if (!o.includes(i)) o.push(i); e.grid = o; const R = this.rows(); e.q = o.map((i, j) => ({ ...R.find(r => r.i === i), place: j + 1 })); this.push(); }
      if (e.tc) { const T = s.t0 + 1000 * D.lights(K, e.tc / 1000); if (T - now <= RULES.ahead) this.second(Math.round(Math.max(T, now + RULES.ahead))); } return;
    }
    if (s.ph !== 'result' || e.th) return; const H = this.sim() ? D.home(K, t, e.tl / 1000) : K.map((_, i) => i).filter(i => !e.out[i] && e.p[i] < P.parked); for (const i of H) this.park(i, ms);
    if (e.p.every((p, i) => p === P.parked || e.out[i])) { e.th = ms; if (s.ppl.some(q => q.on && q.ready && !q.auto)) { this.lobby(); this.count(now); } else s.t1 = now + RULES.result; this.push(); } else if (H.length) this.push();
  }
  // the next moment something happens here without anybody saying a word
  soonest() {
    const s = this.s, e = s.ses, R = D.RULE, now = (this.now - s.t0) / 1000, K = this.K(now), G = K.filter(q => !q.gone); let at = Infinity; const o = (t) => { if (t < at) at = t; }, f = (t) => { if (t > now) o(t); }; if (e.mode === 'quali') {          // f: a moment that has passed without effect (somebody slower still has his time) must not wake the room again and again
      if (D.order(K).length) { const w = e.wv, l = w && K[w[0]], T = w ? w[1] / 1000 + (l.p === D.PART.called && !l.gone ? R.idle : R.wave) : R.wave0; o(!w || T > now ? T : w[1] / 1000 + 2 * R.idle); }          // (the marshal waits for somebody who stands on his way out: the states that arrive say when he goes on)
      for (const q of G) { if (q.p === D.PART.called && !q.miss) o(q.tp + R.miss); if (!e.tc) f(q.best !== null ? q.t0 + q.best + R.close : q.p === D.PART.quali ? q.t0 + R.own : q.tw + R.early); }
      if (!e.tc && e.wv) f(e.wv[1] / 1000 + R.longest); if (e.tc) o(D.lights(K, e.tc / 1000) - RULES.ahead / 1000);
    } else if (s.ph === 'result' && !e.th) { if (D.homeAt) for (const q of K) o(D.homeAt(q, e.tl / 1000)); else o(e.tl / 1000 + R.home); } return at === Infinity ? at : s.t0 + 1000 * at + 1;
  }
  // the lights: the second session begins at T, on all pages at the same moment, while everybody stands in his box. The karts keep their numbers
  second(T) {
    const s = this.s, e = s.ses, z = () => new Array(e.count).fill(0); s.nr = s.nr % 65535 + 1; Object.assign(e, { was: e.n, n: s.nr, mode: 'race', first: 0, te: 0, at: z(), fin: z(), pen: z(), lap: e.p.map(() => []), tb: z(), tp: z(), p: e.p.map(() => D.PART.race) });
    s.ph = 'race'; s.t0 = T; s.t1 = T + 20e3 + e.laps * (1000 * D.RULE.own || RULES.lap); this.begin(T); e.grid.forEach((i, j) => { this.S[i] = D.slot(j).S; }); this.push();
  }
  // a free place in the lanes. front: somebody who will drive out again gets one with nobody in front of him
  room(front) { const e = this.s.ses, P = D.PART, N = [0, 0, 0, 0]; e.p.forEach((p, i) => { if (!e.out[i] && (p <= P.called || p >= P.in || p === P.race && e.tp[i])) N[e.seat[i][0]] = Math.max(N[e.seat[i][0]], e.seat[i][1]); }); let l = 3; if (front) { for (let j = 3; j > 0; j--) if (!N[j]) { l = j; break; } else if (N[j] < N[l]) l = j; } else { l = D.lane(this.K()); if (N[l] >= 8) l = [3, 2, 1].find(j => N[j] < 8) || l; } return [l, Math.min(8, N[l] + 1)]; }
  park(i, ms) { const e = this.s.ses; e.seat[i] = this.room(false); e.p[i] = D.PART.parked; e.tp[i] = ms; this.lift(i); this.tell(i, 0, true); }
  // his kart is put somewhere else: where it was does not count any more, and what is still on its way here from there does not either (this.up = since when)
  lift(i) { this.Z[i] = null; this.V[i] = 0; this.up[i] = this.now; }
  // where everybody stands at the beginning: [lane, place, y]. Who has parked after the last race stands there still, and nobody parks exactly on the painted place: y = how far forward he really stands. The others get places that are free, with
  // the length of a kart to the next one in front and behind. Two can have come to stand on nearly the same spot (seen once, after a reload on the way home; how they got there has not been traced): now the rear one of the two moves back
  seats(R, n, seed) {
    const old = this.s.seat || {}, out = new Array(n).fill(null), has = (a) => out.some(b => b && b[0] === a[0] && b[1] === a[1]), room = (a) => !out.some(b => b && b[0] === a[0] && Math.abs((b[2] ?? spotY(b[1])) - spotY(a[1])) < 2), F = D.seats(n, seed).map(q => [q.lane, q.place]); for (const y of [true, false]) for (let i = 0; i < n; i++) { const a = i < R.length ? old['p' + R[i].p] || old['i' + R[i].id] : old['c' + (i - R.length)]; if (a && !out[i] && a.length > 2 === y && !has(a) && (y || room(a))) out[i] = a.slice(); if (y && i === n - 1) for (const l of [1, 2, 3]) { let y0 = 99; for (const b of out.filter(b => b && b[0] === l && b.length > 2).sort((p, q) => q[2] - p[2])) { if (y0 - b[2] < 1.93) b[2] = Math.max(41, Math.round(100 * (y0 - 2.04)) / 100); y0 = b[2]; } } }
    for (let p = 1; p < 9; p++) for (let l = 3; l > 0; l--) if (!F.some(a => a[0] === l && a[1] === p)) F.push([l, p]); for (let i = 0; i < n; i++) if (!out[i]) out[i] = F.find(a => !has(a) && room(a)) || F.find(a => !has(a)); return out;
  }
  stay() { const s = this.s, e = s.ses, o = s.seat = {}; if (e.p) e.p.forEach((p, i) => { if (p !== D.PART.parked) return; const a = [e.seat[i][0], e.seat[i][1], ...(this.Z[i] ? [Math.round(this.Z[i][1] * 100) / 100] : [])]; if (i >= e.karts.length) return void (o['c' + (i - e.karts.length)] = a); o['p' + e.karts[i].p] = a; if (s.ids && s.ids[i]) o['i' + s.ids[i]] = a; }); }          // i...: he was away for so long that he counts as a new person, but his kart stands where it stood
  // ready for the next race: as soon as he stands in a lane. The countdown begins when all do
  next(q, on, now) { const s = this.s, e = s.ses, i = q.slot; if (i >= 0 && !e.out[i] && e.p[i] !== D.PART.parked || q.ready === on && !q.auto) return; q.ready = on; q.auto = false; if (e.th && on) { this.lobby(); this.count(now); } this.push(); }
  // whoever does not want to drive the lap back: his kart stands in a lane at once
  skip(q, now) { const s = this.s, e = s.ses, i = q.slot; if (!this.day_() || i < 0 || e.out[i] || e.p[i] !== D.PART.back && e.p[i] !== D.PART.in) return; this.park(i, now - s.t0); this.io.save(s); this.day(now); this.home_(now); }
  // somebody is back in the pits: the table does not wait for computer drivers any longer
  home_(now) { if (this.s.ph === 'race' && this.check(now)) this.push(); else this.plan(); }
  // Away for more than 15 s, and here again before the flag: he starts once more from the pits, with the laps he has
  again_(q, now) {
    const s = this.s, e = s.ses, i = this.day_() && s.ids && q.day ? s.ids.indexOf(q.id) : -1; if (i < 0 || !e.out[i] || now < s.t0 || s.ph === 'result' || e.mode === 'race' && (e.first || e.fin[i])) return false; e.out[i] = 0; e.karts[i] = { p: q.p, name: q.name, look: wear(q) }; Object.assign(q, { slot: i, ready: false, auto: false, abs: true, gone: now, keep: RULES.keep });
    e.seat[i] = this.room(true); e.tb[i] = 0; if (e.mode === 'quali') e.tw[i] = 0; e.tp[i] = now - s.t0; e.p[i] = e.mode === 'race' ? D.PART.race : D.PART.pits; this.lift(i); this.tell(i, 0, true); this.day(now); return true;
  }
  // ---------------------------------------------------------------- the clock
  tick() {
    const s = this.s, now = this.now + 2; let c = false; this.al = -1; this.tk = now;
    for (const [l, k] of this.link) if (!k.p && now - k.at > RULES.hello) { this.io.close(l, CLOSE.silent, 'no word'); this.link.delete(l); }
    for (const q of [...s.ppl]) if (q.abs && q.gone && now - q.gone >= q.keep) { if (this.busy() && q.slot >= 0 && !s.ses.out[q.slot]) { if (!this.day_() || s.ses.p[q.slot] !== D.PART.parked) s.ses.out[q.slot] = 1; if (q.left && s.ids) s.ids[q.slot] = ''; c = true; } if (!this.busy() || q.slot < 0 || !q.on) { if (!q.on) { s.ppl = s.ppl.filter(x => x !== q); this.seen.delete(q.p); } c = true; } if (q.on) { q.gone = 0; if (q.ready) q.abs = !!q.hid; else if (this.busy() && q.slot >= 0 && !s.ses.fin[q.slot]) q.ready = q.auto = true; q.slot = -1; } }
    if (c) { this.count(now); if (this.busy()) this.check(now); } const ph = s.ph; if (ph === 'count' && now >= s.t1) { this.start(now); c = true; } else if (ph === 'grid' && now >= s.t1) { s.ph = 'race'; s.t1 = s.t0 + 20e3 + s.ses.laps * RULES.lap; c = true; } else if ((ph === 'quali' || ph === 'race') && s.ph === ph) { if (this.check(now)) c = true; else if (this.day_()) { const n = s.ses.n; this.day(now); if (s.ph !== ph || s.ses.n !== n) return; } } else if (ph === 'result') { if (now >= s.t1) { this.lobby(); this.count(now); c = true; } else if (this.day_()) this.day(now); }
    if (c) this.push(); else this.plan();
  }
}
