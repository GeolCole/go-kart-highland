// The pits you can drive through: ground, rows of tyres, rails, posts, parked karts, both gates, the speed limiter, "in the pits", "parked in a lane", and a small driver who knows the way out and in.
// Pure JS, runs in node and in the browser, allocates nothing while running. Lanes 1, 2, 3 from left to right as the driver sees them (nose to the north), places 1 (front) to 8 in every lane.
//
//   kart.yd = yard            from now on this kart's physics know the pits (physics4.js calls walk, hit, door, ground)
//   kart.pz                   0 on the track, 1 in the pits (limiter on), 2 past the gate of the way out and not yet quite on the track
//   yard.out, yard.in         the two gates: want 0 or 1, a = 0 closed .. 1 open, move with yard.step(dt)
//   yard.fill(places)         parked karts, yard.still = their bodies (for Contacts: new Contacts([kart, ...yard.still]))
//   yard.see(kart, dt, karts) kart.stall = { lane, place, gap, still, ok }: ok = parked
import { LINES, POSTS, GATE_OUT, GATE_IN, LAWN } from './yarddata.js';
import { DT, WB, b as LR, MASS, MU_WALL, belt, WWALL, LWALL, OUTLINE, P4, clamp, sst } from './phys.js';
import { sdf, sdfDir, SHAPE } from './contact.js';
import { WR, centre, L, plan, planAt, planIndex, wrapA, Locator } from './track.js';

export const LIMIT = 20 / 3.6, FRONT = 62.5, PITCH = 2.04, NOSE = SHAPE.front, TAIL = SHAPE.rear, LONG = SHAPE.front + SHAPE.rear;
const D2R = Math.PI / 180, M = centre.n;

// ------------------------------------------------------------------ lanes: centre line from the back (y 46) to the front (y 62)
const AX = [[-59.294, -59.979], [-57.63, -58.315], [-54.789, -55.474]];
export const LANES = AX.map(([x0, x1], i) => { const l = Math.hypot(x1 - x0, 16); return { id: i + 1, x: x1, y: 62, tx: (x1 - x0) / l, ty: 16 / l, h: Math.atan2(16, x1 - x0), at(y) { return x1 + (x0 - x1) * (62 - y) / 16; } }; });
export const NLANE = 3, NPLACE = 8;
// middle of the kart (centre of gravity) in a place; place 1 = nose at the front line
export function spot(lane, place, o = {}) { const q = LANES[lane - 1], y = FRONT - NOSE * q.ty - (place - 1) * PITCH; o.x = q.at(y); o.y = y; o.h = q.h; return o; }

