// FAMILY CHALLENGE: 2 to 8 people, one controller, everybody drives the same number of laps, one after the other. Class Challenge = the rules (plain JS, tested in
// node), class Party = the screens. Plugs in through window.__game (addMode, addPage, ticks, events, pausers), nothing else in the game knows about it.
import { fmt, sgn } from './hud.js';
import { cleanName, keyOf, packGhost, GhostLap } from './board.js';
import { around, EDGE } from './kartcam.js';

export const LAPS = [1, 2, 3, 5], CUT = 5000, MAXP = 8;      // ms that are added to a lap when somebody cut across the grass: always more than it can gain, and everybody keeps a time
export const RULES = { best: ['Fastest lap', 'The best single lap wins.'], all: ['All laps together', 'The times of all laps are added up.'] };

// ------------------------------------------------------------------ the rules. All times are whole milliseconds, so sums and ties are exact
export class Challenge {
  constructor({ names = [], laps = 2, rule = 'best', warm = true, ghost = true } = {}) {
    this.n = LAPS.includes(laps) ? laps : 2; this.rule = RULES[rule] ? rule : 'best'; this.warm = !!warm; this.ghost = !!ghost; this.d = []; const seen = new Set(); for (const q of names) { const name = cleanName(q), k = keyOf(name); if (!k || seen.has(k) || this.d.length >= MAXP) continue; seen.add(k); this.d.push({ name, laps: [], state: 'wait' }); } this.i = 0; this.no = 0;
  }
  get cur() { return this.d[this.i] || null; } get over() { return this.i >= this.d.length; } get lapNo() { return this.cur ? this.cur.laps.length + 1 : 0; }
  start() { const d = this.cur; if (d) { d.laps = []; d.state = 'drive'; } return d; }                 // a run always starts with an empty sheet
  // a finished lap of the driver on the track; cut = went across the grass. Says how it stands now
  lap(ms, cut = false) {
    const d = this.cur; if (!d || d.state !== 'drive') return null; const before = this.fastest(), own = this.value(d); ms = Math.round(ms); const l = { ms: ms + (cut ? CUT : 0), raw: ms, cut: !!cut, no: ++this.no }; d.laps.push(l); const done = d.laps.length >= this.n, row = this.table().find(r => r.d === d), lead = this.table()[0];
    const n = d.laps.length, sums = this.d.filter(q => q !== d && q.laps.length >= n).map(q => ({ q, v: q.laps.slice(0, n).reduce((x, y) => x + y.ms, 0) })).sort((x, y) => x.v - y.v)[0], cum = sums ? { gap: this.sum(d) - sums.v, name: sums.q.name } : null;       // after the same number of laps
    return { l, n, cum, last: done, first: !before, toBest: before ? l.ms - before.l.ms : null, bestBy: before ? before.d.name : '', fastest: !before || l.ms < before.l.ms, better: own === null || l.ms < own, place: row.place, tie: row.tie, gap: row.gap, lead: lead.d === d ? null : lead.d.name };
  }
  done() { const d = this.cur; if (d) { d.state = 'done'; this.i++; } return this.cur; }                    // run finished or stopped early: the next one
  // the lap that counts most so far: the fastest one, set first when two are equal
  fastest(clean = false) { let b = null; for (const d of this.d) for (const l of d.laps) if (!(clean && l.cut) && (!b || l.ms < b.l.ms || (l.ms === b.l.ms && l.no < b.l.no))) b = { d, l }; return b; }
  sum(d) { return d.laps.reduce((a, l) => a + l.ms, 0); } best(d) { return d.laps.length ? Math.min(...d.laps.map(l => l.ms)) : null; }
  value(d) { return !d.laps.length ? null : this.rule === 'best' ? this.best(d) : this.sum(d); }
  // Ranking: drivers with a result, best first. Equal to the thousandth = same place, the next place is left out (1 1 3). "All laps together": whoever drove fewer laps
  // comes after everybody with more laps. Then the ones without a lap, then those who still have to drive, in driving order.
  table() {
    const k = (d) => this.rule === 'best' ? 0 : this.n - d.laps.length, R = this.d.map((d, i) => ({ d, i, name: d.name, v: this.value(d), miss: k(d), best: this.best(d), laps: d.laps })), a = R.filter(r => r.v !== null), rest = R.filter(r => r.v === null); a.sort((p, q) => p.miss - q.miss || p.v - q.v || p.i - q.i); const f = this.fastest(); a.forEach((r, i) => { const p = a[i - 1]; r.tie = !!p && p.miss === r.miss && p.v === r.v; r.place = r.tie ? p.place : i + 1; if (r.tie) p.tie = true; r.gap = r.miss === a[0].miss ? r.v - a[0].v : null; r.fast = !!f && f.d === r.d; });
    rest.sort((p, q) => (p.d.state === 'wait') - (q.d.state === 'wait') || p.i - q.i); for (const r of rest) { r.place = null; r.gap = null; r.tie = r.fast = false; } return [...a, ...rest];
  }
  winners() { return this.table().filter(r => r.place === 1).map(r => r.name); }
  again(reverse = false) { const names = this.d.map(d => d.name); if (reverse) names.reverse(); return new Challenge({ names, laps: this.n, rule: this.rule, warm: this.warm, ghost: this.ghost }); }
  save() { return { names: this.d.map(d => d.name), laps: this.n, rule: this.rule, warm: this.warm, ghost: this.ghost, i: this.i, no: this.no, d: this.d.map(d => [d.state, d.laps]) }; }
  static load(q) { try { const c = new Challenge(q); if (c.d.length !== q.d.length) return null; q.d.forEach(([s, l], i) => { c.d[i].state = s === 'done' ? 'done' : 'wait'; c.d[i].laps = s === 'done' ? l.filter(x => Number.isFinite(x.ms) && x.ms > 0) : []; }); c.no = q.no | 0; c.i = c.d.findIndex(d => d.state !== 'done'); if (c.i < 0) c.i = c.d.length; return c; } catch (e) { return null; } }
}
export const joinNames = (a) => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

