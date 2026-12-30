// Controllers and keyboard: detection (Xbox, PlayStation, others), mapping tables, filtering, steering law, rumble.
// Runs in node too: pass { getGamepads } for tests.
import { DT, PEAK, a as LF, b as LR, gripAngle, clamp, sst } from './phys.js';
import { Wheel, isWheel, keyOf, partsOf, fits } from './wheel.js';

export const HELPBRK = .6;      // with driving help a fully pulled brake trigger is 60 % of the pedal; without help it is the whole pedal, which locks the rear axle like the real one
export const DEFAULTS = { sens: 1, dead: .06, lin: .45, aid: true, rumble: .8, ticks: true, trig: .04, invert: false, names: 'auto', brakeMax: 1, turn: 1, ease: false };
export const ACTIONS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'VIEW', 'MENU', 'LS', 'RS', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'HOME'];

// ------------------------------------------------------------------ which pad is it?
export function vendorOf(t) { const v = /vendor:\s*([0-9a-f]{3,4})\s*product:\s*([0-9a-f]{2,4})/.exec(t) || /^([0-9a-f]{2,4})-([0-9a-f]{2,4})-/.exec(t); return v ? [v[1].padStart(4, '0'), v[2].padStart(4, '0')] : ['', '']; }
export function padKind(id = '') {
  const t = id.toLowerCase(), [ven, pro] = vendorOf(t);
  if (/dualsense/.test(t) || (ven === '054c' && (pro === '0ce6' || pro === '0df2'))) return 'ps5';
  if (/dualshock|playstation/.test(t) || ven === '054c') return 'ps4';
  if (/xbox|xinput/.test(t) || ven === '045e') return 'xbox';
  return 'other';
}
export const family = (kind) => kind === 'ps5' || kind === 'ps4' ? 'ps' : kind === 'key' || kind === 'wheel' ? kind : 'xbox';
export const PADNAME = { ps5: 'PS5 DualSense controller', ps4: 'PlayStation controller', xbox: 'Xbox controller', other: 'Controller', key: 'Keyboard', wheel: 'Steering wheel' };

