// Two players on one screen: a race with computer drivers, or both on the track without them (side by side).
// One simulation (race.js) with two persons, one scene drawn twice. Runs through game.take / takeKey, so nothing of it is active in the normal game.
// Hook in the input: while two people play, the list of controllers is filtered, so that everybody only moves his own kart. Plug: extras.js.
import { Race, makeField } from './race.js';
import { LEVELS, nth } from './racing.js';
import { Hud, fmt, sgn } from './hud.js';
import { Cams, VNAME, POLE } from './cams.js';
import { Input, PADNAME, family } from './input.js';
import { packGhost, cleanName, keyOf } from './board.js';
import { DEFAULT, decode, encode } from './avatar.js';
import { kartHex, randomKart } from './kartlook.js';
import { lookFor, lucky, STD } from './garage.js';
import { around, EDGE } from './kartcam.js';
import { wrapA, wrapS, plan, planAt, planH, planT, LAP, L as LEN } from './track.js';
import { line as medalLine } from './medals.js';
import { DT } from './phys.js';
import { RESTART, roadH } from './game.js';
import { Assist, Rub, level as helpLevel } from './assist.js'; import { eyeClip } from './driver.js';
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, mod = (x, n) => ((x % n) + n) % n, esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), KEY = 'highlands-split-1';

// ================================================================ rules, tested in node (test/split.test.mjs)
export const KARTS = [2, 4, 6, 8, 10, 12], LAPS = [3, 5, 10], PLACES = { first: ['In front', 'You two start first.'], middle: ['Middle', 'Half of them in front, half behind.'], last: ['Last', 'Everybody is in front of you.'] }, SCREENS = { lr: 'Left and right', tb: 'Top and bottom' };
// the two pictures in pixels, y from the top. Both have the same size; what is left between them is the dividing line
export function layout(W, H, mode) { const g = Math.max(2, Math.round(H / 270)); if (mode === 'tb') { const h = Math.floor((H - g) / 2); return [{ x: 0, y: 0, w: W, h }, { x: 0, y: H - h, w: W, h }]; } const w = Math.floor((W - g) / 2); return [{ x: 0, y: 0, w, h: H }, { x: W - w, y: 0, w, h: H }]; }
// order of start: persons are 0 and 1, computer drivers 2..n-1. swap = the second person stands in front (changes from race to race)
export function gridOrder(n, place, swap, rnd = Math.random) { const R = []; for (let i = 2; i < n; i++) R.push(i); for (let i = R.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [R[i], R[j]] = [R[j], R[i]]; } const P = swap ? [1, 0] : [0, 1], m = place === 'first' ? 0 : place === 'last' ? R.length : Math.floor(R.length / 2); return [...R.slice(0, m), ...P, ...R.slice(m)]; }
// who holds which controller. A seat is null (free), 'key' or the number the browser gives the controller
export class Seats {
  constructor() { this.s = [null, null]; this.gone = [false, false]; }
  // what the input of person i may see
  of(i, list) { const a = this.s[i]; return a === 'key' || a === null ? [] : list.filter(p => p && p.connected !== false && p.index === a); }
  // everything that belongs to nobody yet
  free(list) { return list.filter(p => p && p.connected !== false && !this.s.includes(p.index)); }
  // a controller that went away and comes back under another number: the first free one on which a button is pressed is his
  check(list) { for (let i = 0; i < 2; i++) { const a = this.s[i]; if (a === null || a === 'key') { this.gone[i] = false; continue; } if (list.some(p => p && p.connected !== false && p.index === a)) { this.gone[i] = false; continue; } this.gone[i] = true; const q = this.free(list).find(p => p.buttons.some(b => b && (typeof b === 'number' ? b > .5 : b.pressed || b.value > .5))); if (q) { this.s[i] = q.index; this.gone[i] = false; } } return this.gone[0] || this.gone[1]; }
}
// two different numbers and colours on the track, whatever the two have chosen
export function apart(a, b) { const o = { ...b }; if (kartHex(a.kc1) === kartHex(b.kc1)) o.kc1 = [9, 3, 4, 6].find(k => kartHex(k) !== kartHex(a.kc1)); if (o.number === a.number) o.number = a.number % 99 + 1; return o; }
// seconds between the two as a text for person i: + = the other one is in front, no sign when they are level
const gapText = (g) => Math.abs(g) < .05 ? '0.0' : sgn(g, 1);
export function between(race, i) { const j = 1 - i, front = race.karts[j].place < race.karts[i].place, g = front ? race.gap(i, j) : race.gap(j, i); return Number.isFinite(g) ? gapText(front ? Math.abs(g) : -Math.abs(g)) : ''; }
// side by side everybody has his own laps: only how far away the other one is on the track, when he is near
export function near(si, sj) { let d = planT(sj) - planT(si); d -= Math.round(d / LAP) * LAP; return Math.abs(d) < 10 ? gapText(d) : ''; }
// races won against each other, by name, as long as the page is open
export class Score { constructor() { this.m = new Map(); } key(a, b) { return [keyOf(a), keyOf(b)].sort().join('|'); } add(w, l) { const k = this.key(w, l), q = this.m.get(k) || {}; q[keyOf(w)] = (q[keyOf(w)] || 0) + 1; this.m.set(k, q); } of(a, b) { const q = this.m.get(this.key(a, b)) || {}; return [q[keyOf(a)] || 0, q[keyOf(b)] || 0]; } }

// ================================================================ one map for both
class DuoMap extends Hud {
  constructor(root) { super(root); for (const l of this.all) if (l !== this.map) l.el.remove(); for (const e of [this.lampEl, this.toastEl, this.revEl]) e.remove(); }
  drawKartMap(m) { if (!this.mapImg) this.drawMap(false); const c = this.map.begin(); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.mapImg, 0, 0); c.restore(); const dot = (q, r, rim, w) => { c.beginPath(); c.arc(this.sx(q.x), this.sy(q.y), r + w, 0, 7); c.fillStyle = rim; c.fill(); c.beginPath(); c.arc(this.sx(q.x), this.sy(q.y), r, 0, 7); c.fillStyle = q.c; c.fill(); }; for (const q of m.dots) dot(q, 4.6, '#14171a', 2.4); for (const q of m.two) dot(q, 8.5, '#fff', 3.4); }
}

export class Split {
  // X = { g: window.__game, garage, medals, store } from extras.js
  constructor(X) {
    const g = this.g = X.g; this.x = X; this.store = X.store; const q = this.store.get(KEY) || {}; this.o = { kind: q.kind === 'side' ? 'side' : 'race', karts: KARTS.includes(q.karts) ? q.karts : 8, laps: LAPS.includes(q.laps) ? q.laps : 5, level: LEVELS[q.level] ? q.level : 'mixed', place: PLACES[q.place] ? q.place : 'middle', contact: q.contact !== false, screen: SCREENS[q.screen] ? q.screen : 'lr', name2: cleanName(q.name2 || ''), view: (Array.isArray(q.view) ? q.view : []).concat(['eye', 'eye']).slice(0, 2).map(v => v === 'chase' ? 'chase' : 'eye') };
    this.stage = ''; this.on = false; this.seats = new Seats(); this.score = new Score(); this.swap = false; this.raw = []; this.now = 0; this.arm = [0, 0]; this.ready = [false, false]; this.count = 0; this.solo = null; this.scale = 1; this.over = null; this.list = [];
    const I = g.input, J = this.in2 = new Input({ settings: I.s, custom: I.custom, getGamepads: () => this.second() }); J.s = I.s; J.custom = I.custom; const get = I.get; I.get = () => this.first(get.call(I) || []);
    // the second person at the keyboard: his keys do not reach the first one
    this.as2 = new Assist(); this.rb2 = new Rub(0); const kb = {}; J.attach({ addEventListener: (t, f) => { (kb[t] ||= []).push(f); } }); const own = /^(Arrow(Left|Right|Up|Down)|Key[WASDGLCPRQEH]|Space|Enter|Escape|Backspace|Digit[123])$/;
    for (const t of ['keydown', 'keyup', 'blur']) addEventListener(t, (e) => { if (!this.keys || g.ui.page === 'name' || g.ui.typing) return; if (t === 'blur') { for (const f of kb.blur || []) f(e); return; } if (!own.test(e.code) || this.seats.s[1] === null && e.code !== 'KeyW') return; for (const f of kb[t] || []) f(e); e.stopPropagation(); }, true);
  }
  save() { this.store.set(KEY, this.o); }
  get help() { const x = this.g.extras; return x && x.help || null; }
  // driving help and tyre walls of both. Called at every start and after every pause
  aids() {
    const H = this.help, w = H ? H.wallsOf(this.name(1)) : 0, f = (k, I) => { if (this.as2.level) this.as2.apply(k, I); if (w) this.rb2.step(k); }; this.as2.set(H ? H.of(this.name(1)) : undefined); this.rb2.free(); this.rb2.mode = w; f.cap = this.as2.level ? 1 : 0; this.in2.help = this.as2.level || w ? f : null;
    for (const p of this.P || []) { p.as = p.i ? this.as2 : H ? H.as : null; p.w = p.i ? w : H ? H.walls : 0; }
  }
  get L() { return this.o.kind === 'race'; }
  get keys() { const s = this.seats.s; return !!this.stage && s[0] !== 'key' && (s[1] === null || s[1] === 'key'); }          // the keyboard belongs to the second person. As long as nobody sits there only W counts: it joins