// ------------------------------------------------------------------ the screens
const esc = (t) => String(t || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), T3 = (ms) => fmt(ms / 1000, 3), T2 = (ms) => fmt(ms / 1000, 2), ord = (n) => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'), KEY = 'highlands-party-1', END = 3.2;
export class Party {
  // X = { g: window.__game, garage, store } from extras.js
  constructor(X) {
    this.g = X.g; this.garage = X.garage || null; this.store = X.store || { get() { return null; }, set() {} }; this.c = null; this.phase = ''; this.t = 0; this.arm = 0; this.grass = 0; this.cut = false; this.pop = null; this.toast = ''; this.keep = null; this.last = null; this.lap = null; this.key = ''; this.why = ''; this.free = false;
    const q = this.store.get(KEY) || {}; this.o = { laps: LAPS.includes(q.laps) ? q.laps : 2, rule: RULES[q.rule] ? q.rule : 'best', warm: q.warm !== false, ghost: q.ghost !== false, who: Array.isArray(q.who) ? q.who.filter(p => p && cleanName(p.name)).slice(0, 12).map(p => ({ name: cleanName(p.name), on: p.on !== false })) : [] }; this.left = q.run ? Challenge.load(q.run) : null; if (this.left && (this.left.over || !this.left.d.some(d => d.laps.length))) this.left = null;
  }
  mode() { return { label: 'Family challenge', text: 'Two to eight drivers take turns.', order: 30, prompt: ' to choose the drivers', start: () => this.setup() }; }
  pages() {
    const P = (o) => ({ scrim: 'pit', cls: 'party', ...o }); style();
    return {
      party: P({ title: 'Family challenge', items: () => this.setupItems(), html: () => this.prompt(this.goes()) + (this.left ? `<div class="pr"><h3>Not finished yet</h3>${this.rank(this.left)}</div>` : ''), foot: () => this.footSetup() }),
      'party-next': P({ cls: 'party pnext', title: () => this.nextTitle(), items: () => this.nextItems(), html: () => this.nextHtml() + this.prompt('to drive'), foot: () => this.foot(), back: () => {} }),
      'party-end': P({ cls: 'party pend', title: () => this.endTitle(), head: () => this.endHead(), items: () => this.endItems(), html: () => '', foot: () => this.foot('To the pits'), back: () => this.leave() }),
      'party-pause': P({ title: () => this.why || 'Paused', scrim: '', items: () => this.pauseItems(), html: () => `<div class="rc" style="top:calc(var(--k)*84px)"><h3>So far</h3>${this.rank(this.c)}</div>`, foot: () => this.foot('Continue'), back: () => this.resume() }),
    };
  }
  foot(back = '') { const u = this.g.ui; return `<span>${u.s('A')} Choose</span>` + (back ? `<span>${u.fam === 'key' ? '<kbd>Esc</kbd>' : u.s('B')} ${back}</span>` : ''); }
  // an unfinished challenge comes first: the throttle goes on with it as long as the marker is there, and never throws it away by accident
  goes() { this.old = !!this.left && this.g.ui.sel === 0; return this.old ? 'to go on' : 'to start'; }
  prompt(t) { const u = this.g.ui, key = u.fam === 'key'; return `<div class="go">${this.c || this.old || this.ready() ? `${u.fam === 'wheel' ? '' : u.s(key ? 'A' : 'RT')}<span>${key ? 'Press Enter' : u.fam === 'touch' ? 'Tap here' : u.fam === 'wheel' ? 'Press the throttle' : 'Pull the throttle'} ${t}</span>` : `<span>Add ${this.in_.length ? 'a second driver' : 'two drivers'} to start</span>`}</div>`; }
  save() { this.store.set(KEY, { ...this.o, run: this.c && !this.c.over && this.phase ? this.c.save() : !this.c && this.left ? this.left.save() : null }); }

