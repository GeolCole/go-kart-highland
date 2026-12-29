// The state of the track: water film, soaked concrete, snow, packed snow, and how the wheels change it (WEATHER.md, section 2). Pure JS, no DOM, runs in node.
//
//   const g = new Ground(); g.fill(weather, t, 12);                 a believable state at once (start, lock, somebody joins late); 12 = karts that have been driving
//   g.step(dt, weather.at(t), karts);                               once per picture; stands still when t does
//   g.roll(x, y, h, v, dt);                                         once per picture for every kart on the track (own, computer, from the network): its wheels throw water and snow aside
//   g.wheel(x, y, out);                                             what is under a wheel: { film mm, pool 0..1, snow cm, packed 0..1, soak 0..1, slush 0..1 }
//   g.grip(s, e)                                                    share of the dry grip under a kart, s metres round the lap, e metres beside the racing line (+ = left): 1 dry .. .3 pressed snow. Half a microsecond
//   g.data (Uint8Array, RGBA, g.w x g.h), g.dry                      for the picture: R film = .5 mm x r x r, G snow = 4 cm x g, B packed, A soaked; row 0 is the south edge. g.dry = all zero, nothing to upload
//
// One map of squares of 0.5 m over the whole site instead of a strip along the track: no seam at the start line, no conversion in the shader, pit lane and lawn edge included, and it is the same for physics and picture.
// Only the squares between the tyre walls are worked out one by one (18,000, all of them twice a second, spread over the pictures); everything outside has the value of the ground nobody drives on.
import { centre, WL, WR, rightRaw, asphRaw, RAW, plan, N, L } from './track.js'; import { holdOf } from './phys.js';
import { WATER, SNOW, drying, melting } from './weather.js';

export const CELL = .5, X0 = -70, Y0 = -80, SX = 140, SY = 156, GW = SX / CELL, GH = SY / CELL;      // the map: x from -70 to 70, y from -80 to 76 (metres, +y = north). Texture place of a point: ((x + 70) / 140, (y + 80) / 156)
const ROUND = .5, DIRS = 16, WALL = .45, clamp = (x, a, b) => x < a ? a : x > b ? b : x, sst = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
export const TREAD = {                                                 // what one wheel does to the square it rolls through (middle of the square, .5 m long). Assumptions, chosen by how fast a dry line should appear
  water: .06,                                                         // share of the film thrown out; a tyre covers a third of the square
  alone: 6,                                                           // one kart alone: each pass counts six times (two karts 3.5, four 2.3, twelve 1.4). Otherwise nobody who drives alone would ever see his own dry line
  soak: .025,                                                         // how much of the dark goes with the warm tyre once the film is off
  press: .32, squeeze: .62, wear: .10,                                // snow: share of the square that is pressed, how much lower pressed snow is, share worn away by every further wheel
  flow: .13,                                                          // water runs back into the track of the wheels: share per second at a film of .2 mm, a quarter of it at .1 mm. In steady rain the line is nearly as wet as the rest, when it stops the tyres win
};
const OFF = [[.535, .525], [.535, -.525], [-.535, .55], [-.535, -.55]];   // the four wheels in the kart frame (m)

