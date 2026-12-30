// The wheel angles that the kart really needs on the racing line: node tools/learn_steer.mjs [laps]
// For a new line, or after a change of the numbers in P4. Drives lap after lap with a small correction for place, heading and turning, moves the average correction of every metre into the
// table DSTEER in src/physics4.js, and keeps the table of the lap that stayed closest to the line. Seven laps are enough; with many more the table begins to swing.
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
const src = (f) => new URL('../src/' + f, import.meta.url), laps = +process.argv[2] || 7, code = readFileSync(src('physics4.js'), 'utf8'), put = (t) => code.replace(/const DSTEER = \[[^\]]*\]/, () => 'const DSTEER = [' + Array.from(t, Math.round) + ']');
const { L, plan, planAt, planH, wrapA } = await import(src('track.js')), n = Math.round(L); let tab = new Float64Array(n), best = null;                       // one value per metre, 0.1 mrad
for (let lap = 1; lap <= laps; lap++) {
  const file = src(`_learn${lap}.js`); writeFileSync(file, put(tab)); const P = await import(file); rmSync(file);
  const k = new P.Kart(), sum = new Float64Array(n), cnt = new Float64Array(n); k.reset(0); let sq = 0, far = 0, hits = 0, i0 = 0, i1 = 0;
  for (let i = 0; i < 960 * 300 && !i1; i++) {                      // one lap to settle, one to measure
    const v = k.z[3], s = k.loc.s, e = k.loc.e, sa = s + .03 * Math.max(v, 3), la = s + .04 * v, c = -.10 * e - .55 * wrapA(k.z[2] - planH(s)) - .045 * (k.z[5] - planAt(plan.r, s)), b = planAt(plan.brk, la);
    k.cmd.steer = P.planSteer(sa) + c; k.cmd.thr = planAt(plan.thr, la); k.cmd.brk = b < .012 ? 0 : b;
    if (k.loc.S >= L) { i0 ||= i; const j = Math.floor(sa / L * n) % n; sum[j] += c; cnt[j]++; sq += e * e; far = Math.max(far, Math.abs(e)); } if (k.loc.S >= 2 * L) i1 = i;
    k.step(); if (k.hit > .05) hits++;
  }
  if (!i1) throw Error('the kart does not get round: check the line and its speeds');
  const mean = Math.sqrt(sq / (i1 - i0)); console.log(`lap ${lap}: ${((i1 - i0) / 960).toFixed(3)} s, beside the line ${(mean * 100).toFixed(1)} cm on average, ${(far * 100).toFixed(1)} cm at most${hits ? ', touched the tyres' : ''}`);
  if (!hits && (!best || mean < best.mean)) best = { mean, tab };
  const c = Array.from(sum, (x, i) => cnt[i] ? x / cnt[i] * 1e4 : 0); tab = tab.map((x, i) => { let a = 0; for (let j = -5; j <= 5; j++) a += c[(i + 2 + j + n) % n] * (6 - Math.abs(j)); return .985 * x + .4 * a / 36; });      // smoothed, and 2 m early: the kart answers late
}
if (!best) throw Error('the kart touched the tyres in every lap: check the line and its speeds');
writeFileSync(src('physics4.js'), put(best.tab)); console.log('DSTEER written');
