// Many races, numbers only, one record per race, so that the spread can be seen and not only the mean.
// node test/race-stats.mjs --seed 0 --races 25 [--karts 12] [--level mixed|novice|club|elite|average|expert] [--human none|person|wild] [--laps 3] [--grid last|random] [--out file.json]
// --seed is the number of the block: block b holds the races b * 1000 + 1, + 2 ... so blocks never repeat a race.     Summary of many files: node test/race-sum.mjs folder [folder ...]
// person = somebody at a real controller (auto.js: 200 ms delay, trembling thumb, imperfect timing), better or worse from race to race, half of them do not dare to put the foot right down (laps from 49 to 65 s). He looks at the road and lifts for a kart right in front of him, but does not steer
//          round anybody; now and then he has his foot down before the lights are green and is held for one second, as in the game. When he stands he presses the help button.       wild = race-player.test.mjs
import { Race, makeField } from '../src/race.js'; import { DT, OUTLINE, clamp } from '../src/phys.js'; import { Rng } from '../src/ai.js'; import { Human } from '../src/auto.js'; import { Input } from '../src/input.js';
import { makePad } from './fakepad.js'; import { Wild, through } from './race-player.test.mjs'; import { writeFileSync } from 'node:fs';
const L = 601.2874, LV = ['novice', 'average', 'club', 'expert', 'elite'];

export class Person {
  constructor(seed, o = {}) {      // o.react = foot down exactly so many seconds after green, never too early (test/race-start.mjs)
    const R = this.R = new Rng(seed * 131 + 17), q = this.q = R.u(), p = 1 - q; this.h = new Human({ seed: 1 + Math.floor(R.u() * 1e9), delay: .2 + .08 * p, tremor: .015 + .02 * p, timing: .5 + 1.1 * p, early: .8 + 3.2 * p, line: .06 + .2 * p });
    this.pad = makePad('xboxChrome'); const nav = { platform: 'Win32', getGamepads: () => [this.pad] }; this.inp = new Input({ getGamepads: nav.getGamepads, navigator: nav, settings: {} }); this.pad.set({ lt: 0, rt: 0 }); this.inp.poll(0, 1 / 60);
    this.cap = Math.min(1, .74 + .5 * q); this.react = .2 + .12 * R.u() + (.05 + .3 * p) * R.u(); this.early = R.u() < .3; this.fix = o.react > 0; if (this.fix) { this.react = o.react; this.early = false; } this.late = 0; this.stuck = 0; this.helps = 0; this.wait = 1.2 + 2.5 * R.u(); this.seen = []; this.n = 0;
  }
  // one picture: what he sees (a fifth of a second old), what he does with thumb and fingers
  tick(r) {
    const k = r.karts[0].kart, dt = 1 / 60, t = r.t - r.tGo; let d = 99, dv = 0; for (let j = 1; j < r.n; j++) { let x = r.S[j] - r.S[0]; x -= Math.round(x / L) * L; if (x > 1.2 && x < d && Math.abs(r.w.e[j] - r.w.e[0]) < 1.25 && r.karts[j].marshal <= 0) { d = x; dv = r.w.u[0] - r.w.u[j]; } }
    this.seen.push([d, dv]); if (this.seen.length > 13) this.seen.shift(); [d, dv] = this.seen[0];
    if (r.phase === 'grid') { this.pad.set({ lx: 0, lt: 0, rt: this.early && r.t > r.tGo - 1 ? 1 : 0 }); if (r.t + dt >= r.tGo) this.late = this.early ? 1 : 0; } else if (t < this.react && !this.early) this.pad.set({ lx: 0, rt: 0, lt: 0 });
    else this.h.tick(k, dt, (o) => { if (this.fix && t < this.react + 1.2) { o.rt = 1; o.lt = 0; } o.rt = Math.min(o.rt, k.v < 3 ? 1 : this.cap); const g = d - 2.05; if (g < .55 * Math.max(0, dv) + .25) o.rt = 0; if (g < .32 * Math.max(0, dv) && dv > .8) o.lt = Math.max(o.lt, .5); this.pad.set(o); }, this.inp.s);
    this.inp.poll(r.t, dt); this.stuck = r.phase !== 'grid' && t > 3 && k.v < .7 && r.karts[0].marshal <= 0 && !r.karts[0].done ? this.stuck + dt : 0; if (this.stuck > this.wait) { r.help(0); this.helps++; this.stuck = 0; }
  }
  drive(k) { const c = k.cmd; this.inp.command(k); if (this.r.phase === 'grid') { c.thr = 0; c.brk = 1; } else if (this.late > 0) { this.late -= DT; c.thr = 0; c.brk = 1; } }
}

