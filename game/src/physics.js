// Kart dynamics. Port of the validated lap model (src/lap/verify.py): single-track with yaw, load transfer, tyre curve with a peak,
// solid rear axle, rear-only brakes, throttle cut while braking, speed-limited engine. Extended (only outside the range the plan uses)
// to standstill, spins, locked rear wheels, lawn and tyre walls. Fixed step, RK4, deterministic, no allocation while running.
import { PAR, WL, WR, centre, Locator, plan, planAt, planH, planIndex, surfaceAt, wrapA, L as LAPLEN } from './track.js';

export const DT = 1 / 960, G = 9.81;
const p = PAR, m = p.m, WB = p.L, h = p.h, Iz = p.Iz, MU0 = p.mu, Ct = p.C, APK = p.apk, rho = p.rho, CdA = p.CdA, crr = p.crr, meq = p.meq, FEB = p.Feb, vtop = p.vtop, hpw = p.hpw, eta = p.eta, csp = p.csp, trk = p.tr;
export { WB };
export const a = p.fr * WB, b = WB - a, MASS = m, VTOP = vtop, MU = MU0, PEAK = APK;
const Bt = Math.tan(Math.PI / 2 / Ct) / APK, Nr0 = m * G * a / WB, Nf0 = m * G * b / WB, FLOCK = MU0 * Nr0 / (1 + MU0 * h / WB), RW = .1397, RATIO = 3900 / (vtop / (2 * Math.PI * RW) * 60);
const Dtop = .5 * rho * CdA * vtop * vtop + crr * m * G, VCL = 20.8 / 3.6;     // clutch fully closed above about 21 km/h
export const RPM_PER_MS = 3.6 / .6328 * 60, IDLE = 1450, STALL = 2060;           // measured on the video: 4,580 rpm at 48.3 km/h
export const FLOCKN = FLOCK, FENGBRAKE = FEB;
const clamp = (x, lo, hi) => x < lo ? lo : x > hi ? hi : x, sst = (x, lo, hi) => { const u = clamp((x - lo) / (hi - lo), 0, 1); return u * u * (3 - 2 * u); };

// wheel thrust at full throttle against road speed
export function thrust(u) {
  const v = u < VCL ? VCL : u, rpm = v / vtop * 3900, T = 19.1 - 1.75e-6 * (rpm - 2500) * (rpm - 2500), F = T * RATIO * eta / RW * hpw / 9;
  const vg = .935 * vtop, x = (v - vg) / (vtop - vg), Fg = F * (1 - x) + Dtop * x; return Math.max(-250, Math.min(F, Fg));
}
export const tyre = (al) => Math.sin(Ct * Math.atan(Bt * al));                    // share of the peak side force at slip angle al

// ------------------------------------------------------------------ body outline for contact (kart frame, metres from the centre of gravity)
const H_ = [[.992, 0], [.975, .23], [.915, .42], [.80, .575], [.655, .675], [.10, .685], [-.46, .685], [-.80, .672], [-.955, .56], [-.965, .2]];
const BX = [], BY = []; for (const [x, y] of H_) { BX.push(x); BY.push(y); if (y) { BX.push(x); BY.push(-y); } }
const NB = BX.length, bx = Float64Array.from(BX), by = Float64Array.from(BY), REACH = 1.16;
export const OUTLINE = { x: bx, y: by, n: NB };
export const MU_WALL = .45, WWALL = 21, LWALL = 1.1;                      // belt friction; stiffness of the tyres (rad/s); 1 / fastest speed at which they push back (s/m)