// ------------------------------------------------------------------ outlines as short straight pieces with the free side on the left
const KIND = { t: 0, r: 1, b: 1, p: 1, c: 0, o: 2 };                          // 0 tyres, 1 hard, 2 soft end of play on the lawn
class Walls {
  constructor() { this.n = 0; this.d = []; }
  add(P, closed, kind, stop) { const m = P.length / 2, n0 = this.n, k = closed ? m : m - 1; for (let i = 0; i < k; i++) { const j = (i + 1) % m, x = P[2 * i], y = P[2 * i + 1], dx = P[2 * j] - x, dy = P[2 * j + 1] - y, l = Math.hypot(dx, dy); this.d.push([x, y, dx / l, dy / l, l, kind, stop, i > 0 ? n0 + i - 1 : closed ? n0 + k - 1 : -1, i < k - 1 ? n0 + i + 1 : closed ? n0 : -1]); this.n++; } return this; }
  done() { const g = (q, T) => { const o = new T(this.n); for (let i = 0; i < this.n; i++) o[i] = this.d[i][q]; return o; }, F = Float64Array, I = Int16Array; this.x = g(0, F); this.y = g(1, F); this.tx = g(2, F); this.ty = g(3, F); this.l = g(4, F); this.kind = g(5, Uint8Array); this.stop = g(6, F); this.a = g(7, I); this.b = g(8, I); this.d = null; return this; }
}
const cm = (P) => P.map(v => v / 100);
// how deep a kart can be pressed in before it stands still for good: less than half of the thing, so that nothing is ever pushed out on the other side
const STOP = { rail_w: .13, rail_e: .13, lane_row_w: .24, lane_row_e: .24, west_row_n: .25, south_cross: .24, front_row_a: .24, front_row_b: .24, field_tail: .3 };
const ALL = (() => {
  const W = new Walls(); for (const [id, k, c, P] of LINES) W.add(cm(P), c, id.startsWith('open') ? 0 : KIND[k], STOP[id] || (id.startsWith('lawn_') && k === 'o' ? .8 : .36));
  // the track's own tyres on both sides of the way out, for a kart that is not yet quite on the track. Direction of the lap, free side = track on the left
  const rim = (a, b) => { const P = []; for (let j = a; j <= b; j += 3) P.push(WR.x[j], WR.y[j]); return P; }; W.add(rim(3040, 3133), 0, 0, .36); W.add(rim(3205, 3301), 0, 0, .36); return W.done();
})();
// which pieces can touch a kart whose middle is in a square metre: list per cell
const GX = -72, GY = 6, GW = 52, GH = 72, CELL = new Array(GW * GH);
(() => { const R = SHAPE.front + .75; for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const cx = GX + i + .5, cy = GY + j + .5, L_ = []; for (let q = 0; q < ALL.n; q++) { const ax = cx - ALL.x[q], ay = cy - ALL.y[q], u = clamp(ax * ALL.tx[q] + ay * ALL.ty[q], 0, ALL.l[q]); if (Math.hypot(ax - u * ALL.tx[q], ay - u * ALL.ty[q]) < R + .1) L_.push(q); } CELL[j * GW + i] = L_.length ? Int16Array.from(L_) : null; } })();
const POST = POSTS.map(([id, k, x, y, r]) => ({ id, x: x / 100, y: y / 100, r: r / 100, kind: KIND[k] }));

// ------------------------------------------------------------------ outline of the kart in even steps of 12 cm (posts and corners of tyre rows would slip through the wide steps that are enough for the walls of the track)
const [QX, QY] = (() => {
  const P = []; for (let i = 0; i < 720; i++) { const t = i * D2R / 2, c = Math.cos(t), s = Math.sin(t); let a = .3, b = 1.3; for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (sdf(m * c, m * s) < 0) a = m; else b = m; } P.push([a * c, a * s]); }
  const s = [0]; for (let i = 1; i <= 720; i++) s.push(s[i - 1] + Math.hypot(P[i % 720][0] - P[i - 1][0], P[i % 720][1] - P[i - 1][1])); const T = s[720], n = Math.round(T / .12), x = new Float64Array(n), y = new Float64Array(n); let i = 0; for (let k = 0; k < n; k++) { while (s[i + 1] < T * k / n) i++; x[k] = P[i][0]; y[k] = P[i][1]; } return [x, y];
})(), NQ = QX.length;
export const SKIN = { n: NQ, x: QX, y: QY };

