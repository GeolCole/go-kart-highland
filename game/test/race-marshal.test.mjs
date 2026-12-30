// The marshal and a person who stands in the way of others. After 3 s with somebody waiting behind him there is a note that the marshal can be called (event 'way'), after 7 s the marshal comes by himself (event 'marshal'
// with auto: true). Never for somebody who moves, who is alone, who stands there on purpose (rests(i), online), and never outside a race. And a queue of drivers is untangled from the front.
// node test/race-marshal.test.mjs [number of the part]
import { Race, makeField } from '../src/race.js'; import { B, DS, M } from '../src/lines.js';
let bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; }, only = process.argv[2], S0 = 523, E0 = .9;      // the narrowest place of the track: a kart across the road closes it
const turn = (r, i, S, a) => { const k = r.karts[i].kart, L = 601.2874; k.place(k.z[0], k.z[1], B.th[Math.round(S / DS) % M] + a, 0); r.base[i] = Math.round((S - k.loc.S) / L) * L; };
// person at S0 (across the road or along it), n drivers come from behind
function scene(n, o = {}) {
  const hand = (k) => { k.cmd.thr = 0; k.cmd.steer = 0; k.cmd.brk = 1; if (o.creep) { k.cmd.brk = 0; if (r.w.u[0] < .55) k.cmd.thr = .35; else k.cmd.brk = .1; k.cmd.steer = Math.max(-.3, Math.min(.3, -.5 * r.w.ep[0] - .2 * (r.w.e[0] - E0))); } };
  const r = new Race({ karts: makeField({ people: o.driver ? [] : [{ kind: 'human', name: 'P', weight: 80, drive: hand }], count: n + 1, level: 'club', seed: o.seed || 3 }), laps: 3, seed: o.seed || 3, ...(o.mode ? { mode: o.mode } : {}) }); if (o.rests) r.rests = (i) => i === 0;
  while (!(r.t > (r.tGo || 0) + 5.2 && r.w.go)) { r.frame(1 / 60); if (r.t > 40) break; } const N = r.n; for (let i = 0; i < N; i++) r.put(i, i ? S0 - 14 - 4.5 * i : S0, i ? .4 : E0, i ? 5 : 0); if (!o.creep) turn(r, 0, S0, Math.PI / 2 * (o.side || 1)); r.ev.length = 0;
  const T0 = r.t, ev = [], past = new Array(N).fill(0); let wait = 0; while (r.t < T0 + (o.sec || 45)) { r.frame(1 / 60); const t = r.t - T0; for (const e of r.ev) if (e.k === 'way' || e.k === 'marshal') ev.push({ t, k: e.k, i: e.i, auto: !!e.auto }); r.ev.length = 0; for (let i = 0; i < N; i++) { if (!past[i] && r.S[i] > S0 + 12) past[i] = t; if (i && !wait && r.w.u[i] < .8 && r.S[i] > S0 - 6) wait = t; } if (o.until && o.until(ev, past)) break; }
  return { r, ev, past, wait, S: r.S[0] }; }
const show = (q) => q.ev.map(e => `${e.t.toFixed(1)} s ${e.k}${e.auto ? ' by himself' : ''} for ${e.i}`).join(', ') || 'nothing', mine = (q) => q.ev.filter(e => e.i === 0);

if (!only || only === '1') for (const side of [1, -1]) { // across the road, five wait
  const q = scene(5, { side, sec: 60, until: (ev, past) => past.slice(1).every(x => x > 0) }), m = mine(q), w = m.find(e => e.k === 'way'), a = m.find(e => e.k === 'marshal');
  ok(w && w.t - q.wait > 2.4 && w.t - q.wait < 5, `person across the road, nose to the ${side > 0 ? 'left' : 'right'}: first driver waits from ${q.wait.toFixed(1)} s, note at ${w ? w.t.toFixed(1) : '-'} s`);
  ok(a && a.auto && a.t - w.t > 3.5 && a.t - w.t < 6, `the marshal comes by himself at ${a ? a.t.toFixed(1) : '-'} s`); ok(q.S < S0 + .6, `he gains no distance (${(q.S - S0).toFixed(2)} m)`);
  ok(q.past.slice(1).every(x => x > 0), `everybody is past after ${Math.max(...q.past.slice(1)).toFixed(1)} s (${show(q)})`); }
