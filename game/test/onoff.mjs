// How much does a throttle cost that knows only on and off? The plan driver with the reference lap's throttle, rounded to 0 or 1, against the reference lap; bogging down; pulling away.   node test/onoff.mjs
import { Kart, DT } from '../src/phys.js'; import { PlanDriver } from '../src/auto.js'; import { L, LAP, plan, planAt, planT, ACT } from '../src/track.js';
export function laps(thr, n = 3, o = {}) {
  const k = new Kart(), P = new PlanDriver({ thr, ...o }); let t = 0, base = -1, t0 = 0, hits = 0, last = -9, emax = 0, lifts = 0, off = 0, was = 1; const T = [], at = []; k.reset(L - 28, -1);
  while (T.length < n && t < 60 * (n + 1)) { P.drive(k); const c = k.cmd.thr; if (c < .5 && was >= .5) lifts++; was = c; off += (1 - c) * DT; const s0 = k.loc.S; k.step(); t += DT; const l0 = Math.floor(s0 / L), l1 = Math.floor(k.loc.S / L); if (l1 > l0 && l1 > base) { if (base >= 0 || t > 20) T.push(t - t0); t0 = t; base = l1; } if (k.hitN > .3) { if (t - last > .3) { hits++; at.push(`${k.loc.s.toFixed(0)}m ${k.hitN.toFixed(1)}`); } last = t; } emax = Math.max(emax, Math.abs(k.loc.e)); k.frame(); }
  return { T, hits, at, emax, lifts: lifts / Math.max(1, T.length), off: off / Math.max(1, T.length) };
}
const f = (r) => `${r.T.map(x => x.toFixed(3)).join(' ')} | off the line up to ${r.emax.toFixed(2)} m, touches ${r.hits} ${r.at.slice(0, 4).join(', ')}, off the throttle ${r.off.toFixed(2)} s a lap`;
if (process.argv[1].endsWith('onoff.mjs')) {
  const la = (s, k) => planAt(plan.thr, s + .04 * k.z[3]), T1 = ACT[0]; console.log('reference throttle     ', f(laps(null))); for (const q of [.3, .5, .7]) console.log(`rounded at ${q}         `, f(laps((s, k) => la(s, k) > q ? 1 : 0)));
  // turn 1: a full lift from a to b instead of the half one
  for (const [a, b] of [[60, 64], [60.5, 64.5], [61, 65], [61.5, 65.5], [61, 64], [62, 65], [62, 66], [60, 65], [59, 63], [58.4, 65.7], [63, 63]]) console.log(`turn 1 off ${a} to ${b}`.padEnd(23), f(laps((s, k) => { const x = s + .04 * k.z[3]; return x > T1.lift - 2 && x < T1.full + 2 ? x > a && x < b ? 0 : 1 : la(s, k) > .5 ? 1 : 0; })));
}