// ------------------------------------------------------------------ inside or not: the pits up to the closed gate of the way in and the edge of the track at the way out
const WAY = [-25.4, 72.45, -28.33, 72.06, -31.11, 70.96, -33.49, 69.15, -35.42, 68.80, -37.36, 68.55, -38.99, 67.39, -41.15, 65.32, -43.1, 67.2, -45, 68, -48.5, 67.6, -51.8, 66.7, -53.0, 64.6, -53.1, 60, -52.5, 50, -52.9, 43.8, -54.3, 39.6, -61, 38.7, -62.3, 37.6, -63.3, 34, -63.4, 30, -62.7, 26.8, -61.3, 24, -57.2, 23.6, -56.6, 27.6, -54.2, 30, -50.4, 32, -46.2, 33.2, -43.2, 33, -42.12, 30.6, -41.98, 27.3, -42.96, 24, -43.6, 21, -45.6, 18.8, -49.2, 17.4, -52, 16.2, -53.6, 14, -54, 6, -71.5, 6, -71.5, 77.5, -34, 77.5, -25.4, 74];
export function inside(x, y) { let c = false; for (let i = 0, j = WAY.length - 2; i < WAY.length; j = i, i += 2) { const yi = WAY[i + 1], yj = WAY[j + 1]; if (yi > y !== yj > y && x < (WAY[j] - WAY[i]) * (y - yi) / (yj - yi) + WAY[i]) c = !c; } return c; }
// metres past the closed gate: of the way out towards the track, of the way in towards the track
const OX = GATE_OUT.x, OY = GATE_OUT.y, ON = [.845, -.534], past = (x, y) => (x - OX) * ON[0] + (y - OY) * ON[1], door = (x, y) => x - (-41.98 - .0445 * (30 - y));
// the place on the track that a kart in the pits holds: beside the gate of the way out, just before the straight
const HOLD = new Locator().reset(-35.3, 70.4), hold = (l) => { l.i = HOLD.i; l.c = HOLD.c; l.s = HOLD.s; l.e = HOLD.e; l.n = HOLD.n; l.cs = HOLD.cs; l.over = -99; l.S = HOLD.S; };
export const HOLD_S = HOLD.S;
// centre-line points beside the gate of the way in: only there a kart on the track looks for it
let C0 = 0, C1 = 0; { let b0 = 1e9, b1 = 1e9; for (let i = 0; i < M; i++) { const d0 = Math.hypot(centre.x[i] + 38.5, centre.y[i] - 37), d1 = Math.hypot(centre.x[i] + 40.5, centre.y[i] - 17); if (d0 < b0) { b0 = d0; C0 = i; } if (d1 < b1) { b1 = d1; C1 = i; } } }
const beside = (c) => C0 <= C1 ? c >= C0 && c <= C1 : c >= C0 || c <= C1;

// ------------------------------------------------------------------ a gate: outline that turns about its hinge
class Gate {
  constructor(G, time) { this.x = G.x; this.y = G.y; this.turn = G.turn * D2R; this.T = time; this.W = new Walls().add(cm(G.pts), 1, 0, .21).done(); this.R = 0; for (let i = 0; i < this.W.n; i++) this.R = Math.max(this.R, Math.hypot(this.W.x[i] - G.x, this.W.y[i] - G.y)); this.R2 = (this.R + SHAPE.front + .4) ** 2; this.want = 0; this.p = 0; this.a = 0; this.h = 0; this.w = 0; this.stuck = 0; this.c = 1; this.s = 0; }
  set(p) { this.p = p; this.a = p * p * (3 - 2 * p); this.h = this.turn * this.a; this.c = Math.cos(this.h); this.s = Math.sin(this.h); }
  put(open) { this.want = open ? 1 : 0; this.w = 0; this.stuck = 0; this.set(this.want); }
  // smooth swing in T seconds; somebody in the way holds it up
  step(dt) { const p0 = this.p; if (this.stuck > 0) { this.stuck -= dt; this.w = 0; return; } if (p0 === this.want) { this.w = 0; return; } const p = this.want > p0 ? Math.min(this.want, p0 + dt / this.T) : Math.max(this.want, p0 - dt / this.T), h0 = this.h; this.set(p); this.w = (this.h - h0) / dt; }
}

// a parked kart: rolls a little when it is pushed, somebody has the foot on the brake
export class Still {
  constructor(x, y, h, o = {}) { this.z = Float64Array.of(x, y, h, 0, 0, 0, 0, 0, 0); this.m = o.m || 200; this.Iz = 24; this.t = 0; this.hitN = this.hitX = this.hitY = this.jx = this.jy = this.jw = this.rub = 0; this.lane = o.lane || 0; this.place = o.place || 0; this.id = o.id; this.moved = 0; this.pz = 1; }
  step(dt) { const z = this.z; this.t += dt; if (z[3] === 0 && z[4] === 0 && z[5] === 0) return; const f = (q, a) => q > a ? q - a : q < -a ? q + a : 0; z[3] = f(z[3], 3.2 * dt); z[4] = f(z[4], 11 * dt); z[5] = f(z[5], 14 * dt); const c = Math.cos(z[2]), s = Math.sin(z[2]); z[0] += (z[3] * c - z[4] * s) * dt; z[1] += (z[3] * s + z[4] * c) * dt; z[2] += z[5] * dt; this.moved++; }
  get v() { return Math.hypot(this.z[3], this.z[4]); }
}

