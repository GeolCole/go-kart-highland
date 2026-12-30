// Everything that was added to the game after the first plan. main.js calls `new Extras(window.__game)` once at the start.
// Each part can be left out with its switch here (0 = not there at all) or by removing its import and its block below.
export const PARTS = { garage: 1, medals: 1, party: 1, replay: 1, split: 1, assist: 1, fit: 1 };
import { Garage, chip } from './garage.js';
import { Medals, box, line } from './medals.js';
import { Party } from './party.js';
import { Replay } from './replay.js';
import { Split } from './split.js';
import { Help } from './help.js';

export class Extras {
  constructor(g) {
    const on = (k) => !!PARTS[k], test = new URLSearchParams(location.search).has('test'), mem = new Map(); this.g = g;
    this.store = { get: (k) => { try { return JSON.parse((test ? mem.get(k) : localStorage.getItem(k)) || 'null'); } catch (e) { return null; } }, set: (k, v) => { try { const t = JSON.stringify(v); if (test) mem.set(k, t); else localStorage.setItem(k, t); } catch (e) { /* private window or full: lasts until the page is closed */ } } };
    const part = (k, f) => { if (!on(k)) return; try { f(); } catch (e) { console.error('extras: ' + k, e); (window.__extrasErrors ||= []).push(k + ': ' + (e && e.stack || e)); } };                 // a broken part must never stop the game
    // a part that fails while the game is running is switched off, the game goes on
    const safe = (k, f, no) => (...a) => { if (safe.off[k]) return no; try { return f(...a); } catch (e) { console.error('extras: ' + k, e); safe.off[k] = (safe.off[k] || 0) + 1; (window.__extrasErrors ||= []).push(k + ': ' + (e && e.stack || e)); return no; } }; safe.off = {};

    part('assist', () => { // driving help, one setting per driver name. First, because the other parts look at lap.help
      const H = this.help = new Help({ g, store: this.store }); g.addPage('help', H.page()); g.pitItems.push(H.item(undefined, { after: 'Driver' })); if (g.pauseItems) g.pauseItems.push(H.item(undefined, { after: 'Camera' })); g.events.unshift(safe('assist', (e) => H.event(e), false)); g.ticks.push(safe('assist', (dt, st) => H.tick(dt, st)));
    });
    part('garage', () => { // kart colour, number, helmet, clothes: page in the pits, one look per driver name
      const G = this.garage = new Garage(g); g.addPage('garage', G.page()); g.pitItems.push({ t: 'Kart and look', plain: 1, v: () => chip(g.cfg), d: 'Driver, helmet, clothes, kart colour and number.', on: () => g.ui.open('garage'), after: 'Driver' }); g.ticks.push(safe('garage', (dt) => G.tick(dt)));
    });
    part('fit', () => { // the right-hand side of the pits always ends above the footer (and above the blue button, where both meet). After a long evening there is too much: the tip goes first, then the oldest laps (never the best one), then the words around the medals, at last the medals
      const pg = g.ui.pg, R = (e) => e.getBoundingClientRect(), hid = [], off = (e) => { if (e) { e.style.display = 'none'; hid.push(e); } }, fit = safe('fit', () => {
        const pr = g.ui.page === 'pit' && pg.querySelector('.pr'), ft = pg.querySelector('.ft'), go = pg.querySelector('.go'); if (!pr || !ft) return; const b = go ? R(go) : null, lim = (b && b.width && b.right > R(pr).left - 8 ? b.top : R(ft).top) - 4, over = () => Math.max(...[...pr.children].map(e => R(e).bottom)) > lim, q = (c) => [...pr.querySelectorAll(c)], row = q('.mdr')[0], L = q('.lp tr');
        if (row) row.style.marginTop = ''; const laps = (n) => () => { while (over()) { const V = L.filter(e => e.style.display !== 'none'), e = V.find(e => !e.classList.contains('b')); if (V.length <= n || !e) return; off(e); } };
        for (const f of [() => off(q('.tip')[0]), laps(5), () => { q('.mdh').forEach(off); if (row) row.style.marginTop = 'calc(var(--k)*30px)'; }, laps(4), () => off(q('.mdn')[0]), laps(3), () => off(row), laps(1)]) { if (!over()) break; f(); }
      }); new MutationObserver(() => { hid.length = 0; fit(); }).observe(pg, { childList: true }); let rt = 0; const again = (ms, once) => { clearTimeout(rt); rt = setTimeout(() => { for (const e of hid.splice(0)) e.style.display = ''; fit(); if (once) again(460); }, ms); }; addEventListener('resize', () => again(170, true));      // after size() in main.js, which waits 120 ms, on a phone 400 ms more
    });
    part('medals', () => { // bronze, silver, gold, perfect
      const M = this.medals = new Medals(test ? { store: { getItem: () => null, setItem() {} } } : {}), el = document.createElement('div'), css = document.createElement('style'); css.textContent = '.phone .mdh{display:none}.phone .mdh+div{margin-top:calc(var(--k)*20px)}'; document.head.append(css); el.style.cssText = 'display:flex;gap:.45em;align-items:center;font-weight:700;opacity:0;transition:opacity .3s;white-space:nowrap'; g.hud.edge.append(el); let t = 0;
      const adopt = () => M.adopt(g.board.rows()); adopt(); g.board.on('change', safe('medals', adopt)); g.pitRight.push(safe('medals', () => g.board.player() ? box(M, g.board.player()) : '', ''));
      g.events.push(safe('medals', (e) => { if (e.k === 'lap' && g.game.kind !== 'corner') { const r = M.lap(g.board.player(), e.lap.t * 1000, { bad: e.lap.bad, help: e.lap.help || e.lap.walls || 0 }); if (r.won) { el.innerHTML = line(r.medal, e.lap.t * 1000); t = 4.2; } } return false; }, false));
      // the laps of a race and its qualifying lap are laps like any other: a clean one can win a medal. The word comes when the large place number is gone
      let q0 = null, n0 = 0, l0 = -9, aid = false, wait = 0; g.ticks.push(safe('medals', () => {
        const R = g.racing, q = R && R.on && R.race && R.race.mode !== 'practice' ? R.mine : null; if (q !== q0) { q0 = q; n0 = q ? q.laps.length : 0; l0 = -9; aid = false; } if (!q) return;
        if (q.laps.length > n0) { n0 = q.laps.length; if (Number.isFinite(q.best) && q.best === q.laps[n0 - 1]) { const r = M.lap(g.board.player(), q.best * 1000, { help: aid ? 1 : 0 }); if (r.won) { el.innerHTML = line(r.medal, q.best * 1000); wait = R.race.mode === 'quali' ? 3 : q.done ? 5 : .2; } } } if (q.lap !== l0) { l0 = q.lap; aid = false; } if (q.kart.help || q.kart.soft) aid = true;
      }));
      g.ticks.push(safe('medals', (dt) => { if (wait > 0 && (wait -= dt) <= 0) t = 4.2; if (t > 0) t -= dt; const o = t > 0 && !g.hidden ? '1' : '0'; if (el.style.opacity !== o) el.style.opacity = o; }));
    });
    part('party', () => { // family challenge
      const P = this.party = new Party({ g, garage: this.garage, store: this.store }); g.addMode('party', P.mode()); const Q = P.pages(); for (const k in Q) g.addPage(k, Q[k]); g.ticks.push(safe('party', (dt) => P.tick(dt))); g.events.push(safe('party', (e) => P.event(e), false)); g.pausers.push(safe('party', (w) => P.pause(w), false));
    });
    part('replay', () => { // the last minute, stored laps and crashes on television cameras
      const R = this.replay = new Replay({ g, garage: this.garage, store: this.store }), open = () => g.ui.open('replay'); g.addPage('replay', R.page()); g.pitItems.push({ t: 'Replays', d: 'Watch your laps like on TV.', on: open, after: 'Leaderboard' }); g.ticks.push(safe('replay', (dt, st) => R.tick(dt, st))); g.pausers.unshift(safe('replay', () => { if (R.on && R.q) R.pause = true; return R.on; }, false));
      const last = { t: 'Watch the last minute', d: 'From the TV cameras. The game waits.', on: () => R.last() }; if (g.pauseItems) g.pauseItems.push({ ...last, after: 'To the pits' }); if (g.resultItems) g.resultItems.push({ ...last, d: 'All karts, from the TV cameras.', after: 'Race again' }, { t: 'Watch the start', d: 'All karts, from the lights on.', after: last.t, when: () => R.hasStart, on: () => R.watchStart() });
    });
    // "Delete my times" also empties the medals and the laps with help (main.js calls g.wipes, if it is there)
    if (g.wipes) g.wipes.push(() => { if (this.medals) this.medals.wipe(); if (this.help) this.help.wipe(); });
    if (!g.PHONE) part('split', () => { // two players on one screen
      const S = this.split = new Split({ g, garage: this.garage, medals: this.medals, store: this.store }), Q = S.pages(); g.addMode('split', S.mode()); for (const k in Q) g.addPage(k, Q[k]); g.ticks.push(safe('split', (dt) => S.tick(dt))); g.pausers.unshift(safe('split', () => { if (S.on) S.pause(); return S.on; }, false));
    });
  }
}
