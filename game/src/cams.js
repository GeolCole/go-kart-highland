// Cameras. First person sits in the driver's head (driver.js), the follow camera behind the kart; in the pits a few slow set-ups around the parked kart,
// and a glide from there into the chosen view. All smoothing is exponential in time, so it looks the same at 60 and 240 Hz. The horizon stays almost level.
import { plan, planAt, wrapA, wrapS, Locator } from './track.js';
import { CUTS, SKEW } from './phys.js';
import { EYES } from './driver.js';
import { SHOTS } from './pit.js';
// The four views. 'bare' is the first person without the kart's steering wheel, hands and arms, for somebody who holds a real steering wheel. The two follow cameras differ in their height (HEIGHTS)
export const VIEWS = ['eye', 'bare', 'chase', 'low'], VNAME = { eye: 'First person', bare: 'First person without wheel', chase: 'Follow high', low: 'Follow low' };
export const first = (v) => v === 'eye' || v === 'bare', modelOf = (v) => first(v) ? 'eye' : v === 'low' ? 'chase' : v;      // modelOf: what sound, post and everybody else want to know: 'eye', 'chase' (or 'pit', 'yard')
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
// saw cuts of the concrete, as metres on the driving line (the same list that physics and sound use)
const JOINTS = (() => { const q = new Locator(), o = []; q.reset(plan.x[0], plan.y[0]); let c0 = null; for (let i = 0; i <= 602; i++) { const s = wrapS(i); q.update(planAt(plan.x, s), planAt(plan.y, s)); const c = q.cs + SKEW * q.n; if (c0 !== null && Math.abs(c - c0) < 3) for (const a of CUTS) { const k = (a / 100 - c0) / (c - c0); if (k > 0 && k <= 1) o.push(wrapS(i - 1 + k)); } c0 = c; } return o; })();
export class Cams {
  constructor(THREE, s) { this.s = s; this.view = 'eye'; this.tall = 1.8; this.v = new THREE.Vector3(); this.lx = 0; this.ly = 0; this.yaw = null; this.hy = 0; this.dy = 0; this.shot = 0; this.sT = 0; this.gl = null; this.t = 0; this.model = 'pit'; this.focus = 5; this.bokeh = 0; this.p = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 50 }; this.jump = false; this.menu = true; this.over = null; this.wasOver = false; this.dip = 0; this.since = 9; this.hk = null; this.H = { ...HEIGHTS.low }; this.U = HEIGHTS.high; this.mq = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-reduced-motion: reduce)') : null; this.calm = false; this.f = new Float64Array(24); this.o = new Float64Array(8); }
  cut() { this.yaw = null; this.new_ = true; }
  // what the kart has to show: the model, or 'bare' = out of the helmet, but without steering wheel and arms; also while the pits are seen from the helmet, otherwise they would vanish at the way out
  get shown() { return this.model === 'eye' && (this.view === 'bare' || this.view === 'pit' && this.s.view === 'bare') ? 'bare' : this.model; }
  // pits: next set-up (the picture jumps, like a cut in a film)
  next(i = this.shot + 1) { this.shot = i % SHOTS.length; this.sT = 0; this.jump = true; }
  // from the present picture into the chosen view, in an arc around the kart
  // Never through the helmet: a body without its head would be seen. Into the first person the flight ends behind the driver, still moving, and a blink (`dip`, 1 = dark) covers the change. Out of the helmet the blink comes at once and the flight begins behind him. Pits already seen from the helmet and driving with it: no flight, only a turn of the head
  glide(st, T = 2.9) { const p = this.p, c = Math.cos(st.h), s = Math.sin(st.h), dx = p.x - st.x, dy = p.y - st.y, x = c * dx + s * dy, y = -s * dx + c * dy, d = Math.max(1.2, Math.hypot(x, y)), q = Math.cos(p.pitch) * d, a = p.yaw - st.h; this.gl = { u: 0, T, f0: Math.atan2(y, x), r0: Math.hypot(x, y), z0: p.z, tx: x + Math.cos(a) * q, ty: y + Math.sin(a) * q, tz: p.z + Math.sin(p.pitch) * d, fov: p.fov, b: this.bokeh }; if (this.gl.r0 < .5) { if (first(this.view)) { this.gl.in = 1; this.gl.T = 1.5; } else { Object.assign(this.gl, { T: 2.1, r0: 1.95, f0: -Math.PI, z0: 1.5, tx: 4.5, ty: 0, tz: .55, fov: 52, b: 0 }); this.since = 0; this.jump = true; } } if (this.gl.f0 > .4) this.gl.f0 -= 2 * Math.PI * (this.gl.f0 > 2.6 ? 1 : 0); }
  static BLINK = .046;      // s, down and up
  // two smoothings in a row, so that a movement also starts gently. Channel i of this.f: target of the picture before, half way, result
  two(i, to, dt, tau) { const f = this.f, a = f[i], y = f[i + 1]; if (this.new_) f[i + 1] = f[i + 2] = to; else { f[i + 1] = follow(y, a, to, dt, tau); f[i + 2] = follow(f[i + 2], y, f[i + 1], dt, tau); } f[i] = to; return f[i + 2]; }
  // a stiff little spring (f Hz) that gets a knock J and rings out; exact, so it does not matter how long a picture is. Channel i of this.o: place, speed
  ring(i, f, dt, J) { const o = this.o, w = 6.2832 * f, a = .16 * w, b = .987 * w, e = Math.exp(-a * dt), c = Math.cos(b * dt), q = Math.sin(b * dt) / b, x = o[i], v = o[i + 1] + J; o[i] = e * (x * (c + a * q) + v * q); o[i + 1] = e * (v * (c - a * q) - x * w * w * q); return o[i]; }
  // st = frame state, look = right stick (-1..1), cam = THREE camera
  update(dt, st, lookX, lookY, cam) {
    const p = this.p, v = this.v; this.t += dt; this.lx += (lookX - this.lx) * ex(dt, .09); this.ly += (lookY - this.ly) * ex(dt, .09); this.bokeh = 0; this.focus = 5; this.dip = clamp(1.2 - this.since / Cams.BLINK, 0, 1); this.since += dt;
    if (this.view === 'pit') this.pit(dt, st); else if (this.view === 'yard') this.yard(dt, st); else { this.pose(this.view, dt, st, p); this.model = modelOf(this.view); }
    if (this.gl) {
      const g = this.gl, into = first(this.view) && !g.in, end = into ? .8 : 1; g.u += dt / g.T; if (g.u >= end) { this.gl = null; if (into) { this.jump = true; this.dip = 1; this.since = 0; } } else {
        const e = sm(g.u), eye = first(this.view), r1 = eye ? 1.75 : 3.55 + this.H.d, z1 = eye ? 1.52 : this.H.z, f1 = g.f0 > .4 ? Math.PI : -Math.PI, stay = g.in && eye, f = stay ? g.f0 : mix(g.f0, f1, e) - (into ? .22 * e : 0), r = stay ? g.r0 : mix(g.r0, r1, e) + .55 * Math.sin(Math.PI * e), z = stay ? g.z0 : mix(g.z0, z1, e) + .12 * Math.sin(Math.PI * e), c = Math.cos(st.h), s = Math.sin(st.h), kx = Math.cos(f) * r, ky = Math.sin(f) * r, tx = mix(g.tx, 4.5, e), ty = mix(g.ty, 0, e), tz = mix(g.tz, .55, e), w = stay ? e : into ? 0 : sm((g.u - .58) / .42); if (into) { p.fov = 60; this.dip = Math.max(this.dip, clamp(1.2 + (g.u - end) * g.T / Cams.BLINK, 0, 1)); }
        const X = st.x + c * kx - s * ky, Y = st.y + s * kx + c * ky, yaw = st.h + Math.atan2(ty - ky, tx - kx), pit = Math.atan2(tz - z, Math.hypot(tx - kx, ty - ky)); p.x = mix(X, p.x, w); p.y = mix(Y, p.y, w); p.z = mix(z, p.z, w); p.yaw = yaw + wrapA(p.yaw - yaw) * w; p.pitch = mix(pit, p.pitch, w); p.roll *= w; p.fov = mix(g.fov, p.fov, e); this.model = stay ? 'eye' : 'pit'; this.bokeh = g.b * (1 - sm(g.u * 1.8)); this.focus = Math.max(.5, r - .1);
      }
    }
    // somebody else holds the camera (garage, grid, finish, replay): { x, y, z, yaw, pitch, roll, fov, model, focus, bokeh }
    const O = this.over; if (!!O !== this.wasOver) { this.wasOver = !!O; this.jump = true; } if (O) { p.x = O.x; p.y = O.y; p.z = O.z; p.yaw = O.yaw; p.pitch = O.pitch; p.roll = O.roll || 0; p.fov = O.fov || 45; this.model = O.model || 'pit'; this.focus = O.focus || 5; this.bokeh = O.bokeh || 0; if (O.cut) { O.cut = false; this.jump = true; } }
    const cp = Math.cos(p.pitch); cam.position.set(p.x, p.z, -p.y); v.set(p.x + Math.cos(p.yaw) * cp, p.z + Math.sin(p.pitch), -(p.y + Math.sin(p.yaw) * cp)); cam.up.set(0, 1, 0); cam.lookAt(v); if (p.roll) cam.rotateZ(-p.roll); // screens narrower than 1.7 : 1 (tablets, 16:10): pits, garage and film cameras are framed for 16:9 and keep the width of their picture. Driving stays as it is, the halves of two players have their own framing
    const as = cam.aspect, w = as > 1.7 || this.half ? 0 : O || this.view === 'pit' ? 1 : this.gl ? 1 - sm(this.gl.u) : 0, F = w ? mix(p.fov, Math.atan(Math.tan(p.fov * Math.PI / 360) * 1.7 / as) * 360 / Math.PI, w) : p.fov; if (Math.abs(cam.fov - F) > .01) { cam.fov = F; cam.updateProjectionMatrix(); }
  }
  // the hand of a camera operator: slow and tiny
  hand(p, k) { const t = this.t; p.yaw += k * (.0032 * Math.sin(t * .71) + .0021 * Math.sin(t * 1.63 + 1.2) + .0007 * Math.sin(t * 4.1)); p.pitch += k * (.0024 * Math.sin(t * .83 + 2) + .0016 * Math.sin(t * 1.91 + .4) + .0006 * Math.sin(t * 4.7 + 1)); p.z += k * .004 * Math.sin(t * .57 + .8); }
  pit(dt, st) {
    this.sT += dt; if (this.sT >= SHOTS[this.shot].T) this.next(); const S = SHOTS[this.shot], p = this.p, u = clamp(this.sT / S.T, 0, 1.4), c = Math.cos(st.h), s = Math.sin(st.h); this.bokeh = S.bk; this.model = S.eye ? 'eye' : 'pit';
    if (S.eye) { const k = { ...this.s, lookIn: 1.15, eyePitch: 13, head: 1, fovEye: 62 }, o = this.s; this.s = k; this.pose('eye', dt, st, p); this.s = o; this.focus = 9; }
    else {
      const e = u < 1 ? .5 * u + .5 * u * u * (3 - 2 * u) : u, L = (a, b) => [mix(a[0], b[0], e), mix(a[1], b[1], e), mix(a[2], b[2], e)], [kx, ky, z] = L(S.a, S.b), [tx, ty, tz] = L(S.t0, S.t1); p.x = st.x + c * kx - s * ky; p.y = st.y + s * kx + c * ky; p.z = z; p.yaw = st.h + Math.atan2(ty - ky, tx - kx) + (this.menu ? S.pan : 0); p.pitch = Math.atan2(tz - z, Math.hypot(tx - kx, ty - ky)); p.roll = 0; p.fov = S.fov; this.hand(p, 1); this.focus = Math.hypot(S.f[0] - kx, S.f[1] - ky, S.f[2] - z);
    }
  }
  // a camera standing in the yard watches the kart come in
  yard(dt, st) { const p = this.p, X = -58.6, Y = 41.6, Z = 1.05, dx = st.x - X, dy = st.y - Y, y = Math.atan2(dy, dx), d = Math.hypot(dx, dy), q = Math.atan2(.62 - Z, d); if (this.yaw === null) { this.yaw = this.yaw0 = y; this.dy = this.dy0 = q; } this.yaw = followA(this.yaw, this.yaw0, y, dt, .12); this.yaw0 = y; this.dy = follow(this.dy, this.dy0, q, dt, .12); this.dy0 = q; p.x = X; p.y = Y; p.z = Z; p.yaw = this.yaw; p.pitch = this.dy; p.roll = 0; p.fov = clamp(330 / Math.max(5, d), 26, 46); this.hand(p, 1.3); this.model = 'pit'; this.focus = d; this.bokeh = .5; }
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
    let rel; if (st.mode === 'drive') { const t = wrapS(st.s + 7 + .25 * st.v); rel = wrapA(Math.atan2(planAt(plan.y, t) - st.y, planAt(plan.x, t) - st.x) - h); } else rel = st.aim || 0; const into = clamp(rel, -.7, .7) * clamp(st.v, 0, 1); if (this.yaw === null) { this.yaw = h; this.new_ = true; }
    if (first(view)) { // the eyes sit over the middle of seat and wheel, 4 cm left of the kart's middle; tall = height of the driver in metres. Below .70 the rim would hide the track
      const k = s.head, X = -.12 + k * (b.torsoPitch * EYES + b.headX + .12 * b.shake[0]), Y = .04 + k * (-b.torsoRoll * EYES + b.headY + .12 * b.shake[1]), c = Math.cos(h), q = Math.sin(h); x = st.x + c * X - q * Y; y = st.y + q * X + c * Y; z = Math.max(.70, .80 + .63 * (this.tall / 1.8 - 1)) + k * (b.headZ + .12 * b.shake[2]);
      yaw = h + b.headYaw * s.lookIn - this.lx * 1.9; pitch = -s.eyePitch / 57.3 - k * .5 * (b.headPitch + b.torsoPitch) - this.ly * .45; roll = .5 * k * (b.headRoll + b.torsoRoll + st.roll); fov = s.fovEye;
    } else {
      const N = HEIGHTS.low, U = this.U, H = this.H, hu = view === 'low' ? 0 : 1; this.hk = this.hk === null || this.new_ ? hu : this.hk + (hu - this.hk) * ex(dt, .3); for (const j in N) H[j] = N[j] + (U[j] - N[j]) * this.hk;
      // where to look: behind the nose, half way round towards where the kart is really sliding; the wilder the slide the more, in a spin only there, until the kart has turned round and rolls backwards (`over`)
      const vv = Math.hypot(st.vx, st.vy), bn = Math.atan2(st.vy, st.vx), fast = clamp((vv - 1) / 1.5, 0, 1); this.b = fast && !this.new_ ? this.b + wrapA(bn - this.b) : bn; const wild = sst((Math.abs(this.b) - .25) / .5), far = 1 - sst((Math.abs(rel) - 1) / .7), over = this.two(15, sst((Math.abs(this.b) - 2.2) / .6) * (1 - sst((Math.abs(st.r) - .5) / 1)), dt, .07); this.hy = this.two(0, into * far * (1 - wild * fast), dt, .11);
      const yt = h + this.b * fast * (.55 + .45 * wild) * (1 - over) + this.hy * H.orbit; this.arm(dt, yt);
      const drive = st.mode === 'drive', at = this.two(3, clamp(st.ax / 9.81, -.45, .25), dt, .13), sp = this.two(6, clamp(st.v / 13.4, 0, 1.1), dt, .16), S = sp * sp, ln = this.two(9, drive ? clamp((st.ay || 0) / 11, -1, 1) : 0, dt, .10);
      const t1 = wrapS(st.s + 4), t2 = wrapS(st.s + 6 + 1.35 * st.v), up = this.two(12, drive ? clamp(Math.abs(wrapA(Math.atan2(planAt(plan.ty, t2), planAt(plan.tx, t2)) - Math.atan2(planAt(plan.ty, t1), planAt(plan.tx, t1)))) / .8, 0, 1) : 1, dt, .26);
      const D = s.chaseD + H.d + .22 * (sp - .8) + H.pull * at + H.back * S * (1 - up), a = this.yaw - this.lx * 2.6, f = 1 - Math.abs(this.lx); z = H.z + S * (H.up * up - H.sink * (1 - up)); x = st.x - Math.cos(a) * D; y = st.y - Math.sin(a) * D; const zl = Math.max(0, this.ly) * 1.8 + Math.min(0, this.ly) * .9;
      const w = this.yaw + this.hy * H.turn, ax = st.x + Math.cos(w) * H.a * f, ay = st.y + Math.sin(w) * H.a * f; z += zl; yaw = Math.atan2(ay - y, ax - x); pitch = Math.atan2(H.tz - z, Math.hypot(ax - x, ay - y)); fov = s.fovChase + H.fov + H.wide * S;
      // ground, joints, tyres
      const m = this.calm || this.mq && this.mq.matches ? 0 : Math.min(1, s.head), sh = b.shake[2], C = Math.cos(st.h), Q = Math.sin(st.h), wx = C * st.vx - Q * st.vy, wy = Q * st.vx + C * st.vy; let kx = 0, ky = 0, J = 0; if (!this.new_ && dt > 0) { const jx = wx - this.wx, jy = wy - this.wy, j = Math.hypot(jx, jy), g = 1 - 18 * dt / Math.max(j, 1e-6); if (g > 0 && j < 14) { kx = jx * g; ky = jy * g; } J = this.joints(st.s, vv); } this.wx = wx; this.wy = wy; this.s0 = st.s;
      const F = this.f, wo = 9, eo = Math.exp(-wo * dt), h1 = Math.min(1, Math.hypot(kx, ky) / 6) * m; for (const [i, k] of [[18, kx], [20, ky]]) { const X = this.new_ ? 0 : F[i], V = this.new_ ? 0 : F[i + 1] - LIFE.hit * m * k; F[i] = eo * (X + (V + wo * X) * dt); F[i + 1] = eo * (V - wo * (V + wo * X) * dt); } x += F[18]; y += F[20];
      if (this.new_) this.o.fill(0); F[23] = this.new_ ? sh : follow(F[23], F[22], sh, dt, .02); F[22] = sh; pitch += this.ring(0, 11, dt, (.24 * J + .55 * h1) * m) + 1.6 * m * (sh - F[23]); yaw += this.ring(2, 9.5, dt, .30 * h1); roll = -LIFE.lean * m * ln + this.ring(4, 13, dt, .35 * h1); this.new_ = false;
    }
    o.x = x; o.y = y; o.z = z; o.yaw = yaw; o.pitch = pitch; o.roll = roll; o.fov = fov;
  }
}
