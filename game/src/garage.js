// Page "Kart and look": kart colours, number, helmet, clothes and size, live on the parked kart. Every driver name keeps its own look.
import { PALETTE, SKIN, HEIGHTS, HELMETS, VISORS, OUTFITS, HANDS, DEFAULT, encode, decode, random } from './avatar.js';
import { around, EDGE } from './kartcam.js';
import { KART_COLOURS, STOCK, kartHex, kartItems, kartLook, randomKart, swatch, isOwn } from './kartlook.js';
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, mod = (x, n) => ((x % n) + n) % n, keyOf = (n) => String(n || '').trim().toLowerCase();
export const TABS = ['Kart', 'Helmet', 'Clothes', 'Driver'];
const VIS = { dark: 'Dark', mirror: 'Mirror', clear: 'Clear' }, OUT = { suit: 'Race suit', hoodie: 'Hoodie', tee: 'T-shirt' };
const FIELDS = [['kc1', 'kc2', 'number'], ['helmet', 'hc1', 'hc2', 'visor'], ['outfit', 'oc1', 'oc2', 'hands', 'gc', 'shoe'], ['build', 'height', 'skin']];
// what the camera looks at: angle from straight ahead (minus = from the right-hand side, the left is full of parked karts), height angle, distance, target in kart axes, lens, how far the kart stands to the right
export const SHOTS = [{ a: -.62, e: .235, d: 3.65, t: [.10, 0, .43], f: 33, pan: .165 }, { a: -.60, e: .07, d: 1.95, t: [-.08, 0, .97], f: 25, pan: .125 }, { a: -.66, e: .22, d: 2.75, t: [.10, 0, .56], f: 31, pan: .155 }, { a: -.80, e: .15, d: 3.05, t: [-.02, 0, .62], f: 33, pan: .165 }];

// one look per name. Pure functions over the stored settings { look, looks }, tested in node
export const STD = encode(DEFAULT);
export function lookFor(cfg, name) { const q = cfg.looks && cfg.looks[keyOf(name)]; return typeof q === 'string' && q[0] === '1' ? q : null; }
export function keepLook(cfg, name, code) { if (!cfg.looks || typeof cfg.looks !== 'object') cfg.looks = {}; cfg.look = code; const k = keyOf(name); if (k) cfg.looks[k] = code; return code; }
// the driver changes: take the look of that name. A new name starts with the real kart; the first name ever takes over what was chosen before there was a name
export function wearLook(cfg, name) { const q = lookFor(cfg, name); if (q) cfg.look = q; else keepLook(cfg, name, cfg.looks && Object.keys(cfg.looks).length ? STD : cfg.look || STD); return cfg.look; }
export function surprise(a, tab, rnd = Math.random) { const r = random(rnd), o = {}; if (tab === 0) Object.assign(o, randomKart(rnd), { number: 1 + Math.floor(rnd() * 99) }); else if (tab === 3) { Object.assign(o, r); o.height = HEIGHTS[1 + Math.floor(rnd() * 7)]; } else for (const k of FIELDS[tab]) o[k] = r[k]; return { ...a, ...o }; }

export class Garage {
  constructor(g) {
    this.g = g; this.tab = 0; this.c = { ...SHOTS[0], t: SHOTS[0].t.slice() }; this.az = 0; this.el = 0; this.key = ''; this.on = false; this.who = undefined; this.a = decode(g.cfg.look || STD);
    g.board.on('change', () => this.driver()); this.driver();
  }
  // called whenever the driver may have changed; also used by the family challenge and the split screen
  driver(name = this.g.board.player()) { if (name === this.who) return; this.who = name; const c = this.g.cfg; if (name) wearLook(c, name); this.a = decode(c.look || STD); this.show(); }
  luck() { this.set({ ...surprise(surprise(this.a, 1), 0) }); }                                       // new kart colours, number and helmet for the present driver
  show() { const k = this.g.world && this.g.world.kart; if (k && k.setLook) k.setLook(this.a); }
  set(o) { this.a = { ...this.a, ...o }; keepLook(this.g.cfg, this.who, encode(this.a)); this.dirty = true; this.show(); }