  // ---------------------------------------------------------------- controllers
  first(raw) {                                                                                            // what the first person's input sees. Called at the beginning of every picture
    this.raw = raw; const I = this.g.input, S = this.seats; if (this.stage) { S.check(raw); if (this.typist && this.g.ui.page !== 'name') { this.typist = 0; this.fresh = 1; } if (S.s[0] === null && this.stage === 'setup') { const p = S.free(raw).find(p => p.buttons.some(b => b && (b.pressed || b.value > .5))); if (p) this.claim = p.index; else if (this.claim !== null) { S.s[0] = this.claim; this.claim = null; this.fresh = this.held = 1; this.g.hooks.beep('select'); } return []; } return this.typist ? this.lend(raw) : S.of(0, raw); }
    if (this.g.ui.page !== 'pit' || this.g.racing.on || this.g.cfg.mode === 'party' || !I.active || !(I.active.act > 0)) { this.armP = this.armA = 0; this.other = null; return raw; }
    // in the pits: A, menu button or throttle of another controller is somebody who wants to join, not a start (but not in the family challenge, there everybody may use any controller). Who has just said no (B on the page before the start) holds an ordinary controller again
    S.s = [I.active.index, null]; const J = this.in2; J.poll(this.now += this.dt || .004, this.dt || .004); const p = J.active, b = J.holds('A') || J.holds('MENU'); if (I.active.index === this.alone) this.alone = null; this.other = p && p.map && p.index !== this.alone ? p : null; if (p && p.index === this.alone) return raw;
    if (J.thr < .15) this.armP = 1; if (p && (J.thr > .5 && this.armP || this.armA && (J.edge.includes('A') || J.edge.includes('MENU')))) { this.armP = this.armA = 0; this.want = p.index; } else if (!b) this.armA = 1; return p && (J.thr >= .15 || b) ? raw.filter(q => !q || q.index !== p.index) : raw;
  }
  // the second person types his own name: his controller stands in for the first one, as soon as the button that opened the page is up again. The first person can help: whoever presses is heard
  lend(raw) { const S = this.seats, down = (p) => !!p && [...p.buttons].some(b => b && (b.pressed || b.value > .3)), q = raw.find(p => p && p.connected !== false && p.index === S.s[1]); if (!q || this.typist === 1 && down(q) || down(raw.find(p => p && p.connected !== false && p.index === S.s[0])) && !down(q)) return S.of(0, raw); this.typist = 2; return [{ id: q.id, index: S.s[0], connected: true, mapping: q.mapping, axes: q.axes, buttons: q.buttons, timestamp: q.timestamp, vibrationActuator: q.vibrationActuator || null }]; }
  who(i) { this.g.ui.ask(`Who is player ${i + 1}?`, (n) => this.called(i, n), [this.name(1 - i)]); }
  second() { const S = this.seats, a = S.s[1]; return S.s[0] === null ? [] : a === null ? S.free(this.raw) : S.of(1, this.raw); }
  // held = the stick was still pushed when the page came (somebody was steering): it counts again after it has been let go once
  stick(I, dt) { const v = I.active && I.active.map ? I.active.v : null, e = [...I.edge]; let k = null; if (v) k = v.ly < -.55 ? 'UP' : v.ly > .55 ? 'DOWN' : v.lx < -.6 ? 'LEFT' : v.lx > .6 ? 'RIGHT' : null; if (this.held) { if (!k) this.held = 0; k = null; } if (k !== this.stK) { this.stK = k; this.stT = .36; if (k) e.push(k); } else if (k && (this.stT -= dt) <= 0) { this.stT = .11; e.push(k); } return e; }
  ears() { const s = this.g.snd; if (s && this.P) s.setView(this.P[0].cams.view); }
  // the symbols on the controller in the seat, whatever was pressed last
  s(i, a) { const I = this.g.input, q = this.seats.s[i], p = q === 'key' || q === null ? null : (i ? this.in2 : I).pads.get(q), n = I.s.names; return this.g.ui.s.call({ fam: q === 'key' ? 'key' : n === 'xbox' || n === 'ps' ? n : p ? family(p.kind) : i ? 'xbox' : this.g.ui.fam }, a); }

