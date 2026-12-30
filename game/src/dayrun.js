// The race day as the player sees it (rules: raceday.js): the field sits in the lanes on the start page already; wave, warm-up lap, qualifying lap, the way to the own box with the metres to its line, lights, race, lap back, parked, podium.
// What happens when is decided in raceday.js and carried out by day.js inside the race object. Here are the picture, the words and the change from the first race object to the second one. racing.js hands over to this file as long as racing.day is there.
import { Race, prepare } from './race.js';
import * as D from './raceday.js';
import { Gaze, foothold } from './pit.js';
import { laneOf, spot } from './yard.js';
import { raceSet, nth } from './racing.js';
import { fmt } from './hud.js';
import { L, wrapA, planH } from './track.js'; import { stands } from './phys.js';
const P = D.PART, RULE = D.RULE, SIDE = ['', 'left', 'middle', 'right'], ONES = (n) => `${n} kart${n === 1 ? '' : 's'}`, sst = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };

export class DayRun {
  constructor(R) { this.R = R; this.A = R.A; this.pad = null; this.key = this.key0 = ''; this.kt = 0; this.seed = 0; this.ac = 0; this.seats0 = null; this.told = 0; this.cars = []; this.cast = []; this.zero(); }
  zero() { this.fast = this.flew = false; this.big = this.sayT = 0; this.say = ''; this.fin = false; this.step = ''; this.slow = null; this.hT = 0; this.shown = this.waits = false; this.bT = 0; this.b = null; this.near = null; this.time = null; this.lane_ = 0; this.sT = 0; this.jump = false; this.go_ = this.goIn = 0; }

