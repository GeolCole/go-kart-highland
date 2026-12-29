// Is the place in the display right, in every half second of a race? The engine's answer against a slow, simple count that knows nothing but where every kart is: its place on the track is searched from scratch each time,
// the way is added up from there, laps are counted at the line, and whoever comes over the line after the winner has finished.
// node test/race-place.test.mjs                               one race of every kind (about a minute)
// node test/race-place.test.mjs --from 0 --races 40 --out f.json     many; race number % 7 is the kind:
//   0 computer drivers only (the slow ones are lapped)   1 a slow person, lapped once or more   2 he calls the marshal right at the line   3 he rolls back over the line and comes again   4 he drives the wrong way, over the line too, and turns
//   5 he stands beside the line until the leaders lap him there   6 everything mixed, two persons
import { Race, makeField } from '../src/race.js'; import { DT, clamp } from '../src/phys.js'; import { Rng } from '../src/ai.js'; import { plan, planAt, planH, centre, L, N, wrapA } from '../src/track.js'; import { writeFileSync } from 'node:fs';
const KIND = ['computer drivers', 'slow person', 'marshal at the line', 'rolls back over the line', 'wrong way', 'stands at the line', 'all mixed'], M = centre.n;

// ---- the simple count. Where on the track is (x, y)? The nearest point of the middle of the road tells which part of the track, the nearest point of the plan line near there tells the metre
const MID = new Float64Array(M); { let p = 0; for (let i = 0; i < M; i++) { let b = 1e9, q = 0; for (let j = 0; j < N; j++) { const d = (plan.x[j] - centre.x[i]) ** 2 + (plan.y[j] - centre.y[i]) ** 2; let w = Math.abs(plan.s[j] - i / M * L); w = Math.min(w, L - w); if (d < b && w < 25) { b = d; q = j; } } MID[i] = plan.s[q]; p = q; } }
const metre = (x, y) => {
  let b = 1e9, c = 0; for (let i = 0; i < M; i++) { const d = (centre.x[i] - x) ** 2 + (centre.y[i] - y) ** 2; if (d < b) { b = d; c = i; } } b = 1e9; let s = 0;
  for (let j = 0; j < N; j++) { let w = Math.abs(plan.s[j] - MID[c]); w = Math.min(w, L - w); if (w > 14) continue; const k = (j + 1) % N, dx = plan.x[k] - plan.x[j], dy = plan.y[k] - plan.y[j], l = dx * dx + dy * dy, u = clamp(((x - plan.x[j]) * dx + (y - plan.y[j]) * dy) / l, 0, 1), d = (plan.x[j] + u * dx - x) ** 2 + (plan.y[j] + u * dy - y) ** 2; if (d < b) { b = d; s = plan.s[j] + u * ((k ? plan.s[k] : L) - plan.s[j]); } } return s;
};
class Count {
  constructor(n, laps) { this.n = n; this.N = laps; this.at = new Array(n).fill(null); this.way = new Float64Array(n); this.laps = new Int32Array(n); this.fin = new Array(n).fill(null); this.tw = null; }
  // one look at the track at time t; pen = seconds of penalty per kart
  look(t, P) {
    const X = []; for (let i = 0; i < this.n; i++) { const s = metre(P[i][0], P[i][1]), a = this.at[i]; let w; if (a === null) w = s > L / 2 ? s - L : s; else { let d = s - a; d -= Math.round(d / L) * L; w = this.way[i] + d; } const l = Math.floor(w / L); if (a !== null && l > this.laps[i]) X.push([this.t + (t - this.t) * (l * L - this.way[i]) / Math.max(1e-6, w - this.way[i]), i, l]); this.at[i] = s; this.way[i] = w; }
    X.sort((a, b) => a[0] - b[0]); for (const [tc, i, l] of X) { this.laps[i] = l; if (this.tw === null && l >= this.N) this.tw = tc; if (this.tw !== null && tc >= this.tw && !this.fin[i]) this.fin[i] = { t: tc, l }; } this.t = t;
  }
  // a clearly in front of b? (karts nearer than 0.4 m, and times nearer than 0.15 s, may stand in either order)
  front(a, b, pen) {
    const A = this.fin[a], C = this.fin[b]; if (A && C) return A.l > C.l || A.l === C.l && A.t + pen[a] < C.t + pen[b] - .15; if (A) return this.t - A.t > .15 && A.l > Math.floor((this.way[b] + .4) / L); if (C) return Math.floor((this.way[a] - .4) / L) >= C.l && C.l < this.N; return this.way[a] > this.way[b] + .4;
  }
  range(i, pen) { let lo = 1, hi = this.n; for (let j = 0; j < this.n; j++) if (j !== i) { if (this.front(j, i, pen)) lo++; if (this.front(i, j, pen)) hi--; } return [lo, hi]; }
}

