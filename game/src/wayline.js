// Light on the ground where the driving line says nothing: out of a lane through the gate onto the track, from the track through the open gate into a lane, and from the last corner into the own box of the starting grid (race day, rules: raceday.js).
// The way lies still on the ground, like the racing line (guide.js), wherever the kart is: out of the own lane through the gate onto the driving line, from the driving line to the box, from the driving line through the gate into the lane. It is seen from just in front of the kart on and ends where the kart has to stop: at a closed gate, behind the kart in front, at the box. In the pits it is thin and white, because nobody is asked for more than 20 km/h there. On the track it has the colours of the racing line: blue = throttle, amber = foot off, red = brake, worked out from the real speed.
// road() decides what is to be seen, Way works it out (both pure JS, test/wayline.test.mjs), makeWay() paints it: one drawing, and none while nothing is shown. While it is there the racing line is not (help.js sets st.aid = -1). They change over where both lie in the same place.
import { HEAD, VHEAD, LIGHT } from './gfx/glsl.js';
import { line, trace } from './pitway.js';
import { FRONT, NOSE, TAIL, LANES, laneOf } from './yard.js';
import { b as LR, WB, clamp } from './phys.js';
import { plan, planAt, planH, L, wrapA, Locator } from './track.js';
import { slot, toPole, PART } from './raceday.js';

const ST = .1, sst = (x, a, b) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
export const SHOW = 60, DEEP = 2.35;                      // the way into the box is shown from here (m before it), and ends so far behind its front line: there the box itself begins (gridbox.js)
const REST = { box: .35, lane: .45, gate: .8, pole: 3 };  // the nose stops so far before the front line of the box, the kart in front, the closed gate, the pole that is still on its way
const F = { brake: 2.3, coast: .65, go: 1.2, len: 14, pits: 5.4, see: 46, near: 15 };      // m/s2: calm braking, foot off, foot down; longest red part (m), speed in the pits (m/s); so far ahead it can be seen on the track and in the pits (m)

