// Steering wheels with pedals. A wheel is not a stick: the wheel in the picture stands exactly like the one in the hands, nothing is bent, slowed down or smoothed on the way.
// The set-up measures the range, the middle and both pedals once, so it does not matter what the software of the wheel is set to. Runs in node too.
// No real wheel was available: everything here was tried with simulated ones only (test/fakewheel.js).
import { Pad, vendorOf } from './input.js';
import { DT, a as LF, clamp, sst } from './phys.js';

// ------------------------------------------------------------------ is it a wheel, and which one?
// Fanatec and Moza only make wheels and what belongs to them. Thrustmaster and Logitech also make gamepads: there the product number decides (from the lists of SDL, the Linux drivers and a driver database) or a word in the name. A wrong guess only opens the set-up page once
const LOGI = ['c24f', 'c260', 'c261', 'c262', 'c266', 'c267', 'c268', 'c269', 'c26d', 'c26e', 'c272', 'c293', 'c294', 'c295', 'c298', 'c299', 'c29a', 'c29b', 'ca03', 'ca04'];
const THRU = ['b653', 'b654', 'b65d', 'b65e', 'b664', 'b668', 'b669', 'b66a', 'b66d', 'b66e', 'b66f', 'b677', 'b67f', 'b689', 'b691', 'b692', 'b696', 'b69a', 'b69c', 'b69d'];
const WORDS = /wheel|racing|\bracer\b|driving force|\bg2[579]\b|\bg92[03]\b|\bt(80|128|150|248|300|500|598|818)|\btmx|\btx\b|t-gt|ts-pc|ts-xw|fanatec|\bcsl|clubsport|moza|simucube|simagic|cammus|asetek/, NOT = /gamepad|joystick|hotas|flight|throttle|16000|handbrake|shifter|pedals?\b/;
// so far these turn at most: all Logitech wheels, the T248 and the TX
const MOST = (id) => { const [v, p] = vendorOf(id.toLowerCase()); return v === '046d' || v === '044f' && /^b6(64|69|96|9a|9d)$/.test(p) ? 900 : 1080; };
// to the right = + on every wheel of these makers and on everything that Windows shows as an Xbox device: whoever turns left first has not made a mistake
const RIGHT = (g) => g.mapping === 'standard' || isWheel(g.id) && ['046d', '044f', '0eb7', '346e'].includes(vendorOf(g.id.toLowerCase())[0]);
// they also find their middle by themselves: it is 0. So this is the least that can be a quarter turn; somebody who first straightens a wheel that stood turned has not answered yet
const LEAST = (g) => ['0eb7', '346e'].includes(vendorOf(g.id.toLowerCase())[0]) ? .05 : 135 / MOST(g.id);
export function isWheel(id = '') { const t = id.toLowerCase().replace(/standard gamepad/g, ''), [v, p] = vendorOf(t); return v === '046d' && LOGI.includes(p) || v === '044f' && THRU.includes(p) || !NOT.test(t) && (WORDS.test(t) || v === '0eb7' || v === '346e' || v === '044f' && p.startsWith('b6')); }      // a known number counts more than any word: Firefox writes "Unknown Gamepad" when it cannot read the name
// a set-up belongs to maker and product number: the text around them changes with the socket, the browser and the driver
const KEY = new Map();
export function keyOf(id = '') { let k = KEY.get(id); if (k === undefined) { const [v, p] = vendorOf(id.toLowerCase()); k = v && p ? `${v}:${p}` : id.toLowerCase().replace(/\s+/g, ' ').trim(); KEY.set(id, k); } return k; }
const val = (b) => !b ? 0 : typeof b === 'number' ? b : Math.max(b.value || 0, b.pressed && !(b.value > 0) ? 1 : 0);
const here = (list, key) => { for (const g of list) if (g && g.connected !== false && keyOf(g.id) === key) return g; return null; };
// second USB devices (pedals) that belong to one of the wheels
export function partsOf(W) { const s = new Set(); for (const id in W) for (const p of W[id].parts || []) if (p.id) s.add(p.id); return s; }
// a set-up can only be used when the device still has these axes and buttons (a switch on the wheel can change them)
export function fits(set, g) { if (!set || !set.parts || !(set.ax < g.axes.length)) return false; const m = set.parts[0].map; for (const k in m) { const c = k === 'hat' ? ['a', m.hat] : m[k]; if (c[1] >= (c[0] === 'a' ? g.axes.length : g.buttons.length)) return false; } return true; }

