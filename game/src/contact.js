// Kart against kart: rigid bodies in the plane with a sprung bumper all round. Pure JS, no allocation while running.
// Shape: a rounded outline (narrower at the nose) = polygon + radius, so the distance to it is smooth everywhere the bumper can be pushed in.
// Spring: every outline point that lies inside the other kart is pushed out along the shortest way. All points of one contact share one elastic energy
//   U = k/2 D^2 (1 + (D/D0)^2 / 2) with D = 4-norm of the depths, so the elastic part is exactly conservative; the damper (Hunt-Crossley) only takes energy out and
//   the force is never negative, so nothing sticks. Friction (about .3, more where tyre meets tyre) works against the sliding only.
// Both karts receive the same impulse at the same point with opposite sign: momentum and angular momentum are conserved to rounding.
import { DT, clamp } from './phys.js';

// N/m; m (bottoming out on the frame); damper: share of the spring force at slow speed (s/m) and the speed where it levels off (m/s); friction bumper on bumper; extra tyre on tyre; m (half diagonal)
export const CONTACT = { k: 170e3, d0: .060, damp: 3.2, vd: 1.0, mu: .30, muTyre: .38, reach: 1.165 };

const DEEP = .30, APART = 1.4;                                    // m; m/s

// ---------------------------------------------------------------- outline (kart frame, metres from the centre of gravity, x forward, y left), anticlockwise
const RAD = .20, HV = [[.792, 0], [.779, .192], [.737, .329], [.662, .432], [.585, .485], [-.46, .485], [-.765, .475]];
const VXa = [], VYa = []; for (const [x, y] of HV) { VXa.push(x); VYa.push(y); } for (let i = HV.length - 1; i > 0; i--) { VXa.push(HV[i][0]); VYa.push(-HV[i][1]); }
const NV = VXa.length, VX = Float64Array.from(VXa), VY = Float64Array.from(VYa), TX = new Float64Array(NV), TY = new Float64Array(NV), LN = new Float64Array(NV), NX = new Float64Array(NV), NY = new Float64Array(NV);
for (let i = 0; i < NV; i++) { const j = (i + 1) % NV, dx = VX[j] - VX[i], dy = VY[j] - VY[i], l = Math.hypot(dx, dy); LN[i] = l; TX[i] = dx / l; TY[i] = dy / l; NX[i] = dy / l; NY[i] = -dx / l; }
// contact samples: the rounded corners (two convex bodies always touch at a corner of one of them, a flat contact at the ends of the overlap)
const PXa = [], PYa = []; for (let i = 0; i < NV; i++) { const p = (i + NV - 1) % NV, a0 = Math.atan2(NY[p], NX[p]); let da = Math.atan2(NY[i], NX[i]) - a0; while (da < -1e-9) da += 2 * Math.PI; const n = Math.max(1, Math.ceil(da / .30)); for (let k = 0; k <= n; k++) { if (k === n && da < .12) continue; const a = a0 + da * k / n; PXa.push(VX[i] + RAD * Math.cos(a)); PYa.push(VY[i] + RAD * Math.sin(a)); } }
const NP = PXa.length, PX = Float64Array.from(PXa), PY = Float64Array.from(PYa); let mx0 = 0, mx1 = 0, my1 = 0; for (let i = 0; i < NP; i++) { mx0 = Math.min(mx0, PX[i]); mx1 = Math.max(mx1, PX[i]); my1 = Math.max(my1, PY[i]); }
export const SHAPE = { n: NP, x: PX, y: PY, front: mx1, rear: -mx0, half: my1, rad: RAD };