// ================================================================ the ways, as the NOSE of the kart goes when its rear axle follows the line of pitway.js. One point every 10 cm of that line
const made = {};
function build(id, R, back, o = {}) {
  const n = R.n, d = back + NOSE, P = { id, n, rx: R.x, ry: R.y, rh: R.h, rk: R.k, back, d, x: new Float64Array(n), y: new Float64Array(n), s: new Float64Array(n), gate: o.gate ? Math.round(o.gate / ST) : -1, in: o.in, out: o.out, end: n - 1 };
  for (let i = 0; i < n; i++) { P.x[i] = R.x[i] + d * Math.cos(R.h[i]); P.y[i] = R.y[i] + d * Math.sin(R.h[i]); }
  // the bends of the line change in steps, the nose would swing out with a kink: rounded over a metre, twice
  for (let r = 0; r < 2; r++) for (const A of [P.x, P.y]) { const q = A.slice(), w = 6; for (let i = 1; i < n - 1; i++) { const m = Math.min(w, i, n - 1 - i); let t = 0; for (let j = i - m; j <= i + m; j++) t += q[j]; A[i] = t / (2 * m + 1); } }
  // where the racing line takes over, or has been until then, both lie in the same place: the nose runs a hand's breadth outside the line of the kart's middle in a bend
  { const loc = new Locator(), a = o.gate && !o.in ? P.gate + 60 : 0, b = o.in ? P.gate - 80 : n; for (let i = a; i < b; i++) { if (i === a) loc.reset(P.x[i], P.y[i]); else loc.update(P.x[i], P.y[i]); const w = o.box ? 1 - sst(i, 200, 300) : o.in ? 1 - sst(i, b - 100, b) : sst(i, a, a + 60), h = planH(loc.s), e = Math.abs(loc.e) < .4 ? loc.e * w : 0; P.x[i] += Math.sin(h) * e; P.y[i] -= Math.cos(h) * e; } }
  for (let i = 1; i < n; i++) P.s[i] = P.s[i - 1] + Math.hypot(P.x[i] - P.x[i - 1], P.y[i] - P.y[i - 1]); P.sg = P.gate >= 0 ? metre(P, P.gate - d / ST) : NaN; return P;
}
// metre of the way at the point i (also between two points and beyond the ends), and how much a metre belongs to the pits: 0 track .. 1 pits
const metre = (P, i) => i <= 0 ? i * ST : i >= P.n - 1 ? P.s[P.n - 1] + (i - P.n + 1) * ST : P.s[Math.floor(i)] + (P.s[Math.floor(i) + 1] - P.s[Math.floor(i)]) * (i - Math.floor(i)), pits = (P, s) => P.gate < 0 ? 0 : P.in ? sst(s, P.sg - 3, P.sg + 2) : 1 - sst(s, P.sg + 1, P.sg + 8);
// way 'out' | 'in' with a lane (0 = west of the lanes, only out), 'box' with a place 1..12
export function path(way, q) {
  const id = way + q; if (made[id]) return made[id]; if (way !== 'box') { const R = line(way, q); return made[id] = build(id, R, LR, { gate: R.gate, in: way === 'in', out: way === 'out' }); }
  // on the driving line round the last corner, then over to the box between 34 and 12 m before the finish line, as the computer drivers do it
  const g = slot(q - 1), a = -34, b = Math.min(-12, g.S - 1.5), X = []; for (let S = g.S - SHOW - 6; S < g.S + .8; S += 1.9) X.push(S); X.push(g.S + 1); const at = (S) => { const s = ((S % L) + L) % L, h = planH(s), e = g.e * sst(S, a, b); return [planAt(plan.x, s) - Math.sin(h) * e, planAt(plan.y, s) + Math.cos(h) * e]; };
  const R = trace(X.map(at)), P = made[id] = build(id, R, 0, { box: 1 }), h = planH((g.S + L) % L), fx = at(g.S), nx = fx[0] + NOSE * Math.cos(h), ny = fx[1] + NOSE * Math.sin(h); let m = 1e9; for (let i = P.n >> 1; i < P.n; i++) { const c = Math.hypot(P.x[i] - nx, P.y[i] - ny); if (c < m) { m = c; P.end = i; } } return P;
}