const SOFTW = 6;
export class Yard {
  constructor() { this.head = LANES[0].h; this.out = new Gate(GATE_OUT, 1.3); this.in = new Gate(GATE_IN, 1.5); this.still = []; this.free = POST.slice(); this.open = false; }
  // ---------------------------------------------------------------- parked karts. places: [{ lane, place, id }] or [{ x, y, h, id }]
  fill(places) { this.still = places.map(p => { const q = p.lane ? spot(p.lane, p.place) : p; return new Still(q.x, q.y, q.h, p); }); return this.still; }
  // lets somebody drive out of a lane (or everybody): the parked karts in front of a kart are gone. Only at a cut that does not show them
  clear(lane, y = -1e9) { this.still = this.still.filter(s => s.lane !== lane || s.z[1] < y); return this.still; }
  step(dt) { this.out.step(dt); this.in.step(dt); }
  shut() { this.out.put(0); this.in.put(0); }

  // ---------------------------------------------------------------- called by the kart's physics
  // after place() or reset(): is it in the pits?
  put(k) { const z = k.z; k.pz = inside(z[0], z[1]) ? z[0] > -38 && z[1] > 66 && past(z[0], z[1]) > 0 ? 2 : 1 : 0; k.cap = 1; this.fresh(k); if (k.pz === 1) { hold(k.loc); k.cap = this.cap(z[3]); } else if (k.pz === 2 && k.loc.S > 0) k.loc.S -= L; }
  fresh(k) { if (!k.yt) k.yt = new Uint8Array(3 * NQ + POST.length); k.yt.fill(0); k.touch.fill(0); k.any.fill(0); k.deep = 0; }
  cap(u) { return 1 - sst(u < 0 ? -u : u, LIMIT - .42, LIMIT + .06); }
  // instead of the place on the track
  walk(k) {
    const z = k.z, x = z[0], y = z[1];
    if (k.pz === 1) {
      if (x > -38 && y > 66 && past(x, y) > 0) { k.pz = 2; k.cap = 1; k.loc.reset(x, y); if (k.loc.S > 0) k.loc.S -= L; }
      else if (x > -44 && y < 33 && door(x, y) > .35) { k.pz = 0; k.cap = 1; this.fresh(k); k.loc.reset(x, y); if (k.loc.S > 0) k.loc.S -= L; }      // back out through the way in: on the track, and the next crossing starts the clock
      else k.cap = this.cap(z[3]);
    } else if (x < -34 && past(x, y) < -.4) { k.pz = 1; hold(k.loc); } else { k.loc.update(x, y); if (this.onTrack(k)) { k.pz = 0; this.fresh(k); } }
  }
  // the whole kart on the track, nothing of it left in the mouth of the way out
  onTrack(k) {
    const z = k.z, x = z[0], y = z[1]; if (y < 62.5 || x > -23) return true; if (k.steps & 7) return false; const c = Math.cos(z[2]), s = Math.sin(z[2]);
    for (let i = 0; i < NQ; i += 2) { const px = x + QX[i] * c - QY[i] * s, py = y + QX[i] * s + QY[i] * c; let b = 1e9, q = 0; for (let j = 3095; j < 3240; j += 2) { const dx = px - WR.x[j], dy = py - WR.y[j], d = dx * dx + dy * dy; if (d < b) { b = d; q = j; } } if ((px - WR.x[q]) * WR.nx[q] + (py - WR.y[q]) * WR.ny[q] < .03) return false; } return true;
  }
  // a kart on the track beside the gate of the way in: has it come in?
  door(k) { if (this.in.a < .25 || !beside(k.loc.c)) return; const z = k.z, x = z[0], y = z[1]; if (x < -41.5 && y > 24 && y < 30.6 && door(x, y) < 0) { k.pz = 1; this.fresh(k); k.cap = this.cap(z[3]); } }

