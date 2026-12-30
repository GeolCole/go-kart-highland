// Racing over the network, the player's side: lobby, common clock, and a race engine in which some karts are driven on other computers. No DOM, no three.js, runs in node.
//
// How it works. Every computer runs the whole race (race.js) against the server's clock. It moves its own kart itself; the others arrive as states 15 times a second.
// A state is always a bit old when it arrives (40 to 200 ms). It is therefore moved on to NOW with the same physics, pedals and wheel as that driver held them, and the touches with its neighbours,
// whose paths of the last half second are kept. So both computers show the same situation at the same moment, nobody drives two metres behind his true place, and whoever touches somebody touches him on both screens.
// The rest of the error is taken out by a soft spring (no jump in place or speed), never into another kart that is touching.
import { Race, makeField, NAMES as DRIVERS } from './race.js';
import { DT, clamp } from './phys.js';
import { L, wrapA, plan, planAt, planH } from './track.js';
import { B, M, DS } from './lines.js';
import { SHAPE, sdf, sdfDir } from './contact.js';
import { PN } from './ai.js';
import { decode, encode, DEFAULT } from './avatar.js';
import { KART_COLOURS, kartHex, randomKart } from './kartlook.js';
import { Rub } from './assist.js';
import { LANES, Yard, inside, pastOut, spot } from './yard.js';
import { PART, HOLD, RULE, toPole, gateIn } from './raceday.js';
import * as Q from './netfmt.js';

export { newCode, cleanCode, cleanName } from './netfmt.js';
export const SERVER = 'https://kartaway.colebrown-nz.workers.dev';
export const INTRO = 3.6;                                            // s: the lights begin this much later than in race.js, time for a look along the grid
// The numbers behind it, found by measuring (test/net-drive.mjs, net-contact.mjs, net-pack.mjs):
export const NET = {
  w: 32, top: 3, calm: 2, topW: 4, far: 4,                           // the error is taken out by a spring (rad/s), but never faster than top (m/s) and topW (rad/s); calm (m/s) when none of my karts is near and it is less than .6 m; more than far (m) away: put there at once
  turned: .15,                                                       // a kart shown turned by more than this (rad) against the truth keeps the direction in which it moves (moved())
  stale: 1.5,                                                        // a state older than this (s) comes from a line that was stuck: the guess is better (take() works on no more than one second), and newer ones follow
  soon: 16,                                                          // physics steps between two states when hands or feet do something sudden
  per: 3, wide: 30,                                                  // so many karts that are not near mine are corrected in one picture; further away than this (m) every second state is enough
  hold: .45, rate: .4, line: .6,                                     // the guess until the next news: for so long (s) the pedals stay; he goes on turning the wheel for a moment (share), and follows the bend as the reference lap does (share)
  on: 4, ghost: 2, see: 1.2, back: 8,                                // drives on by himself: how firmly he keeps to the line (rad/s); after so long (s) without a driver or without news a kart is no obstacle any more and fades out; back again, it is solid when nobody will reach it, and it nobody, within so long (s), but after so long (s) at the latest
  pw: 2.3, edge: .7, nr: .5, ne: .3,                                 // rolls out to the side: how firmly (rad/s); so far from the wall in the end (m); the walls of the next so many seconds come first, with so much distance (m)
  block: .25, near: .07, turn: 1, gg: 1,                             // how fast (m/s) a correction may press a kart into a neighbour that is nearer than this (m), turning counted too; also between two karts of others
  rep0: .06, rep1: .18, soft0: .15, soft1: .40,                      // a kart shown so far (m) from its true place: its pushes count less, down to nothing, when they are repeated on the next state; and it touches others more softly, down to not at all
  shut: 20,                                                          // when a race is over the room says (seal). Only a page that has not heard from it for so long (s) does it by itself
  photo: 4, photos: 18, away: 15.5,                                  // my place at the finish waits for the news of those who were near me: so long (s) after my line speaks again, so long (s) in all; for somebody whose own line has died so long after that (RULES.keep: until then he may come back with a better time)
  miss: .25, part: .40, win: 140, old: 1,                            // a touch the other side did not feel: smallest push (m/s) and share of it that is handed over; physics steps round a touch that belong to it; what is older than this (s) is over
};

// ================================================================ the field: persons first, then computer drivers. Same names, colours and characters on every computer
export function fieldOf(e) {
  const man = (name, look, p) => { const a = look ? decode(look) : { ...DEFAULT }; return { kind: 'human', name, number: a.number, colour: kartHex(a.kc1), avatar: a, weight: 89, p }; }, ppl = e.karts.map(k => man(k.name, k.look, k.p));
  // full races keep their computer drivers for the whole evening, they stand in the pits between two races: dealt from fs for the persons of the first race (fk, only there when others are here now)
  const old = e.fk ? e.fk.map(k => man(k[0], k[1])) : ppl, f = makeField({ people: old, count: old.length + e.count - ppl.length, level: e.level, seed: e.fs || e.seed }).slice(old.length);
  let s = e.fs || e.seed; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; for (const q of f) { Object.assign(q.avatar, randomKart(rnd, q.colour)); q.colour = kartHex(q.avatar.kc1); }
  // whoever has come since then has his colour, number and name for himself: only the computer driver who had the same gets another one
  if (e.fk) f.forEach((q, i) => { const O = [...ppl, ...f.filter(x => x !== q)], A = [...ppl, ...f.slice(0, i)], a = q.avatar; if (A.some(x => x.colour === q.colour)) { const c = KART_COLOURS.findIndex(k => !O.some(x => x.colour === k[1])); if (c >= 0) { a.kc1 = c; if (a.kc2 === c) a.kc2 = c === 1 ? 2 : 1; q.colour = kartHex(c); } } if (A.some(x => x.number === q.number)) { let n = q.number; do n = n % 99 + 1; while (O.some(x => x.number === n)); q.number = a.number = n; } if (A.some(x => x.name === q.name)) q.name = DRIVERS.find(n => !O.some(x => x.name === n)) || q.name; });
  return [...ppl, ...f];
}

// ================================================================ one kart that is driven somewhere else
const RN = 512, SAVE = ['t', 'steps', 'hitN', 'hitX', 'hitY', 'jx', 'jy', 'jw', 'nHits', 'tHit', 'scrape', 'rub', 'roll', 'rollV', 'pitch', 'pitchV', 'axf', 'ayf', 'rpm', 'wsR', 'contact', 'contactSide', 'fnow'], KEPT = new Float64Array(SAVE.length), SP = new Float64Array(4), SQ = new Float64Array(4), PV = new Float64Array(9), DE = ['x', 'y', 'nx', 'ny', 'd', 'v'], DK = new Float64Array(6);
class Far {                                                          // qx qy qh = what the kart is still away from its true place, vx vy vh = how that changes. (ex ey eh belong to race.js, which adds them when drawing: 0 here)
  constructor() { this.last = -1; this.has = false; this.next = null; this.nextN = 0; this.thr = this.brk = this.steer = 0; this.rev = 0; this.rate = this.rat_ = this.p0 = this.cs_ = 0; this.in = -1; this.f = 0; this.on = false; this.ex = this.ey = this.eh = 0; this.qx = this.qy = this.qh = this.vx = this.vy = this.vh = 0; this.rn = new Int32Array(RN).fill(-1); this.rx = new Float64Array(RN); this.ry = new Float64Array(RN); this.rw = new Float64Array(RN); this.rh = 0; this.bl = 0; this.b = [0, 1, 2].map(() => ({ x: 0, y: 0, a: 0, v: 0 })); this.err = 0; this.side = 0; this.late = 0; this.pace = .93; this.run = false; this.bk = this.ta = this.sh = this.no = 0; this.ra = {}; this.rb = {}; this.fresh = false; this.soft = 0; this.rub = this.uh = null; this.at = []; this.said = []; this.miss = this.redo = 0; this.put = this.tz = -9999; this.pit = false; this.pt = null; this.fr = -9999; this.stop = 0; this.nr = 0; this.gt = 0; this.nw = this.ba = 0; }          // nw, ba = steps with the nose at the wall and backwards, only guessed (onward); nr = one of my karts is near; gt = when the state that waits (next) arrived; fr = when it was a ghost here for the last time; stop = where it comes to rest when nobody drives it (station, m); put = when the server has put this kart into a lane; tz = when his driver was back after an absence; pit = he came back from the pits in the middle of the race and is not on the track yet; pt = the part that was said last
  off() { return this.on ? Math.hypot(this.qx, this.qy) + .5 * Math.abs(this.qh) : 0; }                                     // how far it is shown from its true place, m
  // a push this kart got here, at physics step n (world axes, m/s and rad/s)
  push(n, x, y, w) { const p = (this.rh + RN - 1) % RN; if (this.rn[p] === n) { this.rx[p] += x; this.ry[p] += y; this.rw[p] += w; return; } const h = this.rh; this.rn[h] = n; this.rx[h] = x; this.ry[h] = y; this.rw[h] = w; this.rh = (h + 1) % RN; }
}
const BLINK = 480, BIN = 10, NB = 128;                                            // pushes between two karts, added up in bins of 10 steps, for the comparison with the other side

// wheel angle that leads along the racing line at the distance e beside it (+ = left), looking `far` metres ahead
function steerTo(k, e, far) { const z = k.z, g = Math.floor((k.loc.s + far) / DS) % M, x = B.x[g] - B.ty[g] * e - z[0], y = B.y[g] + B.tx[g] * e - z[1]; return clamp(Math.atan(2.14 * Math.sin(wrapA(Math.atan2(y, x) - z[2])) / Math.max(1, Math.hypot(x, y))), -.45, .45); }

// wheel angle that follows the track: the reference lap's, corrected so that the kart moves y metres to the left, W = how firmly (rad/s). Good to a few decimetres all round the track, at any pace
function follow(k, y, W) { const z = k.z, v = z[3], s = k.loc.s, q = Math.max(4, v); return clamp(planAt(plan.steer, s + .06 * v) + clamp(1.05 * W * W / (q * q) * y, -.12, .12) - 1.9 * W / q * wrapA(z[2] + Math.atan2(z[4], Math.max(1, v)) - planH(s)), -.5, .5); }

// distance between two karts, its direction (world, from a to b) and the lever arms of that point; > 0 apart
const GAP = { d: 0, x: 0, y: 0, a: 0 };
const ms = (t) => Math.round(1000 * t) / 1000;
const over = (q) => q - clamp(q, -NET.turned, NET.turned);
// the poles of the two gates push only the karts of this page. On the page of its driver the pole was open, or he has felt it there; here it may be a moment behind, and a kart that is shown inside a pole would be thrown out of it on the other side
const poles = (y) => { const f = y.swing; if (!f.mine) { y.swing = function (k, g, T, o) { if (!k.other) f.call(this, k, g, T, o); }; y.swing.mine = 1; } };
// Who is a ghost by the rule of the race day is decided where the kart is driven, and its states say so (veil). Two pages that both go by the rule do not always agree (a kart that creeps and is shown a moment behind may be undecided for seconds), and then only one of two karts gives way and they stand inside each other. Only when that page is older than 0.10.4 and says nothing the rule is used here too
const veil = (r, d) => { const f = d.ghosts; d.ghosts = function (i, w, a, k) { const g = r.N[i].f & Q.F.veil ? 1 : 0; if (r.mine[i] || !g && !r.sure[i]) return f.call(this, i, w, a, k); if (g !== w.g) { w.g = g; r.ev.push({ k: 'ghost', i, on: g }); this.sort(); } }; };
const bay = (a) => { if (!(a[2] > 40 && a[2] < 63)) return null; const q = LANES[a[0] - 1]; return { x: q.at(a[2]), y: a[2], h: q.h }; };          // where the kart with the seat [lane, place, y] really stands (nobody parks as exactly as the places are painted). Without y: null, on the painted place
function gapOf(a, b) {
  const ca = Math.cos(a[2]), sa = Math.sin(a[2]), cb = Math.cos(b[2]), sb = Math.sin(b[2]), dx = b[0] - a[0], dy = b[1] - a[1]; let best = 9;
  for (let s = 0; s < 2; s++) { const c1 = s ? cb : ca, s1 = s ? sb : sa, c2 = s ? ca : cb, s2 = s ? sa : sb, ox = s ? dx : -dx, oy = s ? dy : -dy; for (let k = 0; k < SHAPE.n; k++) { const wx = SHAPE.x[k] * c1 - SHAPE.y[k] * s1 + ox, wy = SHAPE.x[k] * s1 + SHAPE.y[k] * c1 + oy, px = wx * c2 + wy * s2, py = -wx * s2 + wy * c2; if (px > 1.6 || px < -1.6 || py > 1.2 || py < -1.2) continue; const d = sdf(px, py); if (d < best) { best = d; const g = s ? 1 : -1, x = GAP.x = g * (sdfDir[0] * c2 - sdfDir[1] * s2), y = GAP.y = g * (sdfDir[0] * s2 + sdfDir[1] * c2), rx = s ? wx : wx + dx, ry = s ? wy : wy + dy; GAP.a = rx * y - ry * x; } } }
  GAP.d = best; return GAP;
}

