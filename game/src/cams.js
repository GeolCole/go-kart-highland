// Cameras. First person sits in the driver's head (driver.js), the follow camera behind the kart; on the pit screen a few slow set-ups around the parked kart,
// and a glide from there into the chosen view. All smoothing is exponential in time, so it looks the same at 60 and 240 Hz. The horizon stays almost level.
import { plan, planAt, wrapA, wrapS, Locator } from './track.js';
import { CUTS, SKEW } from './phys.js';
import { EYES } from './driver.js';
import { SHOTS } from './pit.js';
import { POSTS } from './yarddata.js';
// The four views. 'bare' is the first person without the kart's steering wheel, hands and arms, for somebody who holds a real steering wheel. The two follow cameras differ in their height (HEIGHTS)
export const VIEWS = ['eye', 'bare', 'chase', 'low'], VNAME = { eye: 'First person', bare: 'First person without wheel', chase: 'Follow high', low: 'Follow low' };
export const first = (v) => v === 'eye' || v === 'bare', modelOf = (v) => first(v) ? 'eye' : v === 'low' ? 'chase' : v;      // modelOf: what sound, post and everybody else want to know: 'eye', 'chase' (or 'pit')
// How the view is stored. view and camHigh are what every version since 0.9 understands, cam is the view itself (since 0.10.2). When an older version has changed one of the two, that counts; cam from a newer version that is not known here does no harm
export const viewIn = (c, touch) => { const v = c.view === 'chase' ? c.camHigh ?? touch ? 'chase' : 'low' : 'eye'; return VIEWS.includes(c.cam) && (first(c.cam) ? v === 'eye' : c.cam === v) ? c.cam : v; };
export const viewOut = (v, high) => ({ view: modelOf(v), cam: v, ...(first(v) ? high === undefined ? {} : { camHigh: high } : { camHigh: v === 'chase' }) });
export const POLE = .22;      // in the follow camera the rod of the own flag stands in the middle of the road: there it is this solid (1 = as in reality), the flag itself stays
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, ex = (dt, t) => 1 - Math.exp(-dt / t), sst = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, sm = (x) => { x = clamp(x, 0, 1); return x * x * x * (x * (6 * x - 15) + 10); }, mix = (a, b, u) => a + (b - a) * u;
// Follow a target that moves from a to b during this picture, exactly: the result does not depend on how long the pictures are (plain smoothing would judder when they are uneven)
export const follow = (y, a, b, dt, tau) => { const r = (b - a) / Math.max(dt, 1e-6) * tau; return b - r + (y - a + r) * Math.exp(-dt / tau); };
const followA = (y, a, b, dt, tau) => { const d = wrapA(b - a), r = d / Math.max(dt, 1e-6) * tau; return b - r + (wrapA(y - a) + r) * Math.exp(-dt / tau); };
// The two follow cameras. 'chase' (high) shows more of the next corner over the tyres and is the usual one with fingers on a small screen: further up and back, looking further ahead, and turning into the coming corner. 'low' is the one of 0.8.1, picture for picture: close to the ground, the kart large, no breathing of distance and angle.
// z height, d further back than chaseD, a the point it looks at (metres in front of the kart) and tz its height, orbit = share of the coming corner by which it swings round the kart, turn = by which it also looks aside
// Alive (pull, back, wide, up, sink): on a straight the high one sinks, falls back a little and opens its angle, before a corner it rises again (`up`: how much the road bends in the next second and a half), braking brings it closer.
// It leans into the corner by at most one degree, trembles with the ground and the joints of the concrete (all of it at 9 Hz and more, slower shaking makes people sick), and swings on for a moment when the kart hits something.
// Its direction is a weight on a spring. In a spin it goes on looking where the kart is going and lets it turn in the picture; afterwards it comes round behind the kart at walking pace.
export const LIFE = { lean: .0172, hit: .9, turn: 1.9, push: 9, stiff: 12, lead: .4 };
export const HEIGHTS = { low: { z: 1.60, d: 0, a: 1.7, tz: .72, orbit: .16, turn: 0, fov: 0, up: 0, sink: 0, pull: .3, back: 0, wide: 0 }, high: { z: 2.40, d: .6, a: 5, tz: .05, orbit: .28, turn: .16, fov: 3, up: .16, sink: .20, pull: 1.1, back: .15, wide: 4.5 } };
// Both follow cameras while he stands or drives in the lanes of the pits, where the next kart stands two metres behind: closer, not lower than 2.2 m and with a wider lens, in front of the flag of that kart and above the helmet of its driver
const LANE = { d: 2.7, z: 2.2, fov: 57 }, lanes = (st) => st.pz === 1 && st.y > 44.6 && st.y < 63.5 ? 1 : 0;
// saw cuts of the concrete, as metres on the driving line (the same list that physics and sound use)
const JOINTS = (() => { const q = new Locator(), o = []; q.reset(plan.x[0], plan.y[0]); let c0 = null; for (let i = 0; i <= 602; i++) { const s = wrapS(i); q.update(planAt(plan.x, s), planAt(plan.y, s)); const c = q.cs + SKEW * q.n; if (c0 !== null && Math.abs(c - c0) < 3) for (const a of CUTS) { const k = (a / 100 - c0) / (c - c0); if (k > 0 && k <= 1) o.push(wrapS(i - 1 + k)); } c0 = c; } return o; })();
// Where the own kart stands in the picture: [left, top, right, bottom] in CSS pixels of a picture W x H, for the displays, which never lie on it. In first person steering wheel and hands (without them the nose), from behind the whole kart with its driver. z = x, y, heading of the kart (x forward, y left, z up), o = array to fill
const box8 = (a, b) => [0, 1, 2, 3, 4, 5, 6, 7].map(i => [i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]]), NOSE = box8([.62, -.36, .05], [.98, .36, .3]), OWN_BOX = { eye: [...Array(24)].map((_, i) => { const p = i * Math.PI / 6, c = Math.cos(p) * .19, s = Math.sin(p) * .19, n = i < 12 ? -.05 : .04;      /* the rim with hands on it is nine centimetres thick */ return [.205 + .719 * c - .695 * n, .04 + s, .518 + .695 * c + .719 * n]; }), bare: NOSE, follow: [...box8([-.78, -.68, .02], [.98, .68, .34]), ...box8([-.48, -.32, .3], [.25, .4, 1.1])] };
export function ownBox(view, camera, z, W, H, o = [0, 0, 0, 0]) {
  camera.updateMatrixWorld(); const E = camera.matrixWorldInverse.elements, P = camera.projectionMatrix.elements, C = Math.cos(z[2]), S = Math.sin(z[2]); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const q of first(view) ? OWN_BOX[view] : OWN_BOX.follow) { const X = z[0] + C * q[0] - S * q[1], Z = -(z[1] + S * q[0] + C * q[1]), Y = q[2], d = E[2] * X + E[6] * Y + E[10] * Z + E[14]; if (d > -.05) continue; const a = (P[0] * (E[0] * X + E[4] * Y + E[8] * Z + E[12]) + P[8] * d) / -d, b = (P[5] * (E[1] * X + E[5] * Y + E[9] * Z + E[13]) + P[9] * d) / -d; if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b; }
  o[0] = (1 + x0) * W / 2; o[1] = (1 - y1) * H / 2; o[2] = (1 + x1) * W / 2; o[3] = (1 - y0) * H / 2; return o;
}