  // ---------------------------------------------------------------- contact in the pits; on the track only the gate of the way in with its two big tyres (gate = true)
  hit(k, gate = false) {
    const z = k.z; if (gate && !beside(k.loc.c)) return; if (!k.yt) this.fresh(k); if (z[3] === 0 && z[4] === 0 && z[5] === 0 && !k.nT && !this.out.w && !this.in.w) return;
    const hx = Math.cos(z[2]), hy = Math.sin(z[2]), T = k.yt, sh = k.nT; HX = hx; HY = hy; SH = sh <= 1 ? 1 : sh <= 4 ? 1 / Math.sqrt(sh) : 2 / sh; DP = 0;
    if (!gate) {
      const i = Math.floor(z[0] - GX), j = Math.floor(z[1] - GY), C = i >= 0 && i < GW && j >= 0 && j < GH ? CELL[j * GW + i] : null; if (C) { let n = 0; const R = SHAPE.front + .12; for (let q = 0; q < C.length; q++) { const s = C[q], ax = z[0] - ALL.x[s], ay = z[1] - ALL.y[s]; let u = ax * ALL.tx[s] + ay * ALL.ty[s]; u = u < 0 ? 0 : u > ALL.l[s] ? ALL.l[s] : u; const dx = ax - u * ALL.tx[s], dy = ay - u * ALL.ty[s]; if (dx * dx + dy * dy < R * R) NEAR[n++] = s; } if (n) this.skin(k, ALL, NEAR, n, T, 0); else T.fill(0, 0, NQ); }
      const F = this.free; for (let q = 0; q < F.length; q++) this.post(k, F[q], T, NQ + q); const o = this.out, ox = z[0] - o.x, oy = z[1] - o.y; if (ox * ox + oy * oy < o.R2) this.swing(k, o, T, NQ + POST.length);
    } else for (let q = 0; q < BIG.length; q++) this.post(k, POST[BIG[q]], T, NQ + BIG[q]);
    const g = this.in, gx = z[0] - g.x, gy = z[1] - g.y; if (gx * gx + gy * gy < g.R2) this.swing(k, g, T, 2 * NQ + POST.length);
    if (DP > DS) { const e = DP - DS; z[0] += DNX * e; z[1] += DNY * e; const vx = z[3] * hx - z[4] * hy, vy = z[3] * hy + z[4] * hx, vn = vx * DNX + vy * DNY; if (vn < 0) { const ax = -vn * DNX, ay = -vn * DNY; z[3] += ax * hx + ay * hy; z[4] += -ax * hy + ay * hx; } }
  }
  // outline of the kart against straight pieces
  skin(k, W, N, n, T, o) {
    const z = k.z; for (let i = 0; i < NQ; i++) {
      const rx = QX[i] * HX - QY[i] * HY, ry = QX[i] * HY + QY[i] * HX, px = z[0] + rx, py = z[1] + ry; let best = 1e9, b = -1, bu = 0, qx = 0, qy = 0;
      for (let q = 0; q < n; q++) { const s = N[q], ax = px - W.x[s], ay = py - W.y[s]; let u = ax * W.tx[s] + ay * W.ty[s]; u = u < 0 ? 0 : u > W.l[s] ? W.l[s] : u; const ex = ax - u * W.tx[s], ey = ay - u * W.ty[s], d = ex * ex + ey * ey; if (d < best) { best = d; b = s; bu = u; qx = ex; qy = ey; } }
      if (b < 0) { T[o + i] = 0; continue; } let nx = -W.ty[b], ny = W.tx[b]; if (bu <= 0 || bu >= W.l[b]) { const m = bu <= 0 ? W.a[b] : W.b[b]; if (m < 0) { T[o + i] = 0; continue; } nx -= W.ty[m]; ny += W.tx[m]; const l = Math.hypot(nx, ny); nx /= l; ny /= l; }
      if (qx * nx + qy * ny > 0) { T[o + i] = 0; continue; } press(k, i, QX[i], QY[i], rx, ry, nx, ny, Math.sqrt(best), W.kind[b], W.stop[b], 0, 0, T, o + i);
    }
  }
  post(k, P, T, o) {
    const z = k.z, dx = P.x - z[0], dy = P.y - z[1], R = SHAPE.front + .2 + P.r; if (dx * dx + dy * dy > R * R) { T[o] = 0; return; } const x = dx * HX + dy * HY, y = -dx * HY + dy * HX, d = sdf(x, y) - P.r; if (d >= 0) { T[o] = 0; return; }
    const gx = sdfDir[0], gy = sdfDir[1], nx = -(gx * HX - gy * HY), ny = -(gx * HY + gy * HX), bx = x + gx * d, by = y + gy * d; press(k, -1, bx, by, bx * HX - by * HY, bx * HY + by * HX, nx, ny, -d, P.kind, .3, 0, 0, T, o);
  }
  swing(k, g, T, o) {
    const z = k.z, W = g.W; for (let i = 0; i < NQ; i++) {
      const rx = QX[i] * HX - QY[i] * HY, ry = QX[i] * HY + QY[i] * HX, wx = z[0] + rx - g.x, wy = z[1] + ry - g.y, px = wx * g.c + wy * g.s, py = -wx * g.s + wy * g.c; let best = 1e9, b = -1, bu = 0, qx = 0, qy = 0;
      if (px * px + py * py > (g.R + .5) * (g.R + .5)) { T[o + i] = 0; continue; }
      for (let s = 0; s < W.n; s++) { const ax = px + g.x - W.x[s], ay = py + g.y - W.y[s]; let u = ax * W.tx[s] + ay * W.ty[s]; u = u < 0 ? 0 : u > W.l[s] ? W.l[s] : u; const ex = ax - u * W.tx[s], ey = ay - u * W.ty[s], d = ex * ex + ey * ey; if (d < best) { best = d; b = s; bu = u; qx = ex; qy = ey; } }
      let nx = -W.ty[b], ny = W.tx[b]; if (bu <= 0 || bu >= W.l[b]) { const m = bu <= 0 ? W.a[b] : W.b[b]; nx -= W.ty[m]; ny += W.tx[m]; const l = Math.hypot(nx, ny); nx /= l; ny /= l; } if (qx * nx + qy * ny > 0) { T[o + i] = 0; continue; }
      const mx = nx * g.c - ny * g.s, my = nx * g.s + ny * g.c, vx = -g.w * wy, vy = g.w * wx; if (g.w && vx * mx + vy * my > .05) g.stuck = .25;                     // the gate moves against the kart: it stops, whoever swings it waits
      press(k, i, QX[i], QY[i], rx, ry, mx, my, Math.sqrt(best), 0, .21, g.stuck > 0 ? 0 : vx, g.stuck > 0 ? 0 : vy, T, o + i);
    }
  }
  // ---------------------------------------------------------------- ground in the pits: concrete that nobody cleans, the lawn on both sides of the way in
  ground(k, now) {
    const z = k.z, p = P4, hx = Math.cos(z[2]), hy = Math.sin(z[2]), mu = k.mu4, x = z[0], y = z[1], near = x > -58.5 && x < -41 && y < 34; let l = 0, lf = 0, lr = 0, mf = 0, mr = 0;
    for (let w = 0; w < 4; w++) { let q = 0, g = DUST; if (near) { const a = w < 2 ? WB - LR : -LR; q = grass(x + a * hx - k.yw[w] * hy, y + a * hy + k.yw[w] * hx); if (q) g = p.lawnMu; } g *= k.grip; mu[w] += (g - mu[w]) * (now ? 1 : .35); l += q; if (w < 2) { lf += q; mf += g; } else { lr += q; mr += g; } }
    k.lawn = l / 4; k.crF = p.lawnCr * lf / 2; k.crR = p.lawnCr * lr / 2; k.muF = mf / 2; k.muR = mr / 2; k.wX = k.wM = 0;
  }

