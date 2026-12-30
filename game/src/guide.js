// The racing line on the road. It lies still: the driving line of the plan, or the one the driving help follows, always in the same place, wherever the kart is and wherever it points. Only its colours answer to the kart, and only to its real speed, worked out as if it drove on the line.
// Pure JS, tested in test/guide.test.mjs. near.js paints it (block LINE), world.js passes the numbers on.
//   colours   blue: full throttle from the real speed is right. Amber: from the last place where lifting is enough. Red: where it is not. Too slow for the corner: blue all the way through
//   calm      a change of colour first waits for a hand's breadth, then follows gently and never faster than T.run over the ground; while it moves its edge is soft and its bar across the road is gone. A zone grows out of its end and goes back into it
import { ACT, L } from './track.js';
import { B, M, DS, env, calibrate } from './lines.js';
import { aim } from './assist.js';

export const NZ = 4;                                // places for colour changes: at most two corners are in view, and one for "too fast now" (size of the uniform arrays in near.js)
// setting "Racing line" (cfg.show.line, and one for each of two players): everything, only where somebody has to slow down, nothing. Settings from before 0.10.3 know only true and false
export const LINES = [[true, 'Full', 'On the track. Blue: full throttle. Amber: foot off. Red: brake.'], ['brake', 'Braking only', 'Only where you have to slow down. Amber: foot off. Red: brake.'], [false, 'Off', 'Nothing is painted on the track.']];
const lineOf = (v) => v === 'brake' ? 1 : v ? 0 : 2; export const lineRow = (v) => LINES[lineOf(v)], lineStep = (v, n = 1) => LINES[(lineOf(v) + (n < 0 ? 2 : 1)) % 3][0], lineNews = (v) => `Racing line: ${lineRow(v)[1].toLowerCase()}`;
export const NEAR = 1.2, FAR = 48;                  // the line fades in from here and has gone here: metres along the road ahead of the kart's middle
const NV = 80, NONE = -50, clamp = (x, a, b) => x < a ? a : x > b ? b : x, sst = (x, a, b) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); }, mod = (x) => { x %= L; return x < 0 ? x + L : x; };
const T = { ease: .16, run: 24, gap: .4, rest: .22, side: .15 };      // easing of a colour change (s), its fastest speed over the ground (m/s), what it does not answer to (m), how soon it has its bar again (s), change to the line of the driving help and back (s)

