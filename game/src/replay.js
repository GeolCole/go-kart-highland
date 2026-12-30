// REPLAY. Tape = memory of what was on the screen: the complete state of every kart (place, pedals, sound values, the driver's body), 60 times a second, the last
// 60 seconds. TV = trackside cameras of the film, cut by where the kart is. Replay = playing it: slow motion, pause, back and forward, cameras. Tape and TV run in node.
import { CHANNELS, clipOf, eyeClip } from './driver.js';
import { sAtTime, wrapA, L, LAP } from './track.js';
import { Cams, POLE } from './cams.js';
import { Ghost } from './game.js';
import { around } from './kartcam.js';
import { decode, encode, DEFAULT } from './avatar.js'; import { flag } from './finish.js'; import { fmt } from './hud.js';

const BASE = ['x', 'y', 'h', 'v', 'vx', 'vy', 'r', 'steer', 'thr', 'brk', 'rpm', 'slipF', 'slipR', 'ax', 'ay', 'roll', 'pitch', 's', 'n', 'lawn', 'scrape', 'lock', 'clutch', 'impact', 'hitX', 'hitY', 'side', 'hit', 'lapTime', 'lap', 'place', 'ex', 'ey', 'enx', 'eny', 'ed', 'w0', 'w1', 'w2', 'w3'];
const B_ = {}; BASE.forEach((k, i) => { B_[k] = i; }); const CN = CHANNELS.indexOf('clipN'), CT = CHANNELS.indexOf('clipT'), NB = BASE.length, NW = NB + CHANNELS.length, PULSE = [B_.impact, B_.hitX, B_.hitY, B_.side, B_.hit], DENT = B_.ex, NS = DENT, STEP_ = [B_.lap, B_.place, B_.lapTime], CURVE = [B_.x, B_.y, B_.h], RW = [.13, .13, .14, .14];
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
export class Tape {
  constructor(n = 1, sec = 60, hz = 60) { this.n = n; this.hz = hz; this.N = Math.round(sec * hz) + 3; this.d = new Float32Array(this.N * n * NW); this.t = new Float64Array(this.N); this.cut = new Uint8Array(this.N); this.head = 0; this.len = 0; this.T = 0; this.marks = []; this.lists = []; this.c = false; }
  get bytes() { return this.d.byteLength + this.t.byteLength; } clear() { this.head = this.len = 0; this.marks.length = this.lists.length = 0; }
  k(i) { return (this.head - this.len + i + 2 * this.N) % this.N; } get t0() { return this.len ? this.t[this.k(0)] : 0; } get t1() { return this.len ? this.t[this.k(this.len - 1)] : 0; }
  // the picture jumped (put back on the track, new start): no gliding between the last and the next sample
  jump() { this.c = true; } mark(k, i = 0) { this.marks.push({ t: this.T, k, i }); if (this.marks.length > 400) this.marks.splice(0, 100); }
  // what the screen on the arch showed (arch.js), kept from the moment it changed; board(t) = the list at time t, null = nobody has looked
  show(L) { const q = this.lists; if (!L || q.length && q[q.length - 1].L === L) return; q.push({ t: this.T, L }); while (q.length > 1 && q[1].t <= this.t0) q.shift(); }
  board(t) { let L = null; for (const q of this.lists) if (!L || q.t <= t + 1e-6) L = q.L; return L; }
  // the marshal with the chequered flag at time t: true = waves it, false = holds it rolled up, null = is not there
  flag(t) { let v = null; for (const m of this.marks) if (m.k === 'flag' && m.t <= t + 1e-6) v = m.i < 0 ? null : m.i > 0; return v; }
  // once a picture with the states as they are shown; dt = time that passed in the game
  add(dt, S) { this.T += dt; for (let i = 0; i < this.n; i++) if (S[i] && S[i].impact > (this.hit || (this.hit = new Float64Array(this.n)))[i]) this.hit[i] = S[i].impact; if (this.len && this.T - this.t1 < .985 / this.hz && !this.c) return false; this.put(this.T, S, this.c); this.c = false; if (this.hit) this.hit.fill(0); return true; }
  put(t, S, cut = false) {
    const h = this.head; this.t[h] = t; this.cut[h] = cut ? 1 : 0; this.T = t; for (let i = 0; i < this.n; i++) { const s = S[i], o = (h * this.n + i) * NW, d = this.d; if (!s) { d[o] = NaN; continue; } for (let j = 0; j < NS; j++) { const v = s[BASE[j]]; d[o + j] = v === null || v === undefined ? NaN : +v; } const e = s.dent; if (e && Math.abs(e.d) > 1e-4) { d[o + DENT] = e.x; d[o + DENT + 1] = e.y; d[o + DENT + 2] = e.nx; d[o + DENT + 3] = e.ny; d[o + DENT + 4] = e.d; } else { d[o + DENT] = NaN; d[o + DENT + 4] = 0; } if (this.hit && this.hit[i] > d[o + B_.impact]) d[o + B_.impact] = this.hit[i]; for (let j = 0; j < 4; j++) d[o + NB - 4 + j] = s.wheelSpin ? s.wheelSpin[j] : 0; const b = s.body; for (let j = 0; j < CHANNELS.length; j++) { const k = CHANNELS[j]; d[o + NB + j] = !b ? 0 : k === 'sx' ? b.shake[0] : k === 'sy' ? b.shake[1] : k === 'sz' ? b.shake[2] : b[k]; } }
    this.head = (h + 1) % this.N; if (this.len < this.N) this.len++;
  }
  // sample before time t (number 0..len-2) and the fraction to the next one
  find(t) { let a = 0, b = this.len - 1; if (b < 1) return [0, 0]; if (t <= this.t0) return [0, 0]; if (t >= this.t1) return [b - 1, 1]; while (b - a > 1) { const m = (a + b) >> 1; if (this.t[this.k(m)] <= t) a = m; else b = m; } const x = this.t[this.k(a)], y = this.t[this.k(b)]; return [a, y > x ? (t - x) / (y - x) : 0]; }
  // one kart of this tape alone, from t0 to t1
  only(i, t0, t1) { const a = this.find(t0)[0], b = Math.min(this.len - 1, this.find(t1)[0] + 1), q = new Tape(1, (b - a + 1) / this.hz, this.hz); for (let j = a; j <= b; j++) { const k = this.k(j), o = (k * this.n + i) * NW; q.d.set(this.d.subarray(o, o + NW), q.head * NW); q.t[q.head] = this.t[k]; q.cut[q.head] = this.cut[k]; q.head = (q.head + 1) % q.N; q.len++; } q.T = q.t1; return q; }
  // one value of kart i at time t (used by the cameras)
  val(t, i, j) { if (!this.len) return 0; const [a, u] = this.find(t), p = (this.k(a) * this.n + i) * NW + j; if (this.len < 2) return this.d[p]; const kb = this.k(a + 1), v = this.d[p], w = this.d[(kb * this.n + i) * NW + j]; return this.cut[kb] ? (u < 1 ? v : w) : v + (w - v) * u; }
  // the complete state of kart i at time t, in the form the picture and the sound want it. from = time of the picture before: impacts in between are handed on once
  state(t, i, st = blank(), from = null) {
    if (!this.len) return st; const [a, u0] = this.find(t), ka = this.k(a), kb = this.k(Math.min(this.len - 1, a + 1)), d = this.d, p = (ka * this.n + i) * NW, q = (kb * this.n + i) * NW, dt = this.t[kb] - this.t[ka], cut = this.cut[kb] === 1 || Math.hypot(d[q] - d[p], d[q + 1] - d[p + 1]) > .8 + 2 * dt * Math.abs(d[p + B_.v]), u = cut ? (u0 < 1 ? 0 : 1) : u0; for (let j = 0; j < NS; j++) { const v = d[p + j], w = d[q + j]; st[BASE[j]] = STEP_.includes(j) ? (Number.isNaN(v) ? null : j === B_.lapTime && !Number.isNaN(w) && w > v ? v + (w - v) * u : v) : v + (w - v) * u; }
    if (!cut && a > 0 && a + 2 < this.len) { const kz = this.k(a - 1), ky = this.k(a + 2); if (!this.cut[ka] && !this.cut[ky]) { const z = (kz * this.n + i) * NW, y = (ky * this.n + i) * NW, t0 = this.t[ka], hz = this.t[ka] - this.t[kz], hy = this.t[ky] - this.t[kb], u2 = u * u, u3 = u2 * u; void t0; for (const j of CURVE) { const P0 = d[p + j], P1 = d[q + j], m0 = dt * ((P1 - P0) / dt * hz + (P0 - d[z + j]) / hz * dt) / (hz + dt), m1 = dt * ((d[y + j] - P1) / hy * dt + (P1 - P0) / dt * hy) / (hy + dt); st[BASE[j]] = (2 * u3 - 3 * u2 + 1) * P0 + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * P1 + (u3 - u2) * m1; } } }
    const e0 = !Number.isNaN(d[p + DENT]), e1 = !Number.isNaN(d[q + DENT]); if (e0 || e1) { const o = (e0 ? p : q) + DENT, D = st.dent || (st.dent = {}); D.x = d[o]; D.y = d[o + 1]; D.nx = d[o + 2]; D.ny = d[o + 3]; D.d = d[p + DENT + 4] + (d[q + DENT + 4] - d[p + DENT + 4]) * u; } else st.dent = null;
    st.impact = st.hit = 0; if (from !== null && t > from) { let c = a; while (c >= 0 && this.t[this.k(c)] > from) { const o = (this.k(c) * this.n + i) * NW; if (d[o + B_.impact] > st.impact) for (const j of PULSE) st[BASE[j]] = d[o + j]; c--; } }
    for (let j = 0; j < 4; j++) { const v = d[p + NB - 4 + j], w = d[q + NB - 4 + j]; let e = wrapA(w - v); e += Math.round((st.v * dt / RW[j] - e) / 6.283185307) * 6.283185307; st.wheelSpin[j] = (v + e * u) % 6.283185307179586; }
    const b = st.body || (st.body = { shake: [0, 0, 0] }); for (let j = 0; j < CHANNELS.length; j++) { const v = d[p + NB + j], k = CHANNELS[j], x = v + (d[q + NB + j] - v) * u; if (k === 'sx') b.shake[0] = x; else if (k === 'sy') b.shake[1] = x; else if (k === 'sz') b.shake[2] = x; else b[k] = x; }
    if (d[p + NB + CN] !== d[q + NB + CN]) { const o = (u < .5 ? p : q) + NB; b.clipN = d[o + CN]; b.clipT = d[o + CT]; } clipOf(b);      // which celebration is a number and is never mixed
    st.t = t; st.wheel = b.wheel; const l = b.rearLift; st.wheelZ[2] = l > 0 ? l : 0; st.wheelZ[3] = l < 0 ? -l : 0; st.twist = b.twist; st.shiver = b.shiver; st.whipX = b.whipX; st.whipY = b.whipY; const T = Math.tan(st.steer), e = .375 / 1.07; st.steerL = Math.atan(T / (1 - e * T)); st.steerR = Math.atan(T / (1 + e * T)); st.lean = -(b.torsoRoll * .47); st.headYaw = b.headYaw; st.aLat = st.ay / 9.80665; st.aLon = st.ax / 9.80665; st.mode = 'drive'; st.paused = false; st.gate = st.pit = 0; st.aim = 0; return st;
  }
  // a stored lap (own best lap, ghost from the leaderboard) as a tape: the driver's body is worked out again
  static fromLap(lap, extra = []) { const G = [lap, ...extra].map(q => { const g = new Ghost(); if (q) g.useLap(q); else g.use(null); return g; }), T = Math.min(lap.T, 180), hz = 60, n = Math.ceil(T * hz), tp = new Tape(G.length, T + .1, hz); for (let i = 0; i <= n; i++) { const t = Math.min(T, i / hz), S = G.map(g => { const s = g.at(Math.min(t, g.T)); s.s = g.gi !== undefined && g.lap ? g.near(s.x, s.y) : s.s; s.lapTime = Math.min(t, g.T); s.lap = 1; return s; }); if (i && t <= tp.t1) break; tp.put(t, S); } return tp; }
}
export const blank = () => ({ aid: -1, t: 0, x: 0, y: 0, z: 0, h: 0, v: 0, vx: 0, vy: 0, r: 0, steer: 0, wheel: 0, thr: 0, brk: 0, rpm: 1450, slipF: 0, slipR: 0, ax: 0, ay: 0, roll: 0, pitch: 0, wheelSpin: [0, 0, 0, 0], s: 0, n: 0, hit: 0, scrape: 0, lap: 0, lapTime: null, paused: false, view: 'chase', lean: 0, headYaw: 0, lawn: 0, lock: 0, aLat: 0, aLon: 0, clutch: 1, impact: 0, hitX: 0, hitY: 0, side: 0, body: null, wheelZ: [0, 0, 0, 0], steerL: 0, steerR: 0, twist: 0, whipX: 0, whipY: 0, shiver: 0, mode: 'drive', pit: 0, gate: 0, focus: 5, bokeh: 0, dent: null });