export class Cams {
  constructor(THREE, s) { this.s = s; this.list = SHOTS; /* the pit set-ups, chosen for the place where he stands: pit.js setups() */ this.view = 'eye'; this.aside = this.sd = 0; this.tall = 1.8; this.v = new THREE.Vector3(); this.lx = 0; this.ly = 0; this.yaw = null; this.hy = 0; this.dy = 0; this.shot = 0; this.sT = 0; this.gl = null; this.t = 0; this.model = 'pit'; this.focus = 5; this.bokeh = 0; this.p = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 50 }; this.jump = false; this.menu = true; this.over = null; this.wasOver = false; this.dip = 0; this.since = 9; this.lift = 0; this.hk = null; this.H = { ...HEIGHTS.low }; this.U = HEIGHTS.high; this.mq = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-reduced-motion: reduce)') : null; this.calm = false; this.f = new Float64Array(24); this.o = new Float64Array(8); }
  cut() { this.yaw = null; this.new_ = true; }
  // what the kart has to show: the model, or 'bare' = out of the helmet, but without steering wheel and arms; also while the pits are seen from the helmet, otherwise they would vanish at the way out
  get shown() { return this.model === 'eye' && (this.view === 'bare' || this.view === 'pit' && this.s.view === 'bare') ? 'bare' : this.model; }
  // pits: next set-up (the picture jumps, like a cut in a film)
  next(i = this.shot + 1) { this.shot = i % this.list.length; this.sT = 0; this.jump = true; }
  // from the present picture into the chosen view, in an arc around the kart
  // Never through the helmet: a body without its head would be seen. Into the first person the flight ends behind the driver, still moving, and a blink (`dip`, 1 = dark) covers the change. Out of the helmet the blink comes at once and the flight begins behind him. Pits already seen from the helmet and driving with it: no flight, only a turn of the head
  glide(st, T = 2.9) { const p = this.p, c = Math.cos(st.h), s = Math.sin(st.h), dx = p.x - st.x, dy = p.y - st.y, x = c * dx + s * dy, y = -s * dx + c * dy, d = Math.max(1.2, Math.hypot(x, y)), q = Math.cos(p.pitch) * d, a = p.yaw - st.h; this.gl = { u: 0, T, f0: Math.atan2(y, x), r0: Math.hypot(x, y), z0: p.z, tx: x + Math.cos(a) * q, ty: y + Math.sin(a) * q, tz: p.z + Math.sin(p.pitch) * d, fov: p.fov, b: this.bokeh, P: this.posts(st), up: lanes(st) }; if (this.gl.r0 < .5) { if (first(this.view)) { Object.assign(this.gl, { in: 1, T: 1.5, f1: 0, w: 0, l: 1 }); } else { Object.assign(this.gl, { T: 2.1, r0: 1.95, f0: -Math.PI, f1: -Math.PI, w: .55, l: 1, z0: 1.5, tx: 4.5, ty: 0, tz: .55, fov: 52, b: 0 }); this.since = 0; this.jump = true; } } this.side(this.gl); }
  // The flight is chosen from a few smooth ways round the kart (either side, wide or narrow, near early or late): no post nearer than 36 cm, never close to the helmet, no hurry, and as few posts as possible that sweep through the picture close to the lens. The calmest one wins.
  // No way free: first person = one blink and he sits in the kart; the others = a cut to the place behind the driver, like the cuts between the pit cameras
  side(g) {
    if (g.f1 !== undefined) return; const into = first(this.view) && !g.in, E = into ? .8 : 1; let best = null, cost = 1e9;
    for (const s of [1, -1]) for (const w of [.55, .25, 0, -.3, -.6, -.9, -1.2, -1.5, -1.8, -2.1, .9]) for (const l of [1, 1.35, .8, 2]) {
      g.f1 = s * Math.PI; g.w = w; g.l = l; let near = 9, fast = 0, head = 9, veil = 0, q = null; for (let i = 0; i <= 48; i++) { const o = this.arc(g, i / 48 * E, into), D = Math.hypot(o.x, o.y); head = Math.min(head, Math.hypot(o.x + .15, o.y - .02, o.z - .85)); for (const [x, y] of g.P) { const dx = x - o.x, dy = y - o.y, d = Math.hypot(dx, dy), a = -(dx * o.x + dy * o.y) / D; near = Math.min(near, d); if (a > 0 && a < D && d < 1.6 && Math.abs(dx * o.y - dy * o.x) / D < .35 * a + .1) veil += 1.6 - d; } if (q) fast = Math.max(fast, Math.hypot(o.x - q.x, o.y - q.y) * 48 / g.T / E); q = o; }
      if (near < .36 || fast > 9.5 || head < 1.25) continue; const c = fast + 1.5 * Math.max(0, .8 - near) + veil + .7 * Math.abs(w - .4) + (l === 1 ? 0 : .3); if (c < cost) { cost = c; best = [g.f1, w, l]; }
    }
    if (best) [g.f1, g.w, g.l] = best; else if (into) { g.u = E; g.now = 1; } else { Object.assign(g, { r0: 1.95, f0: -Math.PI, f1: -Math.PI, w: .55, l: 1, z0: 1.55, tx: 4.5, ty: 0, tz: .55, fov: 52, b: 0 }); this.since = 0; this.jump = true; }
    this.how = best ? [...best, +cost.toFixed(1)] : null;
  }
  // place of the camera on the flight, seen from the kart (x ahead, y to the left), u = 0..1
  arc(g, u, into) { const e = sm(u), eye = first(this.view), stay = g.in && eye, H = this.view === 'low' ? HEIGHTS.low : this.U, r1 = eye ? 1.75 : g.up ? LANE.d : 3.55 + H.d, z1 = eye ? 1.52 : g.up ? LANE.z : H.z, f = stay ? g.f0 : mix(g.f0, g.f1, e) - (into ? .22 * e * Math.sign(g.f1) : 0), r = stay ? g.r0 : mix(g.r0, r1, sm(u * g.l)) + g.w * Math.sin(Math.PI * e), z = stay ? g.z0 : mix(g.z0, z1, e) + .12 * Math.sin(Math.PI * e); return { x: Math.cos(f) * r, y: Math.sin(f) * r, r, z, e, stay }; }
  static BLINK = .046;      // s, down and up
  // the posts of the pit roof around the kart, seen from it
  posts(st) { const L = [], c = Math.cos(st.h), s = Math.sin(st.h); if (st.pz === 1) for (const [, k, x, y] of POSTS) { const dx = x / 100 - st.x, dy = y / 100 - st.y; if (k === 'p' && Math.hypot(dx, dy) < 5.5) L.push([c * dx + s * dy, c * dy - s * dx]); } return L; }
  // two smoothings in a row, so that a movement also starts gently. Channel i of this.f: target of the picture before, half way, result
  two(i, to, dt, tau) { const f = this.f, a = f[i], y = f[i + 1]; if (this.new_) f[i + 1] = f[i + 2] = to; else { f[i + 1] = follow(y, a, to, dt, tau); f[i + 2] = follow(f[i + 2], y, f[i + 1], dt, tau); } f[i] = to; return f[i + 2]; }
  // a stiff little spring (f Hz) that gets a knock J and rings out; exact, so it does not matter how long a picture is. Channel i of this.o: place, speed
  ring(i, f, dt, J) { const o = this.o, w = 6.2832 * f, a = .16 * w, b = .987 * w, e = Math.exp(-a * dt), c = Math.cos(b * dt), q = Math.sin(b * dt) / b, x = o[i], v = o[i + 1] + J; o[i] = e * (x * (c + a * q) + v * q); o[i + 1] = e * (v * (c - a * q) - x * w * w * q); return o[i]; }
  // st = frame state, look = right stick (-1..1), cam = THREE camera
  update(dt, st, lookX, lookY, cam) {
    const p = this.p, v = this.v; this.t += dt; this.lx += (lookX - this.lx) * ex(dt, .09); this.ly += (lookY - this.ly) * ex(dt, .09); this.bokeh = 0; this.focus = 5; this.dip = clamp(1.2 - this.since / Cams.BLINK, 0, 1); this.since += dt;
    if (this.view === 'pit') this.pit(dt, st); else { this.pose(this.view, dt, st, p); this.model = modelOf(this.view); }
    if (this.gl) {
      const g = this.gl, into = first(this.view) && !g.in, end = into ? .8 : 1; g.u += dt / g.T; if (g.u >= end) { this.gl = null; if (into) { this.jump = true; this.dip = 1; this.since = 0; } } else {
        const { x: kx, y: ky, r, z, e, stay } = this.arc(g, g.u, into), c = Math.cos(st.h), s = Math.sin(st.h), ahead = stay ? e : sm((g.u - .3) / .7) /* first he stays in the picture, the look goes ahead when the camera is behind him */, tx = mix(g.tx, 4.5, ahead), ty = mix(g.ty, 0, ahead), tz = mix(g.tz, .55, ahead), w = stay ? e : into ? 0 : sm((g.u - .58) / .42); if (into) { p.fov = 60; this.dip = Math.max(this.dip, clamp(1.2 + (g.u - end) * g.T / Cams.BLINK, 0, 1)); }
        const X = st.x + c * kx - s * ky, Y = st.y + s * kx + c * ky, yaw = st.h + Math.atan2(ty - ky, tx - kx), pit = Math.atan2(tz - z, Math.hypot(tx - kx, ty - ky)); p.x = mix(X, p.x, w); p.y = mix(Y, p.y, w); p.z = mix(z, p.z, w); p.yaw = yaw + wrapA(p.yaw - yaw) * w; p.pitch = mix(pit, p.pitch, w); p.roll *= w; p.fov = mix(g.fov, p.fov, e); this.model = stay ? 'eye' : 'pit'; this.bokeh = g.b * (1 - sm(g.u * 1.8)); this.focus = Math.max(.5, r - .1);
      }
    }
    // somebody else holds the camera (garage, grid, finish, replay): { x, y, z, yaw, pitch, roll, fov, model, focus, bokeh }
    const O = this.over; if (!!O !== this.wasOver) { this.wasOver = !!O; this.jump = true; } if (st.body) { const b = st.body, own = first(this.view) && !O; b.calm = own ? 1 : 0; /* driver.js: whoever sees out of his own head looks round himself */ b.own = own ? clamp(this.s.head, .2, 1) : 1; b.turn = own ? clamp(this.s.lookIn, 0, 1) : 1; }      /* gfx/kart.js: his own trunk leans and turns as much as the camera does (settings Head movement, Look into corners). When the camera stands still and he does not, it ends up inside his shoulder after a hit */
    if (O) { p.x = O.x; p.y = O.y; p.z = O.z; p.yaw = O.yaw; p.pitch = O.pitch; p.roll = O.roll || 0; p.fov = O.fov || 45; this.model = O.model || 'pit'; this.focus = O.focus || 5; this.bokeh = O.bokeh || 0; if (O.cut) { O.cut = false; this.jump = true; } }
    const cp = Math.cos(p.pitch); cam.position.set(p.x, p.z, -p.y); v.set(p.x + Math.cos(p.yaw) * cp, p.z + Math.sin(p.pitch), -(p.y + Math.sin(p.yaw) * cp)); cam.up.set(0, 1, 0); cam.lookAt(v); if (p.roll) cam.rotateZ(-p.roll); // screens narrower than 1.7 : 1 (tablets, 16:10): pits, garage and film cameras are framed for 16:9 and keep the width of their picture. Driving stays as it is, the halves of two players have their own framing
    const as = cam.aspect, w = as > 1.7 || this.half ? 0 : O || this.view === 'pit' ? 1 : this.gl ? 1 - sm(this.gl.u) : 0, F = w ? mix(p.fov, Math.atan(Math.tan(p.fov * Math.PI / 360) * 1.7 / as) * 360 / Math.PI, w) : p.fov; if (Math.abs(cam.fov - F) > .01) { cam.fov = F; cam.updateProjectionMatrix(); }
  }
  // the hand of a camera operator: slow and tiny
  hand(p, k) { const t = this.t; p.yaw += k * (.0032 * Math.sin(t * .71) + .0021 * Math.sin(t * 1.63 + 1.2) + .0007 * Math.sin(t * 4.1)); p.pitch += k * (.0024 * Math.sin(t * .83 + 2) + .0016 * Math.sin(t * 1.91 + .4) + .0006 * Math.sin(t * 4.7 + 1)); p.z += k * .004 * Math.sin(t * .57 + .8); }
  pit(dt, st) {
    this.sT += dt; if (!this.list[this.shot] || this.sT >= this.list[this.shot].T) this.next(); this.sd += (this.aside - this.sd) * (this.sT <= dt ? 1 : ex(dt, .3)); /* the result page has a wide table: the kart stands further to the right */ const S = this.list[this.shot], p = this.p, u = clamp(this.sT / S.T, 0, 1.4), c = Math.cos(st.h), s = Math.sin(st.h); this.bokeh = S.bk; this.model = S.eye ? 'eye' : 'pit';
    if (S.eye) { const k = { ...this.s, lookIn: 1.15, eyePitch: 13, head: 1, fovEye: 62 }, o = this.s; this.s = k; this.pose('eye', dt, st, p); this.s = o; this.focus = 9; }
    else {
      const e = u < 1 ? .5 * u + .5 * u * u * (3 - 2 * u) : u, L = (a, b) => [mix(a[0], b[0], e), mix(a[1], b[1], e), mix(a[2], b[2], e)], [kx, ky, z] = L(S.a, S.b), [tx, ty, tz] = L(S.t0, S.t1); p.x = st.x + c * kx - s * ky; p.y = st.y + s * kx + c * ky; p.z = z; p.yaw = st.h + Math.atan2(ty - ky, tx - kx) + (this.menu ? S.pan + this.sd : 0); p.pitch = Math.atan2(tz - z, Math.hypot(tx - kx, ty - ky)); p.roll = 0; p.fov = S.fov; this.hand(p, 1); this.focus = Math.hypot(S.f[0] - kx, S.f[1] - ky, S.f[2] - z);
    }
  }
  // direction: a weight on a spring, damped so that it never swings over. More than 1.9 rad/s faster than the kart it never turns, and after a spin the spring is soft
  arm(dt, yt) {
    if (this.new_) { this.yaw = this.y0 = yt; this.yv = 0; this.soft = 0; return; } const n = Math.max(1, Math.ceil(dt * 240)), h = dt / Math.max(n, 1), d = wrapA(yt - this.y0) / n; if (dt <= 0) { this.yaw = wrapA(this.yaw + d); this.y0 = yt; return; } let u = wrapA(this.yaw - this.y0), V = this.yv, q = this.soft;
    for (let i = 0; i < n; i++) { u -= d; if (u > Math.PI) u -= 2 * Math.PI; else if (u < -Math.PI) u += 2 * Math.PI; q = Math.abs(u) > .6 ? 1 : q * Math.exp(-h / .5); const w = LIFE.stiff - (LIFE.stiff - 4.2) * q, m = 2 * LIFE.turn / w; V += h * clamp(-w * w * clamp(u, -m, m) - 2 * w * (V - clamp(LIFE.lead * (1 - q) * d / h, -.35, .35)), -LIFE.push, LIFE.push); u += V * h; }
    this.yaw = wrapA(yt + u); this.yv = V; this.y0 = yt; this.soft = q;
  }
  // did a wheel cross a saw cut of the concrete since the last picture? A knock per axle, stronger with speed, each cut with its own size
  joints(s, v) { let d = wrapS(s) - this.s0; if (Math.abs(d) > 2) return 0; let J = 0; for (const a of [.53, -.54]) { const p = this.s0 + a, q = p + d; for (let i = 0; i < JOINTS.length; i++) { const c = JOINTS[i]; if ((c > p) !== (c > q)) J += (i % 2 ? 1 : -1) * (.5 + .5 * ((i * 7) % 5) / 4) * Math.min(1, v / 13); } } return J; }
  pose(view, dt, st, o) {
    const s = this.s, b = st.body, h = st.h; let x, y, z, yaw, pitch, fov, roll = 0;
    let rel; const road = st.mode === 'drive' && st.pz !== 1; /* in the pits st.aim says where the way goes */ if (road) { const t = wrapS(st.s + 7 + .25 * st.v); rel = wrapA(Math.atan2(planAt(plan.y, t) - st.y, planAt(plan.x, t) - st.x) - h); } else rel = st.aim || 0; const into = clamp(rel, -.7, .7) * clamp(st.v, 0, 1); if (this.yaw === null) { this.yaw = h; this.new_ = true; }
    if (first(view)) { // the eyes sit over the middle of seat and wheel, 4 cm left of the kart's middle; tall = height of the driver in metres. Below .70 the rim would hide the track
      const k = s.head, X = -.12 + k * (b.torsoPitch * EYES + b.headX + .12 * b.shake[0]), Y = .04 + k * (-b.torsoRoll * EYES + b.headY + .12 * b.shake[1]), c = Math.cos(h), q = Math.sin(h); x = st.x + c * X - q * Y; y = st.y + q * X + c * Y; z = Math.max(.70, .80 + .63 * (this.tall / 1.8 - 1)) + k * (b.headZ + .12 * b.shake[2]);
      yaw = h + b.headYaw * s.lookIn - this.lx * 1.9; pitch = -s.eyePitch / 57.3 - k * .5 * (b.headPitch + b.torsoPitch) - this.ly * .45; roll = .5 * k * (b.headRoll + b.torsoRoll + st.roll); fov = s.fovEye;
    } else {
      const N = HEIGHTS.low, U = this.U, H = this.H, hu = view === 'low' ? 0 : 1; this.hk = this.hk === null || this.new_ ? hu : this.hk + (hu - this.hk) * ex(dt, .3); for (const j in N) H[j] = N[j] + (U[j] - N[j]) * this.hk;
      // where to look: behind the nose, half way round towards where the kart is really sliding; the wilder the slide the more, in a spin only there, until the kart has turned round and rolls backwards (`over`)
      const vv = Math.hypot(st.vx, st.vy), bn = Math.atan2(st.vy, st.vx), fast = clamp((vv - 1) / 1.5, 0, 1); this.b = fast && !this.new_ ? this.b + wrapA(bn - this.b) : bn; const wild = sst((Math.abs(this.b) - .25) / .5), far = 1 - sst((Math.abs(rel) - 1) / .7), over = this.two(15, sst((Math.abs(this.b) - 2.2) / .6) * (1 - sst((Math.abs(st.r) - .5) / 1)), dt, .07); this.hy = this.two(0, into * far * (1 - wild * fast), dt, .11);
      const yt = h + this.b * fast * (.55 + .45 * wild) * (1 - over) + this.hy * H.orbit; this.arm(dt, yt);
      const drive = road, at = this.two(3, clamp(st.ax / 9.81, -.45, .25), dt, .13), sp = this.two(6, clamp(st.v / 13.4, 0, 1.1), dt, .16), S = sp * sp, ln = this.two(9, drive ? clamp((st.ay || 0) / 11, -1, 1) : 0, dt, .10);
      const t1 = wrapS(st.s + 4), t2 = wrapS(st.s + 6 + 1.35 * st.v), up = this.two(12, drive ? clamp(Math.abs(wrapA(Math.atan2(planAt(plan.ty, t2), planAt(plan.tx, t2)) - Math.atan2(planAt(plan.ty, t1), planAt(plan.tx, t1)))) / .8, 0, 1) : 1, dt, .26);
      // in the lanes the next kart stands two metres behind, its driver's helmet and its flag right before the lens: there the camera comes closer, higher and with a wider lens, in front of that flag
      { const q = lanes(st); this.lift = this.new_ ? q : this.lift + (q - this.lift) * ex(dt, .5); }
      const D = mix(s.chaseD + H.d + .22 * (sp - .8) + H.pull * at + H.back * S * (1 - up), LANE.d, this.lift), a = this.yaw - this.lx * 2.6, f = 1 - Math.abs(this.lx); z = mix(H.z + S * (H.up * up - H.sink * (1 - up)), LANE.z, this.lift); x = st.x - Math.cos(a) * D; y = st.y - Math.sin(a) * D; const zl = Math.max(0, this.ly) * 1.8 + Math.min(0, this.ly) * .9;
      const w = this.yaw + this.hy * H.turn, ax = st.x + Math.cos(w) * H.a * f, ay = st.y + Math.sin(w) * H.a * f; z += zl; yaw = Math.atan2(ay - y, ax - x); pitch = Math.atan2(H.tz - z, Math.hypot(ax - x, ay - y)); fov = mix(s.fovChase + H.fov + H.wide * S, LANE.fov, this.lift);
      // ground, joints, tyres
      const m = this.calm || this.mq && this.mq.matches ? 0 : Math.min(1, s.head), sh = b.shake[2], C = Math.cos(st.h), Q = Math.sin(st.h), wx = C * st.vx - Q * st.vy, wy = Q * st.vx + C * st.vy; let kx = 0, ky = 0, J = 0; if (!this.new_ && dt > 0) { const jx = wx - this.wx, jy = wy - this.wy, j = Math.hypot(jx, jy), g = 1 - 18 * dt / Math.max(j, 1e-6); if (g > 0 && j < 14) { kx = jx * g; ky = jy * g; } J = this.joints(st.s, vv); } this.wx = wx; this.wy = wy; this.s0 = st.s;
      const F = this.f, wo = 9, eo = Math.exp(-wo * dt), h1 = Math.min(1, Math.hypot(kx, ky) / 6) * m; for (const [i, k] of [[18, kx], [20, ky]]) { const X = this.new_ ? 0 : F[i], V = this.new_ ? 0 : F[i + 1] - LIFE.hit * m * k; F[i] = eo * (X + (V + wo * X) * dt); F[i + 1] = eo * (V - wo * (V + wo * X) * dt); } x += F[18]; y += F[20];
      if (this.new_) this.o.fill(0); F[23] = this.new_ ? sh : follow(F[23], F[22], sh, dt, .02); F[22] = sh; pitch += this.ring(0, 11, dt, (.24 * J + .55 * h1) * m) + 1.6 * m * (sh - F[23]); yaw += this.ring(2, 9.5, dt, .30 * h1); roll = -LIFE.lean * m * ln + this.ring(4, 13, dt, .35 * h1); this.new_ = false;
    }
    o.x = x; o.y = y; o.z = z; o.yaw = yaw; o.pitch = pitch; o.roll = roll; o.fov = fov;
  }
}