// ================================================================ what the plan driver really drives with physics4, difference to plan.v (cm/s) at every second node: the reference for the zones (tmp/guide/bake.mjs)
const DEV = [8,10,10,10,10,9,9,8,7,6,6,5,4,4,3,3,2,2,1,1,1,0,0,-1,-2,-4,-6,-7,-7,-5,-3,0,3,3,2,2,1,1,2,3,5,6,7,7,6,6,7,6,5,7,8,9,8,6,3,1,-1,-1,2,5,6,7,6,1,-4,-10,-13,-14,-11,-6,-3,-1,-1,-2,-3,-3,-3,-2,1,5,7,8,8,8,8,7,6,5,2,2,3,3,3,2,-1,-4,-5,-5,-4,-2,-1,0,3,4,2,-1,-2,0,1,4,8,0,-1,-3,-9,-14,-13,-8,-4,-1,-1,-2,-2,-3,-2,-2,-2,-2,-3,-3,-3,-3,-1,2,6,7,8,8,7,4,0,1,3,3,3,3,2,-1,-5,-12,-14,-14,-10,-6,-3,-3,-3,-4,-4,-4,-4,-4,-4,-4,-3,0,4,6,8,8,8,8,8,7,7,6,4,2,-1,-1,1,4,8,-2,-2,-3,-5,-10,-15,-20,-20,-16,-11,-8,-7,-7,-7,-7,-5,-3,-3,-2,-2,-1,-1,-3,-1,0,2,2,3,2,2,2,2,2,2,3,5,8,10,10,10,10,9,9,8,7,6,5,5,4,4,3,2,1,0,0,1,1,1,1,0,-1,-3,-4,-3,-2,-2,-2,-1,0,1,1,1,1,1,1,1,1,0,0,0,0,0,-1,-2,-4,-3,-2,-3,-5,-7,-7,-5,-3,-2,2,1,4,6,7,7,7,3,0,-1,0,2,3,3,3,3,3,3,2,2,2,2,4,7];
const FLAT = (s) => .15 + .28 * sst(s, 59, 68);      // turn 1 with the foot down is as fast as with any lift that is only on and off (test/turn1.test.mjs): so much faster than the plan (m/s) the kart is there, .28 at the most, and .15 on top. In the wet the zone comes back by itself
let Q = null; function base() {
  if (Q) return Q; const E = env(); if (B.gain.every(g => g === 1)) calibrate(); const vr = new Float64Array(M), ks = new Float64Array(M), co = new Float64Array(M), n = DEV.length;
  for (let i = 0; i < M; i++) { const a = DEV[i >> 1], b = DEV[((i >> 1) + 1) % n]; vr[i] = B.v[i] + (i & 1 ? (a + b) / 2 : a) / 100; ks[i] = Math.abs(.25 * B.k[(i + M - 1) % M] + .5 * B.k[i] + .25 * B.k[(i + 1) % M]); }
  // in the flat parts the plan driver does what the tables say to within a little: this little is added, so that somebody who drives like him stays on his speeds
  const inz = (s) => ACT.some(a => s > a.lift - 1 && s < a.full + 1); for (let i = 0; i < M; i++) { const j = (i + 1) % M; if (!inz(i * DS)) co[i] = clamp((vr[j] ** 2 - vr[i] ** 2) / (2 * DS) - E.acc(vr[i], vr[i] ** 2 * ks[i], 0), -.6, .6); }
  Q = { E, vr, ks, co, Z: null }; Q.Z = ACT.map(a => {
    const v = at(vr, a.lift), i = Math.round(a.lift / DS) % M, ay = v * v * ks[i], z = { lift: a.lift, full: a.full, on: a.on === undefined ? -1 : a.on, off: a.off === undefined ? -1 : a.off, vl: v, vf: at(vr, a.full), aL: Math.max(.6, -E.acc(v, ay, 1)), aF: E.acc(v, ay, 0) + co[(i + M - 2) % M], vb: null, ac: 0 };
    if (z.on > 0) { const w = at(vr, z.off), k = ks[Math.round((z.on + z.off) / 2 / DS) % M]; z.ac = Math.max(.6, -E.acc(w, w * w * k, 1)); z.vb = (s) => Math.sqrt(w * w + 2 * z.ac * Math.max(0, z.off - s)); }      // so fast that lifting alone is enough until the end of the braking
    return z;
  }); Q.Z1 = Q.Z.map((z, i) => ACT[i].kind === 'half' ? { ...z, vl: z.vl + FLAT(z.lift), vf: z.vf + FLAT(z.full), up: true } : z); return Q;
}
const at = (A, s) => { const q = mod(s) / DS, i = Math.min(M - 1, Math.floor(q)), u = q - i; return A[i] + (A[i + 1 < M ? i + 1 : 0] - A[i]) * u; };

// ================================================================ the line of the driving help keeps away from the tyres, up to 0.28 m beside the line of the plan, the same at every level. near.js writes this distance into the road itself
let SIDE = null; export function side(s) {
  if (!SIDE) { const o = (i) => aim(((i + M) % M) * DS, 0, .3)[0]; SIDE = Float64Array.from({ length: M }, (_, i) => .25 * o(i - 1) + .5 * o(i) + .25 * o(i + 1)); } const q = mod(s) / DS, i = Math.min(M - 1, Math.floor(q)), t = q - i, w = 1 - t, a = (j) => SIDE[(i + j + M) % M], c = (j) => a(j) - (a(j - 1) - 2 * a(j) + a(j + 1)) / 6; return (c(-1) * w * w * w + c(0) * (3 * t * t * t - 6 * t * t + 4) + c(1) * (3 * w * w * w - 6 * w * w + 4) + c(2) * t * t * t) / 6;      // smooth to the second derivative
}