// ================================================================ the site, worked out once
let SITE = null; const site = () => {
  if (SITE) return SITE; const n = GW * GH, inside = new Uint8Array(n), dist = new Float32Array(n).fill(9), kind = new Uint8Array(n);
  // between the walls: fill the polygon row by row
  const paint = (q, v, to) => { for (let j = 0; j < GH; j++) { const y = Y0 + (j + .5) * CELL, X = []; for (let a = 0, b = q.n - 1; a < q.n; b = a++) if ((q.y[a] > y) !== (q.y[b] > y)) X.push(q.x[a] + (y - q.y[a]) / (q.y[b] - q.y[a]) * (q.x[b] - q.x[a])); X.sort((a, b) => a - b); for (let k = 0; k + 1 < X.length; k += 2) { const i0 = Math.max(0, Math.ceil((X[k] - X0) / CELL - .5)), i1 = Math.min(GW - 1, Math.floor((X[k + 1] - X0) / CELL - .5)); for (let i = i0; i <= i1; i++) to[j * GW + i] ^= v; } } };
  const outer = area(WL) > area(WR) ? WL : WR, inner = outer === WL ? WR : WL; paint(outer, 1, inside); paint(inner, 1, inside);
  // 1 concrete, 2 asphalt strip, 3 lawn beyond it
  { const c = new Uint8Array(n), a = new Uint8Array(n); paint(rightRaw, 1, c); paint(asphRaw, 1, a); const flip = outer === WR; for (let i = 0; i < n; i++) if (inside[i]) kind[i] = (c[i] === 1) === flip ? 1 : (a[i] === 1) === flip ? 2 : 3; }
  // one square more all round, so that the picture may blend at the edge
  const on = Uint8Array.from(inside); for (let j = 1; j < GH - 1; j++) for (let i = 1; i < GW - 1; i++) { const c = j * GW + i; if (!inside[c] && (inside[c - 1] || inside[c + 1] || inside[c - GW] || inside[c + GW])) { on[c] = 1; kind[c] = 1; } }
  let m = 0; for (let i = 0; i < n; i++) if (on[i]) m++; const act = new Int32Array(m), nb = new Uint8Array(m); m = 0; for (let c = 0; c < n; c++) if (on[c]) { nb[m] = (on[c - 1] ? 1 : 0) | (on[c + 1] ? 2 : 0) | (on[c - GW] ? 4 : 0) | (on[c + GW] ? 8 : 0); act[m++] = c; }
  // distance to the racing line, only for fill()
  for (let i = 0; i < N; i += 1) { const px = (plan.x[i] - X0) / CELL - .5, py = (plan.y[i] - Y0) / CELL - .5, a0 = Math.round(px), b0 = Math.round(py); for (let b = b0 - 7; b <= b0 + 7; b++) for (let a = a0 - 7; a <= a0 + 7; a++) if (a >= 0 && b >= 0 && a < GW && b < GH) { const dx = (a - px) * CELL, dy = (b - py) * CELL, d = Math.sqrt(dx * dx + dy * dy), c = b * GW + a; if (d < dist[c]) dist[c] = d; } }
  // open west side of the main straight: no wall there, no shade
  const open = new Uint8Array(n); for (let i = 0; i < centre.n; i++) if (!RAW.wall[i]) { const j = WR.map[i], a0 = Math.round((WR.x[j] - X0) / CELL - .5), b0 = Math.round((WR.y[j] - Y0) / CELL - .5); for (let b = b0 - 3; b <= b0 + 3; b++) for (let a = a0 - 3; a <= a0 + 3; a++) if (a >= 0 && b >= 0 && a < GW && b < GH) open[b * GW + a] = 1; }
  // stretches of the map outside the walls, filled in one go
  const out = []; for (let c = 0; c < n;) { if (on[c]) { c++; continue; } let e = c; while (e < n && !on[e]) e++; out.push(c, e); c = e; }
  return SITE = { inside, kind, act, nb, open, far: new Uint8Array(m * DIRS), done: 0, dist, out: Int32Array.from(out), m };
};
// how far it is to the tyre wall in 16 directions (5 cm steps, 255 = none within 8 m): the low sun does not reach the concrete behind it, there it stays wet longest. Worked out bit by bit while it is dry, n squares per call
const RAY = (() => { const o = new Int32Array(DIRS * 16); for (let k = 0; k < DIRS; k++) { const q = 2 * Math.PI * k / DIRS; for (let r = 1; r <= 16; r++) o[k * 16 + r - 1] = Math.round(Math.sin(q) * r) + GW * Math.round(Math.cos(q) * r); } return o; })();
const shade = (n) => { const { act, inside, open, far, m } = SITE, b = Math.min(m, SITE.done + n), T = GW * GH; for (let e = SITE.done; e < b; e++) { const c = act[e]; for (let k = 0; k < DIRS; k++) { let d = 255; for (let r = 0; r < 16; r++) { const p = c + RAY[k * 16 + r]; if (p < 0 || p >= T) break; if (!inside[p]) { if (!open[p]) d = Math.round((r + .5) * .5 * 20); break; } } far[e * DIRS + k] = d; } } SITE.done = b; };
const area = (q) => { let a = 0; for (let i = 0, j = q.n - 1; i < q.n; j = i++) a += q.x[j] * q.y[i] - q.x[i] * q.y[j]; return Math.abs(a / 2); };