  // ---------------------------------------------------------------- the lists
  // A on a colour or a number means "keep it": on to the next line, not to the next colour. A tap or a click still changes it
  items() { const L = this.lines(), u = this.g.ui; for (const q of L) if (q.lr && !q.on && !q.two) q.on = () => { if (this.g.input.edge.includes('A')) { u.sel = u.i[u.page] = Math.min(u.sel + 1, u.its.length - 1); u.list(); } else { q.lr(1); u.list(); } }; return L; }
  lines() {
    const g = this.g, a = () => this.a, S = (o) => this.set(o), col = (k, t, d = '') => ({ t, d, pal: k, v: () => swatch(PALETTE[a()[k]][1]) + PALETTE[a()[k]][0], lr: (n) => S({ [k]: mod(a()[k] + n, PALETTE.length) }) }), pick = (k, t, L, f, d = '') => ({ t, d, two: L.length === 2, v: () => f(a()[k]), lr: (n) => S({ [k]: L[mod(L.indexOf(a()[k]) + n, L.length)] }) });
    const luck = { t: 'Surprise me', d: this.tab === 3 ? 'A whole new driver with a kart to go with it.' : ['Two colours that go together, and any number.', 'Any helmet.', 'Any clothes.'][this.tab], on: () => { S(surprise(this.a, this.tab)); g.ui.list(); } };
    if (this.tab === 0) { const L = kartItems(a, S); L[0].pal = 'kc1'; for (const q of L) if (q.t === 'Second colour') q.pal = 'kc2'; return [...L, luck, { t: 'The real kart', d: 'Orange and black, number 48.', on: () => { S({ ...STOCK, number: DEFAULT.number }); g.ui.list(); } }]; }
    if (this.tab === 1) return [{ t: 'Design', v: () => HELMETS[a().helmet], lr: (n) => S({ helmet: mod(a().helmet + n, HELMETS.length) }), d: '' }, col('hc1', 'Colour'), col('hc2', 'Second colour', 'The stripes and shapes of the design.'), pick('visor', 'Visor', VISORS, v => VIS[v]), luck];
    if (this.tab === 2) return [pick('outfit', 'Clothes', OUTFITS, v => OUT[v]), col('oc1', 'Colour'), col('oc2', 'Second colour'), { t: 'Gloves', v: () => a().hands === 'gloves' ? 'On' : 'Off', sw: () => a().hands === 'gloves', lr: () => S({ hands: a().hands === 'gloves' ? 'bare' : 'gloves' }), on: () => { S({ hands: a().hands === 'gloves' ? 'bare' : 'gloves' }); g.ui.list(); }, d: '' }, ...(a().hands === 'gloves' ? [col('gc', 'Glove colour')] : []), col('shoe', 'Shoes'), luck];
    return [{ t: 'Name', plain: 1, v: () => esc(g.board.player()) || 'No name', d: 'Every name keeps its own look.', on: () => g.ui.open('name') }, pick('build', 'Body', ['m', 'f'], v => v === 'f' ? 'Woman' : 'Man'), { t: 'Height', v: () => a().height.toFixed(2) + ' m', bar: () => (a().height - 1.55) / .4, lr: (n) => S({ height: HEIGHTS[clamp(Math.round((a().height - 1.55) / .05) + n, 0, HEIGHTS.length - 1)] }), d: '' }, { t: 'Skin', pal: 'skin', v: () => swatch(SKIN[a().skin]) + `${a().skin + 1} of ${SKIN.length}`, lr: (n) => S({ skin: mod(a().skin + n, SKIN.length) }), d: '' }, luck];
  }
  // with a controller the line at the bottom also names the right stick, nobody would find it otherwise. Everything else: the usual line of ui.js
  foot() { const u = this.g.ui, q = u.its && u.its[u.sel]; if (u.fam !== 'xbox' && u.fam !== 'ps' || !q) return ''; return `<span>${q.lr ? '<i class="pl">◄ ►</i> Change' : `${u.s('A')} Choose`}</span><span>${u.s('RS')} Look around</span><span class="back">${u.s('B')} Back</span>`; }
  // tabs under the title
  head() { const u = this.g.ui; return `<div class="tabs">${u.s('LB')}${TABS.map((t, i) => `<a data-gt="${i}" class="${i === this.tab ? 's' : ''}">${t}</a>`).join('')}${u.s('RB')}</div>`; }
  // all choices of the colour line that is selected, the present one with a ring
  palette() {
    const q = this.g.ui.its && this.g.ui.its[this.g.ui.sel], k = q && q.pal; if (!k) return ''; const a = this.a, list = k === 'skin' ? SKIN : k === 'kc1' || k === 'kc2' ? KART_COLOURS.map(c => c[1]) : PALETTE.map(c => c[1]), own = (k === 'kc1' || k === 'kc2') && isOwn(a[k]), i = own ? list.length : a[k], dot = (c, j) => `<i data-to="${j}" class="${j === i ? 'on' : ''}" style="background:${c}"></i>`;
    return list.map(dot).join('') + (k === 'kc1' || k === 'kc2' ? `<i data-to="${list.length}" class="${own ? 'on' : ''}" style="background:${own ? kartHex(a[k]) : 'conic-gradient(from 20deg,#d8483f,#e0b13a,#6cb54a,#3aa7a9,#3f6fc4,#8f4fb3,#d8483f)'}"></i>` : '');
  }