  // ---------------------------------------------------------------- where does it stand? karts: other physics karts (in lanes too), the parked ones are known
  see(k, dt, karts = null) {
    const q = k.stall || (k.stall = { lane: 0, place: 0, gap: 9, still: 0, ok: false }), z = k.z; q.lane = 0; q.ok = false; if (k.pz !== 1 || z[1] < 45.4 || z[1] > 64 || z[0] < -61.2 || z[0] > -53.6) { q.still = 0; q.place = 0; q.gap = 9; return q; }
    const lane = laneOf(z[0], z[1]), A = LANES[lane - 1]; const an = Math.abs(wrapA(z[2] - A.h)) / D2R; if (an > 50) { q.still = 0; q.gap = 9; return q; } q.lane = lane; q.place = clamp(Math.round((FRONT - NOSE - z[1]) / PITCH) + 1, 1, NPLACE); q.gap = this.room(k, lane, karts);
    q.still = k.v < .12 ? q.still + dt : 0; q.ok = q.still >= .6 && q.gap < 1.5 && an < 25 || q.still >= 3; return q;
  }
  // free metres in front of the nose of a kart in its lane
  room(k, lane, karts = null) { const y0 = k.z[1]; let y = FRONT + TAIL; const see = (o) => { const z = o.z; if (o === k || o.pz === 0 || z[1] <= y0 || z[1] > FRONT + .6 || laneOf(z[0], z[1]) !== lane || Math.abs(z[0] - LANES[lane - 1].at(z[1])) > .95) return; if (z[1] < y) y = z[1]; }; for (let i = 0; i < this.still.length; i++) see(this.still[i]); if (karts) for (let i = 0; i < karts.length; i++) see(karts[i]); return y - y0 - LONG; }
  // free places from the back of a lane to the last kart in it, and the lane with the most of them (the right one first when two are the same)
  places(lane, karts = null) { let y = FRONT + TAIL; const see = (o) => { const z = o.z; if (o.pz === 0 || z[1] < 44 || laneOf(z[0], z[1]) !== lane) return; if (z[1] < y) y = z[1]; }; for (const s of this.still) see(s); if (karts) for (const o of karts) if (o.stall && o.stall.lane) see(o); return clamp(Math.floor((y - TAIL - (FRONT - PITCH * NPLACE) + .3) / PITCH), 0, NPLACE); }
  best(karts = null) { let b = 3, n = -1; for (let l = 3; l > 0; l--) { const q = this.places(l, karts); if (q > n) { n = q; b = l; } } return b; }
}
export function laneOf(x, y) { const m = (LANES[0].at(y) + LANES[1].at(y)) / 2, r = LANES[2].at(y) - 1.25; return x < m ? 1 : x < r ? 2 : 3; }

