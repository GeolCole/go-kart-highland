// Driving help on the screen: off for everybody until he switches it on. One tap on the button at the top right (fingers) or the key H, also in the middle of a lap; with a controller the line "Driving help" in the pits and on the pause page.
// The tyre walls (Real | Soft | Bumpers) are a setting of their own, on the page "Driving help" and in the settings. Both are kept per driver name: help on or off, which level the switch brings (Medium, if nobody has chosen one), the walls.
// Laps with help or with softer walls have a list of their own on the leaderboard (board.help, board.js), no medals. The driving itself is in assist.js.
// The third thing that makes it easier, for keyboard and fingers: the throttle can stay on by itself (kept for this device, by hand unless somebody chooses it).
// With help off and real walls input.help is null and the game runs exactly as without this part.
import { road } from './wayline.js';
import { Assist, Rub, STEPS, SETS, SETTEXT, BRAKETEXT, WALLS, aided, clean, level, setOf } from './assist.js';
import { fmt, sgn } from './hud.js';
import { cleanName, keyOf } from './board.js';
const KEY = 'highlands-help-1', esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), clamp = (x, a, b) => x < a ? a : x > b ? b : x, WAIT = 2.2;

const MED = SETS[2], num = (h) => h ? clean(h) : null, soft = (w) => w === 1 || w === 2 ? w : 0, WTEXT = ['Hit the tyres and they stop you, like at the real track.', 'The kart slides along the tyres and loses little speed.', 'For children: the tyres turn the kart back onto the road.'], LIST = 'Laps go to the list with help.';
export class Help {
  constructor(X) {
    this.g = X.g; this.store = X.store; this.x = X; const q = this.store.get(KEY) || {}, W = q.who && typeof q.who === 'object' ? q.who : {}; this.d = { who: {}, laps: q.laps && typeof q.laps === 'object' ? q.laps : {}, told: q.told ? 1 : 0 };
    for (const k in W) { const o = W[k]; if (o && typeof o === 'object') this.d.who[k] = o.h !== undefined || o.on !== undefined ? { on: o.on ? 1 : 0, h: num(o.h), w: soft(o.w) } : { on: level(clean(o)) ? 1 : 0, h: num(o), w: 0 }; }                       // up to 0.8 there was only the level
    this.as = new Assist(); this.rb = new Rub(0); this.used = this.usedW = this.idle = 0; this.t0 = null; this.rec = null;
    this.fn = (k, I) => { this.idle = 0; if (!this.live) { this.rest(); return; } if (this.lv) this.as.apply(k, I); k.help = this.lv; if (this.walls || this.rb.k) { this.rb.mode = this.walls; this.rb.step(k); } this.k = k; if (this.used < this.lv) this.used = this.lv; if (this.usedW < this.walls) this.usedW = this.walls; };
    style(); this.el = this.chip(document.body); this.bt = this.button(); this.g.board.on('change', () => this.sync()); this.sync(); this.old(); if (X.g.ui) X.g.ui.walls = () => this.wallItem();
  }
  // ---------------------------------------------------------------- one setting per name
  key(n) { return keyOf(n || '') || '-'; } player() { return this.g.board.player() || ''; } save() { this.store.set(KEY, this.d); }
  of(n) { const q = this.d.who[this.key(n)]; return clean(q && q.on ? q.h || MED : null); }                 // what is in use now
  own(n) { const q = this.d.who[this.key(n)]; return q && q.h && level(q.h) ? q.h : MED; }                    // what the switch brings
  put(n, h) { const k = this.key(n), o = this.d.who[k] || {}; h = clean(h); this.d.who[k] = level(h) ? { on: 1, h, w: soft(o.w) } : { on: 0, h: o.h || null, w: soft(o.w) }; this.save(); this.sync(); }
  wallsOf(n) { return soft((this.d.who[this.key(n)] || {}).w); } putWalls(n, w) { const k = this.key(n), o = this.d.who[k] || { on: 0, h: null }; this.d.who[k] = { ...o, w: soft(w) }; this.save(); this.sync(); }
  sync() {
    const p = this.player(), k = this.key(p); if (p && this.d.who['-']) { this.d.who[k] ||= this.d.who['-']; delete this.d.who['-']; this.save(); }                                // set before the first name was entered
    const h = this.of(p), s = JSON.stringify(h), was = this.any; if (s !== this.sig) { this.sig = s; this.as.set(h); this.lv = level(h); } this.walls = this.wallsOf(p); this.any = this.lv > 0 || this.walls > 0; if (!this.any || !this.walls) this.rest(); this.fn.cap = this.lv ? 1 : 0; this.g.input.help = this.any ? this.fn : null;      // cap: only with driving help the brake trigger is limited (input.js)
    if (was !== undefined && was !== this.any && this.g.mine) this.g.mine();                                 // best lap, ghost and leaderboard are now those of the other list
  }
  rest() { this.rb.free(); if (this.k) { this.k.help = 0; this.k = null; } }                                 // the kart is as it was
  get mark() { return this.live && this.any ? this.lv || 1 : 0; }                                             // what the others see in the lobby and in the results: 0 = plain
  // the switch: on or off, at any moment (button at the top right, key H: main.js while driving, tick() below in the pits)
  toggle() {
    const g = this.g, n = this.player(), k = this.key(n), on = !level(this.of(n)); this.d.who[k] = { on: on ? 1 : 0, h: on ? this.own(n) : (this.d.who[k] || {}).h || null, w: this.wallsOf(n) }; const first = on && !this.d.told; if (first) this.d.told = 1; this.save(); this.sync(); g.beep('select'); this.again();
    const net = on && !this.live ? 'No driving help in this room' : '', t = net || (on ? first ? 'Help on. It brakes and steers with you.' : `Help on: ${this.word(n)}` : `Help off${this.walls ? `. Tyre walls: ${WALLS[this.walls]}` : ''}`); if (g.ui.page) g.ui.toastIn(t); else g.hud.news(t, first ? 4500 : 1800); return on;
  }
  // the page that is open shows the new state, the leaderboard beside the pit menu as well
  again() { const u = this.g.ui; if (!u.page) return; if (u.page !== 'pit') return u.list(); const m = u.pg.querySelector('.mn'), y = m ? m.scrollTop : 0; u.draw(); const n = u.pg.querySelector('.mn'); if (n) n.scrollTop = y; }
  get live() { const R = this.g.racing; return !(R && R.net && R.net.nohelp); }                               // the person who opened an online room can switch it off for everybody
  word(n) { const h = this.of(n), i = setOf(h); return i < 0 ? 'Own mix' : STEPS[i]; } step(n, d) { const h = this.of(n), i = setOf(h); this.put(n, SETS[clamp((i < 0 ? level(h) : i) + d, 0, SETS.length - 1)]); }
  say(n) { const i = setOf(this.of(n)), w = this.wallsOf(n), t = i < 0 ? 'Your own mix of steering, braking and slides.' : i ? SETTEXT[i] : 'For beginners: the kart helps to brake and steer.'; return w ? `${t} Tyre walls: ${WALLS[w]}.` : t; }
  tell(n) { return setOf(this.of(n)) ? `${this.say(n)} ${BRAKETEXT}` : SETTEXT[0]; }                       // on the page itself: with what the brake trigger does
  // a line for any menu. n = function that gives the name
  item(n = () => this.player(), o = {}) { return { t: 'Driving help', v: () => this.word(n()), d: () => this.say(n()), lr: (d) => this.step(n(), d), on: () => { this.pn = n; this.g.ui.i.help = 0; this.g.ui.open('help'); }, ...o }; }
  // Real | Soft | Bumpers, for the page above and for the settings
  wallItem(n = () => this.player()) { const w = () => this.wallsOf(n()); return { t: 'Tyre walls', v: () => WALLS[w()], d: () => w() ? `${WTEXT[w()]} ${LIST}` : WTEXT[0], lr: (d) => this.putWalls(n(), (w() + d + 3) % 3) }; }
  // By hand | Automatic, only with keyboard or fingers: the throttle of a controller has a trigger of its own
  thrItem() { const g = this.g, T = g.input.device === 'touch' && g.touch, q = T ? T.q : g.cfg, k = T ? 'auto' : 'keyThr'; return { t: 'Throttle', v: () => q[k] ? 'Automatic' : 'By hand', d: () => q[k] ? `Always on. You only steer and ${T ? 'lift or ' : ''}brake.` : `You hold it with ${T ? 'your thumb' : 'a key'}.`, lr: () => { q[k] = q[k] ? 0 : 1; if (T) T.changed(); else if (g.hooks.changed) g.hooks.changed(); } }; }
  page() {
    const n = () => (this.pn || (() => this.player()))(), one = (t, k, max, d) => ({ t, v: () => max > 1 ? STEPS[this.of(n())[k]] : this.of(n())[k] ? 'On' : 'Off', d, ...(max > 1 ? { bar: () => this.of(n())[k] / max } : { sw: () => this.of(n())[k], on: () => { const h = this.of(n()); this.put(n(), { ...h, [k]: h[k] ? 0 : 1 }); this.g.ui.list(); } }), lr: (q) => { const h = this.of(n()); this.put(n(), { ...h, [k]: max > 1 ? clamp(h[k] + q, 0, max) : h[k] ? 0 : 1 }); } });
    return { title: 'Driving help', cls: 'hlpg', head: () => `<div class="hp1">${esc(n() || 'No name yet')}</div>`, items: () => [{ t: 'Help', v: () => this.word(n()), d: () => this.tell(n()), lr: (d) => this.step(n(), d) }, one('Steering', 'steer', 3, 'A gentle pull towards the racing line. Steer the other way and it lets go.'), one('Braking', 'brake', 3, 'Slows down for the corners when you are too fast.'), one('Slides', 'slide', 1, 'Hard braking in a corner does not spin the kart.'), this.wallItem(n), ...(this.g.input.device === 'pad' ? [] : [this.thrItem()])], html: () => this.table() };
  }
  // ---------------------------------------------------------------- laps with help are kept by board.help. Laps of older versions, which lay here, go there once
  get list() { return this.g.board.help || null; }
  old() { const L = Object.values(this.d.laps).filter(r => r && r.ms > 0); if (!this.list) return; for (const r of L) try { this.list.submit({ name: cleanName(r.name) || 'Driver', ms: r.ms, help: r.help, when: r.when }); } catch (e) { console.error('help: old lap', e); } if (L.length || Object.keys(this.d.laps).length) { this.d.laps = {}; this.save(); } }
  wipe() { this.d.laps = {}; this.save(); }
  // the n best with their place; the driver of the page is always one of them
  rows(n = 8, me = '') { const A = this.list ? this.list.rows().map((r, i) => ({ ...r, p: r.rank || i + 1 })) : [], i = A.findIndex(r => this.key(r.name) === me), R = A.slice(0, n); if (i >= n) R[n - 1] = A[i]; return R; }
  table() { const me = this.key((this.pn || (() => this.player()))()), R = this.rows(this.g.PHONE ? 4 : 8, me); return `<div class="rc" style="top:calc(var(--k)*84px)"><h3>Laps with help</h3>${R.length ? `<table class="lb">${R.map((r) => `<tr class="${this.key(r.name) === me ? 'b' : ''}"><td>${r.p}</td><td>${esc(r.name)}</td><td class="hpl">${aided(r)}</td><td>${fmt(r.ms / 1000)}</td></tr>`).join('')}</table>` : ''}<p class="hpt">Laps with help have a list of their own on the leaderboard. Medals are for laps without help.</p></div>`; }