// ------------------------------------------------------------------ a wheel that has been set up. Same shape as a Pad, so that everything else works with it
// set = { v, ax, mid, dir, deg, q, parts: [{ id: '' = the wheel itself or the key of a second device, map }] }: hand angle = (axis - mid) * dir * deg / 2, q = last bit of the axis
export const FREE = .02, WAKE = .05;                      // free travel at both ends of a pedal; share of its way that a pedal has to move once before it counts
const pedal = (u) => u <= FREE ? 0 : u >= 1 - FREE ? 1 : (u - FREE) / (1 - 2 * FREE);
// Browsers show 0 until an axis moves for the first time. A pedal that rests at +1 or -1 would then look half pressed, so it counts as released until it has moved. The same again when it was away
class Foot {
  constructor(c) { this.c = c; this.at = -1; this.first = 0; this.on = false; }
  read(g) {
    if (!g) { this.at = -1; return 0; } const c = this.c; if (c[0] === 'b') return pedal(val(g.buttons[c[1]])); const x = g.axes[c[1]], way = c[3] - c[2]; if (typeof x !== 'number') return 0;
    if (this.at !== g.index) { this.at = g.index; this.first = x; this.on = false; } if (!this.on) { if (Math.abs(x - this.first) <= WAKE * Math.abs(way)) return 0; this.on = true; } return pedal((x - c[2]) / way);
  }
}
export class Wheel {
  constructor(index) { this.index = index; this.hub = true; this.kind = this.how = 'wheel'; this.id = ''; this.gp = null; this.set = null; this.map = null; this.part = []; this.v = {}; this.deg = this.thr = this.brk = 0; this.act = this.busy = 0; this.missing = false; this.h = null; this.way = 0; this.ref = null; }
  bind(gp, os, set, list, all) {
    this.gp = gp; this.id = gp.id;
    if (this.set !== set) { this.set = set; this.h = this.ref = null; this.map = set.parts[0].map; this.part = set.parts.map(p => { const { RT, LT, ...m } = p.map; return { key: p.id, pad: new Pad(-1), map: m, g: null, thr: RT ? new Foot(RT) : null, brk: LT ? new Foot(LT) : null }; }); this.v = this.part[0].pad.v; }
    this.missing = false; for (const p of this.part) { let g = p.key ? here(list, p.key) : gp; if (!g && all) try { g = here(all() || [], p.key); } catch (e) { g = null; } p.g = g; if (g) p.pad.bind(g, os, p.map); else { p.pad.id = ''; this.missing = true; } }
  }
  // the hand angle in degrees, right = +. A last bit that flickers between two neighbours is held; every real movement passes in the same picture
  turn(x) { const h = this.h; if (h === null || x !== h && !(Math.abs(x - h) < this.set.q * 1.5 && (x - h) * this.way < 0)) { this.way = h === null ? 0 : Math.sign(x - h); this.h = x; } return (this.h - this.set.mid) * this.set.dir * this.set.deg / 2; }
  read() {
    const x = this.gp.axes[this.set.ax], v = this.v; let act = 0; this.deg = this.turn(typeof x === 'number' ? x : this.set.mid); this.thr = this.brk = 0;
    for (const p of this.part) { const w = p.pad.v; if (p.g) p.pad.read(); else for (const k in w) w[k] = 0; if (w !== v) for (const k in v) if (w[k] > v[k]) v[k] = w[k]; if (p.thr) this.thr = Math.max(this.thr, p.thr.read(p.g)); if (p.brk) this.brk = Math.max(this.brk, p.brk.read(p.g)); }
    v.lx = v.ly = v.rx = v.ry = 0; v.RT = this.thr; v.LT = this.brk; for (const k in v) if (v[k] > .5) act = 1; if (this.thr > .3 || this.brk > .3) act = 1;
    if (this.ref === null) this.ref = this.deg; if (Math.abs(this.deg - this.ref) > 12) { this.ref = this.deg; act = 1; } return act;      // a wheel that merely stands turned is not in use
  }
}

