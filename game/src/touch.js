// Driving with the fingers, for a phone or tablet: an analog stick or two arrows under one thumb, throttle and brake under the other. On the screen or not, what to steer with, how big, on which side: Settings, Controls.
// The stick lies visibly at its place and comes to the thumb wherever that lands on its half of the screen. Slide down on the throttle for part throttle, across to the brake without lifting, from one arrow to the other as well.
// Thumbs = the rules without a page (test/touch.test.mjs drives laps with them), Touch = the elements on the screen, the lines and the small picture for the settings.
import { PADNAME } from './input.js';
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, el = (c, h = '', t = 'div') => { const e = document.createElement(t); e.className = c; e.innerHTML = h; return e; };
export const COARSE = typeof matchMedia !== 'undefined' && (matchMedia('(pointer:coarse)').matches || typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1 && /Android|iPhone|iPad|Macintosh/.test(navigator.userAgent));
// stored for this device: mode screen | pad, steer stick | arrows, size s | m | l, side l = stick left, arrows right | r = the other way round, sens and sensA = sensitivity of stick and arrows, told = who has had the words at the stick and the pedals already
export const FINGERS = { mode: 'screen', steer: 'stick', size: 'm', side: 'l', sens: 1, sensA: 1 }, SIZES = { s: { R: 66, t: [100, 160], b: [90, 112], a: [100, 112] }, m: { R: 74, t: [112, 178], b: [100, 126], a: [110, 122] }, l: { R: 86, t: [130, 204], b: [118, 148], a: [124, 140] } };
const ICON = 48, IGAP = 6, GAP = 14, AGAP = 10, HELP = 96, LEASH = 1.3, SENS = { stick: 'sens', arrows: 'sensA' };

// ------------------------------------------------------------------ places in the pixels of the page. ins = strips that must stay free [top, right, bottom, left]: round corners, camera, the bar at the bottom
export function layout(W, H, ins = [0, 0, 0, 0], o = FINGERS) {
  const q = SIZES[o.size] || SIZES.m, [iT, iR, iB, iL] = ins, ar = o.steer === 'arrows', rt = (o.side === 'r') !== ar, a = rt ? iR : iL, b = rt ? iL : iR, R = q.R, foot = H - iB - Math.max(10, Math.round((H - 430) * .3)), edge = W - b - Math.max(10, 26 - b);
  const box = (x, y, w, h) => ({ x: rt ? W - x - w : x, y, w, h }), t = [edge - q.t[0], foot - q.t[1]], k = [t[0] - GAP - q.b[0], foot - q.b[1]], z = [k[0] - 12, t[1] - 28], s0 = Math.round(H * .3), cx = a + Math.max(24, 44 - a) + R, mid = t[0] - GAP / 2;
  // the row at the top right: pause, camera, back on the track, help (help.js draws that one). On a very narrow screen help stands below it
  const icons = [0, 1, 2].map(i => ({ x: W - iR - 10 - ICON - i * (ICON + IGAP), y: iT + 10, w: ICON, h: ICON })), slim = W - iL - iR < 640; icons.push({ x: slim ? W - iR - 10 - HELP : icons[2].x - IGAP - 2 - HELP, y: slim ? iT + 16 + ICON : iT + 10, w: HELP, h: ICON });
  const L = { W, H, R, rt, ar, ins, t: box(...t, ...q.t), b: box(...k, ...q.b), z: box(...z, W - b - z[0], H - iB - z[1]), s: box(a, s0, Math.round(W * .46) - a, H - iB - s0), cx: rt ? W - cx : cx, cy: foot - R - 12, mid: rt ? W - mid : mid, icons }; if (!ar) return L;
  // two arrows: the left one is always the left one, whatever side they are on. The whole pair takes the place of the stick
  const [w, h] = q.a, full = 2 * w + AGAP, p = box(a + Math.max(10, 26 - a), foot - h, full, h); L.la = { x: p.x, y: p.y, w, h }; L.ra = { x: p.x + w + AGAP, y: p.y, w, h }; L.s = box(a, p.y - 52, full + Math.max(10, 26 - a) + 30, H - iB - p.y + 52); L.cx = p.x + full / 2; L.cy = p.y + h / 2; L.R = full / 2; return L;
}

