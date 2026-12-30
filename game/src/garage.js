// Page "Kart and look": four drivers to start with, size, helmet, clothes, kart colours and number, live on the parked kart, which turns slowly. Every driver name keeps its own look.
import { PALETTE, SKIN, HEIGHTS, HELMETS, VISORS, OUTFITS, HANDS, DEFAULT, BARE, gloves, encode, decode, random } from './avatar.js';
import { around, EDGE } from './kartcam.js';
import { KART_COLOURS, STOCK, kartHex, kartItems, kartLook, randomKart, swatch, isOwn } from './kartlook.js';
import { FACES } from './faces.js';
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, mod = (x, n) => ((x % n) + n) % n, keyOf = (n) => String(n || '').trim().toLowerCase();
export const TABS = ['Driver', 'Helmet', 'Clothes', 'Kart'];
const VIS = { dark: 'Dark', mirror: 'Mirror', clear: 'Clear' }, OUT = { suit: 'Race suit', hoodie: 'Hoodie', tee: 'T-shirt' };
const FIELDS = [['build', 'height', 'skin'], ['helmet', 'hc1', 'hc2', 'visor'], ['outfit', 'oc1', 'oc2', 'hands', 'gc', 'shoe'], ['kc1', 'kc2', 'number']];
// what the camera looks at: angle from straight ahead (minus = from the right-hand side, over the tyres; on the left there is the sun, and beyond 45 degrees the roof's first post), height angle, distance, target in kart axes, lens, how far the kart stands to the right. w = so far it turns to both sides by itself (rad), T = there and back (s)
export const SHOTS = [{ a: .08, e: .15, d: 3.05, t: [-.02, 0, .62], f: 33, pan: .165, w: .52, T: 26 }, { a: .06, e: .07, d: 1.95, t: [-.08, 0, .97], f: 25, pan: .125, w: .62, T: 24 }, { a: .06, e: .22, d: 2.75, t: [.10, 0, .56], f: 31, pan: .155, w: .54, T: 26 }, { a: -.36, e: .235, d: 3.65, t: [.10, 0, .43], f: 33, pan: .165, w: .95, T: 34 }];
const AMIN = -2.35, AMAX = .66;
// the four drivers, side by side. Skin, kart colours and number are not part of them. The first one is the driver everybody starts with
const look = ({ kc1, kc2, number, skin, ...q }) => q;
export const DRIVERS = [
  ['Man', look(DEFAULT)],
  ['Woman', { build: 'f', height: 1.65, helmet: 2, hc1: 3, hc2: 7, visor: 'dark', outfit: 'suit', oc1: 7, oc2: 3, hands: 'gloves', gc: 2, shoe: 0 }],
  ['Boy', { build: 'm', height: 1.40, helmet: 4, hc1: 0, hc2: 9, visor: 'dark', outfit: 'hoodie', oc1: 9, oc2: 20, hands: 'gloves', gc: 0, shoe: 3 }],
  ['Girl', { build: 'f', height: 1.30, helmet: 5, hc1: 16, hc2: 3, visor: 'dark', outfit: 'tee', oc1: 16, oc2: 20, hands: BARE ? 'bare' : 'gloves', gc: 2, shoe: 3 }]];
export const which = (a) => (a.height < 1.53 ? 2 : 0) + (a.build === 'f' ? 1 : 0);