// ================================================================ the race
export class NetRace extends Race {
  // o: as Race, plus me (own kart or -1), id (number of this part of the session), time() = s since the start by the server's clock, send(data), say(object)
  constructor(o) {
    super(o); const n = this.n, C = this.con; this.me = o.me ?? -1; this.id = o.id || 0; this.time = o.time; this.out_ = o.send || (() => {}); this.say = o.say || (() => {}); this.control = o.control || null; this.cpu = o.cpu || (() => performance.now()); this.warm = !!o.warm; this.mine = new Uint8Array(n); this.helped = new Uint8Array(n); this.walled = new Uint8Array(n); this.gone = new Uint8Array(n); this.absent = new Uint8Array(n); this.sure = new Uint8Array(n); this.N = this.karts.map(() => new Far()); this.sent = -999; this.nsent = 0; this.touch = new Map(); this.push_ = []; this.felt = { t: new Int32Array(n * n * NB).fill(-1), v: new Float64Array(n * n * NB * 3) }; this.stat = { got: 0, over: 0, late: 0, jump: 0, given: 0, steps: 0, soon: 0 }; this.lost = this.idle = this.alone = this.heir = false; this.tard = null; this.tw = 0; this.fin = null; this.dumb = -1e9; this.net = null; this.cmd0 = { steer: 0, thr: 0, brk: 0, x: 6, n: 0 }; this.turn = 0; this.quota = 99; this.e_ = new Float64Array(n); this.hung = 0; this.at0 = 0; for (const q of this.karts) { q.way = ''; q.far = false; q.wh = -9; const k = q.kart; k.rub = k.rubV = k.rubY = 0; }      // all there from the start: an object that grows later makes the browser translate the code again
    if (this.day) { poles(this.day.yard); veil(this, this.day); this.look(true); } else if (this.mode === 'quali') { this.grid.forEach((i, j) => { const S = -150 - Math.min(28, 420 / n) * j; this.put(i, S, 0, 9.5); this.karts[i].S0 = S; }); this.look(true); } else if (this.mode === 'race') { this.tL = this.tL.map(t => t + INTRO); this.tGo += INTRO; }
    // Every push between two karts goes through here. Pushes on the others are kept, so that they survive the next state that was sent before the touch. The further a kart is shown from its true place
    // (after a hold-up), the less its touches count: nobody is hit by a kart that is not there
    C.own.fill(1); const pair = C.pair, K0 = C.p.k; C.pair = (q, i, j, KA, KB, ...r) => {
      if (i >= n || j >= n) return pair.call(C, q, i, j, KA, KB, ...r);          // a parked kart that belongs to nobody
      const e = Math.max(this.mine[i] ? 0 : this.N[i].off(), this.mine[j] ? 0 : this.N[j].off()), f = e < NET.soft0 ? 1 : (NET.soft1 - e) / (NET.soft1 - NET.soft0); if (f <= 0) return; C.p.k = K0 * f; const a = KA.z, b = KB.z, a3 = a[3], a4 = a[4], a5 = a[5], b3 = b[3], b4 = b[4], b5 = b[5]; pair.call(C, q, i, j, KA, KB, ...r); C.p.k = K0;
      if (a[3] !== a3 || a[4] !== a4 || b[3] !== b3 || b[4] !== b4) { this.pushed(i, j, a, a[3] - a3, a[4] - a4, a[5] - a5, e); this.pushed(j, i, b, b[3] - b3, b[4] - b4, b[5] - b5, e); } };
    for (let i = 0; i < n; i++) this.kind(i, 'remote'); this.n0 = 0; const P = o.from; if (P && P.N) { for (let i = 0; i < n; i++) { this.N[i].pace = P.N[i].pace; if (P.gone[i]) { this.gone[i] = 1; C.off[i] = 1; } } this.tard = this.day.a.map(a => { const s = a.slow; a.slow = 0; return s; }); this.ev = this.ev.filter(e => e.k !== 'slow' || e.i === this.me); }          // the second part of a race day: the same karts go on. tard = how long each one's throttle stays shut after the lights (too far over his line, not in his box): whoever moves a kart sees to it
  }
  pushed(i, j, z, du, dv, dw, e = 0) {
    const c = Math.cos(z[2]), s = Math.sin(z[2]), x = du * c - dv * s, y = du * s + dv * c, n = this.nstep, F = this.felt, b = Math.floor(n / BIN), p = (i * this.n + j) * NB + b % NB; if (F.t[p] !== b) { F.t[p] = b; F.v[3 * p] = F.v[3 * p + 1] = F.v[3 * p + 2] = 0; } F.v[3 * p] += x; F.v[3 * p + 1] += y; F.v[3 * p + 2] += dw;
    if (!this.mine[i]) { const g = e < NET.rep0 ? 1 : (NET.rep1 - e) / (NET.rep1 - NET.rep0); if (g > 0) this.N[i].push(n, x * g, y * g, dw * g); if (this.mine[j] && n - this.N[i].last < NET.hold / DT) { const k = j * 16 + i; let T = this.touch.get(k); if (!T) this.touch.set(k, T = { i: j, j: i, n0: n, n1: n, x: 0, y: 0, w: 0, v: 0, ax: 0, ay: 0, bx: 0, by: 0 }); T.n1 = n; T.x += x; T.y += y; T.w += dw; } }
  }
  hitsNow() { for (const e of this.con.ev) { const a = this.mine[e.i], T = this.touch.get(a ? e.i * 16 + e.j : e.j * 16 + e.i); if (T && e.v > T.v) { T.v = e.v; T.ax = a ? e.ax : e.bx; T.ay = a ? e.ay : e.by; T.bx = a ? e.bx : e.ax; T.by = a ? e.by : e.ay; } } super.hitsNow(); }

  // ---------------------------------------------------------------- who moves which kart
  // kart.help = driving help, kart.soft = softer tyre walls in use right now (help.js and assist.js set them on the own kart); helped, walled = the most of it so far
  helps(i, h, w) { if (h > this.helped[i]) this.helped[i] = h; if (w > this.walled[i]) this.walled[i] = w; return h << Q.F.help | w << Q.F.walls; }
  kind(i, kind, sp = {}) { super.setKind(i, kind, sp); this.con.own[i] = 1; const q = this.karts[i], N = this.N[i], m = kind === 'remote' ? 0 : 1; q.net = m ? null : N; q.kart.other = 1 - m; if (m && !this.mine[i]) { N.on = false; q.kart.rev = 0; q.kart.cmd.brk = 0; N.soft = 0; this.rub(N); q.kart.help = q.kart.soft = 0; } if (!m && this.mine[i]) { const k = q.kart, c = k.cmd; N.has = this.nstep > 0; N.last = N.in = this.nstep; N.next = null; N.thr = c.thr; N.brk = c.brk; N.steer = c.steer; N.rate = 0; N.cs_ = c.steer; N.rev = k.rev; N.late = 0; N.side = 0; N.fresh = false; N.p0 = planAt(plan.steer, k.loc.s); N.qx = N.qy = N.qh = N.vx = N.vy = N.vh = 0; N.on = false; } const was = this.mine[i]; this.mine[i] = m; if (m) q.kart.walls = true; if (m && !was) { N.said.length = 0; N.pt = null; if (N.redo) { const l = Math.floor(this.S[i] / L), c = q.laps.length; q.lap = l < 0 ? -1 : Math.max(c, Math.min(l, c + 1)); N.redo = 0; } this.owe(i); } if (this.tard && m !== was) this.day.a[i].slow = m ? Math.max(0, this.tard[i] - (this.w.go ? this.t - this.tGo : 0)) : 0; }
  setKind(i, kind, sp) { this.kind(i, kind, sp); }
  // after every message about the room: v = the message, p = my number
  owners(v, p) {
    const e = v.ses; this.alone = !v.ppl.some(q => q.p !== p && q.slot >= 0 && q.on && !q.abs); for (let i = 0; i < this.n; i++) { const k = e.karts[i], q = k && v.ppl.find(x => x.p === k.p && x.slot === i), act = !!q && q.on && !q.abs, own = e.out[i] ? 0 : act ? q.p : v.sim, m = own !== 0 && own === p, w = m ? i === this.me && act ? 'human' : k ? 'park' : 'ai' : 'remote', D = own && v.ppl.find(x => x.p === own); this.sure[i] = D && D.day > 1 ? 1 : 0; { const a = k && !act ? 1 : 0; if (a && !this.absent[i] && this.nstep - this.at0 < 480) this.N[i].ta = this.nstep - NET.ghost / DT - 1; if (!a && this.absent[i]) this.N[i].tz = this.nstep; if (i === this.me && a !== this.absent[i]) { if (a) this.tw = v.now; else if (v.now - this.tw > 1000 * NET.ghost - 150) this.N[i].sh = 1; } this.absent[i] = a; }          // (tw: my page was asleep or my line stuck, and I hear only now that I was absent and that I am back: for the others I am a ghost, so I am one here as well until nobody is near)
      if (e.out[i] && !this.gone[i]) this.vanish(i); else if (this.day && !e.out[i] && this.gone[i]) this.sit(i, e.p[i], e.tp[i] / 1000, e.seat[i]);
      const was = this.karts[i].way || 'remote'; if (w === was) continue; this.karts[i].way = w; if (w === 'human') { const c = this.control ? this.control(this, i) : {}; this.kind(i, c.kind || 'human', { drive: null, input: null, ...c }); } else if (w === 'park') { const N = this.N[i]; this.kind(i, 'human', { input: null, drive: (k) => this.roll(k, N, 1) }); } else this.kind(i, w); }
    const race = this.mode === 'race'; if (this.day && !race) this.parts(e); if (this.net && (v.ph === 'quali' || v.ph === 'race' || v.ph === 'result')) this.agree(e, v.ph !== 'result'); if (this.day && race) this.parts(e);          // (first the laps: nobody is on the lap back before he has finished)
  }

  // ---------------------------------------------------------------- race day: which part of it a kart is in (raceday.js PART). day.js finds the part of the karts I move, everybody else hears of it; wave, end of qualifying and lights come from the server
  // a row of the server's table, e = v.ses
  row(e, i) { const x = (t) => t ? t / 1000 : NaN; return { p: e.p[i], tp: e.tp[i] / 1000, tw: x(e.tw[i]), t0: x(e.tq[i]), tb: x(e.tb[i]), best: this.day.first && e.lap[i].length ? e.lap[i][0] / 1000 : null, miss: e.miss[i] }; }
  // {i, p, T, l, q, put}: another kart is in its next part, or somebody has been waved out (p = 1) or put into a lane (put)
  part_(m) {
    const D = this.day, i = m.i, t = m.T / 1000; if (!D || m.n !== this.id || !(i < this.n)) return; const w = D.K[i]; if (m.put) return this.sit(i, m.p, t, [m.l, m.q]); if (this.gone[i]) return; if (m.p === PART.called) { if (w.p === PART.pits) D.call(i, t); return; }
    if (this.mine[i]) { if (m.p === PART.parked && w.p === m.p) w.place = m.q; return; } const o = { p: m.p, tp: t }; if (m.p === PART.quali) o.t0 = t; if (m.p === PART.box) o.tb = t; if (m.l) { o.lane = m.l; o.place = m.q; } D.set(i, o);
  }
  // the server has put a kart into a lane: it skips the lap back, is not home yet although everybody waits, or comes back from the pits after its driver had been away (then it still has all its laps)
  sit(i, p, t, seat) {
    const D = this.day, q = this.karts[i], k = q.kart, N = this.N[i], was = this.gone[i]; if (was) { this.gone[i] = 0; delete k.step; } if (!was && !N.sh && i !== this.me) this.ev.push({ k: 'sit', i }); if (D.first || p === PART.race) { D.seat(i, seat[0], seat[1], D.first ? HOLD : q.laps.length * L + HOLD); if (!D.first) { q.lap = q.laps.length || q.lap; if (D.K[i].p !== p) D.set(i, { p, tp: t }); } } else { D.seat(i, seat[0], seat[1]); D.set(i, { p, tp: t, lane: seat[0], place: seat[1] }); }
    N.pit = p === PART.race; N.put = this.nstep; N.next = null; N.on = false; N.qx = N.qy = N.qh = N.vx = N.vy = N.vh = 0; N.last = N.in = this.nstep; N.thr = N.steer = N.rate = 0; N.brk = 1; N.run = false; N.no = N.sh = N.ta = 0; N.bk = was ? 0 : this.nstep + BLINK; N.pt = null; k.prev.set(k.z); this.con.off[i] = 0; this.con.loose(i); if (i === this.me) this.ev.push({ k: 'moved', i, d: 99 });
  }
  // the next race begins where the karts of the last one stand, to the centimetre: nobody parks as exactly as the seats are painted. Same lane and place = same kart, if the room knows where it stands (seat with y): a newcomer on a place that has become free stands on the painted one. A = Net.stood
  stay(A, seat) {
    const D = this.day; for (let i = 0; i < this.n; i++) { const w = D.K[i], s = A.find(x => !x.gone && x.lane === w.lane && x.place === w.place), k = this.karts[i].kart, o = spot(w.lane, w.place); if (!s || this.gone[i] || !seat[i] || seat[i][2] === undefined) continue; const z = s.q.kart.z; if (Math.hypot(z[0] - o.x, z[1] - o.y) > 1.6 || Math.abs(wrapA(z[2] - o.h)) > .6 || Math.abs(z[1] - seat[i][2]) > .4) continue; /* (the room says another place than the one where he stood here: seats()) */ k.place(z[0], z[1], z[2], 0); k.z[6] = z[6]; k.prev.set(k.z); this.base[i] = Math.round((HOLD - k.loc.S) / L) * L; this.S[i] = this.base[i] + k.loc.S; D.a[i].x = z[0]; D.a[i].y = z[1]; this.con.loose(i); } D.see(0); this.look(true);
  }
  // what has changed in the table of the karts I move is said to the others
  tellParts() { for (const e of this.ev) if (e.k === 'part' && !e.net) { e.net = 1; if (this.mine[e.i] && e.p !== PART.pits && e.p !== PART.called && e.p !== PART.race) this.sayPart(e.i, e.t); } }
  sayPart(i, t) { const w = this.day.K[i]; this.N[i].pt = [this.net ? this.net.opened : 0, this.nstep, w.p]; const m = { k: 'part', n: this.id, i, p: w.p, T: Math.max(0, Math.round(t * 1000)), ...(w.p >= PART.in ? { l: w.lane, q: w.place || 1 } : {}) }; this.say(m); if (this.net) this.net.part(m); }
  // after every message about the room: what I have missed, and what the server has not heard from me (the line was dead at that moment)
  parts(e) {
    const D = this.day, P = PART; if (D.first && e.tc && (!D.over || !D.fixed || D.fixed.join() !== e.grid.join())) D.close(e.tc / 1000, e.grid); for (let i = 0; i < this.n; i++) {
      if (this.gone[i]) continue; const w = D.K[i], p = e.p[i]; if (e.miss[i]) w.miss = 1; if (i !== this.me && p === P.parked && w.p === p && (w.lane !== e.seat[i][0] || w.place !== e.seat[i][1])) { this.sit(i, p, e.tp[i] / 1000, e.seat[i]); continue; }          // (my line was dead, on my page he has parked somewhere else)
      if (p === P.called && w.p === P.pits) D.call(i, e.tw[i] / 1000); else if (!this.mine[i]) { const r = this.row(e, i); if (r.p === P.called && w.p === P.out && w.S < 0) D.to(i, r.p, r.tp, true); else if (r.p !== w.p) { if (r.p >= P.in) { r.lane = e.seat[i][0]; r.place = e.seat[i][1]; } if (r.best === null) delete r.best; D.set(i, r); } else if (r.best !== null && w.best === null) D.set(i, { best: r.best, t0: r.t0 }); }
      else if (w.p !== p && w.p !== P.pits && w.p !== P.called && w.p !== P.race && (w.p > p || p === P.box || p === P.in)) { const s = this.N[i].pt; if (!s || s[0] !== (this.net ? this.net.opened : 0) || this.nstep - s[1] > 960) this.sayPart(i, w.p === P.quali ? w.t0 : w.tp); }
    }
  }
  // this page comes into a race day that is already running (loaded again): the clock jumps to the present, every kart into its part and to where the server has seen it last. W = message `way`
  enter(e, W) {
    const D = this.day, P = PART, S = W && W.S, Z = W && W.Z; this.skip(Math.max(this.time(), 2 * DT)); for (let i = 0; i < this.n; i++) {
      if (this.gone[i]) continue; const q = this.karts[i], k = q.kart, N = this.N[i], p = e.p[i], z = Z && Z[i], s = S && S[i] > -599 ? S[i] : null, r = this.row(e, i); N.pit = p === P.race && !!e.tp[i] && !!z && inside(z[0], z[1]); r.lane = e.seat[i][0]; r.place = e.seat[i][1]; const pits = p <= P.out || p >= P.in || N.pit, lie = p === P.box || p === P.set && s !== null && ((s % L) + L) % L > L - 60;
      if (p <= P.called || p === P.parked && !z) D.sit(i, r.lane, r.place, D.first ? HOLD : q.laps.length * L + HOLD, bay(e.seat[i])); else if (z && (pits || lie)) { k.place(z[0], z[1], z[2], 0); this.base[i] = Math.round(((s ?? HOLD) - k.loc.S) / L) * L; this.S[i] = this.base[i] + k.loc.S; } else if (s !== null) { this.put(i, s, 0, 8); this.S[i] = s; }
      q.lap = D.first ? Math.floor(this.S[i] / L) : Math.max(q.laps.length, Math.floor(this.S[i] / L)); if (this.day.first && p > P.called) { delete r.lane; delete r.place; D.K[i].lane = e.seat[i][0]; D.K[i].place = e.seat[i][1]; } if (r.best === null) delete r.best; D.set(i, r); if (p === P.box || p === P.set) { const a = D.a[i]; if (!(q.best !== null)) a.S0 = this.S[i] - 100; D.aimFor(i); } if (p <= P.called || p === P.parked) { N.no = N.sh = 0; this.con.off[i] = 0; }
    }
    // both gates as they stand on the other pages: a pole that was still shut here would lie across a kart that is just driving through, and could never open again
    D.see(0); const K = D.K, y = D.yard, o = K.some(w => !w.gone && (w.pz === 2 || w.pz === 1 && w.x > -38.4 && w.y > 66)), n = !D.first && K.some(w => !w.gone && (w.p === P.back && toPole(w.S) > -8 && toPole(w.S) < RULE.near || w.p === P.in && w.x > -49.5 && w.y < 34)) && gateIn(K, 1); y.out.put(o); if (o) D.og = { want: 1, t: NaN }; y.in.put(n);
    if (D.first && e.tc) D.close(e.tc / 1000, e.grid); this.look(true); this.ev = this.ev.filter(x => x.k !== 'part' && x.k !== 'wave' && x.k !== 'place' && x.k !== 'lane');
  }
  // a kart that stands where it belongs: in its lane or in its box. It needs no driver, is in nobody's way and never fades out
  quiet(i) { const p = this.day ? this.day.K[i].p : -1; return p === PART.pits || p === PART.called || p === PART.box || p === PART.parked; }
  // is this place in the pits? By the part of the kart: next to both gates the edge of the track is not sharp
  zone(i, x, y) { const p = this.day.K[i].p, N = this.N[i], k = this.karts[i].kart; if (p >= PART.warm && p <= PART.race && !N.pit || p === PART.back && y > 60 || !inside(x, y)) { N.pit = false; return 0; } const a = x > -38 && y > 66 && pastOut(x, y) > 0 ? 2 : 1; return a === 2 && k.pz === 0 && N.has ? 0 : a; }
  // the kart is at z now: tell its physics whether it is on the track or in the pits
  ground(i, k, far) { const z = k.z, a = this.day ? this.zone(i, z[0], z[1]) : 0; if (!a) { const w = k.pz; if (w) { k.pz = 0; k.cap = 1; k.yd.fresh(k); } if (w || far) k.loc.reset(z[0], z[1]); else k.loc.update(z[0], z[1]); } else if (a !== k.pz) { if (a === 2) k.loc.reset(z[0], z[1]); k.yd.put(k); } else if (a === 2) k.loc.update(z[0], z[1]); }