// ================================================================ what is to be seen now
const Q = { way: '', q: 0, k: 0, stop: NaN, hard: 0, only: false };
let was = '', lane = 3, laneT = 0;
// stop = how far the nose may go, in metres of the way (NaN = nothing in the way); hard = 1: something shut is there; only = just amber, red and the white of the pits (setting "Braking only")
// g = window.__game. null = nothing: he waits for the wave, stands, races, has switched the racing line off, or nobody drives
let said = 0; export const road = (g) => { try { const q = seen(g); first(g, q); return q; } catch (e) { if (!said++) console.error(e); was = ''; return null; } };      // a fault here takes the light away, not the picture
// once for every driver without a lap time: what the colours mean, while he rolls out of the pits and nothing else stands on the screen. On the dark plate of the tips, for four and a half seconds at least, also when he is through the gate sooner
const HINT = 'Follow the line. Blue:\u00a0full\u00a0throttle.<br>Amber:\u00a0let\u00a0go. Red:\u00a0brake.'; let hint = 0, hintT = '';
function first(g, q) { const G = g.game, H = g.hud; if (hint && G.k.pz !== 1 && Math.abs(G.k.t - hint) > 4.5) { hint = 0; if (H.newsEl && H.newsEl.textContent === hintT) H.unnews(); } if (!q || q.way !== 'out' || q.only || G.best !== null || G.k.pz !== 1 || G.k.v < 1.2 || !H || !g.board) return; const T = g.cfg.told || (g.cfg.told = {}), n = 'line ' + g.board.player(); if (T[n]) return; T[n] = 1; hint = G.k.t || .001; H.news(HINT, 7000, 'd'); hintT = H.newsEl.textContent; g.hooks.save(); }
function seen(g) {
  const G = g.game, R = g.racing, D = R.on ? R.day : null, k = G.k, z = k.z, Y = G.yard, on = g.cfg.show.line && !g.hidden && (R.on ? D && R.live && R.mine && !(R.mine.marshal > 0) : G.mode === 'drive' && !G.auto && !(G.hold > 0) && G.kind !== 'corner'), last = was; was = ''; if (!on || !Y) return null;
  const p = D ? D.K[R.me].p : -1, s = k.loc.s, r = Q; let way = ''; if (D && (p === PART.pits || p === PART.box || p === PART.race || p === PART.parked)) return null;
  if (k.pz === 2 || k.pz === 1 && G.way !== 'in') way = 'out'; else if (k.pz === 1) way = 'in';
  else if (last === 'out' && s > L - 34 && s < L - 12 && !(D && p >= PART.set)) way = 'out';      // from here on the way out lies on the driving line
  else if (D && p === PART.set) { const b = R.race.box(R.me); if (b.d < SHOW && b.d > -.5) way = 'box'; }
  else if (Y.in.want && (D ? p === PART.back : G.wish || G.ended || G.slowIn && G.in.thr < .1) && toPole(s) < 54 && toPole(s) > -4) way = 'in'; if (!way) return null;
  r.way = was = way; r.k = clamp(G.lineK, 0, 1); r.only = g.cfg.show.line === 'brake'; r.stop = NaN; r.hard = 0; if (way === 'box') { r.q = R.race.box(R.me).place; r.stop = path('box', r.q).end * ST - REST.box; return r; }
  // the lane: his own on the way out, on the way in the one the marshal shows
  if (k.pz === 1) lane = way === 'out' && z[0] < -61.4 && z[1] > 45 ? 0 : G.lane || 3; else if (way === 'in' && --laneT < 0) { laneT = 40; lane = D ? D.a[R.me].given && D.K[R.me].lane || D.free(R.me) : Y.best(); } else if (way === 'out' && !lane) lane = 3; r.q = lane;
  const P = path(way, lane); if (way === 'out') { if (k.pz === 1 && Y.out.a < .85) { r.stop = P.gate * ST - P.d - REST.gate; r.hard = 1; } return r; }
  if (!k.pz && Y.in.a < .8) { r.stop = P.gate * ST - P.d - REST.pole; r.hard = 1; return r; }
  // the end of the lane, or the last kart that stands in it
  let y = FRONT + TAIL; const see = (o) => { const w = o.z; if (o === k || o.pz === 0 || w[1] <= z[1] + .8 || w[1] < 44 || w[1] > FRONT + .6 || w[1] > y || laneOf(w[0], w[1]) !== lane || Math.abs(w[0] - LANES[lane - 1].at(w[1])) > .95) return; y = w[1]; }; for (const o of Y.still) see(o); if (G.cars) for (const o of G.cars) if (o.v < 1) see(o); y -= TAIL + REST.lane; let i = P.n - 1; while (i > P.gate && P.y[i] > y) i--; r.stop = i * ST; return r;
}

// place of the own box while he is on the last metres to it, otherwise 0
export function toBox(g) { try { const R = g.racing, D = R.on ? R.day : null; if (!D || !R.mine || D.K[R.me].p !== PART.set) return 0; const b = R.race.box(R.me); return b.d < SHOW && b.d > -.5 ? b.place : 0; } catch (e) { return 0; } }