// ================================================================ one kart
const V = new Float64Array(NV), soft = (d) => { const a = d < 0 ? .2 : .4, x = Math.abs(d); return x <= a ? 0 : d - Math.sign(d) * a * (1 - sst(x, a, a + 1.2)); };      // colour changes within a hand's breadth of the plan stay where the plan has them: calm, and the same picture as ever for everybody who drives well
// one colour change on the ground: a = where it is painted, b = where it wants to go, w = how still it lies (1 = at rest). to = where the calculation puts it, end = where its zone is gone, nose = where the line begins to be seen: what lies behind that starts from there. 0 and end are met exactly, everywhere else it does not answer to less than T.gap
const mark = () => ({ a: 0, b: 0, w: 1 }), put = (m, to) => { m.a = m.b = to; m.w = 1; }, move = (m, to, end, nose, dt) => {
  if (!(dt > 0)) return; const d = to - m.b; if (m.a < nose && to > m.a + .5) m.a = Math.min(nose, to); if (to === 0 || to === end) m.b = to; else if (d > T.gap) m.b = to - T.gap; else if (d < -T.gap) m.b = to + T.gap;
  const r = T.run * dt, p = clamp((m.b - m.a) * (1 - Math.exp(-dt / T.ease)), -r, r), g = 1 - sst(Math.abs(p) / dt, .4, 3); m.a = Math.abs(m.b - m.a - p) < .01 ? m.b : m.a + p; m.w += (g - m.w) * (1 - Math.exp(-dt / (g < m.w ? .05 : T.rest)));
};
export class Guide {
  constructor(o = {}) { this.grip = o.grip || null; this.act = new Float32Array(NZ * 4); this.bar = new Float32Array(NZ * 4); this.zs = ACT.map(() => ({ st: mark(), br: mark(), live: false, need: false, x: 0, on: 0, l: 0, f: 0, over: 0 })); this.hot = { is: false, t: 0, s: 0, m: mark() }; this.snap = false; this.h = 0; this.fresh(); }      // grip(s, 0): share of the dry grip on the line at a place (wet track, comes later)
  fresh() { this.on = false; this.t = this.x = this.y = NaN; this.sp = 0; this.hot.is = false; this.hot.t = 0; put(this.hot.m, 0); for (const z of this.zs) z.live = false; return this; }
  // slot j: foot off from a to f, brake from on to off (metres ahead); wa, wb = how still these two begin; pa, pb = how much of them is there
  put(j, a, f, on, off, wa, wb, pa, pb) { const A = this.act, Q = this.bar, i = j * 4; A[i] = a; A[i + 1] = f; A[i + 2] = on; A[i + 3] = off; Q[i] = wa; Q[i + 1] = wb; Q[i + 2] = pa; Q[i + 3] = pb; }
  clear() { this.act.fill(NONE); this.bar.fill(0); return 0; }
  // the colours of the plan, for nobody's speed
  plain(s) { if (this.on) this.fresh(); let j = this.clear(); s = mod(s); for (const a of ACT) { if (this.snap && a.kind === 'half') continue; const f = mod(a.full - s), l = f - (a.full - a.lift), b = a.on !== undefined; if (l > FAR + 2 || j >= NZ) continue; this.put(j++, l, f, b ? f - (a.full - a.on) : NONE, b ? f - (a.full - a.off) : NONE, 1, 1, 1, b ? 1 : 0); } return this; }

