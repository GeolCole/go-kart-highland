// Racing against people: the lobby as the player sees it. Network and rules are net.js (server web/src/lobby.js); driving, places and pictures are racing.js, as against computer drivers.
// Everybody in the lobby may drive hot laps while he waits. The first "ready" starts two minutes, all ready = ten seconds. Then one qualifying lap for all at the same time, the grid, the race.
import { Net, newCode, cleanCode, SERVER } from './net.js'; import { ABC } from './netfmt.js';
import { LEVELS } from './racing.js';
import { sgn } from './hud.js';
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'), mmss = (t) => { const q = Math.max(0, Math.ceil(t)); return `${Math.floor(q / 60)}:${String(q % 60).padStart(2, '0')}`; }, clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const WHY = { offline: 'No connection to the lobby. Is this device online?', full: 'Twelve drivers are here already. Open a private room, or try again later.', version: 'There is a newer version of the game. Load the page again.', twice: 'The lobby is open in another window of this browser.', left: 'You have left the lobby.', blocked: 'This network does not let races through. Try another one, for example your phone.' };

export class Lobby {
  // A: game, input, cfg, hud, ui, board, racing, look(), beep(k), fade(f), fresh(), hot() = out on the track for a time trial, parked(), lineOf()
  constructor(A, o = {}) { this.A = A; this.o = o; this.net = null; this.st = 'off'; this.code = ''; this.msg = ''; this.want = null; this.seen = null; this.tp = 0; this.tt = 0; this.ts = 0; this.trg = 0; }
  get on() { return this.st === 'on'; } get l() { return this.on && this.net ? this.net.lobby() : null; } get me() { const l = this.l; return l && l.people.find(p => p.me) || null; }
  make() {
    const A = this.A, control = () => ({ input: A.input, drive: (k) => A.racing.drive(k) }), aid = { help: () => A.helped()[0], walls: () => A.helped()[1] }, n = this.net = this.o.fake ? Net.fake(this.o.fake, { eager: 1, quick: this.o.quick ? 1 : 0, control, ...aid }) : new Net({ control, ...aid, ...(this.o.url ? { url: this.o.url } : {}) });
    n.on('lobby', () => this.draw()); n.on('phase', (e) => this.phase(e)); n.on('result', (rows) => { if (n.race !== A.racing.race) return; A.racing.official = rows; if (A.ui.page === 'result') A.ui.draw(); }); n.on('grid', (e) => { if (e.race && A.racing.net) A.racing.gridOnline(e.race, e.order, e.rows); });
    n.on('lost', ({ why, again }) => { if (again) { this.lostT = 1; A.hud.toast('Connection lost. Trying again.', 0); return this.draw(); } this.lostT = 0; this.st = 'off'; this.msg = WHY[why] || WHY.offline; if (A.racing.net) A.hud.toast(this.msg, 5000); this.draw(); }); n.on('back', () => { this.lostT = 0; A.hud.toast('Connected again', 1800); this.draw(); });
    n.on('people', ({ k, name }) => { const t = { came: 'is here', left: 'has left', away: 'has lost the connection', again: 'is back' }[k]; if (!t || !name) return; if (!A.ui.page && !this.lostT && !A.racing.net) A.hud.toast(esc(`${name} ${t}`), 2600); this.say(`${name} ${t}.`); }); n.on('out', () => { if (A.racing.net) this.outs = 1; });
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (this.st !== 'off') n.away(document.hidden); });
  }
  // ---------------------------------------------------------------- in and out
  open(code = this.code, link) { if (link) this.typed = 2; this.A.ui.open('lobby'); if (this.st === 'off') this.join(code); }
  async join(code = '') {
    const A = this.A; if (!this.net) this.make(); this.st = 'wait'; this.msg = 'Connecting'; this.draw(); const r = await this.net.join({ name: A.board.player() || 'Driver', look: A.look(), room: code }); if (this.st !== 'wait') return;
    if (r.ok) { this.st = 'on'; this.code = cleanCode(code); this.msg = ''; A.beep('select'); } else { this.st = 'off'; this.msg = WHY[r.why] || WHY.offline; } this.draw();
  }
  leave() { if (this.lostT) { this.lostT = 0; this.A.hud.untoast(); } if (this.net) this.net.leave(); this.st = 'off'; this.msg = this.note = ''; this.want = null; this.code = ''; }
  move(code, typed = false) { const A = this.A; this.leave(); this.code = code; this.typed = typed; A.ui.open('lobby', false); this.join(code); }
  // ---------------------------------------------------------------- what the server says
  phase({ phase, race, slot }) {
    const A = this.A; if (phase === 'count') { A.beep('light'); if (A.ui.page !== 'lobby') A.hud.toast(this.me && this.me.ready ? 'The race is coming. Keep driving, you are taken to the start.' : 'A race starts soon. Pause, then Lobby, to join it.', 4500); }
    if ((phase === 'quali' || phase === 'race' && !A.racing.net) && slot >= 0 && race) this.want = { race, slot }; this.draw();
  }
  tick(dt) {
    const A = this.A, u = A.ui; if (this.outs) A.fade(() => { if (!this.outs) return; this.outs = 0; if (!A.racing.net) return; A.racing.stop(); A.parked(); u.open('lobby', false); this.say('You were away too long. The race goes on without you.', 12000); }); if (this.note && performance.now() > this.noteU) { this.note = ''; if (u.page === 'lobby') this.draw(); } if (this.want) { const w = this.want; A.fade(() => { if (this.want !== w) return; this.want = null; const l = this.l; A.fresh(); A.racing.online(this.net, w.race, w.slot, l ? l.settings.laps : 5); A.lineOf(); }); }
    if (u.page === 'lobby') { this.tt += dt; if (this.tt > .2) { this.ts += this.tt; this.tt = 0; const e = u.pg.querySelector('.lcd'), l = this.net && this.net.left; if (e && l !== null && l !== undefined) e.textContent = mmss(l); const q = this.ts > 1 && u.pg.querySelector('.stn'); if (this.ts > 1) this.ts = 0; if (q) q.innerHTML = this.order(); } }
    if (u.page === 'pit' && A.cfg.mode === 'net' && this.st === 'off' && !this.o.fake) { this.tp -= dt; if (this.tp <= 0) { this.tp = 20; if (!this.net) this.make(); this.net.peek().then(q => { this.seen = q; if (u.page === 'pit' && u.sel === 0) u.desc(); }).catch(() => {}); } }
  }
  // two words at the top of the picture while somebody drives hot laps
  info() { const l = this.l; if (!l || this.A.racing.on || l.phase !== 'count' || !this.me || !this.me.ready) return null; return [mmss(this.net.left || 0), 'to the race']; }
  text() { const s = this.seen, n = s ? s.n : 0; return `Against people on other computers and phones.${s ? n ? ` ${n} ${n === 1 ? 'driver is' : 'drivers are'} waiting.` : ' Nobody is waiting yet.' : ''}`; }
  hot() { const l = this.l; if (!l) return; if (l.phase === 'count' && this.me && this.me.ready && (this.net.left || 0) < 12) return this.A.ui.toastIn('The race starts in a moment.'); this.A.hot(); }
  // a short piece of news under the list of drivers
  say(t, ms = 6000) { this.note = t; this.noteU = performance.now() + ms; this.draw(); }
  // ---------------------------------------------------------------- pages
  draw() { const u = this.A.ui; if (u.page === 'lobby' || u.page === 'room') u.draw(); }
  headline() {
    const l = this.l; if (!l) return `<div class="h2 lcs">${this.msg || 'Not connected'}</div>`; if (this.lostT) return '<div class="h2 lcs">Connection lost. Trying again.</div>'; const n = l.people.length, p = l.phase; if (p === 'count') return `<div class="lcs lct"><b class="lcd">${mmss(this.net.left || 0)}</b><span>${this.me && this.me.ready ? 'to the qualifying lap' : 'to the race. Are you ready?'}</span></div>`;
    return `<div class="h2 lcs">${p === 'quali' || p === 'grid' ? 'Qualifying is running.' : p === 'race' ? l.laps > 1 && l.lap ? `A race is running, lap ${l.lap} of ${l.laps}.` : 'A race is running.' : p === 'result' ? 'The race is over.' : n === 1 ? l.code ? this.typed ? `Nobody else is in room ${l.code} ${this.typed === 2 ? 'at the moment. Wait here, or ask for a new link.' : 'yet. Is the code right?'}` : `Room ${l.code} is open. Tell the others the code.` : 'You are the first one here.' : `${n} drivers are here.`}</div>`;
  }
  order() { return this.net.standing().slice(0, 12).map(q => `<tr class="${q.me ? 'b' : ''}"><td>${q.place}</td><td><i style="background:${q.colour}"></i>${esc(q.name)}</td><td>${q.out ? 'out' : q.done ? 'finished' : q.place === 1 || q.gap === null ? '' : sgn(q.gap, 1)}</td></tr>`).join(''); }
  people() {
    const l = this.l; if (!l) return ''; if (l.phase === 'race' && this.me && !this.me.racing) return `<h3>The race</h3><table class="rt sm stn">${this.order()}</table>`;
    return `<h3>${l.code ? `Room ${l.code}` : 'Open lobby'}</h3><table class="rt sm lby">${l.people.map(p => `<tr class="${p.me ? 'b' : ''}"><td><i style="background:${p.colour}"></i></td><td>${esc(p.name)}${p.host && l.people.length > 1 ? ' <small>host</small>' : ''}${p.help || p.walls ? ' <small>help</small>' : ''}</td><td class="${p.ready ? 'rdy' : ''}">${p.racing ? 'racing' : p.away ? 'away' : p.ready ? 'ready' : 'not ready'}</td></tr>`).join('')}</table>${l.ai > 0 ? `<div class="lbn">and ${l.ai} computer ${l.ai === 1 ? 'driver' : 'drivers'}</div>` : ''}`;
  }
  page() {
    const S = this, A = this.A, only = () => A.ui.toastIn('The host of the lobby decides this.');
    return { title: 'Online race', scrim: 'pit', cls: 'lob', head: () => S.headline(), html: () => `<div class="pr">${S.people()}${S.note ? `<div class="lbn"><b>${esc(S.note)}</b></div>` : ''}</div>`,
      tick() { const t = A.input.device === 'pad' ? A.input.thr : 0; if (t < .15) S.trg = 1; else if (t > .5 && S.trg && S.on) { S.trg = 0; S.hot(); } },
      items: () => {
        const l = S.l, out = { t: 'Leave', d: 'Back to the pits.', on: () => { S.leave(); A.parked(); } }; if (S.st === 'wait') return [{ ...out, t: 'Cancel', d: '' }]; if (!l) return [{ t: 'Try again', d: '', on: () => S.join(S.code) }, { ...out, t: 'Back', d: '' }];
        const n = S.net, me = S.me, h = l.host, s = l.settings, lv = Object.keys(LEVELS), set = (o) => { n.settings(o); }, flip = () => { const t = Date.now(); if (t - (S.flipT || 0) < 600) return; S.flipT = t; n.ready(!(me && me.ready)); A.beep('select'); }, own = (t, v, d, lr) => h ? { t, v, d, lr } : { t, v, plain: 1, d: 'The host of the lobby decides this.', on: only };
        return [{ t: 'Ready', v: () => me && me.ready ? 'Yes' : 'No', sw: () => !!(me && me.ready), d: () => l.phase === 'lobby' || l.phase === 'count' ? 'The first one who is ready starts two minutes. When all are ready it begins at once.' : me && me.ready ? 'You are in the next race.' : 'For the next race.', lr: flip, on: flip }, { t: 'Hot laps while you wait', d: 'Drive alone until the race starts. You are taken to the start by yourself.', on: () => S.hot() },
          own('Laps', () => String(s.laps), 'After one qualifying lap.', (d) => { const a = [3, 5, 10], i = a.indexOf(s.laps); set({ laps: a[((i < 0 ? 1 : i) + d + 3) % 3] }); }),
          own('Karts', () => s.fill ? String(Math.max(s.fill, l.people.length)) : 'only people', 'Computer drivers take the places that are free.', (d) => { const a = [0, 4, 6, 8, 10, 12], i = a.indexOf(s.fill); set({ fill: a[clamp((i < 0 ? 5 : i) + d, 0, 5)] }); }),
          ...(s.fill ? [own('Computer drivers', () => LEVELS[s.level] ? LEVELS[s.level][0] : s.level, () => LEVELS[s.level] ? LEVELS[s.level][1] : '', (d) => set({ level: lv[(lv.indexOf(s.level) + d + lv.length) % lv.length] }))] : []),
          ...('nohelp' in s ? [own('Driving help', () => s.nohelp ? 'Off for everyone' : 'Allowed', () => s.nohelp ? 'Everybody drives without help, with the real tyre walls.' : 'The lists show who drives with help.', () => set({ nohelp: !s.nohelp }))] : []),
          ...(h && l.ready > 0 && l.phase === 'count' ? [{ t: 'Start now', d: 'In five seconds, with everybody who is ready.', on: () => n.go() }] : []),
          { t: 'Invite friends', d: 'A link that leads straight into this lobby.', on: () => S.invite() }, { t: 'Private room', v: () => l.code || '', plain: 1, d: 'Only people with the code come in.', on: () => A.ui.open('room') }, out];
      },
      back() { if (A.game.mode !== 'pit') return A.resume(); const t = Date.now(); if (S.me && S.me.ready && t - (S.offT || 0) > 4000) { S.offT = t; S.net.ready(false); return A.ui.toastIn('You are not ready any more. Once more: leave the lobby.'); } S.leave(); A.parked(); } };
  }
  roomPage() {
    const S = this, A = this.A; return { title: 'Private room', scrim: 'pit', cls: 'lob', head: () => `<div class="h2 lcs">${S.code ? `The code of this room is <b>${S.code}</b>` : 'A room of your own for family and friends.'}</div>`,
      items: () => [{ t: 'Open a new room', d: 'You get a code of four letters. Tell it to the others.', on: () => S.move(newCode()) }, { t: 'Type a code', d: 'The four letters somebody gave you.', on: () => A.ui.ask('Which room?', (t) => { const c = cleanCode(t); if (c) return S.move(c, true); A.ui.open('room', false); setTimeout(() => A.ui.toastIn('A code has four letters, without I and O.'), 30); }, [], 'Four letters', { abc: ABC, n: 4 }) }, ...(S.code ? [{ t: 'To the open lobby', d: '', on: () => S.move('') }] : [])] };
  }
  async invite() {
    const base = typeof location !== 'undefined' && /^http/.test(location.protocol) ? location.origin + location.pathname : SERVER + '/', url = `${base}?room=${this.code || 'open'}`, u = this.A.ui; try { if (navigator.share && this.A.PHONE) { await navigator.share({ title: 'Kart Away', text: 'Race with me on Kart Away', url }); return; } await navigator.clipboard.writeText(url); u.toastIn('The link is copied. Send it to your friends.'); } catch (e) { u.toastIn(url); }
  }
}
