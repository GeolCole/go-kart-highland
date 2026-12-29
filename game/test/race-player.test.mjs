// A person who does everything one should not do, in a field of eleven computer drivers: stands in the way, drives against the traffic, rolls backwards, takes the lawn, rams, zigzags, presses pedals at random.
// Rules: no computer driver stands longer than 12 s, nobody gets through a wall, every race ends and has a result for everybody.      node test/race-player.test.mjs [laps] [seeds ...]
import { Race, makeField } from '../src/race.js';
import { AiDriver, character, Rng } from '../src/ai.js';
import { B, M, DS } from '../src/lines.js';
import { WL, WR, centre, wrapA } from '../src/track.js';
const L = 601.2874, clamp = (x, a, b) => x < a ? a : x > b ? b : x, KINDS = ['drive', 'drive', 'drive', 'stand', 'wrongway', 'reverse', 'lawn', 'ram', 'ram', 'zigzag', 'random'];
export class Wild {
  constructor(seed, kinds = KINDS) { this.R = new Rng(seed * 31 + 7); this.kinds = kinds; this.d = new AiDriver(character('average', new Rng(seed * 5 + 1)), seed * 9 + 3, 0); this.mode = 'drive'; this.left = 6 + 10 * this.R.u(); this.n = 0; this.log = []; this.time = {}; this.aim = 0; }
  next(k) { const R = this.R; this.mode = this.kinds[Math.floor(R.u() * this.kinds.length)]; this.left = this.mode === 'stand' ? 3 + 17 * R.u() : this.mode === 'drive' ? 8 + 20 * R.u() : 3 + 9 * R.u(); this.d.reset(); this.d.have = false; this.log.push(this.mode); this.t0 = 0; void k; }
  to(k, x, y) { const z = k.z, a = wrapA(Math.atan2(y - z[1], x - z[0]) - z[2]), d = Math.max(1.2, Math.hypot(x - z[0], y - z[1])); return clamp(Math.atan(2.1 * Math.sin(a) / d), -.5, .5) * (Math.abs(a) > 1.6 ? 0 : 1) + (Math.abs(a) > 1.6 ? .5 * Math.sign(a) : 0); }
  spot(S, e) { const g = ((Math.round(S / DS) % M) + M) % M; return [B.x[g] - B.ty[g] * e, B.y[g] + B.tx[g] * e]; }
  drive(k) {      // called at every physics step
    const r = this.r, c = k.cmd; if (r.phase === 'grid') { c.steer = 0; c.thr = 0; c.brk = 1; return; } this.time[this.mode] = (this.time[this.mode] || 0) + 1 / 960; if ((this.left -= 1 / 960) < 0) this.next(k); if (this.n++ % 16) { if (this.mode === 'drive' && this.n % 4 === 1) this.d.drive(k, r.w, 4); return; }
    k.rev = 0; const S = r.S[0], v = k.v, R = this.R, m = this.mode; if (m === 'drive') return this.d.drive(k, r.w, 4); let st = 0, th = 0, br = 0;
    if (m === 'stand') br = 1; else if (m === 'wrongway') { const p = this.spot(S - 5, clamp(k.loc.e, -1.5, 1.5)); st = this.to(k, p[0], p[1]); th = v < 6 ? .8 : 0; } else if (m === 'reverse') { if (k.z[3] > .4) br = 1; else { k.rev = 1; th = 0; st = .15; } }
    else if (m === 'lawn') { const g = ((Math.round((S + 5) / DS) % M) + M) % M, p = this.spot(S + 5, B.lo[g] - 3); st = this.to(k, p[0], p[1]); th = v < 9 ? 1 : 0; }
    else if (m === 'ram') { let b = 1e9, j = -1; for (let i = 1; i < r.n; i++) { let d = r.S[i] - S; d -= Math.round(d / L) * L; const q = d > 0 ? d : 3 - 2 * d; if (q < b) { b = q; j = i; } } const z = r.karts[j].kart.z, t = Math.min(1, b / 12); st = this.to(k, z[0] + Math.cos(z[2]) * z[3] * t, z[1] + Math.sin(z[2]) * z[3] * t); th = 1; }
    else if (m === 'zigzag') { this.aim += 1 / 60; const p = this.spot(S + 4, 2.2 * Math.sin(this.aim * 1.6)); st = this.to(k, p[0], p[1]); th = v < 4 ? .8 : 0; } else { if ((this.t0 -= 1 / 60) <= 0) { this.t0 = .3 + R.u(); this.a = [R.r(-.5, .5), R.u() < .6 ? 1 : 0, R.u() < .3 ? 1 : 0]; } st = this.a[0]; th = this.a[2] ? 0 : this.a[1]; br = this.a[2]; }
    c.steer = st; c.thr = th; c.brk = br;
  }
}
// how far has a kart got into a wall (a tyre wall, not the soft edge of the lawn)? Its middle normally stays .69 m away; > 0 = less than .45 m, at the soft edge of the lawn more than .6 m beyond it
export function through(k) { let w = -9; for (const W of [WL, WR]) { const z = k.z, j0 = W.map[k.loc.c], n = W.n; let b = 1e9, open = 0; for (let q = -18; q <= 18; q++) { const j = (j0 + q + n) % n, ax = z[0] - W.x[j], ay = z[1] - W.y[j]; let u = ax * W.tx[j] + ay * W.ty[j], nx = W.nx[j], ny = W.ny[j];
      // at a corner of the wall line the side follows from both pieces that meet there
      if (u <= 0) { const p = (j + n - 1) % n; u = 0; nx += W.nx[p]; ny += W.ny[p]; } else if (u >= W.len_[j]) { const p = (j + 1) % n; u = W.len_[j]; nx += W.nx[p]; ny += W.ny[p]; } const qx = ax - u * W.tx[j], qy = ay - u * W.ty[j], d = Math.hypot(qx, qy) * (qx * nx + qy * ny < 0 ? -1 : 1); if (Math.abs(d) < Math.abs(b) - 1e-9) { b = d; open = W.open[j]; } } w = Math.max(w, (open ? -.6 : .45) - b); } return w; }