  // st = state of the kart in this picture (fields: blank() in game.js); aid = level of the steering help, 0 = none; st.snap = the throttle knows only on and off
  update(st, aid = 0) {
    this.snap = !!st.snap; const q = base(), Z = this.snap ? q.Z1 : q.Z, s = mod(st.s || 0), v = Math.max(st.v, 0), sp = Math.hypot(st.vx, st.vy); let dt = st.t - this.t;
    // put somewhere else (round arrow, restart, marshal): further away than the kart can have driven since the last picture
    const jump = !(dt >= 0 && dt < .5) || Math.hypot(st.x - this.x, st.y - this.y) > .3 + 1.6 * Math.max(sp, this.sp) * dt; if (jump) { this.fresh(); dt = 0; } this.sp = sp; this.on = true; this.t = st.t; this.x = st.x; this.y = st.y;
    const h = aid > 0 ? 1 : 0; this.h = jump || Math.abs(h - this.h) < .004 ? h : this.h + (h - this.h) * (1 - Math.exp(-dt / T.side));
    this.ahead(q, Z, s, v); this.colours(q, Z, s, v, dt, jump); return this;
  }

  // ================================================================ V = speeds with the foot down from now on, up to the end of the last corner in view, and what every corner says to them
  ahead(q, Z, s, v) {
    const { E, ks, co } = q, zs = this.zs, g0 = Math.min(M - 1, Math.floor(s / DS)), u = s - g0 * DS; let far = 0, n = 0, i0 = 0, best = 1e9; for (let i = 0; i < Z.length; i++) { const t = zs[i]; t.f = mod(Z[i].full - s); t.l = t.f - (Z[i].full - Z[i].lift); t.need = false; t.over = 0; t.see = t.l < FAR + 2; if (t.see) { n++; if (t.f > far) far = t.f; } if (t.f < best) { best = t.f; i0 = i; } }
    if (!n) return; let e2 = Math.max(v * v, .25), i = i0, z = Z[i], t = zs[i]; V[0] = V[1] = Math.sqrt(e2); for (let j = 2; j < NV; j++) {
      const g = (g0 + j - 2) % M, w = Math.sqrt(e2); let a = E.acc(w < 13.6 ? w : 13.6, Math.min(w * w * ks[g], 20), 0) + co[g] * sst(w, 8, 11); if (w > 13.35) a = Math.min(a, -.6 * (w - 13.35)); e2 = Math.max(.25, e2 + 2 * a * (j === 2 ? DS - u : DS)); V[j] = Math.sqrt(e2);
      const x = (j - 1) * DS - u; if (x >= t.f && t.see) { this.zone(q, z, t, u, v); if (t.need) { const c = z.vf + .35 * (x - t.f) / z.vf; if (c * c < e2) { e2 = c * c; V[j] = c; } } i = (i + 1) % Z.length; z = Z[i]; t = zs[i]; }      // behind a corner he has the speed of the plan at most
      if (x > far) break;
    }
  }
  vat(x, u) { const f = (x + u) / DS + 1; if (f <= 1) return V[1]; const i = Math.min(NV - 2, Math.floor(f)), a = V[i], b = V[i + 1], w = i === 1 ? clamp(x / Math.max(DS - u, 1e-6), 0, 1) : f - i; return Math.sqrt(a * a + (b * b - a * a) * w); }
  // one zone of the plan: does the foot have to come off, from where, and from where the brake (t.x, t.on: metres ahead of the kart, 0 = already now; t.over: so much too fast for lifting alone, m/s)
  zone(q, z, t, u, v) {
    const { vr } = q, r = z.lift - t.l, cap = (x) => (z.up ? at(vr, r + x) + FLAT(r + x) : at(vr, r + x)) * this.wet(r + x), find = (x0, c) => { let xa = x0, da = this.vat(x0, u) - c(x0); if (da >= 0) return x0; for (let x = Math.floor(x0 + 1); ; x += 1) { const y = Math.min(x, t.f), d = this.vat(y, u) - c(y); if (d >= 0) return xa + (y - xa) * -da / (d - da); if (y >= t.f) return NaN; xa = y; da = d; } };
    const x0 = Math.max(t.l, 0), wl = this.wet(z.lift), vl = z.vl * wl; let x; t.over = 0;
    if (t.l > 0) { const w = this.vat(t.l, u), dE = w * w - vl * vl; x = dE > 0 ? t.l - dE / (2 * (z.aL + z.aF)) : NaN; if (dE > 0) { const c = Math.sqrt(vl * vl + 2 * z.aL * t.l); t.over = v - c; } } else { t.over = v - cap(0); x = t.over >= 0 ? 0 : NaN; }
    if (x !== x) { x = find(x0, cap); if (z.vb && x0 < t.l + z.off - z.lift) { const oB = t.l + z.off - z.lift, y = find(x0, (d) => d < oB ? Math.min(cap(d), z.vb(r + d)) : cap(d)); if (y === y && (x !== x || y < x)) x = y; } }
    t.need = x === x; t.x = x; t.on = NaN; if (!t.need) return;
    if (z.vb) { const on = t.l + z.on - z.lift, off = t.l + z.off - z.lift; if (off > .2) { // from x with the foot off: where does it meet the speeds of the braking?
      const xs = Math.max(x, 0), w = x < t.l && t.l > 0 ? vl : xs > 0 ? this.vat(xs, u) : v, xw = Math.max(x < t.l ? t.l : xs, 0); const c = cap(xw), dE = w * w - c * c, y = Math.max(on, xw), c1 = cap(y); let e1 = xw > on ? w * w : c1 * c1 + Math.min(dE, 0); t.on = off; for (let d = y; d <= off + 1e-6; d += .25) { const cd = cap(d); if (e1 - 2 * z.ac * (d - y) >= cd * cd - .02) { t.on = d; break; } } } }
  }
  wet(s) { return this.grip ? Math.sqrt(this.grip(s, 0)) : 1; }

