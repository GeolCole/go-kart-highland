// Invented steering wheels for the tests. Names and layouts are the ones that browsers are said to report; no real wheel was available here.
const btn = (n) => Array.from({ length: n }, () => ({ pressed: false, touched: false, value: 0 }));
// One invented wheel for every mode of the wheels that matter most (T248, T300 RS, TX, G29, G920, G923). [S] = numbers, axes and rest of the pedals come from a public source (SDL, the Linux drivers, Oversteer, a driver database), [A] = assumed.
// On Windows the browser takes axis number = usage of the axis - 0x30 (X 0, Y 1, Z 2, Rx 3, Ry 4, Rz 5, slider 6, dial 7, cross 9), 0 until the first report, and leaves the cross at rest beyond 1.
const TM = { na: 10, steer: 0, thr: [5, 1, -1], brk: [1, 1, -1], more: { 6: 1 }, hat: [9, 1.2857], b: { A: 5, MENU: 9, Y: 3 } };      // Thrustmaster: throttle Rz, brake Y, clutch slider, released = +1
const LG = { na: 10, nb: 25, deg: 900, bits: 16, steer: 0, thr: [2, 1, -1], brk: [5, 1, -1], more: { 1: 1 }, hat: [9, 1.2857], b: { A: 0, MENU: 9, Y: 3 } };      // G29, G923 for PlayStation: throttle Z, brake Rz, clutch Y
const LX = { ...LG, nb: 11, thr: [1, 1, -1], brk: [2, 1, -1], more: { 5: 1 }, b: { A: 0, MENU: 7, Y: 3 } };      // G920, G923 for Xbox: throttle Y, brake Z, clutch Rz
const PS = { na: 10, nb: 14, deg: 900, bits: 8, steer: 0, thr: [4, -1, 1], brk: [3, -1, 1], more: { 1: .0039, 2: .0039, 5: .0039 }, dig: [7, 6], hat: [9, 1.2857], b: { A: 1, MENU: 9, Y: 3 } };      // set to PlayStation: like its gamepad, 256 steps, the pedals also press a button
const T300 = 'Thrustmaster T300RS Racing wheel (Vendor: 044f Product: b66e)';
export const WHEELS = {
  T300RS: { ...TM, id: T300, nb: 13, deg: 900, bits: 16 },                                                            // PC/PS3 position [S], order of the pedals on Windows [A]
  T300alt: { ...TM, id: T300, nb: 13, deg: 900, bits: 16, thr: [2, 1, -1], brk: [5, 1, -1], more: { 1: 1 } },          // the same, order of the Linux driver [S]
  T300F1: { ...TM, id: 'Thrustmaster T300RS Racing wheel (Vendor: 044f Product: b66f)', nb: 25, deg: 900, bits: 16 },   // with the formula rim [S]
  T300ps4: { ...PS, id: 'Thrustmaster T300RS Racing wheel (Vendor: 044f Product: b66d)' },                             // number [S], layout [A]
  TMraw: { ...TM, id: 'Thrustmaster FFB Wheel (Vendor: 044f Product: b65d)', nb: 13, deg: 900, bits: 10 },              // before the driver has woken it up: number and name [S], layout [A]
  T248: { ...TM, id: 'Thrustmaster Advance Racer (Vendor: 044f Product: b696)', na: 12, nb: 26, deg: 900, bits: 16, more: { 2: .0039, 3: .0039, 4: .0039, 6: 1, 7: -1, 8: .0039, 10: .0039 } },      // PC position [S], what the six additional axes show at rest [A]
  T248ps5: { ...PS, id: 'Thrustmaster T248 PS5 in PS5 Mode (Vendor: 044f Product: b69d)' },                            // number [S], layout [A]
  TX: { ...TM, id: 'Thrustmaster TX Racing Wheel (Vendor: 044f Product: b669)', nb: 13, deg: 900, bits: 16 },           // with its driver [S], order of the pedals on Windows [A]
  TXalt: { ...TM, id: 'Thrustmaster TX Racing Wheel (Vendor: 044f Product: b669)', nb: 13, deg: 900, bits: 16, thr: [2, 1, -1], brk: [5, 1, -1], more: { 1: 1 } },      // order of the Linux driver [S]
  G29: { ...LG, id: 'G29 Driving Force Racing Wheel (Vendor: 046d Product: c24f)' },                                   // [S]
  G29di: { ...LG, id: 'Logitech G HUB G29 Driving Force Racing Wheel USB (Vendor: 046d Product: c24f)', thr: [1, 1, -1], more: { 6: 1 } },      // if the software of the maker sorts the axes like in games [A]
  G29one: { ...LG, id: 'G29 Driving Force Racing Wheel (Vendor: 046d Product: c24f)', both: 2, more: { 1: 1, 5: -.0039 } },      // "combined pedals" switched on: throttle to -1, brake to +1, rest in the middle [S from the Linux driver]
  G29ps4: { ...PS, id: 'G29 Driving Force Racing Wheel (Vendor: 046d Product: c260)' },                                // number [S], layout [A]
  G29linux: { ...LG, id: 'Logitech G29 Driving Force Racing Wheel (Vendor: 046d Product: c24f)', na: 6, brk: [3, 1, -1], hat: null, cross: [4, 5] },
  G920: { ...LX, id: 'G920 Driving Force Racing Wheel for Xbox One (Vendor: 046d Product: c262)' },                    // [S], number of buttons [A]
  G923ps: { ...LG, id: 'G923 Racing Wheel for PlayStation 4 and PC (Vendor: 046d Product: c266)' },                    // [S]
  G923ps4: { ...PS, id: 'G923 Racing Wheel for PlayStation 4 and PC (Vendor: 046d Product: c267)' },                   // number [S], layout [A]
  G923x: { ...LX, id: 'G923 Racing Wheel for Xbox One and PC (Vendor: 046d Product: c26e)' },                          // [S], number of buttons [A]
  T150: { ...TM, id: 'Thrustmaster T150 Racing Wheel (Vendor: 044f Product: b677)', nb: 13, deg: 1080, bits: 14, hat: [9, 3.2857] },
  T300wide: { ...TM, id: T300, nb: 13, deg: 1080, bits: 16 },
  T300small: { ...TM, id: T300, nb: 13, deg: 270, bits: 16 },
  T300fox: { ...TM, id: '044f-b66e-Thrustmaster T300RS Racing wheel', nb: 13, deg: 900, bits: 16 },                    // Firefox today: the same axis numbers [S]
  T300firefox: { ...TM, id: '044f-b66e-Thrustmaster T300RS Racing wheel', na: 7, nb: 17, deg: 900, bits: 16, hat: null, b: { A: 5, MENU: 9, Y: 3, UP: 13, DOWN: 14, LEFT: 15, RIGHT: 16 } },
  xinput: { id: 'Xbox 360 Controller (XInput STANDARD WHEEL)', mapping: 'standard', na: 4, nb: 17, deg: 270, bits: 16, steer: 0, thr: ['b', 7], brk: ['b', 6], b: { A: 0, MENU: 9, Y: 3, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } },      // TX, G920, G923 set to Xbox, when Windows shows them at all: name and layout [S]
  xinput900: { id: 'Xbox 360 Controller (XInput STANDARD WHEEL)', mapping: 'standard', na: 4, nb: 17, deg: 900, bits: 16, steer: 0, thr: ['b', 7], brk: ['b', 6], b: { A: 0, MENU: 9, Y: 3, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } },
  lookalike: { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', mapping: 'standard', na: 4, nb: 17, deg: 900, bits: 16, steer: 0, thr: ['b', 7], brk: ['b', 6], b: { A: 0, MENU: 9, Y: 3, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } },      // calls itself a gamepad
  moza: { id: 'MOZA R5 Base (Vendor: 346e Product: 0004)', na: 8, nb: 40, deg: 1080, bits: 16, steer: 0, hat: [7, 1.2857], b: { A: 12, MENU: 20, Y: 4 }, feet: { id: 'CSL Elite Pedals V2 (Vendor: 0eb7 Product: 6206)', na: 3, nb: 0, thr: [0, -1, 1], brk: [1, -1, 1], more: { 2: -1 } } },
  oneaxis: { id: 'Logitech Driving Force EX (Vendor: 046d Product: c294)', na: 3, nb: 12, deg: 270, bits: 10, steer: 0, both: 1, cross: null, b: { A: 0, MENU: 9, Y: 3, UP: 4, DOWN: 5, LEFT: 6, RIGHT: 7 } },
  left: { id: 'USB Steering Wheel (Vendor: 11ff Product: 0511)', na: 4, nb: 12, deg: 240, bits: 8, mid: .06, dir: -1, steer: 2, thr: [1, -1, 1], brk: [3, 0, 1], b: { A: 2, MENU: 8, Y: 1, UP: 4, DOWN: 5, LEFT: 6, RIGHT: 7 } },
};
const HAT = { UP: -1, RIGHT: -.4286, DOWN: .1429, LEFT: .7143 };
export class FakeWheel {
  constructor(name, o = {}) {
    const q = this.q = { ...WHEELS[name], ...o }; this.name = name; this.deg = 0; this.t = 0; this.b = 0; this.noise = 0;
    const mk = (d, index) => ({ id: d.id, index, connected: true, mapping: d.mapping || '', axes: new Array(d.na).fill(0), buttons: btn(d.nb), timestamp: 0, vibrationActuator: null }); this.gp = mk(q, o.index || 0); this.feet = q.feet ? mk(q.feet, (o.index || 0) + 1) : this.gp; this.awake = [!o.asleep, !o.asleep]; this.put();
  }
  get pads() { return this.feet === this.gp ? [this.gp] : [this.gp, this.feet]; }
  hand(deg) { if (Math.abs(deg - this.deg) > .02) this.awake[0] = true; this.deg = deg; this.put(); }
  pedal(t, b) { if (Math.abs(t - this.t) + Math.abs(b - this.b) > .004) this.awake[this.feet === this.gp ? 0 : 1] = true; this.t = t; this.b = b; this.put(); }
  // what the browser shows: nothing at all (0) before the device has sent its first report
  put() {
    const q = this.q, g = this.gp, f = this.feet, F = q.feet || q, n = 2 ** q.bits - 1, on = this.awake, k = Math.round((Math.max(-1, Math.min(1, (q.mid || 0) + (q.dir || 1) * this.deg / (q.deg / 2))) + 1) / 2 * n) + this.noise;
    if (on[0]) { g.axes[q.steer] = Math.max(0, Math.min(n, k)) / n * 2 - 1; for (const i in q.more || {}) g.axes[i] = q.more[i]; if (q.hat && !this.held) g.axes[q.hat[0]] = q.hat[1]; }
    if (on[f === g ? 0 : 1]) { for (const i in F.more || {}) f.axes[i] = F.more[i]; const s = (c, u) => { if (!c) return; if (c[0] === 'b') f.buttons[c[1]] = { pressed: u > .1, touched: u > 0, value: u }; else f.axes[c[0]] = Math.round((c[1] + (c[2] - c[1]) * u) * 511) / 511; }; if (q.both) f.axes[q.both] = Math.round((this.b - this.t) * 127) / 127; else { s(F.thr, this.t); s(F.brk, this.b); } if (q.dig) q.dig.forEach((i, j) => { const on = (j ? this.b : this.t) > .02; g.buttons[i] = { pressed: on, touched: on, value: +on }; }); }
    g.timestamp++; f.timestamp++;
  }
  press(k, on = true) {
    const q = this.q, g = this.gp; this.awake[0] = true; const i = q.b[k]; this.held = false; if (i !== undefined) g.buttons[i] = { pressed: on, touched: on, value: +on }; else if (q.hat) { this.held = on; g.axes[q.hat[0]] = on ? HAT[k] : q.hat[1]; } else if (q.cross) { const v = k === 'UP' || k === 'DOWN'; g.axes[q.cross[+v]] = on ? k === 'UP' || k === 'LEFT' ? -1 : 1 : 0; } this.put();
  }
}
// an invented person in front of the set-up page: reads the question, takes a moment, does it, not exactly
export class Person {
  constructor(W, o = {}) { Object.assign(this, { W, seed: 1, read: .7, err: 6, slip: 1.5, speed: 220, tremor: .35, full: .985, foot: 0, spring: true }, o); this.q = ''; this.t = 0; this.to = 0; this.time = 0; this.log = []; }
  rnd() { this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff; return this.seed / 0x7fffffff; }
  gauss() { return Math.sqrt(-2 * Math.log(Math.max(1e-9, this.rnd()))) * Math.cos(6.2831853 * this.rnd()); }
  tick(dt, S) {
    const W = this.W, q = S.k + (S.up ? '-up' : '') + (S.k === 'turn' && S.left ? '-l' : ''); this.time += dt; if (q !== this.q) { this.q = q; this.t = -this.read * (.7 + .6 * this.rnd()); this.log.push([q, +this.time.toFixed(2)]); this.e = Math.max(-1.6, Math.min(1.6, this.gauss())); this.v = this.speed * (.6 + .8 * this.rnd()); } this.t += dt; if (this.t < 0) return this.rest(dt);
    if (q === 'find') { W.press('A', this.t < .12); } else if (q === 'turn') this.to = (this.wrong ? -1 : 1) * (90 + this.err * this.e); else if (q === 'turn-l') this.to = this.t < .9 ? 0 : (this.wrong > 1 ? -1 : 1) * (90 + this.err * this.e); else if (q === 'middle') this.to = this.slip * this.e;
    else if (q === 'RT') this.pt = 1; else if (q === 'RT-up') this.pt = 0; else if (q === 'LT') this.pb = 1; else if (q === 'LT-up') this.pb = 0; else if (q !== 'check') W.press(q, this.t < .12);
    this.rest(dt);
  }
  rest(dt) {
    const W = this.W, d = this.to - (this.h || 0); this.h = (this.h || 0) + Math.max(-this.v * dt, Math.min(this.v * dt, d)); this.w = (this.w || 0) + (this.gauss() * 2 - (this.w || 0)) * Math.min(1, dt / .06); if (this.h !== 0 || this.to) W.hand(this.h + this.tremor * this.w); const s = (a, b) => a + Math.max(-dt / .16, Math.min(dt / .16, b - a));
    this.a = s(this.a || 0, (this.pt || 0) * this.full + (this.pt ? 0 : this.foot)); this.b = s(this.b || 0, (this.pb || 0) * this.full); W.pedal(this.a, this.b);
  }
}