// Which wall points can a kart touch when it is at centre-line point c? Mostly the 14 before and after the nearest one; where the wall makes a pocket (right-hand side at 611 m of the centre line) up to 60
const reach = (W) => {
  const n = W.n, lo = new Int16Array(centre.n).fill(-14), hi = new Int16Array(centre.n).fill(14); let c = 0; { let b = 1e18; for (let i = 0; i < centre.n; i++) { const d = (centre.x[i] - W.x[0]) ** 2 + (centre.y[i] - W.y[0]) ** 2; if (d < b) { b = d; c = i; } } }
  for (let j = 0; j < n; j++) {
    let b = 1e18, q = c; for (let k = -45; k <= 45; k++) { const i = (c + k + centre.n) % centre.n, d = (centre.x[i] - W.x[j]) ** 2 + (centre.y[i] - W.y[j]) ** 2; if (d < b) { b = d; q = i; } } c = q;
    for (let k = -8; k <= 8; k++) { const i = (c + k + centre.n) % centre.n; let d = j - W.map[i]; d -= n * Math.round(d / n); if (Math.abs(d) < 200) { if (d - 4 < lo[i]) lo[i] = d - 4; if (d + 4 > hi[i]) hi[i] = d + 4; } }
  } return { lo, hi };
};
const REL = reach(WL), RER = reach(WR);

export class Kart {
  constructor(opt = {}) {
    this.z = new Float64Array(9); this.k1 = new Float64Array(9); this.k2 = new Float64Array(9); this.k3 = new Float64Array(9); this.k4 = new Float64Array(9); this.q = new Float64Array(9);
    this.o = new Float64Array(16);                         // af, ar, Fx, Yf, Yr, Nf, Nr, lock, axBody, ayBody, D, capR
    this.loc = new Locator(); this.cmd = { steer: 0, thr: 0, brk: 0 }; this.grip = opt.grip || 1; this.steerRate = opt.steerRate || 4; this.steerLag = opt.steerLag || .03;
    this.m = opt.mass || m; const qm = this.m / m; this.Iz = Iz + .07 * (this.m - m); this.nr0 = Nr0 * qm; this.nf0 = Nf0 * qm; this.cd = 1;      // weight of kart and driver, share of the air drag (slipstream)
    this.muF = 1; this.muR = 1; this.crF = 0; this.crR = 0; this.t = 0; this.steps = 0;
    this.prev = new Float64Array(9); this.rpm = IDLE; this.wsR = 0; this.spin = new Float64Array(4); this.spinPrev = new Float64Array(4);
    this.hit = 0; this.hitX = 0; this.hitY = 0; this.hitN = 0; this.jx = 0; this.jy = 0; this.jw = 0; if (this.touch) { this.touch.fill(0); this.dent.d = this.dent.v = 0; this.nC = this.nT = 0; } this.scrape = 0; this.contact = 0; this.contactSide = 0; this.nHits = 0;
    this.roll = 0; this.pitch = 0; this.rollV = 0; this.pitchV = 0; this.axf = 0; this.ayf = 0; this.walls = opt.walls !== false; this.muW = opt.muW ?? MU_WALL; this.wW = opt.wW ?? WWALL; this.lW = opt.lW ?? LWALL; this.touch = new Uint8Array(2 * NB); this.any = new Uint8Array(2); this.dent = { x: 0, y: 0, nx: 1, ny: 0, d: 0, v: 0 }; this.nC = 0; this.nT = 0; this.fnow = 0; this.dDeep = 0; this.dX = 0; this.dY = 0; this.dNx = 1; this.dNy = 0; this.tHit = -9; this.fy = opt.fy ?? .3; this.rev = 0; this.lawn = 0;
    this.reset(0, 0);
  }
  // put the kart on the plan line at s, optional sideways offset (+ = left) and speed; speed<0 means: the plan's speed there
  reset(s, v = -1, off = 0) {
    const i = planIndex(s), z = this.z, x = planAt(plan.x, s), y = planAt(plan.y, s), hd = planH(s), tx = plan.tx[i], ty = plan.ty[i]; const sp = v < 0 ? planAt(plan.v, s) : v;
    // planAt interpolates x and y across the lap end correctly because node 0 follows node N-1
    z[0] = x - ty * off; z[1] = y + tx * off; z[2] = hd; z[3] = sp; const f = v < 0 ? 1 : 0; z[4] = f * planAt(plan.vy, s); z[5] = f * planAt(plan.r, s); z[6] = f * planAt(plan.steer, s); z[7] = f * planAt(plan.thr, s); z[8] = f * planAt(plan.brk, s);
    this.after();
  }
  place(x, y, hd, v = 0) { const z = this.z; z.fill(0); z[0] = x; z[1] = y; z[2] = hd; z[3] = v; this.after(); }
  after() {
    const z = this.z; this.loc.reset(z[0], z[1]); this.prev.set(z); this.wsR = z[3]; this.rpm = Math.max(IDLE, z[3] * RPM_PER_MS); this.hit = 0; this.scrape = 0; this.contact = 0; this.roll = this.pitch = this.rollV = this.pitchV = 0; this.axf = 0; this.ayf = z[3] * z[5];
    this.muF = this.muR = 1; this.crF = this.crR = 0; this.cmd.steer = z[6]; this.cmd.thr = z[7]; this.cmd.brk = z[8]; this.deriv(z, this.k1, z[6], z[7], z[8]); this.spinPrev.set(this.spin);
  }

