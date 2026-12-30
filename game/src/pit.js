// The pits as the player meets them: which karts stand there, where he looks while he drives through, and the pit cameras' set-ups. Ground, walls and gates are in yard.js, the lines to drive in pitway.js.
import { NPLACE, spot } from './yard.js';
import { LINES, POSTS } from './yarddata.js';
import { Follower, line } from './pitway.js';
import { b as LR, clamp } from './phys.js';
import { L, wrapA } from './track.js';
import { Into } from './wayline.js';

// two karts on the workshop side, west of lane 1
const SINGLE = [[-62.75, 61.1, 94], [-62.9, 58.9, 88]];
// Who else is parked: [{ lane, place, x, y, h, id }], at most 15 (that many are in the picture, world.js), numbered 0..14: every number is always the same kart. Three lanes, never all full, most room in the right one. own = { lane, place }: nobody in front of it
export function crowd(rnd, own = null) {
  const n = (a, b) => a + Math.floor(rnd() * (b - a + 1)), N = [0, n(5, 6), n(4, 5), n(1, 2)], L = [], ids = [0, 1, 2, 3, 4, 5, 6, 8, 9, 11, 12, 13, 14];
  for (const l of [3, 2, 1]) for (let p = 1; p <= N[l]; p++) { const place = (own && own.lane === l ? own.place : 0) + p; if (place > NPLACE) break; const q = spot(l, place, {}); L.push({ lane: l, place, x: q.x + (rnd() - .5) * .10, y: q.y + (rnd() - .5) * .05, h: q.h + (rnd() - .5) * .06, id: l === 3 && p === 1 ? 7 : l === 2 && p === 1 ? 10 : ids.shift() }); }      // 7 and 10 have a driver who waits for his turn
  for (const [x, y, h] of SINGLE) L.push({ x, y, h: h / 57.2958, id: ids.shift() }); return L;
}

// where the driver looks: to the place on the way where the kart will be in a moment
export class Gaze {
  constructor() { this.P = null; this.i = 0; this.m = 1e9; }
  // angle from the nose, + = left. way 'out' | 'in', lane 1..3, 0 = west of the lanes
  at(k, way, lane) {
    const P = line(way, lane), z = k.z, x = z[0] - LR * Math.cos(z[2]), y = z[1] - LR * Math.sin(z[2]), all = P !== this.P || this.m > 4, a = all ? 0 : Math.max(0, this.i - 15), b = all ? P.n : Math.min(P.n, this.i + 40); let m = 1e9, q = 0;
    for (let i = a; i < b; i += all ? 3 : 1) { const d = (P.x[i] - x) ** 2 + (P.y[i] - y) ** 2; if (d < m) { m = d; q = i; } } this.P = P; this.i = q; this.m = m; if (m > 9) return 0;
    const j = Math.min(P.n - 1, q + Math.round(26 + 8 * Math.abs(z[3]))); return j - q < 12 ? 0 : clamp(wrapA(Math.atan2(P.y[j] - y, P.x[j] - x) - z[2]), -1.2, 1.2) * (1 - Math.sqrt(m) / 3);
  }
}
// a place to stand on the way near the kart, with nobody else on it: { x, y, h }
export function foothold(k, way, lane, still) {
  const P = line(way, lane), z = k.z, x = z[0] - LR * Math.cos(z[2]), y = z[1] - LR * Math.sin(z[2]); let m = 1e9, i = 0; for (let j = 0; j < P.n; j++) { const d = (P.x[j] - x) ** 2 + (P.y[j] - y) ** 2; if (d < m) { m = d; i = j; } }
  const q = { x: 0, y: 0, h: 0 }, put = () => { q.h = P.h[i]; q.x = P.x[i] + LR * Math.cos(q.h); q.y = P.y[i] + LR * Math.sin(q.h); }; put(); while (i > 0 && still.some(s => Math.hypot(s.z[0] - q.x, s.z[1] - q.y) < 2.1)) { i--; put(); } return q;
}