  // ---------------------------------------------------------------- the page before the start
  mode() { return { label: 'Two players', text: 'One screen, two controllers. Race or time trial.', order: 28, prompt: ' to get ready', start: () => this.setup() }; }
  tick(dt) { this.dt = dt; this.invite(); if (this.want !== undefined && this.g.ui.page === 'pit') { const w = this.want; this.want = undefined; this.g.hooks.beep('select'); this.setup(w); } else this.want = undefined; if (this.stage === 'setup' && !['split', 'name', 'help'].includes(this.g.ui.page)) this.undress(); }
  // names of the buttons on a controller that nobody has taken yet
  fam2() { const n = this.g.input.s.names, p = this.other || this.in2 && this.in2.active; return n === 'xbox' || n === 'ps' ? n : p ? family(p.kind) : this.g.ui.fam === 'ps' ? 'ps' : 'xbox'; }
  // a second controller is there: say in the pits what it is good for (not when "Two players" is chosen already)
  invite() { const g = this.g, o = g.ui.page === 'pit' && !this.stage && g.cfg.mode !== 'split' ? this.other : null, k = o ? this.fam2() : '', key = k && k + g.ui.fam; if (key === (this.hk || '')) return; this.hk = key; if (!this.hint) { this.hint = document.createElement('div'); this.hint.className = 's2i'; g.ui.pg.after(this.hint); } if (k) this.hint.innerHTML = `Two players: press ${g.ui.s.call({ fam: k }, 'A')} on the second controller`; this.hint.classList.toggle('on', !!k); }
  setup(second = null) {
    const g = this.g, I = g.input, J = this.in2; this.stage = 'setup'; this.seats = new Seats(); this.seats.s = [I.device === 'key' ? 'key' : I.active ? I.active.index : g.TOUCH ? null : 'key', second]; this.claim = null; J.s = I.s; J.custom = I.custom; this.arm = [0, 0]; this.ready = [false, false]; this.armJ = 0; this.held = 1; const L = this.list = []; for (const n of [...g.board.names(), ...g.board.rows().map(r => r.name)]) if (n && !L.some(q => keyOf(q) === keyOf(n)) && L.length < 12) L.push(n);
    if (!this.o.name2 || keyOf(this.o.name2) === keyOf(this.name(0))) this.o.name2 = L.find(n => keyOf(n) !== keyOf(this.name(0))) || ''; g.ui.i.split = 0; g.ui.open('split'); this.dress();
  }
  name(i) { return i ? this.o.name2 || 'Player 2' : this.g.board.player() || 'Player 1'; }
  real(i) { return i ? !!this.o.name2 : !!this.g.board.player(); }
  look(i) { const c = this.g.cfg; if (!i) return decode(c.look || STD); const n = this.name(1), q = lookFor(c, n); if (q) return decode(q); const a = this.look(0), v = { ...DEFAULT, ...apart(a, { ...DEFAULT, kc1: 9, kc2: 1, number: 7 }), helmet: 2, hc1: 5, hc2: 3, oc1: 4 }; this.wear(v); return v; }
  pair() { const a = this.look(0); return [a, apart(a, this.look(1))]; }                                   // as they stand on the grid: never twice the same colour or number
  wear(a) { const c = this.g.cfg; if (!c.looks || typeof c.looks !== 'object') c.looks = {}; c.looks[keyOf(this.name(1))] = encode(a); }
  rename(i, n) { const L = this.list.filter(q => keyOf(q) !== keyOf(this.name(1 - i))); if (i) L.push(null); if (!L.length) return; let k = this.real(i) || !i ? L.findIndex(q => q !== null && keyOf(q) === keyOf(this.name(i))) : L.length - 1; k = k < 0 ? 0 : mod(k + n, L.length); if (L[k] === null) { this.o.name2 = ''; this.save(); this.dress(); } else this.called(i, L[k]); }      // the last place of the second person is nobody: there A opens the letters
  called(i, n) { n = cleanName(n); if (!n) return; if (keyOf(n) === keyOf(this.name(1 - i))) { setTimeout(() => this.g.ui.toastIn(`${this.name(1 - i)} already drives the other kart.`), 0); return; } if (!this.list.some(q => keyOf(q) === keyOf(n))) this.list.push(n); if (i) this.o.name2 = n; else { this.g.board.setPlayer(n); this.g.hooks.named(); } this.save(); this.dress(); }
  dress() { const W = this.g.world, [A, B] = this.pair(); if (W.karts) { W.karts.count(1); W.karts.look(0, A); } if (W.kart.setLook) W.kart.setLook(W.karts ? B : A); }              // in the picture from the front the first player stands on the left
  undress() { const g = this.g; if (this.stage === 'setup') this.stage = ''; if (g.world.karts) g.world.karts.count(0); if (g.world.kart.setLook) g.world.kart.setLook(this.look(0)); if (this.over) { if (g.cams.over === this.over) g.cams.over = null; this.over = null; } this.save(); g.hooks.save(); }
  items() {
    const o = this.o, ui = this.g.ui, re = () => { this.save(); }, cyc = (k, L, t, v, d) => ({ t, v, d, lr: (n) => { o[k] = L[mod(L.indexOf(o[k]) + n, L.length)]; re(); } }), who = (i) => ({ t: i ? 'Player 2' : 'Player 1', pl: i, v: () => esc(this.name(i)), d: this.real(i) ? '' : 'Choose a name, then the times go to the leaderboard.', lr: (n) => { this.rename(i, n); }, on: () => this.who(i) });
    const race = [cyc('level', Object.keys(LEVELS), 'Computer drivers', () => LEVELS[o.level][0], () => LEVELS[o.level][1]), { t: 'Karts', v: () => String(o.karts), bar: () => (o.karts - 2) / 10, d: () => o.karts > 2 ? `You two and ${o.karts - 2} computer drivers.` : 'Only you two.', lr: (n) => { o.karts = KARTS[clamp(KARTS.indexOf(o.karts) + n, 0, KARTS.length - 1)]; re(); } }, cyc('laps', LAPS, 'Laps', () => String(o.laps), 'One lap takes about 50 seconds.'), cyc('place', Object.keys(PLACES), 'Start places', () => PLACES[o.place][0], () => PLACES[o.place][1])];
    const side = [{ t: 'Contact', v: () => o.contact ? 'On' : 'Off', sw: () => o.contact, d: () => o.contact ? 'The karts can touch. A lap with a touch does not go to the leaderboard.' : 'You drive through each other.', lr: () => { o.contact = !o.contact; re(); }, on: () => { o.contact = !o.contact; re(); ui.list(); } }];
    return [{ t: 'Start', d: () => this.seats.s[0] === null ? 'Both need a controller.' : this.seats.s[1] === null ? 'Player 2 is missing.' : this.seats.s[0] === 'key' ? '' : 'Starts now. It also starts when both pull the throttle.', on: () => this.seats.s[0] === null ? ui.toastIn('Player 1: press any button on the first controller.') : this.seats.s[1] === null ? ui.toastIn('Player 2: press any button on the second controller.') : this.begin() }, { t: 'Game', v: () => this.L ? 'Race' : 'Side by side', d: () => this.L ? 'With computer drivers.' : 'Just you two, as many laps as you like. Every valid lap goes to the leaderboard.', lr: () => { o.kind = this.L ? 'side' : 'race'; re(); ui.draw(); } }, ...(this.L ? race : side), who(0), who(1), ...(this.help ? [0, 1].map(i => this.help.item(() => this.name(i), { t: `Help for ${esc(this.name(i))}` })) : []), { t: 'Screen', v: () => SCREENS[o.screen], d: '', lr: () => { o.screen = o.screen === 'lr' ? 'tb' : 'lr'; re(); ui.draw(); } }];
  }
  device(i) { const a = this.seats.s[i]; if (a === 'key') return 'Keyboard'; if (a === null) return ''; const p = (i ? this.in2 : this.g.input).pads.get(a); return p ? PADNAME[p.kind] || 'Controller' : 'Controller'; }
  card() {
    const Q = this.pair(), w = (t) => `<span>${t}</span>`, half = (i) => {
      const a = this.seats.s[i], key = a === 'key', dev = w(a === null ? i ? this.seats.s[0] === 'key' ? '' : 'or W on the keyboard' : 'or an arrow key on the keyboard' : esc(this.device(i)));
      const go = `<em>${w(a === null ? `Press any button on the ${i ? 'second' : 'first'} controller` : this.ready[i] ? 'Ready' : key ? i ? 'Press <kbd>↑</kbd> when ready' : '<kbd>Enter</kbd> on "Start"' : `Pull ${this.s(i, 'RT')} when ready`)}</em>`;
      const u = a === null ? '' : (!i ? '' : w(!this.real(1) ? `${this.s(1, 'A')} Your name` : key ? '<kbd>←</kbd><kbd>→</kbd> Name' : '<i class="pl">◄ ►</i> Name')) + (key ? '' : w(`${this.s(i, 'Y')} Colours`));
      return `<div class="s2h${this.ready[i] ? ' ok' : ''}${a === null ? ' no' : ''}"><b><i style="background:${kartHex(Q[i].kc1)}"></i>${esc(this.name(i))}</b>${a === null ? go + dev : dev + go}${u ? `<u>${u}</u>` : ''}</div>`;
    };
    return `<div class="s2p ${this.o.screen}">${half(0)}${half(1)}</div>`;
  }
  foot() { const ui = this.g.ui, q = ui.its && ui.its[ui.sel], key = ui.fam === 'key', lr = key ? '<kbd>←</kbd><kbd>→</kbd>' : '<i class="pl">◄ ►</i>'; return `<span>${q && q.lr ? `${lr} Change` : `${ui.s('A')} Choose`}</span>${q && q.pl !== undefined ? `<span>${ui.s('A')} New name</span><span>${ui.s('Y')} New colours</span>` : ''}<span>${key ? '<kbd>Esc</kbd>' : ui.s('B')} Back</span>`; }
  feet(back) { const ui = this.g.ui, key = ui.fam === 'key', q = ui.its && ui.its[ui.sel]; return `<span>${q && q.lr ? `${key ? '<kbd>←</kbd><kbd>→</kbd>' : '<i class="pl">◄ ►</i>'} Change` : `${ui.s('A')} Choose`}</span>${back ? `<span>${key ? '<kbd>Esc</kbd>' : ui.s('B')} Continue</span>` : ''}`; }
  colours(i) { const a = lucky(this.look(i)); if (i) this.wear(a); else if (this.x.garage) this.x.garage.set(a); else this.g.cfg.look = encode(a); this.dress(); this.g.ui.draw(); this.g.hooks.beep('select'); }
  pages() {
    style(); return {
      split: { title: 'Two players', scrim: 'pit', cls: 's2', items: () => this.items(), html: () => this.card(), foot: () => this.foot(), back: () => { this.undress(); this.g.ui.open('pit'); }, tick: (dt) => this.setupTick(dt) },
      'split-pause': { title: () => this.lost >= 0 ? 'Controller lost' : 'Paused', scrim: '', cls: 's2', head: () => this.lost >= 0 ? `<div class="s2x">${esc(this.name(this.lost))}: switch it on again and press any button. Another controller works as well.</div>` : '', items: () => this.pauseItems(), html: () => { const t = this.standing(); return t && `<div class="rc" style="top:calc(var(--k)*84px)">${t}</div>`; }, back: () => this.resume(), foot: () => this.feet(1) },
      'split-end': { title: () => this.endTitle(), scrim: 'res', cls: 'race s2e', noBack: 1, head: () => this.endHead(), items: () => [{ t: this.L ? 'Race again' : 'Drive again', d: '', on: () => this.g.fade(() => this.enter()) }, { t: 'Change the game', d: '', on: () => this.leave('split') }, { t: 'To the pits', d: '', on: () => this.leave() }], foot: () => this.feet(0), back() {}, tick: (dt) => { this.et = (this.et || 0) + dt; if (this.et > 1) { this.et = 0; if (this.L && this.race && this.race.phase !== 'over') this.g.ui.draw(); } } },
    };
  }
  setupTick(dt) {
    const g = this.g, ui = g.ui, I = g.input, J = this.in2, S = this.seats, st = g.game.st; if (this.stage !== 'setup') return; if (S.s[0] === null && I.device === 'key') { S.s[0] = 'key'; ui.draw(); } J.poll(this.now += dt, dt); this.vt = (this.vt || 0) + dt; const k0 = !!I.pads.get(S.s[0]); if (this.fresh || this.fam0 !== ui.fam || this.k0 !== k0) { this.fresh = 0; this.fam0 = ui.fam; this.k0 = k0; ui.draw(); }      // main.js has just changed all symbols to the first person's controller
    if (g.world.karts) { const c = Math.cos(st.h), s = Math.sin(st.h), d = 1.8; g.world.karts.set(0, { ...st, x: st.x + s * d, y: st.y - c * d, id: 1 }); } g.cams.over = this.over = around(st, { a: -.10 + .10 * Math.sin(this.vt * .13), e: .20 + .02 * Math.sin(this.vt * .09), d: 6.6, t: [.1, -.9, .86], f: 32, pan: .185 });
    const up = J.edge.includes('UP') && Object.keys(J.keys).length > 0; if (S.s[1] === null) { if (J.thr < .15) this.armJ = 1; if (J.active && J.edge.includes('B')) { this.alone = J.active.index; g.hooks.beep('back'); this.undress(); ui.open('pit'); return; } if (up || J.active && (J.thr > .5 && this.armJ || J.edge.some(a => a !== 'B'))) { S.s[1] = up ? 'key' : J.active.index; this.arm = [0, 0]; this.ready = [false, false]; this.held = 1; g.hooks.beep('select'); ui.draw(); } return; }
    if (S.gone[1]) { S.s[1] = null; this.ready[1] = false; this.armJ = 0; ui.draw(); return; }
    for (const a of this.stick(J, dt)) if (a === 'LEFT' || a === 'RIGHT') { if (this.ready[1]) continue; this.rename(1, a === 'LEFT' ? -1 : 1); g.hooks.beep('menu'); ui.draw(); } else if (a === 'Y') this.colours(1); else if (a === 'B') { S.s[1] = null; this.ready[1] = false; this.armJ = 0; g.hooks.beep('back'); ui.draw(); return; }
    if (I.edge.includes('Y')) this.colours((ui.its[ui.sel] || {}).pl === 1 ? 1 : 0);
    [I, J].forEach((q, i) => { const key = S.s[i] === 'key'; if (key && !i || this.ready[i]) return; const a = i && q.edge.includes('A'); if (a && !this.real(1)) { this.who(1); this.typist = key || S.s[0] === 'key' ? 0 : 1; return; } if (!a && q.thr < .15 && !up) this.arm[i] = 1; else if (a || (key ? up : q.thr > .5 && this.arm[i])) { this.arm[i] = 0; this.ready[i] = true; g.hooks.beep('select'); q.rumble.pulse && q.rumble.pulse('light'); ui.draw(); } }); if (this.ready[0] && this.ready[1]) this.begin();
  }

