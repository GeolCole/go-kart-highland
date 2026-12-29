// On-screen graphics while driving. Same design as the film overlay (film/hud.py), drawn on small canvases at device resolution.
import { plan, planAt, ACT, COR, L, LAP, leftRaw, rightRaw, N } from './track.js';

export const INK = '#14171a', WHITE = '#fff', SOFT = '#c6cdd3', BLUE = '#1b64be', AMBER = '#f7a400', RED = '#dc2f31', SLOT = '#68181b', SKY = '#7db4f5';
const PLATE = 'rgba(20,23,26,.93)', R = 8, F = (w, s, tab) => `${w} ${s}px ${tab ? 'InterT' : 'InterX'},Inter,"Segoe UI",sans-serif`;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x; const CAP = .7275, cap = (s) => CAP * s;
// cubic-bezier(.36,0,.16,1): gentle start, soft landing
const ES = (() => { const n = 200, X = new Float64Array(n + 1), Y = new Float64Array(n + 1); for (let i = 0; i <= n; i++) { const q = i / n; X[i] = 3 * (1 - q) ** 2 * q * .36 + 3 * (1 - q) * q * q * .16 + q ** 3; Y[i] = 3 * (1 - q) * q * q + q ** 3; } return (x) => { x = clamp(x, 0, 1); let a = 0, b = n; while (b - a > 1) { const m = (a + b) >> 1; if (X[m] <= x) a = m; else b = m; } return Y[a] + (Y[b] - Y[a]) * (x - X[a]) / Math.max(1e-9, X[b] - X[a]); }; })();

// wording of the printed phone card
export const CUE = { 'T1': 'RD board in front of you', 'T2': 'Castrol board in front of you', 'T5-6': 'Tyre nose by flax, tap 9 m later', 'T7': 'As the inside tyres start to curve', 'T8': 'Pirelli board ahead, tap 9 m later', 'T16-17': 'Straight after you clip turn 16' };
export const BACK = { 'T1': 'RD board slides past on your right', 'T2': 'Castrol board level on your left', 'T5-6': 'Just after you clip turn 6', 'T7': 'Just after the top of the loop', 'T8': 'You can see the arch', 'T16-17': 'Red no-entry signs in front of you' };
export const OFFSET = { 'T1': [-14.7, -8.5], 'T2': [-7, 19.3], 'T5-6': [-16.4, -4.4], 'T7': [-2, 23.4], 'T8': [-18.9, 1.7], 'T16-17': [-10.3, -14.7] };
const EDGE = [0]; for (let i = 0; i < COR.length - 1; i++) EDGE.push((COR[i].s_apex + COR[i + 1].s_apex) / 2);
export function turnAt(s) { let i = 0; while (i < EDGE.length - 1 && s >= EDGE[i + 1]) i++; return i + 1; }
export const STEP = Uint8Array.from({ length: N }, (_, i) => plan.brk[i] > .02 ? 2 : plan.thr[i] < .95 ? 1 : 0);     // pedal state of the plan: 0 full, 1 off, 2 brake
export const COL = [BLUE, AMBER, RED];

