// The way out of the pits and the way in: lines to drive for every lane, and a small driver who follows them at any pace, waits for karts in front and gets free again when he is stuck.
// Used by the computer drivers, by the tests and by the arrows on the ground. Pure JS. All lines are those of the REAR AXLE, so that the kart turns the way a kart does.
import { LANES, LIMIT, FRONT, NOSE, LONG, pastOut } from './yard.js';
import { DT, WB, b as LR, clamp } from './phys.js';
import { plan, planAt, L, wrapA } from './track.js';

// ------------------------------------------------------------------ lines
const T1 = { 1: [[-59.98, 64.2], [-59.75, 65.9], [-58.9, 67.5], [-57.4, 68.6], [-55.2, 69.1]], 2: [[-58.38, 64.2], [-58.2, 65.7], [-57.45, 67.2], [-56.1, 68.35], [-54.2, 68.95]], 3: [[-55.56, 63.6], [-55.45, 65.2], [-54.85, 66.8], [-53.8, 68.1], [-52.3, 68.85]] };
const ROAD = [[-50.0, 69.3], [-47.0, 69.55], [-45.0, 69.85], [-43.0, 70.12], [-41.0, 70.65], [-39.2, 71.15], [-37.7, 71.45], [-36.4, 71.35], [-35.2, 70.75], [-34.3, 69.7], [-33.85, 68.3], [-33.95, 66.6], [-34.5, 64.6], [-35.3, 62.2]];
const T0 = [[-39.95, 32.6], [-40.45, 30.6], [-41.6, 28.7], [-43.3, 27.4], [-45.3, 26.45], [-47.9, 25.4], [-51.0, 24.1], [-54.0, 22.7], [-56.8, 21.35], [-59.4, 20.75], [-61.5, 21.15], [-63.2, 22.5], [-64.35, 24.6], [-65.05, 27.0], [-65.45, 29.6], [-65.55, 32.0], [-65.35, 34.4], [-64.9, 36.6], [-64.25, 38.7]];
const T2 = { 1: [[-63.3, 40.5], [-61.9, 42.1], [-60.5, 43.6], [-59.6, 45.3]], 2: [[-63.0, 40.4], [-61.2, 41.6], [-59.4, 42.8], [-58.15, 44.2], [-57.66, 45.8]], 3: [[-62.9, 40.2], [-60.9, 41.05], [-58.6, 41.55], [-56.6, 42.4], [-55.3, 43.9], [-54.82, 45.7]] };
// west of the first lane, where single karts stand about: round the front into the way out
const WEST = [[-63.4, 48.5], [-63.9, 52], [-64.55, 56], [-64.7, 60], [-64.4, 63.4], [-63.1, 66.3], [-60.9, 68.1], [-58.2, 68.95], [-55.4, 69.1]];
const lane = (l, a, b) => { const P = [], q = LANES[l - 1]; for (let y = a; y <= b + 1e-6; y += (b - a) / Math.max(1, Math.round((b - a) / 2.5))) P.push([q.at(y), y]); return P; };
const onPlan = (a, b, st) => { const P = []; for (let s = a; s <= b; s += st) P.push([planAt(plan.x, s), planAt(plan.y, s)]); return P; };