const DUST = .95, BIG = POST.map((p, i) => i).filter(i => POST[i].id.startsWith('big_tyre_in')), NEAR = new Int16Array(200); let HX = 1, HY = 0, SH = 1, DP = 0, DS = 0, DNX = 0, DNY = 0;
const LN = cm(LAWN[0]), LS = cm(LAWN[1]);
// 1 = this point lies on the lawn north or south of the way in
function grass(x, y) { for (let i = 0; i + 3 < LN.length; i += 2) if (x <= LN[i] && x > LN[i + 2]) { if (y > LN[i + 1] + (LN[i + 3] - LN[i + 1]) * (x - LN[i]) / (LN[i + 2] - LN[i])) return 1; break; } for (let i = 0; i + 3 < LS.length; i += 2) if (x >= LS[i] && x < LS[i + 2]) return y < LS[i + 1] + (LS[i + 3] - LS[i + 1]) * (x - LS[i]) / (LS[i + 2] - LS[i]) ? 1 : 0; return x >= -44 && y < 23 && x < -42 ? 1 : 0; }

// one point of contact: the same soft law as the tyre walls of the track (physics4.js, side()). bx, by = place on the kart, r = the same in game axes, n = away from the wall, vg = speed of the wall there
function press(k, i, bx, by, rx, ry, nx, ny, pen, kind, stop, vgx, vgy, T, o) {
  const z = k.z, m = k.m, Iz = k.Iz, vx = z[3] * HX - z[4] * HY - z[5] * ry - vgx, vy = z[3] * HY + z[4] * HX + z[5] * rx - vgy, vn = vx * nx + vy * ny, rn = rx * ny - ry * nx, me = 1 / (1 / m + rn * rn / Iz), soft = kind === 2;
  if (!T[o]) { T[o] = 1; if (!soft && vn < 0) { if (-vn > k.hitN) { k.hitN = -vn; k.hitX = bx; k.hitY = by; } if (vn < -.8 && k.t - k.tHit > .3) { k.nHits++; k.tHit = k.t; } } }
  k.nC++; if (pen > k.deep) k.deep = pen; const w = soft ? SOFTW : kind ? 34 : WWALL, jn = me * SH * w * w * pen * (1 - (soft ? .8 : LWALL) * vn) * DT; if (pen - stop > DP - DS || !DP) { DP = pen; DS = stop; DNX = nx; DNY = ny; } if (jn <= 0) return;
  const tx = -ny, ty = nx, rt = rx * ty - ry * tx, vt = vx * tx + vy * ty, lim = (soft ? .6 : (kind ? .25 : MU_WALL) * belt(vt)) * jn; let jt = -vt / (1 / m + rt * rt / Iz) * .5; jt = jt < -lim ? -lim : jt > lim ? lim : jt;
  const Jx = jn * nx + jt * tx, Jy = jn * ny + jt * ty, dvx = Jx / m, dvy = Jy / m, du = dvx * HX + dvy * HY, dv = -dvx * HY + dvy * HX, dw = (rn * jn + k.fy * rt * jt) / Iz; z[3] += du; z[4] += dv; z[5] += dw; k.jx += du; k.jy += dv; k.jw += dw;
  k.contact = 1; k.contactSide = by >= 0 ? 1 : -1; const f = jn / m / DT; if (!soft) { k.fnow += f; k.scrape = Math.max(k.scrape, clamp(Math.abs(vt) / 6, 0, 1) * clamp(f / 2.5, .15, 1)); if (!kind && pen > k.dDeep_) { k.dDeep_ = pen; k.dDeep = pen; k.dX = z[0] + rx + nx * pen; k.dY = z[1] + ry + ny * pen; k.dNx = nx; k.dNy = ny; } } void i;
}