class Layer {      // mx = room at the sides for the shadow of the letters, so that it does not end in a hard edge
  constructor(root, w, h, css, mx = 0) { this.mx = mx; this.w = w; this.h = h; this.el = document.createElement('canvas'); this.el.style.cssText = 'position:absolute;pointer-events:none;' + css; root.appendChild(this.el); this.c = this.el.getContext('2d'); this.key = null; this.on = true; this.a = 1; }
  size(k, dpr) { this.k = k; const w = this.w + 2 * this.mx, W = Math.ceil(w * k * dpr), H = Math.ceil(this.h * k * dpr); if (this.el.width !== W || this.el.height !== H) { this.el.width = W; this.el.height = H; } this.el.style.width = w * k + 'px'; this.el.style.height = this.h * k + 'px'; if (this.mx) this.el.style.marginLeft = this.el.style.marginRight = -this.mx * k + 'px'; this.q = k * dpr; this.key = null; }
  show(on, tx = 0) { const a = on ? 1 : 0; if (a !== this.a) { this.a = a; this.el.style.transition = 'opacity .28s ease, transform .28s cubic-bezier(.36,0,.16,1)'; this.el.style.opacity = a; this.el.style.transform = on ? 'none' : `translateX(${tx}px)`; } return on; }
  begin(key) { if (key !== undefined && key === this.key) return null; this.key = key; const c = this.c; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.el.width, this.el.height); c.setTransform(this.q, 0, 0, this.q, this.mx * this.q, 0); c.textBaseline = 'alphabetic'; if ('fontKerning' in c) c.fontKerning = 'normal'; return c; }
}
function rr(c, x, y, w, h, r = R) { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else { c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); } }
function txt(c, x, y, t, size, w = 800, col = WHITE, al = 'left', tab = false, tr = 0) { c.font = F(w, size, tab); if ('letterSpacing' in c) c.letterSpacing = tr ? (tr * size).toFixed(2) + 'px' : '0px'; c.textAlign = al; c.fillStyle = col; c.fillText(t, x, y); if (tr && 'letterSpacing' in c) c.letterSpacing = '0px'; }
function wid(c, t, size, w = 800, tab = false) { c.font = F(w, size, tab); return c.measureText(t).width; }
export const fmt = (t, d = 2) => t == null || !Number.isFinite(t) ? '–' : t >= 100 ? `${Math.floor(t / 60)}:${(t % 60).toFixed(d).padStart(3 + d, '0')}` : t.toFixed(d);
export const sgn = (t, d = 2) => (t >= 0 ? '+' : '−') + Math.abs(t).toFixed(d);

const TAB = 118, PADX = 34, BAR = 20, BH = 172, TS = 58, CS = 36, MH = 232, CALLK = .64;

// what can be shown; each one has its own switch in the settings
export const SHOW0 = { line: true, map: true, speed: true, place: true, laps: true, time: true, delta: false, pedals: false, calls: false, ghost: false, notes: false, fps: false };
let DEEP = false;      // on a phone the figures stand in the sky with only a thin veil behind them: a stronger shadow of their own
const shade = (c, on = true) => { c.shadowColor = on ? DEEP ? 'rgba(8,10,12,.92)' : 'rgba(8,10,12,.62)' : 'transparent'; c.shadowBlur = on ? DEEP ? 18 : 14 : 0; c.shadowOffsetY = on ? 1 : 0; };