  // ================================================================ the start page: the field of the next race sits in the lanes already
  get full() { return raceSet(this.A.cfg.race).run === 'full'; }
  get want() { const A = this.A, g = A.game; return g.kind === 'pit' && !this.R.on && A.cfg.mode === 'race' && this.full; }
  keyOf() { const A = this.A, o = raceSet(A.cfg.race), a = A.game.at; return [o.level, o.karts, A.board.player(), A.cfg.look, a.x.toFixed(2), a.y.toFixed(2)].join('|'); }
  // what stands around the own kart, for the pit cameras
  still() { const r = this.pad || this.R.day && this.R.race, y = this.A.game.yard.still; if (!r) return y; const me = this.pad ? 0 : this.R.me; if (this.pad || !['back', 'home'].includes(this.R.phase)) return [...y, ...r.karts.filter(q => q.i !== me && q.kart.pz === 1).map(q => ({ z: q.kart.z, id: 7 }))];
    /* after the race: people who wave, and whoever rolls in already counts where he is going to stand */ const c = [0, 0, 0, 0], O = [...y], put = (z) => O.push({ z, id: 7, man: 1 }), K = r.K, on = (p) => r.karts.filter(q => K[q.i].p === p && !K[q.i].gone && q.kart.pz === 1); for (const q of on(P.parked)) { const w = K[q.i]; c[w.lane || 3] = Math.max(c[w.lane || 3], w.place || 1); if (q.i !== me) put(q.kart.z); } for (const q of on(P.in).filter(q => K[q.i].lane && q.i !== me).sort((a, b) => b.kart.z[1] - a.kart.z[1])) { const l = K[q.i].lane, o = spot(l, Math.min(8, ++c[l])); put([o.x, o.y, o.h]); } return O; }
  // is the picture still free? As soon as one more has come into the lanes
  watch(dt) { if (!this.A.atHome) return; /* two players: splitday.js does it for its halves */ if ((this.wT = (this.wT || 0) + dt) < .4 || this.A.cams.view !== 'pit') return; this.wT = 0; const r = this.R.race, n = r.K.reduce((s, w) => s + (w.gone ? 0 : w.p === P.parked ? 100 : w.p === P.in && w.lane ? 1 : 0), 0); if (n === this.wN) return; this.wN = n; this.A.atHome(true); }
  // every picture of the start page. Who changes the race sees the field change with him, a third of a second after the last touch and with a cut of the camera, so that nobody appears out of nowhere
  tick(dt) {
    if (!this.want) { if (this.pad) { this.clear(true); this.A.cut(); } this.key0 = ''; return; }
    const k = this.keyOf(); if (!this.pad || k !== this.key) { if (k !== this.key0) { this.key0 = k; this.kt = 0; } if ((this.kt += dt) > .35 && this.A.ready()) { this.make(); this.A.cut(); } } if (this.pad) this.rest(dt);
  }
  // under a dark picture: at once. seats = where everybody parked after the last race
  now(seats) { if (!this.want) return; if (!this.A.ready()) prepare(); this.make(seats); }
  clear(refill) { this.pad = null; const W = this.A.world.karts, g = this.A.game; if (W) W.count(0); if (refill && g.kind === 'pit') g.others(g.at); }
  make(seats = null) {
    const A = this.A, R = this.R, g = A.game, y = g.yard, a = g.at, o = R.o = raceSet(A.cfg.race); this.pad = null; if (!this.seed) this.seed = 1 + Math.floor(A.rnd() * 9e5); R.seed = this.seed; if (!seats || !R.field || R.field.length !== seats.length) { seats = null; R.deal(o); }
    y.still = y.still.filter(s => !s.lane); y.shut(); this.seats0 = seats || D.seats(o.karts, this.seed, { lane: a.lane, place: a.place }); const r = new Race({ karts: R.field, mode: 'quali', day: { yard: y, seats: this.seats0 }, seed: this.seed }); r.leads = false; this.look(r); g.mates();
    { const k = r.karts[0].kart, w = r.K[0], c = r.day.a[0]; k.place(a.x, a.y, a.h, 0); r.base[0] = Math.round((D.HOLD - k.loc.S) / L) * L; r.S[0] = w.S = r.base[0] + k.loc.S; w.x = c.x = a.x; w.y = c.y = a.y; }      // the own kart exactly where it is parked in the picture
    const W = A.world.karts; if (W) { W.count(r.n - 1); for (let i = 1; i < r.n; i++) W.look(i - 1, r.karts[i].avatar); } this.pad = r; this.key = this.key0 = this.keyOf(); this.ac = 0; this.rest(1 / 60); return r;
  }
  // heads follow the way through the pits: a person has no other small driver there, and nobody shall look at the racing line behind the building
  look(r) { const d = r.day, g0 = d.gaze.bind(d), G = []; d.gaze = (i) => { if (i === this.R.me && d.K[i].p === P.box && /^(eye|bare)$/.test(this.A.cfg.view)) return 0;      /* first person: in his box he looks round himself, his head is not turned for him */ const v = g0(i); if (v !== null && v !== undefined) return v; const k = r.karts[i].kart, w = d.K[i], z = k.z; if (!k.pz || w.p === P.box) return null; const way = w.p <= P.race || k.pz === 2 ? 'out' : 'in', in_ = z[1] > 44.6 && z[1] < 64; return (G[i] || (G[i] = new Gaze())).at(k, way, in_ ? laneOf(z[0], z[1]) : w.lane || 3); }; }
  // they sit in their karts and wait: only the bodies move, no kart is stepped
  rest(dt) {
    const r = this.pad, W = this.A.world.karts; this.ac = Math.min(.1, this.ac + dt) * 120; const n = Math.floor(this.ac), f = this.ac - n; this.ac = f / 120;
    for (let i = 1; i < r.n; i++) { const q = r.karts[i], k = q.kart, z = k.z, w = r.day.a[i]; for (let m = 0; m < n; m++) { const p = q.body.rest(k); k.carry(w.x, w.y, z[2], 0, 0, (p.wheel || 0) / 4, 0, p.thr || 0, 0); q.body.idle = true; q.body.step(k, p.thr || 0, 0, 0, 0, 0); } q.dc = Math.floor(f * 8); const s = r.fill(i, f * 8 - q.dc); s.t = this.A.game.k.t; s.id = i; s.part = r.K[i].p; this.cast[i - 1] = s; if (W) W.set(i - 1, s); } this.cast.length = r.n - 1;
  }