  // ---------------------------------------------------------------- start and end
  begin() { if (this.stage !== 'setup') return; this.save(); this.g.fade(() => { if (this.stage === 'setup') this.enter(); }); }
  enter() {
    const g = this.g, o = this.o, W = g.world; g.ui.close(); if (!this.on) { if (this.over) { g.cams.over = null; this.over = null; } this.kept = { model: g.cams.model }; g.hud.unpop(); g.hud.untoast(); g.hud.review(null); if (W.ghost) W.ghost.visible = false; for (const e of document.querySelectorAll('.skip')) e.classList.remove('on'); this.build(); } this.on = true; this.stage = 'drive'; this.solo = null; this.t = 0; this.lag = 0; this.lampT = 0; this.phase = 'drive'; this.count = 0; this.lost = -1; this.bumps = [];
    const [A, B] = this.pair(), I = [g.input, this.in2]; this.seed = 1 + Math.floor(Math.random() * 9e5); this.P.forEach((p, i) => Object.assign(p, { i, in: I[i], look: i ? B : A, name: this.name(i), real: this.real(i), done: false, again: false, laps: [], best: null, touch: false, gap: null, sub: null, a0: null, hA: -1, hV: -1, stuck: 0, wrong: 0, rev: 0, col: kartHex((i ? B : A).kc1), line: g.cfg.show.line })); for (const p of this.P) { p.in.law.reset(); p.cams.view = o.view[p.i]; p.cams.over = null; p.cams.cut(); p.early = p.late = 0; p.said = ''; p.hud.unpop(); p.hud.untoast(); p.hud.lights(-1); p.tag.innerHTML = `<i style="background:${p.col}"></i>${esc(p.name)}<span></span>`; }
    const people = this.P.map(p => ({ kind: 'human', name: p.name, number: p.look.number, colour: p.col, avatar: p.look, weight: 89, input: p.in, drive: (k) => this.drive(p, k) }));
    if (this.L) { const F = makeField({ people, count: o.karts, level: o.level, seed: this.seed }); let s = this.seed; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; F.forEach((p, i) => { if (i > 1) { Object.assign(p.avatar, randomKart(rnd, p.colour)); p.colour = kartHex(p.avatar.kc1); } }); const r = this.race = new Race({ karts: F, mode: 'race', laps: o.laps, seed: this.seed, grid: gridOrder(F.length, o.place, this.swap, rnd), close: g.cfg.race && g.cfg.race.close === false ? false : undefined }); this.swap = !this.swap; r.tL = r.tL.map(t => t + 1.2); r.tGo += 1.2; for (const p of this.P) p.hud.lap(`${o.laps} laps`, '', '', 2.2); }
    else { this.race = new Race({ karts: people, mode: 'practice', start: 'side', contact: o.contact, seed: this.seed }); this.place(0); this.place(1); this.count = 2.4; }
    if (W.karts) { W.karts.count(this.race.n - 1); for (let i = 2; i < this.race.n; i++) W.karts.look(i - 1, this.race.karts[i].avatar); } this.race.frame(0); this.tp = 0; this.fs = this.fn = 0; this.size(true); this.ears(); this.aids(); for (const p of this.P) p.used = p.usedW = p.aid = p.bh = 0; g.take = (dt, now) => { try { this.frame(dt, now); } catch (e) { console.error('split', e); (window.__extrasErrors ||= []).push('split: ' + (e && e.stack || e)); this.stop(); g.parked(); } }; g.takeKey = (a) => this.key(this.P[0], a);
  }
  // side by side: next to each other where a lap alone starts again (game.js), slowly, before the grey arch, person 1 on the left, as on the screen, both pointing down the road (nearly 40 m without touching the wheel). The time runs from the line on
  place(i) { const r = this.race, R = RESTART, S = R.s - LEN, p = this.P[i], k = r.karts[i].kart; r.roll(i, i, 2); r.put(i, S, R.off + (i ? -.9 : 1.6), R.v); k.z[2] = roadH(R.s) + R.turn - (i ? 0 : .05); k.after(); r.karts[i].S0 = r.S[i] = S; p.in.law.reset(); p.cams.cut(); p.cut = true; p.touch = p.again = false; p.used = p.usedW = 0; p.stuck = p.wrong = 0; }
  clear(i) { if (!this.o.contact) return true; let d = wrapS(this.race.karts[1 - i].kart.loc.s - RESTART.s); if (d > LEN / 2) d -= LEN; return d < -12 || d > 8; }          // nobody at the place of the new start
  leave(to) { this.g.fade(() => { this.stop(); this.g.parked(); if (to === 'split') { const s = this.seats.s.slice(); this.setup(s[1]); this.seats.s = s; this.g.ui.draw(); } }); }
  stop() {
    if (!this.on) return; const g = this.g, W = g.world; this.on = false; this.stage = ''; g.take = null; g.takeKey = null; for (const p of this.P) p.in.rumble.stop(); this.el.remove(); this.el = null; this.P = null; this.race = null; g.renderer.setScissorTest(false); if (W.karts) W.karts.count(0); if (W.kart.setLook) W.kart.setLook(this.look(0)); W.kart.setView(this.kept.model); g.lineOf(); g.size(); if (g.snd) g.snd.setView('pit'); if (g.ui.page) g.ui.close();
  }
  build() {
    const g = this.g, el = this.el = document.createElement('div'), V = g.cams.v.constructor, C = g.camera.constructor; el.className = 's2v'; el.innerHTML = '<div class="s2r"></div><div class="s2r"></div><div class="s2d"></div><div class="s2m"></div>'; g.hud.root.after(el); const R = el.querySelectorAll('.s2r'); this.div = el.querySelector('.s2d');
    this.P = [0, 1].map(i => { const hud = new Hud(R[i]), tag = document.createElement('div'); tag.className = 's2t'; const gapEl = document.createElement('div'); gapEl.className = 's2g'; R[i].append(tag, gapEl); return { i, root: R[i], hud, tag, gapEl, hEl: this.help ? this.help.chip(R[i]) : null, cams: Object.assign(new Cams({ Vector3: V }, { ...g.cfg }), { half: 1 }), cam: new C(60, 1, .04, 1500), m: { show: {} } }; }); this.map = new DuoMap(el.querySelector('.s2m'));
  }