  // ---------------------------------------------------------------- who and how
  names() { this.phase = ''; const W = this.o.who, have = new Set(W.map(w => keyOf(w.name))), first = !W.length; for (const n of this.g.board.names()) if (!have.has(keyOf(n)) && W.length < 12) { W.push({ name: n, on: first && W.length < MAXP }); have.add(keyOf(n)); } }
  get in_() { return this.o.who.filter(w => w.on); } ready() { return this.in_.length >= 2; }
  // the marker waits where the next press belongs: Start, or as long as somebody is missing the name that could join, or "Add a driver"
  setup() { this.g.hooks.home && this.g.hooks.home(); this.names(); this.arm = 0; const f = this.o.who.findIndex(w => !w.on); this.g.ui.i.party = this.left || this.ready() ? 0 : f < 0 ? this.addAt : this.addAt - this.o.who.length + f; this.g.ui.open('party'); }
  get addAt() { const n = this.o.who.length; return n < 12 ? n + (this.left ? 2 : 1) : 0; }
  setupItems() {
    const o = this.o, ui = this.g.ui, W = o.who, I = this.in_, re = () => { this.save(); ui.draw(); }, sw = (k, t, d) => ({ t, v: () => o[k] ? 'On' : 'Off', sw: () => o[k], d, lr: () => { o[k] = !o[k]; this.save(); }, on: () => { o[k] = !o[k]; re(); } }), cyc = (k, L, t, v, d) => ({ t, v, d, lr: (n) => { o[k] = L[(L.indexOf(o[k]) + n + L.length) % L.length]; this.save(); } });
    const start = { t: this.left ? 'Start a new challenge' : 'Start', d: () => this.ready() ? `${I[0].name} drives first.` : 'Add drivers until there are two or more.', on: () => this.begin() }, go = this.left ? [{ t: 'Go on with the last challenge', d: () => `${this.left.cur.name} is next.`, on: () => this.resumeLast() }] : [];
    const who = W.map((w, i) => ({ who: i, html: `<span class="pn${w.on ? '' : ' off'}">${w.on ? I.indexOf(w) + 1 : '–'}</span><span class="${w.on ? '' : 'pff'}">${esc(w.name)}</span>`, d: w.on ? '' : 'Does not drive this time.', on: () => { if (!w.on && I.length >= MAXP) return ui.toastIn('Eight drivers at most.'); w.on = !w.on; re(); }, lr: (n) => { const j = i + n; if (j < 0 || j >= W.length) return; [W[i], W[j]] = [W[j], W[i]]; ui.sel += n; ui.i.party = ui.sel; this.save(); } }));
    return [...go, start, ...who, ...(W.length < 12 ? [{ t: 'Add a driver', d: '', on: () => ui.ask('Who else is driving?', (n) => this.add(n), W.map(w => w.name)) }] : []), cyc('laps', LAPS, 'Laps each', () => String(o.laps), 'The same number for everybody.'), cyc('rule', Object.keys(RULES), 'Who wins', () => RULES[o.rule][0], () => RULES[o.rule][1]), sw('warm', 'Warm-up lap', 'One extra lap that does not count. Off: 3, 2, 1 and a slow rolling start.'), sw('ghost', 'Ghost to chase', 'The best lap so far drives with you as a ghost.')];
  }
  add(n) { const W = this.o.who, w = W.find(q => keyOf(q.name) === keyOf(n)), room = this.in_.length < MAXP; if (w && w.on) setTimeout(() => this.g.ui.toastIn(`${w.name} is already in the list.`), 0); else if (w) w.on = room; else W.push({ name: cleanName(n), on: room }); this.g.ui.sel = this.g.ui.i.party = this.addAt; this.save(); }      // ready for the next name
  footSetup() { const ui = this.g.ui, q = ui.its && ui.its[ui.sel], key = ui.fam === 'key', lr = key ? '<kbd>←</kbd><kbd>→</kbd>' : '<i class="pl">◄ ►</i>', a = (t) => `<span>${ui.s('A')} ${t}</span>`, b = `<span>${key ? '<kbd>Esc</kbd>' : ui.s('B')} Back</span>`; if (!q) return b; if (q.who !== undefined) return a('In or out') + `<span>${lr} Drives earlier or later</span>${ui.fam === 'wheel' ? '' : `<span>${ui.s('X')} Remove</span>`}${this.garage ? `<span>${ui.s('Y')} New colours</span>` : ''}` + b; return (q.lr ? `<span>${lr} Change</span>` : a('Choose')) + b; }
  begin(c = null) {
    if (!c && !this.ready()) return this.g.ui.toastIn('Add drivers until there are two or more.'); const g = this.g; if (!c) this.lap = null; this.c = c || new Challenge({ names: this.in_.map(w => w.name), laps: this.o.laps, rule: this.o.rule, warm: this.o.warm, ghost: this.o.ghost }); this.left = null; if (!this.keep) this.keep = { player: g.board.player(), ghost: g.cfg.show.ghost }; g.cfg.show.ghost = false; this.last = null; this.next();      // only the family's own best lap drives along (chase), never the perfect one
  }
  resumeLast() { const c = this.left, q = this.store.get(KEY + '-ghost'); this.lap = null; try { if (q) { const l = new GhostLap(Uint8Array.from(atob(q.g), x => x.charCodeAt(0))), f = c.fastest(true); if (f && Math.abs(l.T * 1000 - f.l.raw) < 1.5) this.lap = { name: f.d.name, ms: f.l.raw, lap: l }; } } catch (e) { this.lap = null; } this.begin(c); }
  chase(on) { const g = this.g, l = on && this.c && this.c.ghost ? this.lap : null; g.game.chase = l; if (l && g.world.ghost && g.world.ghost.setLook) g.world.ghost.setLook(l.lap.look); }