  // on the way out: is anything of the kart, as it is shown here, still in the mouth? Then the edge of the track is no wall for it. It may be shown a little behind the place where it really is, and the wall would throw it onto the track
  mouth(i, k) { const N = this.N[i]; if (this.day.K[i].p === PART.out || k.pz === 2) N.mo = true; else if (N.mo && k.yd.onTrack(k)) N.mo = false; return N.mo === true; }

  // his driver has gone for good: no kart any more, for nobody. If it is still to be seen, it blinks for half a second first
  vanish(i) { const q = this.karts[i], k = q.kart, N = this.N[i]; this.gone[i] = 1; if (!N.sh) N.bk = this.nstep + BLINK; this.con.off[i] = 1; k.z[3] = k.z[4] = k.z[5] = 0; k.prev.set(k.z); k.loc.e = 99; k.step = () => {}; if (this.day) { this.day.K[i].gone = true; this.day.sort(); } this.ev.push({ k: 'gone', i }); }
  // my connection is gone: the others see my kart roll out with the throttle off, so it does the same here. Alone with computer drivers it does not matter
  cut(b) { this.lost = b; if (!b) this.at0 = this.nstep; if (!b || this.alone || this.me < 0 || !this.mine[this.me] || this.karts[this.me].way !== 'human' || this.karts[this.me].done && !this.day) return; const N = this.N[this.me], q = this.karts[this.me], W = this.net; N.side = 0; if (b && !N.ta) N.ta = Math.max(1, this.nstep - (W ? Math.max(0, Math.round((W.sys.now() - W.heard - 1300) * .96)) : 0));          // (absent for the others: since the server has heard nothing for 1.3 s)
    q.way = 'park'; this.kind(this.me, 'human', { input: null, drive: (k) => this.roll(k, N, 1) }); this.con.own[this.me] = 0; }          // own = 0: the others are only a guess now, they cannot push it

  // ---------------------------------------------------------------- the others, one physics step
  remote(q) {
    const N = this.N[q.i], k = q.kart, z = k.z, c = k.cmd, age = (this.nstep - N.last) * DT; if (this.day) k.walls = !this.mouth(q.i, k) && !k.pz; if (this.day && !N.has) { c.steer = c.thr = 0; c.brk = 1; } else if (!N.has && this.mode === 'race' && this.w.go && k.z[3] > 1) this.roll(k, N, 0); else if (!N.has) { c.steer = this.mode === 'race' ? 0 : steerTo(k, 0, 6); c.thr = this.mode === 'race' ? 0 : .6; c.brk = this.mode === 'race' ? 1 : 0; } else if (age < NET.hold + N.late) this.hands(k, N, age); else if (N.run && !this.absent[q.i] && !(N.f & Q.F.menu)) this.onward(k, q.i, N); else this.roll(k, N, age); const U = this.rub(N, k); if (U) this.rubs(N, k, U, this.nstep - 1);
    if (!N.on) return; const w = NET.w; N.vx -= (2 * w * N.vx + w * w * N.qx) * DT; N.vy -= (2 * w * N.vy + w * w * N.qy) * DT; N.vh -= (2 * w * N.vh + w * w * N.qh) * DT; const V = N.vx * N.vx + N.vy * N.vy, top = N.nr || N.qx * N.qx + N.qy * N.qy > .36 ? NET.top : NET.calm; if (V > top * top) { const f = top / Math.sqrt(V); N.vx *= f; N.vy *= f; } if (N.vh > NET.topW) N.vh = NET.topW; else if (N.vh < -NET.topW) N.vh = -NET.topW; for (let j = 0; j < N.bl; j++) { const b = N.b[j], s = N.vx * b.x + N.vy * b.y + NET.turn * N.vh * b.a - b.v; if (s > 0) { const m = s / (1 + NET.turn * b.a * b.a / .119); N.vx -= m * b.x; N.vy -= m * b.y; N.vh -= NET.turn * m * b.a / .119; } }       // turning presses as well as sliding
    const dx = N.vx * DT, dy = N.vy * DT, dh = N.vh * DT; if (N.qh > NET.turned || N.qh < -NET.turned) this.moved(z, over(N.qh) - over(N.qh + dh)); N.qx += dx; N.qy += dy; N.qh += dh; z[0] += dx; z[1] += dy; z[2] += dh; if (Math.abs(N.qx) + Math.abs(N.qy) + Math.abs(N.qh) + .1 * (Math.abs(N.vx) + Math.abs(N.vy) + Math.abs(N.vh)) < 4e-4) { N.on = false; N.qx = N.qy = N.qh = N.vx = N.vy = N.vh = 0; } if (k.keep) k.keep();
  }
  // softer tyre walls: the rule of assist.js runs here for the kart of another driver too, otherwise it would bounce off the tyres here and slide along them on his own screen.
  // uh = what the rule knew, every 8 steps, during the last half second: the calculation from an arriving state up to now starts with it
  rub(N, k) { if (!N.soft) { if (N.rub) { N.rub.free(); N.rub = null; } return null; } if (!N.rub) { N.rub = new Rub(N.soft); N.rub.k = k; N.uh = []; } N.rub.mode = N.soft; return N.rub; }
  rubs(N, k, U, n) { if (!(n & 7)) N.uh[n >> 3 & 63] = [n, k.contact, k.contactSide, k.fnow, k.dent.nx, k.dent.ny, U.save()]; U.step(k); }
  rubAt(N, k, U, n) { const a = N.uh[n >> 3 & 63], D = k.dent; if (a && a[0] === n >> 3 << 3) { k.contact = a[1]; k.contactSide = a[2]; k.fnow = a[3]; D.nx = a[4]; D.ny = a[5]; U.load(a[6]); } else { k.contact = 0; U.load([0, 0, 0, 0, Math.hypot(k.z[3], k.z[4]), 0, 1, 0, 1]); } }
  // what his hands and feet do t seconds after the last state: the pedals stay; the wheel goes on turning for a moment, follows the bend ahead, and after a tenth of a second he begins to straighten up
  hands(k, N, t) {
    const c = k.cmd, z = k.z, g = t > .08 ? t - .08 : 0; c.thr = N.thr; c.brk = N.brk; k.rev = N.rev; let s = N.steer + NET.rate * .12 * N.rate * (1 - Math.exp(-t / .12)) + NET.line * (planAt(plan.steer, k.loc.s) - N.p0);
    if (g > 0 && z[3] > 2 && k.pz !== 1) s -= (N.steer - N.p0) * (1 - Math.exp(-g / .3)) + .25 * wrapA(z[2] + Math.atan2(z[4], z[3]) - planH(k.loc.s)) * Math.min(1, g / .15); c.steer = clamp(s, -.55, .55);
  }
  // Nothing new from a driver, but nobody has said that he is gone: a hold-up on the way, or my own line is dead. He drives on along the track, as fast for this place as he was, slowly back towards the racing line,
  // and round whoever is slower in front of him; whoever has somebody beside him keeps his lane (otherwise two guessed karts both take the middle and push each other across the track). His own computer does the same when it hangs
  onward(k, i, N) {
    if (k.pz) return this.stand(k); const c = k.cmd, v = k.z[3], w = this.w, a = k.loc.e, far = clamp(2.5 + .6 * v, 3, 9), g = Math.floor(k.loc.s / DS) % M, h = (g + Math.round(far)) % M; let V = Math.min(B.v[g], B.v[(g + Math.ceil(.5 * v)) % M]) * N.pace, e = a * .5; if (N.f & Q.F.done) V = Math.min(V, 8);
    let hi = 9, lo = -9, up = 9, dn = -9; for (let j = 0; j <= 12; j += 2) { const p = (g + Math.round(j / DS)) % M; if (B.hi[p] < hi) hi = B.hi[p]; if (B.lo[p] > lo) lo = B.lo[p]; }          // the walls of the next second: is there room beside him, all the way? If not, he stays behind, as everybody does
    for (let j = 0; j < this.n; j++) {
      if (j === i || !this.feels(i, j)) continue; let d = w.S[j] - w.S[i]; d -= Math.round(d / L) * L; const u = w.u[j], x = w.e[j], y = Math.abs(x - a), l = hi - x > 1.45, r = x - lo > 1.45; if (d < -1.9 || y > 3 || d > 2.6 + 1.6 * Math.max(0, v - u)) continue;
      if (!(a > x ? l : r) && d > -.2 && !(d > .8 && (l || r))) { V = Math.min(V, Math.max(1, u + d - 2.4)); if (d > .8) continue; } if (y > 1.45) { if (a > x) dn = Math.max(dn, Math.min(a, x + 1.75)); else up = Math.min(up, Math.max(a, x - 1.75)); } if (y > 1.75) continue;
      if (d < .8) { if (y < 1.6 && y > .7) e = a > x ? Math.max(e, x + 1.7) : Math.min(e, x - 1.7); continue; }
      if (l || r) e = l && (a >= x || !r) ? x + 1.75 : x - 1.75; if (y < 1.45 && d < 3.4) V = Math.min(V, Math.max(l || r ? 2 : 0, u + (d - 2.3)));
    }
    if (N.ba > 0) { N.ba--; const q = wrapA(k.z[2] - planH(k.loc.s)); if (Math.abs(q) < .2) N.ba = 0; c.thr = c.brk = 0; c.steer = clamp(1.5 * q, -.4, .4); k.rev = 1; return; }          // pushed round in my guessed world, with the nose at the wall: back a little, as he would do it, and on
    if (v < .6 && Math.abs(wrapA(k.z[2] - planH(k.loc.s))) > .35) { if (++N.nw > .5 / DT) { N.nw = 0; N.ba = 1.6 / DT; } } else N.nw = 0;
    e = Math.min(up, Math.max(dn, e)); c.steer = follow(k, clamp(e, Math.max(B.lo[g], B.lo[h]) + .3, Math.min(B.hi[g], B.hi[h]) - .3) - a, NET.on); c.thr = clamp((V - v) * 1.5, 0, 1); c.brk = clamp((v - V - .3) * .7, 0, .6); k.rev = 0;
  }
  // how fast he is, as a share of the best speed for this place. With the foot down he is as fast as the engine allows: that says nothing about him, unless it is more than thought
  pace(N, k, u, thr) { if (k.pz) { N.run = false; return; } N.run = u > 2; const q = clamp(u / B.v[Math.floor(k.loc.s / DS) % M], .7, 1); if (N.run && (thr < .9 || q > N.pace)) N.pace += (q - N.pace) * .08; }
  // His driver is gone: throttle off, over to one side of the track, off the racing line, and stop there after about four seconds. Where, is chosen once: how far a gentle to firm brake takes him (rolls), and there
  // the place with the most room beside the line that he can still reach. On the way the walls ahead are the limits of his course. The same rule on every computer
  roll(k, N, age) {
    if (k.pz) return this.stand(k); const v = Math.max(0, k.z[3]), s = k.loc.s, a = k.loc.e, g = Math.floor(s / DS) % M, c = k.cmd; let d;
    if (!N.side) {
      let best = -99; for (let x = 1 + v * v / 6.4, m = Math.max(x + 1, Math.min(3 + v * v / 2.9, 2 + 2.3 * v)), o = (x + m) / 2; x <= m; x += 1) for (const u of [1, -1]) {
        const y = this.side(g + Math.round(x / DS), u); if (u * y < .3) continue; let r = a, w = 0; for (let j = 2; j <= x; j += 2) { const q = (g + Math.round(j / DS)) % M, n = Math.max(B.lo[q] + .2, Math.min(B.hi[q] - .2, r + clamp(y - r, -.3, .3))), f = Math.abs(n - r) - .3; if (f > 0) w += f; r = n; }          // r = how far he gets, w = how much faster the walls press him over than he would go
        const z = Math.min(u * r, 2) - .3 * Math.abs(x - o) / o - w; if (z > best) { best = z; N.side = u; N.stop = (s + x) % L; }
      }
      if (!N.side) { N.side = 1; N.stop = (s + 3 + v * v / 4) % L; }
    }
    d = N.stop - s; d -= Math.round(d / L) * L; if (v > .7 && d > 3 + 2.6 * v) N.side = 0;          // (a wall or a push has taken its speed: from the next step on to a nearer place)
    const e = this.side(Math.floor(N.stop / DS), N.side || 1), F = v > 8 ? .16 : .16 + (8 - v) * .03; let up = 9, dn = -9;
    for (let j = 2, m = Math.min(Math.max(d, 4), 4 + 1.2 * v); j <= m; j += 2) { const q = (g + Math.round(j / DS)) % M, x = (B.hi[q] - NET.ne - a) / j, y = (B.lo[q] + NET.ne - a) / j; if (x < up) up = x; if (y > dn) dn = y; }
    const f = clamp(dn > up ? (dn + up) / 2 : clamp((e - a) / Math.max(2, .7 * d), dn, up), -F, F), q = Math.max(4, v); c.thr = 0; k.rev = 0; c.steer = clamp(planAt(plan.steer, s + .06 * v) + 1.9 * NET.pw / q * (f - wrapA(k.z[2] + Math.atan2(k.z[4], Math.max(1, v)) - planH(s))), -.5, .5);
    c.brk = v < .7 || d < .2 ? 1 : clamp((v * v / (2 * Math.max(.3, d - .2)) - .4 - .04 * v) / 5.4, 0, age < .7 ? .15 : .5);
  }
  side(g, u) { g %= M; return u > 0 ? Math.min(B.hi[g] - NET.edge, 2.5) : Math.max(B.lo[g] + NET.edge, -2.5); }          // the place beside the line on the left (u = 1) or right side of the track
  // My menu is open while the race goes on: call it with my kart in every step instead of my hands. It rolls along the track to the side, and two seconds later it is in nobody's way any more (see shades), until the menu is closed.
  // A kart that only stands beside the line will not do: the track is 3 to 4 m wide, two karts need 3
  stand(k) { const c = k.cmd; c.thr = 0; c.brk = .6; k.rev = 0; }          // in the pits nobody drives on by himself
  // can these two touch each other? Not somebody who has gone or is absent, not a ghost (race day: in his box), not one who has finished with one who still races
  feels(i, j) { const C = this.con; return !(C.off[i] || C.off[j] || C.gh[i] || C.gh[j] || C.lay[i] !== C.lay[j]); }
  rest(k) { const N = this.N[this.me]; if (!(this.nstep - N.r1 < 9)) { N.r0 = this.nstep; N.side = 0; } N.r1 = this.nstep; this.roll(k, N, (this.nstep - N.r0) * DT); }
  menu(i) { const N = this.N[i]; return i === this.me ? this.nstep - N.r1 < 9 : !this.mine[i] && (N.f & Q.F.menu) > 0; }
  // does this kart stand on purpose, or without a driver? Then no marshal comes by himself (race.js asks): everything but my own kart with me at the wheel, the menu closed and the line alive
  rests(i) { return i !== this.me || this.karts[i].way !== 'human' || !!this.lost && !this.alone || this.menu(i); }
  step() {
    super.step(); if (this.push_.length) this.give(); if (this.nstep % 8 === 0) this.blocks(); if (this.nstep % 240 === 0) this.con.wake(); if (this.nstep % 48 === 0) this.shades();
  }
  // (at0 = since when I am here, or here again: who is reported absent then has been so for a while)
  // A kart whose driver has been gone for two seconds or has his menu open for so long, or of which nothing has been heard for so long (my own line is dead), is a ghost: nobody can touch it, the computer drivers do not see it, it blinks for
  // half a second and is not drawn any more. When its driver is back it blinks again, and is solid as soon as it stands in nobody's way and nobody is about to drive into it, nor it into somebody (its owner decides that). The same rule on every computer, for my own kart too
  shades() {
    const n = this.nstep, C = this.con, K = this.karts, G = NET.ghost / DT; for (let i = 0; i < this.n; i++) {
      if (this.gone[i]) continue; const N = this.N[i]; if (C.off[i]) N.fr = n; if (this.absent[i] || i === this.me && this.lost && !this.alone || this.menu(i)) { if (!N.ta) N.ta = n; } else N.ta = 0; if (this.quiet(i)) N.ta = N.no = 0; const sh = N.ta && n - N.ta > G || !this.mine[i] && N.no || !this.mine[i] && N.has && n - N.last > G && (N.sh || !this.hung) && !this.quiet(i) ? 1 : 0;
      if (sh !== N.sh) { N.sh = sh; N.bk = n + BLINK; N.tb = n; } const said = !this.mine[i] && (N.f & Q.F.ghost) > 0; if (said && !sh && !C.off[i]) { C.off[i] = 1; C.wake(); N.bk = n + 240; continue; }          // said = his own computer still takes it for a ghost: then it is one here too
      if (sh || N.bk > n) { if (!C.off[i]) { C.off[i] = 1; C.wake(); } continue; } if (!C.off[i]) continue;
      const a = K[i].kart.z; let free = !said; for (let j = 0; free && j < this.n; j++) if (j !== i && !C.off[j]) { const b = K[j].kart.z, x = b[0] - a[0], y = b[1] - a[1]; if (x * x + y * y < 6 && gapOf(a, b).d < .05) free = false; else if (this.mine[i] && n - N.tb < NET.back / DT) { let d = this.S[i] - this.S[j]; d -= Math.round(d / L) * L; const v = d > 0 ? b[3] - a[3] : a[3] - b[3]; if (v > 1 && Math.abs(d) - 2 < v * NET.see) free = false; } } if (free) { C.off[i] = 0; C.wake(); } else N.bk = n + 240;
    }
  }
  // what the computer drivers see of a ghost: nothing (a kart that stands far away beside the track, now and in the seconds to come)
  look(first) {
    const K = this.karts, C = this.con, w = this.w, n = this.n; if (!this.e_) return super.look(first); let g = 0; for (let i = 0; i < n; i++) if (C.off[i]) { g++; this.e_[i] = K[i].kart.loc.e; K[i].kart.loc.e = 99; } super.look(first);
    if (g) for (let i = 0; i < n; i++) if (C.off[i]) { K[i].kart.loc.e = this.e_[i]; w.u[i] = 0; if (w.PE) w.PE.fill(99, i * PN, (i + 1) * PN); }
  }
  // the heading on the screen lags behind the true one (somebody spins, or was not heard of for a second): the speeds in z belong to the kart, so they are turned back by as much. Otherwise it would slide away across the track for a moment, at full speed
  moved(z, a) { const c = Math.cos(a), s = Math.sin(a), u = z[3]; z[3] = u * c - z[4] * s; z[4] = u * s + z[4] * c; }
  // would the way from where it is shown (x, y) to its true place lead right through another kart? Then it is put there at once, as if it were far
  thru(i, x, y, X, Y) { const a = X - x, b = Y - y, l = a * a + b * b; for (let j = 0; j < this.n; j++) { if (j === i || !this.feels(i, j)) continue; const z = this.karts[j].kart.z, p = z[0] - x, q = z[1] - y, u = p * a + q * b; if (u > 0 && u < l && Math.abs(p * b - q * a) < 1.1 * Math.sqrt(l)) return true; } return false; }
  // which correction would press a kart into one of mine? (120 times a second, only for karts that are being corrected and have one of mine beside them)
  blocks() { const K = this.karts, n = this.n; for (let i = 0; i < n; i++) { const N = this.N[i]; if (!N.on || this.mine[i]) continue; N.bl = N.nr = 0; const a = K[i].kart.z; for (let j = 0; j < n; j++) { if (!NET.gg && !this.mine[j] || j === i || !this.feels(i, j)) continue; const b = K[j].kart.z, dx = b[0] - a[0], dy = b[1] - a[1], g = dx * dx + dy * dy; if (g < 25 && this.mine[j]) N.nr = 1; if (g > 5.3) continue; const G = gapOf(a, b); if (G.d < NET.near && N.bl < 3) { const B = N.b[N.bl++]; B.x = G.x; B.y = G.y; B.a = G.a; B.v = NET.block; } } } }

