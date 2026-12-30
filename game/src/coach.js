// Lap review: where the time went and why. Compares speed, pedals and position with the reference lap. Pure JS (tested in node).
import { plan, planAt, planT, ACT, COR, L, LAP, WL, WR, wallGap, centre, N } from './track.js';

export const F = { t: 0, s: 1, x: 2, y: 3, h: 4, v: 5, thr: 6, brk: 7, steer: 8, e: 9, sf: 10, sr: 11, hit: 12, n: 13, con: 14, c: 15 }, STRIDE = 16;
// sections end where the plan is flat again; carry = seconds lost further on per m/s missing at the end of the section (from the physics, build/carry.mjs)
export const SEC = [
  { id: 'T1', name: 'Turn 1', a: 0, b: 98, mark: 0, cor: [1], carry: .068 }, { id: 'T2', name: 'Turn 2', a: 98, b: 156, mark: 1, cor: [2], carry: .084 }, { id: 'T3-4', name: 'Turns 3 and 4', a: 156, b: 204, mark: -1, cor: [3, 4], carry: .10 }, { id: 'T5-6', name: 'Turn 6', a: 204, b: 258, mark: 2, cor: [6], carry: .108 },
  { id: 'T7', name: 'Turn 7', a: 258, b: 336, mark: 3, cor: [7], carry: .075 }, { id: 'T8', name: 'Turn 8', a: 336, b: 389, mark: 4, cor: [8], carry: .14 }, { id: 'T9-10', name: 'Turns 9 and 10', a: 389, b: 440, mark: -1, cor: [9, 10], carry: .08 }, { id: 'T11-15', name: 'Turns 11 to 15', a: 440, b: 545, mark: -1, cor: [11, 12, 13, 14, 15], carry: .092 }, { id: 'T17', name: 'Turn 17', a: 545, b: L, mark: 5, cor: [16, 17], carry: .085 },
];
const m1 = (x) => Math.round(Math.abs(x));
export class LapRec {
  constructor(max = 14400) { this.d = new Float32Array(max * STRIDE); this.n = 0; this.max = max; } clear() { this.n = 0; }
  push(t, s, k, hit) { if (this.n >= this.max) return; const o = this.n++ * STRIDE, d = this.d, z = k.z; d[o] = t; d[o + 1] = s; d[o + 2] = z[0]; d[o + 3] = z[1]; d[o + 4] = z[2]; d[o + 5] = z[3]; d[o + 6] = z[7]; d[o + 7] = z[8]; d[o + 8] = z[6]; d[o + 9] = k.loc.e; d[o + 10] = k.slipF; d[o + 11] = k.slipR; d[o + 12] = hit; d[o + 13] = k.loc.n; d[o + 14] = k.contact ? k.contactSide : 0; d[o + 15] = k.loc.c; }
  get(i, f) { return this.d[i * STRIDE + f]; }
  idx(s) { let a = 0, b = this.n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (this.d[m * STRIDE + 1] <= s) a = m; else b = m; } return a; }                  // last sample before s
  at(f, s) { const i = this.idx(s), j = Math.min(this.n - 1, i + 1), s0 = this.get(i, 1), s1 = this.get(j, 1), u = s1 > s0 ? Math.max(0, Math.min(1, (s - s0) / (s1 - s0))) : 0; return this.get(i, f) + (this.get(j, f) - this.get(i, f)) * u; }
  timeAt(s) { return this.at(0, s); }
  get F() { return F; }
  copy() { const r = new LapRec(1); r.d = this.d.slice(0, this.n * STRIDE); r.n = this.n; r.max = this.n; return r; }
}
const cross = (f, a, b, lim, dir) => { for (let s = a; s < b; s += .25) { const p = f(s), q = f(s + .25); if (dir < 0 ? p >= lim && q < lim : p < lim && q >= lim) return s + .25 * Math.min(1, Math.abs(lim - p) / Math.max(1e-6, Math.abs(q - p))); } return null; };