  // a change of scene in the dark. g.fade() drops a call while another one is running, so it is asked for again in every picture until it has begun
  scene(f) { this.phase = 'wait'; this.want = f; this.dark(); }
  dark() { const f = this.want; this.g.fade(() => { if (this.want !== f) return; this.want = null; try { f(); } catch (e) { console.error('party', e); (window.__extrasErrors ||= []).push('party: ' + (e && e.stack || e)); this.g.game.paused = false; try { if (this.c) this.leave(); } catch (e2) { this.phase = ''; this.c = null; } } }); }

  // ---------------------------------------------------------------- hand-over: the kart is parked and already looks like the one of the next driver
  next() { const c = this.c, g = this.g; if (c.over) return this.finish(); g.game.laps = []; g.game.last = null; this.chase(false); g.board.setPlayer(c.cur.name); if (g.hooks.named) g.hooks.named(); if (this.garage) this.garage.driver(c.cur.name); this.phase = 'next'; this.t = 0; this.arm = 0; this.save(); g.ui.i['party-next'] = 0; g.ui.open('party-next', false); }
  nextTitle() { const c = this.c, n = c.cur.name; return `<div class="p1">Driver ${c.i + 1} of ${c.d.length}</div><div class="pbn" style="font-size:calc(var(--k)*${Math.min(120, Math.round(1120 / Math.max(1, n.length)))}px)">${esc(n)}</div>${this.hand()}`; }
  nextItems() { const c = this.c, k = c.i; return [{ t: 'Drive', d: c.warm ? `A warm-up lap first, then ${c.n === 1 ? 'one lap that counts' : c.n + ' laps that count'}.` : `3, 2, 1 and a slow rolling start. The time runs from the line. ${c.n === 1 ? 'One lap counts' : c.n + ' laps count'}.`, on: () => this.drive() }, ...this.helpItem(), { t: `Leave out ${esc(c.cur.name)}`, d: k + 1 < c.d.length ? `${c.d[k + 1].name} is next.` : 'Straight to the result.', on: () => { this.last = null; c.done(); this.next(); } }, { t: 'End the challenge', d: 'Shows the result so far.', on: () => this.stop() }]; }
  nextHtml() { const c = this.c, any = c.d.some(d => d.laps.length); return `${any ? `<div class="pr"><h3>${c.rule === 'all' && c.n > 1 ? `${c.n} laps together` : c.n > 1 ? 'Fastest laps' : 'Result so far'}</h3>${this.rank(c)}</div>` : ''}`; }
  hand() { const c = this.c, f = c.fastest(); return `<div class="p3">${c.i ? { touch: 'Take the phone.', wheel: 'Take the wheel.', key: 'Your turn.' }[this.g.ui.fam] || 'Take the controller.' : 'You start.'}${f && !(c.rule === 'all' && c.n > 1) ? ` <b>${T3(f.l.ms)}</b> to beat.` : ''}</div>`; }
  drive() {
    const g = this.g, c = this.c; if (this.phase !== 'next') return; c.start(); this.cut = false; this.grass = 0; this.pop = null; this.toast = ''; this.t = 0; this.chase(true); g.hooks.beep('select');
    if (c.warm) { this.phase = 'run'; const m = g.cfg.mode; g.cfg.mode = 'free'; this.free = true; try { g.hooks.go(); } finally { this.free = false; g.cfg.mode = m; } } else { this.scene(() => { this.free = true; try { g.hooks.restart(); } finally { this.free = false; } g.game.laps = []; g.game.paused = true; this.phase = 'count'; this.t = 0; this.n = 4; }); }
  }