// one look per name. Pure functions over the stored settings { look, looks }, tested in node
export const STD = encode(DEFAULT), OLD = '105113c0140001480001';      // OLD: the look everybody started with until 0.9.1
export function lookFor(cfg, name) { const q = cfg.looks && cfg.looks[keyOf(name)]; return typeof q === 'string' && q[0] === '1' ? q : null; }
export function keepLook(cfg, name, code) { if (!cfg.looks || typeof cfg.looks !== 'object') cfg.looks = {}; cfg.look = code; const k = keyOf(name); if (k) cfg.looks[k] = code; return code; }
// the driver changes: take the look of that name. A new name starts with the real kart; the first name ever takes over what was chosen before there was a name
export function wearLook(cfg, name) { const q = lookFor(cfg, name); if (q) cfg.look = q; else keepLook(cfg, name, cfg.looks && Object.keys(cfg.looks).length ? STD : cfg.look || STD); return cfg.look; }
// until 0.9.1 everybody started in the hoodie "Navy", which looked like graphite, and with black gloves. Navy is a real navy now: whoever has never touched the clothes keeps his hoodie and gets the light gloves, once per device
const newClothes = (q) => typeof q === 'string' && q.length === 20 && q.slice(8, 14) === OLD.slice(8, 14) ? q.slice(0, 8) + STD.slice(8, 14) + q.slice(14) : q;
export function newGloves(cfg) { if (cfg.gloves) return; cfg.gloves = 1; cfg.look = newClothes(cfg.look); const L = cfg.looks; if (L && typeof L === 'object') for (const k in L) L[k] = newClothes(L[k]); }
// "Surprise me": the part of this page only. On the first one a whole new driver with a kart, every third one a child
export function surprise(a, tab, rnd = Math.random) { const r = random(rnd), o = {}; if (tab === 3) Object.assign(o, randomKart(rnd), { number: 1 + Math.floor(rnd() * 99) }); else if (tab === 0) { Object.assign(o, r); const c = rnd() < .33, i = rnd(); o.height = c ? HEIGHTS[2 + Math.floor(i * 6)] : HEIGHTS[9 + Math.floor(i * 7)]; } else for (const k of FIELDS[tab]) o[k] = r[k]; return { ...a, ...o }; }
export const lucky = (a, rnd) => surprise(surprise(a, 1, rnd), 3, rnd);                                      // new helmet, kart colours and number, the person stays

export class Garage {
  constructor(g) {
    this.g = g; this.tab = 0; this.c = { ...SHOTS[0], t: SHOTS[0].t.slice() }; this.az = this.el = this.ph = this.go = this.hand = 0; this.key = ''; this.on = false; this.who = undefined; this.own = []; this.a = decode(g.cfg.look || STD);
    newGloves(g.cfg); g.board.on('change', () => this.driver()); this.driver();
  }
  // called whenever the driver may have changed; also used by the family challenge and the split screen
  driver(name = this.g.board.player()) { if (name === this.who) return; this.who = name; this.own = []; this.tab = 0; const c = this.g.cfg; if (name) wearLook(c, name); this.a = decode(c.look || STD); this.show(); }
  luck() { this.set(lucky(this.a)); }                                                                       // new helmet and kart for the present driver
  // the picture of this page is a little darker than the pits: in the full sun strong colours turn pale. The dot and the sunlit side shall look the same
  show() { const w = this.g.world, k = w && w.kart, C = w && w.post && w.post.C; if (C && C.uDim) C.uDim.value = this.on ? .75 : 1; if (k && k.setLook) k.setLook(this.a); }
  set(o) { this.a = { ...this.a, ...o }; keepLook(this.g.cfg, this.who, encode(this.a)); this.dirty = true; this.show(); }
  // one of the four drivers. What somebody has changed on one of them is still there when he comes back to it
  take(j) { const a = this.a, w = which(a); if (j === w || !DRIVERS[j]) return; this.own[w] = look(a); const { kc1, kc2, number, skin } = a; this.set({ ...(this.own[j] || DRIVERS[j][1]), kc1, kc2, number, skin }); }