  // ================================================================ the changes of colour as they are painted. Places are kept as metres behind the marks of the plan, so they stay on the ground whatever the kart does
  colours(q, Z, s, v, dt, jump) {
    let j = this.clear() + 1, red = 0; const zs = this.zs, hot = this.hot; for (let i = 0; i < Z.length; i++) {
      const z = Z[i], c = zs[i], a = c.st, b = c.br, len = z.full - z.lift, l = z.on > 0 ? z.off - z.on : 0; if (!c.see) { c.live = false; continue; } const fresh = jump || !c.live; if (fresh) { a.a = b.a = NaN; c.live = true; }
      // foot off: a zone that would be shorter than 2 m does not begin. The beginning of a corner he is in stays where it is; when he may go on, the blue begins at his nose
      const inside = c.l + a.a < .6, need = c.need && (c.f - c.x > (a.a < len - .5 ? 1.2 : 2.2) || inside && c.x < 3.5); let to = need ? clamp(soft(c.x - c.l), -c.l, len) : len; if (need && inside && c.x < 3.5) to = a.b; if (c.need && c.over > red) red = c.over;
      if (fresh) put(a, to); else move(a, to, len, NEAR - c.l, dt); if (a.a > len) a.a = len;
      // brake
      if (l) { const w = need && c.on === c.on ? clamp(c.on - (c.l + z.on - z.lift), 0, l) : l, gone = l - w <= (b.a < l - .5 ? 1 : 1.4), past = c.l + z.on - z.lift + b.a < .3 && b.b < l - .8 && w < l - .3; const tb = past ? b.b : gone ? l : w < .3 ? 0 : w - .3 * (1 - sst(w, .3, 1.2)); if (fresh) put(b, tb); else move(b, tb, l, NEAR - c.l - z.on + z.lift, dt); if (b.a > l) b.a = l; }
      const pa = clamp((len - a.a) * .8, 0, 1), pb = l ? clamp((l - b.a) * .8, 0, 1) * pa : 0; if (pa > 0 && j < NZ) this.put(j++, c.l + a.a, c.f, pb > 0 ? c.l + z.on - z.lift + b.a : NONE, pb > 0 ? c.l + z.off - z.lift : NONE, a.w, b.w, pa, pb);
    }
    // ---- too fast here and now, lifting is not enough: red from the nose until the speed fits again
    { const want = red > (hot.is ? .08 : .28); hot.t = want === hot.is || jump ? 0 : hot.t + dt; if (want !== hot.is && (jump || hot.t > (want ? .045 : .3))) { hot.is = want; hot.t = 0; } } let xr = 0; if (hot.is) { const g0 = Math.min(M - 1, Math.floor(s / DS)), u = s - g0 * DS; let e2 = v * v; for (let i = 2; i < 34; i++) { const g = (g0 + i - 1) % M, x = (i - 1) * DS - u; e2 -= 2 * 2.3 * (i === 2 ? DS - u : DS); let c = 99; for (let m = 0; m < Z.length; m++) { const t = zs[m]; if (!t.see || !t.need) continue; if (x < t.l) c = Math.min(c, Math.sqrt(Z[m].vl ** 2 + 2 * Z[m].aL * (t.l - x))); else if (x <= t.f) c = Math.min(c, q.vr[g] + (Z[m].up ? .4 : 0)); } xr = x; if (e2 <= c * c) break; } if (xr < 2) xr = 0; }
    // its end is kept in metres ahead of the kart: what he drives comes off, so that it stays on the ground too
    const m = hot.m; let d = s - hot.s; d -= L * Math.round(d / L); hot.s = s; if (jump) put(m, xr); else { m.a = Math.max(m.a - d, 0); m.b = Math.max(m.b - d, 0); move(m, xr, 0, NEAR, dt); } if (m.a > NEAR) this.put(0, NONE, NONE, -1, m.a, 1, m.w, 0, clamp((m.a - NEAR) * .8, 0, 1));
  }
}