// smooth line through points (centripetal Catmull-Rom), a point every 10 cm, with direction, curvature
const STEP = .1;
export function trace(P) {
  const X = [], Y = []; for (let i = 0; i + 1 < P.length; i++) { const p = [P[Math.max(0, i - 1)], P[i], P[i + 1], P[Math.min(P.length - 1, i + 2)]], d = (a, b) => Math.sqrt(Math.max(1e-6, Math.hypot(a[0] - b[0], a[1] - b[1]))), t1 = d(p[0], p[1]) || 1e-3, t2 = t1 + d(p[1], p[2]), t3 = t2 + (d(p[2], p[3]) || 1e-3), n = 24; for (let k = 0; k < n; k++) { const t = t1 + (t2 - t1) * k / n, f = (a, b, ta, tb) => [(a[0] * (tb - t) + b[0] * (t - ta)) / (tb - ta), (a[1] * (tb - t) + b[1] * (t - ta)) / (tb - ta)], A1 = f(p[0], p[1], 0, t1), A2 = f(p[1], p[2], t1, t2), A3 = f(p[2], p[3], t2, t3), B1 = f(A1, A2, 0, t2), B2 = f(A2, A3, t1, t3), C = f(B1, B2, t1, t2); X.push(C[0]); Y.push(C[1]); } } X.push(P[P.length - 1][0]); Y.push(P[P.length - 1][1]);
  const s = [0]; for (let i = 1; i < X.length; i++) s.push(s[i - 1] + Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1])); const T = s[s.length - 1], n = Math.floor(T / STEP) + 1, o = { n, len: (n - 1) * STEP, x: new Float64Array(n), y: new Float64Array(n), h: new Float64Array(n), k: new Float64Array(n) }; let j = 0; for (let i = 0; i < n; i++) { const q = i * STEP; while (j < s.length - 2 && s[j + 1] < q) j++; const u = (q - s[j]) / Math.max(1e-9, s[j + 1] - s[j]); o.x[i] = X[j] + (X[j + 1] - X[j]) * u; o.y[i] = Y[j] + (Y[j + 1] - Y[j]) * u; }
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2); o.h[i] = Math.atan2(o.y[b] - o.y[a], o.x[b] - o.x[a]); } for (let i = 0; i < n; i++) { const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3); o.k[i] = wrapA(o.h[b] - o.h[a]) / ((b - a) * STEP); } return o;
}
const made = {};
// way: 'out' from the back of a lane past the gate and down the straight, 'in' from the last corner of the lap into a lane
export function line(way, l) { const id = way + l; if (made[id]) return made[id]; const P = way === 'out' ? [...(l ? [...lane(l, 43.5, 62.4), ...T1[l]] : WEST), ...ROAD, ...onPlan(L - 15.5, L - .5, 5), ...onPlan(4, 30, 5)] : [...onPlan(L - 42, L - .5, 5), ...onPlan(4, 5, 5), ...T0, ...T2[l], ...lane(l, 47.6, FRONT + .5)]; const o = made[id] = trace(P); o.gate = 0; if (way === 'out') { for (let i = 0; i < o.n; i++) if (o.y[i] > 66 && pastOut(o.x[i], o.y[i]) > 0) { o.gate = i * STEP; break; } } else for (let i = 0; i < o.n; i++) if (o.x[i] < -42.3 && o.y[i] < 32) { o.gate = i * STEP; break; } return o; }

