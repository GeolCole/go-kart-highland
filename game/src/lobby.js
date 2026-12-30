// Racing against people: the lobby as the player sees it. Network and rules are net.js (server web/src/lobby.js); driving, places and pictures are racing.js, as against computer drivers.
// Everybody in the lobby may drive hot laps while he waits. The first "ready" starts two minutes, all ready = ten seconds. Then one qualifying lap for all at the same time, the grid, the race.
import { Net, newCode, cleanCode, SERVER } from './net.js'; import { ABC } from './netfmt.js';
import { LEVELS, RUN } from './racing.js';
import { sgn } from './hud.js';
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'), OWN_ = ['lobby', 'you', 'netrace'], LINK = () => typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('room'), mmss = (t) => { const q = Math.max(0, Math.ceil(t)); return `${Math.floor(q / 60)}:${String(q % 60).padStart(2, '0')}`; }, clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const WHY = { offline: 'No connection to the lobby. Is this device online?', full: 'Twelve drivers are here already. Open a private room, or try again later.', version: 'There is a newer version of the game. Load the page again.', twice: 'The lobby is open in another window of this browser.', left: 'You have left the lobby.', blocked: 'This network does not let races through. Try another one, for example your phone.' };

export class Lobby {
  // A: game, input, cfg, hud, ui, board, racing, look(), beep(k), fade(f), fresh(), hot() = out on the track for a time trial, parked(), lineOf()
  constructor(A, o = {}) { this.A = A; this.o = o; this.net = null; this.st = 'off'; this.code = ''; this.msg = ''; this.want = null; this.seen = null; this.tp = 0; this.tt = 0; this.ts = 0; this.trg = 0; this.tk = this.tw = 0; this.told = this.was = ''; this.line = null; this.nth = 0; this.redo = 0; if (A.ui && A.ui.addPage) for (const [k, P] of [['you', this.youPage()], ['netrace', this.setupPage()]]) A.ui.addPage(k, P); }
  get on() { return this.st === 'on'; } get l() { return this.on && this.net ? this.net.lobby() : null; } get me() { const l = this.l; return l && l.people.find(p => p.me) || null; }
  make() {
    const A = this.A, control = () => ({ input: A.input, drive: (k) => A.racing.drive(k) }), aid = { help: () => A.helped()[0], walls: () => A.helped()[1], day: () => A.cfg.race.run !== 'quick', yard: () => { const y = A.game.yard; y.still = []; return y; } }, n = this.net = this.o.fake ? Net.fake(this.o.fake, { eager: 1, quick: this.o.quick ? 1 : 0, control, ...aid }) : new Net({ control, ...aid, ...(this.o.url ? { url: this.o.url } : {}) });
    n.on('lobby', () => this.draw()); n.on('phase', (e) => this.phase(e)); n.on('result', (rows) => { if (n.race !== A.racing.race) return; A.racing.official = rows; if (A.ui.page === 'result') A.ui.draw(); }); n.on('grid', (e) => { if (e.race && A.racing.net) A.racing.gridOnline(e.race, e.order, e.rows); });
    n.on('lost', ({ why, again }) => { if (again) { this.lostT = 1; A.hud.stay('Connection lost. Trying again.'); return this.draw(); } this.lostT = 0; this.st = 'off'; this.msg = WHY[why] || WHY.offline; A.hud.stay(''); this.draw(); }); n.on('back', () => { this.lostT = 0; A.hud.stay(''); this.draw(); });
    n.on('people', ({ k, name }) => { const t = { came: 'is here', left: 'has left', away: 'has lost the connection', again: 'is back' }[k]; if (t && name) this.say(`${name} ${t}.`); }); n.on('out', () => { if (A.racing.net) this.outs = 1; });
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (this.st !== 'off') n.away(document.hidden); });
  }
  // ---------------------------------------------------------------- in and out
  open(code = this.code, link) { if (link) this.typed = 2; this.A.ui.open('lobby'); if (this.st === 'off') this.join(code); }
  async join(code = '') {
    const A = this.A; if (!this.net) this.make(); this.st = 'wait'; this.msg = 'Connecting'; this.draw(); const r = await this.net.join({ name: A.board.player() || 'Driver', look: A.look(), room: code }); if (this.st !== 'wait') return;
    if (r.ok) { this.st = 'on'; this.code = cleanCode(code); this.msg = ''; this.told = this.was = this.mark(); this.since = Date.now(); this.keep(true); A.beep('select'); } else { this.st = 'off'; this.msg = WHY[r.why] || WHY.offline; } this.draw();
  }
  // The page starts again (loaded again, the graphics were lost, the phone had thrown it away): it goes back into the same room by itself, in a race to the own kart if that is still kept (15 s), with the ready mark. Not after "Leave", not later than
  // ten minutes, not when the page was opened with another link, and at most three times in a row
  keep(on) { this.kept = on; const l = on && this.me; this.rdy = !!(l && l.ready); try { if (on) sessionStorage.setItem('kaRoom', JSON.stringify([this.code, Date.now(), this.nth, this.rdy || this.redo ? 1 : 0, LINK()])); else sessionStorage.removeItem('kaRoom'); } catch (e) { /* private window */ } }
  again() { let q = null; try { q = JSON.parse(sessionStorage.getItem('kaRoom') || 'null'); } catch (e) { /* private window */ } if (!Array.isArray(q) || !(Date.now() - q[1] < 6e5) || !(q[2] < 3) || q[4] !== LINK()) return false; this.nth = q[2] + 1; this.redo = q[3]; this.A.ui.open('lobby'); this.join(cleanCode(q[0])); return true; }
  mark() { const A = this.A; return `${A.board.player() || 'Driver'}|${A.cfg.look}`; }
  // twice a second while connected: a new name or a new colour goes to the others as soon as it has stayed the same for half a second; what a restarted page needs is noted every three seconds
  care(dt) {
    if (!this.on) { const A = this.A; if (this.st === 'off' && this.kept && this.msg === WHY.twice) this.keep(false); /* the server has said no in the middle of a race (opened in a second window): the lobby page says why, nothing is written over the picture */ if (this.st === 'off' && this.msg && A.racing.net && !['done', 'end', 'home'].includes(A.racing.phase)) /* after the own finish: film and result page stay */ A.fade(() => { if (this.st !== 'off' || !A.racing.net) return; A.racing.stop(); A.parked(); A.ui.open('lobby', false); }); return; } if ((this.tw += dt) < .5) return; this.tk += this.tw; this.tw = 0; const A = this.A, m = this.mark(), me = this.me; if (m !== this.told && m === this.was) { this.told = m; this.net.look({ name: A.board.player() || 'Driver', look: A.look() }); } this.was = m;
    if (this.redo && me) { this.redo = 0; if (!me.ready && !me.racing) this.net.ready(true); } else if (this.tk > 3 || me && !!me.ready !== !!this.rdy) { this.tk = 0; if (this.nth && Date.now() - this.since > 6e4) this.nth = 0; this.keep(true); }
  }
  leave() { this.keep(false); this.nth = this.redo = 0; if (this.lostT) { this.lostT = 0; this.A.hud.stay(''); } if (this.net) this.net.leave(); this.st = 'off'; this.msg = this.note = ''; this.want = null; this.code = ''; }
  move(code, typed = false) { const A = this.A; this.leave(); this.code = code; this.typed = typed; A.ui.open('lobby', false); this.join(code); }
  // ---------------------------------------------------------------- what the server says
  phase({ phase, race, slot, day }) {
    const A = this.A; if (phase === 'count') A.beep('light');
    if (day && race && slot >= 0 && A.racing.net) { this.outs = 0; if (A.racing.race === race) return this.draw(); if (phase === 'race' && race.o.from && race.o.from === A.racing.race) A.racing.second(race); else this.want = { race, slot }; return this.draw(); }
    if ((phase === 'quali' || phase === 'race' && !A.racing.net) && slot >= 0 && race) this.want = { race, slot }; this.draw();
  }
  tick(dt) {
    const A = this.A, u = A.ui; this.strip(); this.care(dt); if (this.outs) A.fade(() => { if (!this.outs) return; this.outs = 0; if (!A.racing.net) return; A.racing.stop(); A.parked(); u.open('lobby', false); this.say('You were away too long. The race goes on without you.', 12000); }); if (this.note && performance.now() > this.noteU) { this.note = ''; if (u.page === 'lobby') this.draw(); } if (this.want) { const w = this.want; A.fade(() => { if (this.want !== w) return; this.want = null; const l = this.l; A.fresh(); A.racing.online(this.net, w.race, w.slot, w.race.day ? this.net.room.ses.laps : l ? l.settings.laps : 5); A.lineOf(); }); }
    if (OWN_.includes(u.page)) { this.tt += dt; if (this.tt > .2) { this.ts += this.tt; this.tt = 0; const e = u.pg.querySelector('.lcd'), l = this.net && this.net.left; if (e && l !== null && l !== undefined) e.textContent = mmss(l); const q = this.ts > 1 && u.pg.querySelector('.stn'); if (this.ts > 1) this.ts = 0; if (q) q.innerHTML = this.order(); } }
    if (u.page === 'pit' && A.cfg.mode === 'net' && this.st === 'off' && !this.o.fake) { this.tp -= dt; if (this.tp <= 0) { this.tp = 20; if (!this.net) this.make(); this.net.peek().then(q => { this.seen = q; if (u.page === 'pit' && u.sel === 0) u.desc(); }).catch(() => {}); } }
  }
  // the countdown stays in view on every page that is opened from the lobby (settings, kart, name). At zero the race takes over from any page
  strip() {
    const u = this.A.ui, p = u.page, R = this.on && this.net.room; let e = this.line; if (!p || OWN_.includes(p) || p === 'grid' || p === 'result' || this.A.racing.on || !R || R.ph !== 'count') { if (e && e.t) { e.t = ''; e.className = 'lbs'; } return; }
    if (!e) { e = this.line = document.createElement('div'); u.el.append(e); } const t = `<b>${mmss(this.net.left || 0)}</b><span>${this.me && this.me.ready ? 'to the race' : 'You are not ready'}</span>`; const c = p === 'name' ? 'lbs on up' : 'lbs on'; if (e.t !== t) { e.t = t; e.innerHTML = t; } if (e.className !== c) e.className = c;
  }
  // two words at the top of the picture while somebody drives hot laps
  info() { const l = this.l; if (!l || this.A.racing.on || l.phase !== 'count' || !this.me) return null; return [mmss(this.net.left || 0), this.me.ready ? 'to the race' : 'Race. To join: pause, Lobby']; }
  text() { const s = this.seen, n = s ? s.n : 0; return `Against people on other computers and phones.${s ? n ? ` ${n} ${n === 1 ? 'driver is' : 'drivers are'} waiting.` : ' Nobody is waiting yet.' : ''}`; }
  hot() { const l = this.l; if (!l) return; if (l.phase === 'count' && this.me && this.me.ready && (this.net.left || 0) < 12) return this.A.ui.toastIn('The race starts in a moment.'); this.done(); this.A.hot(); }
  // full race: my kart is parked and I have left the picture of the race. It stays where it is, and another page looks after the computer drivers who are still driving. (The server only listens when the kart is parked)
  done() { const l = this.l; if (l && l.day && this.me && this.me.racing) this.net.free(); }
  next() { this.done(); this.net.ready(true); }
  // a short piece of news under the list of drivers
  say(t, ms = 6000) { this.note = t; this.noteU = performance.now() + ms; this.draw(); }
  // ---------------------------------------------------------------- pages
  draw() { const u = this.A.ui; if (OWN_.includes(u.page) || u.page === 'room') u.draw(); }
  headline() {
    const l = this.l; if (!l) return `<div class="h2 lcs">${this.msg || 'Not connected'}</div>`; if (this.lostT) return '<div class="h2 lcs">Connection lost. Trying again.</div>'; const n = l.people.length, p = l.phase; if (p === 'count') return `<div class="lcs lct"><b class="lcd">${mmss(this.net.left || 0)}</b><span>${this.me && this.me.ready ? l.settings.day ? 'to the race' : 'to the qualifying lap' : 'to the race. Are you ready?'}</span></div>`;
    if (l.day) { const q = l.wait > 45 ? ` The next one in about ${Math.max(1, Math.round(l.wait / 60))} min.` : ' The next one begins in a moment.'; return `<div class="h2 lcs">${p === 'quali' ? 'They are driving for their places on the grid.' + q : p === 'race' ? (l.laps > 1 && l.lap ? `A race is running, lap ${l.lap} of ${l.laps}.` : 'A race is running.') + q : l.home[0] < l.home[1] ? `The race is over. ${l.home[1] - l.home[0]} of ${l.home[1]} are still on their way back to the pits.` : 'The race is over, everybody is back in the pits.'}</div>`; }
    return `<div class="h2 lcs">${p === 'quali' || p === 'grid' ? 'Qualifying is running.' : p === 'race' ? l.laps > 1 && l.lap ? `A race is running, lap ${l.lap} of ${l.laps}.` : 'A race is running.' : p === 'result' ? 'The race is over.' : n === 1 ? l.code ? this.typed ? `Nobody else is in room ${l.code} ${this.typed === 2 ? 'at the moment. Wait here, or ask for a new link.' : 'yet. Is the code right?'}` : `Room ${l.code} is open. Tell the others the code.` : 'You are the first one here.' : `${n} drivers are here.`}</div>`;
  }
  order() { return this.net.standing().slice(0, 12).map(q => `<tr class="${q.me ? 'b' : ''}"><td>${q.place}</td><td><i style="background:${q.colour}"></i>${esc(q.name)}</td><td>${q.out ? 'out' : q.done ? 'finished' : q.place === 1 || q.gap === null ? '' : sgn(q.gap, 1)}</td></tr>`).join(''); }
  people() {
    const l = this.l; if (!l) return ''; if (l.phase === 'race' && this.me && !this.me.racing) return `<h3>The race</h3><table class="rt sm stn">${this.order()}</table>`;
    return `<h3>${l.code ? `Room ${l.code}` : 'Open lobby'}</h3><table class="rt sm lby">${l.people.map(p => `<tr class="${p.me ? 'b' : ''}"><td><i style="background:${p.colour}"></i></td><td>${esc(p.name)}${p.host && l.people.length > 1 ? ' <small>host</small>' : ''}${p.help || p.walls ? ' <small>help</small>' : ''}${p.old && l.settings.day ? ' <small>old version</small>' : ''}</td><td class="${p.ready ? 'rdy' : ''}">${p.racing ? 'racing' : p.away ? 'away' : p.ready ? 'ready' : 'not ready'}</td></tr>`).join('')}</table>${l.ai > 0 ? `<div class="lbn">and ${l.ai} computer ${l.ai === 1 ? 'driver' : 'drivers'}</div>` : ''}${this.old()}`;
  }
  // a page from before the update cannot drive a full race: then all drive the quick one, and everybody can read whose page has to be loaded again
  old() { const l = this.l, o = l && l.settings.day ? l.people.filter(p => p.old) : []; return o.length ? `<div class="lbn">${o.map(p => esc(p.name)).join(' and ')} ${o.length === 1 ? 'has' : 'have'} an older version open. Until ${o.length === 1 ? 'that page is' : 'those pages are'} loaded again this will be a quick race.</div>` : ''; }
  page(setup) {
    const S = this, A = this.A, only = () => A.ui.toastIn('The host of the lobby decides this.');
    return { title: 'Online race', scrim: 'pit', cls: 'lob', head: () => S.headline(), html: () => `<div class="pr">${S.people()}${S.note ? `<div class="lbn"><b>${esc(S.note)}</b></div>` : ''}</div>`,
      tick() { const t = A.input.device === 'pad' ? A.input.thr : 0; if (t < .15) S.trg = 1; else if (t > .5 && S.trg && S.on) { S.trg = 0; S.hot(); } },
      items: () => {
        const l = S.l, out = { t: 'Leave', d: 'Back to the pits.', on: () => { S.leave(); A.parked(); } }; if (S.st === 'wait') return [{ ...out, t: 'Cancel', d: '' }]; if (!l) return [{ t: 'Try again', d: '', on: () => S.join(S.code) }, { ...out, t: 'Back', d: '' }];
        const n = S.net, me = S.me, h = l.host, s = l.settings, lv = Object.keys(LEVELS), set = (o) => { n.settings(o); }, flip = () => { const t = Date.now(); if (t - (S.flipT || 0) < 600) return; S.flipT = t; n.ready(!(me && me.ready)); A.beep('select'); }, own = (t, v, d, lr) => h ? { t, v, d, lr } : { t, v, plain: 1, d: 'The host of the lobby decides this.', on: only };
        const run = s.day ? 'full' : 'quick', flat = () => { set({ day: !s.day }); A.cfg.race.run = s.day ? 'quick' : 'full'; if (A.save) A.save(); };          // whoever runs the lobby chooses, and his page remembers it
        if (setup) return [
          ...('day' in s ? [own('Race', () => RUN[run][0], () => s.day ? RUN.full[1] : 'One qualifying lap for everybody together, grid, race.', flat)] : []),
          own('Laps', () => String(s.laps), 'After one qualifying lap.', (d) => { const a = [3, 5, 10], i = a.indexOf(s.laps); set({ laps: a[((i < 0 ? 1 : i) + d + 3) % 3] }); }),
          own('Karts', () => s.fill ? String(Math.max(s.fill, l.people.length)) : 'only people', 'Computer drivers take the places that are free.', (d) => { const a = [0, 4, 6, 8, 10, 12], i = a.indexOf(s.fill); set({ fill: a[clamp((i < 0 ? 5 : i) + d, 0, 5)] }); }),
          ...(s.fill ? [own('Computer drivers', () => LEVELS[s.level] ? LEVELS[s.level][0] : s.level, () => LEVELS[s.level] ? LEVELS[s.level][1] : '', (d) => set({ level: lv[(lv.indexOf(s.level) + d + lv.length) % lv.length] }))] : []),
          ...('nohelp' in s ? [own('Driving help', () => s.nohelp ? 'Off for everyone' : 'Allowed', () => s.nohelp ? 'Everybody drives without help, with the real tyre walls.' : 'The lists show who drives with help.', () => set({ nohelp: !s.nohelp }))] : [])];
        return [{ t: 'Ready', v: () => me && me.ready ? 'Yes' : 'No', sw: () => !!(me && me.ready), d: () => l.phase === 'lobby' || l.phase === 'count' ? 'The first one who is ready starts two minutes. When all are ready it begins at once.' : me && me.ready ? 'You are in the next race.' : 'For the next race.', lr: flip, on: flip }, { t: 'Hot laps while you wait', d: 'Drive alone until the race starts. You are taken to the start by yourself.', on: () => S.hot() },
          { t: 'Race setup', v: () => `${'day' in s ? RUN[s.day ? 'full' : 'quick'][0] + ', ' : ''}${s.fill ? Math.max(s.fill, l.people.length) + ' karts' : 'only people'}, ${s.laps} lap${s.laps === 1 ? '' : 's'}`, plain: 1, d: h ? `${'day' in s ? 'Full or quick race, laps' : 'Laps'}, karts, computer drivers, driving help.` : 'The host of the lobby decides this.', on: () => A.ui.open('netrace') },
          ...(h && l.ready > 0 && l.phase === 'count' ? [{ t: 'Start now', d: 'In five seconds, with everybody who is ready.', on: () => n.go() }] : []),
          { t: 'Your driver', v: () => esc(A.board.player()) || 'No name', plain: 1, d: 'Name, kart, look and driving help. You stay in the lobby.', on: () => A.ui.open('you') }, { t: 'Settings', d: 'Displays, picture, controls and sound. You stay in the lobby.', on: () => A.ui.open('settings') }, { t: 'Invite friends', d: 'A link that leads straight into this lobby.', on: () => S.invite() }, { t: 'Private room', v: () => l.code || '', plain: 1, d: 'Only people with the code come in.', on: () => A.ui.open('room') }, out];
      },
      back() { if (A.game.mode !== 'pit') return A.resume(); const t = Date.now(); if (S.me && S.me.ready && t - (S.offT || 0) > 4000) { S.offT = t; S.net.ready(false); return A.ui.toastIn('You are not ready any more. Once more: leave the lobby.'); } S.leave(); A.parked(); } };
  }
  // laps, karts, computer drivers, driving help: a page of its own, as "Race setup" in the pits. So the list of the lobby stays short and "Your driver" and "Settings" are in view on a phone
  setupPage() { const P = this.page(true); return { title: 'Race setup', scrim: P.scrim, cls: P.cls, head: P.head, html: P.html, items: P.items }; }
  // the lines of the pit page that belong to the driver. The others see a new name or a new colour within a second
  youPage() {
    const S = this, A = this.A, u = A.ui; return { title: 'Your driver', scrim: 'pit', cls: 'lob', head: () => S.headline(), html: () => S.l ? `<div class="pr">${S.people()}</div>` : '',
      items: () => [{ t: 'Name', v: () => esc(A.board.player()) || 'No name', plain: 1, d: 'As the others see it.', on: () => u.open('name') }, ...u.pitItems.filter(q => q.after === 'Driver' && (!q.when || q.when()) && (A.game.mode === 'pit' || q.t !== 'Kart and look')).reverse()] };
  }
  roomPage() {
    const S = this, A = this.A; return { title: 'Private room', scrim: 'pit', cls: 'lob', head: () => `<div class="h2 lcs">${S.code ? `The code of this room is <b>${S.code}</b>` : 'A room of your own for family and friends.'}</div>`,
      items: () => [{ t: 'Open a new room', d: 'You get a code of four letters. Tell it to the others.', on: () => S.move(newCode()) }, { t: 'Type a code', d: 'The four letters somebody gave you.', on: () => A.ui.ask('Which room?', (t) => { const c = cleanCode(t); if (c) return S.move(c, true); A.ui.open('room', false); setTimeout(() => A.ui.toastIn('A code has four letters, without I and O.'), 30); }, [], 'Four letters', { abc: ABC, n: 4 }) }, ...(S.code ? [{ t: 'To the open lobby', d: '', on: () => S.move('') }] : [])] };
  }
  async invite() {
    const base = typeof location !== 'undefined' && /^http/.test(location.protocol) ? location.origin + location.pathname : SERVER + '/', url = `${base}?room=${this.code || 'open'}`, u = this.A.ui; try { if (navigator.share && this.A.PHONE) { await navigator.share({ title: 'Kart Away', text: 'Race with me on Kart Away', url }); return; } await navigator.clipboard.writeText(url); u.toastIn('The link is copied. Send it to your friends.'); } catch (e) { u.toastIn(url); }
  }
}