  // ---------------------------------------------------------------- laps. First in line of all events, so that the others see lap.help. Best lap, ghost and place are looked after by main.js, for the list the driver is on (g.mine)
  event(e) {
    const G = this.g.game, L = e.lap; if (e.k === 'review' && L.help) { L.rev = null; return true; }                    // the coach would explain what the help did
    if (e.k !== 'lap' || !(this.used || this.usedW)) return false; L.help = this.used; L.walls = this.usedW; if (!this.any) { if (e.best) { e.best = false; G.best = e.prev; G.bestRec = this.rec; } e.prev = null; } return false;       // both switched off during this lap: it counts as a lap with help and is not compared with those without
  }
  // for the line on the ground (guide.js): a person drives now, 0 = without steering help, 1..3 = its level; -1 = nobody: grid, pits, films, marshal, results (nothing is painted then). A pause changes nothing
  seat() { const g = this.g, G = g.game, R = g.racing, q = R.on ? R.mine : null; return (R.on ? R.wheel && R.race.phase !== 'grid' && q && !(q.marshal > 0) : G.mode === 'drive' && !G.auto && G.k.pz !== 1) ? this.lv && this.live ? this.as.h.steer | 0 : 0 : -1; }
  // ---------------------------------------------------------------- once per picture
  tick(dt, st) {
    if (st) { st.road = road(this.g); st.snap = !!this.g.input.snap; st.aid = st.road ? -1 : this.seat(); }      // road: the light on the ground in the pits, at the gates and into the box (wayline.js); the racing line is not there meanwhile
    if (this.k && ++this.idle > 20) this.rest();                                                               // somebody else drives this kart now (end of a race), or nobody
    const g = this.g, G = g.game, R = g.racing, t = G.lapTime; if (t === null || this.t0 === null || t < this.t0) this.used = this.usedW = 0; this.t0 = t; this.rec = G.bestRec; if (g.ui.page === 'pit' && g.input.edge.includes('HELP')) this.toggle(); const drive = !g.ui.page && !G.paused && (R.on ? R.live : G.mode === 'drive'), run = drive && this.lv > 0 && this.live;
    // keyboard with the automatic throttle: as if its key were held, not on the grid (and a quarter of a second after the green light, like a person), not while a brake key is down
    const I = g.input, K = I.keys, grid = R.on && R.race && R.race.phase === 'grid'; this.gw = grid ? .25 : Math.max(0, (this.gw || 0) - dt); if (g.cfg.keyThr && I.device === 'key' && drive && !this.gw && !g.take && !Object.values(K).some(q => q === 'd')) K.auto = 'u'; else if (K.auto) delete K.auto;
    this.show(this.el, run && !g.hidden && g.input.device === 'pad', this.as); this.sw(drive && !g.hidden, run); if (drive && this.live && (this.lv > 1 && this.as.h.steer > 1 || this.walls > 1) && (R.on ? R.stuck : G.stuck) > WAIT) { if (R.on) R.help(); else G.recover(); this.as.reset(); }       // Medium, Strong and Bumpers: put back on the track without a button
  }
  // ---------------------------------------------------------------- the switch at the top right: a button for fingers, a small line with its key for the keyboard, while driving and in the pits
  button() {
    const e = document.createElement('div'); e.className = 'hbt'; e.innerHTML = '<kbd>H</kbd><i></i><b></b>'; e.setAttribute('role', 'button'); let last = -9e9; const go = (q) => { if (q.cancelable) q.preventDefault(); q.stopPropagation(); const n = performance.now(), T = q.type !== 'click'; if (!T && n - last < 900) return; if (T) last = n; this.toggle(); };      // some browsers send a click after the touch
    e.addEventListener('touchstart', (q) => { this.g.input.touched(); go(q); }, { passive: false }); e.addEventListener('click', go); (document.querySelector('#ui') || document.body).append(e); return e;
  }
  point(s) { this.tipU = performance.now() + s * 1000; }      // somebody hits the tyres again and again: a word at the button itself, for s seconds
  sw(drive, run) {
    const g = this.g, d = g.input.device, T = d === 'touch', pit = g.ui.page === 'pit', tc = g.touch, on = (pit || drive && !(g.cams && g.cams.gl) && (!T || !tc || tc.vis)) && (T || d === 'key'), q = T && !pit && tc && tc.th.L ? tc.th.L.icons[3] : null, hot = run && (this.as.act > .35 || this.as.sl > .4), now = performance.now(); if (hot) this.hot = now; const amber = run && now - (this.hot || -9e9) < 450;
    const k = `hbt${T ? ' t' : ' k'}${on ? ' on' : ''}${pit ? ' pit' : ''}${this.lv ? ' y' : ''}${amber ? ' a' : ''}${drive && !this.lv && now < (this.tipU || 0) ? ' tip' : ''}`, p = q ? [q.x, q.y, q.w, q.h].join() : ''; if (k === this.bk && p === this.bp) return; if (this.bk !== k) { this.bt.className = k; this.bt.lastChild.textContent = amber && !T ? 'Help is braking' : `Help ${this.lv ? 'on' : 'off'}`; } this.bk = k;
    if (p !== this.bp) { const s = this.bt.style; for (const [a, b] of [['left', q && q.x], ['top', q && q.y], ['width', q && q.w], ['height', q && q.h]]) s[a] = q ? b + 'px' : ''; s.right = q ? 'auto' : ''; this.bp = p; }
  }
  chip(root) { const e = document.createElement('div'); e.className = 'hlp'; e.innerHTML = '<i></i><b>Help on</b>'; root.append(e); return e; }
  show(e, on, as) { const now = performance.now(), hot = on && (as.act > .35 || as.sl > .4); if (hot) e.t = now; const a = on && (hot || now - (e.t || -9e9) < 450), c = `hlp${on ? ' on' : ''}${a ? ' a' : ''}`; if (e.className !== c) e.className = c; const w = hot ? as.sl > .4 ? 'Help' : 'Help is braking' : a ? e.w : 'Help on'; if (e.w !== w && (on || w === 'Help on')) { e.w = w; e.lastChild.textContent = w; } }
}