  // ---------------------------------------------------------------- the page (plug points of ui.js / main.js, see NOTES.md)
  page() { return { title: 'Kart and look', head: () => this.head(), items: () => this.items(), html: () => '<div class="gpal"></div>', foot: () => this.foot(), scrim: 'pit', cls: 'garage', open: () => this.open(), close: () => this.close() }; }
  open() { this.on = true; this.key = ''; this.fresh = 1; style(); }
  close() { this.on = false; if (this.g.cams.over === this.over) this.g.cams.over = null; if (this.dirty) { this.dirty = false; this.g.hooks.save(); } }
  turn(n) { this.tab = mod(this.tab + n, TABS.length); this.az = this.el = 0; const u = this.g.ui; u.sel = 0; if (u.i) u.i[u.page] = 0; u.draw(); this.key = ''; this.g.hooks.beep('menu'); }
  tick(dt) {
    const g = this.g, u = g.ui, e = g.input.edge; if (!this.on) return; for (const a of e) { if (a === 'LB') this.turn(-1); else if (a === 'RB') this.turn(1); }
    // colour strip: only for lines with a colour
    const q = u.its && u.its[u.sel], k = `${this.tab}|${u.sel}|${q && q.pal ? this.a[q.pal] : ''}`; if (k !== this.key) { this.key = k; const p = u.pg.querySelector('.gpal'); if (p) { const h = this.palette(); p.innerHTML = h; p.classList.toggle('on', !!h); const n = p.children.length; p.style.setProperty('--n', n > 13 ? Math.ceil(n / 2) : 13); for (const i of p.querySelectorAll('i')) i.onclick = () => this.jump(+i.dataset.to); } for (const t of u.pg.querySelectorAll('[data-gt]')) t.onclick = () => this.turn(+t.dataset.gt - this.tab); }
    this.camera(dt);
  }
  jump(j) { const u = this.g.ui, q = u.its[u.sel], k = q && q.pal; if (!k) return; const L = k === 'skin' ? SKIN.length : k === 'kc1' || k === 'kc2' ? KART_COLOURS.length : PALETTE.length; if (j < L) this.set({ [k]: j }); else if (!isOwn(this.a[k])) q.lr(j - this.a[k]); u.list(); }
  // the right stick walks round the kart
  camera(dt) {
    const g = this.g, st = g.game.st, S = SHOTS[this.tab], c = this.c, i = g.input, w = this.fresh ? 1 : 1 - Math.exp(-dt / .22); this.fresh = 0; this.az = clamp(this.az - (i.lookX || 0) * dt * 1.5, -2.35 - S.a, .15 - S.a); this.el = clamp(this.el - (i.lookY || 0) * dt * .8, .03 - S.e, .95 - S.e);
    const m = (k, v) => { c[k] += (v - c[k]) * w; }; m('a', S.a + this.az); m('e', S.e + this.el); m('d', S.d); m('f', S.f); m('pan', S.pan); for (let j = 0; j < 3; j++) c.t[j] += (S.t[j] - c.t[j]) * w;
    g.cams.over = this.over = around(st, c);
  }
}
const esc = (t) => String(t || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
let styled = false; function style() {
  if (styled) return; styled = true; const s = document.createElement('style'); s.textContent = `.garage .scrim.pit{background:${EDGE}}.garage .lc{width:calc(var(--k)*690px)}.garage .mn{width:calc(var(--k)*600px)}.garage .ds{width:calc(var(--k)*560px);min-height:calc(var(--k)*44px)}.gpal{position:absolute;left:calc(var(--k)*96px);bottom:calc(var(--k)*128px);display:grid;grid-template-columns:repeat(var(--n,13),calc(var(--k)*36px));gap:calc(var(--k)*13px);opacity:0;pointer-events:none}.gpal.on{opacity:1;pointer-events:auto}.gpal i{width:calc(var(--k)*36px);height:calc(var(--k)*36px);border-radius:50%;box-shadow:0 0 0 calc(var(--k)*1.5px) rgba(255,255,255,.45);cursor:pointer}.gpal i.on{box-shadow:0 0 0 calc(var(--k)*3px) #14171a,0 0 0 calc(var(--k)*6.5px) #fff}`; document.head.append(s);
}
// small picture for the line in the pit screen: the two kart colours and the number
export const chip = (cfg) => { const k = kartLook(decode(cfg.look || STD)); return `<i style="display:inline-block;width:1.15em;height:1.15em;border-radius:50%;background:linear-gradient(135deg,${k.c1} 50%,${k.c2} 50%);box-shadow:0 0 0 .09em rgba(255,255,255,.75);vertical-align:-.2em;margin-right:.5em"></i>${k.number}`; };