// how deep are two karts in each other? Outline of physics4.js (what the walls touch), not the one that contact.js works with. 0 = apart
const ON = OUTLINE.n, IX = [...Array(ON).keys()].sort((a, b) => Math.atan2(OUTLINE.y[a], OUTLINE.x[a]) - Math.atan2(OUTLINE.y[b], OUTLINE.x[b])), OX = IX.map(i => OUTLINE.x[i]), OY = IX.map(i => OUTLINE.y[i]), EX = [], EY = [], EC = [];      // the points once round (physics4 lists them left and right in turns)
 for (let i = 0; i < ON; i++) { const j = (i + 1) % ON, dx = OX[j] - OX[i], dy = OY[j] - OY[i], l = Math.hypot(dx, dy) || 1; EX.push(dy / l); EY.push(-dx / l); EC.push((OX[i] * dy - OY[i] * dx) / l); } const SG = EC.reduce((a, b) => a + b, 0) > 0 ? 1 : -1;
// separating axes: along every edge direction of both outlines, how far do they reach into each other? The smallest value is the depth; also right when one kart sits exactly on the other
const axes = (a, b) => { const c = Math.cos(a[2]), s = Math.sin(a[2]), cb = Math.cos(b[2]), sb = Math.sin(b[2]), X = [], Y = []; for (let i = 0; i < ON; i++) { const x = b[0] + OX[i] * cb - OY[i] * sb - a[0], y = b[1] + OX[i] * sb + OY[i] * cb - a[1]; X.push(x * c + y * s); Y.push(-x * s + y * c); } let m = 9; for (let k = 0; k < ON; k++) { let lo = 99; for (let i = 0; i < ON; i++) { const d = SG * (X[i] * EX[k] + Y[i] * EY[k]); if (d < lo) lo = d; } const v = SG * EC[k] - lo; if (v < m) m = v; if (m <= 0) return 0; } return m; };
export const depth = (a, b) => { const x = axes(a, b); return x ? Math.min(x, axes(b, a)) : 0; };
{ const P = (x, y, h) => [x, y, h], T = [[P(0, 0, 0), P(0, 1.27, 0), .10], [P(0, 0, 0), P(0, 1.38, 0), 0], [P(3, 2, 1), P(3 - 1.27 * Math.sin(1), 2 + 1.27 * Math.cos(1), 1 + Math.PI), .10], [P(0, 0, 0), P(1.757, 0, 0), .20], [P(0, 0, 0), P(0, 1.477, -Math.PI / 2), .20], [P(0, 0, 0), P(0, 0, 0), 1.37], [P(0, 0, 0), P(0, .02, .01), 1.35], [P(5, 5, 2), P(5, 5, 2), 1.37]]; for (const [a, b, d] of T) if (Math.abs(depth(a, b) - d) > .015) throw new Error(`overlap check is wrong: ${depth(a, b).toFixed(3)} instead of ${d}`); }      // known positions, checked at every start
// lap times: nobody can be quicker than 48 s, and together with the way from the grid to the line (up to half a minute if somebody needed help there) they make the time of the race
const lapsFit = (q) => { const first = q.time - q.penalty - q.times.reduce((a, x) => a + x, 0); return q.times.every(x => x > 48) && first > .5 && first < 60; };
const rank = (A) => { const o = A.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]), r = []; for (let i = 0; i < o.length;) { let j = i; while (j < o.length && o[j][0] === o[i][0]) j++; for (let q = i; q < j; q++) r[o[q][1]] = (i + j - 1) / 2; i = j; } return r; };
export const spear = (A, B) => { const a = rank(A), b = rank(B), n = a.length, m = (n - 1) / 2; let x = 0, y = 0, z = 0; for (let i = 0; i < n; i++) { x += (a[i] - m) * (b[i] - m); y += (a[i] - m) ** 2; z += (b[i] - m) ** 2; } return y && z ? x / Math.sqrt(y * z) : null; };