// ------------------------------------------------------------------ television. Places from the film; t = lap time on the plan, which is turned into metres round the track
// tripod: stands still and follows; w = width of the kart in the picture (of 1920) at the start and at the end of the shot, or f = lens in mm
export const TV = [
  { id: 'headon', t: 0, k: 'tripod', p: [-44.7, -15.45, 1.05], w: [300, 860], hi: 230 }, { id: 'back1', t: 3.45, k: 'chase' }, { id: 'nose', t: 6.7, k: 'mount', p: [1.42, .02, .66], q: [-.10, .03, .70], f: 17.5 }, { id: 'side1', t: 10.3, k: 'beside', p: [1.8, -4.6, 1.9], q: [.4, 0, .55], f: 30 }, { id: 'eye1', t: 13.4, k: 'eye' },
  { id: 't6', t: 16.2, k: 'tripod', p: [-6.4, -65.2, 1.05], w: [430, 880], e: 17.9 }, { id: 'back2', t: 19.05, k: 'chase' }, { id: 'wheel', t: 22.05, k: 'mount', p: [-.20, -.66, .44], q: [1.25, -.52, .16], f: 18 }, { id: 'shoulder', t: 25.1, k: 'mount', p: [-.62, -.40, 1.16], q: [2.6, -.05, .35], f: 20 }, { id: 't8', t: 28.3, k: 'tripod', p: [41.2, -69.0, .98], f: [34, 24], e: 30 },
  { id: 'heli', t: 31.55, k: 'fly', p: [80, -62, 13], b: [77, -40, 15], f: 38 }, { id: 'arch', t: 35.3, k: 'tripod', p: [38.4, 18.6, .85], f: [70, 30], e: 38.6 }, { id: 'back3', t: 38.75, k: 'chase' }, { id: 'side2', t: 41.8, k: 'beside', p: [2.6, 2.9, 1.35], q: [.1, 0, .5], f: 27 }, { id: 't17', t: 44.6, k: 'tripod', p: [-33.6, 73.6, .9], w: [420, 900], e: 46.3 }, { id: 'finish', t: 47.25, k: 'tripod', p: [-43.6, 31.0, .62], f: [60, 24], e: LAP + .2 },
];
TV.forEach((c, i) => { c.s0 = c.t ? sAtTime(c.t) : 0; const n = TV[i + 1]; c.s1 = n ? sAtTime(n.t) : L; c.se = c.e ? (c.e >= LAP ? L : sAtTime(c.e)) : c.s1; });
export function shotAt(s) { s = ((s % L) + L) % L; for (let i = TV.length - 1; i >= 0; i--) if (s >= TV[i].s0) return i; return 0; }
const GA = [[-.12, .11], [-.06, .24], [0, .3], [.06, .24], [.12, .11]], GB = [[-.75, .06], [-.5, .12], [-.25, .19], [0, .26], [.25, .19], [.5, .12], [.75, .06]], GP = [[-.34, .11], [-.17, .24], [0, .3], [.17, .24], [.34, .11]];
const wob = (t, a, b, c) => .5 * Math.sin(t * a + c) + .32 * Math.sin(t * b + 2.1 * c) + .18 * Math.sin(t * (a + b) * .83 + .7 * c);
const vfov = (mm) => 2 * Math.atan(10.125 / mm) * 57.29578;                                       // lens for a 36 mm wide picture 16:9, as vertical angle
export class TvCam {
  constructor() { this.p = { x: 0, y: 0, z: 1, yaw: 0, pitch: 0, roll: 0, fov: 40, model: 'chase', focus: 8, bokeh: 0 }; this.shot = -1; }
  avg(tape, t, i, W, j) { let a = 0, h = null; for (const [d, w] of W) { let v = tape.val(clamp(t + d, tape.t0, tape.t1), i, j); if (j === B_.h) { if (h === null) h = v; v = h + wrapA(v - h); } a += v * w; } return a; }
  // pose for kart i at time t; views = camera poses for 'chase' and 'eye' (from cams.js)
  at(tape, t, i, st, views, force = null) {
    const n = force === null ? shotAt(tape.val(t, i, B_.s)) : typeof force === 'object' ? -2 : force, c = n === -2 ? force : TV[n], p = this.p, cut = n !== this.shot; this.shot = n; p.roll = 0; p.bokeh = .12; p.model = 'chase';
    if (c.k === 'chase' || c.k === 'eye') { views(c.k, p); p.model = c.k; p.focus = 6; p.bokeh = 0; return cut; }
    const s = tape.val(t, i, B_.s), u = c.se === undefined ? .5 : clamp((s - c.s0) / Math.max(1, c.se - c.s0), 0, 1), look = (X, Y, Z, tx, ty, tz, mm) => { const dx = tx - X, dy = ty - Y, r = Math.hypot(dx, dy); p.x = X; p.y = Y; p.z = Z; p.yaw = Math.atan2(dy, dx); p.pitch = Math.atan2(tz - Z, r); p.fov = vfov(mm); p.focus = Math.hypot(r, tz - Z); };
    if (c.k === 'tripod' || c.k === 'fly') {
      const tx = this.avg(tape, t, i, GA, 0), ty = this.avg(tape, t, i, GA, 1), v = sm((s - c.s0) / Math.max(1, c.s1 - c.s0)), X = c.b ? c.p[0] + (c.b[0] - c.p[0]) * v : c.p[0], Y = c.b ? c.p[1] + (c.b[1] - c.p[1]) * v : c.p[1], Z = c.b ? c.p[2] + (c.b[2] - c.p[2]) * v : c.p[2], r = Math.hypot(tx - X, ty - Y, .55 - Z); let mm = c.w ? c.w[0] * Math.pow(c.w[1] / c.w[0], u) * r / 1.4 / 1920 * 36 : Array.isArray(c.f) ? c.f[0] + (c.f[1] - c.f[0]) * sm(u) : c.f; mm = clamp(mm, 20, c.hi || 170); const k = .0011 * r; look(X, Y, Z, tx + k * wob(t, 3.1, 5.3, n), ty + k * wob(t, 2.7, 4.9, n + 1), .55 + k * wob(t, 3.7, 6.1, n + 2), mm); p.bokeh = clamp(mm / 190, .1, .9); p.model = 'pit';
    } else if (c.k === 'mount') {
      const C = Math.cos(st.h), S = Math.sin(st.h), f = (q, a) => [st.x + C * q[0] - S * (q[1] - q[2] * st.roll), st.y + S * q[0] + C * (q[1] - q[2] * st.roll), q[2] + a], k = .0021 * st.v / 13, A = f(c.p, k * .6 * wob(t, 57, 83, n)), Q = f(c.q, k * wob(t, 61, 77, n + 1)); look(A[0], A[1], A[2], Q[0] + k * wob(t, 52, 71, n + 2), Q[1] + k * wob(t, 49, 66, n + 3), Q[2], c.f); p.bokeh = .1; p.model = 'pit'; p.focus = Math.max(.7, p.focus);
    } else { // beside: a drone next to the kart
      const h = this.avg(tape, t, i, GB, B_.h), x = this.avg(tape, t, i, GP, 0), y = this.avg(tape, t, i, GP, 1), C = Math.cos(h), S = Math.sin(h), f = (q) => [x + C * q[0] - S * q[1], y + S * q[0] + C * q[1], q[2]], A = f(c.p), Q = f(c.q); look(A[0] + .02 * wob(t, 1.9, 3.1, n), A[1] + .02 * wob(t, 1.7, 2.9, n + 1), A[2] + .015 * wob(t, 2.1, 3.3, n + 2), Q[0], Q[1], Q[2], c.f); p.bokeh = .3; p.model = 'pit';
    }
    return cut;
  }
}

