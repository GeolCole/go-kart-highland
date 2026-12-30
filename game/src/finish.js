// The finish as everybody at the track sees it: when the chequered flag is waved (gfx/people.js has the person with the flag) and what the screen on the arch shows from the first finisher on (arch.js draws it).
// Both are read from the race object alone, so they are the same in the race day, the quick race, with two players and on every page online. Nothing of it is sent.
import { L } from './track.js'; import { fmt } from './hud.js';
// the flag is up when the first one is 55 m before the line on his last lap (4 to 5 s) and comes down 2.5 s after the last one; a page of the screen stays for 5 s
export const BEFORE = 55, AFTER = 2.5, STAY = 5;
const gone = (r, i) => !!(r.gone && r.gone[i] || r.day && r.day.K[i].gone), clock = (r) => r.t - (r.t0 || 0);
// true = it is waved, false = it is held rolled up (every race, from the grid on), null = nobody stands there (alone on the track, qualifying, start page). Whoever has left, or is still out when the time is up, is not waited for
export function flag(r) {
  if (!r || r.mode !== 'race') return null; if (r.phase === 'race') { const S = r.laps * L - BEFORE; for (let i = 0; i < r.n; i++) if (r.S[i] > S && !gone(r, i)) return true; return false; }
  if (r.phase !== 'flag' && r.phase !== 'over') return false; let last = -1e9, out = false; for (let i = 0; i < r.n; i++) { const q = r.karts[i]; if (q.done) last = Math.max(last, q.time - q.penalty); else if (!gone(r, i)) out = true; }
  return out && r.phase === 'flag' || clock(r) - last < AFTER;
}
// From the first finisher on, one line for every kart: { p: place, n: name, t: time of the first one or the gap to him, me, dim, at: when he came past the line }. A place that is still open has only its number, so the list fills up line by line. Before that null.
// me = numbers of the drivers at this screen, off = the result as the server gives it
export function order(r, me = [], off = null) {
  if (!r || r.mode !== 'race' || r.phase !== 'flag' && r.phase !== 'over') return null; const end = r.phase === 'over', A = [];
  for (const q of off || r.results()) { const t = q.time || null; if (t === null && gone(r, q.i)) continue; const known = t !== null || end;
    A.push({ p: q.place, n: known ? q.name : '', t: t === null ? end ? 'not finished' : '' : q.place === 1 ? fmt(t) : q.down > 0 ? `${q.down} lap${q.down > 1 ? 's' : ''}` : q.gap === null ? '' : `+${q.gap.toFixed(2)}`, me: known && me.includes(q.i), dim: t === null, at: t === null ? null : t - (q.penalty || 0) }); }
  return A;
}
// The n lines that the screen shows now. More karts than lines: whole pages, only those on which somebody is through already. A page that gets its first finisher comes up at once, and so does the page of a driver at this screen when he crosses the line; from there on they take turns. The last page is always full
export function page(r, A, n) {
  if (A.length <= n) return A; const P = [], k = (i) => Math.floor(i / n); let at = -1, from = 0; A.forEach((q, i) => { if (q.at === null) return; const p = P.find(p => p.k === k(i)); if (!p) P.push({ k: k(i), at: q.at }); else p.at = Math.min(p.at, q.at); }); if (!P.length) return A.slice(0, n);
  P.forEach((p, i) => { if (p.at > at) { at = p.at; from = i; } }); A.forEach((q, i) => { if (q.me && q.at !== null && q.at >= at) { at = q.at; from = P.findIndex(p => p.k === k(i)); } });
  const a = Math.min(n * P[(from + Math.floor(Math.max(0, clock(r) - at) / STAY)) % P.length].k, A.length - n); return A.slice(a, a + n);
}