  // ---------------------------------------------------------------- on the track. true = the game shall not react itself
  event(e) {
    const g = this.g, c = this.c; if (!c || !this.phase) return false; if (e.k === 'parked') { if (this.phase !== 'run' && this.phase !== 'after') return false; this.phase = 'after'; this.t = END + 1; return true; } if (this.phase !== 'run') return false;
    if (e.k === 'start') { this.cut = false; this.grass = 0; this.toast = c.warm && c.lapNo === 1 ? c.n === 1 ? 'This lap counts' : 'From now on it counts' : ''; }
    if (e.k === 'lap') {
      const L = e.lap, cut = this.cut || /grass/.test(L.bad || ''), r = c.lap(L.t * 1000, cut); this.cut = false; this.grass = 0; if (!r) return false; if (L.help || L.walls) r.l.help = L.help || 1;
      const f = c.fastest(true); if (f && f.l === r.l && L.rec) try { const u = packGhost(L.rec, L.t, g.cfg.look || ''); this.lap = { name: c.cur.name, ms: r.l.raw, lap: new GhostLap(u) }; this.store.set(KEY + '-ghost', { g: btoa(Array.from(u, x => String.fromCharCode(x)).join('')) }); if (!r.last) this.chase(true); } catch (err) { console.warn('ghost of the challenge', err); }
      this.pop = { t: T2(r.l.ms), sub: this.words(r), tone: r.fastest && !r.first ? 'good' : '', big: r.last }; this.save(); if (r.last) { this.phase = 'after'; this.t = 0; }
    }
    return false;
  }
  words(r) { // the line under the lap time (36 letters fit)
    const c = this.c, d = (ms) => sgn(ms / 1000, Math.abs(ms) < 10 ? 3 : 2); if (r.l.cut) return '5 seconds added for the grass'; if (c.rule === 'all' && c.n > 1) return r.cum ? `${r.last ? 'Total' : `After ${r.n} of ${c.n}`} ${r.cum.gap ? d(r.cum.gap) + ' to' : 'equal with'} ${r.cum.name}` : r.last ? `Total ${T2(c.sum(c.cur))}` : `Lap ${r.n} of ${c.n}`;
    if (r.first) return 'The time to beat'; const by = r.bestBy === c.cur.name; if (r.fastest) return by ? `Faster by ${d(-r.toBest).slice(1)}` : `Fastest so far, by ${d(-r.toBest).slice(1)}`; return r.toBest === 0 ? (by ? 'Exactly the same again' : `Exactly as fast as ${r.bestBy}`) : `${d(r.toBest)} to ${by ? 'your best' : r.bestBy}`;
  }
  toNext(done = true) { const g = this.g; g.game.paused = false; this.scene(() => { const c = this.c; if (done) { this.last = c.cur; c.done(); } else { c.cur.laps = []; c.cur.state = 'wait'; } this.chase(false); g.parked(); this.next(); }); }
  // true = the pause button, "Restart" and "To the pits" belong to the challenge
  pause(why = '') { if (!this.c || !this.phase || this.free) return false; if (this.phase === 'count') this.toNext(false); else if (this.phase === 'run' && !this.g.ui.page) { const g = this.g; g.game.paused = true; if (g.game.spoil) g.game.spoil('paused'); g.input.rumble.stop(); this.why = why === 'pits' || why === 'restart' ? '' : why; g.ui.i['party-pause'] = 0; g.ui.open('party-pause', false); } return true; }
  resume() { this.g.hooks.resume(); }
  helpItem() { const x = this.g.extras, H = x && x.help; return H ? [H.item()] : []; }                                    // driving help of the driver whose turn it is
  pauseItems() { const c = this.c, ui = this.g.ui, n = c.cur ? c.cur.name : '', k = c.cur ? c.cur.laps.length : 0; return [{ t: 'Continue', d: '', on: () => this.resume() }, ...(this.g.pauseItems || []).filter(q => q.fingers && q.when()), { t: 'Start this run again', d: k ? `Deletes the ${k === 1 ? 'lap' : 'laps'} of this run.` : '', on: () => { ui.close(); this.toNext(false); } }, { t: 'Next driver', d: k ? `${n} keeps the ${k === 1 ? 'lap' : 'laps'} driven so far.` : `${n} has no lap yet.`, on: () => { ui.close(); this.toNext(true); } }, { t: 'End the challenge', d: 'Shows the result so far.', on: () => { ui.close(); this.stop(); } }, ...this.helpItem(), { t: 'Settings', d: '', on: () => ui.open('settings') }, { t: 'Controls', d: '', on: () => ui.open('controls') }]; }
  stop() { const g = this.g; g.game.paused = false; this.scene(() => { const c = this.c; this.chase(false); while (!c.over) c.done(); g.parked(); if (c.d.some(d => d.laps.length)) this.finish(); else this.leave(); }); }