// ------------------------------------------------------------------ from the thumb to the front wheels
// travel: points to full lock, soft: share of the cubic part of the curve (0 = a straight line, more = calmer around the middle), dead: points around the middle, in / out: full locks per second when turning in and going back,
// fc, beta: one-euro filter (a slow or trembling thumb is calmed, a quick one passes). Values: fewest corrections and least weaving of simulated people with a thumb on the glass (test/thumbs.mjs)
export const LAW = { travel: 110, soft: .62, dead: 2.5, in: 4.5, out: 9, fc: 3.5, beta: .03 };
// sens .5 to 1.5: how much the wheels turn for the first points. The end is always full lock; with less it is a little further away
export const travel = (sens = 1) => LAW.travel * Math.pow(sens, -.3);
export function curve(d, sens = 1) { const D = travel(sens) - LAW.dead, a = clamp((Math.abs(d) - LAW.dead) / D, 0, 1), g = Math.min(1, (1 - LAW.soft) * sens * D / (LAW.travel - LAW.dead)); return Math.sign(d) * (g * a + (1 - g) * a * a * a); }

// an arrow is on or off, the hands are not: a short tap is a small correction, holding builds up to a little less than the most the tyres can take, letting go comes back to straight. The same law as for the keys of a keyboard (input.js), sens = how quickly it builds up
export const ARROW = { full: .78, in: .17, back: .10 };
export function press(x, k, dt, sens = 1) { x = k ? x + (k * ARROW.full - x) * (1 - Math.exp(-dt * sens / ARROW.in)) : x * Math.exp(-dt / ARROW.back); return Math.abs(x) < .004 && !k ? 0 : x; }