// ================================================================ puddles: where water stands after rain (tools/puddles.py: dark marks on the aerial photo, low corners at the slab joints as drawn in the game, along the walls, before the arch, at the pit mouth; none on the driving line)
// x, y, direction along the track (deg), half length, half width (m), depth of the deepest place 0 .. 1, slab joint: direction of its normal (deg), where it lies (m; -9 = none). Behind a joint the next slab stands higher: one straight shore
export const PUDDLES = [
  [-43.6, 22.4, 264, 2.3, 0.75, 0.8, 0, -9],
  [-39.75, 1.6, 265, 3.3, 0.85, 0.7, 0, -9],
  [-6.39, 28.01, 348, 1.5, 0.95, 0.8, 4, -0.83],
  [-9.02, -35.75, 289, 2.1, 1.1, 1, 287, -1.16],
  [7.87, -61.08, 358, 1.8, 1, 0.9, 5, -0.99],
  [14.7, -48.09, 84, 2.4, 0.95, 0.78, 85, -1.32],
  [28.44, -3.84, 0, 1.5, 0.9, 0.72, 177, -0.83],
  [32.16, -36.76, 255, 2.4, 0.75, 0.62, 266, -1.32],
  [46.19, -75.62, 26, 1.9, 1.15, 0.92, 38, -1.04],
  [49.1, -43.4, 37, 2, 1.4, 1, 0, -9],
  [66, -38.6, 74, 1.6, 0.85, 0.58, 0, -9],
  [56.36, -5.63, 115, 1.7, 0.8, 0.68, 115, -0.94],
  [-16.26, 56.34, 120, 1.6, 0.95, 0.82, 304, -0.88],
  [-40.2, 56.2, 262, 2.1, 0.95, 0.88, 0, -9]];
export const LCELL = .25, LW = SX / LCELL, LH = SY / LCELL, DEEP = 12;                                    // the map low: one byte per 0.25 m, 0 = flat ground, 255 = deepest place; the same map for the picture and for the wheels. DEEP = mm of water in the deepest place when everything is full
let LOW = null; export const lowMap = () => {
  if (LOW) return LOW; LOW = new Uint8Array(LW * LH); const D = Math.PI / 180;
  PUDDLES.forEach(([x, y, h, a, b, d, jd, jo], k) => {
    const c = Math.cos(h * D), s = Math.sin(h * D), jc = Math.cos(jd * D), js = Math.sin(jd * D), R = a * 1.45, i0 = Math.floor((x - R - X0) / LCELL), i1 = Math.ceil((x + R - X0) / LCELL), j0 = Math.floor((y - R - Y0) / LCELL), j1 = Math.ceil((y + R - Y0) / LCELL);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const X = X0 + (i + .5) * LCELL - x, Y = Y0 + (j + .5) * LCELL - y, l = (X * c + Y * s) / a, q = (Y * c - X * s) / b, t = Math.atan2(q, l), e = 1 + .13 * Math.sin(2 * t + k * 2.4) + .10 * Math.sin(3 * t + k * 1.7) + .06 * Math.sin(5 * t + k * 4.1);      // the shore is not an ellipse
      let z = d * (1 - (l * l + q * q) / (e * e)); if (jo > -9) z -= .4 * sst(.5 - (X * jc + Y * js - jo) / .3); const n = j * LW + i; if (z > 0 && z * 255 > LOW[n]) LOW[n] = Math.round(z * 255);
    }
  }); return LOW;
};
export const lowAt = (x, y) => { const M = LOW || lowMap(), a = (x - X0) / LCELL - .5, b = (y - Y0) / LCELL - .5, i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j; if (i < 0 || j < 0 || i >= LW - 1 || j >= LH - 1) return 0; const c = j * LW + i; return ((M[c] * (1 - u) + M[c + 1] * u) * (1 - v) + (M[c + LW] * (1 - u) + M[c + LW + 1] * u) * v) / 255; };
export const depthAt = (x, y, pool) => { const d = lowAt(x, y) - 1 + pool; return d > 0 && pool > 0 ? d * DEEP : 0; };                                                            // mm of standing water when the hollows are filled to `pool` (weather: o.pool)