// ================================================================ driving help Strong (pit.js, Lead): the kart finds the way into its box as it does through the pits. The help of the track would hold it on the driving line, two metres beside the left boxes. He only holds the throttle; when he brakes or lets go, that counts
export class Into {
  constructor() { this.i = -1; this.n = 0; this.a = { steer: 0, thr: 1, brk: 0 }; }
  // k = kart, q = place 1..12. The feet from 60 m before the box, the wheel from the end of the last corner on: true = the wheel is mine, false = the help of the track goes on steering
  drive(k, q) {
    const P = path('box', q), z = k.z, c = k.cmd, a = this.a, v = k.v, s = k.loc.s, my = s > L - 37 || s < L / 2; if (!(this.n++ & 7)) {
      const all = this.i < 0; let m = 1e9, j = 0; for (let i = all ? 0 : Math.max(0, this.i - 10), n = all ? P.n : Math.min(P.n, this.i + 40); i < n; i++) { const d = (P.rx[i] - z[0]) ** 2 + (P.ry[i] - z[1]) ** 2; if (d < m) { m = d; j = i; } } this.i = j;
      const g = j + Math.round((1.1 + .45 * v) / ST), e = Math.min(g, P.end), o = (g - e) * ST, h = P.rh[P.end], x = P.x[e] + o * Math.cos(h) - z[0], y = P.y[e] + o * Math.sin(h) - z[1]; a.steer = clamp(Math.atan(WB * 2 * Math.sin(wrapA(Math.atan2(y, x) - z[2])) / Math.hypot(x, y)) * 1.15, -.5, .5);
      const r = (P.end - j) * ST - REST.box - .1, u = Math.min(9.5, Math.sqrt(2.4 * Math.max(r, 0)) + .1) - v, w = v * v / (2 * Math.max(r, .04)); a.thr = r > .06 && u > -.1 && w < 1.4 ? clamp(.12 + .7 * u, 0, 1) : 0; a.brk = r < .06 ? .5 : w > 1.5 ? clamp(.12 * w, 0, .7) : 0;
    }
    if (my) c.steer = clamp(a.steer + .35 * c.steer, -.5, .5); if (c.brk > .05) return my; if (c.thr > a.thr) c.thr = a.thr; c.brk = a.brk; return my;
  }
}