// ------------------------------------------------------------------ fingers -> stick and pedals. T = { x, thr, brk, step() } (Input.touch): x where the thumb is (-1..1 = the whole travel), step() the steering after curve, filter and turning speed
export class Thumbs {
  constructor(T) { this.T = T; this.f = new Map(); this.s = null; this.L = null; this.cx = this.cy = 0; this.sens = 1; this.d = this.p = this.v = this.x = this.l = this.r = 0; T.step = (dt) => this.step(dt); }
  // once per picture, before the physics
  step(dt) {
    if (!(dt > 0)) return this.x; if (this.L && this.L.ar) return this.x = press(this.x, this.T.x, dt, this.sens); const q = this.T.x * travel(this.sens); this.v += ((q - this.p) / dt - this.v) * (1 - Math.exp(-dt * 25)); this.p = q; this.d += (q - this.d) * (1 - Math.exp(-dt * 6.283 * (LAW.fc + LAW.beta * Math.abs(this.v)))); if (!q && Math.abs(this.d) < .5) this.d = 0;
    const y = curve(this.d, this.sens), m = (Math.abs(y) > Math.abs(this.x) && y * this.x >= 0 ? LAW.in : LAW.out) * dt; return this.x += clamp(y - this.x, -m, m);
  }
  clear() { this.f.clear(); this.s = null; this.out(); }
  // new places (another size of the window, another setting). Fingers stay on the pedals when only a browser bar came or went
  lay(L) { const o = this.L; this.L = L; if (!o || o.W > o.H !== L.W > L.H || o.rt !== L.rt || o.ar !== L.ar) return this.clear(); for (const q of this.f.values()) if (q.k === 'p') q.on = this.pedal(q.x, q.y, q.on); else if (L.ar) q.on = this.arrow(q.x, q.y, q.on); this.out(); }
  // which pedal is under a finger of that side. Generous upwards and towards the edge of the screen, where a thumb creeps to; clearly beside it is off. was = the pedal it is on: that one keeps it a little longer
  pedal(x, y, was = null) {
    const { t, b, mid, rt } = this.L, d = rt ? mid - x : x - mid;      // d > 0: on the side of the throttle
    if (d > (was === 't' ? y > b.y - 24 ? -8 : -42 : was === 'b' ? 8 : 0)) return y > t.y - 70 ? 't' : null;
    return d > -(b.w + GAP / 2 + 30) && y > b.y - 44 ? 'b' : null;
  }
  // which arrow is under a finger of that side: generous all round, the one it is on keeps it a little longer
  arrow(x, y, was = null) { const { la, ra } = this.L, d = x - (la.x + la.w + ra.x) / 2; return y < la.y - 46 || x < la.x - 40 || x > ra.x + ra.w + 40 ? null : d < (was === 'l' ? 9 : was === 'r' ? -9 : 0) ? 'l' : 'r'; }
  // upper part of the throttle = everything, further down less and less
  part(y) { const t = this.L.t; return clamp(.2 + .8 * ((t.y + t.h - y) / t.h - .05) / .37, .2, 1); }
  down(id, x, y, k) { this.f.delete(id); if (id === this.s) this.s = null; this.f.set(id, { k, x, y, on: k === 'p' ? this.pedal(x, y) : this.L.ar ? this.arrow(x, y) : null }); if (k === 's' && this.s === null && !this.L.ar) this.grab(id); this.out(); }
  // the middle of the stick is where the thumb lands; at the edge of the screen a little further in, so that there is room to both sides
  grab(id) { const q = this.f.get(id), { W, ins } = this.L; this.s = id; this.cx = clamp(q.x, ins[3] + 18, W - ins[1] - 18); this.cy = q.y; }
  // beyond the ring the stick is at its end; only a thumb that goes on wandering takes the ring with it, so that the middle stays where the hand remembers it
  move(id, x, y, k) {
    const q = this.f.get(id); if (!q) { if (k) this.down(id, x, y, k); return; } q.x = x; q.y = y; if (q.k === 'p') q.on = this.pedal(x, y, q.on); else if (this.L.ar) q.on = this.arrow(x, y, q.on);
    else if (id === this.s) { const D = travel(this.sens) * LEASH, R = this.L.R * .6, d = x - this.cx, e = y - this.cy; if (Math.abs(d) > D) this.cx = x - Math.sign(d) * D; if (Math.abs(e) > R) this.cy = y - Math.sign(e) * R; } this.out();
  }
  up(id) { if (!this.f.delete(id)) return; if (id === this.s) { this.s = null; for (const [i, q] of this.f) if (q.k === 's') { this.grab(i); break; } } this.out(); }
  // fingers that are gone without anybody having said so (a call, a message)
  only(ids) { for (const id of [...this.f.keys()]) if (!ids.has(id)) this.up(id); }
  out() { const T = this.T, q = this.s === null ? null : this.f.get(this.s); let t = 0, b = 0, l = 0, r = 0; for (const p of this.f.values()) if (p.on === 't') t = Math.max(t, this.part(p.y)); else if (p.on === 'b') b = 1; else if (p.on === 'l') l = 1; else if (p.on === 'r') r = 1; T.thr = t; T.brk = b; this.l = l; this.r = r; T.x = this.L && this.L.ar ? r - l : q ? clamp((q.x - this.cx) / travel(this.sens), -1, 1) : 0; }
}