// ------------------------------------------------------------------ the set-up: one question after the other, measured on every device that is connected
const RANGES = [180, 240, 270, 360, 540, 720, 900, 1080];
// nobody turns exactly 90 degrees: a usual range is taken when the measurement is close to it, otherwise what was measured
export function rangeOf(d, most = 9999) { let b = 0, e = .13; for (const r of RANGES) { const q = Math.abs(Math.log(d / r)); if (q < e && r <= most) { e = q; b = r; } } return b || Math.round(d); }
const HOLD = .8, MOVED = .05, PRESS = .35;                // seconds to hold a quarter turn; the least movement that counts as turning, as pressing (axis units)
// the steps in which an axis reports = the coarsest grid on which every value lies that has been seen. The smallest difference proves nothing: somebody who turns quickly skips steps
const GRIDS = []; for (let b = 6; b < 15; b++) GRIDS.push(2 ** b - 2, 2 ** b - 1, 2 ** b);
// one axis while it is watched: home = the place where it has stood longest (at rest), b = where it rests, x0 and f = where it was when the question came (f = its first real value), s and t = still at s for t seconds
class Axis {
  constructor(x) { this.x = this.s = this.b = this.home = this.x0 = this.f = x; this.t = this.best = this.sum = this.n = this.mid = this.seen = this.far = this.still = 0; this.even = false; this.grid = GRIDS; this.raw = this.slept = x === 0; this.hat = Math.abs(x) > 1.05; this.jump = false; }
  see(x, dt, tol) {
    const d = Math.abs(x - this.x); if (Math.abs(x) > 1.05) this.hat = true; if (d > 1e-6) { if (x !== 0) { this.seen++; this.grid = this.grid.filter(n => { const k = (x + 1) / 2 * n; return Math.abs(k - Math.round(k)) < .02; }); } if (Math.abs(x) > .02 && Math.abs(x) < .98) this.mid++; }
    if (this.raw && x !== 0) { this.raw = false; this.f = x; if (Math.abs(x) > .8) { this.b = this.home = this.s = this.f = x; this.best = this.t = this.sum = this.n = 0; this.jump = true; } }      // 0 was only shown because nothing had moved yet: this is the real place
    this.x = x; this.far = Math.max(this.far, Math.abs(x - this.f)); if (this.far < .004) this.still += dt; if (Math.abs(x - this.s) > tol) { this.s = x; this.t = this.sum = this.n = 0; } this.t += dt; this.sum += x * dt; this.n += dt; if (!this.raw && this.t > this.best) { this.best = this.t; this.home = this.s; }
    if (this.jump && Math.abs(x) < .03 && this.t > .2) { this.jump = false; this.b = this.home = 0; this.best = this.t; }      // it does rest at 0 after all (two pedals on one axis, pressed very fast)
  }
  start() { this.b = this.raw ? this.x : this.home; this.x0 = this.f = this.x; this.mid = this.far = this.still = 0; this.s = this.x; this.t = this.sum = this.n = 0; }
  get step() { return this.seen < 12 ? 0 : 2 / (this.grid[0] || 65535); }
  get mean() { return this.n > 0 ? this.sum / this.n : this.x; }
}
export const ASK = {
  find: ['Press any button on the wheel', 'The browser only sees a wheel after a button is pressed.'],
  turn: ['Turn the wheel a quarter turn to the right', 'The top of the wheel then points to the right. Hold it there.'], middle: ['Back to the middle', 'Straight ahead, and hold it for a moment.'],
  more: ['Once more, a full quarter turn to the right', 'Until the top of the wheel points exactly to the right. Hold it there.'],
  left: ['Now turn it to the right', 'That looked like a turn to the left. Back to the middle first, then turn the top of the wheel to the right and hold it.'],
  RT: ['Press the throttle all the way down', 'And hold it.'], LT: ['Press the brake all the way down', 'As hard as you would in the kart, and hold it.'], up: ['Now let it go', 'Let the pedal come all the way up.'],
  A: ['Pick a button for Start', 'Press it now. While you drive, the same button puts you back on the track.'], MENU: ['Pick a button for Pause', 'Press it now. In the menus it goes back.'], Y: ['Pick a button for Camera', 'Press it now.'],
  UP: ['Press up on the D-pad', 'It moves you through the menus. No D-pad? Press the button you want for up.'], DOWN: ['And now down', ''], LEFT: ['And now left', ''], RIGHT: ['And now right', ''],
  dead: 'Nothing happens? Put the switch on the wheel to PC, or if it has no PC, try the other position. The software of its maker has to be installed.',
  check: ['Your wheel is ready', 'Turn it and press the pedals: the picture follows you.'], round: 'Turn it and press the pedals: the picture follows you.<br>Does it turn the other way? Do it again.',      // round: only for makers we do not know. An axis that counts the other way round and somebody who turns left first look the same as a usual wheel
};
const CROSS = ['UP', 'DOWN', 'LEFT', 'RIGHT'], KEYS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'VIEW', 'MENU', 'LS', 'RS', ...CROSS];
export class Setup {
  constructor(get) { this.get = get; this.reset(); }
  reset() { this.dev = new Map(); this.t = this.p = this.good = this.v = 0; this.dt = 0; this.need = ['turn', 'middle', 'RT', 'LT', 'A', 'MENU', 'Y', 'UP']; this.done = []; this.k = 'find'; this.up = this.w = this.press = this.set = this.wheel = null; this.key = ''; this.std = false; this.twice = 0; this.left = null; this.said = false; this.way = 0; this.ctl = {}; this.used = new Set(); }
  get ask() { const q = ASK[this.up ? 'up' : this.k === 'turn' ? this.left ? 'left' : this.twice ? 'more' : 'turn' : this.k]; return this.dead ? [q[0], ASK.dead] : this.k === 'check' && this.w && !this.w.sure ? [q[0], ASK.round] : q; }
  // nothing arrives: set to a console, or without the software of the maker, the browser sees no wheel at all or one that does not move
  get dead() { if (this.k === 'find') return this.t > 7; if (this.k !== 'turn' || this.left || this.twice || this.t < 9) return false; for (const d of this.dev.values()) { const m = isWheel(d.id) ? .01 : MOVED; for (const a of d.a) if (!a.hat && (a.even || a.far > m)) return false; } return true; }
  // some programs show the same wheel a second time, as an Xbox device: that one is not offered a set-up of its own
  get twins() { return !this.w ? [] : [...this.dev.values()].filter(d => d.i !== this.w.i && isWheel(d.id) && keyOf(d.id) !== this.key).map(d => keyOf(d.id)); }
  // coarse steps, more than 2 degrees each: many wheels report like that while they are set to a console
  get coarse() { const s = this.set; return !!s && s.q * s.deg / 2 > 2; }
  get canSkip() { return !this.up && !['find', 'turn', 'middle', 'check'].includes(this.k); }
  list() { try { return [...this.get() || []].filter(g => g && g.connected !== false && (g.axes.length || g.buttons.length)); } catch (e) { return []; } }
  // next question. Everything is compared with the state at this moment. A cross that shows itself (an axis that rests beyond 1) needs no question
  next() {
    if (this.k !== 'find') this.done.push(this.k); if (this.need[0] === 'UP') for (const D of this.dev.values()) if (!this.ctl.hat) { const j = D.a.findIndex(a => a.hat); if (j >= 0) { this.ctl.hat = { i: D.i, c: j }; this.used.add(`${D.i}a${j}`); this.need.shift(); } }
    this.k = this.need.shift() || 'check'; this.up = this.press = null; this.t = this.p = this.v = 0; for (const D of this.dev.values()) { for (const a of D.a) a.start(); D.b0 = D.b.slice(); } if (this.k === 'check') this.finish(); this.good = .3;
  }
  skip() { if (!this.canSkip) return false; if (CROSS.includes(this.k)) this.need = this.need.filter(k => !CROSS.includes(k)); this.next(); return true; }
  // the layout was known (std): measure the pedals and buttons all the same
  byHand() { this.std = false; this.need = ['RT', 'LT', 'A', 'MENU', 'Y', 'UP']; this.done = ['turn', 'middle']; this.k = 'find'; this.next(); }
  // looks at every device; true when another question is on the screen
  tick(dt) {
    const L = this.now = this.list(), k0 = this.k + !!this.up; this.dt = dt = Math.min(dt, .1); this.t += dt; this.good = Math.max(0, this.good - dt); const seen = new Set();
    for (const g of L) {
      seen.add(g.index); let D = this.dev.get(g.index); if (!D || D.id !== g.id) { D = { id: g.id, i: g.index, a: [], b: [], b0: Array.from(g.buttons, val), g }; this.dev.set(g.index, D); } D.g = g; D.b = Array.from(g.buttons, val);
      for (let j = 0; j < g.axes.length; j++) { const x = g.axes[j], A = D.a[j] || (D.a[j] = new Axis(x)); A.see(x, dt, this.k === 'turn' ? Math.max(.004, .06 * Math.abs(x - A.f), 1.3 * A.step) : this.k === 'middle' ? Math.max(.003, .05 * this.w.go, 1.3 * A.step) : this.k === 'RT' || this.k === 'LT' ? this.t > 2.5 ? .14 : .05 : .02); }
    }
    for (const i of this.dev.keys()) if (!seen.has(i)) this.dev.delete(i); if (this.w && !this.dev.has(this.w.i)) { this.reset(); return true; }      // the wheel was unplugged: from the beginning
    if (this.k === 'find') { if (L.length) this.next(); } else if (this.k === 'check') this.live(); else if (this.good > 0) { /* a moment to see that it has worked */ } else if (this.k === 'turn') this.quarter(); else if (this.k === 'middle') this.middle(); else if (this.k === 'RT' || this.k === 'LT') this.foot(); else this.button();
    return k0 !== this.k + !!this.up;
  }
  // which axis turns? The one that has moved most and passes through the values in between (a cross jumps, a pedal lies at one end)
  quarter() {
    const L = this.left; if (L && !L.back) { const d = this.dev.get(L.i), a = d && d.a[L.j]; if (!a) this.left = null; else if ((L.at - a.x) * Math.sign(L.at - L.f) > .35 * Math.abs(L.at - L.f)) L.back = true; else { this.p = 0; a.t = a.sum = a.n = 0; return; } }      // asked again: first away from the old place
    // an unknown wheel that stood turned is straightened first: where it then stops, close to 0, is where it rests. Believed once
    const even = (a) => !a.even && !a.hat && a.far > MOVED && Math.abs(a.f) < .9 && Math.abs(a.x) < Math.min(.16, .4 * Math.abs(a.f)); if (!L) for (const d of this.dev.values()) if (!RIGHT(d.g)) for (const a of d.a) if (even(a) && a.t > .25) { a.even = true; a.f = a.x; a.far = 0; a.still = 1; }
    let A = null, D = null, j = -1, m = MOVED; for (const d of this.dev.values()) { const own = RIGHT(d.g); d.a.forEach((a, i) => { const st = own && !i, q = !st ? Math.abs(a.x - a.f) : a.far > .01 ? Math.abs(a.x) : 0; if (!a.hat && (st || Math.abs(a.f) < .9 && a.mid > 2) && q > m) { m = q; A = a; D = d; j = i; } }); }      // a known wheel counts from 0, wherever it stood when the page opened
    if (!A) { this.p = 0; return; } const f = A.f, sure = RIGHT(D.g); if (sure ? Math.abs(A.x) < LEAST(D.g) : L && (A.x - L.at) * Math.sign(L.f - L.at) > .35 * Math.abs(L.at - L.f) && (A.x - L.f) * Math.sign(L.f - L.at) < (A.t > 2 ? .2 : .5) * Math.abs(L.at - L.f) || !sure && L && Math.abs(A.x) < .3 * Math.abs(L.at)) { this.p = 0; return; }      // stands in the middle, or close to 0 as nearly every wheel does there. If the wheel stood turned at the beginning, right of the middle is only a little beyond that place: held for 2 s it counts
    if (!sure && !L && even(A)) { this.p = 0; return; }
    this.p = clamp(A.t / HOLD, 0, 1); if (A.t < HOLD) return; const from = sure && !j && Math.abs(f) > .3 * LEAST(D.g) ? 0 : f, wrong = sure ? A.mean < 0 : A.mean < f;
    if (wrong && !sure && (!this.said || this.way && Math.sign(A.mean - f) !== this.way)) { this.said = true; this.way = 0; this.left = { i: D.i, j, f, at: A.mean, back: false }; this.need.unshift('turn'); this.k = 'find'; this.next(); A.f = f; return; }      // to the left, or an axis that counts the other way round: asked once more, the same answer again is believed
    this.way = Math.sign(A.mean - f); this.w = { i: D.i, ax: j, from, slept: A.slept || A.still < .25, at: A.mean, go: Math.abs(A.mean - from), sure }; this.left = null; this.next();
  }
  get A() { const D = this.w && this.dev.get(this.w.i); return D ? D.a[this.w.ax] : null; }
  middle() {
    const w = this.w, A = this.A, x = A.x; if ((x - w.at) * Math.sign(w.at - w.from) > .12 * w.go && Math.abs(x) > Math.abs(w.at)) { this.done.pop(); this.need.unshift('middle'); this.k = 'turn'; this.p = 0; A.f = w.from; A.mid = 9; A.t = A.sum = A.n = 0; return; }      // it was only a pause on the way to the right
    if (Math.abs(x - w.at) < Math.max(MOVED, .3 * w.go)) { this.p = 0; A.t = A.sum = A.n = 0; return; } const T = w.sure && Math.abs(x) > .3 * Math.abs(w.at) ? 3 : Math.abs(x - w.from) < .15 * w.go ? .45 : 1.2; this.p = clamp(A.t / T, 0, 1); if (A.t < T) return;      // back where it came from: sure at once
    const go = w.at - A.mean, d = 180 / Math.abs(go), g = this.dev.get(w.i).g, most = MOST(g.id);
    if (d > most * 1.13 && !(this.twice && Math.abs(Math.log(d / this.twice)) < .15)) { this.twice = d; this.done = []; this.need.unshift('turn', 'middle'); this.k = 'find'; this.w = null; this.next(); return; }      // hardly any wheel turns that far: he stopped too early. Asked once more, the same answer again is believed
    w.deg = rangeOf(d, most > 900 || this.twice ? 9999 : 900); w.seen = Math.round(d); w.dir = w.sure ? 1 : Math.sign(go); w.q = A.step; this.used.add(`${w.i}a${w.ax}`);
    // the middle: hands are a few degrees off, wheels that find their middle themselves are not. It is 0 when it is close, or when the wheel rested at 0 before anybody touched it; a wheel that rested a little beside 0 has its middle there
    const M = Math.abs(A.mean) * w.deg / 2, F = Math.abs(w.from) * w.deg / 2; const dull = w.q > .003, near = !w.slept && Math.abs(A.mean - w.from) * w.deg / 2 < 6 ? w.from : A.mean; w.mid = M < (w.sure && !dull ? 12 : dull ? 1.5 : w.slept ? 5 : 3) || !dull && !w.slept && M < 8 && F < 2.5 ? 0 : near;      /* a good wheel finds its own middle: nobody holds it that exactly. One with 8 bits does not */ if (g.mapping === 'standard' && g.buttons.length > 15) { this.std = true; this.need = []; } this.next();      // the layout is known: only the range had to be measured
  }
  // the wheel in the picture while the questions run
  get deg() { const w = this.w, A = this.A; if (!A) return 0; if (w.deg) return (A.x - w.mid) * w.dir * w.deg / 2; const c = Math.abs(w.from) < .3 * Math.abs(w.at) ? w.from : 0; return w.sure ? (A.x) / (Math.abs(w.at) || 1) * 90 : (A.x - c) / (w.at - c || 1) * 90; }
  // a pedal: first held at its end, then let go. Both ends are measured, so rest at +1, -1 or 0 is all the same, and two pedals on one axis work too
  foot() {
    const U = this.up; if (U) {
      const D = this.dev.get(U.i); if (!D) { this.up = null; return; } if (U.c[0] === 'b') { this.v = D.b[U.c[1]] || 0; if (this.v < .3) this.take(U.c, U.i); return; }
      const A = D.a[U.c[1]]; this.v = clamp((A.x - A.b) / (U.end - A.b || 1), 0, 1); if (Math.abs(A.x - U.end) > PRESS && A.t > .25) this.take(['a', U.c[1], A.mean, U.end], U.i); return;
    }
    const o = this.k === 'LT' && this.ctl.RT, both = (key, a, q) => o && o.key === key && Math.abs(o.c[2]) < .3 && q * (o.c[3] - o.c[2]) < 0; let A = null, D = null, j = -1, m = PRESS;      // two pedals on one axis: it rests in the middle and goes the other way
    for (const d of this.dev.values()) d.a.forEach((a, i) => { const q = a.x - a.b, key = `${d.i}a${i}`; if (a.hat || a.raw || Math.abs(q) <= m || this.used.has(key) && !both(key, a, q)) return; m = Math.abs(q); A = a; D = d; j = i; });
    if (A) { this.v = 1; this.p = clamp(A.t / .4, 0, 1); if (A.t > .4) { this.up = { i: D.i, c: ['a', j], end: A.mean }; this.p = 0; A.t = A.sum = A.n = 0; } return; } this.p = this.v = 0; let on = null;
    for (const d of this.dev.values()) d.b.forEach((v, i) => { if (v < .5) d.b0[i] = 0; else if (v > .9 && (d.b0[i] || 0) < .5 && !this.used.has(`${d.i}b${i}`) && !d.a.some((a, j) => !a.hat && !a.raw && !this.used.has(`${d.i}a${j}`) && Math.abs(a.x - a.b) > .03)) on = on || { i: d.i, c: ['b', i], end: 1 }; });      // no pedal moved: a paddle, or a trigger that the browser shows as a button. In console mode a pedal also presses a button: then the axis counts
    if (!on) this.press = null; else if (!this.press) this.press = { t: 0 }; else if ((this.press.t += this.dt) > .3) { this.up = on; this.press = null; }
  }
  // two pedals on one axis rest in the middle, even if the other foot lies on its pedal a little
  take(c, i) { const key = `${i}${c[0]}${c[1]}`; this.used.add(key); if (c[0] === 'a') { if (Math.abs(c[2]) < .08) c[2] = 0; const A = this.dev.get(i).a[c[1]]; A.home = c[2]; A.best = 1e9; } this.ctl[this.k] = { i, key, c }; this.next(); }
  // buttons and the cross. The cross is one axis that jumps (Windows, Mac), two axes (Linux) or four buttons (Firefox)
  button() {
    const P = this.press; if (P) {
      const D = this.dev.get(P.i); if (!D) { this.press = null; return; } const [t, j] = P.c; if (t === 'b') { if (D.b[j] > .3) return; if (this.k === 'UP') this.need.unshift('DOWN', 'LEFT', 'RIGHT'); return this.take(P.c, P.i); }
      const x = D.a[j].x; if (x > 1.05) { this.ctl.hat = { i: P.i, c: j }; this.used.add(`${P.i}a${j}`); return this.next(); } if (Math.abs(x) > .2 || D.a[j].hat) return;
      const s = Math.sign(P.x), up = this.k === 'UP'; this.ctl[up ? 'DOWN' : 'RIGHT'] = { i: P.i, c: ['a', j, 0, -s] }; if (up) this.need.unshift('LEFT'); else this.need = this.need.filter(k => !CROSS.includes(k)); return this.take(['a', j, 0, s], P.i);
    }
    for (const D of this.dev.values()) {
      for (let i = 0; i < D.b.length; i++) if (D.b[i] > .5) { if ((D.b0[i] || 0) < .5 && !this.used.has(`${D.i}b${i}`)) { this.press = { i: D.i, c: ['b', i] }; return; } } else D.b0[i] = 0;
      if (CROSS.includes(this.k)) for (let j = 0; j < D.a.length; j++) { const a = D.a[j], x = a.x; if (this.used.has(`${D.i}a${j}`)) continue; if (a.hat ? x < 1.05 && x !== 0 : a.mid < 2 && Math.abs(x) > .95 && Math.abs(a.x0) < .1) { this.press = { i: D.i, c: ['a', j], x }; return; } }
    }
  }
  finish() {
    const w = this.w, parts = new Map([[w.i, { id: '', map: {} }]]), of = (i) => { if (!parts.has(i)) parts.set(i, { id: keyOf(this.dev.get(i).id), map: {} }); return parts.get(i).map; };
    if (this.std) KEYS.forEach((k, i) => { of(w.i)[k] = ['b', i]; }); else for (const k in this.ctl) if (this.dev.has(this.ctl[k].i)) of(this.ctl[k].i)[k] = this.ctl[k].c;
    this.set = { v: 1, ax: w.ax, mid: w.mid, dir: w.dir, deg: w.deg, q: w.q, parts: [...parts.values()] }; { const id = this.dev.get(w.i).id; this.key = keyOf(id); if (!isWheel(id)) this.set.at = w.i; }      /* it calls itself a gamepad: a real one of the same kind beside it stays one */ this.wheel = new Wheel(w.i); this.live(); for (const p of this.wheel.part) for (const f of [p.thr, p.brk]) if (f) f.on = true;      // they have all moved by now
  }
  // the range that the software of the wheel is set to, when the picture turns more or less than the hands
  range(n) { const R = this.set.deg, a = RANGES.filter(r => n > 0 ? r > R + 1 : r < R - 1), d = n > 0 ? a[0] : a[a.length - 1]; if (d) this.set.deg = this.w.deg = d; }
  live() { const D = this.dev.get(this.w.i); if (!D || !this.wheel) return; this.wheel.bind(D.g, '', this.set, this.now || this.list()); this.wheel.read(); }
}

