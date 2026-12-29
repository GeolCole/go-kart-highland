// A kart spins right in front of the others: do they brake, steer round it, or pile up?   node test/race-spins.test.mjs [laps] [seeds ...]
// Nobody is beside it at that moment: a twist against a neighbour could not be avoided by anybody.
// In every race a kart with somebody close behind is turned round every 13 s (a sudden twist, as after a knock). Counted for 6 s after each spin: karts that hit it or each other, how hard, how many stand.
import { Race, makeField } from '../src/race.js';
import { appendFileSync } from 'node:fs';
const rnd = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, L = 601.2874;
export function spins(seed, laps = 2, show = false, hook = null) {      // hook(r, cur, F) is called at every picture; it may return true to stop
  const F = makeField({ count: 12, level: 'mixed', seed }), r = new Race({ karts: F, laps, seed }), R = rnd(seed * 77 + 5), out = []; let next = r.tGo + 14, cur = null, nx = 0;
  const close = (e) => { e.n = e.set.size; if (!e.round) return; out.push(e); if (show) console.log(`  seed ${seed} t ${e.t.toFixed(1)} S ${e.S.toFixed(0)} kart ${e.i} (${F[e.i].level}) v ${e.v.toFixed(1)}, behind: ${e.near} | involved ${e.n}: ${[...e.set].join(' ')} | hardest ${e.max.toFixed(1)} (first on the spinning kart ${e.first ? e.first.toFixed(1) : '-'}) | stood ${e.st} | first free after ${e.tf === null ? '>6' : e.tf.toFixed(1)} s`); };
  while (r.phase !== 'over' && r.t < 75 * laps + 200) {
    for (let i = 0; i < 16; i++) r.step(); if (hook && hook(r, cur, F)) break;
    if (cur) { if (Math.abs(r.w.ep[cur.i]) > 1) cur.round = true; for (const e of r.ev) if (e.k === 'hit' && e.v > .8) { const a = e.i, b = e.j, c = cur; if (a === c.i || b === c.i || c.set.has(a) || c.set.has(b)) { if ((a === c.i || b === c.i) && !c.first) c.first = e.v; c.set.add(a); c.set.add(b); c.max = Math.max(c.max, e.v); } } let st = 0; for (const j of cur.pack) if (r.karts[j].kart.v < 1.2) st++; cur.st = Math.max(cur.st, st); if (cur.tf === null && r.t - cur.t > 1 && r.karts[cur.i].kart.v > 4) cur.tf = r.t - cur.t; if (r.t > cur.t + 6) { close(cur); cur = null; } }
    r.ev.length = 0;
    if (!cur && r.t > next && r.phase === 'race') { const o = [...Array(12).keys()].filter(i => { const q = r.karts[i]; return !q.done && q.kart.v > 7 && Math.abs(r.w.ep[i]) < .5 && q.marshal <= 0; }).map(i => { let n = 0, d = 99, by = false; for (let j = 0; j < 12; j++) { let x = r.S[i] - r.S[j]; x -= Math.round(x / L) * L; if (j === i) continue; if (Math.abs(x) < 2.3) by = true; else if (x > 0 && x < 14) { n++; d = Math.min(d, x); } } return { i, n, d, by }; }).filter(o => o.n > 0 && o.d < 9 && !o.by); if (o.length) { const p = o[Math.floor(R() * o.length)], i = p.i, k = r.karts[i].kart, sg = Math.abs(k.z[6]) > .03 ? Math.sign(k.z[6]) : R() < .5 ? 1 : -1; k.z[5] += sg * (5 + 2.5 * R()); k.z[4] -= sg * .6; const pack = []; for (let j = 0; j < 12; j++) { let x = r.S[i] - r.S[j]; x -= Math.round(x / L) * L; if (x > -.1 && x < 22) pack.push(j); } cur = { round: false, d: p.d, t: r.t, i, v: k.v, S: r.S[i] % L, near: p.d.toFixed(1) + ' m, ' + p.n + ' within 14 m', set: new Set([i]), max: 0, first: 0, st: 0, tf: null, pack }; next = r.t + 13; } }
  }
  if (cur) close(cur); let maxStand = 0; void maxStand; return { out, done: r.phase === 'over' || r.karts.every(q => q.done), t: r.t };
}
if (process.argv[1].endsWith('race-spins.test.mjs')) {
  const laps = Number(process.argv[2] || 2), sd = process.argv.slice(3).map(Number), E = []; for (const s of sd.length ? sd : [1, 2]) { const q = spins(s, laps, process.env.SHOW === '1'); E.push(...q.out); if (!q.done) console.log(`FAIL seed ${s}: not finished`); }
  if (process.env.SPINLOG) { for (const e of E) appendFileSync(process.env.SPINLOG, JSON.stringify({ ...e, set: [...e.set], pack: e.pack.length }) + '\n'); }
  const n = E.length, h = (f) => E.filter(f).length, H = [1, 2, 3, 4, 5].map(k => h(e => e.n === k)), v = E.map(e => e.max).sort((a, b) => a - b);
  const by = (a, b) => { const q = E.filter(e => e.d >= a && e.d < b); return `${q.filter(e => e.n > 1).length} of ${q.length}`; };
  console.log(`${n} spins | karts involved: 1 (nobody hit it) ${H[0]}, two ${H[1]}, three ${H[2]}, four ${H[3]}, more ${h(e => e.n > 4)} | hardest hit: median ${n ? v[n >> 1].toFixed(1) : 0}, 90 % ${n ? v[Math.floor(n * .9)].toFixed(1) : 0}, above 4 m/s ${h(e => e.max > 4)} | more than 3 karts standing ${h(e => e.st > 3)} | touched, next kart 2.3 to 3.5 m behind: ${by(0, 3.5)}, 3.5 to 5: ${by(3.5, 5)}, 5 to 9: ${by(5, 9)}`);
}