  // ---------------------------------------------------------------- the result: the winner's kart behind it
  finish() { const g = this.g, w = this.c.winners(); this.phase = 'end'; this.t = 0; this.last = null; if (w.length) { g.board.setPlayer(w[0]); if (this.garage) this.garage.driver(w[0]); } this.save(); g.ui.i['party-end'] = 0; g.ui.open('party-end', false); g.hooks.beep('best'); }
  endTitle() { const w = this.c.winners(); return w.length ? esc(joinNames(w)) + (w.length > 1 ? ' win' : ' wins') : 'No laps'; }
  endHead() { const c = this.c, f = c.fastest(), all = c.rule === 'all' && c.n > 1; return `<div class="p2">${c.n === 1 ? 'One lap each' : all ? `${c.n} laps together. Fastest lap: ${f ? `${esc(f.d.name)}, ${T3(f.l.ms)}` : '–'}` : `The fastest of ${c.n} laps`}</div>${this.rank(c, true)}`; }
  endItems() { const c = this.c; return [{ t: 'Again', d: `${c.d[0].name} drives first.`, on: () => this.begin2(false) }, { t: 'Again in reverse order', d: `${c.d[c.d.length - 1].name} drives first.`, on: () => this.begin2(true) }, ...(this.film() ? [{ t: 'Watch the fastest lap', d: `${this.lap.name}, from the TV cameras.`, on: () => this.film().lap(this.lap) }] : []), { t: 'Change drivers or laps', d: '', on: () => { this.leave(true); this.setup(); } }, { t: 'To the pits', d: '', on: () => this.leave() }]; }
  film() { const x = this.g.extras; return this.lap && x && x.replay || null; }                                            // replays, if that part is switched on
  begin2(rev) { const c = this.c.again(rev); this.lap = null; this.begin(c); }
  leave(stay) { const g = this.g, k = this.keep; this.phase = ''; this.want = null; this.chase(false); this.c = null; this.lap = null; g.game.laps = []; g.game.last = null; if (k) { g.cfg.show.ghost = k.ghost; if (k.player) g.board.setPlayer(k.player); this.keep = null; } if (g.hooks.named) g.hooks.named(); if (this.garage) this.garage.driver(g.board.player()); this.save(); g.hooks.save(); if (!stay) g.ui.open('pit'); }
  // the table: place, name, time, gap. big = result page
  rank(c, big) {
    const all = c.rule === 'all' && c.n > 1, t = c.table(), cell = (r) => r.v === null ? (r.d.state === 'done' ? 'no lap' : '') : T3(r.v) + (r.laps.some(l => l.cut && (all || l.ms === r.v)) ? '<sup>+5</sup>' : ''), gap = (r) => r.place === null || r.place === 1 && !r.tie ? '' : r.gap === 0 ? 'equal' : r.gap === null ? `${r.miss} ${r.miss === 1 ? 'lap' : 'laps'} less` : '+' + T3(r.gap);
    return `<table class="lb pt${big ? ' pbig' : ''}${big && t.length > 5 ? ' pmany' : ''}">${t.map(r => `<tr class="${r.d === this.last || big && r.place === 1 ? 'b' : ''}${r.v === null ? ' w' : ''}"><td>${r.place ?? ''}</td><td>${esc(r.name)}${r.laps.some(l => l.help) ? '<small>with help</small>' : ''}</td><td>${cell(r)}</td><td>${gap(r)}</td></tr>`).join('')}</table>`;
  }

  // the same limit as the one for a clean lap; when the lap was already spoilt by a hit, the game stops counting and this goes on
  lawn(dt) { const q = this.g.game.clean || {}, k = this.g.game.k; if (/grass/.test(q.why || '')) return true; if (q.why && k.lawn > .9) this.grass += dt; else if (!q.why) this.grass = q.lawn || 0; return this.grass > .3; }
  stands() { const c = this.c, r = c.table().find(q => q.d === c.cur), left = c.d.length - c.i - 1; return c.i && r && r.place ? `${c.cur.name}, ${ord(r.place)}${left ? ' so far' : ''}` : c.cur.name; }