  deriv(z, d, dc, tc, bc) {
    const m = this.m, Iz = this.Iz, Nr0 = this.nr0, Nf0 = this.nf0;
    const ps = z[2], u = z[3], v = z[4], w = z[5], de = z[6], at = z[7], ab = z[8], o = this.o, gr = this.grip, au = u < 0 ? -u : u, muf = MU0 * gr * this.muF, mur = MU0 * gr * this.muR;
    // --- driveline: thrust, engine braking (gone when the clutch opens), brakes, drag
    const F = thrust(u), Fe = u < 5.8 ? FEB * sst(u, 4.2, 5.8) : FEB, dir = clamp(u * 3.3333, -1, 1);
    const D = .5 * rho * CdA * this.cd * u * au + crr * m * G * dir + (this.crF * Nf0 + this.crR * Nr0) * dir;
    let Fx = at * (F + Fe) - Fe - ab * FLOCK * dir, lock = 0; if (this.rev) Fx -= 330 * clamp((u + 1.25) * 2.5, 0, 1);      // rolled back by hand after a nose-in stop
    let dF = (Fx - D) * h / WB, Nr = Nr0 + dF, Nf = Nf0 - dF; if (Nf < 60) { Nf = 60; Nr = m * G - 60; }
    // --- slip angles (atan2 form of the plan model, identical while rolling forwards)
    const vr = v - b * w, vf = v + a * w, cd = Math.cos(de), sd = Math.sin(de), fx = u * cd + vf * sd, fy = vf * cd - u * sd, ex = .8;
    const af = -Math.atan2(fy, (fx < 0 ? -fx : fx) > ex ? (fx < 0 ? -fx : fx) : ex), ar = -Math.atan2(vr, au > ex ? au : ex);
    // --- rear axle: rolling, or locked by the brake
    const Vr = Math.sqrt(u * u + vr * vr) + 1e-6, cb = au / Vr, lim = mur * Nr * (cb > .05 ? cb : .05), dem = Fx < 0 ? -Fx * (dir < 0 ? -1 : 1) : 0;
    if (ab > .5 && dem > .97 * lim) { lock = clamp((dem / lim - .97) / .06, 0, 1); }
    if (Fx > lim) Fx = lim; else if (Fx < -lim) Fx = -lim;
    const cap = Math.sqrt(Math.max((mur * Nr) * (mur * Nr) - Fx * Fx, 1)); let Yr = cap * Math.sin(Ct * Math.atan(Bt * ar));
    if (lock > 0) { const s = Vr > .4 ? 1 : Vr / .4, k = mur * Nr * .92 * s / Vr; Yr += (-k * vr - Yr) * lock; Fx += (-k * u - Fx) * lock; }
    const Yf = muf * Nf * Math.sin(Ct * Math.atan(Bt * af));
    // --- solid axle: resists turning; both rear wheels carry load when slow, the inside one unloads in a fast corner
    const cs = au < 7.5 ? csp + .16 * (1 - sst(au, 3, 7.5)) : csp, Ms = -cs * mur * Nr * trk * Math.tanh(w * trk / (2 * (au > ex ? au : ex)) / .05);
    const c = Math.cos(ps), s = Math.sin(ps), ax = (Fx - D - Yf * sd) / (m * meq), ay = (Yf * cd + Yr) / m;
    d[0] = u * c - v * s; d[1] = u * s + v * c; d[2] = w; d[3] = ax + w * v; d[4] = ay - w * u; d[5] = (a * Yf * cd - b * Yr + Ms) / Iz;
    d[6] = clamp((dc - de) / this.steerLag, -this.steerRate, this.steerRate); d[7] = clamp((tc - at) / .04, -1 / .12, 1 / .30); d[8] = clamp((bc - ab) / .04, -1 / .22, 1 / .18);
    o[0] = af; o[1] = ar; o[2] = Fx; o[3] = Yf; o[4] = Yr; o[5] = Nf; o[6] = Nr; o[7] = lock; o[8] = ax; o[9] = ay; o[10] = D; o[11] = cap;
  }