  // a state arrived. r = decoded, n0 = the physics step it belongs to
  take(i, r, n0) {
    const q = this.karts[i], N = this.N[i], k = q.kart, z = k.z; if (this.mine[i] || n0 <= N.last && N.has) { this.stat.late++; return; } if (this.nstep - N.put < 2880 && Math.hypot(r.x - z[0], r.y - z[1]) > 4) { this.stat.late++; return; } this.stat.got++;          // (he has been put into a lane, but his own computer did not know it yet)
   
    const c = Math.cos(z[2]), s = Math.sin(z[2]), ox = z[0], oy = z[1], oh = z[2], ovx = z[3] * c - z[4] * s + N.vx, ovy = z[3] * s + z[4] * c + N.vy, ovh = z[5] + N.vh, st = this.nstep - n0, was = N.has, Z = r.f & Q.F.marshal; for (let j = 0; j < SAVE.length; j++) KEPT[j] = k[SAVE[j]] || 0; SP.set(k.spin); SQ.set(k.spinPrev); PV.set(k.prev); for (let j = 0; j < 6; j++) DK[j] = k.dent[DE[j]];
    N.last = n0; N.has = N.fresh = true; N.no = 0; N.thr = r.ct; N.brk = r.cb; N.steer = r.cs; N.rate = N.rat_; N.rev = r.f & Q.F.rev ? 1 : 0; if (r.f & Q.F.cheer && !(N.f & Q.F.cheer) && q.done && !(q.body.ch > 0)) this.happy(i, q, r.u, n0); N.f = r.f; this.helps(i, k.help = r.f >> Q.F.help & 3, N.soft = r.f >> Q.F.walls & 3); N.side = 0; N.late = r.f & Q.F.absent ? 9 : 0;
    z[0] = r.x; z[1] = r.y; z[2] = oh + wrapA(r.h - oh); z[3] = r.u; z[4] = r.v; z[5] = r.r; z[6] = r.st; z[7] = r.at; z[8] = r.ab; this.ground(i, k, !was || Math.hypot(r.x - ox, r.y - oy) > 12); if (this.day) k.walls = !k.pz && !N.mo && this.day.K[i].p !== PART.out; N.p0 = planAt(plan.steer, k.loc.s); this.pace(N, k, r.u, r.ct); const drv = N.run && !this.absent[i];
    let h = N.rh; for (let j = 0; j < RN; j++) { const p = (h + RN - 1) % RN; if (N.rn[p] <= n0 || N.rn[p] < 0) break; h = p; } const max = Math.min(st, 960); k.rev = N.rev; this.stat.steps += max;
    const U = this.rub(N, k); if (U) this.rubAt(N, k, U, n0); if (!Z) for (let j = 1; j <= max; j++) { if (j * DT < NET.hold + N.late) this.hands(k, N, j * DT); else if (drv) this.onward(k, i, N); else this.roll(k, N, j * DT); if (U) this.rubs(N, k, U, n0 + j - 1); k.step(); while (h !== N.rh && N.rn[h] <= n0 + j) { const c = Math.cos(z[2]), s = Math.sin(z[2]); z[3] += N.rx[h] * c + N.ry[h] * s; z[4] += -N.rx[h] * s + N.ry[h] * c; z[5] += N.rw[h]; h = (h + 1) % RN; } }
    for (let j = 0; j < SAVE.length; j++) k[SAVE[j]] = KEPT[j]; k.spin.set(SP); k.spinPrev.set(SQ); for (let j = 0; j < 6; j++) k.dent[DE[j]] = DK[j]; const err = Math.hypot(ox - z[0], oy - z[1]); N.err = err;
    const dark = N.sh && N.bk <= this.nstep && i !== this.me; if (err > NET.far || dark || err > .8 && i !== this.me && (this.con.off[i] || this.thru(i, ox, oy, z[0], z[1]))) { if (was && !dark) { this.stat.jump++; N.bk = this.nstep + BLINK; this.con.off[i] = 1; } if (was && i === this.me && err > 1) this.ev.push({ k: 'moved', i, d: err }); N.on = false; N.qx = N.qy = N.qh = N.vx = N.vy = N.vh = 0; k.prev.set(z); this.con.wake(); }
    else { const c = Math.cos(z[2]), s = Math.sin(z[2]); N.qx = ox - z[0]; N.qy = oy - z[1]; N.qh = wrapA(oh - z[2]); N.vx = ovx - (z[3] * c - z[4] * s); N.vy = ovy - (z[3] * s + z[4] * c); N.vh = ovh - z[5]; N.on = true; z[0] = ox; z[1] = oy; z[2] = oh; if (N.qh > NET.turned || N.qh < -NET.turned) this.moved(z, -over(N.qh)); k.prev.set(PV); if (k.pz !== 1) k.loc.update(ox, oy); if (k.keep) k.keep(); }
    this.base[i] = Math.round((r.S + (err < 60 ? (z[0] - r.x) * c + (z[1] - r.y) * s : 0) - k.loc.S) / L) * L; if (!was) { this.S[i] = this.base[i] + k.loc.S; q.lap = Math.max(Math.floor(this.S[i] / L), this.day && !this.day.first ? q.laps.length || -1 : -1); } q.far = !!(r.f & Q.F.done);
  }

  // he raises an arm on the lap back or in the lane (joy.js runs where he is driven; the cheer at the flag itself comes from the page, racing.js). Which movement it is there is not said: one of the same kind, chosen by the time
  happy(i, q, u, n) { const a = (n >> 4) % 10; q.body.cheer(u < .5 ? a < 4 ? 'both' : a < 7 ? 'tap' : 'fist' : q.place > 3 || a < 5 ? 'wave' : a < 8 ? 'fist' : 'tap'); }

  // ---------------------------------------------------------------- a touch: what the other side felt
  // Both computers work the touch out for themselves, at once. When it is over, each tells the owner of the other kart what it has given. Did he feel (nearly) the same, nothing happens; what he missed he gets now
  tell() { for (const [k, T] of this.touch) { if (this.nstep - T.n1 < 50 && T.n1 - T.n0 < 160) continue; this.touch.delete(k); if (!this.mine[T.i] || this.mine[T.j]) continue; if (Math.hypot(T.x, T.y) > .15) this.out_(Q.putHit({ ...T, race: this.id, n: T.n0, len: T.n1 - T.n0 })); } }
  feltIn(i, j, a, b) { const F = this.felt, o = { x: 0, y: 0, w: 0 }, p = (i * this.n + j) * NB, b1 = Math.floor(b / BIN); for (let q = Math.max(Math.floor(a / BIN), b1 - NB + 1); q <= b1; q++) { const s = p + ((q % NB) + NB) % NB; if (F.t[s] === q) { o.x += F.v[3 * s]; o.y += F.v[3 * s + 1]; o.w += F.v[3 * s + 2]; } } return o; }
  hit(h) {
    if (!this.mine[h.j] || this.mine[h.i] || !this.feels(h.i, h.j) || h.n < Math.max(this.at0, this.N[h.i].fr, this.N[h.j].fr) || this.nstep - h.n - h.len > NET.old / DT) return;          // (his page may still be driving in a world of its own; or I was not here then, or one of the two was a ghost here: a kick out of nowhere)
    const H = this.feltIn(h.j, h.i, h.n - NET.win, h.n + h.len + NET.win), l = Math.hypot(h.x, h.y); if (l < .01) return; const miss = l - (H.x * h.x + H.y * h.y) / l; this.stat.hits = (this.stat.hits || 0) + 1; if (this.onhit) this.onhit(h, H, miss, l); if (miss < Math.max(NET.miss, NET.part * l)) return; this.stat.given++;
    const f = Math.min(1, miss / l), dw = Math.abs(h.w - H.w) < Math.abs(h.w) || Math.abs(H.w) < .05 ? h.w - H.w : 0; this.push_.push({ i: h.j, j: h.i, x: h.x * f, y: h.y * f, w: dw, n: 24, m: 24 }); const k = this.karts[h.j].kart; if (h.v > k.hitN && l > .3) { k.hitN = h.v; k.hitX = h.bx; k.hitY = h.by; } if (Math.hypot(H.x, H.y) < .15 && h.v > .15) this.ev.push({ k: 'hit', i: h.i, j: h.j, v: h.v, t: this.t, x: k.z[0], y: k.z[1], ax: h.ax, ay: h.ay, bx: h.bx, by: h.by, far: 1 });
  }
  give() { for (let a = this.push_.length - 1; a >= 0; a--) { const P = this.push_[a], K = this.karts[P.i].kart, z = K.z, x = P.x / P.m, y = P.y / P.m, c = Math.cos(z[2]), s = Math.sin(z[2]), du = x * c + y * s, dv = -x * s + y * c; z[3] += du; z[4] += dv; z[5] += P.w / P.m; K.jx += du; K.jy += dv; K.jw += P.w / P.m; const F = this.felt, b = Math.floor(this.nstep / BIN), p = (P.i * this.n + P.j) * NB + b % NB; if (F.t[p] !== b) { F.t[p] = b; F.v[3 * p] = F.v[3 * p + 1] = F.v[3 * p + 2] = 0; } F.v[3 * p] += x; F.v[3 * p + 1] += y; F.v[3 * p + 2] += P.w / P.m; if (--P.n <= 0) this.push_.splice(a, 1); } }