  // ---------------------------------------------------------------- every picture (also while a page is open)
  tick(dt) {
    const g = this.g, ui = g.ui, i = g.input, page = ui.page; if (this.want) this.dark(); if (!this.c && page !== 'party') { if (this.over) this.view(dt, page); return; } this.t += dt; if (this.phase === 'end') { if (this.t > .7 && !this.cheered) { this.cheered = true; g.game.dr.cheer('both', 'tap'); } } else this.cheered = false;
    if (page === 'party' || page === 'party-next') { const th = i.device === 'pad' ? i.thr : 0; if (th < .15) { if (page === 'party' || this.t > .25) this.arm = 1; } else if (th > .5 && this.arm) { this.arm = 0; if (page === 'party-next') this.drive(); else if (this.left && ui.sel === 0) { g.hooks.beep('select'); this.resumeLast(); } else if (this.ready()) { g.hooks.beep('select'); this.begin(); } return; } }
    this.view(dt, page);
    if (page === 'party') {
      const q = ui.its && ui.its[ui.sel], go = ui.pg.querySelector('.go'), n = ui.its ? ui.its.length : 0, w = q && q.who !== undefined ? this.o.who[q.who] : null; if (go) { go.style.visibility = ui.fam === 'key' && ui.sel > (this.left ? 1 : 0) ? 'hidden' : ''; go.onclick ||= () => { if (this.left && ui.sel === 0) this.resumeLast(); else if (this.ready()) this.begin(); }; if (this.old !== (!!this.left && ui.sel === 0)) { ui.draw(); return; } } this.high(Math.min(56, Math.floor(724 / Math.max(1, n))));
      if (this.garage) this.garage.driver(w ? w.name : g.board.player()); if (w && i.edge.includes('X')) { this.o.who.splice(q.who, 1); this.save(); ui.draw(); g.hooks.beep('back'); } else if (w && i.edge.includes('Y') && this.garage) { this.garage.luck(); g.hooks.beep('select'); }
    } else if (page) this.high(page === 'party-end' && this.c && this.c.d.length > 5 ? 48 : 56); if (page === 'party-next') { const go = ui.pg.querySelector('.go'); if (go) go.onclick ||= () => this.drive(); }
    if (page) { if (this.el && this.key) { this.key = ''; this.el.classList.remove('on'); this.big.textContent = ''; } return; }
    if (this.phase === 'count') { const n = 3 - Math.floor(this.t / .8); if (n !== this.n) { this.n = n; if (n > 0) g.hooks.beep('count'); else { g.hooks.beep('go'); g.game.paused = false; this.phase = 'run'; } } }
    if ((this.phase === 'run' || this.phase === 'after') && !g.game.paused) { g.game.slowT = 0; if (this.phase === 'run' && g.game.lapN >= 0 && !this.cut && this.lawn(dt)) { this.cut = true; this.toast = 'Across the grass: 5 seconds added'; } if (this.phase === 'after' && this.t > END) this.toNext(); } else if (this.phase === 'after') this.t -= dt;
    if (this.toast) { g.hud.news(this.toast, 2600); this.toast = ''; } if (this.pop) { const p = this.pop; this.pop = null; if (p.big) { g.hud.untoast(); g.hud.lap(p.t, p.sub, p.tone, 4.2, true); } else g.hud.news(g.cfg.show.time ? p.sub : `${p.t} &nbsp; ${p.sub}`, 4200, p.tone === 'good'); }
    this.draw();
  }
  high(h) { if (h !== this.lh) { this.lh = h; this.g.ui.pg.style.setProperty('--ph', h); } }                    // height of the lines
  // the pages in the pits have one quiet camera on the kart instead of the changing ones
  view(dt, page) {
    const g = this.g, on = page === 'party' || page === 'party-next' || page === 'party-end' || ((page === 'name' || page === 'help') && this.over); if (!on || !g.cams) { if (this.over) { if (g.cams.over === this.over) g.cams.over = null; this.over = null; } return; }
    this.vt = (this.over ? this.vt : 0) + dt; const e = page === 'party-end', u = this.vt; g.cams.over = this.over = around(g.game.st, { a: (e ? -.42 : -.66) + .13 * Math.sin(u * .17), e: (e ? .10 : .19) + .02 * Math.sin(u * .11), d: e ? 3.6 : 3.8, t: [.10, 0, e ? .56 : .50], f: 33, pan: e ? .165 : .175 });
  }
  draw() { // small lines at the top right while driving, the big 3 2 1
    const g = this.g, c = this.c; if (!this.el) { this.el = document.createElement('div'); this.el.className = 'pinf'; this.big = document.createElement('div'); this.big.className = 'pcount'; g.hud.root.append(this.el, this.big); } const on = c && c.cur && (this.phase === 'run' || this.phase === 'count' || this.phase === 'after') && !g.hidden; let a = '', b = '';
    if (on) { const all = c.rule === 'all' && c.n > 1, f = all ? null : c.fastest(), t = all ? c.table()[0] : null; a = this.phase === 'after' ? 'Finished' : g.game.lapN < 0 && c.warm ? 'Warm-up lap' : `Lap ${Math.min(c.n, c.lapNo)} of ${c.n}`; b = this.phase === 'after' ? this.stands() : f ? `${T2(f.l.ms)} to beat, ${f.d === c.cur ? 'your own' : f.d.name}` : t && t.v !== null && t.d !== c.cur && !t.miss ? `${T2(t.v)} to beat, ${t.name}` : c.cur.name; }
    const k = a + '|' + b + '|' + (this.phase === 'count' ? this.n : ''); if (k !== this.key) { this.key = k; if (a) this.el.innerHTML = `<b>${esc(a)}</b><span>${esc(b)}</span>`; this.el.classList.toggle('on', !!a); this.big.textContent = this.phase === 'count' && this.n > 0 && this.n < 4 ? String(this.n) : ''; }
  }
}
let styled = false; export function style() {
  if (styled || typeof document === 'undefined') return; styled = true; const s = document.createElement('style'), k = (n) => `calc(var(--k)*${n}px)`;
  s.textContent = `.party .scrim.pit{background:${EDGE},radial-gradient(ellipse 46% 66% at 100% 12%,rgba(10,12,14,.72) 0,rgba(10,12,14,.55) 35%,rgba(10,12,14,.22) 70%,rgba(10,12,14,0) 100%)}.party .lc{width:${k(720)}}.party .mn{width:${k(620)};margin-top:${k(26)}}.party .go{left:63%;bottom:${k(34)};font-size:${k(38)};padding:${k(11)} ${k(26)}}@media (max-width:760px){.phone .party .go{left:auto;font-size:${k(33)};padding:0 16px}}.party .mn.tight .mi{height:calc(var(--k)*var(--ph,56)*1px);font-size:calc(var(--k)*var(--ph,56)*.643px)}.party .mn.tight .mi .v{font-size:calc(var(--k)*var(--ph,56)*.55px)}.pend .hh{white-space:nowrap}.party .ds{width:${k(620)};min-height:${k(44)};text-shadow:0 1px 8px rgba(0,0,0,.8)}.pbn{line-height:1;white-space:nowrap}.p1{font-size:${k(34)};font-weight:600;letter-spacing:0;color:var(--soft);margin-bottom:${k(16)}}.p2{font-size:${k(30)};font-weight:500;letter-spacing:0;line-height:1.3;color:var(--soft);margin:${k(18)} 0 ${k(20)}}.pn{display:inline-block;width:1.5em;font-family:InterT,InterX;color:#9ccbff;font-weight:800}.pn.off{color:rgba(255,255,255,.4)}.mi.s .pn{color:#fff}.pff{color:rgba(255,255,255,.5)}.mi.s .pff{color:rgba(255,255,255,.8)}
.pt td:nth-child(2){white-space:nowrap}.pt td:nth-child(3),.pt td:nth-child(4){text-align:right;font-family:InterT,InterX;font-weight:800;padding-left:${k(20)};white-space:nowrap}.pt td:nth-child(4){font-weight:600;color:var(--soft);font-size:.86em}.pt tr.w td{color:rgba(255,255,255,.5)}.pt tr.b td{color:#9ccbff}.pt small{font-size:.62em;font-weight:500;color:var(--soft);margin-left:.6em}.pt sup{font-size:.58em;color:var(--amber);margin-left:.2em;line-height:0}.pt.pbig{font-size:${k(38)};letter-spacing:0;width:${k(690)};text-shadow:0 1px 8px rgba(0,0,0,.8)}.pt.pbig td{padding-top:${k(9)};padding-bottom:${k(9)}}.pt.pbig.pmany{font-size:${k(32)}}.pt.pbig.pmany td{padding-top:${k(4)};padding-bottom:${k(4)}}
.p3{font-size:${k(38)};font-weight:600;letter-spacing:0;line-height:1.25;margin-top:${k(14)};white-space:nowrap;text-shadow:0 2px 14px rgba(0,0,0,.8)}.p3 b{font-family:InterT,InterX;font-weight:800;color:#9ccbff}
.pinf{position:absolute;right:${k(50)};top:${k(46)};text-align:right;opacity:0;transition:opacity .25s;text-shadow:0 1px 12px rgba(8,10,12,.75);line-height:1.22}.tch .pinf{right:var(--tkr,14px);top:var(--tkb,64px)}.tch .pinf span{font-size:max(13px,${k(27)})}.pinf.on{opacity:1}.pinf b{display:block;font-size:${k(40)};font-weight:800}.pinf span{font-size:${k(27)};font-weight:600;color:rgba(255,255,255,.88)}.pcount{position:absolute;left:0;right:0;top:${k(84)};text-align:center;font:800 ${k(240)}/1 InterT,InterX,sans-serif;text-shadow:0 4px 40px rgba(8,10,12,.7)}`; document.head.append(s);
}