  step() {
    const z = this.z, { k1, k2, k3, k4, q, cmd } = this, dt = DT; this.prev.set(z); this.spinPrev.set(this.spin);
    let dc = clamp(cmd.steer, -.55, .55), bc = clamp(cmd.brk, 0, 1), tc = bc > .02 ? 0 : clamp(cmd.thr, 0, 1);                     // the kart cuts drive while the brake is pressed
    // surface: concrete and asphalt grip alike, the lawn beside the pit straight does not
    if (this.loc.over > -1.4) { const c = this.loc.c, n = this.loc.n, l = ((surfaceAt(c, n + .5) === 2) + (surfaceAt(c, n - .5) === 2)) / 2; this.muF = this.muR = 1 - .55 * l; this.crF = this.crR = .11 * l; this.lawn = l; }
    else { this.muF = this.muR = 1; this.crF = this.crR = 0; this.lawn = 0; }
    this.deriv(z, k1, dc, tc, bc); for (let i = 0; i < 9; i++) q[i] = z[i] + .5 * dt * k1[i];
    this.deriv(q, k2, dc, tc, bc); for (let i = 0; i < 9; i++) q[i] = z[i] + .5 * dt * k2[i];
    this.deriv(q, k3, dc, tc, bc); for (let i = 0; i < 9; i++) q[i] = z[i] + dt * k3[i];
    this.deriv(q, k4, dc, tc, bc); for (let i = 0; i < 9; i++) z[i] += dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
    z[7] = clamp(z[7], 0, 1); z[8] = clamp(z[8], 0, 1); this.loc.update(z[0], z[1]); this.contact = 0; if (this.walls) this.collide();
    this.after1(k1[3] - z[5] * z[4], k1[4] + z[5] * z[3], this.o[7]); this.t += dt; this.steps++;
  }
  // everything that follows from the motion: engine speed, wheels, body
  after1(ax, ay, lock) {
    const z = this.z, dt = DT;
    // --- engine speed for the ears: follows the wheels when the clutch is closed, held near its bite below
    this.wsR += (z[3] * (1 - lock) - this.wsR) * Math.min(1, dt / (lock > .5 ? .03 : .012)); const wr = Math.abs(this.wsR) * RPM_PER_MS, bite = IDLE + (STALL - IDLE) * z[7], tgt = wr > bite ? wr : bite; this.rpm += (tgt - this.rpm) * dt / (wr > bite ? .03 : .12);
    const sp = this.spin, c = Math.cos(z[6]); sp[0] += (z[3] * c - z[5] * .375 + (z[4] + a * z[5]) * Math.sin(z[6])) / .130 * dt; sp[1] += (z[3] * c + z[5] * .375 + (z[4] + a * z[5]) * Math.sin(z[6])) / .130 * dt; sp[2] += this.wsR / .140 * dt; sp[3] = sp[2];
    // --- body: the frame flexes a little (no springs on a kart)
    this.axf += (ax - this.axf) * dt / .02; this.ayf += (ay - this.ayf) * dt / .02;
    const rt = .020 * clamp(this.ayf / 9.81 / 1.38, -1.3, 1.3), pt = -.0045 * clamp(this.axf, -12, 6), w2 = 2100, zt = 2 * .45 * 45.8; this.rollV += (w2 * (rt - this.roll) - zt * this.rollV) * dt; this.roll += this.rollV * dt; this.pitchV += (w2 * (pt - this.pitch) - zt * this.pitchV) * dt; this.pitch += this.pitchV * dt;
  }
  // the kart is led along a path (pits) instead of driven: same follow-up as a normal step
  carry(x, y, hd, u, r, de, ax, thr, brk) {
    const z = this.z; this.prev.set(z); this.spinPrev.set(this.spin); z[0] = x; z[1] = y; z[2] = hd; z[3] = u; z[4] = b * r; z[5] = r; z[6] += clamp(de - z[6], -2.5 * DT, 2.5 * DT); z[7] += clamp(thr - z[7], -DT / .12, DT / .30); z[8] += clamp(brk - z[8], -DT / .22, DT / .18); this.o[0] = this.o[1] = this.o[7] = 0; this.contact = 0; this.lawn = 0; this.after1(ax, u * r, 0); this.t += DT; this.steps++;
  }