// driving help in the pits (input.pit): the small driver of pitway.js knows the way. Medium: he leads the wheel a little and stops behind the kart in front. Strong: he steers, comes free when he is stuck and parks, the person only holds the throttle
export class Lead {
  constructor(game) { this.g = game; this.q = null; this.box = null; this.at = this.n = 0; this.B = null; }      // box() = place of his own box on the starting grid while he is on the last metres to it (wayline.js, toBox)
  // lv = how much help with the steering (assist.js: 2 Medium, 3 Strong). true = this help is at work, the one for the track has a rest
  apply(k, lv) {
    if (lv > 2 && this.box && k === this.g.k && !k.pz) { if (!(this.n++ & 15)) this.at = this.box(); if (this.at) return (this.B || (this.B = new Into())).drive(k, this.at); } this.B = null;
    const y = this.g.yard, s = k.loc.s; if (k !== this.g.k || lv < 2 || !(k.pz || y.in.want && (s > L - 45 || s < 20))) { if (this.q) { this.q = null; k.rev = 0; } return false; }
    const way = k.pz === 2 ? 'out' : k.pz ? this.g.way : 'in', lane = k.pz === 1 || this.g.cars ? this.g.lane : way === 'in' ? y.best() : 3; if (!this.q) { this.q = Object.create(k); this.q.cmd = { steer: 0, thr: 0, brk: 0 }; this.q.rev = 0; this.F = new Follower(y, { way, lane, side: 4.5, pace: 5.4 }); this.F.go(way, lane, k); } const F = this.F, q = this.q, a = q.cmd, c = k.cmd; F.back = lv > 2;
    if (way !== F.way || lane !== F.lane && F.lane) F.go(way, lane, k); F.drive(q, this.g.cars); const near = k.pz === 1 && k.z[1] > 44.6 && way === 'in' || way === 'out' && y.out.a < .85;
    if (lv < 3) { if (!q.rev) c.steer += .45 * (a.steer - c.steer); if (near && a.brk > .02) { c.thr = 0; c.brk = Math.max(c.brk, a.brk); } return true; }
    c.steer = clamp(a.steer + .35 * c.steer, -.5, .5); if (c.brk > .05) { k.rev = 0; return true; } if (c.thr > .05) { c.thr = a.thr; c.brk = a.brk; k.rev = q.rev; } else { k.rev = 0; if (near) c.brk = Math.max(c.brk, a.brk); } return true;
  }
}