  // ---------------------------------------------------------------- laps: everybody measures his own, the others are told
  // N.at[l] = when the kart crossed the line for the l-th time (s, l = 0 at the start of the race): as whoever has counted the lap says, otherwise as seen here
  since(i, l) { const a = this.N[i].at[l]; return a > 0 ? a : a < 0 ? this.tGo : this.tGo + (this.mode === 'race' ? .6 + Math.sqrt(1.2 + 2.4 * Math.max(0, this.grid.indexOf(i))) : 0) + this.karts[i].laps.slice(0, l).reduce((s, t) => s + t, 0); }
  pass(q, i, a, b, l) {
    if (this.day && this.day.first) {          // the race day before the lights: line, warm-up lap, line, qualifying lap, line. Only the last one ends a lap
      const D = this.day, t = this.t - DT * (b - l * L) / (b - a); if (this.mine[i] && !(l === 2 && q.laps.length)) return super.pass(q, i, a, b, l); q.owed = !this.mine[i] && l === 2 && !D.over && !D.K[i].miss ? { l: 1, S: 2 * L, a: q.t0, t } : null; q.lap = l; q.t0 = t; return;
    }
    const t = this.t - DT * (b - l * L) / (b - a), had = this.mode === 'race' && l > 0 && q.laps.length >= l; if (!had) this.N[i].at[l] = this.phase !== 'grid' ? t : -1; /* over the line before green: his lap counts from green */
    if (!this.mine[i]) { q.owed = l > 0 ? { l, a: q.t0, t } : null; q.lap = l; if (this.phase !== 'grid') q.t0 = had ? this.since(i, l) : t; return; }
    // somebody else has counted this lap already, while he was looking after my kart (my telephone was in the pocket): not once more. Otherwise I had two laps and the race was over for everybody
    if (had) { const d = q.done; q.done = true; super.pass(q, i, a, b, l); q.done = d; q.t0 = this.since(i, l); return; } super.pass(q, i, a, b, l);
  }
  // I take over a kart that has crossed the line on my screen after its driver or its computer had gone: nobody has counted that lap, so I do (otherwise it had to drive one more)
  owe(i) { const q = this.karts[i], o = q.owed; q.owed = null; if (!o || q.done || this.gone[i] || q.laps.length >= o.l) return; if (this.S[i] < (o.S || o.l * L)) { q.lap = o.S ? 1 : o.l - 1; q.t0 = o.a; return; } const t0 = q.t0; q.t0 = o.a; this.lapDone(q, i, o.t); q.t0 = t0; }
  // whoever has finished is placed by his time in thousandths, as the server counts it, on all pages alike; equal times: in the order of the list. In the qualifying of a quick race that is the time of the lap (the time since the start is known only to the page that drives the kart)
  before(a, b) { if (this.final) return this.final[a] - this.final[b]; const A = this.karts[a], C = this.karts[b]; if (A.done && C.done) return this.mode === 'race' ? C.laps.length - A.laps.length || ms(A.time) - ms(C.time) || a - b : this.day ? super.before(a, b) : ms(A.laps[0]) - ms(C.laps[0]) || a - b; return super.before(a, b); }
  lapDone(q, i, tl) {
    if (this.final) { if (this.mine[i] && !q.done && q.driver && !this.day) q.driver.cool(); return; }          // (the race is closed: nothing is counted any more. A computer driver who was still on his way drives on to the line, then he takes it easy)
    const n = q.laps.length, m = this.ev.length, t0 = q.t0; if (this.mode === 'race' && !q.done) { q.t0 = this.since(i, n); tl = ms(tl); }
    if (this.day && this.day.first) { q.t0 = 0; super.lapDone(q, i, ms(tl - t0)); q.t0 = t0; if (q.done && q.laps.length > n) q.time = tl; } else super.lapDone(q, i, tl);          // (first object of the race day: the lap counts in thousandths from the beginning, the order of the grid hangs on it)
    if (q.laps.length > n) { if (!(this.day && this.day.first)) this.whole(q, i, n, m); if (this.mode === 'race') this.N[i].at[n + 1] = tl; if (this.mine[i]) this.sayLap(q, i, tl); if (i === this.me) this.develop(m, tl); }
  }
  // The room and the other pages are told a time in whole ms, so the page that takes it counts it in whole ms as well: the lap, the best one, the time of the race and all that is worked out from them. Otherwise the same gap is +8.50 here and +8.51 there
  whole(q, i, n, m) { const T = q.laps[n] = ms(q.laps[n]), F = this.fastest; if (q.best !== null) q.best = ms(q.best); if (F && F.i === i && F.lap === n + 1) F.t = T; if (q.done) q.time = ms(q.time); for (let k = m; k < this.ev.length; k++) { const e = this.ev[k]; if (e.i !== i) continue; if (e.k === 'lap') { e.t = T; if (e.lap) e.lap.t = T; } else if (e.k === 'finish') e.t = q.time; } }
  // The race is over, says the room (R = its table): this list is the list, on every page and for good, whatever has happened here since. final[i] = place of kart i. What it has not counted, agree() has taken back
  seal(R) { if (this.final || this.mode !== 'race') return; const P = new Uint8Array(this.n); for (const r of R) P[r.i] = r.place; this.final = P; }
  // Photo finish: somebody close to me may have crossed the line before me, but the news of it is still on its way (two lines, up to half a second). So I am told my place only when everybody who was near me then (J) has been heard of after my own crossing,
  // and at once when nobody was near. Otherwise two persons would both read "1st". A line that is silent just then holds it up: his (until he is back) or mine (as long as "Connection lost" stands on the screen).
  // When my line was silent shortly before (dumb), the room must also have counted my own crossing (fin): somebody else may have looked after my kart then, and what the room has got from him counts.
  // NET.photo s at most after the last silence, NET.photos s in all. The longer nothing has been heard of a kart, the further away it may be in truth; and whoever is past the line here without his lap having been counted belongs to them in any case. m = events before my crossing, T = time of it
  develop(m, T) {
    if (this.mode !== 'race') return; for (let k = m; k < this.ev.length; k++) if (this.ev[k].k === 'finish' && this.ev[k].i === this.me) {
      const l = this.karts[this.me].laps.length, c = l * L, J = [], a = Math.max(0, this.t - T); for (let j = 0; j < this.n; j++) if (this.late(j, T) && (this.S[j] > c && this.karts[j].laps.length < l || Math.abs(this.S[j] - a * this.karts[j].kart.v - c) < 16 + 4 * (this.t - this.N[j].last * DT))) J.push(j);
      this.photo = { e: this.ev[k], T, J, n: this.nstep, m: this.nstep }; this.ev.splice(k, 1); return this.fix();
    }
  }
  // nothing at all has come in for a second: my own line is silent
  get deaf() { const N = this.net; return !!N && N.sys.now() - N.heard > 1000; }
  // nothing has been heard of him since T; or his line has died and somebody else looks after his kart: until he is back (and has had the time to say so) his own word may still come. Not for ever: whoever has been away for longer than NET.away is not waited for
  late(j, T) { const N = this.N[j], n = this.nstep; return !this.gone[j] && !this.karts[j].done && (this.absent[j] ? !N.ta || n - N.ta < NET.away / DT : !this.mine[j] && N.last * DT < T || n - N.tz < 1.2 / DT); }
  fix() {
    const F = this.photo, n = this.nstep; if ((this.lost || this.deaf) && !this.alone) F.m = n; const near = n - F.m < NET.photo / DT;
    if (this.phase !== 'over' && n - F.n < NET.photos / DT && (near && n - this.dumb < 6 / DT && this.fin && !this.fin[this.me] || F.J.some(j => (near || this.absent[j]) && this.late(j, F.T)))) return; this.photo = null; F.e.place = this.told = this.placeOf(this.me); this.ev.push(F.e); }
  // a kart of mine is past the line and nobody has counted the lap (the news of whoever looked after it came too late and was refused): after a second I do
  rules() {
    if ((this.lost || this.deaf || this.me >= 0 && this.absent[this.me]) && !this.alone) this.dumb = this.nstep; if (this.photo) this.fix(); const ph = this.phase; super.rules(); if (this.mode !== 'race' || !this.w.go || this.final) return;
    // One place says that the race is over: the room. Here everybody may have finished, or the time may be up, a moment sooner or later than there (or only in the world of a page whose line is dead)
    if (this.phase === 'over' && ph !== 'over' && this.net) { this.shut ||= this.nstep; if (this.nstep - this.shut < NET.shut / DT) { this.phase = ph; if (this.ev.length && this.ev[this.ev.length - 1].k === 'over') this.ev.pop(); } }
    for (let i = 0; i < this.n; i++) { const q = this.karts[i], N = this.N[i], n = q.laps.length; if (!this.mine[i] || q.done || this.gone[i] || q.lap <= n) { N.miss = 0; continue; } if (++N.miss < 12) continue; N.miss = 0; this.lapDone(q, i, N.at[n + 1] > 0 ? N.at[n + 1] : this.t - Math.max(0, this.S[i] - (n + 1) * L) / Math.max(4, q.kart.z[3])); q.t0 = this.since(i, n + 1); }
  }
  // N.said[c] = on which connection and when lap c was said
  sayLap(q, i, tl, c = q.laps.length) { const t = q.laps[c - 1], f = q.done && c === q.laps.length; this.N[i].said[c] = [this.net ? this.net.opened : 0, this.nstep]; this.say({ k: 'lap', n: this.id, i, c, t: Math.round(t * 1000), T: Math.round(tl * 1000), f: f ? 1 : 0, tot: Math.round((f ? this.mode === 'race' ? q.time : t : 0) * 1000), pen: q.penalty }); }
  // The server's list of laps is the one that counts. What it has and I have not, I take over (my line was dead when the news came). What I have of a kart of mine and it has not, I say once more
  // (my line was dead at the moment when I crossed the line); otherwise none of the following laps would count either. e = v.ses. Who has finished first comes first: his time decides who else has
  agree(e, on) {
    this.fin = e.fin; const G = this.mode === 'race' ? this.tGo : 0, T = (i) => e.at && e.at[i] > 0 ? e.at[i] : e.fin[i] ? Math.max(1, 1000 * (G - e.pen[i]) + e.fin[i]) : 0, F = (i) => e.fin[i] ? T(i) : Infinity, I = this.karts.map((_, i) => i).sort((a, b) => F(a) - F(b) || a - b);
    for (const i of I) {
      if (this.mode === 'race' && (!on || i !== this.me && !this.mine[i])) { const B = this.karts[i].laps, C = e.lap[i]; let k = 0; while (k < B.length && Math.round(1000 * B[k]) === C[k]) k++; if (k < B.length || this.karts[i].done && !e.fin[i]) this.undo(i, k); }
      const q = this.karts[i], A = e.lap[i], n = A.length, m = q.laps.length, S = this.N[i].said; if (this.gone[i] || !n && !m) continue;
      if (this.mode === 'race' && q.done && e.fin[i] && Math.round(1000 * q.time) !== e.fin[i]) { q.time = e.fin[i] / 1000; q.penalty = e.pen[i]; }          // (my line was dead at the finish: whoever looked after my kart has already counted it, a little earlier or later than I)
      if (n > m || e.fin[i] && !q.done) for (let c = Math.max(1, Math.min(m + 1, n)); c <= n; c++) this.far({ i, n: this.id, c, t: A[c - 1], T: c === n ? T(i) : 0, f: e.fin[i] && c === n ? 1 : 0, tot: e.fin[i], pen: e.pen[i], old: 1 });
      else if (on && this.mine[i] && (m > n || q.done && !e.fin[i])) { const a = Math.min(n + 1, m), x = S[a]; if (!x || x[0] !== this.net.opened || this.nstep - x[1] > 960) for (let c = a; c <= m; c++) this.sayLap(q, i, this.mode === 'race' ? this.since(i, c) : this.day ? this.day.K[i].t0 + q.laps[0] : this.t, c); }
    }
    if (this.mode === 'race' && this.phase === 'flag' && !e.first && !this.karts.some(q => q.done)) { this.phase = 'race'; this.tFlag = 0; }          // (the winner was one of those)
  }
  // My line was dead: my page drove the karts of the computer on in a world of its own and counted laps there. Whoever looked after them in the meantime knows better, the list of the server counts: the first k laps are right. Otherwise one of them
  // had finished for everybody while it was still on its way. (My own kart is another matter: I drive it, my laps are true. But once the race is closed only the list of the room is, for everybody)
  undo(i, k) {
    const q = this.karts[i], N = this.N[i], F = this.fastest; q.laps.length = k; q.best = k ? Math.min(...q.laps) : null; if (q.done) { q.done = false; this.leaderDone--; } N.at.length = Math.min(N.at.length, k + 1); q.owed = null; q.lap = Math.min(q.lap, k); q.t0 = this.since(i, k); N.redo = 1;
    if (F && F.i === i && F.lap > k) { this.fastest = null; this.karts.forEach((x, j) => x.laps.forEach((t, c) => { if (!this.fastest || t < this.fastest.t) this.fastest = { i: j, t, lap: c + 1 }; })); }
  }
  penal(i, sec, why) { if (this.mine[i]) super.penal(i, sec, why); }
  far(m) {
    const q = this.karts[m.i], tl = m.T / 1000; if (!q || m.n !== this.id || this.mine[m.i] && !m.old) return; if (m.c > q.laps.length) { const T = m.t / 1000; while (q.laps.length < m.c - 1) q.laps.push(T); q.laps.push(T); const best = q.best === null || T < q.best; if (best) q.best = T; const fast = this.fastest === null || T < this.fastest.t; if (fast) this.fastest = { i: m.i, t: T, lap: m.c }; this.ev.push({ k: 'lap', i: m.i, n: m.c, t: T, best, fastest: fast }); } q.penalty = this.mine[m.i] ? Math.max(q.penalty, m.pen || 0) : m.pen || 0; if (this.mode === 'race' && m.c === q.laps.length) { if (tl > 0) this.N[m.i].at[m.c] = tl; if (q.lap === m.c) q.t0 = this.since(m.i, m.c); }
    if (m.f && q.done && this.mode === 'race' && m.tot > 0) { q.time = m.tot / 1000; return; } if (!m.f || q.done) return; if (this.mode === 'race' && this.phase === 'race') { this.phase = 'flag'; this.tFlag = tl; this.ev.push({ k: 'flag', i: m.i }); } q.done = true; q.time = m.tot / 1000; this.leaderDone++; if (q.driver && !this.day) q.driver.cool(); if (this.day && this.day.first) { const w = this.day.K[m.i]; w.best = q.best; if (tl > 0) w.t0 = tl - q.best; } this.ev.push({ k: 'finish', i: m.i, place: this.day && this.day.first ? this.day.lap(m.i) : this.placeOf(m.i), t: q.time, laps: q.laps.length });
    // somebody of mine crossed the line after the winner, before the news arrived: he has finished as well
    if (this.mode === 'race') for (let i = 0; i < this.n; i++) { const x = this.karts[i], m = this.ev.length; if (this.mine[i] && !x.done && x.laps.length && x.t0 > this.tFlag) { x.done = true; x.time = ms(x.t0 - (this.t0 || 0) + x.penalty); this.leaderDone++; if (x.driver && !this.day) x.driver.cool(); this.ev.push({ k: 'finish', i, place: this.placeOf(i), t: x.time, laps: x.laps.length }); this.sayLap(x, i, x.t0); if (i === this.me) this.develop(m, x.t0); } }
  }

