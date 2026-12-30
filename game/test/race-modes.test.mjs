// Everything around the race itself: two people in practice, valid laps, no contact, joint qualifying, swapping drivers, karts over the network, same seed = same race.
// node test/race-modes.test.mjs
import { Race, makeField } from '../src/race.js'; import { AiDriver, character, Rng } from '../src/ai.js'; import { DT } from '../src/phys.js'; import { L } from '../src/track.js';
let bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; }, only = process.argv[2];
// a "person" whose hands are a computer driver (the race treats it as a person with pedals and a stick)
const person = (name, level, seed, o = {}) => { const d = new AiDriver(character(level, new Rng(seed)), seed, o.i || 0); let n = 0; const p = { kind: 'human', name, number: 10 + seed, colour: '#fff', weight: 85, d, drive: (k) => { if (p.dead && p.race.S[p.d.i] > 6) { k.cmd.thr = 0; k.cmd.brk = .5; k.cmd.steer = 0; return; } if (n++ % 4 === 0) d.drive(k, p.race.w, 4); }, ...o }; return p; };
const run = (r, tmax, f) => { while (r.t < tmax && r.phase !== 'over') { r.frame(1 / 60); if (f) f(r); } return r; };

if (!only || only === '1') { // two people side by side, no contact
  const a = person('A', 'expert', 3, { i: 0 }), b = person('B', 'club', 5, { i: 1 }), r = new Race({ karts: [a, b], mode: 'practice', start: 'side', contact: false, seed: 4 }); a.race = b.race = r; const v0 = r.karts[0].kart.v, gap0 = Math.hypot(r.karts[0].kart.z[0] - r.karts[1].kart.z[0], r.karts[0].kart.z[1] - r.karts[1].kart.z[1]); const laps = []; let near = 9;
  run(r, 170, () => { for (const e of r.ev) if (e.k === 'lap') laps.push(e); r.ev.length = 0; near = Math.min(near, Math.hypot(r.karts[0].kart.z[0] - r.karts[1].kart.z[0], r.karts[0].kart.z[1] - r.karts[1].kart.z[1])); });
  ok(v0 > 11 && gap0 > 1.4 && gap0 < 1.75, `practice side by side: start at ${(v0 * 3.6).toFixed(0)} km/h, ${gap0.toFixed(2)} m apart`);
  ok(laps.length >= 5 && laps.every(e => e.t > 48 && e.t < 58), 'laps: ' + laps.map(e => `${'AB'[e.i]}${e.n} ${e.t.toFixed(2)}${e.bad ? ' (' + e.bad + ')' : ''}${e.best ? '*' : ''}`).join('  '));
  const l = laps[0].lap; ok(!!l && l.rec.n > 5000 && Math.abs(l.splits[0] + l.splits[1] + l.splits[2] - l.t * 1000) < 2 && Math.abs(l.rec.timeAt(L - .02) - l.t) < .05, `lap recording: ${l && l.rec.n} samples, sectors ${l && l.splits}, time at the line ${l && l.rec.timeAt(L - .02).toFixed(3)} for ${l && l.t.toFixed(3)}`);
  r.roll(1, 1, 2); ok(Math.abs(r.S[1] + 28) < .01 && r.karts[1].lap === -1, 'roll(1): starts again before the line'); const h = r.help(0, true); r.frame(1 / 60); ok(h && r.karts[0].bad === 'put back on the track' && r.karts[0].kart.v > 2, 'help(0, true): at once, the lap does not count');
}
if (!only || only === '2') { // drive through each other: contact false, against contact true
  for (const contact of [true, false]) { const a = person('A', 'elite', 3, { i: 1 }), b = person('B', 'novice', 5, { i: 0 }); const r = new Race({ karts: [b, a], mode: 'practice', start: 'line', contact, seed: 4 }); a.race = b.race = r; b.dead = true; let hits = 0, min = 9; r.w.solid = false; run(r, 4); r.put(0, r.S[1] + 25, r.w.e[1], 0); run(r, 12, () => { for (const e of r.ev) if (e.k === 'hit') hits++; r.ev.length = 0; min = Math.min(min, Math.hypot(r.karts[0].kart.z[0] - r.karts[1].kart.z[0], r.karts[0].kart.z[1] - r.karts[1].kart.z[1])); }); ok(contact ? hits > 0 : hits === 0 && min < .9, `contact ${contact}: ${hits} touches, closest ${min.toFixed(2)} m`); }
}
if (!only || only === '3') { // joint qualifying gives the grid
  const F = makeField({ count: 12, level: 'mixed', seed: 7 }), r = new Race({ karts: F, mode: 'quali', seed: 7 }); let fin = 0; run(r, 130, () => { for (const e of r.ev) if (e.k === 'finish') fin++; r.ev.length = 0; }); const R = r.results(), g = R.map(q => q.i);
  ok(r.phase === 'over' && R.every(q => q.best !== null), `qualifying: over after ${r.t.toFixed(0)} s, ${fin} of 12 with a time: ${R.map(q => q.level[0] + q.best.toFixed(1)).join(' ')}`); const r2 = new Race({ karts: F, mode: 'race', laps: 1, seed: 8, grid: g }); ok(r2.order[0] === g[0] && r2.S[g[0]] > r2.S[g[1]], 'the result is the grid of the race');
}
if (!only || only === '4') { // same seed = same race, different picture rate too
  const go = (fps, seed = 5) => { const r = new Race({ karts: makeField({ count: 12, level: 'mixed', seed }), laps: 2, seed }); while (r.t < 39.5) { r.frame(1 / fps); r.ev.length = 0; } while (r.nstep < 960 * 40) r.step(); return { n: r.nstep, x: r.karts.map(q => q.kart.z[0]).join(), S: Array.from(r.S).join() }; }; const a = go(60), b = go(60), c = go(144); ok(a.S === b.S && a.x === b.x, 'same seed: bit for bit the same race after 40 s'); ok(a.n !== c.n || a.S === c.S, `the picture rate does not matter (${a.n === c.n ? 'compared' : 'step counts differ: ' + a.n + ' ' + c.n})`);
}
if (!only || only === '5') { // a race over the network: two computers, every one runs its own kart and the computer drivers of the host; 90 ms delay, 20 messages a second, some lost
  const mk = (me) => { const F = makeField({ count: 6, level: 'club', seed: 9 }); const r = new Race({ karts: F, laps: 2, seed: 9 }); return r; }; const A = mk(0), B = mk(1); for (let i = 0; i < 6; i++) (i < 3 ? B : A).setKind(i, 'remote'); const Q = []; let t = 0, k = 0, worst = 0, sum = 0, cnt = 0, jump = 0; const px = {}; const R = new Rng(3);
  while (t < 45) { A.frame(1 / 60); B.frame(1 / 60); t += 1 / 60; if (++k % 3 === 0) for (let i = 0; i < 6; i++) if (R.u() > .05) Q.push({ t: t + .06 + .05 * R.u(), to: i < 3 ? B : A, i, m: (i < 3 ? A : B).pack(i), at: t }); for (let q = Q.length - 1; q >= 0; q--) if (Q[q].t <= t) { const m = Q[q]; Q.splice(q, 1); m.to.unpack(m.i, m.m, t - m.at); }
    if (t > 6) for (let i = 0; i < 6; i++) { const own = (i < 3 ? A : B).state(i), rem = (i < 3 ? B : A).state(i), d = Math.hypot(own.x - rem.x, own.y - rem.y); worst = Math.max(worst, d); sum += d; cnt++; const p = px[i]; if (p) { const st = Math.hypot(rem.x - p[0], rem.y - p[1]) - rem.v / 60; jump = Math.max(jump, Math.abs(st)); } px[i] = [rem.x, rem.y]; } A.ev.length = B.ev.length = 0; }
  ok(sum / cnt < .25 && worst < 1.6, `network: remote karts are shown ${(100 * sum / cnt).toFixed(0)} cm from the truth on average, at most ${(100 * worst).toFixed(0)} cm`); ok(jump < .12, `no visible jump: largest extra step in one picture ${(100 * jump).toFixed(1)} cm`); ok(JSON.stringify(A.pack(0)).length < 110, 'one message: ' + JSON.stringify(A.pack(0)).length + ' characters'); console.log('     order here / there:', A.order.join(' '), '/', B.order.join(' '));
}
if (!only || only === '6') { // a person joins and leaves
  const r = new Race({ karts: makeField({ count: 12, level: 'mixed', seed: 3 }), laps: 2, seed: 3 }); run(r, 20); const v0 = r.karts[4].kart.v; const p = person('X', 'club', 8, { i: 4 }); p.race = r; r.setKind(4, 'human', { drive: p.drive, name: 'X' }); run(r, 32); const v1 = r.karts[4].kart.v; r.setKind(4, 'ai'); run(r, 44); ok(v0 > 2 && v1 > 2 && r.karts[4].kart.v > 2, 'computer driver -> person -> computer driver while driving'); 
}
if (!only || only === '7') { // one computer driver alone, and karts that are no obstacle for each other
  for (const [n, contact] of [[1, true], [4, false]]) { const r = new Race({ karts: makeField({ count: n, level: 'club', seed: 5 }), laps: 2, seed: 5, contact }); run(r, 20); ok([...r.S].every(s => s > 60), `${n} computer driver${n > 1 ? 's' : ''}, contact ${contact}: ${[...r.S].map(s => s.toFixed(0)).join(' ')} m after 20 s`); }
}
process.exit(bad ? 1 : 0);