// ------------------------------------------------------------------ mapping. A control is ['b', index] or ['a', index, rest, full]
const std = () => { const m = { lx: ['a', 0, 0, 1], ly: ['a', 1, 0, 1], rx: ['a', 2, 0, 1], ry: ['a', 3, 0, 1] }; ACTIONS.forEach((k, i) => { m[k] = ['b', i]; }); return m; };
const STD = std();
// PlayStation pads without the standard mapping (Firefox): the raw order differs per system. Triggers rest at -1.
const face = (sq, cr, ci, tr) => ({ A: ['b', cr], B: ['b', ci], X: ['b', sq], Y: ['b', tr], LB: ['b', 4], RB: ['b', 5] });
const PSRAW = {
  win: { lx: ['a', 0, 0, 1], ly: ['a', 1, 0, 1], rx: ['a', 2, 0, 1], ry: ['a', 5, 0, 1], LT: ['a', 3, -1, 1], RT: ['a', 4, -1, 1], ...face(0, 1, 2, 3), VIEW: ['b', 8], MENU: ['b', 9], LS: ['b', 10], RS: ['b', 11], HOME: ['b', 12], hat: 9 },
  mac: { lx: ['a', 0, 0, 1], ly: ['a', 1, 0, 1], rx: ['a', 2, 0, 1], ry: ['a', 3, 0, 1], LT: ['a', 4, -1, 1], RT: ['a', 5, -1, 1], ...face(0, 1, 2, 3), VIEW: ['b', 8], MENU: ['b', 9], LS: ['b', 10], RS: ['b', 11], HOME: ['b', 12], hat: 9 },
  linux: { lx: ['a', 0, 0, 1], ly: ['a', 1, 0, 1], rx: ['a', 3, 0, 1], ry: ['a', 4, 0, 1], LT: ['a', 2, -1, 1], RT: ['a', 5, -1, 1], ...face(3, 0, 1, 2), VIEW: ['b', 8], MENU: ['b', 9], HOME: ['b', 10], LS: ['b', 11], RS: ['b', 12], UP: ['a', 7, 0, -1], DOWN: ['a', 7, 0, 1], LEFT: ['a', 6, 0, -1], RIGHT: ['a', 6, 0, 1] },
};
// Xbox pads without the standard mapping (some Linux and Bluetooth drivers)
const XBRAW = { lx: ['a', 0, 0, 1], ly: ['a', 1, 0, 1], rx: ['a', 3, 0, 1], ry: ['a', 4, 0, 1], LT: ['a', 2, -1, 1], RT: ['a', 5, -1, 1], A: ['b', 0], B: ['b', 1], X: ['b', 2], Y: ['b', 3], LB: ['b', 4], RB: ['b', 5], VIEW: ['b', 6], MENU: ['b', 7], HOME: ['b', 8], LS: ['b', 9], RS: ['b', 10], UP: ['a', 7, 0, -1], DOWN: ['a', 7, 0, 1], LEFT: ['a', 6, 0, -1], RIGHT: ['a', 6, 0, 1] };
export function osName(nav) { const t = ((nav && ((nav.userAgentData && nav.userAgentData.platform) || nav.platform || nav.userAgent)) || '').toLowerCase(); return /mac|iphone|ipad/.test(t) ? 'mac' : /linux|android|x11/.test(t) ? 'linux' : 'win'; }
// returns { map, how }: how = 'standard' | 'table' | 'custom' | 'unknown'
export function mappingFor(gp, os = 'win', custom = null) {
  if (custom) return { map: custom, how: 'custom' };
  if (gp.mapping === 'standard') return { map: STD, how: 'standard' };
  if (isWheel(gp.id)) return { map: null, how: 'unknown' };      // the tables below are for gamepads: "G920 ... for Xbox One" has other axes
  const k = padKind(gp.id), na = gp.axes.length, nb = gp.buttons.length;
  if ((k === 'ps5' || k === 'ps4') && na >= 6 && nb >= 12) return { map: PSRAW[os] || PSRAW.win, how: 'table' };
  if (k === 'xbox' && na >= 6 && nb >= 10) return { map: XBRAW, how: 'table' };
  if (k === 'xbox' && na >= 4 && nb >= 16) return { map: STD, how: 'table' };
  return { map: null, how: 'unknown' };
}
const HATS = [[-1, 'UP'], [-.7143, 'UP', 'RIGHT'], [-.4286, 'RIGHT'], [-.1429, 'RIGHT', 'DOWN'], [.1429, 'DOWN'], [.4286, 'DOWN', 'LEFT'], [.7143, 'LEFT'], [1, 'LEFT', 'UP']];

export class Pad {
  constructor(index) { this.index = index; this.id = ''; this.v = {}; for (const k of [...ACTIONS, 'lx', 'ly', 'rx', 'ry']) this.v[k] = 0; this.map = null; this.how = ''; this.kind = 'other'; this.gp = null; this.moved = new Uint8Array(32); this.first = new Float64Array(32); this.act = 0; this.busy = 0; this.custom = null; this.hatLive = 0; }
  bind(gp, os, custom) { this.gp = gp; if (gp.id !== this.id || custom !== this.custom || !this.how) { this.id = gp.id; this.custom = custom; this.kind = padKind(gp.id); const m = mappingFor(gp, os, custom); this.map = m.map; this.how = m.how; this.moved.fill(0); for (let i = 0; i < Math.min(32, gp.axes.length); i++) this.first[i] = gp.axes[i]; } }
  one(c) {
    if (!c) return 0; const gp = this.gp; if (c[0] === 'b') { const q = gp.buttons[c[1]]; return q ? (typeof q === 'number' ? q : Math.max(q.value || 0, q.pressed && !(q.value > 0) ? 1 : 0)) : 0; }
    const i = c[1], x = gp.axes[i]; if (x === undefined) return 0;
    if (c[2] !== 0 && !this.moved[i]) { if (Math.abs(x - this.first[i]) > .02 || Math.abs(x - c[2]) < .05) this.moved[i] = 1; else return 0; }      // a raw trigger reads 0 until it is touched once
    return (x - c[2]) / (c[3] - c[2]);
  }
  read() {                                                  // returns whether something is happening on this pad (picks the active one)
    const v = this.v, m = this.map, gp = this.gp; let act = 0;
    if (!m) { for (const q of gp.buttons) if (q && (q.pressed || q.value > .5)) act = 1; for (const k in v) v[k] = 0; return act; }
    v.lx = clamp(this.one(m.lx), -1, 1); v.ly = clamp(this.one(m.ly), -1, 1); v.rx = clamp(this.one(m.rx), -1, 1); v.ry = clamp(this.one(m.ry), -1, 1);
    for (let i = 0; i < ACTIONS.length; i++) { const k = ACTIONS[i]; v[k] = clamp(this.one(m[k]), 0, 1); if (v[k] > .5) act = 1; }
    if (m.hat !== undefined && gp.axes[m.hat] !== undefined) { const h = gp.axes[m.hat]; if (h <= 1.05 && (h !== 0 || this.hatLive)) for (const q of HATS) if (Math.abs(h - q[0]) < .08) { this.hatLive = 1; v[q[1]] = 1; if (q[2]) v[q[2]] = 1; act = 1; } }
    if (Math.hypot(v.lx, v.ly) > .45 || Math.hypot(v.rx, v.ry) > .6) act = 1; return act;
  }
}