  // Tyre walls: rows of tyres behind a smooth conveyor belt. They give way (3 cm in a brush, 10 cm at 15 km/h, about 25 cm head-on at top speed), swallow
  // nearly all of the energy and push the kart back at walking pace: force = stiffness x depth x (1 + closing speed x LWALL), plus belt friction.
  collide() {
    const c = this.loc.c, D = this.dent; this.fnow = 0; this.nT = this.nC; this.nC = 0; this.side(WL, c, 0); this.side(WR, c, NB);
    // the dent for the picture: follows the kart while it pushes, swings back afterwards
    if (this.fnow > 0) { D.v = (this.dDeep - D.d) / DT; if (D.v > 6) D.v = 6; else if (D.v < -3) D.v = -3; D.d = this.dDeep; D.x = this.dX; D.y = this.dY; D.nx = this.dNx; D.ny = this.dNy; } else if (D.d !== 0 || D.v !== 0) { D.v += (-420 * D.d - 14 * D.v) * DT; D.d += D.v * DT; if (Math.abs(D.d) < 2e-4 && Math.abs(D.v) < 4e-3) D.d = D.v = 0; }
  }
  side(W, c, off) {
    const m = this.m, Iz = this.Iz;
    const z = this.z, n = W.n, j0 = W.map[c], x0 = z[0], y0 = z[1], T = this.touch, Q = off ? RER : REL, lo = Q.lo[c], hi = Q.hi[c], deepW = hi - lo > 40; let near = 1e9;                      // quick test with the centre
    if (deepW) { for (let k = lo; k <= hi; k += 2) { const j = (j0 + k + n) % n, dx = x0 - W.x[j], dy = y0 - W.y[j], d = dx * dx + dy * dy; if (d < near) near = d; } near = Math.sqrt(near) - .2; }
    else for (let k = -6; k <= 6; k += 2) { const j = (j0 + k + n) % n, d = (x0 - W.x[j]) * W.nx[j] + (y0 - W.y[j]) * W.ny[j]; if (d < near) near = d; } if (near > REACH + .25) { if (this.any[off ? 1 : 0]) { T.fill(0, off, off + NB); this.any[off ? 1 : 0] = 0; } return; }
    const hx = Math.cos(z[2]), hy = Math.sin(z[2]), share = 1 / Math.sqrt(this.nT > 1 ? this.nT : 1); let ppx = 0, ppy = 0, deep = 0, stop = 0; this.any[off ? 1 : 0] = 1;
    for (let i = 0; i < NB; i++) {
      const rx = bx[i] * hx - by[i] * hy, ry = bx[i] * hy + by[i] * hx, px = z[0] + rx, py = z[1] + ry; let best = 1e9, bj = -1, bu = 0, bqx = 0, bqy = 0;
      for (let k = lo; k <= hi; k++) {
        const j = (j0 + k + n) % n, ax = px - W.x[j], ay = py - W.y[j]; let u = ax * W.tx[j] + ay * W.ty[j]; u = u < 0 ? 0 : u > W.len_[j] ? W.len_[j] : u; const qx = ax - u * W.tx[j], qy = ay - u * W.ty[j], d = qx * qx + qy * qy; if (d < best) { best = d; bj = j; bu = u; bqx = qx; bqy = qy; }
      }
      let nx = W.nx[bj], ny = W.ny[bj]; if (bu <= 0 || bu >= W.len_[bj]) { const j2 = bu <= 0 ? (bj + n - 1) % n : (bj + 1) % n; nx += W.nx[j2]; ny += W.ny[j2]; const l = Math.hypot(nx, ny); nx /= l; ny /= l; }
      if (bqx * nx + bqy * ny > 0) { T[off + i] = 0; continue; } const pen = Math.sqrt(best), soft = W.open[bj];             // soft: the edge of play on the lawn, not a wall
      const vx = z[3] * hx - z[4] * hy - z[5] * ry, vy = z[3] * hy + z[4] * hx + z[5] * rx, vn = vx * nx + vy * ny, rn = rx * ny - ry * nx, me = 1 / (1 / m + rn * rn / Iz);
      if (!T[off + i]) { T[off + i] = 1; if (!soft && vn < 0) { if (-vn > this.hitN) { this.hitN = -vn; this.hitX = bx[i]; this.hitY = by[i]; } if (vn < -.8 && this.t - this.tHit > .3) { this.nHits++; this.tHit = this.t; } } }
      const w = soft ? 6 : this.wW, jn = me * share * w * w * pen * (1 - (soft ? .8 : this.lW) * vn) * DT; if (jn <= 0) { this.nC++; continue; }
      const tx = -ny, ty = nx, rt = rx * ty - ry * tx, vt = vx * tx + vy * ty; let jt = -vt / (1 / m + rt * rt / Iz) * .5; const lim = (soft ? .6 : this.muW) * jn; jt = jt < -lim ? -lim : jt > lim ? lim : jt;
      const Jx = jn * nx + jt * tx, Jy = jn * ny + jt * ty, dvx = Jx / m, dvy = Jy / m, du = dvx * hx + dvy * hy, dv = -dvx * hy + dvy * hx, dw = (rn * jn + this.fy * rt * jt) / Iz; z[3] += du; z[4] += dv; z[5] += dw; this.jx += du; this.jy += dv; this.jw += dw;
      this.nC++; this.contact = 1; this.contactSide = W.side; const f = jn / m / DT; if (!soft) { this.fnow += f; this.scrape = Math.max(this.scrape, clamp(Math.abs(vt) / 6, 0, 1) * clamp(f / 2.5, .15, 1)); }
      if (pen > deep) { deep = pen; stop = soft; ppx = nx; ppy = ny; if (!soft) { this.dDeep = pen; this.dX = px + nx * pen; this.dY = py + ny * pen; this.dNx = nx; this.dNy = ny; } }
    }
    if (deep > (stop ? .8 : .36)) { const k = deep - (stop ? .8 : .36); z[0] += ppx * k; z[1] += ppy * k; const vx = z[3] * hx - z[4] * hy, vy = z[3] * hy + z[4] * hx, vn = vx * ppx + vy * ppy; if (vn < 0) { const ax = -vn * ppx, ay = -vn * ppy; z[3] += ax * hx + ay * hy; z[4] += -ax * hy + ay * hx; } }       // end stop, never reached at kart speeds
  }
  // values for one rendered frame; clears the per-frame maxima
  frame() { this.hit = clamp(this.hitN / 4.5, 0, 1); this.hitN = 0; const s = this.scrape; this.scrape = 0; return s; }

  get v() { return Math.hypot(this.z[3], this.z[4]); }
  get slipF() { return Math.min(1.5, Math.abs(this.o[0]) / APK) * clamp(Math.hypot(this.z[3], this.z[4]) / 2, 0, 1); }
  get slipR() { return Math.min(1.5, Math.max(Math.abs(this.o[1]) / APK, this.o[7] * 1.4)) * clamp(Math.hypot(this.z[3], this.z[4]) / 2, 0, 1); }
}

// ------------------------------------------------------------------ steering wheel angle for a given stick position
// Front slip at the peak needs this road-wheel angle in a steady corner: Ackermann part (shrinks with speed squared) + slip difference front to rear
export function gripAngle(u, grip = 1) { const v = Math.max(u, 3.2), R = v * v / (1.30 * grip * G); return Math.min(.50, WB / R + .062 + .02 * clamp((v - 8) / 5, 0, 1)); }
export { clamp, sst, LAPLEN, wrapA };