// ------------------------------------------------------------------ the driver
export class Follower {
  // way 'out' | 'in', lane 1..3 (go(way, lane, kart): from wherever the kart is); pace: m/s at most (default the limiter), side: how hard it corners (m/s2), gap: metres left to the kart in front when parking
  constructor(yard, o = {}) { this.yard = yard; Object.assign(this, { way: 'out', lane: 3, pace: 12, side: 6, slow: 3, gap: .45, back: true }, o); this.go(this.way, this.lane); }
  go(way, l, k = null) { this.way = way; this.lane = l; if (k && way === 'out' && k.z[1] > 45 && k.z[0] < LANES[0].at(k.z[1]) - 1.1) l = 0; this.P = line(way, l); this.i = -1; this.n = 0; this.wt = 0; this.rt = 0; this.sg = 1; this.tries = 0; this.done = false; this.want = 0; this.wait = false; this.I = 0; this.J = 0; return this; }
  get left() { return this.P.len - this.i * STEP; }
  find(x, y, h, all) { const P = this.P; let a = all ? 0 : Math.max(0, this.i - 12), b = all ? P.n : Math.min(P.n, this.i + 40), m = 1e9, q = this.i < 0 ? 0 : this.i; for (let i = a; i < b; i++) { const dx = P.x[i] - x, dy = P.y[i] - y; let d = dx * dx + dy * dy; if (all) d += 2 * (1 - Math.cos(P.h[i] - h)); if (d < m) { m = d; q = i; } } this.i = q; this.off = Math.sqrt(m); }
  // one physics step; karts = the others that may stand in the way. Writes k.cmd and k.rev
  drive(k, karts = null) {
    if (this.n++ & 7) return; const dt = 8 * DT, z = k.z, P = this.P, c = Math.cos(z[2]), s = Math.sin(z[2]), x = z[0] - LR * c, y = z[1] - LR * s, u = z[3], v = Math.abs(u), C = k.cmd; if (this.way === 'in' && k.pz === 1 && z[1] > 46.8 && z[0] < LANES[0].at(z[1]) - 1.1) return void this.go('out', 0, k);      // west of the lanes there is no way in: round the front, out and once more
    this.find(x, y, z[2], this.i < 0 || this.off > 2.5);
    // --- as fast as the bends ahead allow
    let V = this.pace; const i0 = this.i, n = Math.min(P.n - 1, i0 + Math.ceil((v * v / (2 * this.slow) + 1.2) / STEP)); for (let i = i0; i <= n; i += 2) { const q = Math.abs(P.k[i]), w = q > .01 ? this.side / q : 400, d = (i - i0) * STEP - .25; const m = Math.sqrt(w + (d > 0 ? 2 * this.slow * d : 0)); if (m < V) V = m; }
    // --- karts in front, end of the lane, closed gate
    let room = 1e9; const near = (o) => { const w = o.z; if (o === k) return; const dx = w[0] - z[0], dy = w[1] - z[1]; if (dx * dx + dy * dy > 90) return; let m = 1e9, q = 0; for (let i = i0 + 4; i < Math.min(P.n, i0 + 110); i += 3) { const ex = P.x[i] - w[0], ey = P.y[i] - w[1], d = ex * ex + ey * ey; if (d < m) { m = d; q = i; } } if (m < 1.18 * 1.18) { const d = (q - i0) * STEP - LR - LONG; if (d < room && dx * c + dy * s > 0) room = d; } };
    for (const o of this.yard.still) near(o); if (karts) for (const o of karts) near(o);
    const g = P.gate - LR - NOSE - .5 - i0 * STEP; if (this.way === 'out' && k.pz === 1 && this.yard.out.a < .85 && g > -1) { const d = g - .3; if (d < room) room = d; }
    if (this.way === 'in') { if (k.pz === 0 && this.yard.in.a < .8 && g > -1 && g < 30) { /* gate closed: past it, another lap */ } if (k.pz === 1 && z[1] > 40) { const d = this.yard.room(k, this.lane, karts) - .02; if (z[1] > 44.5) { if (d < room) room = d; } } }
    if (room < 60) { const d = room - this.gap; V = Math.min(V, d > .02 ? Math.min(Math.sqrt(2 * 1.4 * d), 1.5 * d + .12) : 0); } this.room = room; this.wait = V < .05;
    // --- wheel: towards a point ahead on the line, and more when the kart turns less than it should
    const Ld = clamp(.38 * v + .95, 1.05, 3.2), j = Math.min(P.n - 1, i0 + Math.round(Ld / STEP)); let tx = P.x[j], ty = P.y[j]; const over = i0 + Math.round(Ld / STEP) - (P.n - 1); if (over > 0) { tx += Math.cos(P.h[P.n - 1]) * over * STEP; ty += Math.sin(P.h[P.n - 1]) * over * STEP; } const al = wrapA(Math.atan2(ty - y, tx - x) - z[2]), D = Math.hypot(tx - x, ty - y), kap = 2 * Math.sin(al) / Math.max(D, .6);
    let st = Math.atan(WB * kap) * 1.12; if (u > .8) { const e = kap - z[5] / u; this.I = clamp(this.I + e * dt * .9, -.18, .18); st += .32 * e * WB + this.I; } else this.I *= .98; if (Math.abs(al) > 1.6) st = al > 0 ? .5 : -.5; st = clamp(st, -.5, .5);
    // --- stuck: back a little with the wheel the other way, then again
    const go = V > .3; if (this.rt > 0) { this.rt -= dt; k.rev = 1; C.steer = -.45 * this.sg; C.thr = 0; C.brk = 0; if (this.rt <= 0) { k.rev = 0; this.i = -1; this.find(x, y, z[2], true); } return; } k.rev = 0;
    this.wt = go && v < .25 ? this.wt + dt : 0; if (this.wt > 1 && this.back) { this.wt = 0; this.tries++; this.rt = .9 + .35 * (this.tries % 4); this.sg = st >= 0 ? 1 : -1; if (this.tries % 5 === 4) this.sg = -this.sg; }
    if (this.way === 'in' && k.stall && k.stall.lane && k.stall.still > 1.6 && !k.stall.ok && this.back) { k.stall.still = 0; this.tries++; this.rt = 1.6; this.sg = wrapA(LANES[this.lane - 1].h - z[2]) >= 0 ? 1 : -1; }      // crooked in front of the lane: back and once more
    // --- feet
    const e = V - v; let th = 0, br = 0; if (V < .05) { br = .5; this.J = 0; } else { this.J = clamp(this.J + clamp(e, -.5, .5) * dt * .8, 0, .6); if (e > -.12) th = clamp(.06 + .7 * e + this.J, 0, 1); const m = V < 1.6 ? .05 : .22; if (e < -m) br = clamp(-.24 * (e + .5 * m) + (V < 1 ? .05 : 0), 0, .8); }
    { const d = Math.max(.04, room - this.gap), a = u * u / (2 * d); if (room < 60 && a > 1.1 && u > .1) { br = Math.max(br, Math.min(.8, .13 * a)); th = 0; this.J = 0; } } C.steer = st; C.thr = th; C.brk = br; this.want = V;
    if (this.way === 'out' ? k.pz === 0 && this.i * STEP > P.gate + 9 : k.stall && k.stall.ok) this.done = true;
  }
}