// ------------------------------------------------------------------ keyboard
const KEYS = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'd' };
const KEYDIR = { l: 'LEFT', r: 'RIGHT', u: 'UP', d: 'DOWN' };
export const KEYACT = { Enter: 'A', KeyG: 'B', KeyL: 'X', KeyC: 'Y', Escape: 'MENU', KeyP: 'MENU', KeyR: 'VIEW', KeyQ: 'LB', KeyE: 'RB', Backspace: 'BACK', KeyH: 'HELP', KeyU: 'HIDE', Digit1: 'S1', Digit2: 'S2', Digit3: 'S3' };

// ------------------------------------------------------------------ the thumb: one-euro style filter, slow movements are calmed, fast ones pass at once
class Euro {
  constructor(fc = 5, beta = 3.2) { this.fc = fc; this.beta = beta; this.reset(); }
  reset(x = 0) { this.x = this.p = x; this.d = 0; }
  step(x, dt) { if (dt <= 0) return this.x; const d = (x - this.p) / dt; this.p = x; this.d += (d - this.d) * (1 - Math.exp(-dt * 2 * Math.PI * 4)); const fc = this.fc + this.beta * Math.abs(this.d); this.x += (x - this.x) * (1 - Math.exp(-dt * 2 * Math.PI * fc)); return this.x; }
}
export function shape(x, y, s) { const r = Math.hypot(x, y * .35), d = s.dead; if (r <= d) return 0; const u = clamp((Math.abs(x) - d * Math.abs(x) / r) / (.97 - d), 0, 1); return Math.sign(x) * ((1 - s.lin) * u + s.lin * u * u * u); }

// ------------------------------------------------------------------ steering law, called once per physics step
// Full stick = 18 % beyond the wheel angle of peak grip at this speed. The hands turn the wheel at up to 400 deg/s, back at up to 650.
const JOIN = Math.exp(-DT / .1);
export const WHEEL = 4.0, HANDS = .5 * 57.2958 * WHEEL, RATE_IN = 400 / 57.2958 / WHEEL, RATE_OUT = 650 / 57.2958 / WHEEL, FULL = 1.18;
export class SteerLaw {
  constructor() { this.reset(); }
  reset(d = 0) { this.d = d; this.x = 0; this.easing = 0; }
  step(k, x, s, key = false) {
    this.x += (x - this.x) * DT / .012; const z = k.z, u = z[3], sp = Math.max(u, .1), full = gripAngle(u, k.grip) * (key ? Input.KEYFULL : FULL) * s.sens; let t = this.x * full; this.easing = 0;
    if (u > 3 && s.aid) {
      const bf = Math.atan2(z[4] + LF * z[5], sp), ar = Math.abs(Math.atan2(z[4] - LR * z[5], sp));                             // direction the front axle really moves in; slip of the rear tyres
      // 1. the angle does not grow beyond 1.3 times the front tyre's peak slip
      const mx = bf + 1.30 * PEAK, mn = bf - 1.30 * PEAK; if (t > mx && t > 0) { t = Math.max(mx, 0); this.easing = .5; } else if (t < mn && t < 0) { t = Math.min(mn, 0); this.easing = .5; }
      // 2. when the back slides, the hands follow the direction of travel, as a driver's do by reflex
      const sl = sst(ar, .75 * PEAK, 1.7 * PEAK) * .8 * sst(u, 3, 6); if (sl > 0) { const c = bf + this.x * .55 * PEAK; t += (c - t) * sl; this.easing = Math.max(this.easing, sl); }
    }
    t = clamp(t, -.5, .5); const e = t - this.d, out = Math.abs(t) < Math.abs(this.d) || t * this.d < 0, r = (out ? RATE_OUT : RATE_IN) * DT; this.d += e > r ? r : e < -r ? -r : e; return this.d;
  }
}