// ---- a person who does what the kind of race needs
const at = (s) => { s = ((s % L) + L) % L; const x = planAt(plan.x, s), y = planAt(plan.y, s); return [x, y]; };
class Actor {
  constructor(R, kind, i) { this.R = R; this.i = i; this.f = kind === 5 ? .85 : .56 + .3 * R.u(); this.left = kind === 1 ? 0 : kind === 5 || kind === 4 ? 1 : 3; this.kind = kind; this.mode = 'drive'; this.until = 0; this.did = -1; this.off = .6 + R.u(); this.where = R.r(-7, 7); }
  go(k, dir = 1) { const c = k.cmd, z = k.z, v = z[3], s = k.loc.s, d = 1.8 + .32 * Math.max(0, v), [x, y] = at(s + dir * d), a = wrapA(Math.atan2(y - z[1], x - z[0]) - z[2]), vt = this.f * Math.min(13.2, planAt(plan.v, s + dir * 3)); k.rev = 0; c.steer = clamp(Math.atan(2.1 * Math.sin(clamp(a, -1.5, 1.5)) / d) * 1.15, -.42, .42); c.thr = v < vt ? 1 : 0; c.brk = v > vt + .8 ? .45 : 0; }
  // turned round on the spot (somebody has turned him by hand); the way he has covered stays
  face(k, h) { const r = this.r, S = r.S[this.i]; k.place(k.z[0], k.z[1], h, 0); r.base[this.i] = Math.round((S - k.loc.S) / L) * L; }
  drive(k) {
    const r = this.r, i = this.i, t = r.t, S = r.S[i], l = Math.floor(S / L + .5), near = S - l * L, c = k.cmd; if (r.phase === 'grid') { c.thr = 0; c.brk = 1; return; } if (r.karts[i].done) return this.go(k);      // near = metres past the nearest line
    if (this.mode === 'drive') {
      const K = this.kind === 6 ? 2 + (l + i) % 4 : this.kind; this.go(k); if (l < 1 || l === this.did || this.left <= 0) return;
      if (K === 2 && near > this.where) { this.did = l; this.left--; this.where = this.R.r(-7, 7); this.call = true; }
      else if (K === 3 && near > 2 + 3 * this.off) { this.did = l; this.left--; this.mode = 'stop'; this.then = 'back'; }
      else if (K === 4 && near > 6 + 8 * this.off) { this.did = l; this.left--; this.mode = 'stop'; this.then = 'turn'; }
      else if (K === 5 && near > this.where) { this.did = l; this.left--; this.where = this.R.r(-7, 7); this.mode = 'stop'; this.then = 'stand'; }
    } else if (this.mode === 'stop') { this.go(k); c.thr = 0; c.brk = .6; if (k.v < .3) { this.mode = this.then; this.until = t + (this.mode === 'stand' ? 58 : this.mode === 'back' ? 9 + 9 * this.off : 0); if (this.mode === 'turn') { this.face(k, k.z[2] + Math.PI); this.mode = 'wrong'; this.to = S - this.R.r(20, this.R.u() < .3 ? 700 : 160); this.until = t + 90; } } }
    else if (this.mode === 'back') { c.thr = 0; c.brk = 0; c.steer = 0; k.rev = 1; if (t > this.until) { k.rev = 0; this.mode = 'drive'; } }
    else if (this.mode === 'stand') { c.thr = 0; c.brk = 1; if (t > this.until) this.mode = 'drive'; }
    else if (this.mode === 'wrong') { this.go(k, -1); if (S < this.to || t > this.until || k.v < .2 && t > this.until - 82) { this.face(k, planH(k.loc.s)); this.mode = 'drive'; } }
  }
}