  // ---------------------------------------------------------------- one picture. The time comes from the server's clock; dt only makes it even
  frame(dt) {
    if (this.net) { this.net.present(); if (this.heir) return 0; } const t = this.time(), have = this.nstep * DT + this.acc; let go = 0; if (t > 0) { if (!this.nstep) { if (t > 1.5) this.skip(t); else go = t; } else { const d = t - have, e = d - dt, m = .04 + clamp(Math.abs(e) - .04, 0, .2); if (d > 2.5) { this.skip(t); go = 0; } else go = d > .3 ? d : d < -.4 ? .3 * dt : dt * (1 + clamp(e * 3, -m, m)); } }
    this.acc += go; let n = Math.floor(this.acc / DT); this.acc -= n * DT; const N = n; const back = N > 96 ? this.guess() : null; if (N > 96) this.hung = 4; else if (this.hung) this.hung--;          // after a hang the news of the others is waiting in the queue: a moment of patience
    this.contacts.length = 0; this.quota = NET.per; this.due(); const end = this.cpu() + 40; while (n > 0) { this.step(); if (!(--n & 15) && n && this.cpu() > end) { this.drop(n); n = 0; } } if (back) back(); if (N) { this.due(); this.tell(); if (this.day) this.tellParts(); this.flush(); } else if (t < -.3 && this.warm) rehearse(3); const u = clamp(this.acc / DT, 0, 1); for (let i = 0; i < this.n; i++) this.fill(i, u); return N;
  }
  // The computer was busy for more than a tenth of a second (a hiccup, a new picture in the graphics memory): nobody could steer in that time. The own hands are then guessed exactly as the others
  // guess them, and after half a second the kart just follows the track. Otherwise it would shoot straight on, off the track
  guess() {
    const q = this.karts[this.me]; if (!q || q.way !== 'human' || q.done && !this.day || !this.w.go) return null; const k = q.kart, c = k.cmd, N = this.N[this.me], d = q.drive; let j = 0; this.stat.stall = (this.stat.stall || 0) + 1;
    q.drive = () => {
      const t = j++ * DT; if (!t) { if (d) d(k, q); else if (q.input) q.input.command(k); N.thr = c.thr; N.brk = c.brk; N.steer = c.steer; N.rate = 0; N.rev = k.rev; N.p0 = planAt(plan.steer, k.loc.s); return; } if (t < NET.hold || k.z[3] < 3 && !k.pz) return this.hands(k, N, t); this.onward(k, this.me, N);
    };
    return () => { q.drive = d; };
  }
  // The computer cannot keep up (this happens before the browser has translated the code, or when it is busy with something else): what is too much for one picture is left out. The karts stand still for that moment,
  // but the clock is right and nothing piles up; catching up with everything would make each picture later than the one before
  drop(n) { this.nstep += n; this.t = this.nstep * DT; this.stat.drop = (this.stat.drop || 0) + n; }
  // the newest states are worked out: at once for the karts near mine, at most `per` a picture for the others, because each one costs a hundred physics steps and the computer drivers all come in one message
  due() {
    const n = this.n, m = this.me >= 0 ? this.karts[this.me].kart.z : null; this.turn = (this.turn + 1) % n; for (let a = 0; a < n; a++) {
      const i = (a + this.turn) % n, N = this.N[i]; if (!N.next || N.nextN > this.nstep || this.nstep - N.nextN > 480 && N.has && this.nstep - N.gt < 36) continue;          // (an old one: his line was stuck, so newer ones arrive in the same moment; wait two pictures for them)
      const z = this.karts[i].kart.z, d = N.has && m ? Math.abs(z[0] - m[0]) + Math.abs(z[1] - m[1]) : 0; if (d > 5) { if (this.quota <= 0 || d > NET.wide && N.nextN - N.last < 110) continue; this.quota--; } const r = N.next; N.next = null; this.take(i, r, N.nextN);
    }
  }
  // joined in the middle, or the page was asleep: the clock jumps to the present, the karts follow with their first state
  skip(t) { const g = this.phase === 'grid', was = this.nstep; this.nstep = this.at0 = this.dumb = Math.max(0, Math.floor(t / DT) - 1); if (this.photo) { this.photo.n += this.nstep - was; this.photo.m = this.nstep; } this.acc = 0; this.step(); if (g && this.mode === 'race' && this.phase !== 'grid') { this.t0 = this.w.tGo = this.tGo; let f = Infinity; this.karts.forEach((q, i) => { const n = q.laps.length; q.t0 = this.since(i, n); if (q.done && n) f = Math.min(f, q.t0); }); if (this.phase === 'race' && f < Infinity) { this.phase = 'flag'; this.tFlag = f; } } this.ev = this.ev.filter(e => e.k !== 'light' && e.k !== 'go'); this.N.forEach((N, i) => { N.has = false; N.last = N.in = -1; N.next = null; if (!this.mine[i] && !this.gone[i] && !this.quiet(i)) { N.no = N.sh = 1; N.bk = 0; this.con.off[i] = 1; } }); }          // not to be seen until it is known where they are
  // rough places from the server: karts of which nothing better is known are put on the line there
  places(S) { this.skip(Math.max(this.time(), 2 * DT)); for (let i = 0; i < this.n; i++) if (S[i] > -599 && !this.gone[i] && !this.N[i].next) { this.put(i, S[i], 0, 8); this.S[i] = S[i]; this.karts[i].lap = Math.floor(S[i] / L); } }
  // own kart, and those I move for others, 15 times a second; standing karts 3 times. A sudden move of hands or feet goes out at once (6 in a row, 3 a second in the long run): that is how a slide begins,
  // and the others should not hear of it a fifteenth of a second later
  flush() {
    const n = this.nstep, d = n - this.sent, c = this.me >= 0 && this.mine[this.me] ? this.karts[this.me].kart.cmd : null, C = this.cmd0; let soon = false; if (this.lost || this.idle) return;
    if (c && d >= NET.soon && d < Q.STEPS / Q.HZ && (Math.abs(c.brk - C.brk) > .15 || Math.abs(c.steer - C.steer) > .045 || Math.abs(c.thr - C.thr) > .3)) { const x = Math.min(6, C.x + (n - C.n) / 320); if (x >= 1) { C.x = x - 1; C.n = n; soon = true; this.stat.soon++; } } if (d < Q.STEPS / Q.HZ && !soon) return; if (c) { const k = this.karts[this.me].kart; this.pace(this.N[this.me], k, k.z[3], c.thr); C.brk = c.brk; C.steer = c.steer; C.thr = c.thr; }
    const I = []; let mv = false; for (let i = 0; i < this.n; i++) if (this.mine[i] && !this.gone[i]) { I.push(i); const k = this.karts[i].kart; if (k.v > .12 || k.cmd.thr > .02 || this.karts[i].marshal > 0) mv = true; } if (!I.length || !mv && d < 320) return;
    const b = new ArrayBuffer(Q.HEAD + I.length * Q.REC), v = new DataView(b); Q.head(v, I.length, this.id, n); let o = Q.HEAD; for (const i of I) { const q = this.karts[i], k = q.kart; let z = k.z; if (q.marshal > 0) { z = PV; z.set(k.z); const p = k.prev, c = Math.cos(z[2]), s = Math.sin(z[2]), x = (z[0] - p[0]) / DT, y = (z[1] - p[1]) / DT; z[3] = x * c + y * s; z[4] = -x * s + y * c; z[5] = wrapA(z[2] - p[2]) / DT; } Q.put(v, o, i, z, this.S[i], k.cmd, k.o[7], (q.done ? Q.F.done : 0) | (k.rev ? Q.F.rev : 0) | (q.marshal > 0 ? Q.F.marshal : 0) | (q.way === 'park' ? Q.F.absent : 0) | (i === this.me && this.menu(i) ? Q.F.menu : 0) | (q.body.ch > 0 ? Q.F.cheer : 0) | (i === this.me && this.con.off[i] ? Q.F.ghost : 0) | (this.day && this.day.K[i].g ? Q.F.veil : 0) | this.helps(i, k.help & 3, k.soft & 3)); o += Q.REC; }
    this.sent = !soon && d < 96 ? this.sent + Q.STEPS / Q.HZ : n; this.nsent++; this.out_(b);
  }
  got(v) { const n0 = v.getUint32(4, true), c = v.getUint8(1); if (v.getUint16(2, true) !== this.id || v.byteLength < Q.HEAD + c * Q.REC) return; for (let j = 0, o = Q.HEAD; j < c; j++, o += Q.REC) { const r = Q.get(v, o, R0); if (r.i >= this.n || this.mine[r.i]) continue; const N = this.N[r.i], d = n0 - N.in; if (d <= 0) { this.stat.late++; continue; } if (N.has && this.nstep - n0 > NET.stale / DT) { N.in = n0; this.stat.late++; continue; } N.rat_ = d < 200 ? clamp((r.cs - N.cs_) / (d * DT), -3, 3) : 0; N.in = n0; N.cs_ = r.cs; if (N.next && N.nextN <= this.nstep) this.stat.over++; if (!N.next) N.gt = this.nstep; N.next = N.next === N.ra ? N.rb : N.ra; Object.assign(N.next, r); N.nextN = n0; } }          // only the newest one is worked out, in the next frame
  // gone = there is no kart (any more); hide = not to be drawn in this picture, because it is blinking: on its way out or in, or when it had to be put more than a few metres away. So nobody sees a kart leap
  fill(i, u) { const s = super.fill(i, u), b = this.N[i].bk - this.nstep; s.hide = b > 0 && !(Math.ceil(b / 120) & 1) ? 1 : 0; s.gone = b > 0 ? 0 : this.gone[i] || this.N[i].sh; if (i === this.me) { s.hide = 0; s.gone = this.gone[i]; } s.away = this.absent[i]; s.me = i === this.me; return s; }
}
const R0 = {};

// ================================================================ the common clock: ask the server for the time, believe the quickest answers
export class Clock {
  constructor(now) { this.now = now; this.A = []; this.o = 0; this.goal = 0; this.ok = false; this.t = 0; this.rtt = 0; }
  add(c, s) { const t = this.now(), r = t - c; if (!(r >= 0 && r < 5000)) return; this.A.push({ r, o: s + .5 - (c + t) / 2, t }); this.A = this.A.filter(a => t - a.t < 90e3).slice(-40); const B = [...this.A].sort((a, b) => a.r - b.r), n = Math.max(1, Math.min(5, Math.floor(B.length / 3))); let q = 0; for (let i = 0; i < n; i++) q += B[i].o; this.goal = q / n; this.rtt = this.rtt ? this.rtt + (r - this.rtt) * .2 : r; if (!this.ok || !this.run || Math.abs(this.goal - this.o) > 80) { this.o = this.goal; this.ok = true; } }
  // server time in ms. While karts are moving the clock is only bent (6 ms a second), never set
  get server() { const t = this.now(), d = clamp(t - this.t, 0, 1000); this.t = t; if (this.run) this.o += clamp(this.goal - this.o, -.006 * d, .006 * d); return t + this.o; }
}

// ================================================================ the connection and the lobby
const KEY = 'highlands-net-1', uid = (rnd) => { let s = ''; while (s.length < 20) s += Math.floor(rnd() * 36 ** 6).toString(36).padStart(6, '0'); return s.slice(0, 20); };
const here = () => { const b = typeof __BOARD__ !== 'undefined' ? __BOARD__ : ''; return b || (typeof location !== 'undefined' && /^http/.test(location.protocol) ? location.origin : SERVER); };
// ================================================================ rehearsal
// Code that has never run is up to fifty times slower in every browser, and the racing lines have to be worked out once: on a slow machine the first seconds of the first race would stutter. So a small
// race is driven in secret while people are in the lobby, a few milliseconds at a time: six karts close together, one person, half of them "from other computers"
const twin = { r: null, done: false };
function rehearse(ms) {
  if (twin.done) return; let W = twin.r; if (!W) { W = twin.r = new NetRace({ karts: makeField({ people: [], count: 6, level: 'mixed', seed: 3 }), mode: 'quali', laps: 1, seed: 3, limit: 120, me: 0, id: 0, time: () => 0 }); for (let i = 0; i < W.n; i++) { W.kind(i, i % 2 ? 'remote' : 'ai'); W.put(i, -20 - 2.1 * i, i % 2 ? .4 : -.4, 9.5); } const d = W.karts[0].driver; W.kind(0, 'human', { drive: (k) => { if (W.nstep % 4 === 0) d.drive(k, W.w, 4); } }); const m = W.mine.slice(); W.out_ = (b) => { W.mine.set(m); const v = new DataView(b); if (v.getUint8(0) === Q.T_STATE) W.got(v); }; twin.swap = () => { W.mine.fill(1); W.flush(); W.mine.set(m); W.due(); W.tell(); W.touch.clear(); W.ev.length = W.contacts.length = 0; }; return; }
  const t = performance.now(); do { for (let j = 0; j < 4; j++) W.step(); if (W.nstep % 16 === 0) twin.swap(); for (let i = 0; i < W.n; i++) W.fill(i, .5); } while (W.nstep < 5000 && performance.now() - t < ms); if (W.nstep >= 5000) { twin.r = null; twin.done = true; }
}
export class Net {
  // day() -> true / false: this page can drive a full race (from the pits into the pits), and its driver wants one when he opens a room; without it every race is a quick one. yard() -> the pits (yard.js) to use
  // o: url (default: own address, from disk the live server), control(race, i) -> { input, drive } for the own kart, help() -> driving help of this driver, 0 to 3, walls() -> softer tyre walls, 0 to 2, sys (clock, timers, socket for tests), id
  constructor(o = {}) {
    this.sys = { now: () => performance.now(), set: (f, t) => setTimeout(f, t), clear: (h) => clearTimeout(h), socket: (u) => new WebSocket(u), rnd: Math.random, ...o.sys }; this.url = (o.url || here()).replace(/^http/, 'ws').replace(/\/$/, ''); this.control = o.control || null; this.ask = { help: o.help, walls: o.walls, day: o.day, yard: o.yard }; this.shown = null; this.due = false; this.stood = null; this.freed = 0; this.fn = {}; this.clock = new Clock(this.sys.now); this.st = 'off'; this.me = 0; this.room = null; this.race = null; this.ws = null; this.who = null; this.code = ''; this.tries = 0; this.heard = 0; this.way = null; this.count = { in: 0, out: 0, bytes: 0 }; this.id = o.id || this.ident(o.store); this.away_ = false; this.askHere = 0; this.res = null; this.light = !!o.light; this.warm = o.warm !== false; this.probe = null; this.slow = 0; this.opened = 0; this.told = new Map(); this.slot_ = -1;
  }
  ident(store) { let s = null; try { s = store || (typeof localStorage !== 'undefined' ? localStorage : null); const k = s && s.getItem(KEY); if (k && /^[\w\-]{8,40}$/.test(k)) return k; } catch (e) { s = null; } const k = uid(this.sys.rnd); try { if (s) s.setItem(KEY, k); } catch (e) { /* private window */ } return k; }
  on(ev, f) { (this.fn[ev] ??= []).push(f); return () => { this.fn[ev] = this.fn[ev].filter(x => x !== f); }; }
  emit(ev, a) { for (const f of this.fn[ev] || []) try { f(a); } catch (e) { console.error('net', ev, e); } }