// ------------------------------------------------------------------ everything together
export class Input {
  constructor(o = {}) {
    this.nav = o.navigator || (typeof navigator !== 'undefined' ? navigator : null); this.get = o.getGamepads || (() => (this.nav && this.nav.getGamepads ? this.nav.getGamepads() : [])); this.os = o.os || osName(this.nav);
    this.s = Object.assign({}, DEFAULTS, o.settings || {}); for (const k in DEFAULTS) if (typeof DEFAULTS[k] === 'number' && !(this.s[k] >= 0 && this.s[k] <= 2)) this.s[k] = DEFAULTS[k]; this.custom = o.custom || {}; this.pads = new Map(); this.active = null; this.device = 'none'; this.kind = 'xbox'; this.t = 0;
    this.x = 0; this.thr = 0; this.brk = 0; this.lookX = 0; this.lookY = 0; this.raw = { lx: 0, thr: 0, brk: 0 }; this.held = {}; this.edge = []; this.keys = {}; this.kx = 0; this.kthr = 0; this.kbrk = 0; this.kbt = 0; this.isKey = false;
    this.euro = new Euro(); this.law = new SteerLaw(); this.onchange = null; this.lost = null; this.everPad = false; this.unknown = null; this.keyEdge = []; this.keyUsed = 0; this.guess = this.snap = false; this.err = null; this.touch = { x: 0, thr: 0, brk: 0, slide: 0 }; this.touchUsed = 0; this.hand = null; this.fresh = null; this.pick = -1; this.off = 0; this.joined = this.lk = false; this.rumble = new Rumble(this);
  }
  attach(win) {
    win.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return; const k = KEYS[e.code], act = KEYACT[e.code]; if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.code !== 'Escape') return;
      if (k || act) e.preventDefault(); if (e.repeat) return; if (k) { this.keys[e.code] = k; this.keyEdge.push(e.code === 'Space' ? 'SP' : KEYDIR[k]); } if (act) { this.keyEdge.push(act); this.held['k' + act] = 1; } if (k || act) this.keyUsed = 1;
    });
    win.addEventListener('keyup', (e) => { delete this.keys[e.code]; const act = KEYACT[e.code]; if (act) delete this.held['k' + act]; });
    win.addEventListener('blur', () => { this.keys = {}; for (const k in this.held) if (k[0] === 'k') delete this.held[k]; });
    win.addEventListener('gamepadconnected', () => {}); win.addEventListener('gamepaddisconnected', () => {});               // some browsers only start polling when somebody listens
  }
  static KEYFULL = .92;     // a held key: how far the front wheels turn, against the angle of best grip. Most turning at 85 to 90 %, more only scrubs speed off (measured, test/keyboard.test.mjs)
  // a key is on or off, the hands are not: how the steering moves while a key is held (k = 1 right, -1 left, 0 none). Times chosen with simulated people at the keyboard: quicker = zigzag, slower = late into the corner
  keyStep(x, k, dt) { x = k ? x + (k - x) * (1 - Math.exp(-dt / .16)) : x * Math.exp(-dt / .10); return Math.abs(x) < .004 && !k ? 0 : x; }
  // a computer without a controller: the prompts show keys from the first picture. Only assumed: any controller that turns up takes over
  assume(d) { if (this.device === 'none') { this.device = this.kind = d; this.guess = true; } }
  get dir() { let d = null; for (const c in this.keys) if (c !== 'Space') d = KEYDIR[this.keys[c]]; return d; }              // arrow that is held down, for lists
  touched() { this.touchUsed = 1; }                                                                                        // a finger on the screen
  setDevice(d, kind) { if (this.device === d && this.kind === kind) return; this.device = d; this.kind = kind; if (this.onchange) this.onchange(this); }
  // call once per frame, as late as possible before the physics
  poll(now, dt) {
    this.edge.length = 0; let list; try { list = this.get() || []; } catch (e) { list = []; this.err = e; } const seen = new Set(), W = this.custom.wheels || null, far = W ? partsOf(W) : null; let best = null; this.unknown = this.fresh = null;
    for (let i = 0; i < list.length; i++) {
      const gp = list[i]; if (!gp || gp.connected === false || (!gp.buttons.length && !gp.axes.length)) continue; const key = W && keyOf(gp.id), set = W && W[key], hub = !!set && fits(set, gp) && !(set.at >= 0 && set.at !== gp.index && list[set.at] && list[set.at].connected !== false && keyOf(list[set.at].id) === key); if (hub && set.at >= 0) set.at = gp.index; let p = this.pads.get(gp.index); if (!p || !!p.hub !== hub) { const q = hub ? new Wheel(gp.index) : new Pad(gp.index); if (p && p === this.active) this.active = q; p = q; this.pads.set(gp.index, p); } seen.add(gp.index); this.everPad = true;
      if (hub) p.bind(gp, this.os, set, list, () => this.nav && this.nav.getGamepads ? this.nav.getGamepads() : []); else { p.bind(gp, this.os, this.custom[gp.id] || null); if (far && far.has(keyOf(gp.id))) { p.busy = p.rise = 0; continue; } if (!this.fresh && !(set && set.ask) && isWheel(gp.id)) this.fresh = gp; }      // pedals with a plug of their own belong to their wheel; a wheel without a set-up is offered one
      const b = p.read(); p.rise = b && !p.busy; p.busy = b; if (p.rise) p.from = now; if (p.how === 'unknown' && (!this.unknown || p.act > this.unknown.act)) { this.unknown = p; p.wheel = isWheel(gp.id); } if (b) p.act = now;
      if (p.rise && p.how === 'unknown' && !this.fresh && isWheel(gp.id) && ![...this.pads.values()].some(q => q.hub)) this.fresh = gp;      // the set-up of this wheel was put off: without it nothing on it works, so its next press offers it again
    }
    for (const [i, p] of this.pads) if (!seen.has(i)) { this.pads.delete(i); if (this.active === p) { this.lost = p; this.active = null; } }
    best = this.active; { const a = best, idle = a ? now - a.act : 99; for (const p of this.pads.values()) if (p !== a && p.how !== 'unknown' && (p.rise && (!this.lock || idle > 4) || a && !!p.hub !== !!a.hub && p.busy && p.from > a.act && idle > .8)) best = p; }      // another controller takes over with a new press, never one that lies on its trigger, never while somebody is driving (lock), and never one whose layout nobody knows yet: nothing on it would work. From the wheel to the gamepad and back it is the same person: 0.8 s after the last use of the one, the other may drive
    if (this.pick >= 0 && this.pads.has(this.pick)) { best = this.pads.get(this.pick); this.guess = true; this.pick = -1; }
    if (!best) best = this.active || (this.device === 'key' && !this.guess || this.lost ? null : [...this.pads.values()].find(p => p.map) || null);
    if (best && best !== this.active) { this.active = best; this.euro.reset(best.v.lx || 0); this.lost = null; }
    const p = this.active; if (p && (this.device === 'pad' || this.device === 'none' || this.guess || p.busy && (this.device !== 'touch' || p.act === now))) { this.guess = false; this.setDevice('pad', p.kind); } if (this.keyUsed) { this.keyUsed = 0; if (!p || !p.busy) { this.guess = false; this.setDevice('key', 'key'); } } if (this.touchUsed) { this.touchUsed = 0; if (!p || now - p.act > 1.5) this.setDevice('touch', 'touch'); }
    const s = this.s; let x = 0, th = 0, br = 0; this.hand = null; if (!!this.lock !== this.lk) { this.lk = !!this.lock; this.joined = false; }
    if (this.device === 'touch') { for (let i = 0; i < ACTIONS.length; i++) delete this.held[ACTIONS[i]]; const T = this.touch; x = T.step ? T.step(dt) / s.sens * (s.invert ? -1 : 1) : 0; this.lookX = this.lookY = 0; }
    else if (p && p.map) {
      const v = p.v; for (let i = 0; i < ACTIONS.length; i++) { const k = ACTIONS[i], on = v[k] > (this.held[k] ? .35 : .55); if (on && !this.held[k]) this.edge.push(k); if (on) this.held[k] = 1; else delete this.held[k]; }
      if (p.hub) { th = p.thr; br = p.brk; this.lookX = this.lookY = 0; if (this.device === 'pad') { this.hand = p.deg * s.turn; x = clamp(this.hand / HANDS, -1, 1); } this.raw.lx = x; this.raw.thr = th; this.raw.brk = br; } else {
      x = shape(this.euro.step(v.lx, dt), v.ly, s) * (s.invert ? -1 : 1); const tr = (q) => q <= s.trig ? 0 : Math.min(1, q / .965); th = tr(v.RT); br = tr(v.LT); this.raw.lx = v.lx; this.raw.thr = v.RT; this.raw.brk = v.LT; const dz = (q) => Math.abs(q) < .14 ? 0 : (q - Math.sign(q) * .14) / .86; this.lookX = dz(v.rx); this.lookY = dz(v.ry); }
    } else { for (let i = 0; i < ACTIONS.length; i++) delete this.held[ACTIONS[i]]; this.lookX = this.lookY = 0; this.raw.lx = this.raw.thr = this.raw.brk = 0; }
    // keyboard: the steering is smoothed, so that a key press is a quick movement and not a jump. The throttle is on or off, for keys and for the finger on the screen; gradual only if somebody has chosen that (ease, for the finger the slider). snap = whoever drives now has a throttle that knows only on and off
    let l = 0, r = 0, u = 0, d = 0; for (const k in this.keys) { const q = this.keys[k]; if (q === 'l') l = 1; else if (q === 'r') r = 1; else if (q === 'u') u = 1; else d = 1; } const kt = r - l; this.kx = this.keyStep(this.kx, kt, dt);
    const TH = this.device === 'touch'; if (TH && this.touch.brk) d = 1; const ut = TH ? Math.max(u, this.touch.thr) : u; const snap = TH ? !this.touch.slide : !s.ease; this.snap = snap && (TH || this.device === 'key'); if (snap) this.kthr = ut; else this.kthr += clamp(ut - this.kthr, -dt / .06, dt / .12); if (d) { this.kbt += dt; const t = this.kbt < .55 ? .2 : .2 + (this.kbt - .55) * 1.1; this.kbrk = Math.min(1, this.kbrk + clamp(t - this.kbrk, 0, dt / .3)); } else { this.kbt = 0; this.kbrk = 0; }   // a held brake key gives the 20 % tap first, more only after half a second
    const byKey = this.hand === null && Math.abs(this.kx) > Math.abs(x); this.isKey = byKey; this.x = -(byKey ? this.kx : x);                      // stick right = turn right = negative angle
    const cap = this.help && this.help.cap !== 0 ? HELPBRK : s.brakeMax; this.thr = Math.max(th, this.kthr); this.brk = Math.max(br * cap, Math.min(this.kbrk, cap)); for (const k of this.keyEdge) this.edge.push(k); this.keyEdge.length = 0; this.t = now; return this;
  }
  holds(a) { return !!(this.held[a] || this.held['k' + a]); }
  get family() { return this.kind === 'touch' || this.kind === 'key' ? this.kind : this.s.names === 'xbox' ? 'xbox' : this.s.names === 'ps' ? 'ps' : family(this.kind); }
  pit = null;       // the same for the pits (pit.js, Lead)
  help = null;      // driving help (assist.js): changes the command after the driver has given it, null = nobody has asked for it
  // where the hands take over from the gamepad or after a pause, the kart's wheel comes to them within 0.3 s and does not jump
  // a steering wheel goes straight to the front wheels, 4 : 1 as in the kart: no curve, no limit on the hands, no steady steering, a third of the usual delay (.03 s are the arms that a real driver has himself). x is only what the driving help wants to know: how much of the grip he asks for
  command(k) {
    const c = k.cmd, W = this.hand !== null; c.thr = this.thr; c.brk = this.brk; k.steerLag = W ? .010 : .03; k.steerRate = W ? 8 : 4;
    if (W) { const t = clamp(-this.hand / 57.2958 / WHEEL, -.5, .5); this.off = this.joined ? Math.abs(this.off) < 1e-6 ? 0 : this.off * JOIN : c.steer - t; c.steer = clamp(t + this.off, -.5, .5); this.law.reset(c.steer); this.x = clamp(c.steer / (gripAngle(k.z[3], k.grip) * FULL), -1, 1); } else c.steer = this.law.step(k, this.x, this.s, this.isKey); this.joined = W; if (!(this.pit && this.pit(k)) && this.help && !k.pz) this.help(k, this);
  }                 // called before every physics step
}