  // ---------------------------------------------------------------- the lists
  // A on a colour or a number means "keep it": on to the next line, not to the next colour. A tap or a click on a line with dots, digits or a bar only selects it, on the others it takes the next one
  items() { const L = this.lines(), u = this.g.ui, A = () => this.g.input.edge.includes('A'), down = () => { u.sel = u.i[u.page] = Math.min(u.sel + 1, u.its.length - 1); u.list(); }; for (const q of L) if (q.lr && !q.on && !q.two) q.on = () => { if (A()) down(); else if (!q.html && !q.pal && !q.dots && !q.num && !q.bar) { q.lr(1); u.list(); } }; return L; }
  lines() {
    const g = this.g, a = () => this.a, S = (o) => this.set(o), col = (k, t, d = '') => ({ t, d, pal: k, v: () => swatch(PALETTE[a()[k]][1]) + PALETTE[a()[k]][0], lr: (n) => S({ [k]: mod(a()[k] + n, PALETTE.length) }) }), pick = (k, t, L, f, d = '') => ({ t, d, two: L.length === 2, v: () => f(a()[k]), lr: (n) => S({ [k]: L[mod(L.indexOf(a()[k]) + n, L.length)] }) });
    const luck = { t: 'Surprise me', d: ['A whole new driver with a kart to go with it.', 'Any helmet.', 'Any clothes.', 'Two colours that go together, and any number.'][this.tab], on: () => { S(surprise(this.a, this.tab)); g.ui.list(); } };
    if (this.tab === 3) { const L = kartItems(a, S); L[0].pal = 'kc1'; for (const q of L) if (q.t === 'Second colour') q.pal = 'kc2'; return [...L, luck, { t: 'The real kart', d: 'Orange and black, number 48.', on: () => { S({ ...STOCK, number: DEFAULT.number }); g.ui.list(); } }]; }
    if (this.tab === 1) return [{ t: 'Design', v: () => HELMETS[a().helmet], lr: (n) => S({ helmet: mod(a().helmet + n, HELMETS.length) }), d: '' }, col('hc1', 'Colour'), ...(a().helmet ? [col('hc2', 'Pattern colour')] : []), pick('visor', 'Visor', VISORS, v => VIS[v]), luck];
    if (this.tab === 2) return [pick('outfit', 'Clothes', OUTFITS, v => OUT[v]), col('oc1', { suit: 'Suit colour', hoodie: 'Hoodie colour', tee: 'T-shirt colour' }[a().outfit]), col('oc2', a().outfit === 'suit' ? 'Stripes' : 'Trousers'), ...(BARE ? [{ t: 'Gloves', v: () => a().hands === 'gloves' ? 'On' : 'Off', sw: () => a().hands === 'gloves', lr: () => S({ hands: a().hands === 'gloves' ? 'bare' : 'gloves' }), on: () => { S({ hands: a().hands === 'gloves' ? 'bare' : 'gloves' }); g.ui.list(); }, d: '' }] : []), ...(gloves(a()) ? [col('gc', BARE ? 'Glove colour' : 'Gloves')] : []), col('shoe', 'Shoes'), luck];
    return [{ t: 'Driver', html: this.cards(), d: 'Size, helmet and clothes. Change what you like afterwards.', lr: (n) => this.take(n >= 10 ? n - 10 : mod(which(a()) + n, DRIVERS.length)) },
      { t: 'Height', v: () => a().height.toFixed(2) + ' m', bar: () => (a().height - HEIGHTS[0]) / (HEIGHTS[HEIGHTS.length - 1] - HEIGHTS[0]), lr: (n) => S({ height: HEIGHTS[clamp(Math.round((a().height - HEIGHTS[0]) / .05) + n, 0, HEIGHTS.length - 1)] }), d: 'For the looks only. Everybody drives the same kart.' }, { t: 'Skin', pal: 'skin', v: () => swatch(SKIN[a().skin]) + `${a().skin + 1} of ${SKIN.length}`, lr: (n) => S({ skin: mod(a().skin + n, SKIN.length) }), d: '' }, { t: 'Name', plain: 1, v: () => esc(g.board.player()) || 'No name', d: 'Every name keeps its own look.', on: () => g.ui.open('name') }, luck];
  }
  // the four drivers as pictures in one line. data-d = the step ui.js hands to lr(): 10 and more means exactly this one
  cards() { const w = which(this.a); return `<span class="gcd" role="group">${DRIVERS.map(([t], i) => `<b data-d="${10 + i}" role="button" class="${i === w ? 'on' : ''}">${FACES[i] ? `<img src="${FACES[i]}" alt="" draggable="false">` : ''}<em>${t}</em></b>`).join('')}</span>`; }
  // with a controller the line at the bottom also names the right stick, nobody would find it otherwise. Everything else: the usual line of ui.js
  foot() { const u = this.g.ui, q = u.its && u.its[u.sel], P = typeof document !== 'undefined' && document.body.classList.contains('phone'); if (u.fam !== 'xbox' && u.fam !== 'ps' || !q) return ''; return `${P ? '' : `<span>${q.lr ? '<i class="pl">◄ ►</i> Change' : `${u.s('A')} Choose`}</span>`}${P && this.strip(q).length > 8 ? '' : `<span>${u.s('RS')} Look around</span>`}<span class="back">${u.s('B')} Back</span>`; }
  // tabs under the title
  head() { const u = this.g.ui; const W = u.fam === 'wheel'; return `<div class="tabs">${W ? '' : u.s('LB')}${TABS.map((t, i) => `<a data-gt="${i}" class="${i === this.tab ? 's' : ''}">${t}</a>`).join('')}${u.s(W ? 'Y' : 'RB')}</div>`; }
  // everything the selected line can be, as dots: [background, chosen, choose()]. For the number the ten digits
  strip(q = this.g.ui.its && this.g.ui.its[this.g.ui.sel]) {
    if (!q) return []; if (q.dots) return q.dots(); if (q.num) return ['xbox', 'ps'].includes(this.g.ui.fam) ? [] : Array.from({ length: 10 }, (_, i) => [null, false, () => this.digit(i), i]); const k = q.pal; if (!k) return []; const a = this.a, kart = k === 'kc1' || k === 'kc2', own = kart && isOwn(a[k]), L = (k === 'skin' ? SKIN : (kart ? KART_COLOURS : PALETTE).map(c => c[1])).map((c, j) => [c, a[k] === j, () => this.set({ [k]: j })]);
    if (kart) L.push([own ? kartHex(a[k]) : 'conic-gradient(from 20deg,#d8483f,#e0b13a,#6cb54a,#3aa7a9,#3f6fc4,#8f4fb3,#d8483f)', own, () => { if (!isOwn(this.a[k])) q.lr(KART_COLOURS.length - this.a[k]); }]); return L;
  }
  // digits one after the other: 2, then 7 within two seconds = 27
  digit(n) { const t = this.clock || 0, b = t - (this.tD || -9) < 2 ? this.a.number * 10 + n : n; this.tD = t; const v = b >= 1 && b <= 99 ? b : n; if (v) this.set({ number: v }); }