  // ================================================================ from here on he drives
  // The throttle was pulled. Nothing jumps: the kart stands where the parked one stood, and the driver in it is the same one
  go() {
    const R = this.R, g = this.A.game; if (!this.pad || this.key !== this.keyOf()) this.make(); const r = this.pad, q = r.karts[0]; this.pad = null; this.zero(); q.body = g.dr; g.dr.idle = false; for (const c of r.karts) c.dc = 0; R.net = null; R.me = 0; R.official = null; R.enter(true); r.leads = true; R.phase = 'day'; R.use(r, true); return R.out(r.state(0));
  }
  // qualifying is over and everybody stands: the second object begins with the same karts and drivers, the lights come at once
  swap(r1) {
    const R = this.R, A = this.A, o = R.o, x = R.mine.kart.z[0], y = R.mine.kart.z[1], r = new Race({ karts: R.field, mode: 'race', day: { yard: A.game.yard, home: true }, from: r1, laps: o.laps, seed: R.seed + 11, close: o.close === false ? false : undefined }); r.leads = true; const how = r1.box(R.me).how; this.look(r); this.race(r); if ((how === 3 || how === 4) && !(r.day.a[R.me].slow > 0)) A.hud.news('The marshals put you straight', 3500); const z = R.mine.kart.z; if (Math.hypot(z[0] - x, z[1] - y) > .2) this.cut();
  }
  // Over the network the race objects come from net.js (by way of lobby.js) and run on the server's clock; wave, end of qualifying and lights come from the server.
  // The first object: everybody sits in his lane. Or this page has been loaded again and comes into the middle of the day, his kart may be anywhere
  online(r) {
    const R = this.R, A = this.A, me = R.me, p = r.part(me), q = r.karts[me]; this.pad = null; this.zero(); A.game.mates(); this.look(r); R.enter(true); R.phase = 'day'; R.use(r);
    if (r.mode === 'race' && p < P.back) this.race(r); else if (r.mode === 'race') { R.phase = 'back'; R.gridOrder = r.grid.slice(); R.place = r.results().findIndex(x => x.i === me) + 1; this.sT = 5; this.lane_ = r.K[me].lane; } else if (q.best !== null) this.time = fmt(q.best); A.view(A.cfg.view); this.cut();
  }
  // the lights of all pages at the same moment: the second object, the same karts
  second(r) { const R = this.R, f = r.o.from, how = f && f.day ? f.box(R.me).how : 0; this.look(r); this.race(r); if ((how === 3 || how === 4) && !(r.tard && r.tard[R.me] > 0)) this.A.hud.news('The marshals put you straight', 3500); }
  race(r) { const R = this.R; this.big = 0; this.near = null; this.bT = 0; R.gridOrder = r.grid.slice(); R.use(r, true); R.go(true); }
  cut() { const A = this.A; A.cams.cut(); if (A.world.cut) A.world.cut(); }
  end() { this.zero(); if (this.A.world.boxes) this.A.world.boxes.set(null); this.A.game.cars = null; }

  // ---------------------------------------------------------------- what the race object says. true = dealt with here
  take(e, r) {
    const R = this.R, A = this.A, H = A.hud, mine = e.i === R.me, F = A.world.people; if (F && e.k === 'wave') { const z = r.karts[e.i].kart.z; F.wave(z[0], z[1]); } switch (e.k) {
      case 'wave': if (mine) this.goIn = .6; return true;      // first the marshal points at him, then his arm sweeps: that is the moment for the word
      case 'part': if (mine) this.turn(e, r); return true;
      case 'place': if (mine) this.placed(e, r); return true;
      case 'finish': if (r.mode !== 'quali') return false; if (mine) { const t = this.time = fmt(R.mine.best), f = r.box(R.me).final; this.big = 2.5; this.fin = f; H.lap(`P${e.place}`, f ? t : `so far, ${t}`, e.place === 1 ? 'good' : '', 2.5); H.popV.hush = true; } return true;
      case 'over': if (r.mode === 'quali') { if (!R.net) this.swap(r); return true; } return R.phase !== 'race' || R.mine.done;
      case 'slow': if (mine) this.slow = e; return true;
      case 'miss': if (mine) H.news('No qualifying lap, so you start last', 6000); return true;
      case 'lane': if (mine) this.lane_ = e.lane; return true;
      case 'seat': case 'sit': if (mine) this.cut(); return true;
      case 'closed': case 'gate': case 'ghost': case 'home': return true;
    } return false;
  }
  turn(e, r) {
    const A = this.A, H = A.hud, p = e.p; if (p === P.quali) A.beep('go');
    if (p === P.box) { A.beep('sector'); A.input.rumble.pulse('lap'); } if (p === P.parked) this.home();
  }
  // his place in the table. The word "so far" goes with a short tone when nobody can take it from him any more
  placed(e, r) { const b = r.box(this.R.me); if (e.final && !this.fin) { this.fin = true; if (this.big <= 0) this.A.beep('sector'); } if (this.pl && this.pl !== e.place && b.show) { this.say = `Place ${e.place} now. Your box is ${e.place > this.pl ? 'further back' : 'further ahead'}`; this.sayT = 3; } this.pl = e.place; }
  // his own flag: he drives on himself
  flagged(q) { const R = this.R, A = this.A; R.phase = 'back'; this.sT = 0; this.flew = true; A.hud.lap(R.place === 1 ? 'You win' : `P${R.place}`, q.penalty ? `${q.penalty} seconds penalty included` : 'Drive round and into the pits', R.place === 1 ? 'good' : '', 4.6, true); }

