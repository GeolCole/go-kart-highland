// Automatic picture quality. Twice a second it gets the number of pictures per second and where the driver is, and decides about the level and the size of the picture. Only the decisions, runs in node for the tests (test/tune.test.mjs).
// Everywhere: when the pictures come slowly, a much smaller picture for two seconds shows whether the graphics card is the reason. A television with 50 pictures a second, a laptop that saves its battery or a phone in low power mode gains nothing from a worse picture: then everything stays as it is.
// Phones have levels of their own. The level changes only in the pits, on the way only the size of the picture. A quarter of the time stays free, because phones get slower when they are warm: a larger picture for two seconds, in the pits and while the game drives the kart out, shows whether there is room. The result is kept on the device.
// The way up again: as many steps in one stay in the pits as pass their test. A bad evening (low power mode, a hot phone) says nothing about the next day: with the next start the phone begins at once with the best level it has run well before (at first: the one it is believed to manage).
// If that fails, the next try of that kind waits ten hours, then twice as long each time, two weeks at most.
// On the track a smaller picture stays only if it brings at least 7 pictures in 100 more, measured small, old, small again (some places cost more than others, one comparison alone means little). If it does not, the reason lies elsewhere and the picture is left alone for a minute, then two, then four.
export const PHONE_LEVELS = ['phoneLow', 'phoneMed', 'phone'], SIZES = [1, .87, .76, .66], RULES = 3;
const NAMES = { phoneLow: 'Low', phoneMed: 'Medium', phone: 'High', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' }, LAST = SIZES.length - 1, MORE = 1.15, MUCH = 1.34, FULL = .955, GAIN = 1.07, WAIT = (n) => n < 1 ? 0 : Math.min(14, .4 * 2 ** (n - 1)) /* days */;
export const levelName = (n) => NAMES[n] || n;
// what a person can choose -> level of the graphics. A phone never gets a level of the computers, also not from an old setting
export const levelOf = (choice, phone) => !phone ? choice : choice === 'low' ? 'phoneLow' : choice === 'medium' ? 'phoneMed' : 'phone';
// first guess for a phone that was never here: 0 low, 1 medium, 2 high. An iPhone does not tell its model, only the size of its screen
export function guessPhone({ gpu = '', w = 0, h = 0, dpr = 3, ios = false, memory = 0 }) {
  const H = Math.max(w, h); let g = 1, m;
  if (ios) g = H === 736 ? 0 : H >= 844 && H !== 896 && dpr >= 3 ? 2 : 1;
  else if ((m = /adreno[^0-9]*(\d{3})/i.exec(gpu))) g = +m[1] >= 730 ? 2 : +m[1] >= 640 ? 1 : 0;
  else if (/immortalis|xclipse/i.test(gpu)) g = 2;
  else if ((m = /mali-g(\d+)/i.exec(gpu))) g = +m[1] >= 710 ? 2 : +m[1] >= 600 || +m[1] >= 76 && +m[1] < 100 ? 1 : 0;
  if (memory && memory <= 3) g = 0; else if (memory && memory <= 4) g = Math.min(g, 1);
  return g;
}
// what the browser says about the graphics card -> { name, own }: a name a person knows (Firefox tells only one of a kind: "or similar"). own = false: graphics built into the processor, a laptop may have a stronger card beside it that Windows does not give to the browser by itself
export function cardName(gpu = '') {
  const like = /,? or similar$/i; let s = String(gpu).replace(like, ''), m = /^ANGLE \((.*)\)$/.exec(s.trim()); if (m) { const a = m[1].split(', '); s = a.length > 1 ? a[1] : a[0]; }
  s = s.replace(/^ANGLE Metal Renderer: /i, '').replace(/\((?:R|TM|C)\)/gi, '').replace(/\(0x[0-9a-f]+\)/gi, '').replace(/\s*(?:Direct3D|D3D|OpenGL|Vulkan)[\d ].*$/i, '').replace(/\/(?:PCIe|SSE2).*$/i, '').replace(/^(?:Mesa\s+)/i, '').replace(/\s+/g, ' ').trim();
  // built in: Intel except its Arc cards (A380, B580; Arc 140V and B390 sit in the processor), Radeon Graphics, Vega 8 Graphics, R7 Graphics, 780M. Radeon RX 6700M, RX Vega 56 and R7 M370 are cards of their own
  const own = !/intel|\buhd\b|iris|\bradeon™? (?:(?:rx )?vega (?:\d+ )?|r\d )?graphics|vega \d+ graphics|\bradeon™? (?:6[1-8]|7[4-8]|8[4-9])0m\b|swiftshader|llvmpipe|basic render|software/i.test(s) || /\barc\b.*\b(?:a\d{3}|b[5-7]\d\d|pro)/i.test(s); return { name: s.slice(0, 48) + (s && like.test(gpu) ? ' or similar' : ''), own };
}
export class Tune {
  // o.phone; o.level() and o.set(name): the level of the graphics; o.size(): the size has changed; o.key: this device; o.mem: what was kept last time; o.save(mem); o.guess: first level of a phone; o.tired(): even the smallest picture is slow
  constructor(o) {
    this.o = o; this.phone = !!o.phone; this.rs = 1; this.cap = 60; this.trial = null; this.slow = 0; this.calm = 0; this.warm = 0; this.t = 0; this.long = 0;
    this.every = 1; this.hz = 60; this.far = 0; this.iv = new Float64Array(48); this.ii = 0; this.lt = 0; this.bn = 0; this.room = {}; this.upped = false; this.tUp = -1e9; this.blind = this.deep = false; this.again = false; this.good = 0; this.tNo = 0; this.nNo = 0; this.at = ''; this.log = null; this.load();
  }
  load() {
    const m = this.o.mem, k = `${this.o.key || ''}|${RULES}`, day = this.o.day || 0, fit = this.phone && m && m.k === k && !!PHONE_LEVELS[m.lv] && SIZES.includes(m.rs); this.fresh = !fit;
    // f: how often in a row more was tried and did not last, d: day of the last time. b: best level so far
    const g = this.o.guess ?? 1; this.m = fit ? { k, lv: m.lv, rs: m.rs, f: m.f | 0, ok: !!m.ok, d: m.d || 0, b: PHONE_LEVELS[m.b] ? m.b : g } : { k, lv: this.phone ? g : 0, rs: 1, f: 0, ok: false, d: day, b: g };
    const q = this.m; if (fit && (q.b > q.lv || q.b === q.lv && q.rs < 1) && (!q.f || this.ago(q.d) >= WAIT(q.f))) { q.lv = q.b; q.rs = 1; q.ok = false; this.fresh = this.again = true; } if (this.phone) { this.rs = q.rs; this.known(); }
  }
  ago(d) { return Math.abs((this.o.day || 0) - d); }
  known() { this.room = this.m.ok ? { pit: true, out: true } : {}; }
  start() { return PHONE_LEVELS[this.m.lv]; }                                      // the level with which a phone begins
  // somebody chose something in the settings: begin again. auto: the choice is "Automatic"
  reset(auto = true) { this.cap = 60; this.trial = null; this.deep = false; this.calm0(0); this.rs = this.phone && auto ? this.m.rs : 1; if (this.phone) this.known(); }
  calm0(w) { this.slow = this.calm = 0; this.warm = w; }
  // one call per picture of the screen; false = leave this one out. A phone with 120 pictures a second that cannot keep them all shows every second one, evenly
  beat(t) { if (!this.phone) return true; const d = t - this.lt; this.lt = t; if (d > 2 && d < 60) { this.iv[this.ii++ % 48] = d; if (this.ii % 48 === 0) this.hz = 1000 / Float64Array.from(this.iv).sort()[10]; } return this.every < 2 || ++this.bn % this.every === 0; }
  time(dt) { this.warm += dt; this.t += dt; }
  size(rs) { this.rs = rs; this.o.size(); }
  to(lv, rs = 1) { this.rs = rs; this.o.set(PHONE_LEVELS[lv]); this.o.size(); }
  keep() { const m = this.m; m.lv = Math.max(0, PHONE_LEVELS.indexOf(this.o.level())); m.rs = this.rs; m.ok = !!(this.room.pit && this.room.out && this.cap > 50); if (this.o.save) this.o.save({ ...m }); }
  // fps: mean of the last half second. at: pit, out (the way out of the pits, the game drives), drive, wait (something is being loaded or the screen is dark), or '' (other pages: no measuring)
  tick(fps, at) { if (at === 'pit' && this.at === 'drive' && this.t - this.tUp > 60) this.upped = false; if (at && at !== 'wait') this.at = at; if (!this.phone) this.big(fps, at === 'out' ? 'drive' : at === 'wait' ? '' : at); else if (at === 'wait') this.rest(); else this.small(fps, at); }
  // what is measured meanwhile says nothing about the graphics: a running test goes on afterwards and counts anew
  rest() { this.far = 0; if (this.trial) { this.trial.a = []; this.warm = Math.min(this.warm, -.5); } else this.calm0(Math.min(this.warm, 2.5)); }
  // ---------------------------------------------------------------- computers
  // A screen that waits for the next beat shows 60, 30 or 20 pictures a second and nothing between: 25 ms and 18 ms look the same, and a smaller picture seems to bring nothing. Then, in the pits, the level Low for a moment, smaller too.
  // Faster: one level down, and on from there. Not faster: the reason lies elsewhere (the energy saver of the browser allows 30 at most), all as before, and no such look again
  big(fps, at) {
    const lv = this.o.level(), pit = at === 'pit' && lv !== 'low', q = this.trial, down = (l) => l === 'high' || l === 'ultra' ? 'medium' : 'low';
    if (q) {
      if (at === q.at) { if (this.warm < 0) return; q.f += fps; if (++q.n < 3) return; } const same = at === q.at, more = same && q.f / q.n >= q.f0 * 1.07; this.trial = null; this.rs = q.rs; this.slow = 0; this.warm = 1;
      if (q.lv) { this.o.set(more ? down(q.lv) : q.lv); if (more) this.warm = 0; else if (same) { this.deep = true; this.cap = Math.min(60, q.f0); } } else if (more) { this.warm = 0; if (pit) this.o.set(down(lv)); else this.rs = Math.max(.6, this.rs * .86); }
      else if (same) { if (pit && !this.deep && q.f0 < 50) { this.trial = { at, rs: q.rs, f0: q.f0, f: 0, n: 0, lv }; this.rs = .6; this.warm = -1.5; this.o.set('low'); } else this.cap = Math.min(60, q.f0); } this.o.size(); return;
    }
    if (this.warm < 3 || !at) return; this.cap = Math.max(this.cap, Math.min(60, fps)); this.slow = fps < this.cap * (at === 'pit' ? .95 : .885) ? this.slow + 1 : 0; if (this.slow > 9 && this.o.tired) this.o.tired(); if (this.slow < 5 || !pit && this.rs <= .62) return;
    this.slow = 0; this.trial = { at, rs: this.rs, f0: fps, f: 0, n: 0 }; this.rs = Math.min(this.rs * .7, .6); this.warm = -1; this.o.size();
  }
  // ---------------------------------------------------------------- phones
  small(fps, at) {
    const lv = PHONE_LEVELS.indexOf(this.o.level()), q = this.trial; if (lv < 0) return;
    if (this.every < 2 && this.hz > 100 && at) { this.far = fps < this.hz * .93 ? this.far + 1 : 0; if (this.far > 3) { this.every = Math.floor(this.hz / 60 + .1); this.far = 0; if (!q) this.calm0(Math.min(this.warm, 2)); return; } }
    if (q) return this.result(q, fps, at, lv); if (!at) return;
    const n = SIZES.indexOf(this.rs), pit = at === 'pit', free = this.free(at);
    if (pit && lv > 0 && n > 1 && this.warm > 1) { this.room = {}; this.calm0(0); this.to(lv - 1); this.keep(); return; }      // it had to become small on the track: from now on the lower level, that looks better
    if (this.warm < (this.first ? 3 : 2)) return; this.first = true; this.cap = Math.max(this.cap, Math.min(60, fps)); this.slow = fps < this.cap * (at === 'drive' ? .9 : FULL) ? this.slow + 1 : 0; this.calm = fps >= this.cap * FULL ? this.calm + 1 : 0;
    this.long = fps < this.cap * .8 && !pit && n === LAST ? this.long + 1 : 0; if (this.long === 10 && this.o.tired) this.o.tired();
    if (at === 'drive') this.well(fps, lv); if (this.slow >= (fps < this.cap * .75 ? 3 : 5)) { if (free ? n < LAST || lv > 0 : n < LAST && this.t >= this.tNo) this.test(free ? 'less' : 'step', at, fps, free ? this.rs * .7 : SIZES[n + 1]); return; }
    if (this.calm < 4 || at === 'drive') return; if (!this.room[at]) return this.test('more', at, fps, this.rs * MORE);
    if (pit && !this.upped && (this.m.f < 2 || this.ago(this.m.d) >= WAIT(this.m.f - 1)) && this.cap > 50 && (n > 0 || lv < (this.o.top ?? 2))) { this.upped = true; this.test('much', at, fps, this.rs * MUCH); }
  }
  // the level may go down in the pits. On its very first way out too: the game drives there, and a slow phone must not begin like that
  free(at) { return at === 'pit' || at === 'out' && this.fresh; }
  // A slow moment that goes by itself (something is still being loaded) must not cost a level: after less the old size once more, and more has to fail twice.
  // less = much smaller picture for a moment, back = the old size again, step = one size smaller for a moment, same = the old size again, sure = the smaller one once more, to stay, more = larger picture for a moment, much = as much work as one step up, level = one level lower to stay
  test(k, at, f0, rs, lv = -1, o = {}) { this.trial = { k, at, f0, rs: this.rs, a: [], ...o }; this.calm0(-1); if (lv >= 0) this.to(lv, rs); else this.size(rs); }
  result(q, fps, at, lv) {
    const stay = q.k === 'level', road = q.k === 'step' || q.k === 'same' || q.k === 'sure'; if (at !== q.at && !(road && at && at !== 'pit')) { this.trial = null; this.calm0(0); if (q.k === 'much') this.upped = false; if (!stay) this.size(q.rs); return; }      // driven off or a page opened in the middle of a test
    // one half second that is stuck does not count: best of three, for the larger pictures best of five
    if (this.warm < 0) return; const a = q.a, w = q.k === 'more' || q.k === 'much' ? 3 : 2; a.push(fps); const good = a.filter(x => x >= this.cap * FULL).length, full = good >= w; if (!full && a.length - good < w || (q.k === 'less' || stay || road) && a.length < 3) return; const f = a.sort((x, y) => x - y)[a.length >> 1], n = SIZES.indexOf(q.rs); this.trial = null; this.calm0(1); this.rs = stay ? this.rs : q.rs;
    if (q.k === 'back') { if (full) this.size(q.rs); else if (q.less < f * GAIN) { if (lv > 0 && !this.blind && this.free(at) && Math.abs(q.f0 - 30) > 1.5) { this.blind = true; this.test('level', at, Math.max(q.f0, f), 1, lv - 1); } else { this.cap = Math.min(60, q.f0); this.size(q.rs); } } else { this.fell(); this.lower(lv, n, this.free(at) ? q.full ? lv - 1 : 0 : -1); } return; }
    if (q.k === 'more') { if (full) { this.room[at] = true; this.once = false; this.size(q.rs); this.keep(); } else if (!this.once) { this.once = true; this.size(q.rs); } else { this.once = false; this.fell(); this.lower(lv, n, this.free(at) && n > 0 ? lv - 1 : -1); } return; }
    if (q.k === 'much') { if (full) { this.tUp = this.t; this.upped = false; this.calm0(0); if (n > 0) { this.room = { pit: true }; this.size(SIZES[n - 1]); } else { this.room = {}; this.to(lv + 1); } } else this.size(q.rs); this.keep(); return; }      // the next size up is just the work that has been tested
    if (q.k === 'step') { this.size(q.rs); if (f > q.f0 * GAIN) this.test('same', at, q.f0, q.rs, -1, { less: f }); else this.no(q.f0); return; }
    if (q.k === 'same') { if (!full && q.less > f * GAIN) this.test('sure', at, f, SIZES[n + 1]); else this.no(f); return; }
    if (q.k === 'sure') { if (f > q.f0 * GAIN) { this.room = {}; this.size(SIZES[n + 1]); this.fell(); } else { this.size(q.rs); this.no(q.f0); } return; }
    const gain = f > q.f0 * GAIN; if (stay) { if (gain) { this.room = {}; this.fell(); } else { this.cap = Math.min(60, q.f0); if (q.k === 'level') this.to(lv + 1, q.rs); else this.size(q.rs); } return; }
    this.size(q.rs); this.test('back', at, q.f0, q.rs, -1, { full, less: gain ? f : 0 });
  }
  // a smaller picture brings nothing: leave the picture alone for a while
  no(f) { this.cap = Math.min(60, f); this.tNo = this.t + Math.min(480, 60 * 2 ** this.nNo++); }
  // 45 seconds of smooth driving in the full size: this level is proven
  well(fps, lv) { this.good = this.rs === 1 && this.cap > 50 && fps >= this.cap * .9 ? this.good + 1 : 0; if (this.good !== 90) return; const m = this.m; this.again = false; if (lv >= m.b || this.tUp > 0) { m.f = 0; m.b = Math.max(m.b, lv); } this.keep(); }
  // to a lower level (to >= 0) or to the next smaller size
  lower(lv, n, to) { this.room = {}; this.calm0(0); if (lv > 0 && to >= 0) this.to(to); else this.size(SIZES[Math.min(n + 1, LAST)]); this.keep(); }
  // a step up that had to be taken back within three minutes counts as failed: after the second time the next try waits ten hours, then twice as long each time. A phone that gets slow later is only warm
  fell() { if (this.again || this.t - this.tUp < 180) { this.m.f++; this.m.d = this.o.day || 0; this.tUp = -1e9; this.again = false; } this.keep(); }
}