// ------------------------------------------------------------------ pit cameras: eye and target in kart axes (x forward, y left, z up), first and last position, seconds
// pan = the camera turns this much (rad) away from the kart, so that the kart stands to the right of the menu. The sun stands on the left, a little behind the karts, 17 degrees high: from the left the driver is lit, from the right he stands against the light
// Five kinds of picture. Each has several places for the camera, because he may stand in any lane behind anybody: the first with a free view is taken, the first of all is made for the front of the right lane, where the game begins
const D = Math.PI / 180, arc = (a0, a1, d0, d1, z0, z1, o) => ({ a: [d0 * Math.cos(a0 * D), d0 * Math.sin(a0 * D), z0], b: [d1 * Math.cos(a1 * D), d1 * Math.sin(a1 * D), z1], t0: [.0, .02, .62], t1: [.02, 0, .64], f: [0, 0, .86], ...o });
const LOOK = [
  [arc(24, 14, 3.5, 3.3, 1.0, .88, { fov: 34, T: 12, bk: .8, pan: .105 }), arc(10, 3, 3.5, 3.3, 1.02, .92, { fov: 34, T: 12, bk: .8, pan: .105 }), arc(-12, -22, 3.5, 3.3, 1.0, .9, { fov: 34, T: 12, bk: .8, pan: .105 }), ...[1, -1].map(s => arc(s * 10, s * 4, 4.4, 4.25, 2.32, 2.24, { fov: 29, T: 12, bk: .7, pan: .105, t0: [.1, 0, .72], t1: [.1, 0, .74], f: [.1, 0, .9] }))],      // three-quarter front, the hills and the grey arch behind
  [arc(121, 113, 3.2, 3.2, 1.24, 1.14, { fov: 36, T: 11, bk: .7, pan: .075, t0: [.12, 0, .62], t1: [.10, .02, .64], f: [-.1, .1, .9] }), arc(150, 138, 2.95, 3.05, 1.28, 1.16, { fov: 37, T: 11, bk: .7, pan: .10, t0: [.25, 0, .62], t1: [.22, .02, .64], f: [-.1, .1, .9] }), arc(-150, -140, 2.95, 3.0, 1.30, 1.22, { fov: 37, T: 11, bk: .7, pan: .10, t0: [.25, 0, .62], t1: [.22, 0, .64], f: [-.1, -.1, .9] }), { a: [-1.70, .56, 1.56], b: [-1.52, .42, 1.50], t0: [1.6, -.05, .36], t1: [1.6, 0, .40], fov: 50, T: 10, f: [-.1, 0, .95], bk: .5, pan: .10 }],      // from behind on the sunny side, the way out ahead; between other karts over the shoulder
  [{ a: [2.0, -1.18, .27], b: [1.62, -1.32, .33], t0: [.45, -.08, .46], t1: [.30, .02, .52], fov: 43, T: 9, f: [.45, -.45, .3], bk: 1, pan: .10 }, { a: [2.0, 1.18, .27], b: [1.62, 1.32, .33], t0: [.45, .08, .46], t1: [.30, -.02, .52], fov: 43, T: 9, f: [.45, .45, .3], bk: 1, pan: .02 }, { a: [-2.15, .62, .36], b: [-1.95, .10, .42], t0: [.3, 0, .60], t1: [.35, 0, .66], fov: 46, T: 9, f: [-.6, 0, .6], bk: .8, pan: .10 }, { a: [-2.15, -.62, .36], b: [-1.95, -.10, .42], t0: [.3, 0, .60], t1: [.35, 0, .66], fov: 46, T: 9, f: [-.6, 0, .6], bk: .8, pan: .10 }],      // low at the front wheel
  [{ eye: 1, T: 11, bk: .25, f: [1.2, 0, .5], pan: 0 }],                                                                                                                                                                                  // the driver's own eyes
  [arc(-52, -66, 3.7, 3.5, 1.12, 1.04, { fov: 34, T: 11, bk: .85, pan: .105 }), arc(122, 108, 3.4, 3.3, 1.30, 1.25, { fov: 35, T: 11, bk: .85, pan: .10 }), ...[-1, 1].map(s => arc(s * 5, s * 13, 4.5, 4.35, 2.36, 2.28, { fov: 22, T: 11, bk: .8, pan: .08, t0: [0, 0, .84], t1: [0, 0, .86] }))],      // from the side over the tyres, the other karts and the roof behind
];
export const SHOTS = LOOK.map(k => k[0]);
// after a race, in the middle of a full lane where nothing else fits: a portrait past the kart in front, from the side with more room
const NEAR = [-1, 1].map(s => ({ a: [1.62, s * 1.32, 1.34], b: [1.50, s * 1.18, 1.28], t0: [-.02, 0, .80], t1: [-.02, 0, .82], fov: 42, T: 11, f: [-.1, 0, .9], bk: .6, pan: .10 }));
// what stands at this point of the pits, as height: rows of tyres (the free side of an outline is on its left), rails under the roof posts, building
const TOP = { t: .5, r: .24, b: 2.8 }, DEEP = { t: 1.1, r: 0, b: 6 };
export function top(x, y) {
  let z = 0; for (const [, k, closed, P] of LINES) { const h = TOP[k]; if (!h || h <= z) continue; let near = 1e9, side = 0, odd = false; const n = P.length; for (let i = 0; i < n - (closed ? 0 : 2); i += 2) { const j = (i + 2) % n, ax = P[i] / 100, ay = P[i + 1] / 100, bx = P[j] / 100, by = P[j + 1] / 100, dx = bx - ax, dy = by - ay, u = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = Math.hypot(ax + dx * u - x, ay + dy * u - y); if (d < near) { near = d; side = dx * (y - ay) - dy * (x - ax); } if (closed && ay > y !== by > y && x < dx * (y - ay) / dy + ax) odd = !odd; }
    if (near < .12 || (closed ? odd : side < 0 && near < DEEP[k])) z = h; } return z;
}
// at = { x, y, h } of the own kart, still = the parked ones: up to five set-ups that show him and not somebody's back. A kind of picture for which there is no room at this place is left out, his own eyes are always there
// man: after a race the people in the karts wave, and a hand in front of the lens is a giant's: whoever is in the picture is ROOM metres away, the second number where the lanes are full. REACH = helmet and hands, as they move then (forward, left, up)
const ROOM = [2.3, 1.5], REACH = [[-.25, 0, 1.2], [.2, .62, 1.45], [.2, -.62, 1.45], [.55, .3, 1.05], [.55, -.3, 1.05], [.1, .3, 1.65], [.1, -.3, 1.65]];
export function setups(at, still) {
  let room = ROOM[0]; const men = []; for (const { man, z } of still) if (man) { const c = Math.cos(z[2]), q = Math.sin(z[2]); for (const [f, l, u] of REACH) men.push([z[0] + c * f - q * l, z[1] + q * f + c * l, u]); } const alone = (S) => { for (const u of [0, .25, .5, .75, 1]) { const mid = (a, b) => W(a.map((v, i) => v + (b[i] - v) * u)), e = mid(S.a, S.b), t = mid(S.t0, S.t1), yaw = Math.atan2(t[1] - e[1], t[0] - e[0]) + S.pan, pitch = Math.atan2(t[2] - e[2], Math.hypot(t[0] - e[0], t[1] - e[1])), high = S.fov * Math.PI / 360, wide = Math.atan(Math.tan(high) * 2.4) + .1; for (const [x, y, z] of men) { const l = Math.hypot(x - e[0], y - e[1]); if (Math.hypot(l, z - e[2]) < room && Math.abs(wrapA(Math.atan2(y - e[1], x - e[0]) - yaw)) < wide && Math.abs(Math.atan2(z - e[2], l) - pitch) < high + .14) return false; } } return true; };
  const O = []; for (const s of still) { const z = s.z, c = Math.cos(z[2]), q = Math.sin(z[2]), add = (f, r, h) => O.push([z[0] + c * f, z[1] + q * f, r, h]); add(.12, .74, .62); add(-.52, .36, 1.04); if (s.id === 7 || s.id === 10) add(-.2, .40, 1.26); }
  const P = []; for (const [, k, x, y, r] of POSTS) { O.push([x / 100, y / 100, Math.max(.12, r / 100), k === 'p' ? 2.7 : .7]); if (k === 'p') P.push(O[O.length - 1]); } const c = Math.cos(at.h), q = Math.sin(at.h), W = (p) => [at.x + c * p[0] - q * p[1], at.y + q * p[0] + c * p[1], p[2]];
  const free = (S) => { if (men.length && !alone(S)) return false; for (const u of [0, .5, 1]) { const e = W(S.a.map((v, i) => v + (S.b[i] - v) * u)); for (const g of [[0, 0, .95], [.35, 0, .62], [-.5, 0, .9], [.95, 0, .4]]) { const all = g[0] >= 0 && g[0] < .9; /* the back of the seat and the nose: only no post in front of them */ const t = W(g), dx = t[0] - e[0], dy = t[1] - e[1], l = dx * dx + dy * dy; for (const [x, y, r, h] of all ? O : P) { if (Math.hypot(x - e[0], y - e[1]) < r + .25 && e[2] < h + .12) return false; const m = clamp(((x - e[0]) * dx + (y - e[1]) * dy) / l, 0, 1); if (Math.hypot(e[0] + dx * m - x, e[1] + dy * m - y) < r && e[2] + (t[2] - e[2]) * m < h) return false; } if (all) for (let i = 0; i < 10; i++) { const m = i / 10, z = e[2] + (t[2] - e[2]) * m; if (z < 2.8 && top(e[0] + dx * m, e[1] + dy * m) > z - (i ? 0 : .06)) return false; } } } return true; };
  const some = () => LOOK.some(k => k.some(S => !S.eye && free(S))), near = men.length && !some() && (room = ROOM[1], !some()), L = [...LOOK, ...(near ? [NEAR] : [])].map(k => k.find(S => S.eye || free(S))), high = (S) => S && !S.eye && S.a[2] > 2.2; if (high(L[0]) && high(L[4])) L[4] = null; /* not twice from the front above */ return L.filter(Boolean).sort((a, b) => men.length ? !!a.eye - !!b.eye : 0);
}