  // ---------------------------------------------------------------- the page (plug points of ui.js / main.js, see NOTES.md)
  page() { return { title: 'Kart and look', head: () => this.head(), items: () => this.items(), html: () => '<div class="gpal"></div>', foot: () => this.foot(), scrim: 'pit', cls: 'garage', open: () => this.open(), close: () => this.close() }; }
  open() { this.g.hooks.home && this.g.hooks.home(); this.on = true; this.key = ''; this.fresh = 1; this.az = this.el = this.ph = this.go = this.hand = 0; style(); this.ears(); this.show(); }
  close() { this.on = false; this.show(); if (this.g.cams.over === this.over) this.g.cams.over = null; if (this.dirty) { this.dirty = false; this.g.hooks.save(); } }
  // with fingers or the mouse the first colour is selected at once: page, tab, dot are three taps
  turn(n) { this.tab = mod(this.tab + n, TABS.length); this.az = this.el = this.ph = this.go = this.hand = 0; const u = this.g.ui, L = this.lines(), f = u.fam === 'touch' || u.mouse ? L.findIndex(q => q.pal) : 0; u.sel = f > 0 && this.tab ? f : 0; if (u.i) u.i[u.page] = u.sel; u.draw(); this.key = ''; this.g.hooks.beep('menu'); }
  tick(dt) {
    const g = this.g, u = g.ui, e = g.input.edge; if (!this.on) return; this.clock = (this.clock || 0) + dt; for (const a of e) { if (a === 'LB') this.turn(-1); else if (a === 'RB' || a === 'Y' && u.fam === 'wheel') this.turn(1); }
    const p = u.pg.querySelector('.gpal'), q = u.its && u.its[u.sel], k = `${this.tab}|${u.sel}|${q ? q.t : ''}|${q && (q.pal || q.dots || q.num) ? encode(this.a) : ''}`; if (p && (k !== this.key || p !== this.pe)) { this.key = k; this.pe = p; this.paint(p, u); } this.camera(dt);
  }
  paint(p, u) {
    const L = this.strip(), n = L.length; while (p.children.length > n) p.lastChild.remove(); while (p.children.length < n) { const i = document.createElement('i'); i.dataset.to = p.children.length; i.setAttribute('role', 'button'); p.append(i); }      // the elements stay: a finger may lie on one of them
    L.forEach(([c, on, , d], j) => { const i = p.children[j]; i.className = (on ? 'on' : '') + (c ? '' : ' dg'); i.style.background = c || ''; i.textContent = c ? '' : d; }); p.classList.toggle('on', n > 0); p.style.setProperty('--n', n > 13 ? Math.ceil(n / 2) : 13); p.style.setProperty('--m', n > 8 ? Math.ceil(n / 2) : Math.max(1, n));
    const was = u.pg.className; u.pg.classList.toggle('str', n > 0); u.pg.classList.toggle('st2', n > 8); if (was !== u.pg.className) { if (u.into) u.into(); const m = u.pg.querySelector('.mn'); if (m && m.onscroll) m.onscroll(); } this.dots = L; for (const t of u.pg.querySelectorAll('[data-gt]')) t.onclick = () => this.turn(+t.dataset.gt - this.tab);
    // a finger or the mouse on the dots chooses at once, and goes on choosing while it moves over them
    const at = (e) => { let b = -1, m = 1e9; [...p.children].forEach((i, j) => { const q = i.getBoundingClientRect(), d = Math.hypot(e.clientX - q.left - q.width / 2, e.clientY - q.top - q.height / 2) / q.width; if (d < m) { m = d; b = j; } }); return m < .85 ? b : -1; }, to = (j) => { if (j < 0 || !this.dots[j]) return; this.dots[j][2](); u.list(); this.g.hooks.beep('menu'); };
    p.onpointerdown = (e) => { const j = at(e); if (j < 0) return; this.fing = [e.pointerId, j]; this.tP = e.timeStamp; to(j); }; p.onpointermove = (e) => { const f = this.fing; if (!f || f[0] !== e.pointerId || !this.dots[0] || !this.dots[0][0]) return; const j = at(e); if (j >= 0 && j !== f[1]) { f[1] = j; this.tP = e.timeStamp; to(j); } }; p.onpointerup = p.onpointercancel = (e) => { this.fing = null; this.tP = e.timeStamp; }; p.onclick = (e) => { if (e.timeStamp - (this.tP || -9e9) > 700) to(+(e.target.dataset || {}).to); };
  }
  // the hand turns the kart: right stick, a finger or the mouse on the picture. For the number the keys 0 to 9
  ears() {
    if (this.heard || typeof document === 'undefined') return; this.heard = true; const p = this.g.ui.pg; let id = null, x = 0, y = 0;
    p.addEventListener('pointerdown', (e) => { if (!this.on || e.target.closest('.mn,.tabs,.gpal,.ft,.hbt,.note,a,button')) return; id = e.pointerId; x = e.clientX; y = e.clientY; });
    addEventListener('pointermove', (e) => { if (!this.on || e.pointerId !== id) return; this.move(-(e.clientX - x) / innerWidth * 2.6, (e.clientY - y) / innerHeight * 1.3); x = e.clientX; y = e.clientY; }); for (const k of ['pointerup', 'pointercancel', 'blur']) addEventListener(k, () => { id = null; });
    addEventListener('keydown', (e) => { const u = this.g.ui, q = this.on && u.its && u.its[u.sel]; if (q && q.num && /^[0-9]$/.test(e.key) && !e.repeat) { this.digit(+e.key); u.list(); } });
  }
  side() { const S = SHOTS[this.tab]; return S.a - S.w * Math.sin(this.ph); }
  move(a, e) { const S = SHOTS[this.tab], s = this.side(); this.az = clamp(s + this.az + a, AMIN, AMAX) - s; this.el = clamp(this.el + e, .03 - S.e, .95 - S.e); this.hand = 3.5; this.go = 0; }
  // the kart turns slowly by itself, to and fro, because on its left the roof with the other lanes stands close. Whoever turns it by hand has it for some seconds, then it goes on from the usual side
  camera(dt) {
    const g = this.g, st = g.game.st, S = SHOTS[this.tab], c = this.c, i = g.input, w = this.fresh ? 1 : 1 - Math.exp(-dt / .22); this.fresh = 0; if (i.lookX || i.lookY) this.move(-(i.lookX || 0) * dt * 1.5, -(i.lookY || 0) * dt * .8);
    if (this.hand > 0) this.hand -= dt; else { this.go = Math.min(1, this.go + dt / 1.6); this.ph += dt * 2 * Math.PI / S.T * this.go * (CALM() ? 0 : 1); const b = Math.exp(-dt * this.go / 1.6); this.az *= b; this.el *= b; }
    const m = (k, v) => { c[k] += (v - c[k]) * w; }; m('a', clamp(this.side() + this.az, AMIN, AMAX)); m('e', S.e + this.el); m('d', S.d); m('f', S.f); m('pan', S.pan); for (let j = 0; j < 3; j++) c.t[j] += (S.t[j] - c.t[j]) * w;
    g.cams.over = this.over = around(st, c);
  }
}
let calm = null; const CALM = () => { if (calm === null) calm = !!(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches); return calm; };      // whoever has asked his device for less movement gets a kart that stands still
const esc = (t) => String(t || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
let styled = false; function style() {
  if (styled) return; styled = true; const s = document.createElement('style'), k = (n) => `calc(var(--k)*${n}px)`; s.textContent = `.garage .scrim.pit{background:${EDGE};touch-action:none;cursor:grab}.garage .scrim.pit:active{cursor:grabbing}.garage .lc{width:${k(690)}}.garage .mn{width:${k(600)};margin-top:${k(38)}}.garage .ds{width:${k(560)};min-height:${k(44)}}
.gpal{position:absolute;left:${k(96)};bottom:${k(118)};padding:${k(8)};margin:${k(-8)};display:grid;grid-template-columns:repeat(var(--n,13),${k(38)});gap:${k(12)};opacity:0;pointer-events:none;touch-action:none}.gpal.on{opacity:1;pointer-events:auto}.gpal i{width:${k(38)};height:${k(38)};border-radius:50%;box-shadow:0 0 0 ${k(1.5)} rgba(255,255,255,.45);cursor:pointer;font-style:normal}.gpal i.on{box-shadow:0 0 0 ${k(3)} #14171a,0 0 0 ${k(6.5)} #fff}.gpal i.dg{display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.14);box-shadow:none;font:800 ${k(24)}/1 InterT,InterX,sans-serif}.gpal i.dg:active{background:var(--blue)}
.tch:not(.phone) .gpal{grid-template-columns:repeat(var(--n,12),34px);gap:10px;padding:8px;margin:-8px;bottom:calc(var(--k)*40px + 60px)}.tch:not(.phone) .gpal i{width:34px;height:34px}.tch:not(.phone) .gpal i.dg{width:40px;margin-left:-3px;height:38px;border-radius:9px;font-size:17px}
.garage .mi:has(.gcd){height:auto;padding:0;margin:0 0 ${k(12)};background:none}.gcd{display:flex;gap:${k(12)};width:100%}.gcd b{position:relative;flex:1 1 0;height:${k(196)};border-radius:${k(12)};overflow:hidden;background:rgba(255,255,255,.12);cursor:pointer;box-shadow:inset 0 0 0 1px rgba(255,255,255,.16)}.gcd b>*{pointer-events:none}.gcd img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 40%}.gcd em{position:absolute;left:0;right:0;bottom:0;padding:${k(26)} 0 ${k(8)};text-align:center;font-style:normal;font-size:${k(25)};font-weight:700;line-height:1.1;color:#fff;background:linear-gradient(0deg,rgba(9,11,13,.88),rgba(9,11,13,.6) 55%,rgba(9,11,13,0))}.gcd b.on{box-shadow:0 0 0 ${k(4)} #eef1f3}.mi.s .gcd b.on{box-shadow:0 0 0 ${k(5)} #3f86e0}.gcd b.on em{font-weight:800}
.phone .garage .mn,.phone.garage .mn{width:${k(664)};margin-top:${k(14)};padding-top:4px}.phone .garage .mn .mi:has(.gcd){height:auto!important;min-height:0;margin-bottom:6px}.phone .gcd{gap:8px}.phone .gcd b{height:86px;border-radius:10px}.phone .gcd em{font-size:max(12px,${k(24)});padding:14px 0 5px}.phone .gcd b.on{box-shadow:0 0 0 2.5px #eef1f3}.phone .mi.s .gcd b.on{box-shadow:0 0 0 2.5px #3f86e0}
.phone .gpal{left:calc(env(safe-area-inset-left) + ${k(44)});bottom:calc(env(safe-area-inset-bottom) + 10px);padding:8px;margin:-8px;grid-template-columns:repeat(var(--m,12),34px);gap:9px 10px}.phone .gpal i{width:34px;height:34px;box-shadow:0 0 0 1px rgba(255,255,255,.5)}.phone .gpal i.on{box-shadow:0 0 0 2px #14171a,0 0 0 4.5px #fff}.phone .gpal i.dg{font-size:16px;border-radius:9px;width:40px;height:34px}.phone .gpal:has(.dg){grid-template-columns:repeat(var(--m,5),40px)}
.phone .garage.str .lc{bottom:calc(env(safe-area-inset-bottom) + 52px)}.phone .garage.st2 .lc{bottom:calc(env(safe-area-inset-bottom) + 95px)}`; document.head.append(s);
}
// small picture for the line in the pit screen: the two kart colours and the number
export const chip = (cfg) => { const k = kartLook(decode(cfg.look || STD)); return `<i style="display:inline-block;width:1.15em;height:1.15em;border-radius:50%;background:linear-gradient(135deg,${k.c1} 50%,${k.c2} 50%);box-shadow:0 0 0 .09em rgba(255,255,255,.75);vertical-align:-.2em;margin-right:.5em"></i>${k.number}`; };
void HANDS;