// signed distance of a point (kart frame) to the outline; result: value, G[0], G[1] = outward direction
const GR = new Float64Array(2);
export function sdf(px, py) {
  let top = -1e9, ti = 0, b = 1e9, bx = 0, by = 0;
  for (let j = 0; j < NV; j++) { const ax = px - VX[j], ay = py - VY[j], dn = ax * NX[j] + ay * NY[j]; if (dn > top) { top = dn; ti = j; } if (dn > 0) { let u = ax * TX[j] + ay * TY[j]; u = u < 0 ? 0 : u > LN[j] ? LN[j] : u; const qx = ax - u * TX[j], qy = ay - u * TY[j], d = qx * qx + qy * qy; if (d < b) { b = d; bx = qx; by = qy; } } }
  if (top <= 1e-9) { GR[0] = NX[ti]; GR[1] = NY[ti]; return top - RAD; }
  const d = Math.sqrt(b); if (d > 1e-9) { GR[0] = bx / d; GR[1] = by / d; } else { GR[0] = NX[ti]; GR[1] = NY[ti]; } return d - RAD;
}
export const sdfDir = GR;
// wheels sit just inside the bumper: front axle .61 m ahead, rear axle .46 m behind the centre of gravity
const wheelAt = (x) => { const f = 1 - Math.abs(x - .61) / .20, r = 1 - Math.abs(x + .46) / .22, q = f > r ? f : r; return q > 0 ? Math.min(1, 2 * q) : 0; };

const MAXC = 2 * NP, cAx = new Float64Array(MAXC), cAy = new Float64Array(MAXC), cBx = new Float64Array(MAXC), cBy = new Float64Array(MAXC), cnx = new Float64Array(MAXC), cny = new Float64Array(MAXC), cd = new Float64Array(MAXC), cmu = new Float64Array(MAXC);

// is any point of one outline inside the other one (with a finger's breadth)?
function touching(a, b, dx, dy) { const ca = Math.cos(a[2]), sa = Math.sin(a[2]), cb = Math.cos(b[2]), sb = Math.sin(b[2]), cr = ca * cb + sa * sb, sr = sa * cb - ca * sb, ox = -(dx * cb + dy * sb), oy = dx * sb - dy * cb, qx = dx * ca + dy * sa, qy = -dx * sa + dy * ca; if (dx * dx + dy * dy < 1) return true; for (let k = 0; k < NP; k++) if (sdf(ox + PX[k] * cr - PY[k] * sr, oy + PX[k] * sr + PY[k] * cr) < .02 || sdf(qx + PX[k] * cr + PY[k] * sr, qy - PX[k] * sr + PY[k] * cr) < .02) return true; return false; }