let styled = false; function style() {
  if (styled || typeof document === 'undefined') return; styled = true; const s = document.createElement('style'), k = (n) => `calc(var(--k)*${n}px)`;
  s.textContent = `.hlp{position:fixed;right:${k(50)};bottom:${k(262)};display:flex;align-items:center;font-size:${k(27)};font-weight:700;line-height:1;color:rgba(255,255,255,.86);text-shadow:0 0 2px rgba(8,10,12,.6),0 1px 4px rgba(8,10,12,.6),0 0 16px rgba(8,10,12,.7);opacity:0;transition:opacity .25s;pointer-events:none;white-space:nowrap}.hlp.on{opacity:1}.hlp i{width:.5em;height:.5em;border-radius:50%;background:rgba(255,255,255,.55);margin-right:.42em}.hlp b{font-weight:700}.hlp.a{color:#ffc044}.hlp.a i{background:#f7a400}
.hbt{position:absolute;display:none;align-items:center;justify-content:center;z-index:6;white-space:nowrap;cursor:pointer;pointer-events:auto;touch-action:none;-webkit-touch-callout:none;user-select:none;-webkit-user-select:none;font-weight:700;line-height:1;color:#fff}.hbt.on{display:flex}
.hbt.k{right:${k(50)};top:${k(10)};height:${k(34)};gap:${k(10)};font-size:${k(23)};opacity:.95;text-shadow:0 0 2px rgba(8,10,12,.8),0 0 5px rgba(8,10,12,.7),0 0 11px rgba(8,10,12,.55)}.hbt.k.pit{right:${k(96)};top:${k(30)}}.hbt.k kbd{font:inherit;color:#fff;font-size:${k(20)};min-width:${k(30)};height:${k(30)};display:flex;align-items:center;justify-content:center;border-radius:${k(6)};background:rgba(12,14,16,.6);box-shadow:0 0 0 1px rgba(255,255,255,.4);text-shadow:none}.hbt.k i{display:none}.hbt.k.y{opacity:1}.hbt.k.y kbd{background:#1b64be;box-shadow:none}.hbt.k.a b{color:#ffc044}.hbt.tip::after{content:'Too hard? Press H';position:absolute;right:0;top:calc(100% + 8px);padding:.45em .7em;border-radius:7px;background:#1b64be;font-size:max(13px,${k(26)});font-weight:700;text-shadow:none}.hbt.t.tip::after{content:'Too hard? Tap here'}.hbt.tip{animation:htip .8s ease-in-out 5 alternate}@keyframes htip{to{background:#1b64be}}
.hbt.t{border-radius:14px;gap:7px;font-size:15px;background:rgba(12,14,16,.62);box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.34)}.hbt.t kbd{display:none}.hbt.t i{width:9px;height:9px;border-radius:50%;box-shadow:inset 0 0 0 2px rgba(255,255,255,.7)}.hbt.t.y{background:#1b64be;box-shadow:none}.hbt.t.y i{background:#fff}.hbt.t.a i{background:#ffc044;box-shadow:0 0 0 3px rgba(255,192,68,.35)}.hbt.t.pit{right:calc(env(safe-area-inset-right) + 14px);top:calc(env(safe-area-inset-top) + 10px);width:104px;height:48px}
body.drive .hbt.pit{display:none}.tch .pg:has(.pitl) .pr{padding-top:52px}
body:not(.phone) .pitl .mn:has(>.mi:nth-child(10)) .mi{height:${k(54)}}body:not(.phone) .mn:not(.tight):not(.set):has(>.mi:nth-child(11)) .mi{height:${k(59)};font-size:${k(34)}}
.hp1{font-size:${k(34)};font-weight:600;color:var(--soft);margin-top:${k(8)}}.hlpg .mn{width:${k(620)}}.hlpg .ds{width:${k(960)}}.phone .hlpg .ds{width:${k(840)}}.hpl{color:var(--soft);font-weight:500;font-size:.86em}.hpt{font-size:${k(26)};line-height:1.4;color:var(--soft);margin:${k(18)} 0 0}`; document.head.append(s);
}
