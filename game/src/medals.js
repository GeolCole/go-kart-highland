// Medals for one clean lap without driving help, kept per driver name in this browser. The rules are plain JS (tested in node), the pictures are small SVGs.
import { LAP } from './track.js';
export const MEDALS = [{ id: 'plan', ms: Math.round(LAP * 10) * 100, name: 'Perfect', col: '#7db4f5', dark: '#1b64be' }, { id: 'gold', ms: 50000, name: 'Gold', col: '#f0c14b', dark: '#a87812' }, { id: 'silver', ms: 52500, name: 'Silver', col: '#d9dfe4', dark: '#87929b' }, { id: 'bronze', ms: 56000, name: 'Bronze', col: '#d59566', dark: '#8a5226' }];   // best first; a lap counts when it is as fast as the limit or faster, to the thousandth
const KEY = 'highlands-medals-1', keyOf = (n) => String(n || '').trim().toLowerCase(), good = (ms) => Number.isFinite(ms) && ms > 40000 && ms < 1e6;
export const medalOf = (ms) => good(ms) ? MEDALS.find(m => Math.round(ms) <= m.ms) || null : null;
export const nextOf = (ms) => { const i = MEDALS.indexOf(medalOf(ms)); return i === 0 ? null : MEDALS[(i < 0 ? MEDALS.length : i) - 1]; };       // the one above; null = there is nothing better
// how much is missing: hundredths, rounded up, so that it never says 0.00 while something is missing
export const missing = (ms) => { const n = nextOf(ms); return n && good(ms) ? Math.ceil((Math.round(ms) - n.ms) / 10) / 100 : null; };
export const secs = (m) => (m.ms / 1000).toFixed(1);

export class Medals {
  constructor(o = {}) { this.d = {}; this.s = null; try { this.s = o.store || localStorage; const q = JSON.parse(this.s.getItem(KEY) || '{}'); for (const k in q) if (good(q[k] && q[k].ms)) this.d[k] = { ms: Math.round(q[k].ms), when: +q[k].when || 0 }; } catch (e) { this.d = {}; } }
  save() { try { if (this.s) this.s.setItem(KEY, JSON.stringify(this.d)); } catch (e) { /* private window: kept until the page is closed */ } }
  best(name) { const q = this.d[keyOf(name)]; return q ? q.ms : null; }
  of(name) { return medalOf(this.best(name)); }
  // a finished lap. bad = the lap does not count, help = driven with driving help. Returns { medal: of this lap, won: true only when it is a better medal than this driver ever had, best }
  lap(name, ms, { bad = null, help = 0, when = Date.now() } = {}) {
    ms = Math.round(ms); const k = keyOf(name), r = { medal: null, won: false, best: false }; if (bad || help || !k || !good(ms)) return r; const old = this.best(name), had = medalOf(old), m = r.medal = medalOf(ms); r.won = !!m && (!had || MEDALS.indexOf(m) < MEDALS.indexOf(had)); if (old === null || ms < old) { r.best = true; this.d[k] = { ms, when }; this.save(); } return r;
  }
  // times that were set before there were medals (leaderboard of this device)
  adopt(rows) { let n = 0; for (const r of rows || []) { const k = keyOf(r.name); if (k && !r.help && good(r.ms) && !(this.best(r.name) <= r.ms && this.best(r.name) !== null)) { this.d[k] = { ms: Math.round(r.ms), when: r.when || 0 }; n++; } } if (n) this.save(); return n; }
  wipe() { this.d = {}; this.save(); }
}

// ------------------------------------------------------------------ pictures: a flat disc with a rim; not won yet = only the ring
export function disc(m, on = true, size = '1em') {
  const st = `style="width:${size};height:${size};display:inline-block;vertical-align:-.16em;flex:none"`; if (!on) return `<svg viewBox="0 0 24 24" ${st}><circle cx="12" cy="12" r="9.6" fill="rgba(10,12,14,.25)" stroke="${m.col}" stroke-opacity=".75" stroke-width="1.7"/></svg>`;
  return `<svg viewBox="0 0 24 24" ${st}><circle cx="12" cy="12" r="10.6" fill="${m.col}"/><circle cx="12" cy="12" r="7.6" fill="none" stroke="${m.dark}" stroke-opacity=".7" stroke-width="1.3"/>${m.id === 'plan' ? `<path d="M8.4 12.3l2.6 2.6 4.8-5.4" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>` : `<path d="M12 7.6l1.35 2.9 3.15.36-2.33 2.15.63 3.1L12 14.55 9.2 16.1l.63-3.1L7.5 10.86l3.15-.36z" fill="${m.dark}" fill-opacity=".75"/>`}</svg>`;
}
// next to a name: the best medal of this driver, or nothing
export const badge = (M, name) => { const m = M.of(name); return m ? `<span class="md1" title="${m.name}" style="margin-left:.45em">${disc(m)}</span>` : ''; };
const lapT = (ms) => { const c = Math.round(ms / 10), s = (c % 6000 / 100).toFixed(2); return c < 6000 ? s : `${Math.floor(c / 6000)}:${s.padStart(5, '0')}`; };
// right-hand side of the pit screen: all four with their times, won ones filled, and what is missing for the next one
export function box(M, name) {
  const b = M.best(name), have = MEDALS.indexOf(medalOf(b)), i0 = have < 0 ? 9 : have, n = nextOf(b), row = MEDALS.slice().reverse().map((m) => { const on = MEDALS.indexOf(m) >= i0; return `<span style="display:flex;flex-direction:column;align-items:center;gap:calc(var(--k)*7px);flex:1">${disc(m, on, 'calc(var(--k)*46px)')}<b style="font:800 calc(var(--k)*27px)/1 InterT,InterX,sans-serif">${secs(m)}</b><span style="font-size:calc(var(--k)*22px);font-weight:500;color:rgba(255,255,255,.82);white-space:nowrap">${m.name}</span></span>`; }).join('');
  return `<h3 class="mdh">Medals</h3><div class="mdr" style="display:flex;padding-top:calc(var(--k)*6px)">${row}</div><div class="${b === null ? 'mdh' : 'mdn'}" style="margin-top:calc(var(--k)*14px);font-size:calc(var(--k)*25px);font-weight:500;color:rgba(255,255,255,.86)">${b === null ? 'For one clean lap, also in a race.' : `Your record ${lapT(b)}: ${!n ? 'all medals won' : `${missing(b).toFixed(2)} s to ${n.name.toLowerCase()}`}`}</div>`;
}
// after the lap: one quiet line below the lap time. ms = that lap
export const line = (m, ms) => `${disc(m, true, '1.25em')}<span>${m.id === 'plan' ? `${Math.round(ms) < m.ms ? 'Faster than' : 'As fast as'} the perfect lap` : m.name + ' medal'}</span>`;