export class Hud {
  constructor(root) {
    this.root = root; this.k = 1; this.pad = 22;
    this.speed = new Layer(root, 330, 150, '', 20); this.ped = new Layer(root, 330, 92, '', 20); this.time = new Layer(root, 560, 152, '', 20); this.delta = new Layer(root, 420, 100, '', 20); this.call = new Layer(root, 846, BH, ''); this.map = new Layer(root, 400, MH + 44, ''); this.info = new Layer(root, 460, 84, '', 20); this.pop = new Layer(root, 720, 170, ''); this.place = new Layer(root, 380, 112, '', 20); this.lapL = new Layer(root, 380, 92, '', 20); this.race = false; this.lampEl = document.createElement('div'); this.lampEl.className = 'lamps'; this.lampEl.innerHTML = '<i></i>'.repeat(5); root.appendChild(this.lampEl);
    this.toastEl = document.createElement('div'); this.toastEl.className = 'toast'; root.appendChild(this.toastEl); this.revEl = document.createElement('div'); this.revEl.className = 'rev'; root.appendChild(this.revEl); this.kmh = 0; this.popT = 0; this.popV = null;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of [leftRaw, rightRaw]) for (let i = 0; i < q.n; i++) { x0 = Math.min(x0, q.x[i]); x1 = Math.max(x1, q.x[i]); y0 = Math.min(y0, q.y[i]); y1 = Math.max(y1, q.y[i]); } this.box = [x0, y0, x1, y1]; this.ms = MH / (y1 - y0); this.map.w = (x1 - x0) * this.ms + this.pad * 2; this.mapImg = null; this.mapCol = null; this.all = [this.speed, this.ped, this.time, this.delta, this.call, this.map, this.info, this.pop, this.place, this.lapL];
  }
  // ins = safe areas of a phone [top, right, bottom, left]; with touch buttons on the screen map and speed stand at the top left, away from the buttons. row = where the row of buttons at the top right begins (pixels from the left)
  setTouch(on, row = 0) { if (!!this.tch !== on || on && row !== this.row) { this.tch = DEEP = on; this.row = row; this.speed.key = null; if (this.args) this.resize(...this.args); } }
  resize(w, h, dpr, user = 1, ins = [0, 0, 0, 0]) {
    const k = this.k = Math.min(w / 1920, h / 1080) * user, g = Math.round(50 * k), q = CALLK, [iT, iR, iB, iL] = ins, gl = g + iL, tc = this.tch, tb = tc ? this.row ? w - iR - this.row + 14 : 184 : 0; this.w = w; this.h = h; for (const l of this.all) l.size(l === this.call ? k * q : k, dpr); const P = (l, s) => { for (const e of ['left', 'right', 'top', 'bottom']) l.el.style[e] = ''; Object.assign(l.el.style, s); };
    const mw = tc ? this.map.w * k * .8 : 0; if (tc) { this.map.size(k * .8, dpr); P(this.map, { left: gl - this.pad * k + 'px', top: iT + g - this.pad * k + 'px' }); P(this.speed, { left: gl + 'px', top: iT + g + (MH * .8 - 14) * k + 'px' }); P(this.ped, { right: iR + tb + 14 + 'px', top: iT + g - 16 * k + 'px' }); } else { P(this.map, { left: gl - this.pad * k + 'px', bottom: iB * .6 + g - this.pad * k + 'px' }); P(this.speed, { right: .62 * g + iR + 'px', bottom: iB * .6 + .5 * g - 14 * k + 'px' }); P(this.ped, { right: .62 * g + iR + 'px', bottom: iB * .6 + .5 * g + 128 * k + 'px' }); }
    const x = gl + mw, y = iT + g; P(this.place, { left: x + 'px', top: y - 16 * k + 'px' }); P(this.lapL, { left: x + 'px', top: y + 92 * k + 'px' }); P(this.time, { left: x + 'px', top: y + 'px' }); P(this.delta, { left: x + 'px', top: y + (this.race ? 182 : 150) * k + 'px' }); this.args = [w, h, dpr, user, ins]; P(this.call, { left: (w - 846 * k * q) / 2 + 'px', top: (tc && this.row && (w + 846 * k * q) / 2 > this.row - 8 ? iT + 66 : g) + 'px' });      // the coach call goes under the row of buttons when it is too wide
    P(this.info, { right: g + iR + tb + 'px', top: iT + g + (tc ? 70 * k : 0) + 'px' }); P(this.pop, { left: (w - 720 * k) / 2 + 'px', top: g + 'px' });
    this.root.style.setProperty('--k', k.toFixed(4)); this.root.style.setProperty('--tow', Math.round(w - 2 * (gl + 272 * k)) + 'px'); this.mapImg = null; this.dpr = dpr;      // --tow: so wide may a message be next to the speed at the top left of a phone
  }
  sx(x) { return this.pad + (x - this.box[0]) * this.ms; } sy(y) { return this.pad + MH - (y - this.box[1]) * this.ms; }
  drawMap(col) {                                            // quiet white ribbon; with coach calls on, the marks are coloured
    const l = this.map, cv = document.createElement('canvas'); cv.width = l.el.width; cv.height = l.el.height; const c = cv.getContext('2d'), path = (a, b) => { c.beginPath(); for (let k = a; k <= b; k++) c[k === a ? 'moveTo' : 'lineTo'](this.sx(plan.x[k % N]), this.sy(plan.y[k % N])); }; c.setTransform(l.q, 0, 0, l.q, 0, 0); c.lineJoin = c.lineCap = 'round';
    c.save(); c.shadowColor = 'rgba(8,10,12,.75)'; c.shadowBlur = 9 * l.q; path(0, N); c.closePath(); c.lineWidth = 7; c.strokeStyle = 'rgba(12,14,16,.55)'; c.stroke(); c.restore(); path(0, N); c.closePath(); c.lineWidth = 4.2; c.strokeStyle = 'rgba(255,255,255,.95)'; c.stroke();
    if (col) { c.lineCap = 'butt'; c.lineWidth = 5; let i = 0; while (i < N) { let j = i; while (j < N && STEP[j] === STEP[i]) j++; if (STEP[i]) { path(i, j); c.strokeStyle = COL[STEP[i]]; c.stroke(); } i = j; } }
    const X = this.sx(plan.x[0]), Y = this.sy(plan.y[0]), tx = plan.tx[0], ty = plan.ty[0]; c.lineCap = 'butt'; c.beginPath(); c.moveTo(X - ty * 9, Y - tx * 9); c.lineTo(X + ty * 9, Y + tx * 9); c.lineWidth = 3; c.strokeStyle = WHITE; c.stroke(); this.mapImg = cv; this.mapCol = col;
  }
  setRace(on) { if (this.race !== on) { this.race = on; if (this.args) this.resize(...this.args); } }
  // five red lamps; n = how many are lit, -1 = put the lights away
  lights(n, go) { const e = this.lampEl; e.classList.toggle('on', this.lampOn = n >= 0); this.lower(); e.classList.toggle('grn', !!go); [...e.children].forEach((q, i) => q.classList.toggle('r', i < n)); }
  // a line of text stands at the top in the sky, never across the hands or the kart; it moves down when a lap time, a call or the starting lights are there, and stays down until it has gone
  lower() { const lo = this.popT > 0 || !!this.cOn || !!this.lampOn || !!this.tOn && !!this.tLo; if (lo !== this.tLo) { this.tLo = lo; this.toastEl.classList.toggle('lo', lo); } }
  toast(t, ms = 2200) { this.lower(); this.toastEl.innerHTML = /^<span class="sy"/.test(t) ? t : `<span>${t}</span>`; this.toastEl.classList.add('on'); this.tOn = true; clearTimeout(this.tt); if (ms) this.tt = setTimeout(() => this.untoast(), ms); } untoast() { this.toastEl.classList.remove('on'); this.tOn = false; clearTimeout(this.tt); }
  review(html) { if (html) { this.revEl.innerHTML = html; this.revEl.classList.add('on'); } else this.revEl.classList.remove('on'); }
  lap(t, sub, tone, secs = 4.2) { this.popV = { t, sub, tone }; this.popT = secs; this.lower(); } unpop() { this.popT = 0; }

  // m: what the game knows this frame, m.show: the switches
  update(m, dt) {
    const v = m.show, none = m.hidden; this.root.style.opacity = none ? 0 : 1; if (none) return; if (this.speed.show(v.speed)) this.drawSpeed(m); if (this.ped.show(v.pedals)) this.drawPedals(m, v.speed); if (this.map.show(v.map)) this.drawKartMap(m, v.calls); if (this.time.show(v.time)) this.drawTime(m); if (this.delta.show(v.delta && (m.gaps ? m.gaps.length > 0 : m.dRef !== null || m.dBest !== null))) this.drawDelta(m); if (this.info.show(!!m.infoA)) this.drawInfo(m); if (this.place.show(!!v.place)) this.drawPlace(m); if (this.lapL.show(!!v.laps)) this.drawLaps(m); this.drawCall(m, v.calls);
    if (this.popT > 0) this.popT -= dt; if (this.pop.show(this.popT > 0)) this.drawPop();
    this.lower(); const veil = !!this.tch && !!(v.map || v.speed || v.time || v.place || v.laps); if (veil !== this.tVeil) { /* on a phone map and times lie on a soft dark veil */ this.tVeil = veil; this.root.classList.toggle('veil', veil); }
  }
  drawSpeed(m) { this.kmh = Math.abs(m.kmh - this.kmh) < .55 ? this.kmh : Math.round(m.kmh); const c = this.speed.begin(this.kmh); if (!c) return; shade(c); const y = 118, u = wid(c, 'km/h', 26, 600); if (this.tch) { const x = 144; txt(c, x, y, String(this.kmh), 112, 800, WHITE, 'right', true, -.03); txt(c, x + 13, y, 'km/h', 38, 700, 'rgba(255,255,255,.94)'); return; } txt(c, 330 - u, y, 'km/h', 26, 600, 'rgba(255,255,255,.86)'); txt(c, 330 - u - 14, y, String(this.kmh), 112, 800, WHITE, 'right', true, -.03); }
  drawPedals(m, sp) { // steering on top, throttle and brake below: slim bars
    void sp; const c = this.ped.begin(), W = 250, x0 = 330 - W; c.save(); shade(c); const bar = (y, h, v, col) => { c.fillStyle = 'rgba(255,255,255,.24)'; c.fillRect(x0, y, W, h); if (v > .003) { c.fillStyle = col; c.fillRect(x0, y, W * v, h); } }; bar(44, 9, m.thr, '#3f86dd'); bar(66, 9, m.brk, '#ee4447'); c.fillStyle = WHITE; c.fillRect(x0 + W * .2 - 1, 63, 2, 15); c.restore(); c.fillStyle = 'rgba(255,255,255,.24)'; c.fillRect(x0, 22, W, 3); c.fillStyle = WHITE; c.fillRect(x0 + W / 2 - 1, 17, 2, 13); const p = clamp(-m.wheel / 1.75, -1, 1), X = x0 + W / 2 + p * W / 2; c.save(); shade(c); c.beginPath(); c.arc(X, 23.5, 8, 0, 7); c.fillStyle = WHITE; c.fill(); c.restore();
  }
  // the lap timer (clock.js): the time, beside it the gap at the last bend or why the lap does not count, below it last and best lap
  drawClock(q) {
    const c = this.time.begin(q.key); if (!c) return; shade(c); txt(c, 0, 58, q.t, 64, 800, q.grey ? 'rgba(255,255,255,.62)' : WHITE, 'left', true, -.02); const x = wid(c, q.t, 64, 800, true) - 1.28 * q.t.length + 20;
    q.rows.forEach((r, i) => { const y = 101 + i * 37; txt(c, 1, y, r[0], 28, 600, 'rgba(255,255,255,.9)'); txt(c, 76, y, r[1], 28, 800, r[2] ? 'rgba(255,255,255,.62)' : WHITE, 'left', true); });
    const t = q.why || q.gap, s = q.why ? 26 : 34; if (!t) return; c.shadowColor = 'transparent'; c.shadowBlur = 0; c.fillStyle = q.tone === 1 && !q.why ? 'rgba(27,100,190,.94)' : 'rgba(14,17,20,.72)'; rr(c, x, 12, wid(c, t, s, q.why ? 700 : 800, !q.why) + 26, 46, 8); c.fill(); txt(c, x + 13, 35 + cap(s) / 2, t, s, q.why ? 700 : 800, WHITE, 'left', !q.why);      // on a plate, blue = faster: readable in front of any sky
  }
  drawTime(m) { if (m.clock) return this.drawClock(m.clock); const t = m.time == null ? '–' : (Math.floor(m.time * 10 + 1e-6) / 10).toFixed(1), c = this.time.begin(t); if (!c) return; shade(c); txt(c, 0, 58, t, 64, 800, WHITE, 'left', true, -.02); }
  drawPlace(m) { const c = this.place.begin(`${m.place}/${m.count}`); if (!c) return; shade(c); const a = String(m.place); txt(c, 0, 92, a, 112, 800, WHITE, 'left', true, -.03); txt(c, wid(c, a, 112, 800, true) - 112 * .03 * a.length + 12, 92, `/ ${m.count}`, 44, 700, 'rgba(255,255,255,.86)', 'left', true); }
  drawLaps(m) { const c = this.lapL.begin(`${m.lap}/${m.of}/${m.lastT || ''}`); if (!c) return; shade(c); txt(c, 2, 38, `Lap ${m.lap} / ${m.of}`, 34, 700, WHITE, 'left', true); if (m.lastT) { txt(c, 2, 76, 'Last', 28, 600, 'rgba(255,255,255,.86)'); txt(c, 77, 76, m.lastT, 28, 800, WHITE, 'left', true); } }
  drawDelta(m) { if (m.gaps) { const c = this.delta.begin(m.gaps.join('|')); if (!c) return; shade(c); m.gaps.forEach((r, i) => { const y = 34 + i * 42; txt(c, 0, y, r[0], 34, 800, WHITE, 'left', true); txt(c, 96, y, r[1], 26, 600, 'rgba(255,255,255,.86)'); }); return; } const a = m.dRef, b = m.dBest, f = (d) => sgn(Math.round(d * 20) / 20, 2), rows = []; if (b !== null) rows.push([f(b), 'your best', b]); if (a !== null) rows.push([f(a), 'perfect lap', a]); const c = this.delta.begin(rows.map(r => r[0] + r[1]).join('|')); if (!c) return; shade(c); rows.forEach((r, i) => { const y = 34 + i * 42; txt(c, 0, y, r[0], 34, 800, r[2] < .3 ? WHITE : '#ffc044', 'left', true); txt(c, 112, y, r[1], 26, 600, 'rgba(255,255,255,.86)'); }); }
  drawInfo(m) { const c = this.info.begin(`${m.infoA}|${m.infoB}`); if (!c) return; shade(c); txt(c, 460, 40, m.infoA, 42, 800, WHITE, 'right', /^[\d:]+$/.test(m.infoA)); if (m.infoB) txt(c, 460, 74, m.infoB, 26, 600, 'rgba(255,255,255,.86)', 'right'); }
  drawPop() { const q = this.popV; if (!q) return; const c = this.pop.begin(q.t + q.sub); if (!c) return; shade(c); txt(c, 360, 92, q.t, 104, 800, WHITE, 'center', true, -.03); if (!q.sub) return; c.font = '600 32px InterX,Inter,sans-serif'; const w = Math.min(700, c.measureText(q.sub).width + 44), x = 360 - w / 2; c.shadowColor = 'transparent'; c.shadowBlur = 0; c.fillStyle = q.tone === 'good' ? 'rgba(27,100,190,.94)' : 'rgba(14,17,20,.72)'; rr(c, x, 108, w, 50, 8); c.fill(); txt(c, 360, 144, q.sub, 32, q.tone === 'good' ? 700 : 600, WHITE, 'center'); }
  drawKartMap(m, col) {
    if (!this.mapImg || this.mapCol !== !!col) this.drawMap(!!col); const c = this.map.begin(); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.mapImg, 0, 0); c.restore(); const dot = (x, y, r, a, b) => { c.beginPath(); c.arc(x, y, r + 2.6, 0, 7); c.fillStyle = b; c.fill(); c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = a; c.fill(); }; if (m.dots) for (const q of m.dots) dot(this.sx(q.x), this.sy(q.y), 4.6, q.c, INK); if (m.ghost) dot(this.sx(m.ghost.x), this.sy(m.ghost.y), 4, '#9cc7fb', INK); dot(this.sx(m.x), this.sy(m.y), 7.5, BLUE, WHITE);
  }

  // the co-driver: announces the next mark 1.6 s ahead, turns over on the mark itself (film design, smaller)
  drawCall(m, on) {
    const q = on ? m.call : null, l = this.call; if (!q) { if (this.cOn) { this.cOn = false; this.cOut = m.now; } const o = clamp((m.now - (this.cOut || 0)) / .26, 0, 1); if (o >= 1 || !this.cLast) { if (l.key !== 'x') { l.begin('x'); this.cLast = null; } return; } this.paintCall(this.cLast, 1, ES(o), 1); return; }
    if (this.popT > .3 && q.k !== 'in') this.popT = .3; if (!this.cOn || !this.cLast || this.cLast.a !== q.a) { if (!this.cOn || !this.cLast) this.cIn = m.now; this.cOn = true; if (!this.cLast || this.cLast.a !== q.a || this.cLast.k !== q.k) this.cPrev = this.cLast && this.cLast.a === q.a ? this.cLast : null; this.cFlip = this.cPrev ? m.now : -9; } else if (this.cLast.k !== q.k) { this.cPrev = this.cLast; this.cFlip = m.now; }
    this.cLast = { a: q.a, k: q.k, p: q.p }; const e = ES((m.now - this.cIn) / .3), f = clamp((m.now - this.cFlip) / .1, 0, 1), fl = f < .33 ? .62 : f < .66 ? .88 : 1; this.paintCall(this.cLast, e, 0, this.cPrev ? fl : 1);
  }
  paintCall(q, e, out, fl) {
    const l = this.call, c = l.begin(), W = 846; c.save(); rr(c, W * out, 0, Math.max(.01, W * e - W * out), BH); c.clip(); if (fl < 1 && this.cPrev) { c.save(); c.beginPath(); c.rect(0, 0, W, BH * (1 - fl)); c.clip(); this.face(c, this.cPrev, W, 0); c.restore(); } c.save(); c.beginPath(); c.rect(0, BH * (1 - fl), W, BH * fl); c.clip(); this.face(c, q, W, 26 * (1 - e)); c.restore(); c.restore();
  }
  face(c, q, W, dx) {
    const a = q.a, k = q.k, br = a.on !== undefined, half = a.kind === 'half', x = TAB + PADX + dx, one = 27 + cap(TS), two = one + 25 + cap(CS), full = k === 'full', [bg, tx] = { in: [INK, WHITE], lift: [AMBER, INK], brake: [RED, WHITE], coast: [AMBER, INK], full: [BLUE, WHITE] }[k]; c.fillStyle = k === 'in' ? PLATE : bg; c.fillRect(0, 0, W, BH); if (!full) { c.fillStyle = br ? RED : AMBER; c.fillRect(0, 0, TAB, BH - (k === 'brake' ? 0 : BAR + 4)); } txt(c, TAB / 2, (BH - BAR) / 2 + cap(84) / 2, String(a.n), 84, 800, full || br ? WHITE : INK, 'center');
    if (k === 'in' || k === 'lift' || k === 'brake') { if (br) { c.globalAlpha = k === 'brake' ? .5 : 1; txt(c, x, one, 'LIFT,', TS, 800, tx); const w = wid(c, 'LIFT, ', TS); c.globalAlpha = k === 'lift' ? .5 : 1; txt(c, x + w, one, 'TAP BRAKE 20%', TS, 800, tx); c.globalAlpha = 1; } else txt(c, x, one, half ? 'HALF LIFT' : 'LIFT', TS, 800, tx); txt(c, x, two, half && k === 'lift' ? 'Half throttle, two thirds of a second' : CUE[a.c], CS, 600, k === 'in' ? SOFT : tx); }
    if (k === 'coast') { txt(c, x, one, 'FOOT OFF', TS, 800, tx); txt(c, x, two, 'Coast, then full throttle', CS, 600, tx); } if (full) { txt(c, x, one, 'FULL THROTTLE', TS, 800, tx); txt(c, x, two, BACK[a.c], CS, 600, tx); }
    const bar = (col, base, tick) => { const y = BH - BAR, h = W / 2 * clamp(q.p, 0, 1); c.fillStyle = base; c.fillRect(0, y, W, BAR); c.fillStyle = tick; c.fillRect(W / 2 - 2, y, 4, BAR); c.fillStyle = col; c.fillRect(0, y, h, BAR); c.fillRect(W - h, y, h, BAR); }; if (k === 'in') bar(AMBER, 'rgba(255,255,255,.16)', 'rgba(255,255,255,.9)'); if (k === 'lift') bar(br ? RED : BLUE, 'rgba(20,23,26,.16)', INK); if (k === 'coast') bar(BLUE, 'rgba(20,23,26,.16)', INK);
  }
}
// which announcement belongs to a position; v = speed in m/s. LEAD seconds before the mark, HOLD seconds of FULL THROTTLE after it
export function callAt(s, v, lead = 1.6, hold = 1.05) {
  const u = Math.max(v, 4); for (const a of ACT) { let d = a.lift - s; if (d > L / 2) d -= L; if (d < -L / 2) d += L; if (d > 0) { if (d / u < lead && (!prevEnd(a) || s > prevEnd(a) || s < a.lift && a.n === 1)) return { a, k: 'in', p: 1 - d / u / lead }; continue; } const x = s; if (x < a.press && x >= a.lift) { if (a.on !== undefined) { if (x < a.on) return { a, k: 'lift', p: (x - a.lift) / (a.on - a.lift) }; if (x < a.off) return { a, k: 'brake', p: 0 }; return { a, k: 'coast', p: (x - a.off) / (a.press - a.off) }; } return { a, k: 'lift', p: (x - a.lift) / (a.press - a.lift) }; } if (x >= a.press && (x - a.press) / u < hold) return { a, k: 'full', p: 0 }; } return null;
}
function prevEnd(a) { const i = ACT.indexOf(a); return i > 0 ? ACT[i - 1].full : 0; }
export function nextMark(s) { for (const a of ACT) if (s < a.full) return a; return ACT[0]; }
export { LAP };
