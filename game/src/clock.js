// The lap timer: what stands at the top left while somebody drives against the clock. Only what it says (hud.js draws it), runs in node for the tests.
// Tenths while the lap runs. At the end of every bend the gap to the own best lap. At the line the finished time stands still for three seconds, with the gap (not when it already stands large in the middle of the picture). A lap that does not count is grey and says why.
import { fmt, sgn } from './hud.js';
import { SEC } from './coach.js';
import { L } from './track.js';

export const HOLD = 3; const tenth = (t) => fmt(Math.floor(t * 10 + 1e-6) / 10, 1), tone = (d) => d <= -.005 ? 1 : d < .3 ? 0 : 2;      // 1 faster, 0 nearly equal, 2 slower
export class Clock {
  constructor() { this.v = { t: '', grey: false, gap: '', tone: 0, why: '', no: false, rows: [], key: '' }; this.clear(); }
  clear() { this.gap = null; this.end = null; this.hold = 0; this.runs = []; this.cor = -1; }
  // an event of the game (lap, sec, corner, start, hand). best and bestRec are those of the list that the driver is on: with driving help or without
  on(e, g, shown = false) { // shown = the finished lap stands in the middle of the picture
    if (e.k === 'sec') { const B = g.bestRec, b = SEC[e.i].b; this.gap = B && !g.clean.why && b < L - 1 ? g.rec.timeAt(b) - B.timeAt(b) : null; }
    else if (e.k === 'lap') { const l = e.lap, was = e.prev; this.gap = null; this.hold = shown ? 0 : HOLD; this.end = shown ? null : { t: l.t, bad: l.bad || '', d: was === null || was === undefined ? null : l.t - was }; }
    else if (e.k === 'corner') { const t = e.q.t, m = this.runs.length ? Math.min(...this.runs) : null; this.hold = 1e9; this.end = { t, bad: '', d: m === null ? null : t - m }; this.runs.push(t); }
    else if (e.k === 'start' || e.k === 'hand') this.gap = null;
  }
  // o.last, o.best: other values than the game's own (family challenge); o.why: other reason ('' = the lap counts)
  look(g, dt, o = {}) {
    const v = this.v, c = g.kind === 'corner', t = g.lapTime; if (c && g.cor && g.cor.i !== this.cor) { this.clear(); this.cor = g.cor.i; } else if (!c && this.cor >= 0) this.clear();
    if (c) { if (!g.done) { this.hold = 0; this.end = null; } } else if (this.hold > 0) { if (!g.paused) this.hold -= dt; if (this.hold <= 0 || t === null) { this.hold = 0; this.end = null; } }
    const E = this.end, a = g.laps, z = a.length && a[a.length - 1].kind !== 'race' ? a[a.length - 1] : null, last = o.last !== undefined ? o.last : c ? this.runs.length ? this.runs[this.runs.length - 1] : null : z ? z.t : null, best = o.best !== undefined ? o.best : c ? this.runs.length ? Math.min(...this.runs) : null : g.best;
    const why = E ? E.bad : o.why !== undefined ? o.why : c || t === null ? '' : g.clean.why || '', d = why ? null : E ? E.d : this.gap; v.t = E ? fmt(E.t) : t === null ? '0.0' : tenth(t); v.grey = !!why || !E && t === null; v.gap = d === null || d === undefined ? '' : sgn(d); v.tone = d === null || d === undefined ? 0 : tone(d); v.why = why || (!E && !c && t === null ? 'starts at the line' : ''); v.no = !!why && o.why === undefined;      // no: the lap does not count, and why (the reasons of the family challenge and of the way back mean something else)
    v.rows.length = 0; if (last !== null && last !== undefined) v.rows.push(['Last', fmt(last), !!(o.last === undefined && !c && z && z.bad)]); if (best !== null && best !== undefined) v.rows.push(['Best', fmt(best), false]);
    v.big = !!E; v.key = `${v.t}|${v.gap}|${v.why}|${v.grey}|${v.big}`; for (const r of v.rows) v.key += `|${r[1]}${r[2]}`; return v;
  }
}