  // ---------------------------------------------------------------- one picture, after the race object has gone on
  frame(dt) {
    const R = this.R, A = this.A, g = A.game, H = A.hud, r = R.race, me = R.me, q = R.mine, k = q.kart, z = k.z, p = R.part, d = r.day, I = A.input;
    g.way = p <= P.race || k.pz === 2 ? 'out' : 'in'; g.lane = k.pz === 1 && z[1] > 44.6 && z[1] < 64 && !(g.way === 'out' && z[0] < -61.4) ? laneOf(z[0], z[1]) : r.K[me].lane || 3; this.cars.length = 0; for (const c of d.cars) if (c !== k) this.cars.push(c); g.cars = this.cars; g.near(dt);
    if (this.big > 0 && (this.big -= dt) <= 0 || this.flew && H.popT <= 0) { H.flyIn = true; this.flew = false; } if (this.goIn > 0 && (this.goIn -= dt) <= 0 && k.v < 1.2 && R.phase === 'day') { this.go_ = 1e9; H.toast('Go', 0); I.rumble.pulse('light'); } if (this.go_ > 0) { const F = A.world.people, E = H.toastEl; if ((this.go_ -= dt) <= 0 || k.v > 1.2 || R.phase !== 'day') { this.go_ = 0; H.untoast(); if (E && E.style.left) setTimeout(() => { if (!(this.go_ > 0)) E.style.left = ''; }, 260); } else if (F && F.beside && E) { const x = F.beside(.036, H.tch ? .38 : .12); if (E.style.left !== x) E.style.left = x; } }      // "Go" stands until he goes
    if (this.sayT > 0) this.sayT -= dt; /* what he has to do now: one small line at the top centre, together with the button that he may hold */ { let t = '', q_ = I.device !== 'touch' && this.idle === 1 ? `Hold ${A.ui.s('B')} to speed up` : ''; if (p === P.pits) { const n = D.order(r.K).indexOf(me); if (n > 0) t = `Wait for the wave. ${ONES(n)} ahead of you`; else q_ = ''; } else if (this.near) t = this.sayT > 0 ? this.say : this.near.line; else if (p === P.set && this.big <= 0) t = q.best === null ? 'Qualifying is over. Drive to your grid box' : 'Drive to your grid box'; else if (R.phase === 'back' && (this.sT += dt) > 4.6) { t = this.lane_ ? `Park in the ${SIDE[this.lane_]} lane` : 'Drive round and into the pits'; if (I.device !== 'touch' && this.sT < 20) q_ = `Hold ${A.ui.s('B')} to skip to the podium`; } { const F = A.world.people, E = H.stepEl; if (F && F.shows && E) { if (t && R.phase === 'back' && H.tch && F.shows(z[0], z[1], z[2])) t = ''; const x = p === P.pits && t ? F.beside(H.tch ? .15 : .12, H.tch ? .24 : .1) : ''; if (E.style.left !== x) E.style.left = x; } } this.step = (t ? `<span>${t}</span>` : '') + (q_ ? `<small>${q_}</small>` : ''); }
    if (R.phase === 'back') { const st = k.stall; if (st && st.lane && st.still > .7 && st.still - dt <= .7 && !st.ok) H.toast('Close up to the kart in front', 2600); }
    // stands still although he wants to drive, or drives the wrong way
    if (A.ui.page || !R.live || q.marshal > 0 || p === P.pits || p === P.box || r.phase === 'grid') { R.stuck = q.marshal > 0 ? -3 : 0; /* just put back: no hint for the first seconds */ R.wrong = 0; } else {
      const wait = k.pz ? d.waits(me) : p === P.set && Math.abs(r.box(me).d) < 5.5, ask = p === P.race && !q.done || I.thr > .3; R.stuck = stands(k, dt, .7) && ask && !wait && r.t - (r.tGo || 0) > 2 ? R.stuck + dt : Math.min(0, R.stuck + dt); R.wrong = !k.pz && Math.abs(wrapA(z[2] - planH(k.loc.s))) > 1.9 && k.v > 1 ? R.wrong + dt : 0; }
    if (R.phase === 'back' && p === P.parked) this.home();          // his kart has been put into a lane (online)
    this.boxes(dt, r, p);
    if (R.phase === 'home') this.watch(dt); if (R.phase === 'home' && !this.shown) { this.hT += dt; if (this.hT > .8) { if (this.known) { this.shown = true; A.done(R); } else if (!this.waits) { this.waits = true; A.fade(() => { if (R.phase === 'home') { A.atHome(); A.ui.open('result', false); } }); } } }
    return R.out(r.state(me));
  }
  // the podium is known: the first three have finished, or the race is closed
  get known() { const r = this.R.race; let n = 0; for (const q of r.karts) if (q.done) n++; return r.phase === 'over' || n >= Math.min(3, r.n); }
  // He only waits: for the wave, in his box, on the page after the race. Then time may run faster, and nothing is left out: with the button held, on a phone after one tap, and by itself on the page
  get idle() { const R = this.R, r = R.race; if (R.net || !r) return 0; const p = R.part; if (R.phase === 'home') return this.waits && !this.known ? 2 : 0; if (R.phase !== 'day' || this.A.ui.page) return 0; return p === P.pits && D.order(r.K).indexOf(R.me) > 1 || p === P.box && r.box(R.me).in && r.K.some(w => !w.gone && w.p !== P.box) ? 1 : 0; }
  times() { const w = this.idle; if (!w) { this.fast = false; return 1; } return w === 2 || this.fast || this.A.input.holds('B') ? 5 : 1; }
  // the button on the glass of a phone
  get pill() { return this.R.phase === 'back' ? 'Skip to the podium' : this.idle === 1 ? this.fast ? 'Normal speed' : 'Speed up' : ''; }
  tap() { if (this.R.phase === 'back') this.skip(); else if (this.idle === 1) this.fast = !this.fast; }
  // held by the brake while the engine may answer: before the wave, and at a slow start
  held() { const r = this.R.race, a = r.day.a[this.R.me]; return r.part(this.R.me) === P.pits || r.w.go && a.slow > 0; }
  sits(k) { const c = k.cmd; c.steer = 0; c.thr = 0; c.brk = .6; k.rev = 0; }
  out(s) { const g = this.A.game, k = this.R.mine.kart; s.gate = g.yard.in.a; s.gout = g.yard.out.a; s.pit = g.pitF; s.pz = k.pz; s.aim = k.aim || 0; s.part = this.R.part; s.hold = 0; s.wait = this.R.phase === 'day' ? D.order(this.R.race.K).length : 0; s.way = g.way; s.lane = g.lane; s.trial = false; /* the man at the lanes hears of everybody who comes in, also of people at other computers: for them there is no event `lane`, only the state */ { const r = this.R.race, F = this.A.world.people; if (F && r && r.K) { const q = this.sl && this.sl.r === r ? this.sl : (this.sl = { r, a: [] }); for (const w of r.K) if (w.p === P.in && w.lane && !w.gone && q.a[w.i] !== w.lane) { q.a[w.i] = w.lane; const z = r.karts[w.i].kart.z; F.lane(z[0], z[1], w.lane); } } } if (this.R.phase === 'home') s.mode = 'pit'; }
  wheel() { const R = this.R, p = R.part, q = R.mine; return !q.kart.pz && !(q.marshal > 0) && (p === P.warm || p === P.quali || p === P.set && !R.race.box(R.me).show || p === P.race && !q.done || p === P.back); }
  // the marshal; in the pits back onto the way, standing. 'pit' = nothing has to be said
  help() {
    const R = this.R, r = R.race, p = R.part, me = R.me, q = R.mine, k = q.kart, z = k.z; if (!R.live || p === P.pits || p === P.box || r.phase === 'grid' || q.marshal > 0) return false; R.stuck = R.wrong = 0; if (!k.pz) return r.help(me);
    const way = this.A.game.way, f = foothold(k, way, way === 'out' && z[0] < -61.4 ? 0 : this.A.game.lane, [...this.A.game.yard.still, ...this.cars]), S = r.S[me]; k.place(f.x, f.y, f.h, 0); r.base[me] = Math.round((S - k.loc.S) / L) * L; r.S[me] = r.base[me] + k.loc.S; q.body.reset(); q.dc = 0; r.con.wake(); this.A.input.law.reset(0); this.cut(); return 'pit';
  }

