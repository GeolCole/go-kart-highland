// Whole race days in numbers: pits, wave, warm-up lap, qualifying lap, lap to the grid, box, lights, race, lap back, lane. One record per day.
// node test/race-day.mjs --seed 0 --days 5 [--karts 12] [--laps 3] [--level mixed] [--human none|normal] [--bad WHAT] [--out file.json]         summary: node test/race-day-sum.mjs folder
// --human normal: in the race kart 0 is a person at a controller (race-stats.mjs). --bad: kart 0 behaves badly, see BAD below; everybody else must get home all the same
import { Race, makeField } from '../src/race.js'; import * as D from '../src/raceday.js'; import { DT, clamp } from '../src/phys.js'; import { Rng } from '../src/ai.js'; import { B, DS, M } from '../src/lines.js'; import { Person, depth, spear } from './race-stats.mjs'; import { through } from './race-player.test.mjs';
import { Child } from './race-child.mjs'; import { writeFileSync } from 'node:fs';
const P = D.PART, L = 601.2874, NAME = Object.entries(P).sort((a, b) => a[1] - b[1]).map(q => q[0]), LV = ['novice', 'average', 'club', 'expert', 'elite'], f = (x, d = 2) => x === null || x === undefined || !isFinite(x) ? null : +x.toFixed(d);
// stopN = does nothing any more from part N on (:s = after so many seconds, :s:d = for d seconds, then he goes on); wild = random hands and feet all day; back = drives against the traffic from the qualifying lap on; other = stops in somebody else's box; mouth = stands in the way in; nose = stops beside his box, crooked; asleepN = waved, but goes only after N s
const node = (S) => ((Math.floor(S / DS) % M) + M) % M;