  // ---------------------------------------------------------------- in and out
  join({ name, look, room = '' }) { this.leave(true); this.who = { name, look: typeof look === 'string' ? look : look ? encode(look) : '', help: this.level('help', 3), walls: this.level('walls', 2) }; this.code = Q.cleanCode(room); this.tries = this.slow = 0; this.probe = null; this.st = 'wait'; return new Promise(ok => { this.joined = ok; this.open(); }); }
  // a time limit. When the program itself has been standing still, timers come first and the answer is still waiting in the queue: then it gets another moment
  limit(ms, f) { const S = this.sys, t = S.now(); return S.set(() => { if (S.now() - t > ms + 300) S.set(f, 700); else f(); }, ms); }
  open() {
    const S = this.sys; let ws; this.shut(); try { ws = S.socket(`${this.url}/api/lobby/ws${this.code ? '?room=' + this.code : ''}`); } catch (e) { return this.gone('offline'); } this.ws = ws; ws.binaryType = 'arraybuffer'; this.hi = false; this.tOpen = this.limit(this.tries < 2 ? 4000 : 6000, () => { if (this.ws === ws && !this.hi) { this.slow++; this.shut(); this.gone('offline'); } });
    ws.onopen = () => { if (this.ws !== ws) return; this.opened++; this.heard = S.now(); this.text({ k: 'join', v: Q.PROTO, id: this.id, ...this.who, ...(this.ask.day ? { day: 2, full: !!this.ask.day() } : {}) }); this.burst = 9; this.beat(); }; ws.onmessage = (e) => { if (this.ws === ws) this.got(e.data); }; ws.onclose = (e) => { if (this.ws !== ws) return; this.ws = null; this.gone({ [Q.CLOSE.twice]: 'twice', [Q.CLOSE.full]: 'full', [Q.CLOSE.version]: 'version', [Q.CLOSE.left]: 'left' }[e.code] || 'offline'); }; ws.onerror = () => {};
  }
  shut() { const S = this.sys, w = this.ws; S.clear(this.tOpen); S.clear(this.tBeat); S.clear(this.tAgain); S.clear(this.tHelp); this.ws = null; if (w) try { w.onclose = w.onmessage = w.onerror = w.onopen = null; w.close(1000, 'bye'); } catch (e) { /* closed already */ } }
  // the connection is gone: try again, soon at first, unless the server said no
  gone(why) {
    const S = this.sys, was = this.st, stop = why === 'twice' || why === 'full' || why === 'version' || why === 'left'; S.clear(this.tOpen); S.clear(this.tBeat); if (this.race) this.race.cut(true); if (this.st === 'off') return; if (this.joined && !stop && !this.probe && !this.light) this.probe = this.peek(this.code);
    if (this.joined && (stop || this.tries >= 2 || this.slow >= 2)) { const f = this.joined, p = this.probe; this.joined = this.probe = null; this.st = 'off'; if (stop || !p) return f({ ok: false, why }); Promise.race([p, new Promise(r => S.set(() => r(null), 1500))]).then(q => f({ ok: false, why: q ? 'blocked' : 'offline' })); return; }
    if (stop) { this.st = 'off'; return this.emit('lost', { why, again: false }); } this.st = this.joined ? 'wait' : 'lost'; if (was === 'on') { this.since = S.now(); this.emit('lost', { why, again: true }); } const w = [250, 600, 1000, 1500, 1500, 1500, 2000, 3000][Math.min(7, this.tries++)] * (.8 + .4 * S.rnd()); this.tAgain = S.set(() => this.open(), w);
  }
  leave(quiet) { if (this.ws && this.hi) this.text({ k: 'leave' }); this.st = 'off'; this.shut(); this.joined = null; this.room = this.shown = null; this.due = false; this.race = null; this.me = 0; this.way = this.stood = null; this.freed = 0; this.res = null; this.told = new Map(); this.slot_ = -1; if (!quiet) this.emit('lobby', null); }
  text(o) { this.raw(JSON.stringify(o)); }
  raw(d) { const w = this.ws; if (!w || w.readyState !== 1) return false; if (typeof d !== 'string' && w.bufferedAmount > 6000) return false; this.count.out++; this.count.bytes += d.byteLength || d.length; w.send(d); return true; }                      // a stuck line: old states are of no use
  // ---------------------------------------------------------------- the player's wishes
  ready(b = true) { this.text({ k: 'ready', on: !!b }); }
  home() { this.text({ k: 'home' }); }                                 // full race: no lap back, my kart stands in a lane at once
  free() { this.text({ k: 'free' }); }                                 // full race: my kart stands in a lane, I go and do something else while the others are still on their way. It stays there
  go() { this.text({ k: 'go' }); }                                     // host: start in five seconds
  settings(o) { if (o) this.text({ k: 'set', ...(this.room ? this.room.set : Q.SET0), ...o }); return { ...(this.room ? this.room.set : Q.SET0), ...o }; }
  look(o) { if (o.name !== undefined) this.who.name = o.name; if (o.look) this.who.look = typeof o.look === 'string' ? o.look : encode(o.look); this.text({ k: 'look', ...this.who }); }
  // driving help and softer tyre walls of this driver: the others hear of it within a second when it changes
  level(k, max) { const f = this.ask[k], h = f ? Math.round(+f()) : 0; return h > 0 ? Math.min(max, h) : 0; }
  tellHelp() { const S = this.sys, w = this.who; S.clear(this.tHelp); if (this.st !== 'on') return; const h = this.level('help', 3), b = this.level('walls', 2); if (h !== w.help || b !== w.walls) { w.help = h; w.walls = b; this.text({ k: 'look', ...w }); } this.tHelp = S.set(() => this.tellHelp(), 800); }
  get nohelp() { const r = this.room; return !!r && !!(r.ses ? r.ses.nohelp : r.set.nohelp); }         // the host has switched driving help and softer tyre walls off for everybody. In a race: as it was at its start
  // the page goes into the background (true) or comes back (false). Call it from visibilitychange
  away(b) { this.away_ = !!b; if (this.st === 'lost' && !b) { this.tries = 0; this.sys.clear(this.tAgain); return this.open(); } if (this.st !== 'on') return; if (b) return this.text({ k: 'away' }); const R = this.room, here = () => { if (this.st === 'on' && !this.away_) this.text({ k: 'here' }); }; if (this.race && this.race.me >= 0 && R && (R.ph === 'quali' || R.ph === 'race') && R.sim && R.sim !== this.me) this.limit(1600, here); else here(); this.burst = 3; const t = this.sys.now(), w = this.ws; this.beat(); this.limit(2500, () => { if (this.ws === w && w && this.heard < t) { this.shut(); this.gone('offline'); } }); }

  // ---------------------------------------------------------------- what the server says
  beat() { const S = this.sys; S.clear(this.tBeat); if (!this.ws) return; const r = this.room, calm = !r || r.ph === 'lobby', t = S.now(), run = !calm && r.ph !== 'count', w = this.ws; if (this.hi && calm && this.burst <= 0) this.raw('ping'); else this.raw(Q.askTime(t)); if (this.burst > 0) this.burst--; if (this.burst <= 0) this.limit(run ? 3500 : 5000, () => { if (this.ws === w && this.heard < t) { this.shut(); this.gone('offline'); } }); this.tBeat = S.set(() => this.beat(), this.burst > 0 ? 130 : run ? 2000 : calm ? 20000 : 5000); }          // no answer in 3.5 s: the line is dead
  got(d) {
    this.count.in++; this.heard = this.sys.now(); if (typeof d !== 'string') { const v = Q.viewOf(d), t = v.getUint8(0); if (t === Q.T_STATE) { if (this.race) this.race.got(v); } else if (t === Q.T_TIME) this.clock.add(v.getFloat64(1, true), v.getFloat64(9, true)); else if (t === Q.T_HIT) { const h = Q.getHit(v); if (this.race && h.race === this.race.id) { this.race.hit(h); this.emit('hit', h); } } return; }
    if (d === 'pong') return; const m = JSON.parse(d); if (m.k === 'hi') { this.hi = true; this.me = m.p; this.sys.clear(this.tOpen); if (!this.clock.ok) { this.clock.o = this.clock.goal = m.now - this.sys.now(); } const back = this.st === 'lost'; this.st = 'on'; this.tries = this.slow = 0; if (this.warm && !this.light && !back) { const go = () => { if (twin.done || this.st === 'off' || this.race && this.race.nstep) return; rehearse(3); this.sys.set(go, 30); }; this.sys.set(go, 700); } if (this.race) this.race.cut(false); if (this.joined) { const f = this.joined; this.joined = null; f({ ok: true, me: m.p }); } if (back) this.emit('back', { after: this.sys.now() - this.since }); if (this.away_) this.text({ k: 'away' }); if (this.ask.help || this.ask.walls) this.tellHelp(); }
    else if (m.k === 'room') this.onRoom(m); else if (m.k === 'lap') { if (this.race) this.race.far(m); this.laps(m); } else if (m.k === 'part') { this.part(m); if (this.race) this.race.part_(m); } else if (m.k === 'way') { this.way = m.S; this.seen = m; } else if (m.k === 'no') this.why = m.why;
  }
  onRoom(m) {
    const was = this.shown; this.room = m; const e = m.ses; if (e && e.day && this.race && this.race.id === e.was && this.clock.server < m.t0) { this.due = true; this.news(m); return this.emit('lobby', this.lobby()); } this.shown = m; this.due = false; const slot = e ? (m.ppl.find(q => q.p === this.me) || {}).slot ?? -1 : -1; this.clock.run = !!e && (m.ph === 'quali' || m.ph === 'race'); if (was && was.ph !== m.ph && (m.ph === 'count' || m.ph === 'quali' || m.ph === 'grid')) { this.burst = 6; this.beat(); }
    if (e && !this.light && slot >= 0 && m.ph !== 'result' && (!this.race || this.race.id !== e.n)) this.build(m, slot); else if (this.race && e && this.race.id === e.n) this.race.owners(m, this.me); else if (e && e.day && !this.light && slot >= 0 && m.ph === 'result' && this.freed !== e.n) { this.freed = e.n; this.home(); this.free(); }          // (loaded again after the flag: he is in the lobby, his kart stands in a lane)
    if (m.ph === 'lobby' || m.ph === 'count') { this.way = null; if (this.race) { this.race.idle = true; if (this.race.day) this.stood = this.race.karts.map((q, i) => ({ i, me: i === this.race.me, gone: !!this.race.gone[i], lane: this.race.K[i].lane, place: this.race.K[i].place, q })); } this.race = null; } if (m.last && (!this.res || this.res.n !== m.last.n)) this.res = { n: m.last.n, rows: this.table(m.last, m.last.rows, true) };
    const inn = slot >= 0 && !e.out[slot]; if (this.slot_ >= 0 && !inn && m.ph !== 'result' && was && (was.ph === 'quali' || was.ph === 'grid' || was.ph === 'race')) this.emit('out', {}); const anew = inn && this.slot_ < 0 && !!e.day; this.slot_ = inn ? slot : -1; this.news(m); this.emit('lobby', this.lobby()); if (!was || was.ph !== m.ph || (was.ses && e && was.ses.n !== e.n) || anew) { this.emit('phase', { phase: m.ph, in: this.left, race: this.race, slot, day: !!e && !!e.day }); if (m.ph === 'grid') this.emit('grid', { order: e.grid, rows: this.table(e, e.q, false), race: this.race }); if (m.ph === 'result' && this.res) { if (this.race && e && this.race.id === e.n && this.res.n === e.n) this.race.seal(m.last.rows); if (this.race && !(this.race.day && this.race.phase === 'over')) { this.race.phase = 'over'; this.race.ev.push({ k: 'over' }); } this.emit('result', this.res.rows); } }
  }
  // who has come, left, lost his connection (told after a second and a half: most of them are back by then) or is back. For a line of text on the screen. Whoever has finished his race may go where he likes
  news(m) {
    const T = this.told, first = !T.size, how = (q, r) => { const e = r.ses; return e && q.slot >= 0 && r.ph !== 'lobby' && !(e.mode === 'race' && e.fin[q.slot]) ? e.out[q.slot] ? 'left' : q.abs ? 'away' : 'here' : q.on ? 'here' : 'left'; }, say = (k, p, name) => this.emit('people', { k, name, p }); T.set(this.me, { s: 'me', name: '' });
    for (const q of m.ppl) {
      if (q.p === this.me) continue; const s = how(q, m), o = T.get(q.p); if (!o) { T.set(q.p, { s: s === 'left' ? 'left' : 'here', name: q.name }); if (!first && s !== 'left') say('came', q.p, q.name); continue; } o.name = q.name; if (s === o.s) continue;
      if (s === 'here') { const w = o.s; o.s = s; if (w === 'left') say('came', q.p, q.name); else if (!q.abs) say('again', q.p, q.name); } else if (s === 'left' && q.slot >= 0) { o.s = s; say('left', q.p, q.name); }
      else if (!o.w) { o.w = true; this.sys.set(() => { o.w = false; const r = this.room, x = r && this.told === T && r.ppl.find(y => y.p === q.p); if (x && how(x, r) === s && o.s !== s) { o.s = s; say(s, q.p, x.name); } }, 1500); }
    }
    for (const [p, o] of T) if (p !== this.me && !m.ppl.some(q => q.p === p)) { T.delete(p); if (o.s === 'here' || o.s === 'away') say('left', p, o.name); }
  }
  build(m, slot) {
    this.aid = this.race ? [this.race.helped, this.race.walled] : null; const e = m.ses, race = e.mode === 'race', t0 = m.t0, old = race && e.day && this.race && this.race.id === e.was && this.race.me === slot ? this.race : null, z = old ? old.karts[slot].kart.z : null, x0 = z ? z[0] : 0, y0 = z ? z[1] : 0; if (old) old.idle = old.heir = true; const r = this.race = new NetRace({ karts: fieldOf(e), day: this.yards(e, old), from: old || undefined, mode: e.mode, laps: e.laps, seed: e.seed + (race ? 11 : 0), grid: race ? e.grid : undefined, limit: Q.RULES.quali / 1000, me: slot, id: e.n, time: () => (this.clock.server - t0) / 1000, send: (d) => this.raw(d), say: (o) => this.text(o), control: (R, i) => this.control ? this.control(R, i) : {}, cpu: this.sys.cpu, warm: this.warm });
    r.net = this; if (z) { const d = Math.hypot(z[0] - x0, z[1] - y0); if (d > .2) r.ev.push({ k: 'moved', i: slot, d }); }          // my kart did not stand in its box: it has been put there (the camera must not fly after it)
    if (e.day && !race && this.stood && this.clock.server < t0 + 1500) r.stay(this.stood, e.seat); r.owners(m, this.me); if (this.clock.server > t0 + 1500) this.middle(r, e);
  }
  // race day: the pits for this part of it. Nobody but the drivers of this race stands there
  yards(e, old) { if (!e.day) return undefined; const y = old ? old.day.yard : this.ask.yard ? this.ask.yard() : new Yard(); if (!old && y.still.length) y.fill([]); return { yard: y, leads: false, seats: e.seat.map(a => ({ lane: a[0], place: a[1], ...bay(a) })) }; }
  // what the server knows about the parts, kept up to date between its messages about the room
  part(m) { const e = this.room && this.room.ses; if (!e || !e.day || e.n !== m.n) return; const i = m.i, T = Math.max(1, m.T); e.p[i] = m.p; e.tp[i] = m.T; if (m.p === PART.called) e.tw[i] = T; if (m.p === PART.quali) e.tq[i] = T; e.tb[i] = m.p === PART.box ? T : 0; if (m.l) e.seat[i] = [m.l, m.q]; }
  // came back in the middle (page loaded again): the laps so far, and everybody roughly where he is
  middle(r, e) {
    if (e.day) { if (!r.day.first) e.lap.forEach((A, i) => A.forEach((t, j) => r.far({ i, n: e.n, c: j + 1, t, T: 0, f: e.fin[i] && j === A.length - 1 ? 1 : 0, tot: e.fin[i], pen: e.pen[i], old: 1 }))); return r.enter(e, this.seen && this.seen.n === e.n ? this.seen : null); }
    if (this.way) r.places(this.way); for (let i = 0; i < e.count; i++) e.lap[i].forEach((t, j) => r.far({ i, n: e.n, c: j + 1, t, T: 0, f: e.fin[i] && j === e.lap[i].length - 1 ? 1 : 0, tot: e.fin[i], pen: e.pen[i], old: 1 }));
  }
  // the game is drawing pictures: if the server thinks this driver is absent, say that he is not. But only when it is known where his kart is by now (somebody else was looking after it)
  present() {
    if (this.due && this.clock.server >= this.room.t0) this.onRoom(this.room);          // full race: the lights begin now. All pages change to the second part at the same moment, the first object stops here (heir)
    const R = this.room, q = R && R.ppl.find(x => x.p === this.me), t = this.sys.now(); if (!q || !q.abs || this.st !== 'on' || this.away_) { this.absT = 0; return; } if (!this.absT) this.absT = t; if (t < this.askHere) return;
    const r = this.race, N = r && r.me >= 0 ? r.N[r.me] : null; if (N && R.sim && R.sim !== this.me && !N.fresh && t < this.absT + 1500) return; this.askHere = t + 400; this.text({ k: 'here' });
  }
  frame(dt) { if (this.due) this.present(); return this.race ? this.race.frame(dt) : 0; }
  // result and qualifying rows with names and colours, in the form of race.results(). help, walls = the most driving help and the softest tyre walls in that part of the session; who has only watched takes them from the list of people
  table(e, R, race) { const f = fieldOf(e), S = 1000, a = R[0], T = this.race, A = (race ? T && T.id === e.n && [T.helped, T.walled] : this.aid) || ['help', 'walls'].map(x => e.karts.map(k => this.nohelp ? 0 : (this.room.ppl.find(q => q.p === k.p) || {})[x])); return R.map(r => ({ help: A[0][r.i] || 0, walls: A[1][r.i] || 0, i: r.i, place: r.place, name: f[r.i].name, number: f[r.i].number, colour: f[r.i].colour, avatar: f[r.i].avatar, kind: e.karts[r.i] ? 'human' : 'ai', p: e.karts[r.i] ? e.karts[r.i].p : 0, me: !!e.karts[r.i] && e.karts[r.i].p === this.me, laps: r.laps, time: r.time && r.time / S, best: r.best && r.best / S, times: r.times.map(t => t / S), penalty: r.pen, done: !!r.time, out: !!r.out, down: a.laps - r.laps, gap: r === a ? 0 : race ? r.time && a.time && r.laps === a.laps ? r.time / S - a.time / S : null : r.best && a.best ? r.best / S - a.best / S : null })); }
  laps(m) { const e = this.room && this.room.ses; if (!e || e.n !== m.n) return; if (m.c > e.lap[m.i].length) e.lap[m.i].push(m.t); if (m.f) e.fin[m.i] = m.tot; }

