// Cameras. First person sits in the driver's head (driver.js), the follow camera behind the kart; in the pits a few slow set-ups around the parked kart,
// and a glide from there into the chosen view. All smoothing is exponential in time, so it looks the same at 60 and 240 Hz. The horizon stays almost level.
import { plan, planAt, wrapA, wrapS } from './track.js';
import { EYES } from './driver.js';
import { SHOTS } from './pit.js';
export const VIEWS = ['eye', 'chase'], VNAME = { eye: 'First person', chase: 'Follow camera' };
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, ex = (dt, t) => 1 - Math.exp(-dt / t), sm = (x) => { x = clamp(x, 0, 1); return x * x * x * (x * (6 * x - 15) + 10); }, mix = (a, b, u) => a + (b - a) * u;
// Follow a target that moves from a to b during this picture, exactly: the result does not depend on how long the pictures are (plain smoothing would judder when they are uneven)
export const follow = (y, a, b, dt, tau) => { const r = (b - a) / Math.max(dt, 1e-6) * tau; return b - r + (y - a + r) * Math.exp(-dt / tau); };
const followA = (y, a, b, dt, tau) => { const d = wrapA(b - a), r = d / Math.max(dt, 1e-6) * tau; return b - r + (wrapA(y - a) + r) * Math.exp(-dt / tau); };
// The follow camera has two heights. "High" shows more of the next corner over the tyres and is the usual one with fingers on a small screen: further up and back, looking further ahead, and turning into the coming corner.
// z height, d further back than chaseD, a the point it looks at (metres in front of the kart) and tz its height, orbit = share of the coming corner by which it swings round the kart, turn = by which it also looks aside
export const HEIGHTS = { low: { z: 1.60, d: 0, a: 1.7, tz: .72, orbit: .16, turn: 0, fov: 0 }, high: { z: 2.40, d: 1.10, a: 6.5, tz: .25, orbit: .26, turn: .16, fov: 2 } };
export class Cams {
  constructor(THREE, s) { this.s = s; this.view = 'eye'; this.tall = 1.8; this.v = new THREE.Vector3(); this.lx = 0; this.ly = 0; this.yaw = null; this.hy = 0; this.dy = 0; this.shot = 0; this.sT = 0; this.gl = null; this.t = 0; this.model = 'pit'; this.focus = 5; this.bokeh = 0; this.p = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 50 }; this.jump = false; this.menu = true; this.over = null; this.wasOver = false; this.high = false; this.hk = null; this.H = { ...HEIGHTS.low }; this.U = HEIGHTS.high; }
  cut() { this.yaw = null; }
  // pits: next set-up (the picture jumps, like a cut in a film)
  next(i = this.shot + 1) { this.shot = i % SHOTS.length; this.sT = 0; this.jump = true; }
  // from the present picture into the chosen view, in an arc around the kart
  // The flag pole stands 10 cm to the right of the middle behind the seat: into the helmet and out of it the camera goes past it on the left. Pits already seen from the helmet and driving with it: no flight, only a turn of the head
  glide(st, T = 2.9) { const p = this.p, c = Math.cos(st.h), s = Math.sin(st.h), dx = p.x - st.x, dy = p.y - st.y, x = c * dx + s * dy, y = -s * dx + c * dy, d = Math.max(1.2, Math.hypot(x, y)), q = Math.cos(p.pitch) * d, a = p.yaw - st.h; this.gl = { u: 0, T, f0: Math.atan2(y, x), r0: Math.hypot(x, y), z0: p.z, tx: x + Math.cos(a) * q, ty: y + Math.sin(a) * q, tz: p.z + Math.sin(p.pitch) * d, fov: p.fov, b: this.bokeh }; if (this.gl.r0 < .5) { this.gl.in = 1; if (this.view === 'eye') this.gl.T = 1.5; } if (this.gl.f0 > .4) this.gl.f0 -= 2 * Math.PI * (this.gl.f0 > 2.6 ? 1 : 0); }
  // st = frame state, look = right stick (-1..1), cam = THREE camera
  update(dt, st, lookX, lookY, cam) {
    const p = this.p, v = this.v; this.t += dt; this.lx += (lookX - this.lx) * ex(dt, .09); this.ly += (lookY - this.ly) * ex(dt, .09); this.bokeh = 0; this.focus = 5;
    if (this.view === 'pit') this.pit(dt, st); else if (this.view === 'yard') this.yard(dt, st); else { this.pose(this.view, dt, st, p); this.model = this.view; }
    if (this.gl) {
      const g = this.gl; g.u += dt / g.T; if (g.u >= 1) this.gl = null; else {
        const e = sm(g.u), eye = this.view === 'eye', r1 = eye ? .62 : 3.55 + this.H.d, z1 = eye ? 1.42 : this.H.z, f1 = g.f0 > .4 ? Math.PI : -Math.PI, stay = g.in && eye, f = stay ? g.f0 : mix(g.f0, f1, e) - .8 * (eye ? e : g.in ? sm(e * 9) * (1 - sm((e - .3) / .7)) : 0), r = stay ? g.r0 : mix(g.r0, r1, e) + .55 * Math.sin(Math.PI * e), z = stay ? g.z0 : mix(g.z0, z1, e) + .12 * Math.sin(Math.PI * e), c = Math.cos(st.h), s = Math.sin(st.h), kx = Math.cos(f) * r, ky = Math.sin(f) * r, tx = mix(g.tx, 4.5, e), ty = mix(g.ty, 0, e), tz = mix(g.tz, .55, e), w = stay ? e : sm((g.u - .58) / .42);
        const X = st.x + c * kx - s * ky, Y = st.y + s * kx + c * ky, yaw = st.h + Math.atan2(ty - ky, tx - kx), pit = Math.atan2(tz - z, Math.hypot(tx - kx, ty - ky)); p.x = mix(X, p.x, w); p.y = mix(Y, p.y, w); p.z = mix(z, p.z, w); p.yaw = yaw + wrapA(p.yaw - yaw) * w; p.pitch = mix(pit, p.pitch, w); p.roll *= w; p.fov = mix(g.fov, p.fov, e); this.model = stay || eye && g.u > .74 || g.in && r < .7 ? 'eye' : 'pit'; this.bokeh = g.b * (1 - sm(g.u * 1.8)); this.focus = Math.max(.5, r - .1);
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
  pose(view, dt, st, o) {
    const s = this.s, b = st.body, h = st.h; let x, y, z, yaw, pitch, fov, roll = 0;
    let rel; if (st.mode === 'drive') { const t = wrapS(st.s + 7 + .25 * st.v); rel = wrapA(Math.atan2(planAt(plan.y, t) - st.y, planAt(plan.x, t) - st.x) - h); } else rel = st.aim || 0; const into = clamp(rel, -.7, .7) * clamp(st.v, 0, 1); if (this.yaw === null) { this.yaw = h; this.hy = this.hy0 = into; this.dy = this.dy0 = 0; this.yaw0 = null; }
    if (view === 'eye') { // the eyes sit over the middle of seat and wheel, 4 cm left of the kart's middle; tall = height of the driver in metres. Below .70 the rim would hide the track
      const k = s.head, X = -.12 + k * (b.torsoPitch * EYES + b.headX + .12 * b.shake[0]), Y = .04 + k * (-b.torsoRoll * EYES + b.headY + .12 * b.shake[1]), c = Math.cos(h), q = Math.sin(h); x = st.x + c * X - q * Y; y = st.y + q * X + c * Y; z = Math.max(.70, .80 + .63 * (this.tall / 1.8 - 1)) + k * (b.headZ + .12 * b.shake[2]);
      yaw = h + b.headYaw * s.lookIn - this.lx * 1.9; pitch = -s.eyePitch / 57.3 - k * .5 * (b.headPitch + b.torsoPitch) - this.ly * .45; roll = .5 * k * (b.headRoll + b.torsoRoll + st.roll); fov = s.fovEye;
    } else {
      const slip = st.v > 2 ? clamp(Math.atan2(st.vy, Math.max(1, st.vx)), -.5, .5) : 0; this.hy = follow(this.hy, this.hy0, into, dt, .22); this.hy0 = into; const N = HEIGHTS.low, U = this.U, H = this.H, hu = this.high ? 1 : 0; this.hk = this.hk === null ? hu : this.hk + (hu - this.hk) * ex(dt, .3); for (const j in N) H[j] = N[j] + (U[j] - N[j]) * this.hk; const yt = h + slip * .55 + this.hy * H.orbit, at = clamp(st.ax / 9.81, -.6, .4); this.yaw = followA(this.yaw, this.yaw0 === null ? yt : this.yaw0, yt, dt, .115); this.yaw0 = yt; this.dy = follow(this.dy, this.dy0, at, dt, .28); this.dy0 = at;
      const D = s.chaseD + H.d + .22 * (st.v / 13.4 - .8) + .30 * this.dy, a = this.yaw - this.lx * 2.6, f = 1 - Math.abs(this.lx); x = st.x - Math.cos(a) * D; y = st.y - Math.sin(a) * D; z = H.z + Math.max(0, this.ly) * 1.8 + Math.min(0, this.ly) * .9; const w = this.yaw + this.hy * H.turn, ax = st.x + Math.cos(w) * H.a * f, ay = st.y + Math.sin(w) * H.a * f; yaw = Math.atan2(ay - y, ax - x); pitch = Math.atan2(H.tz - z, Math.hypot(ax - x, ay - y)); fov = s.fovChase + H.fov;
    }
    o.x = x; o.y = y; o.z = z; o.yaw = yaw; o.pitch = pitch; o.roll = roll; o.fov = fov;
  }
}