// ================================================================ one kart on its way. The way itself does not move; what changes is the place of the kart on it, the colours and how bright it is
export const NW = 256, HOP = 5;                            // points of the band at most, half a metre apart
const RUN = 24;                                            // fastest speed of a colour change over the ground (m/s), as on the racing line
export class Way {
  constructor() { this.z = new Float32Array(3); this.fresh(null); this.a = 0; }
  fresh(P) { this.P = P; this.i = -1; this.off = 0; this.r = 0; this.s = 0; this.first = true; this.zz = [NaN, NaN, NaN]; this.stop = NaN; this.hard = 0; this.bar = 0; }
  // the band on the ground, once for every way: pos (x, y, metres beside the middle, metre of the way), dat (half width of the line, share of the pits). Returns the number of points
  static band(P, pos, dat) {
    const n = Math.min(NW, Math.floor((P.n - 1) / HOP) + 1); for (let j = 0; j < n; j++) { const t = j * HOP, a = Math.max(0, t - 1), b = Math.min(P.n - 1, t + 1), tx = P.x[b] - P.x[a], ty = P.y[b] - P.y[a], l = Math.hypot(tx, ty) || 1, w = pits(P, P.s[t]); for (let r = 0; r < 2; r++) { const u = r ? .5 : -.5, o = (j * 2 + r) * 4, h = (j * 2 + r) * 2; pos[o] = P.x[t] - ty / l * u; pos[o + 1] = P.y[t] + tx / l * u; pos[o + 2] = u; pos[o + 3] = P.s[t]; dat[h] = .175 - .055 * w; dat[h + 1] = w; } } return n;
  }
  // the point m metres ahead of the nose
  ahead(m, o = [0, 0]) { const P = this.P, s = this.s + m; let a = 0, b = P.n - 1; while (b - a > 1) { const c = (a + b) >> 1; if (P.s[c] <= s) a = c; else b = c; } const f = (s - P.s[a]) / Math.max(1e-6, P.s[b] - P.s[a]); o[0] = P.x[a] + (P.x[b] - P.x[a]) * f; o[1] = P.y[a] + (P.y[b] - P.y[a]) * f; return o; }
  // st = state of the kart in this picture, q = road(), dt = seconds. true = there is something to paint: s = metre of the way where the nose is, z = from here amber, from here red, both until here, end = end of the line, w0 .. w1 = white (all in metres ahead of the nose), see = so far it can be seen, reach = so far it has grown, a = brightness of the whole
  update(st, q, dt) {
    const P = q ? path(q.way, q.q) : null; if (!P || P !== this.P && this.P) { this.a = Math.max(0, this.a - dt / (P ? .12 : .25)); if (this.a > 0) return true; this.fresh(null); if (!P) return false; }
    if (P !== this.P) this.fresh(P); const v = Math.max(0, st.v), x = st.x - P.back * Math.cos(st.h), y = st.y - P.back * Math.sin(st.h);
    // ---- where on the way
    { const all = this.i < 0 || this.off > 3; let a = all ? 0 : Math.max(0, this.i - 15), b = all ? P.n : Math.min(P.n, this.i + 45), m = 1e9, j = 0; for (let i = a; i < b; i += all ? 2 : 1) { const dx = P.rx[i] - x, dy = P.ry[i] - y; let d = dx * dx + dy * dy; if (all) d += 6 * (1 - Math.cos(P.rh[i] - st.h)); if (d < m) { m = d; j = i; } } this.i = j; this.off = Math.hypot(P.rx[j] - x, P.ry[j] - y); }
    const i = this.i, at = clamp(i + clamp(((x - P.rx[i]) * Math.cos(P.rh[i]) + (y - P.ry[i]) * Math.sin(P.rh[i])) / ST, -9, 9), 0, P.n - 1.01), s = this.s = metre(P, at), gate = P.sg - s;
    // ---- colours: where does the foot come off, where does the brake begin, so that he is slow enough at the gate, or stands at the end
    if (q.stop === q.stop) { this.stop = metre(P, q.stop / ST) - s; this.hard = q.hard; } else this.stop = NaN; let vT = 0, dT = this.stop; if (P.in && gate > -1) { const g = gate - .5; if (!(dT < g + 4)) { dT = g; vT = F.pits; } } let A = NaN, B = NaN;
    if (dT === dT && dT > .05) { const v1 = vT * vT + 2 * F.brake * F.len, d1 = dT - F.len, v2 = v * v; let a = (v1 + 2 * F.coast * d1 - v2) / (2 * (F.go + F.coast)); if (a < d1) { a = Math.max(a, 0); B = a > 0 ? d1 : (vT * vT + 2 * F.brake * dT - v2) / (2 * (F.brake - F.coast)); } else { B = (vT * vT + 2 * F.brake * dT - v2) / (2 * (F.go + F.brake)); a = B - .4 * v; } B = clamp(B, 0, dT); A = clamp(Math.min(a, B), 0, dT); if (v < .3 && dT < 1.2) A = B = dT; }
    // on the ground they stay where they are; they move only as fast as the eye follows
    { const Z = this.zz, r = RUN * dt, set = (n, m) => { const t = m === m ? s + m : NaN; Z[n] = t !== t || Z[n] !== Z[n] || this.first ? t : Z[n] + clamp((t - Z[n]) * (1 - Math.exp(-dt / .16)), -r, r); this.z[n] = Z[n] === Z[n] ? Z[n] - s : 1e3; }; set(0, A); set(1, B); set(2, dT); }
    this.w0 = P.in ? gate : P.out ? -9 : 1e3; this.w1 = P.out ? gate + 7 : 1e3; this.end = this.stop === this.stop ? P.gate < 0 ? this.stop + REST.box - DEEP : this.stop : 1e3; { const want = this.stop === this.stop && P.gate >= 0 ? 1 : 0; this.bar += clamp(want - this.bar, -dt / .15, dt / .15); }
    // ---- brightness: grows out of the kart, thin in the pits, gone where nobody has to look yet
    this.r = this.first && !st.aidWas ? 0 : Math.min(60, this.r + dt * (12 + v)); this.reach = Math.max(this.r, P.gate < 0 || P.in && gate > 0 ? 60 : 0); this.see = P.out ? F.near + (F.see - F.near) * (1 - pits(P, s)) : F.see; this.from = P.in ? Math.max(gate, 0) : 0;
    this.first = false; this.a = Math.min(1, this.a + dt / .25); this.k = q.k; this.only = q.only ? 1 : 0; return true;
  }
  // brightness of the paint m metres ahead (the vertex shader below says the same)
  light(m) { const P = this.P; return sst(m, .15, 2.2) * (1 - sst(m, .62 * this.see, this.see)) * (1 - pits(P, this.s + m) * sst(m - this.from, F.near * .55, F.near)) * (1 - sst(m, this.reach - 2.5, this.reach)); }
}