if (!only || only === '2') { const q = scene(4, { creep: true, sec: 25 }); ok(!mine(q).length && q.S > S0 + 6, `a person who rolls slowly (${((q.S - S0) / 25).toFixed(2)} m/s) is left alone: ${show(q)}`); }
if (!only || only === '3') { const q = scene(4, { rests: true, sec: 25 }); ok(!mine(q).length, `online, standing on purpose: ${show(q)}`); }
if (!only || only === '4') { const q = scene(0, { sec: 25 }); ok(!q.ev.length, `alone on the track: ${show(q)}`); }
if (!only || only === '5') { const q = scene(4, { mode: 'practice', sec: 25 }); ok(!mine(q).length, `practice: ${show(q)}`); }
if (!only || only === '6') for (const seed of [3, 4, 5]) { // a driver across the road and four behind him: the first one is fetched first
  const q = scene(4, { driver: true, seed, sec: 60, until: (ev, past) => past.every(x => x > 0) }), a = q.ev.find(e => e.k === 'marshal'); ok(!a || a.i === 0, `queue of drivers, seed ${seed}: ${show(q)}`); ok(q.past.every(x => x > 0), `all past after ${Math.max(...q.past).toFixed(1)} s`); }
if (!only || only === '7') for (const [S1, side] of [[512, -1], [512, 1], [150, 1], [320, -1]]) { // a person beside the good line, nose in the tyres, asks for the marshal while a driver comes at full speed: the kart is not moved in front of him
  const r = new Race({ karts: makeField({ people: [{ kind: 'human', name: 'P', weight: 60, drive: (k) => { k.cmd.thr = 0; k.cmd.steer = 0; k.cmd.brk = .3; } }], count: 2, level: 'elite', seed: 5 }), laps: 3, seed: 5 }); while (!(r.t > (r.tGo || 0) + 5.2 && r.w.go)) r.frame(1 / 60);
  const G = Math.round(S1 / DS) % M, e = side > 0 ? B.hi[G] : B.lo[G]; r.put(0, S1, e, 0); turn(r, 0, S1, .7 * side); r.put(1, S1 - 26, 0, 12); r.ev.length = 0; for (let q = 0; q < 8; q++) r.frame(1 / 60); const called = r.help(0), t0 = r.t, z = r.karts[0].kart.z, x = z[0], y = z[1]; let early = 0, x0 = 0, y0 = 0, hit = 0, done = 0, slow = 99;
  while (r.t < t0 + 12) { r.frame(1 / 60); const d = r.S[0] - r.S[1], u = r.w.u[1], step = Math.hypot(z[0] - x - x0, z[1] - y - y0); if (d > 0) slow = Math.min(slow, u); if (d > -1 && d < 2 * u && u > 3) early += step; x0 = z[0] - x; y0 = z[1] - y; for (const q of r.ev) if (q.k === 'hit') hit = Math.max(hit, q.v); r.ev.length = 0; if (r.karts[0].marshal <= 0) { done = r.t - t0; break; } }
  ok(called && early < .05 && hit < .5 && done > 2 && done < 7.5, `marshal called at ${S1} m, ${side > 0 ? 'left' : 'right'} edge, a driver comes at 12 m/s: kart moved ${early.toFixed(2)} m while he comes${slow < 2.5 ? ' (he stopped behind it)' : ''}, hit ${hit.toFixed(1)} m/s, ready after ${done.toFixed(1)} s`); }
console.log(bad ? `${bad} FAILED` : 'all good'); process.exit(bad ? 1 : 0);