export function race(seed, o = {}) {
  const n = o.karts || 12, laps = o.laps || 3, level = o.level || 'mixed', hum = o.human && o.human !== 'none' ? o.human : '', me = hum === 'wild' ? new Wild(seed) : hum ? new Person(seed) : null, G = new Rng(seed * 97 + 3), people = me ? [{ kind: 'human', name: 'P', weight: 60 + Math.round(35 * G.u()), drive: (k) => me.drive(k) }] : [];
  const F = makeField({ people, count: n, level, seed }), ord = [...Array(n).keys()]; if (me) { ord.shift(); ord.splice(o.grid === 'last' ? n - 1 : Math.floor(G.u() * n), 0, 0); } const c0 = process.cpuUsage(), r = new Race({ karts: F, laps, seed, grid: ord }); if (me) me.r = r;
  const st = new Float64Array(n), offT = new Float64Array(n), offOn = new Uint8Array(n), last = new Float64Array(n).fill(-9), H = [0, 0, 0, 0], tmax = 80 * laps + 220, own = {}; let hitMax = 0, hitP = 0, t1 = 0, jam = 0, spin = 0, spinOwn = 0, spinP = 0, off = 0, offS = 0, wall = 0, wallMax = 0, pass = 0, passL = 0, lead = 0, worst = 0, st6 = 0, st12 = 0, stS = 0, jamS = 0, marM = 0, mar = 0, thr = -9, deep = 0, meet = 9, pens = 0, early = 0, p5 = null, thrAt = '', deepAt = ''; const go = [];
  while (r.phase !== 'over' && r.t < tmax) {
    if (hum === 'person') me.tick(r); for (let i = 0; i < 16; i++) r.step(); const ti = r.t - r.tGo;
    for (const e of r.ev) { if (e.k === 'hit') { H[0]++; if (e.v > 1) { H[1]++; if (ti < 12) t1++; } if (e.v > 2.5) H[2]++; if (e.v > 4) H[3]++; if (e.v > hitMax) hitMax = e.v; if (me && (e.i === 0 || e.j === 0)) hitP++; if (e.v > .8) last[e.i] = last[e.j] = r.t; }
      else if (e.k === 'spin') { if (me && e.i === 0) spinP++; else { spin++; if (r.t - last[e.i] > 1.5) { spinOwn++; const l = F[e.i].level; own[l] = (own[l] || 0) + 1; } } } else if (e.k === 'marshal') { if (!me || e.i) mar++; } else if (e.k === 'pass') { if (ti < 15) pass++; else { passL++; if (e.place === 1) lead++; } } else if (e.k === 'penalty') pens++; else if (e.k === 'early') early++; } r.ev.length = 0;
    if (!r.w.go) continue; if (me && p5 === null && ti > 6) p5 = r.karts[0].place; let slow = 0, nst = 0, nm = 0;
    for (let i = 0; i < n; i++) {
      const q = r.karts[i], k = q.kart, ai = !(me && i === 0); if (k.hitN > .8) { wall++; if (k.hitN > wallMax) wallMax = k.hitN; } k.frame(); if (go[i] === undefined && k.z[3] > .3) go[i] = +ti.toFixed(3); if (q.marshal <= 0) { const d = through(k); if (d > thr) { thr = d; thrAt = `kart ${i} S ${(((r.S[i] % L) + L) % L).toFixed(0)} t ${r.t.toFixed(1)}`; } }
      if (k.lawn > .5 && q.marshal <= 0) { offT[i] += 1 / 60; if (ai) offS += 1 / 60; if (offT[i] > .2 && !offOn[i]) { offOn[i] = 1; if (ai) off++; } } else if (k.lawn < .1) { offT[i] = 0; offOn[i] = 0; }
      if (ti > 7 && ti < 40 && k.v < 2.2 && r.S[i] < 140) slow++; if (!ai || q.done || ti < 5) { st[i] = 0; } else { if (q.marshal > 0) nm++; if (k.v < .8 || q.marshal > 0) { st[i] += 1 / 60; stS += 1 / 60; nst++; } else st[i] = 0; if (st[i] > worst) worst = st[i]; if (st[i] > 6 && st[i] < 6 + 1.01 / 60) st6++; if (st[i] > 12 && st[i] < 12 + 1.01 / 60) st12++; }
      for (let j = i + 1; j < n; j++) { const a = k.z, b = r.karts[j].kart.z, d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d > 2.4 || q.marshal > 0 || r.karts[j].marshal > 0) continue; if (d < meet) meet = d; const x = depth(a, b); if (x > deep) { deep = x; deepAt = `karts ${i} ${j} t ${r.t.toFixed(2)} S ${(((r.S[i] % L) + L) % L).toFixed(0)}`; } }
    }
    if (slow > jam) jam = slow; if (nst > 2) jamS += 1 / 60; if (nm > marM) marM = nm;
  }
  const c = process.cpuUsage(c0), R = r.results(), sk = [], pl = [], gr = [], lt = {}; for (const q of R) { if (q.kind !== 'ai') continue; const d = r.karts[q.i].driver; sk.push(-d.c.skill); pl.push(q.place); gr.push(ord.indexOf(q.i)); const l = lt[q.level] || (lt[q.level] = []); l.push(...q.times.slice(1).map(x => +x.toFixed(2))); }
  const D = R.filter(q => q.done && q.laps === R[0].laps), gaps = D.slice(1).map(q => q.gap), adj = gaps.map((g, i) => g - (i ? gaps[i - 1] : 0)).sort((a, b) => a - b), ok = r.phase === 'over' && R.length === n && R.every((q, i) => q.place === i + 1 && (q.done ? lapsFit(q) : isFinite(q.S)));
  const f = (x, d = 2) => x === null || x === undefined || !isFinite(x) ? null : +x.toFixed(d), hp = me ? R.find(q => q.i === 0) : null;
  return { seed, t: f(r.t, 1), ok: ok ? 1 : 0, dnf: R.filter(q => !q.done).length, cpu: f((c.user + c.system) / 1000 / (r.t * 60), 3), hit: H, hitMax: f(hitMax), hitP, t1, jam, spin, spinOwn, own, off, offS: f(offS), wall, wallMax: f(wallMax), pass, passL, lead, worst: f(worst, 1), st6, st12, stS: f(stS, 1), jamS: f(jamS, 1), marM, mar, thr: f(thr, 3), deep: f(deep, 3), dmax: f(r.con.dmax, 3), meet: f(meet, 3), rho: f(spear(sk, pl)), rhoG: f(spear(gr, pl)), g2: f(gaps[0]), g3: f(gaps[1]), gl: f(gaps[gaps.length - 1]), adj: f(adj[adj.length >> 1]), lapd: n - D.length,
    win: R[0].kind === 'ai' ? LV.indexOf(R[0].level) : -1, winG: ord.indexOf(R[0].i) + 1, lt, pens, early, go: go.map((x, i) => [me && i === 0 ? -1 : LV.indexOf(F[i].level), x]), ...(thr > 0 ? { thrAt } : {}), ...(deep > .2 ? { deepAt } : {}), ...(me ? { p: { from: ord.indexOf(0) + 1, p5, to: hp.place, laps: hp.times.map(x => f(x)), spin: spinP, late: me.early ? 1 : 0, helps: me.helps || 0, q: f(me.q) } } : {}) };
}

if (process.argv[1].endsWith('race-stats.mjs')) {
  const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i < 0 ? d : A[i + 1]; }, block = +opt('seed', 0), N = +opt('races', 10), o = { karts: +opt('karts', 12), laps: +opt('laps', 3), level: opt('level', 'mixed'), human: opt('human', 'none'), grid: opt('grid', 'random') }, out = opt('out', ''), S = [], t0 = Date.now(); if (N > 999) throw new Error('at most 999 races per block');
  for (let i = 1; i <= N; i++) { S.push(race(block * 1000 + i, o)); if (out) writeFileSync(out, JSON.stringify({ o, races: S })); else console.log(JSON.stringify(S[S.length - 1])); } console.log(`${N} races, ${((Date.now() - t0) / 1000).toFixed(0)} s`); 
}