  // ---------------------------------------------------------------- parked, podium, once more
  home() { const R = this.R, H = this.A.hud; if (R.phase === 'home') return; R.phase = 'home'; this.hT = 0; if (this.jump) { this.jump = false; this.hT = .6; this.A.atHome(); } this.shown = this.waits = false; this.step = ''; H.untoast(); H.unpop(); this.A.input.rumble.stop(); }
  // he does not want to drive the lap back
  skip() {
    const R = this.R, N = R.net, there = () => R.part === P.parked; if (R.phase !== 'back') return; this.A.fade(() => { if (R.phase !== 'back') return; if (N) { this.jump = true; N.home(); return; } R.race.seat(R.me); this.A.atHome(); this.home(); this.hT = .6; }, N ? () => R.phase === 'back' && !there() : null);          // online the server says in which lane, and the picture stays dark until then
  }
  // where everybody stands now, one behind the other: who is still on his way is put there
  places() {
    const r = this.R.race, K = r.K, S = []; for (let i = 0; i < r.n; i++) if (K[i].p !== P.parked) r.seat(i); for (let i = 0; i < r.n; i++) S.push({ lane: K[i].lane || 3, place: K[i].place || 1, y: K[i].y }); const over = [], N = [0, 0, 0, 0];
    for (let l = 1; l < 4; l++) for (const s of S.filter(s => s.lane === l).sort((a, b) => a.place - b.place || b.y - a.y)) { s.place = Math.max(N[l] + 1, s.place); if (s.place > 8) over.push(s); else N[l] = s.place; } for (const s of over) { let l = 1; for (let j = 2; j < 4; j++) if (N[j] < N[l]) l = j; s.lane = l; s.place = ++N[l]; } return S;
  }
  // Alone against the computer the places in the lanes are dealt out new for every race, and he always goes out among the first four
  fresh(n) { return D.seats(n, 1 + Math.floor(this.A.rnd() * 9e5), { lane: 3, place: 1 + Math.floor(this.A.rnd() * Math.min(4, n)) }); }
  // where the karts stand on the start page after a race: where they have parked, unless he would be the fifth or later to leave
  after() { const S = this.places(), K = S.map(s => ({ p: P.pits, lane: s.lane, place: s.place })); return D.order(K).indexOf(this.R.me) > 3 ? this.fresh(S.length) : S; }
  // from the result page the next day begins in new places; before the lights again from where this one began; in the race once more from the lights, everybody in his box
  again() {
    const R = this.R, A = this.A; A.fade(() => {
      const r0 = R.race; if (!r0) return; A.ui.close(); if (R.phase === 'race') { const o = R.o; A.game.yard.shut(); R.seed = (R.seed * 7 + 13) % 900001; this.zero(); const r = new Race({ karts: R.field, mode: 'race', day: { yard: A.game.yard, home: true }, laps: o.laps, seed: R.seed, grid: R.gridOrder, close: o.close === false ? false : undefined }); this.look(r); this.race(r); A.view(A.cfg.view); this.cut(); return; }
      const S = R.phase === 'day' ? this.seats0 : this.fresh(R.race.n), F = R.field; this.seed = (R.seed * 7 + 13) % 900001; R.stop(); R.field = F; A.game.park(S[0]); this.make(S); A.day(true);
    });
  }