// ================================================================ for world.js: the uniforms of the line, and their values for this picture
// state.aid (set by help.js and split.js) says who drives this kart now. 0 = a person without steering help, 1..3 = with its level. -1 = nobody: grid, pits, way out and in, marshal, after the flag. Then nothing is painted: strength 0, reached within a fifth of a second.
// Not set at all (films, tests): strength as given, the colours of the plan, the same picture as ever. only = 1: just the amber and red parts are painted (setting "Braking only")
export const uniforms = (Vector4) => ({ uLine: { value: new Vector4(1, 0, 0, 0) }, uAct: { value: new Float32Array(NZ * 4) }, uBar: { value: new Float32Array(NZ * 4) } });
const OF = new WeakMap(); let still = null, broken = 0; const sound = (g) => { let q = g.h; for (let i = 0; i < NZ * 4; i++) q += g.act[i] + g.bar[i]; return q - q === 0; };
export function show(W, st, k, only = 0) {
  const s = st.s || 0, a = st.aid, one = a !== undefined; let g = one ? OF.get(st) : still || (still = new Guide()); if (!g) { OF.set(st, g = new Guide()); g.k = a < 0 ? 0 : 1; g.tk = st.t; }
  if (one) { const q = Math.max(clamp(st.t - g.tk || 0, 0, .1) / .2, 1 / 30), z = a < 0 ? 0 : 1; g.tk = st.t; g.k += clamp(z - g.k, -q, q); if (z) g.aid = a; k *= g.k; }      // also when the clock of the kart stands still
  g.snap = !!st.snap; if (one && k > .004 && broken < 30 && (a >= 0 || g.on)) { try { g.update(st, g.aid); if (!sound(g)) throw new Error('guide: not a number'); } catch (e) { if (!broken++) console.error(e); g.fresh(); g.plain(s); } } else g.plain(s);      // while it fades away the colours stay as they were. An error costs one picture; after thirty the colours of the plan stay
  W.uLine.value.set(k, s, only ? 1 : 0, g.h); W.uAct.value = g.act; W.uBar.value = g.bar; return g;
}
