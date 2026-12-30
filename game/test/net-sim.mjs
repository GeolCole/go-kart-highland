// Several computers in one program, in invented time: every client is a complete Net + NetRace, the line between them has delay, jitter and hold-ups. Used by the net-*.test.mjs files.
import { Net, LocalRoom } from '../src/net.js'; import { AiDriver, character, Rng } from '../src/ai.js'; import { encode, DEFAULT } from '../src/avatar.js'; import { wrapA } from '../src/track.js';
export class World {                                                 // clock and timers: a heap of things to do
  constructor(seed = 1) { this.t = 0; this.h = []; this.id = 0; this.dead = new Set(); this.s = seed; this.rnd = () => (this.s = (this.s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; }
  set(f, ms) { const e = { t: this.t + Math.max(0, ms), n: ++this.id, f }; const h = this.h; let i = h.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (h[p].t < e.t || h[p].t === e.t && h[p].n < e.n) break; h[i] = h[p]; i = p; } h[i] = e; return e; }
  clear(e) { if (e) e.f = null; }
  pop() { const h = this.h, r = h[0], e = h.pop(); if (h.length) { let i = 0; const n = h.length; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && (h[c + 1].t < h[c].t || h[c + 1].t === h[c].t && h[c + 1].n < h[c].n)) c++; if (e.t < h[c].t || e.t === h[c].t && e.n < h[c].n) break; h[i] = h[c]; i = c; } h[i] = e; } return r; }
  run(until, stop) { while (this.h.length && this.h[0].t <= until) { const e = this.pop(); this.t = Math.max(this.t, e.t); if (e.f) e.f(); if (stop && stop()) return true; } this.t = Math.max(this.t, until); return false; }
}
// c.cpu = invented computing time in ms (a slow computer: add to it in every step)
// a person: a computer driver sits at the "controller" of a human kart. o.touch(k, race, i): change his commands
// what a person sees: everybody alike. Computer drivers make way for persons (w.hum); two persons who are both driven by a computer driver here would otherwise stand and wait for each other
const NONE = new Uint8Array(24), alike = (w, f) => { const h = w.hum; if (h) w.hum = NONE; f(); if (h) w.hum = h; };
// the same for a whole race day (raceday.js): out of the pits, to the box, home into a lane. The person's kart has no driver of its own (race.js), so this one is lent to day.js wherever it leads a computer driver
export function dayHands(R, i, o = {}) {
  const d = new AiDriver(character(o.level || 'club', new Rng(77 + 13 * (o.n || 0))), 991 + 7 * (o.n || 0), i), q = R.karts[i], D = R.day; let st = 0, went = false;
  if (!R.lend) { const as = R.lend = (f) => { if (q.way !== 'human' || q.driver) return f(); q.driver = R.lent; try { return f(); } finally { q.driver = null; } }; for (const m of ['call', 'to', 'aimFor', 'adopt', 'sit', 'seat']) { const f = D[m].bind(D); D[m] = (j, ...a) => j === i ? as(() => f(j, ...a)) : f(j, ...a); } }
  R.lent = d; if (q.way === 'human') R.lend(() => D.adopt(i));
  return { drive: (k) => { if (R.w.go && !went) { went = true; if (R.mode === 'race') d.go(R.t); } if (!R.lend(() => D.drives(q, R.nstep)) && st++ % 4 === 0) { if (R.w.go) alike(R.w, () => d.drive(k, R.w, 4)); else d.hold(k, R.w); } if (o.touch) o.touch(k, R, i, d); } };
}
export function client(W, room, o = {}) {
  const skew = 1e5 * W.rnd() + 1e4 * (o.n || 0), drift = 1 + (W.rnd() - .5) * 1e-4, sys = { cpu: () => c.cpu, now: () => skew + W.t * drift, set: (f, ms) => W.set(() => { if (c.sleep) c.q.push(f); else f(); }, ms), clear: (e) => W.clear(e), socket: () => { if (c.down) { const w = { readyState: 0, send() {}, close() {} }; W.set(() => { if (w.onclose) w.onclose({ code: 1006 }); }, 30); return w; } return (c.ws = room.socket(o.line)); }, rnd: W.rnd }, c = { o, W, q: [], cpu: 0, m: [], wake() { c.sleep = false; const q = c.q, m = c.m; c.q = []; c.m = []; for (const f of q) f(); for (const f of m) f(); } };
  c.net = new Net({ sys, help: o.help, walls: o.walls, warm: !!o.warm, id: 'sim-person-' + (o.n || 0), url: 'http://x', day: o.day, yard: o.yard, control: (R, i) => { if (R.day) return dayHands(R, i, o); const d = new AiDriver(character(o.level || 'club', new Rng(77 + 13 * (o.n || 0))), 991 + 7 * (o.n || 0), i); let st = 0, went = false; return { drive: (k) => { if (R.w.go && !went) { went = true; if (R.mode === 'race') d.go(R.t); } if (st++ % 4 === 0) { if (R.w.go) alike(R.w, () => d.drive(k, R.w, 4)); else d.hold(k, R.w); } if (o.touch) o.touch(k, R, i, d); } }; } });
  const got = c.net.got.bind(c.net); c.net.got = (d) => { if (c.sleep) c.m.push(() => got(d)); else got(d); };       // a page that is asleep gets everything when it wakes up: first the timers, then the messages, as in a browser
  c.logs = []; c.net.on('phase', () => { const r = c.net.race; if (r && r !== c.r) { c.r = r; watch(c, r); } }); c.fps = o.fps || 60; let last = W.t; const f = () => { const dt = (W.t - last) / 1000, u = c.cpu; last = W.t; if (!c.sleep) { c.net.frame(dt); if (c.net.race) { if (o.each) o.each(c.net.race, c); if (!o.keepEv) c.net.race.ev.length = 0; } } W.set(f, Math.max(1000 / c.fps * (.9 + .2 * W.rnd()), c.cpu - u + 2)); }; W.set(f, 16 * W.rnd()); return c;
}
// write down every kart as this client sees it, every 16 physics steps, for the comparison with the truth
function watch(c, r) { const s = r.step.bind(r), L = c.log = { id: r.id, mode: r.mode, n: r.n, own: [], at: new Map(), r }; c.logs.push(L); r.step = () => { s(); if (r.nstep % 16 === 0) { const a = new Float64Array(r.n * 8); for (let i = 0; i < r.n; i++) { const z = r.karts[i].kart.z, c = r.con.touch; a.set([z[0], z[1], z[2], z[3], z[4], z[5], r.gone && r.gone[i] ? 2 : r.mine[i], c[i]], 8 * i); } L.at.set(r.nstep, a); } }; }
export function errors(A, B, id, filter) {                            // how far A's picture of B's karts is from the truth
  const a = A.logs.find(l => l.id === id), b = B.logs.find(l => l.id === id), out = []; if (!a || !b) return out; for (const [n, x] of a.at) { const y = b.at.get(n); if (!y) continue; for (let i = 0; i < a.n; i++) { const o = 8 * i; if (y[o + 6] !== 1 || x[o + 6]) continue; const dx = x[o] - y[o], dy = x[o + 1] - y[o + 1], c = Math.cos(y[o + 2]), s = Math.sin(y[o + 2]), e = { n, i, d: Math.hypot(dx, dy), al: dx * c + dy * s, ac: -dx * s + dy * c, h: Math.abs(wrapA(x[o + 2] - y[o + 2])), v: Math.hypot(y[o + 3], y[o + 4]), slide: Math.abs(Math.atan2(y[o + 4], Math.max(.5, Math.abs(y[o + 3])))), touch: y[o + 7] || x[o + 7] }; if (!filter || filter(e)) out.push(e); } } return out;
}
export const stats = (a) => { if (!a.length) return { n: 0, mean: 0, p95: 0, max: 0 }; const s = [...a].sort((x, y) => x - y); return { n: s.length, mean: s.reduce((x, y) => x + y, 0) / s.length, p95: s[Math.floor(.95 * (s.length - 1))], max: s[s.length - 1] }; };
export const lookOf = (i) => encode({ ...DEFAULT, number: 10 + i, kc1: i % 12 });
export { LocalRoom };