// ------------------------------------------------------------------ the player: page "Replays", playing, controls. X = { g: window.__game, store, garage } from extras.js
const esc = (t) => String(t || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const RATES = [.125, .25, .5, 1], RNAME = ['1/8 speed', '1/4 speed', 'Half speed', ''], VIEWS = ['tv', 'chase', 'low', 'eye', 'orbit'], VNAME = { tv: 'Television', chase: 'Follow high', low: 'Follow low', eye: 'First person', orbit: 'Around the kart' }, KEY = 'highlands-replay-1';
const STD = encode(DEFAULT), CRASH = 4.2, NEAR = .3;                                                                        // automatic replays: hit harder than this (m/s into the tyres), finish closer than this (s)
export class Replay {
  static TV = TV;
  constructor(X) { this.g = X.g; this.garage = X.garage || null; this.store = X.store || { get() { return null; }, set() {} }; this.o = { auto: false, ...(this.store.get(KEY) || {}) }; this.tape = null; this.key_ = null; this.who = null; this.on = false; this.q = null; this.cam = new TvCam(); this.S = []; this.st = blank(); this.os = []; this.due = null; this.phase = ''; this.el = null; }

  // ---------------------------------------------------------------- recording: called for every picture; costs about 0.02 ms with 12 karts
  // which parts of a race are kept. Race day: everything on the track up to the box, the race, and five seconds after his flag (hands in the air), not the way through the pits
  films(R) { const p = R.phase; return p === 'race' || p === 'quali' || p === 'done' || p === 'end' || p === 'day' && this.g.game.k.pz !== 1 || p === 'back' && R.t < 5; }
  tick(dt, st) {
    const g = this.g, R = g.racing, race = R && R.on ? R.race : null; if (this.fin && !(race && this.fin.race === race)) this.fin = null; else if (this.fin && R.phase === 'home' && !g.game.paused) { const d = this.fin; this.fin = null; this.auto(d); } if (g.game.paused || (race ? !this.films(R) : g.game.mode !== 'drive' || g.game.k.pz === 1)) { this.gap = true; return; } const n = race ? race.n : 1, key = race || 'free', who = race ? '' : g.board.player();
    if (!this.tape || this.key_ !== key || this.who !== who || this.tape.n !== n) { if (!this.tape || this.tape.n !== n) this.tape = new Tape(n, 60); else this.tape.clear(); this.tape.jump(); this.key_ = key; this.who = who; this.ids = race ? [R.me, ...race.karts.map((_, i) => i).filter(i => i !== R.me)] : [0]; this.phase = ''; this.due = null; this.fl = undefined; }
    if (g.game.cut || this.gap) this.tape.jump(); this.gap = false; const S = this.S; S.length = 0; S.push(st); if (race) for (const q of st.others || []) S.push(q); if (S.length !== n) return; const fl = flag(race); if (fl !== this.fl) { this.fl = fl; this.tape.mark('flag', fl === null ? -1 : +fl); } this.tape.add(dt, S); if (g.arch) this.tape.show(g.arch.now); if (race && race.mode === 'race' && race.t > race.tGo - 2.5 && race.t < race.tGo + 25) this.first(dt, S, race); if (race && race.mode === 'quali') this.lapOf(R, race); this.wear = race ? null : g.cfg.look || STD;      // the film keeps the look of the one who drove, also when somebody else sits in the pits afterwards
    // automatic replays, only when they are switched on
    if (this.o.auto && !(R && R.on && R.net)) { if (st.impact > CRASH && !this.due) this.due = { k: 'crash', at: this.tape.T, left: 1.5, side: st.side }; if (race && this.phase === 'race' && (R.phase === 'done' || R.phase === 'back')) { const d = { k: 'finish', at: this.tape.T, left: 1.6, race }; if (R.phase === 'back') this.fin = d; else this.due = d; } if (this.due && (this.due.left -= dt) <= 0) { const d = this.due; this.due = null; this.auto(d); } } this.phase = race ? R.phase : '';
  }
  auto(d) {
    const g = this.g, tp = this.tape, R = g.racing; if (g.ui.page || this.on || g.take) return; if (d.k === 'finish') { const K = R.race.karts, me = K[R.me], c = K.filter((q, i) => i !== R.me && q.done && q.laps.length === me.laps.length && Math.abs(q.time - q.penalty - (me.time - me.penalty)) < NEAR); if (!c.length) return; return this.play({ tape: tp, who: this.names(), i: 0, t0: Math.max(tp.t0, d.at - 1.5), t1: Math.min(tp.t1, d.at + .5), rate: 1, force: TV.length - 1, title: 'Close finish', auto: true }); }
    this.play({ tape: tp, who: this.names(), i: 0, t0: Math.max(tp.t0, d.at - 2.4), t1: Math.min(tp.t1, d.at + 1.1), rate: 2, force: { id: 'crash', k: 'beside', p: [-2.4, d.side > 0 ? -4.4 : 4.4, 1.75], q: [.4, 0, .5], f: 27 }, title: 'What happened', auto: true });
  }
  // the start of a race has a tape of its own: from the last red lamps until 25 s after green, until the next race begins (12 karts: 6 MB)
  first(dt, S, race) { let q = this.start; if (!q || q.tape.n !== S.length) q = this.start = { tape: new Tape(S.length, 28), key: null, ids: [] }; if (q.key !== race) { q.tape.clear(); q.tape.jump(); q.tape.mark('flag'); q.key = race; q.ids = this.ids; } q.tape.add(dt, S); if (this.g.arch) q.tape.show(this.g.arch.now); }
  get hasStart() { const q = this.start; return !!q && q.tape.len > 300 && (q.key === this.key_ || !this.g.racing.on); }
  watchStart() { const q = this.start; if (this.hasStart) this.play({ tape: q.tape, who: this.names(q.key, q.ids), i: 0, t0: q.tape.t0, t1: q.tape.t1, rate: 3, title: 'The start' }); }
  // his own qualifying lap, taken out of the tape when he crosses the line (one kart: 1 MB)
  lapOf(R, race) { const L = R.mine.laps, n = L.length, tp = this.tape; if (this.qr !== race) { this.qr = race; this.qn = n; } if (n === this.qn) return; this.qn = n; if (!n) return; const T = L[n - 1], a = tp.T - T, all = a >= tp.t0; this.quali = { tape: tp.only(0, Math.max(a, tp.t0), tp.T), who: [this.names()[0]], i: 0, rate: 3, title: 'Qualifying lap', ms: all ? Math.round(T * 1000) : 0, T }; }
  watchQuali() { const q = this.quali; if (q) this.play({ ...q, t0: q.tape.t0, t1: q.tape.t1 }); }
  names(key = this.key_, ids = this.ids) { const g = this.g, R = g.racing; if (key !== 'free' && key && key.karts) return ids.map(i => ({ name: key.karts[i].name, look: key.karts[i].avatar })); void R; return [{ name: this.who, look: this.wear ? decode(this.wear) : null }]; }
  get has() { return !!this.tape && this.tape.len > 60; }

  // ---------------------------------------------------------------- the page
  page() { return { title: 'Replays', scrim: 'wide', cls: 'rplp', items: () => this.items(), open: () => style() }; }
  items() {
    const g = this.g, b = g.board, me = b.mine(), L = [], row = (r, t) => ({ html: `${t}<span class="v" style="font-family:InterT,InterX;font-weight:800">${fmt(r.ms / 1000, 3)}</span>`, d: r.ghost ? '' : 'No film was saved with this lap.', on: () => this.rank(r) });
    if (this.has) L.push({ t: this.tape.T >= 60 ? 'The last minute on the track' : 'What you just drove', d: this.tape.n > 1 ? 'All karts of the race. Change the kart while it plays.' : '', on: () => this.last() }); if (this.hasStart) L.push({ t: 'The start of the race', d: 'All karts, from the lights on.', on: () => this.watchStart() }); if (this.quali) L.push({ html: `Your qualifying lap<span class="v" style="font-family:InterT,InterX;font-weight:800">${fmt(this.quali.T, 3)}</span>`, d: 'The one of the last race.', on: () => this.watchQuali() });
    if (me) L.push(row(me, 'Your best lap')); for (const r of b.top10().slice(0, 8)) if (!me || r.rank !== me.rank) L.push(row(r, `<span class="bk">${r.rank}</span>${esc(r.name)}`)); if (!L.length) L.push({ t: 'No laps yet', d: 'Drive a lap first, then watch it here like on TV.', on: () => g.ui.back() });
    L.push({ t: 'Automatic replays', v: () => this.o.auto ? 'On' : 'Off', sw: () => this.o.auto, d: 'After a heavy crash, and after a close finish in a race.', lr: () => this.flip(), on: () => { this.flip(); g.ui.list(); } }); return L;
  }
  flip() { this.o.auto = !this.o.auto; this.store.set(KEY, this.o); }
  last() { const tp = this.tape; if (this.has) this.play({ tape: tp, who: this.names(), i: 0, t0: Math.max(tp.t0, tp.t1 - 60), t1: tp.t1, rate: 3, title: '' }); }
  // the lap may come from the server seconds later: it only starts when the same page is still open and nothing else was chosen meanwhile
  rank(r) {
    const g = this.g, n = this.ask = (this.ask || 0) + 1, page = g.ui.page; let got = false; const here = () => this.ask === n && g.ui.page === page && !this.on; setTimeout(() => { if (!got && here()) g.ui.toastIn('Loading the lap.'); }, 250);
    g.board.ghost(r.rank).then(q => { got = true; if (!here()) return; if (q && q.lap) this.lap(q); else g.ui.toastIn('The film of this lap is not on this device.'); }).catch(() => { got = true; if (here()) g.ui.toastIn('The film of this lap cannot be read.'); });
  }
  // a stored lap { name, ms, lap: GhostLap }
  lap(q) { const tp = Tape.fromLap(q.lap); this.play({ tape: tp, who: [{ name: q.name, look: q.lap.look }], i: 0, t0: tp.t0, t1: tp.t1, rate: 3, title: '', ms: q.ms }); }

  // ---------------------------------------------------------------- playing. The game stands still meanwhile and goes on exactly where it was
  play(q) { if (this.on || this.g.take) return; style(); this.g.fade(() => { if (this.on || this.g.take) return; this.on = true; try { this.begin(q); } catch (e) { this.fail(e); } }); }      // g.fade() drops a call while another one runs: `on` is only set when it has really begun
  fail(e) { const g = this.g; console.error('replay', e); (window.__extrasErrors ||= []).push('replay: ' + (e && e.stack || e)); g.take = null; try { this.stop(); } catch (e2) { /* the game goes on in any case */ } this.on = this.out = false; }
  begin(q) {
    const g = this.g; this.q = q; this.out = false; this.prev = { page: g.ui.page, view: g.cams.view, model: g.cams.shown, paused: g.game.paused, menu: g.cams.menu }; g.game.paused = true; g.input.rumble.stop(); if (g.ui.page) g.ui.close(); g.hud.review(null); g.hud.unpop(); g.hud.untoast(); if (g.touch) g.touch.frame(false, g.game.k); this.i = q.i || 0; this.t = q.t0; this.from = null; this.r = q.rate ?? 3; this.pause = false; this.end = 0; this.seen = 0; this.armT = this.armS = false; this.v = 'tv'; this.cam.shot = -1; this.az = 0; this.el_ = 0; this.rep = 0; this.repK = null; this.was = '';
    if (!this.el) { const e = this.el = document.createElement('div'); e.className = 'rpl'; e.innerHTML = '<div class="ra"></div><div class="rs"></div><div class="rb"><div class="rt"></div><div class="rl"><i></i></div><div class="rk"></div></div>'; g.ui.el.append(e); } this.el.classList.add('on'); document.body.classList.add('film'); this.el.classList.toggle('auto', !!q.auto); for (const e of document.querySelectorAll('.skip')) e.classList.remove('on'); if (g.world.ghost) g.world.ghost.visible = false; if (g.world.line) g.world.line.setVisible(false); this.dress(); this.hint(); this.jump = true; g.take = (dt, now) => { try { this.frame(dt, now); } catch (e) { this.fail(e); } }; g.takeKey = (a) => this.key(a);
  }
  dress() { const g = this.g, q = this.q, W = g.world.karts, L = (w) => w && w.look ? w.look : this.own(); this.look(L(q.who[this.i])); if (W && W.look) { W.count(q.tape.n - 1); let r = 0; for (let j = 0; j < q.tape.n; j++) if (j !== this.i) W.look(r++, L(q.who[j])); } }
  stop() {
    if (!this.on || !this.q) return; const g = this.g, P = this.prev, R = g.racing; this.on = this.out = false; this.q = null; g.take = null; g.takeKey = null; g.game.paused = P.paused; if (this.el) this.el.classList.remove('on'); document.body.classList.remove('film'); g.cams.over = null; g.cams.view = P.view; g.cams.menu = P.menu; g.cams.gl = null; g.cams.cut(); g.world.kart.setView(P.model); this.look(this.own());
    if (R && R.on && R.race) { const W = g.world.karts; if (W && W.look) { let j = 0; for (let i = 0; i < R.race.n; i++) if (i !== R.me) W.look(j++, R.race.karts[i].avatar); W.count(R.race.n - 1); } R.out(R.race.state(R.me)); } else if (g.world.karts) g.world.karts.count(0);
    if (g.world.cut) g.world.cut(); if (P.page) g.ui.open(P.page, false); g.lineOf(); g.hooks.changed();
  }
  look(a) { const k = this.g.world.kart; if (k.setLook) k.setLook(a); } own() { return decode(this.g.cfg.look || STD); }
  leave() { this.out = true; this.go(); } go() { this.g.fade(() => { if (this.on) this.stop(); }); }                        // asked for again in every picture until it has begun
  key(a) {
    if (!this.q) return; this.seen = 0; const q = this.q; if (q.auto) { if (a === 'A' || a === 'B' || a === 'MENU') this.leave(); return; }
    if (a === 'B' || a === 'MENU') return this.leave(); if (a === 'A') { if (this.end > 0) { this.t = q.t0; this.end = 0; this.pause = false; this.jump = true; } else this.pause = !this.pause; } else if (a === 'LB') { this.r = Math.max(0, this.r - 1); this.pause = false; } else if (a === 'RB') { this.r = Math.min(3, this.r + 1); this.pause = false; } else if (a === 'LEFT') this.skip(-5); else if (a === 'RIGHT') this.skip(5); else if (a === 'Y') { this.v = VIEWS[(VIEWS.indexOf(this.v) + 1) % VIEWS.length]; this.cam.shot = -1; this.jump = true; this.az = this.el_ = 0; this.say(VNAME[this.v]); } else if (a === 'X' && q.tape.n > 1) { this.i = (this.i + 1) % q.tape.n; this.cam.shot = -1; this.jump = true; this.dress(); } this.hint();
  }
  skip(d) { const q = this.q; this.t = clamp(this.t + d, q.t0, q.t1); this.from = null; this.end = 0; this.jump = true; this.hint(); }
  say(t) { this.msg = t; this.mt = 1.4; }

  // ---------------------------------------------------------------- one picture
  frame(dt, now) {
    const g = this.g, I = g.input, q = this.q, tp = q.tape, cams = g.cams; void now; dt = Math.min(dt, .1); this.seen += dt; const pad = I.device === 'pad' || I.device === 'key', b = pad ? Math.min(1, I.brk * (I.help && I.help.cap !== 0 ? 1.67 : 1)) : 0, f = pad ? I.thr : 0; if (!this.armT && b < .1 && f < .1) this.armT = true;
    // stick left / right with repeat, like the menus
    const v = I.active && I.active.map ? I.active.v : null; if (!v || Math.abs(v.lx) < .3) this.armS = true; const k = v && this.armS && Math.abs(v.lx) > .6 ? (v.lx < 0 ? 'LEFT' : 'RIGHT') : null; if (k !== this.repK) { this.repK = k; this.rep = .4; if (k) this.key(k); } else if (k && (this.rep -= dt) <= 0) { this.rep = .3; this.key(k); }
    if (this.out) this.go(); if (!this.q) return; let r = this.pause || this.end > 0 ? 0 : RATES[this.r]; const hand = this.armT && !q.auto && (b > .12 || f > .12); if (hand) { this.seen = 0; r = b > .12 ? -(1 + 6 * b * b) : 1 + 6 * f * f; if (b > .12) this.end = 0; if (r > 0 && this.end > 0) r = 0; }
    this.t += dt * r; if (this.t <= q.t0) { this.t = q.t0; if (r < 0) r = 0; } if (this.t >= q.t1) { this.t = q.t1; this.end += dt; if (this.end === dt) this.hint(); r = 0; if (q.auto && this.end > .35 && !this.out) return this.leave(); }
    const rp = Math.abs(r), fast = r < 0 || r > 1.01, t = this.t, st = tp.state(t, this.i, this.st, r > 0 && !fast ? this.from : null); this.from = t; const D = st.dent ? [st.dent] : [], O = []; let row = 0;
    for (let j = 0; j < tp.n; j++) if (j !== this.i) { const o = tp.state(t, j, this.os[row] || (this.os[row] = blank()), null); if (g.world.karts) g.world.karts.set(row, o); if (o.dent && D.length < 4) D.push(o.dent); o.id = j; o.slip = Math.max(o.slipF, o.slipR); O.push(o); row++; } st.others = O; st.dents = D; st.id = this.i;
    // camera
    const ang = this.v === 'tv' && q.force === undefined ? null : q.force ?? null, tv = this.v === 'tv'; let cut = this.jump; this.jump = false; if (tv) { const c = this.cam.at(tp, t, this.i, st, (kind) => { const V = kind === 'chase' ? 'low' : kind; /* television sits low behind the kart */ if (cams.view !== V) { cams.view = V; cut = true; } }, ang); if (c) cut = true; const K = this.cam.p.model, own = K === 'chase' && this.cam.shot >= 0 && TV[this.cam.shot].k === 'chase' || K === 'eye'; cams.over = own ? null : { ...this.cam.p, cut }; }
    else if (this.v === 'orbit') { this.az += (.16 * Math.min(1, rp) + 1.9 * (I.lookX || 0)) * dt; this.el_ = clamp(this.el_ - (I.lookY || 0) * dt * .8, -.17, .8); cams.over = { ...around(st, { a: 2.5 - this.az, e: .24 + this.el_, d: 4.6, t: [0, 0, .5], f: 36, pan: 0 }), bokeh: .15, cut }; } else { if (cams.view !== this.v) { cams.view = this.v; cut = true; } cams.over = null; }
    if (cut) cams.cut(); cams.update(dt * rp, st, this.v === 'orbit' || tv ? 0 : I.lookX, this.v === 'orbit' || tv ? 0 : -I.lookY, g.camera); if (cut || cams.jump) { cams.jump = false; if (g.world.cut) g.world.cut(); } st.view = cams.model; st.focus = cams.focus; st.bokeh = cams.bokeh; if (this.was !== cams.shown) { this.was = cams.shown; g.world.kart.setView(cams.shown); }
    if (cams.model === 'eye') eyeClip(st.body); g.world.kart.pole = cams.model === 'chase' ? POLE : 1; g.world.kart.setPose(st); if (g.world.people && g.world.people.flag) g.world.people.flag(tp.flag(t)); if (g.arch) g.arch.film(dt, tp.board(t), cut); g.world.update(dt * Math.min(1, rp), st, g.camera); g.world.render(g.camera, dt, st); if (g.snd) { const so = Object.assign(this.so || (this.so = {}), st); so.paused = r <= 0 || fast; so.rate = Math.min(1, Math.max(.1, rp)); const p = cams.over; so.ear = p && this.v !== 'orbit' && (this.cam.shot < 0 ? null : ['tripod', 'fly'].includes((TV[this.cam.shot] || {}).k)) ? { x: p.x, y: p.y, h: p.yaw } : null; so.earCut = cut; so.view = so.ear ? 'chase' : st.view === 'pit' ? 'chase' : st.view; g.snd.update(so, dt); } g.hud.update(HIDE, dt); this.draw(dt, r, fast);
  }
  // ---------------------------------------------------------------- text on the screen
  hint() {
    if (!this.q || !this.el) return; const u = this.g.ui, q = this.q, key = u.fam === 'key', lr = key ? '<kbd>←</kbd><kbd>→</kbd>' : '<i class="pl">◄ ►</i>', s = (a, t, off) => `<span${off ? ' class="off"' : ''}>${a} ${t}</span>`, w = q.who[this.i] || {}, T = u.fam === 'touch', W = u.fam === 'wheel', one = (k, t, off) => s(`<i data-a="${k}"></i>`, t, off); this.fam = u.fam; this.el.querySelector('.rk').innerHTML = q.auto ? s(u.s('A'), 'Skip') : s(u.s('A'), this.end > 0 ? 'Again' : this.pause ? 'Play' : 'Pause') + (T ? one('LB', 'Slower', this.r < 1) + one('RB', 'Faster', this.r > 2) + one('LEFT', '−5 s') + one('RIGHT', '+5 s') : (W ? '' : s(u.s('LB') + u.s('RB'), 'Slower, faster')) + s(lr, '5 seconds') + s(u.s('LT') + u.s('RT'), 'Rewind, forward')) + s(u.s('Y'), 'Camera') + (q.tape.n > 1 && !W ? s(u.s('X'), 'Next kart') : '') + s(key ? '<kbd>Esc</kbd>' : u.s('B'), 'Back');
    this.el.querySelector('.ra').innerHTML = `<b>${esc(w.name) || 'Replay'}</b><span>${q.title || 'Replay'}</span>`;
  }
  draw(dt, r, fast) {
    const q = this.q, e = this.el, u = (this.t - q.t0) / Math.max(.01, q.t1 - q.t0), T = this.t - q.t0; if (this.fam !== this.g.ui.fam) this.hint(); e.classList.toggle('idle', !q.auto && this.seen > 4 && !this.pause && !(this.end > 0)); e.querySelector('.rl i').style.width = (100 * u).toFixed(2) + '%';
    const a = q.ms ? (this.end > 0 ? q.ms / 1000 : Math.floor(T * 10) / 10).toFixed(this.end > 0 ? 3 : 1) : '', c = q.ms ? '' : `${mmss(T)} / ${mmss(q.t1 - q.t0)}`; if (this.mt > 0) this.mt -= dt; const s = this.mt > 0 ? this.msg : this.end > 0 ? '' : this.pause ? 'Paused' : fast ? `${r < 0 ? 'Back' : 'Forward'} ×${Math.abs(r).toFixed(0)}` : RNAME[this.r], k = a + '|' + c + '|' + s; if (k !== this.txt) { this.txt = k; e.querySelector('.rs').textContent = s; e.querySelector('.rt').innerHTML = `<span>${a}</span><span>${c}</span>`; }
  }
}
const HIDE = { hidden: true, show: {} }; let styled = false; function style() {
  if (styled) return; styled = true; const s = document.createElement('style'), k = (n) => `calc(var(--k)*${n}px)`; s.textContent = `.rpl{position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .25s;color:#fff;text-shadow:0 1px 12px rgba(8,10,12,.8)}.rpl.on{opacity:1}.film .hbt,.film .kl.kd{display:none!important}.rpl .ra,.rpl .rs{z-index:1}.rpl .ra{position:absolute;left:${k(60)};top:${k(48)}}.rpl .ra b{display:block;font-size:${k(46)};font-weight:800;line-height:1.1}.rpl .ra span{font-size:${k(28)};font-weight:600;color:rgba(255,255,255,.86)}.rpl .rs{position:absolute;right:${k(60)};top:${k(52)};font-size:${k(36)};font-weight:700}
.rpl .rb{position:absolute;left:0;right:0;top:0;padding:${k(150)} ${k(60)} ${k(70)};background:linear-gradient(180deg,rgba(9,11,13,.74),rgba(9,11,13,.56) 70%,rgba(9,11,13,0));transition:opacity .4s;display:flex;flex-wrap:wrap;align-items:center;column-gap:${k(28)}}.rpl.idle .rb{opacity:0}.rpl .rt{order:2;flex:none;width:auto;margin:0;font:800 ${k(32)}/1.2 InterT,InterX,sans-serif}.rpl .rl{order:1;flex:1 1 60%;height:${k(6)};background:rgba(255,255,255,.28);border-radius:9px}.rpl .rl i{display:block;height:100%;background:#fff;border-radius:9px}.rpl .rk{order:3;flex:1 0 100%;margin-top:${k(16)};display:flex;gap:${k(40)};font-size:${k(28)};font-weight:600;white-space:nowrap}.rpl .rk span{display:inline-flex;align-items:center;gap:.45em}.rpl.auto .rt{display:none}.rplp .mn{width:${k(760)}}.rplp .mi .bk{width:${k(56)};font-family:InterT,InterX;font-weight:800;color:var(--soft)}.rplp .mi.s .bk{color:#fff}`; document.head.append(s);
}