export function play(seed, laps = 3, o = {}) {
  const me = new Wild(seed, o.kinds), F = makeField({ people: [{ kind: 'human', name: 'P', weight: 80, drive: (k) => me.drive(k) }], count: 12, level: ['mixed', 'novice', 'club', 'elite'][seed % 4], seed }), ord = [...Array(12).keys()]; const p = [11, 5, 0, 8][seed % 4]; ord.splice(0, 1); ord.splice(p, 0, 0); const r = me.r = new Race({ karts: F, laps, seed, grid: ord }), st = new Float64Array(12), far = []; let wall = -9, wk = -1, worst = 0, wi = null, spins = 0, hits = 0, mine = 0, help = 0, stuck = 0, tMe = 0;
  while (r.phase !== 'over' && r.t < 75 * laps + 200) {
    for (let i = 0; i < 16; i++) r.step(); for (const e of r.ev) { if (e.k === 'spin' && e.i) spins++; if (e.k === 'hit') { hits++; if (e.i === 0 || e.j === 0) mine++; } } r.ev.length = 0; if (!r.w.go) continue;
    tMe = me.mode === 'drive' && r.karts[0].kart.v < .6 && r.karts[0].marshal <= 0 ? tMe + 1 / 60 : 0; if (tMe > 6) { r.help(0); help++; tMe = 0; }      // the person presses the help button
    for (let i = 0; i < 12; i++) { const q = r.karts[i], d = through(q.kart); if (d > wall && q.marshal <= 0) { wall = d; wk = i; if (d > 0 && far.length < 3) far.push(`kart ${i} at S ${(r.S[i] % L).toFixed(0)}, ${r.t.toFixed(1)} s, ${d.toFixed(2)} m`); } if (i === 0 || q.done || r.t < r.tGo + 5) { st[i] = 0; continue; } st[i] = q.kart.v < .8 && q.marshal <= 0 ? st[i] + 1 / 60 : q.marshal > 0 ? st[i] + 1 / 60 : 0; if (st[i] > worst) { worst = st[i]; wi = `kart ${i} (${F[i].level}) at S ${(((r.S[i] % L) + L) % L).toFixed(0)}, ${r.t.toFixed(1)} s, ${q.driver.state}, person: ${me.mode} ${(r.S[0] - r.S[i]).toFixed(1)} m ahead`; } if (st[i] > 12 && st[i] < 12 + 1.01 / 60) stuck++; }
  }
  const R = r.results(), ok = r.phase === 'over' && R.length === 12 && R.every((q, i) => q.place === i + 1 && (q.done ? isFinite(q.time) && q.laps > 0 : isFinite(q.S))) && new Set(R.map(q => q.i)).size === 12;
  return { ok, t: r.t, worst, wi, stuck, wall, wk, far, spins, hits, mine, help, done: R.filter(q => q.done).length, me: R.findIndex(q => q.i === 0) + 1, laps: r.karts[0].laps.length, time: me.time, log: me.log };
}
if (process.argv[1].endsWith('race-player.test.mjs')) {
  const laps = Number(process.argv[2] || 3), sd = process.argv.slice(3).map(Number); let bad = 0; for (const s of sd.length ? sd : [1, 2, 3, 4]) { const q = play(s, laps), f = !q.ok || q.stuck || q.wall > 0; if (f) bad++; console.log(`${f ? 'FAIL' : 'ok  '} seed ${s}: ends after ${q.t.toFixed(0)} s, ${q.done} of 12 at the line, person ${q.me}. with ${q.laps} laps | longest stand ${q.worst.toFixed(1)} s ${q.worst > 6 ? '(' + q.wi + ')' : ''} | walls ${q.wall > 0 ? 'THROUGH: ' + q.far.join('; ') : 'ok ' + q.wall.toFixed(2)} | spins ${q.spins}, touches ${q.hits} (person ${q.mine}), help ${q.help} | ${Object.entries(q.time).map(([a, b]) => a + ' ' + b.toFixed(0)).join(' ')}`); }
  console.log(bad ? `${bad} FAILED` : 'all passed'); process.exitCode = bad ? 1 : 0;
}
void centre;