export function day(seed, o = {}) {
  const n = o.karts || 12, laps = o.laps || 3, G = new Rng(seed * 97 + 3), bad = o.bad || '', c0 = process.cpuUsage(), level = o.level || 'mixed';
  const F = makeField({ people: [], count: n, level, seed }), rec = { seed, n, bad, ...(o.human && o.human !== 'none' ? { human: o.human } : {}), q: {}, r: {} }, K = Array.from({ length: n }, (_, i) => ({ lv: LV.indexOf(F[i].level) })), all = []; let err = [];
  const kid = String(o.human).startsWith('child') ? new Child(seed, +o.human.split(':')[1] || 70, { vc: +o.human.split(':')[2] || 0 }) : null, hands = (r) => { if (kid) r.setKind(0, 'human', { drive: (k) => kid.drive(k), input: kid.I }); };
  // a person goes out among the first four, as the page deals out the places
  let r = new Race({ karts: F, mode: 'quali', day: kid ? { seats: D.seats(n, seed, { lane: 3, place: 1 + Math.floor(4 * new Rng(seed * 7 + 1).u()) }) } : {}, seed, laps: 1 }); hands(r);
  const badly = (r) => { if (!bad) return null; const [w, a, b] = bad.split(':'), z0 = { on: false, t: 0 }, R = new Rng(seed * 7 + 5); let c = { s: 0, t: 0, b: 0 }, left = 0;
    return () => { const p = r.part(0), q = r.karts[0], k = q.kart, still = (k) => { k.cmd.thr = 0; k.cmd.steer = 0; k.cmd.brk = .6; }; const stop = w.match(/^stop(\d+)$/);
      if (stop) { if (!z0.on && !z0.end && p === +stop[1] && r.t - r.K[0].tp >= +(a || 0)) { z0.on = true; z0.t = r.t; r.setKind(0, 'human', { drive: still }); } if (z0.on && b && r.t - z0.t > +b) { z0.on = false; z0.end = true; r.setKind(0, 'ai'); } }
      else if (w === 'wild') { if (!z0.on) { z0.on = true; r.setKind(0, 'human', { drive: (k) => { if (left-- <= 0) { left = Math.round((.3 + 1.6 * R.u()) / DT); const x = R.u(); c = { s: (R.u() - .5) * .9, t: x < .75 ? R.u() < .6 ? 1 : R.u() : 0, b: x > .85 ? R.u() : 0 }; } k.cmd.steer = c.s; k.cmd.thr = c.t; k.cmd.brk = c.b; k.rev = 0; } }); } }
      else if (w === 'back') { if (!z0.on && p === (r.day.first ? P.quali : P.race) && r.t - r.K[0].tp > 5 && r.w.go) { z0.on = true; const z = k.z, S = r.S[0]; k.place(z[0], z[1], z[2] + Math.PI, 3); r.base[0] = Math.round((S - k.loc.S) / L) * L; r.setKind(0, 'human', { drive: (k) => { const g = node(k.loc.s - 4.5), x = B.x[g] - k.z[0], y = B.y[g] - k.z[1], an = Math.atan2(y, x) - k.z[2], a = Math.atan2(Math.sin(an), Math.cos(an)); k.cmd.steer = clamp(1.4 * a, -.45, .45); k.cmd.thr = k.v < 6 ? .7 : 0; k.cmd.brk = 0; k.rev = 0; } }); } }
      else if (w === 'other') { const A = q.driver, x = r.box(0); if (A && (p === P.set || p === P.box) && A.goal === A.goal && Math.abs(A.goal - x.goal) < 3) { const j = x.place > 6 ? x.place - 4 : x.place + 4, s = D.slot(j - 1), me = D.slot(x.place - 1); A.goal += s.S - me.S; A.gE = s.e; } }
      else if (w === 'nose') { const A = q.driver, x = r.box(0); if (A && p === P.set && A.goal === A.goal && !z0.on) { z0.on = true; } if (A && z0.on && p === P.set) A.gE = x.e > 1.5 ? x.e - 1.4 : x.e + 1.4; }
      else if (w === 'mouth') { if (!z0.on && (p === P.back || p === P.in) && (k.pz === 1 || k.loc.s > +(a || 6) && k.loc.s < 30 && r.day.a[0].F)) { z0.on = true; r.setKind(0, 'human', { drive: still }); } }
      else if (w === 'asleep') { if (!z0.on && !z0.end && p === P.called) { z0.on = true; r.setKind(0, 'human', { drive: still }); z0.t = r.t; } if (z0.on && r.t - z0.t > +a) { z0.on = false; z0.end = true; r.setKind(0, 'ai'); } } }; };
  const watch = (r, stage, tmax) => {
    const W = { hit: {}, hit1: {}, hit25: {}, spin: {}, marshal: {}, ghost: {}, thr: -9, deep: 0, vp: 0, wall: 0, pole: 0, box: 0, over: 0, jam: 0, stand: 0, gate: 0, wave: [], act: 0, put: r.day.nput, ms: 0, hits: [] }, st = new Float64Array(n), wt = new Float64Array(n), pt = new Float64Array(n), act = badly(r); let next = 0; const pr = {}; if (r.con) for (let q = 0; q < r.con.m; q++) pr[r.con.A[q] * n + r.con.B[q]] = q; const inc = (o, p) => { const k = NAME[p]; o[k] = (o[k] || 0) + 1; };
    for (const w of r.K) K[w.i]['p' + w.p] = 0; const me = stage === 'r' && o.human === 'normal' ? new Person(seed, { eyes: true }) : null; if (me) { me.r = r; r.setKind(0, 'human', { drive: (k) => me.drive(k) }); }
    while (r.t < tmax) {
      if (kid) kid.tick(r); if (act) act(); if (me && !r.karts[0].done) me.tick(r); const h0 = performance.now(); for (let s = 0; s < 16; s++) { r.step(); if (act && s % 4 === 3) act(); } W.ms += performance.now() - h0; if (me && r.karts[0].done && r.karts[0].kind === 'human') r.setKind(0, 'ai', { drive: null }); let slow = 0;
      if (kid) kid.note(r, stage); if (o.see) o.see(r, stage);
      for (const e of r.ev.splice(0)) {
        if (e.k === 'part') { K[e.i]['p' + e.p] = e.t; } else if (e.k === 'hit') { const p = Math.max(r.part(e.i), r.part(e.j)), h = act && (e.i === 0 || e.j === 0); if (!h) { inc(W.hit, p); if (e.v > 1) inc(W.hit1, p); if (e.v > 2.5) inc(W.hit25, p); if (e.v > 1 && W.hits.length < 60) W.hits.push([+r.t.toFixed(1), e.i, e.j, r.part(e.i), r.part(e.j), +e.v.toFixed(1), +(((r.S[e.i] % L) + L) % L).toFixed(0), +r.karts[e.i].kart.v.toFixed(1), +r.karts[e.j].kart.v.toFixed(1)]); } } else if (e.k === 'spin') { if (!act || e.i) inc(W.spin, r.part(e.i)); } else if (e.k === 'marshal') { if (!act || e.i) inc(W.marshal, r.part(e.i)); else W.marMe = (W.marMe || 0) + 1; } else if (e.k === 'ghost') { if (e.on && (!act || e.i)) inc(W.ghost, r.part(e.i)); else if (e.on) W.ghMe = (W.ghMe || 0) + 1; }
        else if (e.k === 'wave') W.wave.push([e.i, f(r.t)]); else if (e.k === 'closed') W.closed = f(r.t); else if (e.k === 'slow') { K[e.i].slow = f(e.sec); K[e.i].over = f(e.d); } else if (e.k === 'miss') W.miss = (W.miss || 0) + 1; else if (e.k === 'flag') W.flag = f(r.t); else if (e.k === 'home') W.home = f(r.t); else if (e.k === 'over') W.over_ = f(r.t); else if (e.k === 'place' && e.final) { if (K[e.i].fin !== undefined && K[e.i].fin !== e.place) W.fin = (W.fin || 0) + 1; K[e.i].fin = e.place; }
      }
      for (let i = 0; i < n; i++) {
        const q = r.karts[i], k = q.kart, w = r.K[i], p = w.p; k.frame(); if (act && !i) continue; pt[i] = k.pz === 1 ? pt[i] + 1 / 60 : 0; if (pt[i] > 1.2 && k.z[3] > W.vp && q.marshal <= 0) W.vp = k.z[3]; if (k.hitN > .8) W.wall++; if (q.marshal <= 0 && k.pz === 0) { const d = through(k); if (d > W.thr) W.thr = d; }
        if (stage === 'r' && p === P.race && k.pz === 0 && Math.abs(k.loc.s - 15) < 4 && r.day.yard.in.a > .02) W.pole++;
        const waits = p === P.pits || p === P.parked || p === P.box || !r.w.go; if (!waits && k.v < .4) { st[i] += 1 / 60; if (st[i] > W.stand) { W.stand = st[i]; W.standAt = `${i} ${NAME[p]} t ${r.t.toFixed(0)} S ${w.S.toFixed(0)} x ${k.z[0].toFixed(0)} y ${k.z[1].toFixed(0)}`; } } else st[i] = 0; if (p === P.out && k.v < .3 && k.z[0] > -46 && k.pz === 1) { wt[i] += 1 / 60; if (wt[i] > W.gate) W.gate = wt[i]; }
        if (stage === 'r' && r.w.go && r.t - r.tGo > 7 && r.t - r.tGo < 40 && k.v < 2.2 && r.S[i] < 140) slow++;
        for (let j = i + 1; j < n; j++) { if (act && !j) continue; const b = r.karts[j], C = r.con; if (C.gh[i] || C.gh[j] || C.lay[i] !== C.lay[j] || C.wait[pr[i * n + j]] || q.marshal > 0 || b.marshal > 0) continue; const x = k.z[0] - b.kart.z[0], y = k.z[1] - b.kart.z[1]; if (x * x + y * y > 5.8) continue; const d = depth(k.z, b.kart.z); if (d > W.deep) { W.deep = d; W.deepAt = `${i} ${j} ${NAME[p]}/${NAME[r.part(j)]} t ${r.t.toFixed(1)} x ${k.z[0].toFixed(0)} y ${k.z[1].toFixed(0)}`; } }
      }
      if (slow > W.jam) W.jam = slow; if (stage === 'q' ? r.phase === 'over' : r.day.allHome) { W.act = 1; break; }
    }
    W.t = f(r.t, 1); for (const x of ['thr', 'deep', 'vp', 'stand', 'gate']) W[x] = f(W[x]); return W;
  };
  try {
    rec.q = watch(r, 'q', 520); const W0 = { tb: r.K[0].tb }; for (let i = 0; i < n; i++) { const a = r.day.a[i], w = r.K[i]; Object.assign(K[i], { tw: f(w.tw), best: f(w.best), place: a.place, d: f(a.d), side: f(a.side), ang: f(a.ang * 57.3, 1), how: a.how, dev: f(a.dev), lane0: w.lane, miss: w.miss, at: w.p, S: f(w.S, 1), v: f(w.v) }); if (w.g) K[i].g = 1; if (r.karts[i].driver) K[i].sk = f(r.karts[i].driver.c.skill, 3); }
    if (r.phase === 'over') {
      const x0 = r.karts.map(q => [...q.kart.z]), r2 = new Race({ karts: F, mode: 'race', day: { home: !!kid || !!bad }, from: r, seed, laps }); rec.jump = r2.day.nput; rec.move = f(Math.max(...r2.karts.map((q, i) => bad && !i ? 0 : Math.hypot(q.kart.z[0] - x0[i][0], q.kart.z[1] - x0[i][1]))), 3); r = r2; hands(r); rec.r = watch(r2, 'r', 900);
      const R = r2.results(); for (const q of R) { const w = r2.K[q.i], s = r2.karts[q.i].kart.stall; Object.assign(K[q.i], { res: q.place, laps: q.laps, fin2: q.done ? 1 : 0, end: w.p, lane: w.lane, pl: w.place, gap: s ? f(s.gap) : null }); } const A = R.filter(q => !(bad && !q.i) && !(o.human === 'normal' && !q.i)); rec.rhoQ = f(spear(A.map(q => K[q.i].place), A.map(q => q.place))); rec.rhoS = f(spear(A.map(q => -(K[q.i].sk || 0)), A.map(q => q.place)));
    }
  } catch (e) { err.push(String(e.stack || e).slice(0, 400)); }
  if (kid) rec.kid = kid.log; for (const q of K) for (const k in q) if (typeof q[k] === 'number') q[k] = +q[k].toFixed(3); const c = process.cpuUsage(c0); rec.cpu = f((c.user + c.system) / 1000 / (((rec.q.t || 0) + (rec.r.t || 0)) * 60), 3); rec.msq = f(rec.q.ms / ((rec.q.t || 1) * 60), 3); rec.msr = f((rec.r.ms || 0) / ((rec.r.t || 1) * 60), 3); rec.k = K; if (err.length) rec.err = err; return rec;
}

if (process.argv[1].endsWith('race-day.mjs')) {
  const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i < 0 ? d : A[i + 1]; }, block = +opt('seed', 0), N = +opt('days', 2), o = { karts: +opt('karts', 12), laps: +opt('laps', 3), level: opt('level', 'mixed'), human: opt('human', 'none'), bad: opt('bad', '') }, out = opt('out', ''), S = [], t0 = Date.now();
  for (let i = 1; i <= N; i++) { S.push(day(block * 1000 + i, o)); if (out) writeFileSync(out, JSON.stringify({ o, days: S })); else console.log(JSON.stringify(S[S.length - 1])); } console.log(`${N} days, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