  // ---------------------------------------------------------------- sizes: both pictures, cameras, displays
  // main.js calls size() at the end of its own size() (new window size, new quality). From here it is size(true): the game's own size first; the call that comes back from there is ignored
  size(own) {
    const g = this.g, R = g.renderer, c = R.domElement; if (this.sizing || !(innerWidth > 1 && innerHeight > 1)) return; if (own) { this.sizing = true; try { g.size(); } finally { this.sizing = false; } } const W = c.width, H = c.height, w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, 3), tb = this.o.screen === 'tb', full = this.solo !== null; this.box = full ? [{ x: 0, y: 0, w: W, h: H }, { x: 0, y: 0, w: W, h: H }] : layout(W, H, this.o.screen); this.H = H; if (g.world.post) g.world.setSize(Math.round(this.box[0].w * this.scale), Math.round(this.box[0].h * this.scale));
    const cfg = g.cfg, q = this.box[0], sx = w / W, sy = h / H; for (const p of this.P) {
      const b = this.box[p.i]; p.cam.aspect = q.w / q.h; p.cam.updateProjectionMatrix(); p.cams.s = { ...cfg, ...(full ? {} : tb ? { fovEye: 50, eyePitch: 11, fovChase: 31, chaseD: 5.5 } : { fovEye: Math.max(84, cfg.fovEye), fovChase: 56, chaseD: 3.7 }) }; p.cams.cut(); Object.assign(p.root.style, { left: b.x * sx + 'px', top: b.y * sy + 'px', width: b.w * sx + 'px', height: b.h * sy + 'px' }); const u = p.hud; u.setRace(this.L); u.resize(b.w * sx, b.h * sy, dpr, 1.5 * cfg.hud);
      const k = u.k, n = (v) => v * k + 'px', at = (l, s) => { const e = l.el || l; for (const f of ['left', 'right', 'top', 'bottom']) e.style[f] = ''; Object.assign(e.style, s); }; at(p.tag, { left: n(46), top: n(36) }); at(u.place, { left: n(44), top: n(74) }); at(u.lapL, { left: n(46), top: n(184) }); at(u.time, { left: n(44), top: n(88) }); at(p.gapEl, { left: n(46), top: n(this.L ? 242 : 172) });
      const mw = this.map.map.w * .8 * Math.min(w / 1920, h / 1080) + 40 * k; if (p.hEl) at(p.hEl, { fontSize: n(30), bottom: n(172), ...(!tb && p.i === 0 ? { left: n(46), right: 'auto' } : { right: tb && p.i === 0 ? mw + 40 * k + 'px' : n(44) }) }); if (!tb && p.i === 0) { at(u.speed, { left: n(46 - 118), bottom: n(14) }); at(u.ped, { left: n(46 - 80), bottom: n(150) }); } else if (tb && p.i === 0) { at(u.speed, { right: mw + 31 * k + 'px', bottom: n(14) }); at(u.ped, { right: mw + 31 * k + 'px', bottom: n(150) }); }
    }
    const k = Math.min(w / 1920, h / 1080), M = this.map; M.resize(w, h, dpr, .8); const e = M.map.el; Object.assign(e.style, { left: 0, top: 0, right: '', bottom: '' }); const mw = M.map.w * .8 * k, mh = M.map.h * .8 * k; Object.assign(M.root.style, tb ? { left: w - mw - 40 * k + 'px', top: (h - mh) / 2 + 'px' } : { left: (w - mw) / 2 + 'px', top: h - mh - 30 * k + 'px' }, { width: mw + 'px', height: mh + 'px' }); const a = this.box[0], b = this.box[1]; Object.assign(this.div.style, tb ? { left: 0, top: a.h * sy + 'px', width: '100%', height: (b.y - a.h) * sy + 'px' } : { left: a.w * sx + 'px', top: 0, width: (b.x - a.w) * sx + 'px', height: '100%' }); this.el.classList.toggle('solo', full); if (g.world.cut) g.world.cut();
  }
  // too slow for this machine: draw fewer pixels (no new shaders, so it does not stutter). Undone when it does not help, e.g. on a 50 Hz screen
  pace() {
    const t = performance.now(), d = t - this.tp; this.tp = t; if (this.g.soft || this.g.ui.page || d > 250 || this.fixed || this.t < 2) return; this.fs += d; this.fn++; if (this.fs < 2500) return; const a = this.fs / this.fn; this.fs = this.fn = 0;
    if (this.tried) { if (a > .94 * this.tried) { this.scale = this.was; this.fixed = true; this.size(true); this.tried = 0; return; } this.tried = 0; } if (a > 1000 / 56 && this.scale > .6) { this.tried = a; this.was = this.scale; this.scale = Math.max(.6, this.scale * .86); this.size(true); }
  }

  // ---------------------------------------------------------------- buttons
  drive(p, k) { p.in.command(k); if (!this.L) k.cd = 1; if (p.as && p.used < p.as.level) p.used = p.as.level; if (p.usedW < p.w) p.usedW = p.w; if (this.race.phase === 'grid') { k.cmd.thr = 0; k.cmd.brk = 1; p.late = p.early > .15 ? 1 : 0; } else if (p.late > 0) { p.late -= DT; k.cmd.thr = 0; k.cmd.brk = 1; } }
  // one line of text during the start. Whoever is on the throttle before green stands one second longer, nothing worse (as in racing.js)
  say(p, t, ms = 0) { if (p.said === t) return; p.said = t; if (t) p.hud.toast(t, ms); else p.hud.untoast(); }
  starting(dt) { if (this.lampT > 0 && (this.lampT -= dt) <= 0) for (const p of this.P) p.hud.lights(-1); if (this.L && this.race.phase === 'grid') for (const p of this.P) { p.early = p.in.thr > .3 ? p.early + dt : 0; this.say(p, p.early > .15 ? 'Too early. Let go of the throttle' : 'Go when the lights turn green'); } }
  key(p, a) {
    if (!this.on || this.g.ui.page) return; if (this.phase === 'over') { if (a === 'A' || a === 'MENU' || a === 'B') this.t = 99; return; } if (a === 'MENU') return this.pause(); if (p.done) return;
    if (a === 'A') p.hA = this.now; else if (a === 'VIEW') p.hV = this.now; else if (a === 'Y') { const v = this.o.view[p.i] = p.cams.view === 'eye' ? 'chase' : 'eye'; p.cams.view = v; p.cams.cut(); p.cut = true; this.ears(); this.save(); p.hud.toast(VNAME[v], 1100); } else if (a === 'X') { p.line = !p.line; p.hud.toast(`Racing line ${p.line ? 'on' : 'off'}`, 1100); }
  }
  holds(p) {
    const r = this.race, v = r.karts[p.i].kart.v; if (p.again && this.clear(p.i)) { this.place(p.i); p.hud.unpop(); p.hud.toast('New start', 1100); } if (p.hA >= 0) { const h = p.in.holds('A'), t = this.now - p.hA; if (!h) { if (v >= 3) p.hud.toast(`Hold ${this.s(p.i, 'A')} to go back on the track`, 1500); p.hA = -1; } else if (v < 3 || t > .45) { p.hA = -1; if (r.phase !== 'grid' && r.help(p.i, !this.L)) { p.in.law.reset(); p.stuck = p.wrong = 0; p.cams.cut(); p.cut = true; if (this.L) p.hud.toast('A marshal puts you back on the track', 2200); } } }
    if (p.hV >= 0) { if (!p.in.holds('VIEW')) { p.hV = -1; if (!this.L) p.again = true; } else if (this.now - p.hV > .7) { p.hV = -1; this.pause(); } }
  }
  pause() { const g = this.g; if (!this.on || g.ui.page || this.phase === 'over') return; if (!this.L) this.race.spoil('paused'); for (const p of this.P) { p.in.rumble.stop(); p.hA = p.hV = -1; } this.held = 1; g.ui.i['split-pause'] = 0; g.ui.open('split-pause'); }
  resume() { const G = this.seats.gone; if (G[0] || G[1]) { this.g.hooks.beep('back'); return this.g.ui.toastIn(`${this.name(G[0] ? 0 : 1)} has no controller yet.`); } this.g.ui.close(); this.aids(); this.count = this.race.phase === 'grid' ? 0 : 2.4; }
  pauseItems() { const o = this.o, ui = this.g.ui, cam = (i) => ({ t: `Camera, ${this.name(i)}`, v: () => VNAME[o.view[i]], d: '', lr: () => { o.view[i] = o.view[i] === 'eye' ? 'chase' : 'eye'; this.P[i].cams.view = o.view[i]; this.P[i].cams.cut(); this.P[i].cut = true; this.ears(); this.save(); } }); return [{ t: 'Continue', d: () => this.lost >= 0 ? `Waits for the controller of ${this.name(this.lost)}.` : '', on: () => this.resume() }, { t: this.L ? 'Restart the race' : 'New start for both', d: '', on: () => this.g.fade(() => this.enter()) }, { t: 'To the pits', d: '', on: () => this.leave() }, ...(this.L ? [] : [{ t: 'Finish', d: 'Who was faster?', on: () => { ui.close(); this.end(); } }]), cam(0), cam(1), ...(this.help ? [0, 1].map(i => this.help.item(() => this.name(i), { t: `Help for ${esc(this.name(i))}` })) : []), { t: 'Screen', v: () => SCREENS[o.screen], d: '', lr: () => { o.screen = o.screen === 'lr' ? 'tb' : 'lr'; this.save(); this.size(true); } }, { t: 'Settings', d: '', on: () => ui.open('settings') }]; }

  // ---------------------------------------------------------------- one picture
  frame(dt, now) {
    const g = this.g, ui = g.ui, r = this.race, P = this.P, J = this.in2, real = now - this.now, a0 = r.t; this.now = now; J.poll(now, dt); this.pace(); if (this.pw === 'settings' && ui.page !== 'settings') this.size(true); this.pw = ui.page;
    const lost = this.seats.gone[0] ? 0 : this.seats.gone[1] ? 1 : -1; if (lost !== this.lost) { this.lost = lost; if (ui.page === 'split-pause') ui.draw(); } if (lost >= 0 && !ui.page && this.phase !== 'over') this.pause();
    if (ui.page) { const e = this.stick(J, dt); if (e.length) ui.nav(e, 0); } else for (const a of [...J.edge]) this.key(P[1], a); if (!this.on) return;
    if (!ui.page && this.count > 0) { const a = Math.ceil(this.count / .8); this.count -= dt; const b = Math.ceil(this.count / .8); if (a !== b || this.shown !== a) { this.shown = b; if (b > 0) { for (const p of P) p.hud.lap(String(b), '', '', .8); g.beep('light'); } else { for (const p of P) p.hud.unpop(); g.beep('go'); this.shown = 0; } } }
    const halt = !!ui.page && this.solo === null || this.count > 0; if (!halt) { this.t += dt; for (const p of P) if (!p.done) this.holds(p); r.frame(dt); this.slow(real, r.t - a0); this.pull(); this.starting(dt); }
    if (this.phase === 'over' && this.solo === null && this.t > this.wait && !ui.page) this.end();
    const S = P.map((p, i) => { const s = r.state(i); if (s.rub > 0) p.touch = true; return s; }), others = []; for (let i = 1; i < r.n; i++) { const q = r.state(i); q.id = i; q.slip = Math.max(q.slipF, q.slipR); others.push(q); if (i > 1 && g.world.karts) g.world.karts.set(i - 1, q); }
    P.forEach((p, i) => { const s = S[i], k = r.karts[i].kart; if (r.phase === 'grid' || p.late > 0) { p.rev += ((ui.page ? 0 : p.in.thr) - p.rev) * .25; s.thr = p.rev; s.brk = 1; s.rpm = 1450 + 1100 * p.rev; } s.me = i; s.id = i; s.aid = !p.done && r.w.go && !(r.karts[i].marshal > 0) ? p.as ? p.as.h.steer | 0 : 0 : -1; s.w4 = k.w4; s.bog = k.bog; s.mode = 'drive'; s.gate = s.pit = 0; s.paused = halt; if (halt) s.impact = s.hit = s.scrape = 0; s.dents = [s.dent, S[1 - i].dent, ...others.slice(1).map(q => q.dent)].filter(Boolean).slice(0, 4); if (!halt && !p.done && r.w.go && r.karts[i].marshal <= 0) { p.stuck = k.v < .7 && r.t - (r.tGo || 0) > 2 ? p.stuck + dt : 0; p.wrong = Math.abs(wrapA(k.z[2] - planH(k.loc.s))) > 1.9 && k.v > 1 ? p.wrong + dt : 0; if ((p.w > 1 || p.as && p.as.h.steer > 1) && p.stuck > 2.2 && r.help(i, !this.L)) { p.stuck = 0; p.in.law.reset(); if (p.as) p.as.reset(); p.cams.cut(); p.cut = true; } if (!p.hud.tOn && (p.stuck > 1.4 || p.wrong > 1.6)) p.hud.toast(p.wrong > 1.6 ? `Wrong way. Hold ${this.s(i, 'A')} to go back on the track` : `${this.s(i, 'A')} Back on track`, 1500); } });
    S[0].others = others; S[0].bumps = halt ? [] : this.bumps; if (this.solo !== null) this.draw(this.solo, dt, S); else { this.draw(0, dt, S); this.draw(1, dt, S); } g.hud.update({ hidden: true, show: {} }, dt); this.screens(dt, now, S);
    if (g.snd) g.snd.update(S[0], dt, S[1]); P.forEach((p, i) => p.in.rumble.update(now * 1000, S[i], !halt && !p.done));
  }
  // below ten pictures a second everything runs in slow motion (a picture is worth .1 s at most), which makes a lap easier: when more than about 3 % of the time is lost that way, the lap does not count
  slow(real, ran) { this.lag = Math.max(0, (this.lag || 0) + Math.min(Math.max(real, 0), 2) - 1.03 * ran); if (this.lag > 2.5) { this.lag = 0; if (!this.L) this.race.spoil('the picture was too slow'); } }
  draw(i, dt, S) {
    const g = this.g, W = g.world, R = g.renderer, p = this.P[i], s = S[i], b = this.box[i], c = p.cams, page = !!g.ui.page; c.tall = p.look && p.look.height || 1.8; if (p.done || this.solo !== null) this.orbit(p, s, dt); c.update(dt, s, page ? 0 : p.in.lookX, page ? 0 : -p.in.lookY, p.cam); if (c.jump) { c.jump = false; p.cut = true; } s.view = c.model; s.focus = c.focus; s.bokeh = c.bokeh;
    if (W.kart.setLook) W.kart.setLook(p.look); W.kart.setView(c.model); W.kart.pole = c.model === 'chase' ? POLE : 1; const bd = s.body, clip = bd && bd.clip; if (c.model === 'eye') eyeClip(bd); W.kart.setPose(s); if (clip) bd.clip = clip; if (W.karts) { W.karts.look(0, this.P[1 - i].look); W.karts.set(0, S[1 - i]); } if (W.line && W.line.setStrength) { W.line.setVisible(!!p.line && !p.done); W.line.setStrength(g.game.lineK < .05 ? 1 : g.game.lineK); }
    W.update(i && this.solo === null ? 0 : dt, s, p.cam); R.setViewport(b.x, this.H - b.y - b.h, b.w, b.h); R.setScissor(b.x, this.H - b.y - b.h, b.w, b.h); R.setScissorTest(true); if (W.cut && (p.cut || W.render.length < 4)) W.cut(i); p.cut = false; W.render(p.cam, dt, s, { i }); if (this.meter) this.meter(i);
  }
  orbit(p, s, dt) { if (p.a0 === null) { p.a0 = -.75; p.hs = s.h; } p.hs += wrapA(s.h - p.hs) * (1 - Math.exp(-dt / .5)); p.a0 += dt * .11; const tb = this.o.screen === 'tb', full = this.solo !== null; p.cams.over = around({ ...s, h: p.hs }, { a: .62 * Math.sin(p.a0), e: .16 + .05 * Math.sin(p.a0 * .8), d: full ? 3.6 : tb ? 4.6 : 4.4, t: [.05, 0, full ? .66 : .62], f: full ? 40 : tb ? 26 : 42, pan: full ? .17 : 0 }); }
  screens(dt, now, S) {
    const g = this.g, r = this.race, v = g.cfg.show, off = !!g.ui.page || !!g.hidden, two = [], dots = []; this.el.classList.toggle('off', off); for (const p of this.P) {
      const i = p.i, m = p.m, s = S[i], q = r.karts[i], w = m.show, live = !p.done; m.hidden = off; m.now = now; m.s = s.s; m.x = s.x; m.y = s.y; m.kmh = s.v * 3.6; m.thr = p.in.thr; m.brk = p.in.brk; m.wheel = s.wheel; w.map = w.calls = false; if (p.hEl) this.help.show(p.hEl, live && !off && !!p.as && p.as.level > 0, p.as); w.speed = v.speed && live; w.pedals = v.pedals && live; w.place = this.L && live; w.laps = this.L && live; m.time = q.lap >= 0 ? s.lapTime : null; w.time = !this.L && live && m.time !== null; m.place = q.place; m.count = r.n; m.of = this.o.laps; m.lap = clamp(q.lap + 1, 1, this.o.laps); const gap = !live || !r.w.go ? '' : this.L ? between(r, i) : this.count > 0 ? '' : near(s.s, S[1 - i].s); m.gaps = []; w.delta = false; if (p.gap !== gap) { p.gap = gap; p.gapEl.className = `s2g${gap ? ' on' : ''}${gap[0] === '+' ? ' b' : ''}`; if (gap) p.gapEl.innerHTML = `<b>${gap}</b>${esc(this.P[1 - i].name)}`; } m.infoA = m.infoB = ''; m.call = null; p.hud.update(m, dt); two.push({ x: s.x, y: s.y, c: p.col });
      const sub = !this.L && p.best !== null ? 'best ' + fmt(p.best) : ''; if (p.sub !== sub) { p.sub = sub; p.tag.lastChild.textContent = sub; }
    } for (let i = 2; i < r.n; i++) { const q = r.state(i); dots.push({ x: q.x, y: q.y, c: r.karts[i].colour }); } this.map.update({ hidden: off || this.solo !== null || !v.map, now, show: { map: true }, two, dots }, dt);
  }

  // ---------------------------------------------------------------- what happened
  pull() {
    const g = this.g, r = this.race, P = this.P; this.bumps = []; for (const e of r.ev) {
      if (e.k === 'hit') { this.bumps.push(e); for (const i of [e.i, e.j, e.a, e.b]) if (P[i] && e.kind !== 'wall') P[i].touch = true; } if (e.k === 'light') { for (const p of P) p.hud.lights(e.n); g.beep('light'); } if (e.k === 'go') { for (const p of P) { if (this.L) { if (p.late > 0) this.say(p, 'Too early: held for one second', 1500); else this.say(p, ''); } p.hud.lights(0, true); p.in.rumble.pulse('light'); } this.lampT = 1.5; g.beep('go'); } if (e.k === 'over') { for (const p of P) if (!p.done) this.finish(p, null); }
      const p = P[e.i]; if (e.k === 'flag') { for (const q of P) if (!q.done && q !== p) q.hud.toast(`${esc(p ? p.name : 'The winner')} has finished. Complete this lap.`, 3000); g.beep('flag'); } if (!p) continue;
      if (e.k === 'penalty') p.hud.toast(`${e.why === 'false start' ? 'Too early' : esc(e.why)}: ${e.sec} seconds`, 3200); if (e.k === 'finish') this.finish(p, e); else if (e.k === 'lap' && !p.done) this.lap(p, e);
    } r.ev.length = 0;
  }
  lap(p, e) {
    const g = this.g, was = p.best, touch = p.touch, lv = p.used || 0, walls = p.usedW || 0, help = lv || walls; p.touch = false; p.used = p.usedW = 0; if (help) p.aid = help; p.laps.push({ t: e.t, bad: e.bad || null, help }); if (!e.bad && (was === null || e.t < was)) { p.best = e.t; p.bh = help; } p.in.rumble.pulse('lap'); const first = was === null, d = first ? null : e.t - was; let sub = '', tone = '';
    if (this.L) { if (e.n < this.o.laps) { sub = e.best && e.n > 1 ? 'Your best lap' : ''; p.hud.lap(fmt(e.t), sub, '', 2.6); } g.beep(e.best && e.n > 1 ? 'best' : 'lap'); return; }
    if (e.bad) sub = `Not counted: ${e.bad}`; else {
      sub = first ? (help ? 'With help' : '') : `${help ? 'With help, ' : ''}${d < 0 ? `${sgn(d)} best lap` : `${sgn(d)} to your best`}`; tone = d !== null && d < 0 ? 'good' : ''; const L = e.lap; if (L) { L.help = lv; L.walls = walls; }
      // the medal first: the leaderboard tells the medals about every new time, then it would no longer be a new one
      if (p.real && this.x.medals && !touch) { const m = this.x.medals.lap(p.name, e.t * 1000, { help }); if (m.won) p.hud.toast(medalLine(m.medal), 4200); }
      let q = null; if (p.real && touch) { const own = (help && g.board.help || g.board).mine(p.name); if (!own || L && L.t * 1000 < own.ms) { sub = 'Not for the leaderboard: the karts touched'; tone = ''; } } else if (p.real && L && L.rec) { q = g.board.submit({ name: p.name, ms: L.t * 1000, splits: L.splits, ghost: packGhost(L.rec, L.t, encode(p.look)), device: 'PC', help: lv, walls }); if (q && q.isBest && q.isTop10) { const on = help ? 'with help' : 'on the leaderboard'; tone = 'good'; sub = q.isRecord ? `New record. First ${on}` : `Place ${q.rank} ${on}`; } }
    } p.hud.lap(fmt(e.t), sub, tone); g.beep(!e.bad && (first || d < 0) ? 'best' : 'lap');
  }
  finish(p, e) {
    const r = this.race, q = r.karts[p.i]; if (p.done) return; p.done = true; p.place = r.results().findIndex(x => x.i === p.i) + 1; const win = p.place === 1; p.hud.lights(-1); p.hud.untoast(); p.hud.lap(win ? 'You win' : `${nth(p.place)} place`, q.penalty ? `${q.penalty} seconds penalty included` : win ? 'First across the line' : '', win ? 'good' : '', 4.2); if (e) { this.g.beep(win ? 'win' : 'flag'); if (win) q.body.cheer('both', 'fist'); else if (p.place <= 3) q.body.cheer('fist'); p.in.rumble.pulse('lap'); } this.auto(p.i);
    if (this.P.every(x => x.done)) { this.phase = 'over'; this.t = 0; this.wait = 4.4; }
  }
  // both are in: the better one on the whole screen, with the table. If a fade is running, frame() calls this again
  end() {
    this.phase = 'over'; this.wait = -1; this.g.fade(() => {
      if (!this.on || this.solo !== null) return; const g = this.g, P = this.P; if (this.L) { P.forEach((p) => { p.place = this.race.results().findIndex(x => x.i === p.i) + 1; }); this.w = P[0].place < P[1].place ? 0 : 1; this.score.add(P[this.w].name, P[1 - this.w].name); } else { const a = P[0].best, b = P[1].best; this.w = a === b ? null : b === null || a !== null && a < b ? 0 : 1; }
      this.solo = this.w ?? 0; for (const p of P) { p.hud.unpop(); p.a0 = null; if (!p.done) { p.done = true; this.auto(p.i); } } this.size(true); if (this.w !== null) { const q = this.race.karts[this.w], k = q.kart; q.body.cheer(k.v < 1 || Math.abs(k.z[6]) < .03 ? 'both' : 'fist', 'tap'); } g.ui.i['split-end'] = 0; this.held = 1; g.ui.open('split-end', false);
    });
  }
  auto(i) { if (i) this.rb2.free(); else if (this.help) this.help.rest(); const q = this.race.karts[i]; this.race.setKind(i, 'ai', { level: 'club', drive: null, input: null }); if (q.driver && q.driver.cool) q.driver.cool(); }
  endTitle() { const P = this.P; if (!P) return ''; if (this.w === null) return P[0].best === null ? 'No valid lap' : 'Exactly equal'; return this.L ? `${esc(P[this.w].name)} beats ${esc(P[1 - this.w].name)}` : `${esc(P[this.w].name)} is faster`; }
  endHead() {
    const P = this.P; if (!P) return ''; if (this.L) { const R = this.race.results(), [a, b] = this.score.of(P[0].name, P[1].name), t = (q) => q.place === 1 ? fmt(q.time ?? 0) : q.time === null ? 'on track' : q.down > 0 ? `${q.down} lap${q.down > 1 ? 's' : ''}` : sgn(q.gap); return `<div class="s2w">Today: ${esc(P[0].name)} ${a}, ${esc(P[1].name)} ${b}</div><table class="rt"><tr><th></th><th></th><th>Time</th><th>Best lap</th></tr>${R.map(q => `<tr class="${q.i < 2 ? 'b' : ''}"><td>${q.place}</td><td><i style="background:${q.colour}"></i>${esc(q.name)}${this.aided(q.i)}</td><td>${t(q)}${q.penalty ? ` <small>incl. ${q.penalty} s</small>` : ''}</td><td>${q.best === null ? '' : fmt(q.best)}</td></tr>`).join('')}</table>`; }
    return this.table(1);
  }
  aided(i) { const p = this.P[i]; return p && (this.L ? p.aid : p.bh) ? '<small class="s2a">with help</small>' : ''; }
  table(big) { const P = [...this.P].sort((a, b) => (a.best ?? 1e9) - (b.best ?? 1e9)), n = (p) => p.laps.length, A = P[0].best; return `<table class="rt${big ? '' : ' sm s2s'}"><tr><th></th><th></th><th>Best lap</th><th>Laps</th></tr>${P.map((p, i) => `<tr class="${big && i === 0 && A !== null ? 'b' : ''}"><td>${p.best === null ? '' : i && p.best === A ? 1 : i + 1}</td><td><i style="background:${p.col}"></i>${esc(p.name)}${this.aided(p.i)}</td><td>${p.best === null ? 'none' : fmt(p.best, 3)}</td><td>${n(p)}</td></tr>`).join('')}</table>`; }
  standing() { if (!this.P) return ''; if (!this.L) return `<h3>So far</h3>${this.table(0)}`; const r = this.race; return `<h3>Lap ${clamp(Math.max(r.karts[0].lap, r.karts[1].lap) + 1, 1, this.o.laps)} of ${this.o.laps}</h3><table class="rt sm">${r.order.map((i, p) => `<tr class="${i < 2 ? 'b' : ''}"><td>${p + 1}</td><td><i style="background:${r.karts[i].colour}"></i>${esc(r.karts[i].name)}</td><td></td><td></td></tr>`).join('')}</table>`; }
}

