// Two players through a whole race day (rules: raceday.js). Everybody has a DayRun of his own (dayrun.js: the words, the metres, his box, the marshal, the lap back) that sees the game through a small window of its own: his half of the picture, his controller, his camera.
// What there is only once is here: the race object and the change to the second one, both gates, the time that may run faster while both only wait, and the end when both are parked. split.js draws.
import { Race } from './race.js';
import { DayRun } from './dayrun.js';
import { Lead, setups } from './pit.js';
import * as D from './raceday.js';
const P = D.PART, clamp = (x, a, b) => x < a ? a : x > b ? b : x;

// The two sit one behind the other at the front of the right lane and are waved out first; who is in front changes from race to race. -> [{ lane, place }], persons are 0 and 1
export function seats2(n, seed = 1, swap = false) {
  const a = { lane: 3, place: 1 }, b = { lane: 3, place: 2 }, R = D.seats(n, seed, a).slice(1); let j = R.findIndex(s => s.lane === 3 && s.place === 2); if (j < 0) R.forEach((s, i) => { if (j < 0 || s.place > R[j].place) j = i; });      /* nobody behind the first one: whoever stands last in another lane, so that no gap opens there */ R.splice(j, 1);
  return swap ? [b, a, ...R] : [a, b, ...R];
}

// the game as one of the two sees it: exactly what dayrun.js asks for
function pane(S, p) {
  const g = S.g, i = p.i, fg = p.fg = { yard: g.game.yard, k: null, way: 'out', lane: 3, cars: null, pitF: 1, near(dt) { const k = this.k, n = k.pz === 1 ? clamp((-44 - k.z[0]) / 9 + .35, 0, 1) : 0; this.pitF += (n - this.pitF) * (1 - Math.exp(-dt / .5)); if (this.pitF < .002) this.pitF = 0; } };
  const A = { game: fg, input: p.in, cams: p.cams, hud: p.hud, board: g.board, cfg: { get view() { return S.o.view[i]; }, get show() { return g.cfg.show; } }, ui: { get page() { return g.ui.page; }, s: (a) => S.s(i, a) }, world: { boxes: { set: (b) => { p.box = b; } }, cut() { p.cut = true; } }, beep: (k) => g.beep(k), rnd: Math.random };
  return { A, me: i, net: null, out: (s) => s, get race() { return S.race; }, get day() { return S.race && S.race.day || null; }, get mine() { return S.race.karts[i]; }, get part() { return S.race.part(i); }, get count() { return S.race.n; }, get phase() { return p.phase; }, set phase(v) { p.phase = v; }, get live() { return p.phase === 'day' || p.phase === 'race' || p.phase === 'back'; }, get place() { return p.place; }, set place(v) { p.place = v; }, get stuck() { return p.stuck; }, set stuck(v) { p.stuck = v; }, get wrong() { return p.wrong; }, set wrong(v) { p.wrong = v; } };
}
class Half extends DayRun {
  constructor(S, p) { super(pane(S, p)); this.S = S; this.p = p; }
  // for the marshals: both are players
  out(s) { super.out(s); s.duo = true; }
  // the same for both
  swap(r) { this.S.day.swap(r); }
  // 1 = he waits for the wave or in his box, 2 = he is parked and the first three are not all in yet
  get waits1() { return this.R.phase === 'home' ? this.known ? 0 : 2 : super.idle; }
  get idle() { const Q = this.S.P; return Q.every(q => q.D && q.D.waits1) ? this.waits1 : 0; }
  home() { if (this.R.phase === 'home') return; super.home(); this.shown = true; this.S.day.parked(this.p); }
  // only his half gets dark for a moment, the other one drives on
  skip() { const R = this.R, p = this.p; if (R.phase !== 'back' || p.dipF) return; this.S.dip(p, () => { if (R.phase !== 'back') return; R.race.seat(R.me); this.home(); }); }
}