// free ground as a grid (for the tests): what a round thing with radius r can reach from (x, y) with both gates closed
export function reach(x, y, r = .5, d = .25) {
  const w = Math.round(60 / d), h = Math.round(80 / d), S = new Uint8Array(w * h), X = (i) => -84 + i * d, Y = (j) => j * d, Q = [], G = [new Gate(GATE_OUT, 1).W, new Gate(GATE_IN, 1).W], off = (W, px, py) => { let m = 1e9; for (let s = 0; s < W.n; s++) { const ax = px - W.x[s], ay = py - W.y[s], u = clamp(ax * W.tx[s] + ay * W.ty[s], 0, W.l[s]); m = Math.min(m, Math.hypot(ax - u * W.tx[s], ay - u * W.ty[s])); } return m; };
  const free = (px, py) => off(ALL, px, py) >= r && off(G[0], px, py) >= r && off(G[1], px, py) >= r && POST.every(p => Math.hypot(px - p.x, py - p.y) >= r + p.r);
  const go = (i, j) => { if (i < 0 || j < 0 || i >= w || j >= h || S[j * w + i]) return; S[j * w + i] = free(X(i), Y(j)) ? 1 : 2; if (S[j * w + i] === 1) Q.push(i, j); }; go(Math.round((x + 84) / d), Math.round(y / d)); while (Q.length) { const j = Q.pop(), i = Q.pop(); go(i + 1, j); go(i - 1, j); go(i, j + 1); go(i, j - 1); } const o = []; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (S[j * w + i] === 1) o.push([X(i), Y(j)]); return o;
}

export { past as pastOut, door as pastIn, beside, plan, planAt, planIndex, MASS, OUTLINE };