let styled = false; function style() {
  if (styled || typeof document === 'undefined') return; styled = true; const s = document.createElement('style'), k = (n) => `calc(var(--k)*${n}px)`;
  s.textContent = `.s2v{position:fixed;inset:0;pointer-events:none;overflow:hidden}.s2r,.s2m,.s2d{position:absolute;overflow:hidden}.s2d{background:#14171a}.s2m{background:rgba(20,23,26,.72);border-radius:10px;transition:opacity .25s}.s2v.off .s2m,.s2v.solo .s2m,.s2v.solo .s2d,.s2v.off .s2t,.s2v.off .s2g,.s2v.solo .s2r{opacity:0}
.s2t{position:absolute;font-size:${k(38)};font-weight:800;line-height:1;white-space:nowrap;text-shadow:0 0 2px rgba(8,10,12,.6),0 1px 4px rgba(8,10,12,.6),0 0 16px rgba(8,10,12,.7);transition:opacity .25s;display:flex;align-items:center}.s2t i{width:.62em;height:.62em;border-radius:50%;margin-right:.42em;box-shadow:0 0 0 ${k(3)} #fff}.s2t span{font-size:.74em;font-weight:600;margin-left:.8em;font-family:InterT,InterX;color:rgba(255,255,255,.88)}.s2r .toast{white-space:nowrap}.s2g{position:absolute;font-size:${k(33)};font-weight:600;line-height:1;white-space:nowrap;text-shadow:0 0 2px rgba(8,10,12,.7),0 1px 4px rgba(8,10,12,.75),0 0 16px rgba(8,10,12,.75);opacity:0;transition:opacity .25s;display:flex;align-items:baseline}.s2g.on{opacity:1}.s2r .hlp{position:absolute}.rt .s2a{font-weight:500;color:var(--soft);margin-left:.6em}.s2g b{font:800 ${k(50)}/1 InterT,InterX;letter-spacing:-.02em;color:#9ccbff;margin-right:.3em}.s2g.b b{color:#ffc044}
.s2 .scrim.pit{background:${EDGE}}.s2 .mn{width:${k(620)};margin-top:${k(26)}}.s2 .ds{width:${k(620)};min-height:${k(44)};text-shadow:0 1px 8px rgba(0,0,0,.8)}
.s2p{position:absolute;right:${k(96)};top:${k(84)};width:${k(780)};display:flex;gap:${k(6)};border-radius:${k(14)};overflow:hidden;box-shadow:0 0 0 ${k(6)} #14171a,0 ${k(10)} ${k(40)} rgba(0,0,0,.45);background:#14171a}.s2p.tb{flex-direction:column}
.s2h{flex:1 1 0;min-width:0;background:rgba(38,43,48,.96);padding:${k(26)} ${k(30)};display:flex;flex-direction:column;gap:${k(10)};transition:background .2s}.s2p.tb .s2h{padding:${k(16)} ${k(30)}}.s2h.ok{background:#1b64be}.s2h b{font-size:${k(42)};font-weight:800;line-height:1.1;display:flex;align-items:center;white-space:nowrap}.s2h b i{width:.6em;height:.6em;border-radius:50%;margin-right:.45em;box-shadow:0 0 0 ${k(3)} rgba(255,255,255,.9);flex:none}.s2h>span{font-size:${k(26)};font-weight:500;color:var(--soft);min-height:1.25em}.s2h.ok>span{color:rgba(255,255,255,.88)}.s2h em>span,.s2h u>span{display:inline-flex;align-items:center;gap:.38em}.s2h .sy{display:inline-flex;color:#fff}.s2h em{font-style:normal;font-size:${k(28)};font-weight:700;line-height:1.3;min-height:2.6em}.s2p.tb .s2h em{min-height:1.3em}.s2h{position:relative}.s2h u{display:flex;gap:${k(30)};position:absolute;right:${k(30)};bottom:${k(24)};text-decoration:none;font-size:${k(24)};font-weight:500;color:var(--soft)}.s2h.ok u{color:rgba(255,255,255,.88)}.s2h.no em{min-height:0}
.s2i{position:absolute;left:50%;display:flex;align-items:center;gap:.32em;transform:translateX(-50%);bottom:calc(var(--k)*90px);font-size:${k(29)};font-weight:600;color:#eef1f3;text-shadow:0 2px 12px rgba(0,0,0,.8);white-space:nowrap;opacity:0;transition:opacity .4s;pointer-events:none}.s2i.on{opacity:1}
.s2x{font-size:${k(30)};font-weight:600;line-height:1.35;color:#ffc044;margin-top:${k(16)};width:${k(620)}}.s2s td:last-child,.s2s th:last-child{padding-left:${k(26)}}.s2s th{white-space:nowrap}.s2w{font-size:${k(32)};font-weight:600;color:var(--soft);margin-top:${k(14)}}.s2e .hh{white-space:nowrap}`; document.head.append(s);
}