const UO = { film: 0, pool: 0, snow: 0, packed: 0, soak: 0, slush: 0 };
export class Ground {
  constructor() {
    site(); const n = GW * GH; this.w = GW; this.h = GH; this.cell = CELL; this.x0 = X0; this.y0 = Y0; this.F = new Float32Array(n); this.S = new Float32Array(n); this.P = new Float32Array(n); this.K = new Float32Array(n);   // film mm, snow cm, packed, soaked
    this.data = new Uint8Array(n * 4); this.d32 = new Uint32Array(this.data.buffer); this.dry = true; this.pool = 0; this.slush = 0; this.i = 0; this.acc = 0; this.wet = false; this.gain = TREAD.alone;
  }
  // ---------------------------------------------------------------- weather
  step(dt, o, karts = 1) {
    this.pool = o.pool; this.slush = o.slush; this.gain = 1 + (TREAD.alone - 1) / Math.max(1, karts); if (!(dt > 0)) return; if (SITE.done < SITE.m) shade(120); const falls = o.rain > 0 || o.snow > 0; if (this.dry && !falls && o.film === 0 && o.soak === 0 && o.snowT === 0) return; if (this.dry) { this.dry = false; this.wet = true; this.i = 0; this.acc = 0; shade(1e9); }
    this.acc += dt * SITE.m / ROUND; let k = Math.min(this.acc | 0, SITE.m); this.acc -= this.acc | 0; while (k > 0) { const n = Math.min(k, SITE.m - this.i); this.some(this.i, this.i + n, ROUND, o); this.i += n; k -= n; if (this.i >= SITE.m) { this.i = 0; this.outside(o); if (!this.wet && !falls) { this.dry = true; this.clear(); return; } this.wet = false; } }
  }
  clear() { this.F.fill(0); this.S.fill(0); this.P.fill(0); this.K.fill(0); this.d32.fill(0); }
  // ground nobody drives on: the values of the weather itself
  outside(o) { const O = SITE.out, v = pack(o.film, o.snowT, 0, o.soak), D = this.d32; for (let i = 0; i < O.length; i += 2) D.fill(v, O[i], O[i + 1]); }
  // squares a .. b of the list, dt seconds: the same rules as in weather.js, plus shade of the walls, water that runs back, and low places that drain slowly
  some(a, b, dt, o) {
    const { act, nb, far } = SITE, F = this.F, S = this.S, P = this.P, K = this.K, D = this.d32, rain = o.rain, dry = 1 + 6 * rain, warm = drying(0, o.gust, o.temp) / dry, hot = drying(1, o.gust, o.temp) / dry - warm, cold = clamp((5 - o.temp) / 2.5, 0, 1), stay = sst((o.chill - .35) / .5), fall = o.snow * cold * stay * SNOW.fall * SNOW.track, thaw = o.snow * (1 - stay * cold) * .8;
    const sun = o.sun, m0 = melting(0, o.temp, rain), m1 = melting(1, o.temp, rain) - m0, q = ((o.az / 360 * DIRS) % DIRS + DIRS) % DIRS, k0 = Math.floor(q) % DIRS, k1 = (k0 + 1) % DIRS, kf = q - Math.floor(q), tan = o.el > .3 ? Math.tan(o.el * Math.PI / 180) / WALL / 20 : 0, LK = lowK(), fill = dt * WATER.fill, run = fill * WATER.a, flow = dt * TREAD.flow, w0 = rain + thaw, soak0 = w0 > .03 ? dt * Math.sqrt(w0 / .6) / 60 : 0, light = dt / .0012 / 110; let any = false;
    for (let e = a; e < b; e++) {
      const c = act[e]; let f = F[c], s = S[c], k = K[c]; if (f === 0 && s === 0 && k === 0 && w0 === 0 && fall === 0) { if (D[c] !== 0) D[c] = 0; continue; }
      let ev = warm, E = 0; if (sun > 0) { const d = far[e * DIRS + k0] * (1 - kf) + far[e * DIRS + k1] * kf; E = sun; if (d < 250) { const x = d * tan - .75; E = x <= 0 ? 0 : x >= 1 ? sun : sun * x * x * (3 - 2 * x); } ev += hot * E; }
      const B = nb[e], fm = (B === 15 ? F[c - 1] + F[c + 1] + F[c - GW] + F[c + GW] : (B & 1 ? F[c - 1] : f) + (B & 2 ? F[c + 1] : f) + (B & 4 ? F[c - GW] : f) + (B & 8 ? F[c + GW] : f)) * .25; let water = w0, up = soak0, p = 0;
      // snow
      if (s > 0 || fall > 0) { p = P[c]; const m = (m0 + m1 * E) * .8 * dt, add = dt * fall * (1 - s * s / 10.9), z = s + add, gone = m < z ? m : z; if (s > 0) { water += gone / dt / .024 * SNOW.water; if (water > .03) up = dt * Math.sqrt(water / .6) / 60; } if (z - gone > 0) { p *= s / z; s = z - gone; if (s > SNOW.maxT) s = SNOW.maxT; } else s = p = 0; S[c] = s; P[c] = p; }
      // water
      const y = fm * fm * 25; let g = f + fill * water - run * f * f * LK[c] + flow * (y < 1 ? y : 1) * (fm - f); if (s <= .05 || water > 0) g -= dt * ev * (g > .02 ? 1 : g * 50); f = g < 1e-4 && water <= 0 ? 0 : g < 0 ? 0 : g > .5 ? .5 : g; F[c] = f;
      if (up > 0) { k += up; if (k > 1) k = 1; K[c] = k; } else if (k > 0 && f <= .02 && s === 0) { k -= ev * light; if (k < 0) k = 0; K[c] = k; }
      D[c] = (Math.sqrt(f * 2) * 255 + .5 | 0) | (s > 0 ? (s >= 4 ? 255 : s * 63.75 + .999 | 0) << 8 | (p * 255 + .5 | 0) << 16 : 0) | (k * 255 + .5 | 0) << 24; if (f > 0 || s > 0 || k > 0) any = true;
    } if (any) this.wet = true;
  }
  // ---------------------------------------------------------------- wheels
  roll(x, y, h, v, dt) {
    if (this.dry) return; const c = Math.cos(h), s = Math.sin(h), av = v < 0 ? -v : v, d = av * dt; if (d < 1e-4) return; const n = d > .5 ? Math.min(8, Math.ceil(d / .5)) : 1, a = this.gain * (d / n / CELL);
    for (let q = 0; q < n; q++) { const b = -d * q / n; for (let w = 0; w < 4; w++) { const X = OFF[w][0] + b, Y = OFF[w][1]; this.pass(x + X * c - Y * s, y + X * s + Y * c, a, av); } }
  }
  // one wheel through the squares around (x, y); a = 1: half a metre rolled by one of twelve karts
  pass(x, y, a, v) {
    const p = (x - X0) / CELL - .5, q = (y - Y0) / CELL - .5, i = Math.floor(p), j = Math.floor(q); if (i < 1 || j < 1 || i > GW - 3 || j > GH - 3) return; const u = p - i, z = q - j, r = v / (v + 3), F = this.F, S = this.S, P = this.P, K = this.K, on = SITE.inside, T = TREAD; let c = j * GW + i;
    for (let k = 0; k < 4; k++) {
      const e = c + (k & 1) + (k & 2 ? GW : 0); if (!on[e]) continue; const w = (k & 1 ? u : 1 - u) * (k & 2 ? z : 1 - z) * a, f = F[e];
      if (f > 0) F[e] = f * (1 - Math.min(.9, T.water * r * w)); if (f < .03 && K[e] > 0 && S[e] === 0) K[e] = Math.max(0, K[e] - T.soak * w);
      const s = S[e]; if (s > 0) { const b = Math.min(1, w), g = T.press * b, m = this.slush; let t = s * (1 - g * (T.squeeze * (1 - P[e]) + T.wear) - .05 * m * b * r); P[e] += (1 - P[e]) * g; if (t < .05) t = Math.max(0, t - .004 * w); if (t <= 0) { F[e] = Math.min(.5, F[e] + .02); P[e] = 0; } S[e] = t; }
    }
  }
  wheel(x, y, o) {
    if (this.dry && this.pool === 0) { o.film = o.pool = o.snow = o.packed = o.soak = o.slush = 0; return o; } const p = (x - X0) / CELL - .5, q = (y - Y0) / CELL - .5, i = Math.floor(p), j = Math.floor(q); if (i < 0 || j < 0 || i > GW - 2 || j > GH - 2) { o.film = o.pool = o.snow = o.packed = o.soak = o.slush = 0; return o; }
    const u = p - i, v = q - j, a = (1 - u) * (1 - v), b = u * (1 - v), c = (1 - u) * v, d = u * v, e = j * GW + i, F = this.F, S = this.S, P = this.P, K = this.K, s = S[e] * a + S[e + 1] * b + S[e + GW] * c + S[e + GW + 1] * d;
    o.film = F[e] * a + F[e + 1] * b + F[e + GW] * c + F[e + GW + 1] * d; o.soak = K[e] * a + K[e + 1] * b + K[e + GW] * c + K[e + GW + 1] * d; o.snow = s; o.packed = s > 0 ? P[e] * a + P[e + 1] * b + P[e + GW] * c + P[e + GW + 1] * d : 0; o.slush = s > 0 ? this.slush : 0; const h = this.pool > 0 ? depthAt(x, y, this.pool) / 6 : 0; o.pool = h > 1 ? 1 : h; return o;
  }
  // how much of the dry grip a kart has there now: mean of its left and right wheels, with water, puddle, snow and the rubber of the racing line, by the same rule as the tyres in physics4.js. Exactly 1 on a dry track
  grip(s, e = 0) {
    if (this.dry && !(this.pool > 0)) return 1; const q = (s / L - Math.floor(s / L)) * N, i = Math.floor(q) % N, j = (i + 1) % N, u = q - Math.floor(q), dx = plan.x[j] - plan.x[i], dy = plan.y[j] - plan.y[i], l = Math.sqrt(dx * dx + dy * dy), x = plan.x[i] + dx * u, y = plan.y[i] + dy * u, a = e + .5, b = e - .5;
    this.wheel(x - dy / l * a, y + dx / l * a, UO); const h = holdOf(UO, a < 0 ? -a : a); this.wheel(x - dy / l * b, y + dx / l * b, UO); return .5 * (h + holdOf(UO, b < 0 ? -b : b));
  }
  // ---------------------------------------------------------------- a state without history: the weather of the last four minutes is known exactly, only the traffic is guessed (where the racing line lies, karts / 50 s passes)
  fill(w, t, karts = 1) {
    const { act, m, dist } = SITE, n = karts > 0 ? karts : 0, D0 = 5, o = {}, back = Math.min(240, Math.max(0, t)); this.clear(); let was = false; for (let q = 0; q <= back && !was; q += 20) { w.at(t - back + q, o); was = o.soak > 0 || o.film > 0 || o.snowT > 0 || o.rain > 0 || o.snow > 0; } w.at(t, o); if (!was && !(o.soak > 0 || o.film > 0 || o.snowT > 0 || o.rain > 0 || o.snow > 0)) { this.pool = o.pool; this.slush = o.slush; this.dry = true; return this; }
    shade(1e9); this.gain = 1 + (TREAD.alone - 1) / Math.max(1, n); this.i = 0; this.acc = 0; w.at(t - back, o); if (back === 0 || t - back === 0) w.at(t, o); this.pool = o.pool; this.slush = o.slush;
    for (let e = 0; e < m; e++) { const c = act[e]; this.F[c] = o.film; this.S[c] = o.snowT; this.K[c] = o.soak; } this.dry = false; const g = new Float32Array(m); for (let e = 0; e < m; e++) { const d = dist[act[e]], a = (d - .54) / .40; g[e] = d < 3 ? .5 * Math.exp(-.5 * a * a) : 0; }          // wheels per square and kart, spread over the laps
    const T = TREAD, per = 2 * n / 50 * D0 * this.gain, warmup = back < 60 ? 90 : 0; let s = t - back;
    const wear = () => { if (!n) return; for (let e = 0; e < m; e++) { if (g[e] < .004) continue; const c = act[e], w = per * g[e], f = this.F[c]; if (f > 0) this.F[c] = f * Math.exp(-T.water * .8 * w); if (f < .03 && this.K[c] > 0 && this.S[c] === 0) this.K[c] = Math.max(0, this.K[c] - T.soak * w); if (this.S[c] > 0) { const q = 1 - Math.exp(-T.press * w), z = this.S[c] * (1 - q * T.squeeze * (1 - this.P[c])) * Math.exp(-T.press * T.wear * w - .05 * this.slush * w * .8); this.P[c] += (1 - this.P[c]) * q; this.S[c] = z < .03 ? 0 : z; if (z < .03) this.P[c] = 0; } } };
    for (let q = 0; q < warmup; q += D0) { this.some(0, m, D0, o); wear(); }                                                       // locked weather: it has been like this for a while
    while (s < t - 1e-6) { const d = Math.min(D0, t - s); s += d; w.at(s, o); this.slush = o.slush; this.some(0, m, d, o); wear(); } w.at(t, o); this.pool = o.pool; this.slush = o.slush; this.wet = true;
    let any = false; for (let e = 0; e < m; e++) { const c = act[e], f = this.F[c], z = this.S[c], k = this.K[c]; if (f > 0 || z > 0 || k > 0) any = true; this.d32[c] = pack(f, z, this.P[c], k); } this.outside(o); if (!any && !(o.rain > 0 || o.snow > 0)) { this.dry = true; this.clear(); } return this;
  }
  // mean over the squares near the racing line (d m to either side) and beside it: for computer drivers, tips and tests. { film, soak, snow, packed } times two
  mean(d = .9, out = {}) { const { act, m, dist, inside } = SITE, a = [0, 0, 0, 0, 0], b = [0, 0, 0, 0, 0]; for (let e = 0; e < m; e++) { const c = act[e]; if (!inside[c]) continue; const q = dist[c] < d ? a : dist[c] > d + .6 ? b : null; if (!q) continue; q[0] += this.F[c]; q[1] += this.K[c]; q[2] += this.S[c]; q[3] += this.P[c]; q[4]++; } const f = (q) => ({ film: q[0] / q[4], soak: q[1] / q[4], snow: q[2] / q[4], packed: q[3] / q[4] }); out.line = f(a); out.beside = f(b); return out; }
}
// a square as four bytes for the picture: R film = .5 mm x r x r (root, so that the thin film has fine steps), G snow = 4 cm x g, B packed, A soaked
const pack = (f, s, p, k) => (Math.sqrt(f * 2) * 255 + .5 | 0) | (s >= 4 ? 255 : s * 63.75 + (s > 0 ? .999 : 0) | 0) << 8 | (p * 255 + .5 | 0) << 16 | (k * 255 + .5 | 0) << 24;
// how fast a square drains, 1 = like flat concrete, less in low places
let LOWK = null; const lowK = () => { if (LOWK) return LOWK; LOWK = new Float32Array(GW * GH).fill(1); for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const l = lowAt(X0 + (i + .5) * CELL, Y0 + (j + .5) * CELL); if (l > 0) LOWK[j * GW + i] = 1 - .6 * l; } return LOWK; };
export const map = () => site();