export class Contacts {
  // karts: array of physics Karts. own[i] = 0: this kart is moved by somebody else (remote), it pushes but is not pushed here. off[i] = 1: not there (network); gh[i] = 1: ghost (race day: stands in its box); lay[i]: only karts with the same number touch (race day: who still races and who has finished).
  // wait[pair] = 1: they were in each other when they became solid again; they feel nothing until they have been apart once
  constructor(karts, o = {}) { this.p = { ...CONTACT, ...o }; this.set(karts); }
  set(karts) {
    const n = karts.length, m = n * (n - 1) / 2; this.k = karts; this.n = n; this.own = new Uint8Array(n).fill(1); this.off = new Uint8Array(n); this.gh = new Uint8Array(n); this.lay = new Uint8Array(n); this.wait = new Uint8Array(m); this.next = new Float64Array(m); this.on = new Uint8Array(m); this.last = new Float64Array(m).fill(-9); this.t0 = new Float64Array(m); this.vIn = new Float64Array(m); this.jSum = new Float64Array(m); this.sep = new Uint8Array(m); this.step_ = 0;
    this.px = new Float64Array(m); this.py = new Float64Array(m); this.A = new Int8Array(m); this.B = new Int8Array(m); let q = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { this.A[q] = i; this.B[q] = j; q++; } this.m = m; this.ev = []; this.touch = new Uint8Array(n); this.fn = new Float64Array(n); this.count = 0; this.dmax = 0;
  }
  loose(i = -1) { for (let q = 0; q < this.m; q++) if (i < 0 || this.A[q] === i || this.B[q] === i) this.wait[q] = 1; this.wake(); }      // kart i (or everybody) has been put somewhere, perhaps on top of somebody
  wake() { this.next.fill(0); }                              // after a kart has been put somewhere else
  // once per physics step, after every kart has done its own step
  step(dt = DT) {
    const K = this.k, S = ++this.step_; this.touch.fill(0); this.fn.fill(0);
    for (let q = 0; q < this.m; q++) {
      if (this.next[q] > S) continue; const i = this.A[q], j = this.B[q]; if (this.off[i] || this.off[j] || this.gh[i] || this.gh[j] || this.lay[i] !== this.lay[j]) { this.next[q] = S + 48; this.on[q] = 0; this.wait[q] = 1; continue; }
      const a = K[i].z, b = K[j].z, dx = b[0] - a[0], dy = b[1] - a[1], d2 = dx * dx + dy * dy, R2 = 2 * this.p.reach; if (d2 > R2 * R2) { const gap = Math.sqrt(d2) - R2, va = Math.hypot(a[3], a[4]) + Math.hypot(b[3], b[4]); this.next[q] = S + Math.max(1, Math.floor(gap / ((va + 4) * dt))); if (this.on[q]) this.end(q, K[i].t); this.wait[q] = 0; continue; }
      if (this.wait[q]) { if (touching(a, b, dx, dy)) continue; this.wait[q] = 0; } this.pair(q, i, j, K[i], K[j], dx, dy, dt);
    }
  }
  end(q, t) { this.on[q] = 0; this.last[q] = t; }
  pair(q, i, j, KA, KB, dx, dy, dt) {
    const a = KA.z, b = KB.z, P = this.p, ca = Math.cos(a[2]), sa = Math.sin(a[2]), cb = Math.cos(b[2]), sb = Math.sin(b[2]); let n = 0, s4 = 0;
    // samples of A inside B, then samples of B inside A
    const cr = ca * cb + sa * sb, sr = sa * cb - ca * sb, ox = -(dx * cb + dy * sb), oy = dx * sb - dy * cb;                               // A in B's frame: rotation (cr, sr), origin (ox, oy)
    for (let k = 0; k < NP; k++) { const px = ox + PX[k] * cr - PY[k] * sr; if (px > mx1 || px < mx0) continue; const py = oy + PX[k] * sr + PY[k] * cr; if (py > my1 || py < -my1) continue; const d = sdf(px, py); if (d >= 0) continue; const rx = PX[k] * ca - PY[k] * sa, ry = PX[k] * sa + PY[k] * ca; cAx[n] = rx; cAy[n] = ry; cBx[n] = rx - dx; cBy[n] = ry - dy; cnx[n] = GR[0] * cb - GR[1] * sb; cny[n] = GR[0] * sb + GR[1] * cb; cd[n] = -d; cmu[n] = P.mu + P.muTyre * wheelAt(PX[k]) * wheelAt(px); const e = d * d; s4 += e * e; n++; }
    const qx = dx * ca + dy * sa, qy = -dx * sa + dy * ca;
    for (let k = 0; k < NP; k++) { const px = qx + PX[k] * cr + PY[k] * sr; if (px > mx1 || px < mx0) continue; const py = qy - PX[k] * sr + PY[k] * cr; if (py > my1 || py < -my1) continue; const d = sdf(px, py); if (d >= 0) continue; const rx = PX[k] * cb - PY[k] * sb, ry = PX[k] * sb + PY[k] * cb; cBx[n] = rx; cBy[n] = ry; cAx[n] = rx + dx; cAy[n] = ry + dy; cnx[n] = -(GR[0] * ca - GR[1] * sa); cny[n] = -(GR[0] * sa + GR[1] * ca); cd[n] = -d; cmu[n] = P.mu + P.muTyre * wheelAt(PX[k]) * wheelAt(px); const e = d * d; s4 += e * e; n++; }
    const inside = dx * dx + dy * dy < 1; if (!n && !inside) { this.sep[q] = 0; if (this.on[q] && KA.t - this.last[q] > .12) this.end(q, KA.t); return; }
    const D = Math.sqrt(Math.sqrt(s4)), F = P.k * D * (1 + (D / P.d0) * (D / P.d0)), mA = KA.m || 219, mB = KB.m || 219, IA = KA.Iz || 26, IB = KB.Iz || 26, vax = a[3] * ca - a[4] * sa, vay = a[3] * sa + a[4] * ca, vbx = b[3] * cb - b[4] * sb, vby = b[3] * sb + b[4] * cb, wa = a[5], wb = b[5]; if (D > this.dmax) this.dmax = D; if (inside || D > DEEP || this.sep[q]) { this.sep[q] = inside || D > .03 ? 1 : 0; this.part(q, i, j, KA, KB, dx, dy, ca, sa, cb, sb, vax, vay, vbx, vby, mA, mB, dt); return; }
    let sum = 0; for (let k = 0; k < n; k++) sum += cd[k] * cd[k] * cd[k]; let Jx = 0, Jy = 0, TA = 0, TB = 0, Jn = 0, vin = 0, cxS = 0, cyS = 0, slide = 0, mS = 0, wS = 0;
    for (let k = 0; k < n; k++) {
      const u = cd[k] / D, nx = cnx[k], ny = cny[k], rvx = vax - wa * cAy[k] - vbx + wb * cBy[k], rvy = vay + wa * cAx[k] - vby - wb * cBx[k], vn = rvx * nx + rvy * ny; if (-vn > vin) vin = -vn; const na = cAx[k] * ny - cAy[k] * nx, nb = cBx[k] * ny - cBy[k] * nx, mn = 1 / (1 / mA + 1 / mB + na * na / IA + nb * nb / IB), sh = cd[k] * cd[k] * cd[k] / sum, fe = F * u * u * u * dt, la = P.damp / (1 + (vn < 0 ? -vn : vn) / P.vd);
      const jn = fe * (1 - la * vn) / (1 + la * fe / (sh * mn)); if (jn <= 0) continue;                                                       // damper taken at the end of the step: it can stop the approach, never turn it round
      const tx = -ny, ty = nx, vt = rvx * tx + rvy * ty, ra = cAx[k] * ty - cAy[k] * tx, rb = cBx[k] * ty - cBy[k] * tx, me = 1 / (1 / mA + 1 / mB + ra * ra / IA + rb * rb / IB); let jt = -vt * me * sh * .5; const lim = cmu[k] * jn; jt = jt > lim ? lim : jt < -lim ? -lim : jt;
      const jx = jn * nx + jt * tx, jy = jn * ny + jt * ty; Jx += jx; Jy += jy; TA += cAx[k] * jy - cAy[k] * jx; TB -= cBx[k] * jy - cBy[k] * jx; Jn += jn; cxS += cAx[k] * jn; cyS += cAy[k] * jn; slide += Math.abs(vt) * jn; mS += mn * jn; wS += (cmu[k] - P.mu) * jn;
    }
    this.touch[i] = this.touch[j] = 1; this.count++; if (this.own[i]) this.push(KA, Jx / mA, Jy / mA, TA / IA, ca, sa); if (this.own[j]) this.push(KB, -Jx / mB, -Jy / mB, TB / IB, cb, sb); this.fn[i] += Jn / dt; this.fn[j] += Jn / dt;
    // for ears and eyes: one report per touch, with the closing speed and the place
    const t = KA.t, rx = Jn > 0 ? cxS / Jn : dx / 2, ry = Jn > 0 ? cyS / Jn : dy / 2; this.px[q] = a[0] + rx; this.py[q] = a[1] + ry; slide = Jn > 0 ? slide / Jn : 0; const me = Jn > 0 ? mS / Jn : .5 / (1 / mA + 1 / mB), wh = Jn > 0 ? Math.min(1, wS / Jn / P.muTyre) : 0;
    if (!this.on[q]) { this.on[q] = 1; if (t - this.last[q] > .15) { this.t0[q] = t; this.vIn[q] = 0; this.jSum[q] = 0; } } this.last[q] = t; this.jSum[q] += Jn;
    if (vin > this.vIn[q] + (this.vIn[q] > 0 ? .35 : 0) && t - this.t0[q] < .6 || this.vIn[q] === 0) { const first = this.vIn[q] === 0; this.vIn[q] = Math.max(vin, 1e-6); if (vin > .15) this.report(q, i, j, KA, KB, rx, ry, dx, dy, vin, first, ca, sa, cb, sb, 1.3 * me * vin / Math.min(mA, mB), slide, wh); }
    const sc = clamp(slide / 5, 0, 1) * clamp(Jn / dt / 500, .1, 1); if (sc > (KA.rub || 0)) { KA.rub = sc; KA.rubV = slide; KA.rubY = -rx * sa + ry * ca > 0 ? 1 : -1; } if (sc > (KB.rub || 0)) { KB.rub = sc; KB.rubV = slide; KB.rubY = -(rx - dx) * sb + (ry - dy) * cb > 0 ? 1 : -1; }
  }
  // Two karts in each other much deeper than any crash can press them (22 cm at 27 m/s): somebody has put one there, the marshal or the network. The spring would throw them away; and exactly on top of each other every
  // point lies on the other outline, depth 0, no force at all: they would drive on as one for ever (hence also: middles closer than 1 m). Instead they slide apart on the shortest way at walking pace, equal and opposite, until they are free
  part(q, i, j, KA, KB, dx, dy, ca, sa, cb, sb, vax, vay, vbx, vby, mA, mB, dt) {
    const x = dx * ca + dy * sa, y = -dx * sa + dy * ca, side = 2 * my1 - Math.abs(y) < mx1 - mx0 - Math.abs(x), g = side ? (y < 0 ? -1 : 1) : x < 0 ? -1 : 1, nx = side ? -sa * g : ca * g, ny = side ? ca * g : sa * g, vn = (vbx - vax) * nx + (vby - vay) * ny; let dv = APART - vn; dv = dv < 0 ? 0 : dv > 40 * dt ? 40 * dt : dv; const J = dv / (1 / mA + 1 / mB);
    if (this.own[i]) this.push(KA, -J * nx / mA, -J * ny / mA, 0, ca, sa); if (this.own[j]) this.push(KB, J * nx / mB, J * ny / mB, 0, cb, sb); this.touch[i] = this.touch[j] = 1; this.count++; this.on[q] = 1; this.last[q] = KA.t; if (this.vIn[q] === 0) this.vIn[q] = 1e-6;
  }
  report(q, i, j, KA, KB, rx, ry, dx, dy, v, first, ca, sa, cb, sb, dv, vt, wheel) {
    const ax = rx * ca + ry * sa, ay = -rx * sa + ry * ca, ex = rx - dx, ey = ry - dy, bx = ex * cb + ey * sb, by = -ex * sb + ey * cb; if (v > KA.hitN) { KA.hitN = v; KA.hitX = ax; KA.hitY = ay; } if (v > KB.hitN) { KB.hitN = v; KB.hitX = bx; KB.hitY = by; }
    const L = this.ev[this.ev.length - 1]; if (!first && L && L.q === q && KA.t - L.t < .1) { if (v > L.v) { L.v = v; L.dv = dv; L.vt = vt; L.wheel = wheel; L.ax = ax; L.ay = ay; L.bx = bx; L.by = by; } return; } this.ev.push({ k: 'hit', kind: 'kart', q, i, j, a: i, b: j, v, dv, vt, wheel, again: !first, t: KA.t, x: KA.z[0] + rx, y: KA.z[1] + ry, ax, ay, bx, by });
  }
  push(K, dx, dy, dw, c, s) { const z = K.z, du = dx * c + dy * s, dv = -dx * s + dy * c; z[3] += du; z[4] += dv; z[5] += dw; K.jx += du; K.jy += dv; K.jw += dw; }
}