const ARR = (d) => `<svg viewBox="0 0 48 48"><path d="M${d < 0 ? '34 6 12 24l22 18' : '14 6l22 18-22 18'}z"/></svg>`;
const SVG = (p, w) => `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const ICONS = [['MENU', SVG('<path d="M8 5v14M16 5v14"/>', 3.4), 'Pause'], ['Y', SVG('<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.6"/>', 2.2), 'Camera'], ['A', SVG('<path d="M5 12a7 7 0 1 1 2.2 5.1M5 18v-4.4h4.4"/>', 2.4), 'Back on track']];
export class Touch {
  // o = { cfg, ui, save(), insets(), who() }: the stored settings, the menus, the strips of the screen that must stay free, the name of the driver
  constructor(input, act, o = {}) {
    this.in = input; this.o = o; const c = o.cfg || {}, q = c.fingers || {}, ok = (x) => x >= .5 && x <= 1.5 ? x : 1; this.q = c.fingers = { mode: q.mode === 'pad' ? 'pad' : 'screen', steer: SENS[q.steer] ? q.steer : 'stick', size: SIZES[q.size] ? q.size : 'm', side: q.side === 'r' ? 'r' : 'l', sens: ok(q.sens), sensA: ok(q.sensA), told: q.told && typeof q.told === 'object' ? q.told : {} };
    const T = this.th = new Thumbs(input.touch); this.vis = this.drv = this.asks = false; this.act0 = null; this.turn = 0; this.h0 = null; this.name = null; this.words = false; this.last = this.seen = '';
    const B = this.box = el('tc'), S = this.area = el('ts'), Z = this.zone = el('tz'); this.ring = el('tcr'); this.knob = el('tcn', '<span>Steer</span>'); this.br = el('tp tb', '<span>Brake</span>'); this.tt = el('tp tt', '<s></s><span>Throttle</span>'); this.fill = this.tt.firstChild; Z.append(this.br, this.tt); this.la = el('tp ta', ARR(-1)); this.ra = el('tp ta', ARR(1)); S.append(this.la, this.ra); B.append(S, this.ring, this.knob, Z);
    this.icons = ICONS.map(([a, h, t]) => { const b = el('tk tk' + a, h), up = (e) => { if (e.cancelable) e.preventDefault(); b.classList.remove('on'); act(a, false); }; b.setAttribute('aria-label', t); b.addEventListener('touchstart', (e) => { e.preventDefault(); b.classList.add('on'); act(a, true); }, { passive: false }); b.addEventListener('touchend', up, { passive: false }); b.addEventListener('touchcancel', up); B.append(b); return b; });
    // "Controller" is chosen, but nobody has pressed a button on one yet: say so while the kart stands there, with a way out
    this.ask = el('tcq', '<span>Press any button on your controller</span><b>Use the screen</b>'); const scr = () => { this.q.mode = 'screen'; this.changed(); input.touched(); }; this.ask.lastChild.addEventListener('click', scr); if (o.ui && o.ui.note) o.ui.note.addEventListener('click', (e) => { if (e.target.classList.contains('scr')) scr(); }); this.root = document.createDocumentFragment(); this.root.append(B, this.ask);
    // every event says which fingers are on the glass (rest), so none is forgotten. A finger that was there before a pause counts again as soon as it moves
    const ev = (what, k) => (e) => { if (e.cancelable) e.preventDefault(); if (!this.vis) return; this.rest(e); for (const t of e.changedTouches) if (what === 'up') T.up(t.identifier); else T[what](t.identifier, t.clientX, t.clientY, k); };
    for (const [e, k] of [[S, 's'], [Z, 'p']]) { e.addEventListener('touchstart', ev('down', k), { passive: false }); e.addEventListener('touchmove', ev('move', k), { passive: false }); e.addEventListener('touchend', ev('up', k), { passive: false }); e.addEventListener('touchcancel', ev('up', k)); }
    addEventListener('touchstart', (e) => { this.rest(e); if (this.q.mode === 'screen' || !this.drv) { input.guess = false; input.touched(); } }, { passive: true, capture: true }); for (const k of ['touchend', 'touchcancel']) addEventListener(k, (e) => { if (!e.touches || !e.touches.length) T.clear(); }, { passive: true });
    for (const k of ['blur', 'pagehide', 'orientationchange']) addEventListener(k, () => T.clear()); document.addEventListener('visibilitychange', () => T.clear()); addEventListener('contextmenu', (e) => e.preventDefault()); let n = 0; addEventListener('resize', () => { this.size(); clearTimeout(n); n = setTimeout(() => this.size(), 650); }); this.size(); if (o.ui) { o.ui.fingers = this; o.ui.tab = 2; }
  }
  rest(e) { if (!e.touches || !this.th.f.size) return; const on = new Set(); for (const L of [e.touches, e.changedTouches]) for (const t of L) on.add(t.identifier); this.th.only(on); }
  reset() { this.th.clear(); }
  size() {
    const L = layout(innerWidth, innerHeight, this.o.insets ? this.o.insets() : undefined, this.q), put = (e, r, dx = 0, dy = 0) => Object.assign(e.style, { left: r.x - dx + 'px', top: r.y - dy + 'px', width: r.w + 'px', height: r.h + 'px' }), round = (e, d) => Object.assign(e.style, { width: d + 'px', height: d + 'px', margin: `${-d / 2}px 0 0 ${-d / 2}px` }); this.th.sens = this.q[SENS[this.q.steer]]; this.th.lay(L); this.box.classList.toggle('ar', L.ar); if (L.ar) { put(this.la, L.la, L.s.x, L.s.y); put(this.ra, L.ra, L.s.x, L.s.y); } put(this.area, L.s); put(this.zone, L.z); put(this.br, L.b, L.z.x, L.z.y); put(this.tt, L.t, L.z.x, L.z.y); this.icons.forEach((e, i) => put(e, L.icons[i])); round(this.ring, 2 * L.R); round(this.knob, Math.round(L.R * .86));
    const m = L.W / 2, side = Math.min(L.rt ? L.cx - L.R - m : m - L.cx - L.R, L.rt ? m - L.b.x - L.b.w : L.b.x - m); document.documentElement.style.setProperty('--tcw', Math.round(2 * side - 24) + 'px'); this.last = this.seen = ''; this.draw();      // --tcw: so wide may a message between stick and pedals be
  }
  changed() { this.size(); if (this.o.save) this.o.save(); }
  // once per picture. on = the kart is driven and nothing lies over it, k = the kart. Returns whether stick and pedals are there
  frame(on, k) {
    const q = this.q, I = this.in, u = this.o.ui, act = I.active, show = on && q.mode === 'screen' && I.device === 'touch', ask = on && q.mode === 'pad' && !act; this.drv = on; if (show !== this.vis) { this.vis = show; this.box.classList.toggle('on', show); this.th.clear(); this.last = ''; this.h0 = null; } if (ask !== this.asks) { this.asks = ask; this.ask.classList.toggle('on', ask); }
    if (u) { u.message('ctl', q.mode === 'pad' && !act && (u.page === 'pit' || u.page === 'pause') ? '<b>Press any button on your controller.</b> Is there none? <u class="scr">Use the screen</u>' : null); if (act !== this.act0) { this.act0 = act; if (u.page === 'settings' && u.tab === 2) u.list(); } }
    if (!show) return false; const n = this.o.who ? this.o.who() || '-' : '-'; if (n !== this.name) { this.name = n; this.turn = 0; this.words = !q.told[n]; }
    // the words at the stick and the pedals are there until the driver has steered through one corner
    if (this.words && k) { const h = k.z[2]; if (this.h0 !== null && k.z[3] > 3) this.turn += Math.abs(Math.atan2(Math.sin(h - this.h0), Math.cos(h - this.h0))); this.h0 = h; if (this.turn > 1.3) { this.words = false; const K = Object.keys(q.told); if (K.length > 30) q.told = {}; q.told[n] = 1; if (this.o.save) this.o.save(); } } this.draw(); return true;
  }
  draw() {
    const T = this.th, L = T.L, on = T.s !== null, t = this.in.touch, f = on && T.f.get(T.s), x = on ? T.cx : L.cx, y = on ? T.cy : L.cy, dx = t.x * L.R, m = Math.sqrt(Math.max(0, L.R * L.R - dx * dx)), dy = f ? clamp(f.y - y, -m, m) : 0, s = [Math.round(x), Math.round(y), Math.round(dx * 2), Math.round(dy), t.thr.toFixed(2), t.brk, on, this.words, T.l, T.r].join(); if (s === this.last) return; this.last = s; const c = this.box.classList;
    c.toggle('st', on); c.toggle('new', this.words); this.ring.style.transform = `translate(${x}px,${y}px)`; this.knob.style.transform = `translate(${x + dx}px,${y + dy}px)`; this.tt.classList.toggle('on', t.thr > 0); this.br.classList.toggle('on', t.brk > 0); this.la.classList.toggle('on', T.l > 0); this.ra.classList.toggle('on', T.r > 0); this.fill.style.height = Math.round(t.thr * 100) + '%';
  }

  // ---------------------------------------------------------------- Settings, tab "Controls": on the screen or not, then the lines that make sense for it. pad = the lines of ui.js for a controller
  lines(pad) {
    const q = this.q, I = this.in, u = this.o.ui, scr = q.mode === 'screen', ar = () => q.steer === 'arrows', sk = () => SENS[q.steer], pick = (t, k, V, d) => ({ t, v: () => V[q[k]], d, lr: (n) => { const K = Object.keys(V); q[k] = K[(K.indexOf(q[k]) + n + K.length) % K.length]; this.changed(); } });
    return [pick('Controls', 'mode', { screen: 'On screen', pad: 'Controller' }, () => q.mode === 'screen' ? 'Buttons under your thumbs. Any button on a controller switches to it.' : I.active ? `${PADNAME[I.active.kind] || 'Controller'} connected. The screen stays free.` : 'Press any button on the controller now.'), ...(scr ? [pick('Steer with', 'steer', { stick: 'Stick', arrows: 'Arrows' }, () => ar() ? 'Two arrows. A tap is a small correction, hold to turn more.' : 'A stick under one thumb.'), { t: 'Steering sensitivity', v: () => Math.round(q[sk()] * 100) + '%', bar: () => q[sk()] - .5, d: () => ar() ? 'Lower is calmer: it takes longer until the wheels are fully turned.' : 'Lower is calmer: the thumb moves further for the same bend.', lr: (n) => { q[sk()] = clamp(Math.round(q[sk()] * 10 + n) / 10, .5, 1.5); this.changed(); } }, pick('Button size', 'size', { s: 'Small', m: 'Medium', l: 'Large' }, ''),
        { t: ar() ? 'Arrows' : 'Stick', v: () => this.th.L.rt ? 'Right' : 'Left', d: 'Throttle and brake are on the other side.', lr: () => { q.side = q.side === 'r' ? 'l' : 'r'; this.changed(); } }] : []),
      ...pad.filter(l => !scr || !/^(Steering sensitivity|Soft centre|Dead zone|Trigger|Vibration|Button names|Set up the controller)/.test(l.t)).map(l => l.t !== 'Standard values' ? l : { ...l, on: () => { q.steer = 'stick'; q.size = 'm'; q.side = 'l'; q.sens = q.sensA = 1; this.changed(); l.on(); } }), { t: 'What every button does', plain: 1, v: () => '', d: 'On the screen and on a controller.', on: () => u && u.open('controls') }];
  }
  // the small picture beside the lines: this screen with stick and pedals as they are chosen. false = show what the controller sends instead
  view(e) {
    const q = this.q; if (q.mode !== 'screen') { e.classList.remove('tcv'); this.seen = ''; return false; } const L = this.th.L, k = q.steer + q.size + q.side + L.W + L.H; if (this.seen === k && e.classList.contains('tcv')) return true; this.seen = k; e.classList.add('tcv'); const r = (b, c, t) => `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="20" class="${c}"/><text x="${b.x + b.w / 2}" y="${b.y + b.h - 22}">${t}</text>`;
    e.innerHTML = `<svg viewBox="-6 -6 ${L.W + 12} ${L.H + 12}"><rect width="${L.W}" height="${L.H}" rx="44" class="f"/>${L.ar ? [[L.la, -1], [L.ra, 1]].map(([b, d]) => `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="20" class="k"/><path class="w" d="M${b.x + b.w / 2 - d * 18} ${b.y + b.h / 2 - 28}l${d * 36} 28 ${-d * 36} 28z"/>`).join('') : `<circle cx="${L.cx}" cy="${L.cy}" r="${L.R}" class="r"/><circle cx="${L.cx}" cy="${L.cy}" r="${L.R * .43}" class="k"/><text x="${L.cx}" y="${L.cy - L.R - 16}">Steer</text>`}${r(L.b, 'b', 'Brake')}${r(L.t, 't', 'Throttle')}${L.icons.map(b => `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="14" class="i"/>`).join('')}</svg>`; return true;
  }
}