// ------------------------------------------------------------------ what the hands would feel. Only the signal, -1 to 1, + = pushes the wheel to the left. There is no output yet: how it reaches the motor depends on the wheel
// Side force of the front tyres behind the kingpin, the weight that the caster lifts, and knocks: joints in the concrete, tyre walls, other karts.
export const FULLNM = 18;                                 // Nm at the rim of the real kart that count as full force: the largest value of a fast lap
const EASE = .45;                                         // so much lighter when the front slides. The real kart loses only 7 %, too little to feel on a small motor
const soft = (x) => x / Math.cbrt(1 + Math.abs(x * x * x));      // straight in the middle, never beyond 1
export class Feel {
  constructor() { this.reset(); }
  reset() { this.w = 1; this.knock = 0; this.v = this.j = null; this.y = 0; }
  // once per physics step, after the kart has moved
  step(k) {
    const z = k.z, S = k.S4, F = k.FY, f = Math.abs(F[0]) + Math.abs(F[1]), s = f > 1 ? (Math.abs(F[0]) * S[0] + Math.abs(F[1]) * S[1]) / f : 0; this.w += (1 - EASE * sst(s, .95, 1.8) - this.w) * DT / .03;
    const v = z[4] + LF * z[5], d = this.v === null ? 0 : v - this.v, hit = Math.abs(d) > 3 ? 0 : d - clamp(d, -.03, .03); this.v = v;      // the front is pushed aside faster than its tyres could do it: a wall or a kart. A jump of the whole kart (put back on the track) is no knock
    const j = k.lb[0] - k.lb[1], q = this.j === null ? 0 : j - this.j; this.j = j; this.knock = clamp(this.knock + hit * 30 + q * 10 * Math.min(1, Math.abs(z[3]) / 8), -12, 12) * (1 - DT / .045);
    return this.y = soft((k.steerTorque * this.w + this.knock) / FULLNM);
  }
}