// snap: a throttle that knows only on and off. Turn 1 is then a part with the foot down like turns 3 and 4
export function review(R, T, snap = false) {
  const out = { total: T, plan: LAP, sec: [], top: [], hits: 0, slides: 0 }; if (R.n < 100) return out; const thr = (s) => R.at(F.thr, s), v = (s) => R.at(F.v, s); let carryIn = 0;
  for (const S of SEC) {
    const a = S.a, b = Math.min(S.b, L - .01), raw = (S.b >= L ? T : R.timeAt(b)) - (a <= 0 ? 0 : R.timeAt(a)) - ((S.b >= L ? LAP : planT(b)) - (a <= 0 ? 0 : planT(a))), dv = v(b) - planAt(plan.v, b), carry = dv < 0 ? Math.min(1.5, S.carry * (.55 * -dv + .45 * dv * dv)) : Math.max(-.2, -.55 * S.carry * dv), loss = raw + carry - carryIn; carryIn = carry; const q = { id: S.id, name: S.name, loss, raw, why: '', causes: [] };
    analyse(R, S, q, a, b, thr, snap); out.sec.push(q); if (q.hit > 1) out.hits++; if (q.slideR > .25) out.slides++;
  }
  out.top = out.sec.filter(q => q.loss > .035).sort((x, y) => y.loss - x.loss).slice(0, 3); out.sum = out.sec.reduce((x, q) => x + q.loss, 0);
  const late = out.sec.filter(q => q.late > .18); if (late.length > 2) out.tip = `Press the throttle at the apex. You were ${(late.reduce((x, q) => x + q.late, 0) / late.length).toFixed(1)} s late in ${late.length} corners. Waiting costs up to 0.8 s a lap.`; return out;
}
function analyse(R, S, q, a, b, thr, snap) {
  const C = q.causes, i0 = R.idx(a), i1 = R.idx(b); let hit = 0, hitS = 0, sf = 0, sr = 0, wide = 0, brkMax = 0, brkI = 0, vmin = 99, vs = 0, miss = 0, rub = 0, slow = 0; const ref = S.mark >= 0 && !(snap && ACT[S.mark].kind === 'half') ? ACT[S.mark] : null; let pm = 99; for (let s = a; s < b; s += .5) pm = Math.min(pm, planAt(plan.v, s));
  for (let i = i0; i < i1; i++) { const dt = R.get(i + 1, 0) - R.get(i, 0), w = R.get(i, F.v), h = R.get(i, F.hit), s = R.get(i, 1); if (h > hit) { hit = h; hitS = s; } if (R.get(i, F.con)) rub += dt; if (R.get(i, F.sf) > 1.18 && w > 6) sf += dt; if (R.get(i, F.sr) > 1.12 && w > 6) sr += dt; const br = R.get(i, F.brk); if (br > brkMax) brkMax = br; brkI += br * dt; miss += (1 - R.get(i, F.thr)) * dt; if (w < vmin) { vmin = w; vs = s; } if (w < 1.5) slow += dt; const e = R.get(i, F.e); if (Math.abs(e) > Math.abs(wide)) wide = e; }
  Object.assign(q, { hit, slideF: sf, slideR: sr, vmin: vmin * 3.6, planVmin: pm * 3.6, brkMax, brkI, miss, wide }); void vs; const add = (cost, text) => C.push({ cost, text });
  if (slow > .4) add(3, 'came to a stop');
  if (hit > .7) add(.05 + .09 * hit, hit < 2 ? 'brushed the tyres' : `hit the tyres at ${Math.round(hit * 3.6)} km/h`); else if (rub > .15) add(.1 + .4 * rub, `rubbed along the tyres for ${rub.toFixed(1)} s`);
  if (sr > .22) add(.1 + .5 * sr, `the back slid for ${sr.toFixed(1)} s`);
  // gap to the inside tyres at each apex of the section
  let g = null; for (const n of S.cor) { const c = COR[n - 1]; if (c.clear > .5) continue; const W = c.side === 'L' ? WL : WR; let best = 9; for (let s = c.s_apex - 9; s <= c.s_apex + 9; s += .5) { if (s < 0 || s >= L) continue; const j = R.idx(s), d = wallGap(R.get(j, 2), R.get(j, 3), Math.round(R.get(j, F.c)), W) - .685; if (d < best) best = d; } const big = [2, 6, 7, 8, 17].includes(n), x = best - c.clear; if (x > .12) { const cost = x * (big ? .28 : .13); if (!g || cost > g.cost) g = { cost, gap: best, n }; } } if (g) { q.gap = g.gap; add(g.cost, `${Math.max(5, Math.round(g.gap * 20) * 5)} cm from the inside tyres${S.cor.length > 1 && S.id !== 'T17' ? ` in turn ${g.n}` : ''}`); }
  if (ref) {
    const half = ref.kind === 'half', lim = half ? .8 : .55, p = (s) => planAt(plan.thr, s), pl = cross(p, ref.lift - 6, ref.full, lim, -1), po = cross(p, ref.lift + 4, ref.full + 4, lim, 1); let l = null, from = ref.lift - 26; l = cross(thr, Math.max(a, from), ref.full + 6, lim, -1); let on = l === null ? null : cross(thr, l + .5, Math.min(b - 1, ref.full + 24), lim, 1);
    q.lift = l; q.on = on; const extra = miss - ref.miss;
    if (half) { if (extra > .22) add(.05 + .16 * extra, l !== null && pl - l > 5 ? `lifted ${m1(pl - l)} m early and too long` : 'lifted for too long: a third of a second off the throttle is enough'); else if (l === null || miss < .1) { if (Math.abs(wide) > .8) add(.12, `stayed flat and ran ${Math.abs(wide).toFixed(1)} m wide`); } else if (l - pl > 3) add(.02 + .01 * (l - pl), `lifted ${m1(l - pl)} m late`); }
    else if (l === null) add(.3, `did not lift${Math.abs(wide) > .8 ? `, ran ${Math.abs(wide).toFixed(1)} m wide` : ''}`);
    else {
      const d = l - pl; if (d < -2) add(.006 * -d + .0011 * d * d, `lifted ${m1(d)} m early`); if (d > 1.5) add(.02 + .013 * d * d, `lifted ${m1(d)} m late${Math.abs(wide) > .8 ? ` and ran ${Math.abs(wide).toFixed(1)} m wide` : ''}`);
      if (on !== null) { const o = on - po, sec = Math.abs(o) / Math.max(4, planAt(plan.v, po)); if (o > 2) q.late = sec; if (o > 2) add(.17 * sec + .004 * o, `back on the throttle ${sec.toFixed(1)} s late`); if (o < -2.5 && Math.abs(wide) > .7) add(.03 * -o, `full throttle ${m1(o)} m too early, ran ${Math.abs(wide).toFixed(1)} m wide`); } else add(.12, 'back on the throttle very late');
    }
    if (ref.on !== undefined) { const pI = .055; if (brkMax > .36 && brkI > pI * 1.8) add(.5 * (brkI - pI), `braked with ${Math.round(brkMax * 100)}% instead of 20%`); else if (brkI > pI * 2.6) add(.5 * (brkI - pI), 'held the brake too long, a tap is enough'); } else if (brkI > .03) add(.6 * brkI, 'touched the brake, a lift is enough');
  } else { if (miss > .12) add(.18 * miss + .02, `off the throttle for ${miss.toFixed(1)} s, full throttle here`); if (brkI > .02) add(.6 * brkI, 'touched the brake, full throttle here'); }
  if (sf > .3) add(.04 + .22 * sf, `front tyres slid for ${sf.toFixed(1)} s: turn the wheel less`); if (Math.abs(wide) > 1.1 && hit < .7) add(.05 * Math.abs(wide), `${Math.abs(wide).toFixed(1)} m off the line`);
  C.sort((x, y) => y.cost - x.cost); const k = C[0]; if (k && k.cost > .16 * q.loss) q.why = k.text; else if (q.vmin < q.planVmin - 1.5) q.why = `slowest point ${Math.round(q.vmin)} km/h, the perfect lap has ${Math.round(q.planVmin)}`; else if (q.loss > .03 && carryless(q)) q.why = 'arrived slowly from the turn before'; else q.why = k ? k.text : 'a little slow all through';
}
function carryless(q) { return q.raw > q.loss + .03; }
// one section on its own: s0 = where the recording started, end = last metre to compare
export function section(R, i, s0 = 0, end = 1e9, snap = false) {
  const S = SEC[i], a = Math.max(S.a, s0), b = Math.min(S.b, end, L - .01), raw = R.timeAt(b) - R.timeAt(a) - (planT(b) - planT(a)), dv = R.at(F.v, b) - planAt(plan.v, b), carry = dv < 0 ? Math.min(1.5, S.carry * (.55 * -dv + .45 * dv * dv)) : Math.max(-.2, -.55 * S.carry * dv);
  const q = { id: S.id, name: S.name, loss: raw + carry, raw, t: R.timeAt(b), dv: dv * 3.6, why: '', causes: [] }; analyse(R, S, q, a, b, (s) => R.at(F.thr, s), snap); return q;
}
// one thing to know, for the loading page and the pits; the numbers come from the plan and from the physics (work/phys4)
export const TIPS = [/* the first one is for a new player: on the first loading page and in the pits until he has a lap time (ui.js) */ 'Follow the line on the track. Blue: full throttle. Amber: let go of the throttle. Red: brake.', 'Press the throttle at the apex, the innermost point of the bend. Waiting costs 0.7 to 0.8 s a lap.', 'Turn 1 needs only half a lift: half throttle for two thirds of a second. With keys or an on and off button, stay on the throttle.', 'Two brake taps in the whole lap, before turn 6 and before turn 8. 20% is enough.', 'Turns 3, 4 and 9 to 15: full throttle all the way.', 'A sliding kart is slow. Turn the wheel less and wait.'];
export const line = (q) => `${q.name}: ${q.why}, ${q.loss.toFixed(2)} s`;
export function verdict(T, best, plan0 = LAP) { return T <= plan0 + .15 ? 'As good as the perfect lap.' : T <= 49.65 ? 'Faster than an experienced driver’s best.' : T <= 50.5 ? 'A good lap.' : T <= 52 ? 'A decent lap.' : T < 60 ? 'Keep going, it gets faster.' : 'Every lap helps.'; }
export { centre, N };