  // ================================================================ displays
  // the light on the ground: his box from 60 m on, and until the lights are on
  boxes(dt, r, p) {
    const W = this.A.world.boxes, b = p === P.set || p === P.box ? r.box(this.R.me) : null, lamps = r.mode === 'race' && r.phase === 'grid'; let a = 0; if (b && b.show) { a = sst((RULE.show - b.d) / 14); this.b = b; } else if (lamps && this.b) a = 1 - sst((r.t - .6) / 1.2); this.bT = a;
    this.near = b && b.show ? this.metres(b, r) : null; if (W) W.set(a > 0 ? { place: this.b.place, n: r.n, a, tone: b ? this.near ? this.near.tone : 0 : this.slow ? 2 : 1, far: b && b.how !== 1 ? sst((b.d - 5) / 5) : 0, wall: b && b.d > 0 && b.how !== 1 ? 1 : .55 } : null);
  }
  // metres from the nose to the front line of his box: { t, u, tone, line }
  metres(b, r) {
    const d = b.d, a = Math.abs(d), v = this.R.mine.kart.v, o = { t: a.toFixed(a < RULE.two ? 2 : a < RULE.one ? 1 : 0), u: 'm', tone: 0, line: '', in: !!b.in }; const wide = Math.abs(b.side) > RULE.side, way = b.side > 0 ? 'Further to the right' : 'Further to the left'; if (b.how === 1) { o.tone = 1; o.line = b.in ? this.others(r) : v > .3 && d < .6 ? 'Stop' : ''; } else if (d < -RULE.free) { o.tone = 2; o.line = v < .5 ? 'Over the line. Hold the brake to roll back' : 'Over the line'; } else if (b.how === 3) { o.tone = 3; o.line = wide ? way : 'Straighten up'; } else if (d < 14 && wide) o.line = way; else if (b.how === 4 || d < 6 && d > RULE.deep && v < .3) o.line = 'Roll up to the line'; return o;
  }
  others(r) { let n = 0; for (const w of r.K) if (!w.gone && w.p !== P.box) n++; return n ? `${ONES(n)} still to come` : 'All on the grid'; }
  // the one line at the lights that says why his throttle opens later
  get why() { const e = this.slow; return e ? `${e.d === null || e.d === undefined ? 'Not in your box' : `${e.d.toFixed(2)} m over your line`}: ${e.sec.toFixed(1)} s late` : ''; }
  title() { return ['In the pits', 'In the pits', 'In the pits', 'Warm-up lap', 'Qualifying', 'To the grid', 'To the grid', 'The race', 'Lap back', 'Lap back', 'Result'][Math.max(0, this.R.part)]; }
  // m = what hud.js draws in this picture, v = what is switched on for it, show = the player's own switches
  hud(m, v, show, off) {
    const R = this.R, r = R.race, p = R.part, T = show.time && !off, big = this.big > 0; m.near = off ? null : this.near; m.step = off || R.phase === 'home' ? '' : this.step; m.word = m.wordB = m.under = ''; m.soft = false; if (p === P.race && R.phase === 'race') return; m.flag = false; m.lastT = ''; m.gaps = []; m.call = p === P.warm || p === P.quali ? m.call : null; v.time = v.place = v.laps = v.delta = false;
    if (p === P.warm) { v.time = T; m.clock = null; m.word = 'Warm-up lap'; m.wordB = 'The next lap decides your place'; } else if (p === P.quali) { v.time = T; m.clock = null; m.tag = 'Qualifying lap'; }
    else if (p === P.set || p === P.box) { const b = r.box(R.me); v.place = show.place && !off && !big; v.laps = v.place; m.place = b.place; m.count = R.count; m.under = this.time || 'No lap time'; m.soft = !b.final; } else if (p >= P.back || R.mine.done) { v.place = show.place && !off && !(this.A.hud.popT > 0); m.place = R.place || R.mine.place; m.count = R.count; m.flag = !off && v.place && this.sT > 4.6; }
  }
}