  // ---------------------------------------------------------------- for the pages
  get left() { const r = this.room; if (!r || r.ph === 'lobby') return null; const t = this.clock.server; return Math.max(0, ((r.ph === 'quali' ? (t < r.t0 ? r.t0 : r.t1) : r.ph === 'race' && t < r.t0 ? r.t0 : r.t1) - t) / 1000); }          // seconds to the next change
  get host() { return !!this.room && this.room.host === this.me; }
  get ping() { return Math.round(this.clock.rtt); }
  // lap, laps: where the leader of the running race is ("lap 2 of 3"), 0 = there is no race. people[i].next: he came while the others were driving and is in the next race by himself
  lobby() { const r = this.room; if (!r) return null; const here = r.ppl.filter(q => q.on || q.slot >= 0), rd = r.ppl.filter(q => q.ready).length, e = r.ph === 'race' && r.ses, W = e && (this.race && this.race.id === e.n ? this.race.S : this.way); return { lap: e ? clamp(Math.floor(Math.max(0, ...(W || [])) / L) + 1, 1, e.laps) : 0, laps: e ? e.laps : 0, day: !!r.ses && !!r.ses.day && ['quali', 'race', 'result'].includes(r.ph), wait: this.rest(), home: this.parked(), code: r.code, phase: r.ph, left: this.left, host: this.host, ready: rd, settings: { ...r.set }, ai: Math.max(0, r.set.fill - Math.max(1, r.ses ? r.ses.karts.length : here.length)), people: here.map(q => { const a = q.look ? decode(q.look) : { ...DEFAULT }; return { p: q.p, name: q.name, me: q.p === this.me, host: q.p === r.host, ready: q.ready, next: !!q.auto, old: !!q.old, away: q.abs || !q.on, racing: q.slot >= 0, number: a.number, colour: kartHex(a.kc1), avatar: a, best: q.best ? q.best / 1000 : null, help: this.nohelp ? 0 : q.help || 0, walls: this.nohelp ? 0 : q.walls || 0 }; }) }; }
  // full race: about how many seconds until the next one can begin, for those who wait for it; and how many karts are parked again, of how many
  rest() { const r = this.room, e = r && r.ses, now = this.clock.server, t = e ? (now - r.t0) / 1000 : 0; if (!e || !e.day || !['quali', 'race', 'result'].includes(r.ph)) return 0; const R = 28 + 48 * e.laps, H = 110; return r.ph === 'quali' ? Math.max(20, (e.tc ? e.tc / 1000 + 55 : 235) - t) + R + H : r.ph === 'race' ? Math.max(10, R - t) + H : Math.max(0, (r.t1 - now) / 1000); }
  parked() { const e = this.room && this.room.ses, o = [0, 0]; if (e && e.day) for (let i = 0; i < e.count; i++) if (!e.out[i]) { o[1]++; if (e.p[i] === PART.parked) o[0]++; } return o; }
  // everything to draw: one entry per kart, `state` as in the contract
  karts() { const r = this.race; if (!r) return []; return r.karts.map((q, i) => ({ i, me: i === r.me, person: !!this.room && !!this.room.ses && i < this.room.ses.karts.length, name: q.name, number: q.number, colour: q.colour, avatar: q.avatar, place: q.place, lap: q.lap + 1, laps: q.laps.length, away: !!r.absent[i], gone: !!r.gone[i], done: q.done, state: q.st })); }
  // the order right now, also for those who only watch
  standing() { const r = this.room, e = r && r.ses; if (!e) return []; if (this.race && this.race.id === e.n) return this.race.order.filter(i => !this.race.gone[i] || this.race.karts[i].done).map((i, p) => ({ ...this.brief(this.race.karts[i], i), place: p + 1, lap: this.race.karts[i].lap + 1, done: this.race.karts[i].done, gap: this.race.gap(i), out: !!e.out[i] })); if (!this.fld || this.fld.n !== e.n) this.fld = { n: e.n, f: fieldOf(e) }; const S = this.way || [], l = (i) => e.lap[i].length, cmp = (a, b) => { const x = !!e.fin[a], y = !!e.fin[b]; if (!x && !y) return (S[b] ?? -600) - (S[a] ?? -600); if (x && y) return l(b) - l(a) || e.fin[a] - e.fin[b]; const w = (r.ph === 'result' || l(x ? a : b) > l(x ? b : a)) ? 1 : -1; return x ? -w : w; }, o = this.fld.f.map((q, i) => i).filter(i => !e.out[i] || e.fin[i]).sort(cmp); return o.map((i, p) => ({ ...this.brief(this.fld.f[i], i), place: p + 1, lap: Math.floor((S[i] ?? -1) / L) + 1, done: !!e.fin[i], gap: S.length && !e.fin[i] ? ((S[o[0]] ?? 0) - (S[i] ?? 0)) / 12 : null, out: !!e.out[i] })); }
  brief(q, i) { return { i, name: q.name, number: q.number, colour: q.colour, me: !!this.race && i === this.race.me }; }
  // is anybody there? For the pit screen: { n: drivers in the lobby, ph, left } or null
  async peek(room = '') { try { const r = await fetch(`${this.url.replace(/^ws/, 'http')}/api/lobby${room ? '?room=' + Q.cleanCode(room) : ''}`); return r.ok ? await r.json() : null; } catch (e) { return null; } }
}

// ================================================================ a server in the same program, with a line that takes its time. For the page without a server and for the tests
// o: delay (one way between two players, ms), jitter (share), loss (share of the messages that need a second try and hold up everything behind them)
export class LocalRoom {
  constructor(sys, o = {}) { this.sys = sys; this.o = { delay: 60, jitter: .15, loss: 0, ...o }; this.t0 = 1.7e12 - sys.now(); this.alarm = null; const now = () => Math.floor(sys.now() + this.t0); this.now = now; this.room = new Q.Room({ now, code: '', send: (l, d) => l.down(d), close: (l, c, w) => l.kick(c, w), alarm: (at) => { sys.clear(this.alarm); if (at) this.alarm = sys.set(() => this.room.tick(), Math.max(0, at - now())); }, save: () => {}, tag: () => {}, rnd: sys.rnd }); }
  socket(o = this.o) {
    const S = this.sys, R = this.room, line = () => { let last = 0; const q = [], next = () => q.shift()(); return (f) => { let d = o.delay / 2 * (1 + o.jitter * (S.rnd() + S.rnd() + S.rnd() - 1.5) * 1.3 + (S.rnd() < .04 ? o.jitter * 4 * S.rnd() : 0)); if (S.rnd() < o.loss) d += Math.max(o.rto ?? 200, 1.6 * o.delay); last = Math.max(last + .01, S.now() + Math.max(.5, d)); q.push(f); S.set(next, last - S.now()); }; }, up = line(), dn = line();
    const w = { readyState: 0, bufferedAmount: 0, onopen: null, onmessage: null, onclose: null, send: (d) => { if (w.readyState === 1 && !w.dead) up(() => { if (!w.dead && l.on) R.msg(l, d); }); }, close: () => { if (w.readyState === 3) return; w.readyState = 3; up(() => { if (l.on) { l.on = false; R.closed(l); } }); } }, l = { on: true, down: (d) => dn(() => { if (w.readyState === 1 && !w.dead && w.onmessage) w.onmessage({ data: d }); }), kick: (c, y) => { l.on = false; dn(() => { if (w.readyState === 3) return; w.readyState = 3; if (w.onclose) w.onclose({ code: c, reason: y }); }); } };
    w.cut = () => { w.dead = true; if (l.on) { l.on = false; R.closed(l); } S.set(() => { w.readyState = 3; if (w.onclose) w.onclose({ code: 1006 }); }, 5); }; up(() => { R.open(l); dn(() => { if (w.readyState === 3) return; w.readyState = 1; if (w.onopen) w.onopen({}); }); }); return w;
  }
}

// ================================================================ net.fake(n): n invented people in a room without a server. Same interface, same rules, same line delays
const NAMES = ['Player A', 'Player B', 'Player C', 'Player D', 'Player E', 'Player F', 'Player G', 'Player H', 'Player I', 'Player J', 'Player K'];
export function fake(n = 3, o = {}) {
  const base = { now: () => performance.now(), set: (f, t) => setTimeout(f, t), clear: (h) => clearTimeout(h), rnd: Math.random, ...o.sys }, R = new LocalRoom(base, { delay: 60, jitter: .3, ...o }), sys = { ...base, socket: () => R.socket() }, net = new Net({ ...o, sys, id: 'fake-person-me' }); let s = o.seed || 7; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  if (o.quick) for (const k of ['count', 'soon', 'lead', 'grid', 'result']) Q.RULES[k] /= 4;                                   // everything four times as fast, for looking at pages
  const bots = Array.from({ length: Math.min(11, n) }, (_, i) => { const b = new Net({ sys, id: 'fake-person-' + (i + 10), light: true, day: () => true, help: () => [0, 2, 0, 1, 0][i % 5], walls: () => [0, 0, 0, 2, 1][i % 5] }); b.n_ = i; b.on('lobby', () => { const r = b.room; if (r && (r.ph === 'lobby' && o.eager || r.ph === 'count') && !b.tr) b.tr = base.set(() => { b.tr = 0; if (b.room && (b.room.ph === 'count' || b.room.ph === 'lobby')) b.ready(true); }, (o.quick ? 300 : 1500) + rnd() * (o.quick ? 900 : 7000)); if (r && r.ses && (!b.eng || b.eng.id !== r.ses.n)) crew(b); if (r && r.ses && eng && eng.b === b && eng.day && eng.id === r.ses.n) eng.parts(r.ses); }); base.set(() => b.join({ name: NAMES[i], look: encode({ ...DEFAULT, ...randomKart(rnd), helmet: i % 8, hc1: (i * 5) % 24, hc2: (i * 7 + 3) % 24, number: 10 + 7 * i }) }), 200 + 500 * i * (o.quick ? .3 : 1)); return b; });
  // one engine drives the karts of all invented people
  let eng = null; const crew = (b) => { const r = b.room, e = r.ses, me = r.ppl.find(q => q.p === b.me); if (!me || me.slot < 0) return; const race = e.mode === 'race', t0 = r.t0, old = race && e.day && eng && eng.id === e.was ? eng : null; if (old && b.clock.server < t0) { if (!b.tn) b.tn = base.set(() => { b.tn = 0; if (b.room && b.room.ses && b.room.ses.n === e.n) crew(b); }, t0 - b.clock.server + 1); return; }
    if (!eng || eng.id !== e.n) { eng = new NetRace({ karts: fieldOf(e), day: b.yards(e, old), from: old || undefined, mode: e.mode, laps: e.laps, seed: e.seed + (race ? 11 : 0), grid: race ? e.grid : undefined, limit: 120, me: -1, id: e.n, warm: false, time: () => (b.clock.server - t0) / 1000, send: () => {}, say: (m) => { const x = bots.find(y => y.slot_ === m.i); if (x) x.text(m); } }); eng.flush = () => { if (eng.nstep - eng.sent < 64) return; eng.sent = eng.nstep; for (const x of bots) { const i = x.slot_; if (!(i >= 0) || !eng.mine[i]) continue; const v = new DataView(new ArrayBuffer(Q.HEAD + Q.REC)), k = eng.karts[i].kart; Q.head(v, 1, eng.id, eng.nstep); Q.put(v, Q.HEAD, i, k.z, eng.S[i], k.cmd, k.o[7], (eng.karts[i].done ? Q.F.done : 0) | (x.nohelp ? 0 : x.who.help << Q.F.help | x.who.walls << Q.F.walls)); x.raw(v.buffer); } }; eng.b = b; } b.eng = eng; b.slot_ = me.slot; eng.kind(me.slot, 'ai', { level: ['club', 'average', 'expert', 'novice'][b.n_ % 4] }); };
  bots.forEach((b, i) => { const g = b.got.bind(b); b.got = (d) => { g(d); if (eng && eng.b === b) { if (typeof d !== 'string') { const v = Q.viewOf(d); if (v.getUint8(0) === Q.T_STATE) eng.got(v); } else if (d !== 'pong') { const m = JSON.parse(d); if (m.k === 'lap') eng.far(m); else if (m.k === 'part') eng.part_(m); } } }; void i; });
  const f = net.frame.bind(net), lv = net.leave.bind(net); let tick = null, last = base.now(); const run = () => { const t = base.now(), dt = Math.min(.25, (t - last) / 1000); last = t; for (const b of bots) { const q = b.room && b.room.ses && b.room.ppl.find(x => x.p === b.me); if (q && q.abs && t > (b.th || 0)) { b.th = t + 400; b.text({ k: 'here' }); } } if (eng && bots[0].room && bots[0].room.ses && eng.id === bots[0].room.ses.n) { eng.frame(dt); eng.ev.length = 0; } tick = base.set(run, 16); }; tick = base.set(run, 16); void f; net.end = () => { base.clear(tick); for (const b of bots) b.leave(true); lv(true); }; net.bots = bots; net.server = R; return net;
}
Net.fake = fake; Net.twin = twin;