export function race(no, o = {}) {
  const kind = no % 7, R = new Rng(no * 389 + 5), n = o.karts || 12, laps = o.laps || (kind ? 4 + Math.floor(R.u() * 3) : 9), P = kind === 0 ? [] : kind === 6 ? [0, 1] : [0], act = P.map(i => new Actor(R, kind, i)), F = makeField({ people: act.map((a, i) => ({ kind: 'human', name: 'P' + (i + 1), weight: 75, drive: (k) => a.drive(k) })), count: n, level: 'mixed', seed: no + 1 });
  const r = new Race({ karts: F, laps, seed: no + 1 }), C = new Count(n, laps), out = { no, kind, laps, looks: 0, wrong: 0, flag: 0, wrongFlag: 0, evs: 0, evWrong: 0, resWrong: 0, after: 0, afterWrong: 0, lapWrong: 0, dS: 0, lapped: 0, nearLine: 0, first: null }; for (const a of act) a.r = r;
  const told = [], pen = new Float64Array(n), xy = () => r.karts.map(q => [q.kart.z[0], q.kart.z[1]]); C.look(0, xy()); let step = 0, tEnd = 0; const seen = new Set(), H = [];
  while (r.t < 90 * laps + 240) {
    r.step(); step++; if (step % 96) continue;                                        // ten looks a second
    for (const a of act) if (a.call) { a.call = false; r.help(a.i); } for (const e of r.ev) if (e.k === 'finish') { out.evs++; const p = r.results().findIndex(x => x.i === e.i) + 1; told.push([e.i, e.place, p, r.t]); if (e.i < P.length) out.toldP = [...(out.toldP || []), e.place]; } r.ev.length = 0;
    r.karts.forEach((q, i) => { pen[i] = q.penalty; }); C.look(r.t, xy()); if (r.phase === 'grid') continue;
    let lead = 0; for (let i = 1; i < n; i++) if (C.way[i] > C.way[lead]) lead = i; for (let i = 0; i < n; i++) { const d = C.way[lead] - C.way[i], l = Math.floor(d / L); if (l > 0 && !seen.has(i * 100 + l) && !C.fin[i]) { seen.add(i * 100 + l); out.lapped++; const x = C.way[i] % L; if (Math.min(Math.abs(x), L - Math.abs(x)) < 12) out.nearLine++; } }
    if (step % 480 === 0) {                                                            // every half second: the display against the count
      const fl = C.tw !== null; for (let i = 0; i < n; i++) { const [lo, hi] = C.range(i, pen), p = r.karts[i].place; out.looks++; if (fl) out.flag++; out.dS = Math.max(out.dS, Math.abs(r.S[i] - C.way[i])); if (Math.abs(r.karts[i].laps.length - (C.fin[i] ? C.fin[i].l : C.laps[i])) > 0) out.lapWrong++; if (p < lo || p > hi) { out.wrong++; if (fl) out.wrongFlag++; if (!out.first) out.first = `t ${r.t.toFixed(1)} ${fl ? 'after the flag ' : ''}kart ${i}: shown ${p}, right ${lo}${hi > lo ? ' to ' + hi : ''}, laps ${C.laps[i]}, way ${C.way[i].toFixed(1)}`; } }
      if (fl) H.push(r.karts.map(q => q.done ? q.place : 0)); }
    if (r.phase === 'over') { if (!tEnd) tEnd = r.t; if (r.t > tEnd + 1) break; }
  }
  // what he was told when he crossed the line, and every half second after that, against the final result (only where nobody has a penalty and everybody arrives: otherwise the order may still change, and rightly so)
  const E = r.results(), fp = new Array(n); E.forEach((q, p) => { fp[q.i] = p + 1; }); out.all = E.every(q => q.done) ? 1 : 0; out.pens = E.some(q => q.penalty) ? 1 : 0; out.over = r.phase === 'over' ? 1 : 0; out.places = act.map((a, i) => fp[i]); out.downs = E.filter(q => q.down > 0).length;
  if (out.all && !out.pens) { for (const [i, p, q] of told) { if (p !== fp[i]) out.evWrong++; if (q !== fp[i]) out.resWrong++; } for (const h of H) h.forEach((p, i) => { if (p) { out.after++; if (p !== fp[i]) out.afterWrong++; } }); }
  const fin = C.fin.map((f, i) => f && r.karts[i].done && Math.abs(f.t - (r.karts[i].time - r.karts[i].penalty + (r.t0 || 0)))).filter(x => x !== null && x !== false); out.dT = Math.max(0, ...fin); return out;
}

if (process.argv[1].endsWith('race-place.test.mjs')) {
  const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i < 0 ? d : A[i + 1]; }, from = +opt('from', 0), cnt = +opt('races', 7), out = opt('out', ''), quick = !A.length, Q = []; let bad = 0;
  for (let no = from; no < from + cnt; no++) { const q = race(no, quick ? { karts: 8, laps: no % 7 ? 3 : 7 } : {}); Q.push(q); if (out) writeFileSync(out, JSON.stringify(Q)); const w = q.wrong || q.evWrong || q.resWrong || q.afterWrong || q.lapWrong || q.dS > 1 || q.dT > .1 || !q.over; if (w) bad++;
    console.log(`${w ? 'WRONG' : 'ok   '} race ${no} (${KIND[q.kind]}, ${q.laps} laps): ${q.looks} looks, wrong ${q.wrong} (${q.wrongFlag} of ${q.flag} after the flag); told at the finish wrong ${q.evWrong}, on the result page ${q.resWrong} of ${q.evs}; later wrong ${q.afterWrong} of ${q.after}; laps wrong ${q.lapWrong}; way differs ${q.dS.toFixed(2)} m, finish ${(q.dT * 1000).toFixed(0)} ms; lapped ${q.lapped}, ${q.nearLine} near the line, ${q.downs} finish laps down${q.places.length ? `; person told ${q.toldP || '-'}, in the end ${q.places}` : ''}${q.first ? '; first: ' + q.first : ''}`); }
  console.log(bad ? `${bad} of ${cnt} races with a wrong place` : `the place was right in all ${cnt} races`); process.exit(bad ? 1 : 0);
}