export class Day2 {
  constructor(S) { this.S = S; this.race1 = null; }
  shut() { const S = this.S; return S.g.cfg.race && S.g.cfg.race.close === false ? false : undefined; }
  // everybody sits in the lanes. F = the field, persons first
  begin(F, swap) {
    const S = this.S, g = S.g, y = g.game.yard; this.field = F; y.still = y.still.filter(s => !s.lane); y.shut(); if (g.world.setYard) g.world.setYard(y.still);
    const r = new Race({ karts: F, mode: 'quali', day: { yard: y, seats: seats2(F.length, S.seed, swap) }, seed: S.seed }); return this.dress(r, 'day');
  }
  // once more from the lights, everybody in his box
  lights(order) { const S = this.S, y = S.g.game.yard; y.shut(); return this.dress(new Race({ karts: this.field, mode: 'race', day: { yard: y, home: true }, laps: S.o.laps, seed: S.seed, grid: order, close: this.shut() }), 'race'); }
  dress(r, phase) { const S = this.S; r.leads = true; for (const p of S.P) { p.D = new Half(S, p); p.fg.k = r.karts[p.i].kart; p.lead = new Lead(p.fg); p.phase = phase; p.box = null; p.place = 0; p.fin = false; } for (const p of S.P) p.D.look(r); return r; }
  // qualifying is over and everybody stands: the second object begins with the same karts, the lights come at once
  swap(r1) {
    const S = this.S; if (S.race !== r1) return; const at = S.P.map(p => [...S.race.karts[p.i].kart.z]), how = S.P.map(p => r1.box(p.i).how), r = new Race({ karts: this.field, mode: 'race', day: { yard: S.g.game.yard, home: true }, from: r1, laps: S.o.laps, seed: S.seed + 11, close: this.shut() }); r.leads = true; for (const p of S.P) p.D.look(r); S.race = r; r.acc = 0; r.frame(0);
    for (const p of S.P) { const d = p.D, z = r.karts[p.i].kart.z, i = p.i; d.big = 0; d.near = null; d.bT = 0; p.phase = 'race'; p.hud.unpop(); S.lit(p); if ((how[i] === 3 || how[i] === 4) && !(r.day.a[i].slow > 0)) p.hud.news('The marshals put you straight', 3500); if (Math.hypot(z[0] - at[i][0], z[1] - at[i][1]) > .2) d.cut(); }
  }
  // what the race object says. true = dealt with here
  take(e, r) { const F = this.S.g.world.people; if (F && (e.k === 'wave' || e.k === 'lane')) { const z = r.karts[e.i].kart.z; e.k === 'wave' ? F.wave(z[0], z[1]) : F.lane(z[0], z[1], e.lane); } const a = this.S.P.map(p => p.D.take(e, r)); return this.S.race !== r || a.every(Boolean); }
  // how fast the time runs: five times while both only wait and one of them holds the button, and by itself when both are parked
  times() { const Q = this.S.P, a = Q[0].D.idle, b = Q[1].D.idle; return !a || !b ? 1 : a + b === 4 || Q.some(p => p.in.holds('B')) ? 5 : 1; }
  // he stands in a lane: slow pictures around his kart, his place, and who is still on the way
  parked(p) { p.done = true; p.nb = -1; p.hud.lights(-1); p.cams.view = 'pit'; p.cams.over = null; p.cams.gl = null; this.shots(p, true); for (const q of this.S.P) this.card(q); }
  // the set-ups with a free view of him, a little wider for a half. A picture that is still good goes on when the list is made anew
  shots(p, fresh) {
    const S = this.S, z = S.race.karts[p.i].kart.z, all = setups({ x: z[0], y: z[1], h: z[2] }, p.D.still()), L = all.filter(s => !s.eye), T = Math.PI / 360, wide = S.o.screen === 'tb' ? 1 : 1.32, c = p.cams, was = fresh ? null : c.list[c.shot];
    c.list = (L.length ? L : all).map(s => s.eye ? s : { ...s, src: s, pan: 0, fov: Math.atan(Math.tan(s.fov * T) * wide) / T }); const j = was ? c.list.findIndex(s => s.src === was.src) : -1; if (j >= 0) { c.shot = j; return; } c.next(p.i); p.cut = true;
  }
  // somebody else has stopped near him since: is his picture still free?
  watch() { const r = this.S.race; for (const p of this.S.P) if (p.phase === 'home') { const z = r.karts[p.i].kart.z; let n = 0; for (const q of r.karts) if (q.kart.pz === 1 && q.kart.v < .4 && Math.hypot(q.kart.z[0] - z[0], q.kart.z[1] - z[1]) < 7) n++; if (n !== p.nb) { const a = p.nb; p.nb = n; if (a > 0) this.shots(p, false); } } }
  card(p) { const S = this.S, o = S.P[1 - p.i]; if (p.phase !== 'home') return; p.hud.lap(p.place === 1 ? 'You win' : `P${p.place}`, o.phase === 'home' ? '' : o.phase === 'back' ? `${o.name} is on the way in` : `${o.name} is still racing`, '', 900); }
  // both are in, and the first three are known
  get over() { const Q = this.S.P; return Q.every(p => p.phase === 'home') && Q[0].D.known; }
  end() { for (const p of this.S.P) p.box = null; const g = this.S.g; if (g.world.boxes) g.world.boxes.set(null); }
}
export { P as PART };