// ================================================================ the picture
export function makeWay(W) {
  // Written anew only when it is another way. "Dynamic", so that world.js does not let go of the arrays once they are uploaded
  const { THREE, mat } = W, w = new Way(), g = new THREE.BufferGeometry(), pos = new Float32Array(NW * 2 * 4), dat = new Float32Array(NW * 2 * 2), A = new THREE.BufferAttribute(pos, 4), B = new THREE.BufferAttribute(dat, 2), I = new Uint16Array((NW - 1) * 6); for (let i = 0; i < NW - 1; i++) I.set([i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3], i * 6); for (const a of [A, B]) a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('p0', A); g.setAttribute('p1', B); g.setIndex(new THREE.BufferAttribute(I, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  const u = { uWz: { value: new THREE.Vector4(1e3, 1e3, 1e3, 1e3) }, uWw: { value: new THREE.Vector4(1e3, 1e3, 0, 0) }, uWa: { value: new THREE.Vector4(0, 0, 1, 0) }, uWk: { value: new THREE.Vector2(0, 0) } }; let has = null, n = 0;
  const m = new THREE.Mesh(g, mat({ side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -5, u,
    // uWa: metre of the way where the nose is, so far it has grown, so far it can be seen, start of the pits
    vs: VHEAD + `in vec4 p0; in vec2 p1; uniform vec4 uWa; out vec3 vP; out vec2 vU; out vec3 vA; void main(){ vP=up3(vec3(p0.xy,.006)); float m=p0.w-uWa.x; vU=vec2(p0.z,m); vA=vec3(p0.w,smoothstep(.15,2.2,m)*(1.-smoothstep(.62*uWa.z,uWa.z,m))*(1.-p1.y*smoothstep(${(F.near * .55).toFixed(2)},${F.near.toFixed(2)},m-uWa.w))*(1.-smoothstep(uWa.y-2.5,uWa.y,m)),p1.x); gl_Position=proj(vP); }`,
    // uWz: amber from, red from, both until, end of the line (metres ahead of the nose). uWw: white from .. to, bar at the end (0..1), 1 = something shut stands there. Against the sun the paint darkens the road as the racing line does (near.js): yr = brightness of the road, yp = what is left of it, kd = the same for the picture that is there already. White on concrete in the sun is hardly to be seen: in the pits the arrows stand on a darker band. uWk: strength, 1 = nothing in blue
    fs: HEAD + LIGHT + `uniform vec4 uWz,uWw; uniform vec2 uWk; uniform sampler2D tSun; uniform vec4 uSunBox; uniform float uSunOn; in vec3 vP; in vec2 vU; in vec3 vA;
      void main(){ const vec3 AMB=vec3(.9301,.3712,0.),RED=vec3(.7157,.0273,.0296),BLU=vec3(.0110,.1274,.5149),WHI=vec3(.66,.72,.76),UP=vec3(0.,1.,0.); float an=abs(vU.x),ds=vU.y,hw=vA.z,al_=fwidth(vU.x)*.75,ph=(vA.x+an*1.15)/1.5,fp=max(fwidth(vA.x)/1.5,1e-4),aw=fwidth(ds)*.75;
        float wh=step(uWw.x,ds)*step(ds,uWw.y),isa=step(uWz.x,ds)*step(ds,uWz.z),isr=step(uWz.y,ds)*step(ds,uWz.z); vec3 lc=mix(BLU,WHI,wh); lc=mix(lc,AMB,isa); lc=mix(lc,RED,isr); float vis=mix(1.,max(wh,max(isa,isr)),uWk.y); wh*=1.-max(isa,isr);
        float core=1.-smoothstep(hw-.025-al_,hw+al_,an),edge=core*smoothstep(hw-.060-al_,hw-.040+al_,an),ch=fract(ph),chev=clamp(ch/max(.05,fp),0.,1.)*clamp((.41-ch)/max(.05,fp)+.5,0.,1.); chev=mix(chev,.38,smoothstep(.35,.9,fp)); float a=max(edge,core*mix(.42,.88,chev));
        a*=vis; { float w=core*mix(.04,.94,chev),d=max(core*.46,(1.-smoothstep(hw+.030-al_,hw+.045+al_,an))*(1.-core)*.50),t=max(w,d); a=mix(a,t,wh); lc=mix(lc,mix(vec3(.010,.013,.016),WHI,clamp(w/max(t,1e-3),0.,1.)),wh); }
        float e=uWz.w-ds; a*=clamp(e/max(aw,.02)+.5,0.,1.); float bar=uWw.z*(1.-smoothstep(.05-min(aw,.03),.075+aw,abs(e-.06)))*(1.-smoothstep(.42-al_,.45+al_,an)); a=max(a,bar); lc=mix(lc,uWw.w>.5?RED:WHI,bar); a*=vA.y*uWk.x; if(a<.004) discard;
        vec2 q=vec2((vP.x-uSunBox.x)/(uSunBox.y-uSunBox.x),(uSunBox.w+vP.z)/(uSunBox.w-uSunBox.z)),b=abs(q-.5); float su=uSunOn>.5&&max(b.x,b.y)<.4995?textureLod(tSun,q,0.).r:sunStill2(vP,UP); su*=sunKart(vP,UP,.002,0.);
        vec3 V=normalize(cameraPosition-vP),H=normalize(V+uSunDir); float nv=max(V.y,.02),nl=max(uSunDir.y,1e-3),sp=D_GGX(H.y,.0915)*V_Sm(nv,nl,.0915)*F_S(vec3(.0336),saturate(dot(uSunDir,H))).g*PI*nl; vec2 ab=envAB(.55,nv); float er=lum(envL(normalize(mix(reflect(-V,UP),UP,.106)),.55))*(.0336*ab.x+ab.y);
        float yr=max(lum(uSunE)*su*(.33*nl+sp*uSpecK)+.33*lum(shE(UP)*uFiG)*open_(vP)+er*uSpecK,1e-4),yp=min(yr,.60+.12*yr),lit=clamp(yp/.42,0.,2.2),k=mix(1.,yp/yr,smoothstep(0.,.30,a)),kd=k*(1.+yr)/(1.+yr*k); vec3 c=lc*(.55+.80*lit); c/=1.+max(c.r,max(c.g,c.b)); a*=.86; oC=vec4(c*a,1.-kd*(1.-a)); oM=vec4(0.); }` }));
  m.frustumCulled = false; m.renderOrder = 30.5; m.name = 'wayline'; m.visible = false; g.setDrawRange(0, 0);
  return { mesh: m, way: w, u, show(st, dt) {
    const q = st.road || null; if (!q && !w.P) { m.visible = false; return; } let on = false; try { on = w.update(st, q, clamp(dt || 0, 0, .1)); } catch (e) { console.error(e); w.fresh(null); w.a = 0; }
    if (!on || !(w.a * w.k > .004)) { m.visible = false; return; } m.visible = true; if (has !== w.P) { has = w.P; n = Way.band(has, pos, dat); A.needsUpdate = B.needsUpdate = true; } const a = clamp(Math.floor(w.s / (HOP * ST)) - 1, 0, n - 1); g.setDrawRange(a * 6, Math.min(n - 1 - a, 110) * 6);
    u.uWz.value.set(w.z[0], w.z[1], w.z[2], w.end); u.uWw.value.set(w.w0, w.w1, w.bar, w.hard); u.uWa.value.set(w.s, w.reach, w.see, w.from); u.uWk.value.set(w.a * w.k, w.only);
  } };
}