// ------------------------------------------------------------------ rumble
const PULSE = { tick: [.0, .55, 45, .35], brake: [.35, .55, 80, .8], light: [.35, .4, 70, .2], lap: [.25, .5, 130, 0] };
export class Rumble {
  constructor(inp) { this.i = inp; this.next = 0; this.pulses = []; this.sent = 0; this.lastS = 0; this.lastW = 0; this.trigOk = false; this.trigAct = null; }
  pulse(kind) { const P = PULSE[kind]; if (P) this.pulses.push({ s: P[0], w: P[1], t: P[2], tr: P[3], k: kind, t0: -1 }); }
  hit(q) { this.pulses.push({ s: .35 + .65 * q, w: .25 + .5 * q, t: 70 + 130 * q, tr: .3 * q, k: 'hit', t0: -1 }); }
  update(now, st, on) {
    const g = this.i.s.rumble, p = this.i.active, act = p && p.gp && (p.gp.vibrationActuator || (p.gp.hapticActuators && p.gp.hapticActuators[0])); if (!act || !g) { this.pulses.length = 0; return; } if (now < this.next) return; this.next = now + 42; let s = 0, w = 0, lt = 0, rt = 0;
    if (on && st) {
      const v = Math.min(1, st.v / 13.4), f = sst(st.slipF, .82, 1.35) * v, r = sst(st.slipR, .82, 1.4) * v;
      w = .018 + .035 * v + .02 * st.thr; s = .012 * v; w += .30 * f + .16 * r; s += .10 * f + .42 * r; if (st.scrape) { s += .35 * st.scrape; w += .35 * st.scrape; } if (st.lawn) { s += .3 * v; w += .25 * v; } rt = .10 * r * st.thr; lt = st.brk > .02 ? .10 + .5 * sst(st.brk, .35, .9) * v : 0;
    }
    for (let i = this.pulses.length - 1; i >= 0; i--) { const q = this.pulses[i]; if (q.t0 < 0) q.t0 = now; if (now - q.t0 > q.t) { this.pulses.splice(i, 1); continue; } if ((q.k === 'tick' || q.k === 'brake') && !this.i.s.ticks) continue; s = Math.max(s, q.s); w = Math.max(w, q.w); if (q.k === 'brake') lt = Math.max(lt, q.tr); else rt = Math.max(rt, q.tr); }
    s = clamp(s * g, 0, 1); w = clamp(w * g, 0, 1); if (s + w < .004 && this.lastS + this.lastW < .004) return; this.lastS = s; this.lastW = w; this.sent++;
    try {
      if (act.playEffect) {
        if (this.trigAct !== act) { this.trigAct = act; this.trigOk = Array.isArray(act.effects) && act.effects.includes('trigger-rumble'); }
        const o = { startDelay: 0, duration: 90, weakMagnitude: w, strongMagnitude: s }; let r; if (this.trigOk) { o.leftTrigger = clamp(lt * g, 0, 1); o.rightTrigger = clamp(rt * g, 0, 1); r = act.playEffect('trigger-rumble', o); } else r = act.playEffect('dual-rumble', o); if (r && r.catch) r.catch(() => { this.trigOk = false; });
      } else if (act.pulse) act.pulse(Math.max(s, w), 90);
    } catch (e) { this.trigOk = false; }
  }
  stop() { this.pulses.length = 0; this.lastS = this.lastW = 0; const p = this.i.active, a = p && p.gp && p.gp.vibrationActuator; try { if (a && a.reset) { const r = a.reset(); if (r && r.catch) r.catch(() => {}); } } catch (e) { /* the pad is gone */ } }
}
