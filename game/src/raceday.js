// The day of a race, from the pits back into the pits: which part of it a kart is in (one number), and everything that concerns several karts at once: who is waved out, both gates, places and end of qualifying, boxes, lights, slow start, lanes.
// Functions without side effects, without imports and without a clock of their own: every page, the server and the tests get the same answer from the same table. race.js uses them; over the network one side decides and all others show it.
//
// The table K is a list with one row for each kart, index = kart. A row needs only the fields its function names:
//   p      part of the day, PART below                         S      race distance in this object (m); in the pits it stands still at -27
//   lane, place   where he stands in the pits, 1..3, 1..8      v      speed (m/s)
//   x, y   place in the game (m), only used in the pits        pz     kart.pz: 0 track, 1 pits, 2 past the gate of the way out
//   tp     when this part began (s)                            t0     when his qualifying lap began (s, NaN = not yet)
//   tw     when he was waved out (s, NaN = not yet)
//   tb     since when he stands in his box or over its line (s, NaN = he does not)          best   time of his qualifying lap (s, null = none)
//   g      1 = ghost for another reason (stands in the way in the pits)                      gone   his driver has left
//   back   1 = drives against the traffic
//   miss   1 = he has missed qualifying (was not off his place 60 s after his wave): last on the grid, nobody waits for him, his lap from the pits leads straight to the grid
// Times are seconds on the clock of the race object, lengths metres.
export const PART = { pits: 0, called: 1, out: 2, warm: 3, quali: 4, set: 5, box: 6, race: 7, back: 8, in: 9, parked: 10 };
// 0 pits: stands in his lane, held, waits for the wave · 1 called: waved, has not moved yet · 2 out: drives out · 3 warm: warm-up lap · 4 quali: qualifying lap · 5 set: lap to the grid · 6 box: stands in his box, ghost
// 7 race: from the lights to his flag · 8 back: lap back · 9 in: drives to a lane · 10 parked. 0 to 6 = first race object, 7 to 10 = second one
export const LAP = 601.2874, NOSE = .992, POLE = 15, HOLD = -27;                // length of a lap; nose in front of the kart's middle; the pole of the way in crosses the track so far after the line; distance of a kart in the pits
export const RULE = {
  wave0: 1.5, wave: 2,                          // the first wave; at least so long between two
  idle: 10, out: 35, miss: 60,                  // whose turn it is and who does not move is a ghost after `idle`, whoever is still not on the track so long after his wave as well (until he is there); after `miss` in his place he has no qualifying and starts last
  early: 160, own: 140, close: 75, longest: 330,      // nobody is hurried: whoever drives has `early` s from his wave until his timed lap begins, and `own` s for that lap. Past that qualifying closes `close` s after the first has finished; or, if nobody finishes at all, so long after the last wave
  behind: 35, hold: 6,                          // gate of the way out: stays shut while somebody comes within this distance behind the place where the way out joins, but nobody waits longer than `hold`
  near: 90, reach: 34, clear: 120, shut: 60,    // gate of the way in: opens when the first who has finished is this near, but nobody nearer than `reach` who can no longer stop (the pole must not swing out in front of somebody who has just crossed the line), and nobody who still races is `clear` behind him; shuts again when somebody who races is within `shut`
  show: 60, one: 30, two: 10,                   // own box: shown from here, metres with one decimal, with two
  deep: 1.2, short: 5, side: .5, turn: 12, stand: .4,      // in the box: so far behind the line at most (up to `short` he has stopped too early), so far to the side, so many degrees, standing so long
  think: 8, skew: 3,                            // over the line or short of the box he counts as standing there only after so long (time to read the figure and to roll), beside the box or crooked after so long. The marshals put him straight, at no cost
  free: .15, past: 4,                           // so far over the line costs nothing; further than `past` it is not his box any more
  slow0: .5, slowM: .5, slowMax: 2.5,      // slow start for whoever is over his line: throttle shut for slow0 + slowM for each metre. Whoever had to be put into his box has no advantage from it, so it costs nothing
  all: 2.5, way: 150, last: 20, limit: 100,     // lights begin: so long after all stand; everybody who is on his lap to the grid has `way` s for it; somebody who is not even on the track is waited for so long after the last but one stands, at most so long after qualifying has closed
  finish: 150, home: 150, park: 75,             // the race is over so long after the flag, whoever still drives keeps his lap until then; whoever is not in a lane so long after the last one has finished is put there; whoever has come in through the gate has so long for the way to his lane
};
const P = PART, D2R = Math.PI / 180, mod = (x) => { x %= LAP; return x < 0 ? x + LAP : x; };

// ================================================================ pits
// where they stand at the beginning when nobody has driven yet: lanes filled from the front, never all the same. own = { lane, place } of the first kart (the player's), default front of the right lane. -> [{ lane, place }]
export function seats(n, seed = 1, own = null) {
  let s = (seed * 2654435761) >>> 0; const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const o = own ? { lane: own.lane, place: own.place } : { lane: 3, place: 1 }, N = [0, 0, 0, 0], out = [o], w = [0, .7 + .6 * rnd(), .8 + .6 * rnd(), 1 + .5 * rnd()]; N[o.lane] = o.place; const front = []; for (let p = 1; p < o.place; p++) front.push({ lane: o.lane, place: p });
  while (out.length < n && front.length) out.push(front.shift()); while (out.length < n) { let b = 0, m = 1e9; for (let l = 3; l > 0; l--) { const q = (N[l] + 1) / w[l]; if (N[l] < 8 && q < m) { m = q; b = l; } } out.push({ lane: b, place: ++N[b] }); }
  const rest = out.slice(1); for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; } return [o, ...rest];
}
// who leaves after whom: the right lane from front to back, then the middle one, then the left one. Only those who still wait. (p, lane, place, gone) -> [index]
export function order(K) { const o = []; for (let i = 0; i < K.length; i++) if (K[i].p === P.pits && !K[i].gone) o.push(i); return o.sort((a, b) => K[b].lane - K[a].lane || K[a].place - K[b].place || a - b); }
// whom does the marshal wave out now? last = { i, t } of the wave before (null = none yet). He waits until that one has moved, but not longer than `idle`; and while he stands again on his way out, until he is a ghost.
// The next lane only when the one before is empty, that means past its front: otherwise two meet where the lanes join. For both twice `idle` at most. (p, lane, place, x, y, v, g, pz, gone) -> index or -1
export function wave(K, t, last = null) {
  const q = last && K[last.i]; if (last ? t < last.t + RULE.wave || !q.gone && q.p === P.called && t < last.t + RULE.idle : t < RULE.wave0) return -1; const o = order(K); if (!o.length) return -1;
  if (last && t < last.t + 2 * RULE.idle) { if (!q.gone && !q.g && q.p === P.out && q.v < .4) return -1; for (const w of K) if (!w.gone && !w.g && w.pz === 1 && (w.p === P.called || w.p === P.out) && w.lane !== K[o[0]].lane && w.y < 66.5) return -1; }
  return o[0];
}
// waved so long ago and still not moved: no qualifying for him, whatever he does later (then keep it in the row as miss = 1). (p, tp, miss)
export const missed = (q, t) => !!q.miss || q.p === P.called && t >= q.tp + RULE.miss;
// waved and not off within `idle` seconds, or lost on the way out: ghost until he is on the track, the others drive through him. (p, tp, tw)
export const asleep = (q, t) => q.p === P.called ? t >= q.tw + RULE.idle : q.p === P.out && (q.tp >= q.tw + RULE.idle || t >= q.tw + RULE.out);
// gate of the way out. was = what this function said the last time ({ want, t }: t = since when somebody waits in front of it), null at the beginning. (p, pz, x, y, S, v, gone) -> { want: 0 | 1, t }
export function gateOut(K, t, was = null) {
  let near = false, mouth = false, busy = false; for (const q of K) { if (q.gone) continue; if (q.pz === 2) mouth = true; else if (q.pz === 1) { if (q.x > -46 && q.y > 66) { near = true; if (q.x > -38.4) mouth = true; } } else if (q.p >= P.warm && q.p <= P.race && q.v > 1.5) { const s = mod(q.S); if (s > LAP + HOLD - RULE.behind && s < LAP + HOLD + 4) busy = true; } }
  const open = was && was.want; if (mouth && open) return { want: 1, t: NaN }; if (!near && !mouth) return { want: 0, t: NaN }; const t0 = was && was.t === was.t ? was.t : t; return { want: !busy || t - t0 >= RULE.hold ? 1 : 0, t: t0 };
}
// metres from a kart on the track to the pole of the way in
export function toPole(S) { const d = mod(POLE - S); return d > LAP - 8 ? d - LAP : d; }
// gate of the way in on the lap back: out across the track for whoever has finished, always shut for whoever still races. Nobody waits for a racer who stands or drives against the traffic (back = 1), unless he is right at the pole. was = what it was the last time. (p, S, v, x, y, back, gone) -> 0 | 1
export function gateIn(K, was = 0) {
  let f = 1e9, r = 1e9, left = 0, mouth = false, close = false; for (const q of K) { if (q.gone) continue; if (q.p === P.in) { if (q.x > -49.5 && q.y < 34) mouth = true; } else if (q.p === P.back) { const d = toPole(q.S); left++; if (d > -8 && d < RULE.reach && d < 3 + 1.2 * q.v + .2 * q.v * q.v) close = true; if (d > -3 && d < f) f = d; } else if (q.p === P.race) { const d = toPole(q.S); if (Math.abs(d) < 8) r = 0; else if (d > 0 && d < r && q.v > 1.5 && !q.back) r = d; } }
  if (was) return r >= 35 && (mouth || left && (r > RULE.shut || f < 15)) ? 1 : 0; return left && !close && f < RULE.near && r > f + RULE.clear ? 1 : 0;
}
// the lane marshal (c) points to: the one with most room, the right one first when two have the same. taken = karts that stand there besides those of the table, [_, lane 1, lane 2, lane 3]. (p, lane, gone; `lane` = lane he has been given or stands in) -> 1..3
export function lane(K, taken = null) { const c = [0, 0, 0, 0]; for (const q of K) if ((q.p === P.in || q.p === P.parked) && !q.gone && q.lane) c[q.lane]++; let b = 3; for (let l = 3; l > 0; l--) { if (taken) c[l] += taken[l]; if (c[l] < c[b]) b = l; } return b; }
// who has to be put into a lane now so that the next race can begin. tl = when the last one has finished (or the race was closed), NaN = not yet. (p, gone) -> [index]
export const homeAt = (w, tl) => w.gone || w.p >= P.parked ? Infinity : w.p === P.in ? Math.max(tl, w.tp) + RULE.park : tl + RULE.home;      // the moment (s) at which kart w is put into a lane; NaN as long as nobody has finished
export function home(K, t, tl) { const o = []; for (let i = 0; i < K.length; i++) if (t >= homeAt(K[i], tl)) o.push(i); return o; }

// ================================================================ who touches whom
export const ghost = (q) => q.p === P.box || !!q.g;
// do these two karts feel each other? Not whoever stands in his box, and not one who has finished with one who still races. (p, g)
export const solid = (a, b) => !ghost(a) && !ghost(b) && (a.p === P.race ? b.p === P.race || b.p < P.race : b.p === P.race ? a.p < P.race : true);

// ================================================================ qualifying
// is qualifying over? tw = when the last one was waved out. A slow driver keeps his lap: nobody is cut off as long as he is within his own time. (p, tp, tw, t0, best, miss, gone) -> true | false
export function closed(K, t, tw) {
  let all = true, first = Infinity, wait = false, busy = false; for (const q of K) { if (q.gone) continue; if (q.best !== null && q.best !== undefined) first = Math.min(first, q.t0 + q.best); else if (q.p === P.pits) { wait = true; all = false; } else if (!missed(q, t)) { all = false; if (t < (q.p === P.quali ? q.t0 + RULE.own : q.tw + RULE.early)) busy = true; } }
  return all || !busy && t >= first + RULE.close || !wait && t >= tw + RULE.longest;
}
// the order as it stands now. final = nobody can take this place any more: everybody else has finished or is already slower on his lap. over = qualifying is closed. (p, S, t0, best, tp, miss, gone) -> [{ i, place, final }], first place first
export function placing(K, t, over = false) {
  const has = (q) => q.best !== null && q.best !== undefined, o = K.map((_, i) => i).filter(i => !K[i].gone).sort((a, b) => { const A = K[a], B = K[b]; return has(A) && has(B) ? A.best - B.best || a - b : has(A) ? -1 : has(B) ? 1 : (missed(A, t) ? 1 : 0) - (missed(B, t) ? 1 : 0) || (B.S > 0 ? B.S : 0) - (A.S > 0 ? A.S : 0) || a - b; });
  return o.map((i, n) => { const q = K[i]; let f = over || has(q); if (!over && f) for (const j of o) { const w = K[j]; if (j === i || has(w) || missed(w, t)) continue; if (w.p === P.set || w.p === P.box || w.p === P.quali && t - w.t0 >= q.best) continue; f = false; break; } return { i, place: n + 1, final: f }; });
}

// ================================================================ grid
// place j on the grid (0 = first): S and e of a kart whose nose stands exactly at the front line of its box, S counted from the finish line (as race.slot(j))
export const slot = (j) => ({ S: -1.2 - 1.8 * j, e: j % 2 ? .25 : 2.55 });
// the same as a distance in the first object, for a kart whose lap to the grid began at S0: the next time he comes there
export function goal(S0, j) { const s = slot(j).S; return s + LAP * Math.ceil((S0 + RULE.one - s) / LAP); }
// metres from the nose to the front line of his box, below 0 = over it. a = angle to the direction of the track (rad)
export const toLine = (S, goal, a = 0) => goal - S + NOSE * (1 - Math.cos(a));
// how does he stand? d = toLine, side = metres beside the middle of the box, a = angle (rad). -> 0 not there, 1 in the box, 2 over the line, 3 beside it or crooked, 4 short of it
export function inBox(d, side, a) { if (d > RULE.short || d < -RULE.past) return 0; if (d > RULE.deep) return Math.abs(side) < 2 && Math.abs(a) < 1 ? 4 : 0; if (Math.abs(side) > RULE.side || Math.abs(a) > RULE.turn * D2R) return Math.abs(side) < 2 && Math.abs(a) < 1 ? 3 : 0; return d < -RULE.free ? 2 : 1; }
// when do the lights begin (the change to the second object)? They wait for everybody who is on his way to the grid, each has his own time for it. tc = when qualifying was closed (NaN = not yet). (p, tp, tb, gone) -> time, Infinity = not known yet
export function lights(K, tc) { if (!(tc >= 0)) return Infinity; let n = 0, own = 0; const b = []; for (const q of K) if (!q.gone) { n++; if (q.tb === q.tb) b.push(q.tb); else if (q.p === P.set || q.p === P.box) own = Math.max(own, q.tp + RULE.way); } b.sort((a, c) => a - c); if (n && b.length === n) return Math.max(tc, b[n - 1] + RULE.all); let T = tc + RULE.limit; if (n > 1 && b.length >= n - 1) T = Math.min(T, b[n - 2] + RULE.last); return Math.max(T, own, tc); }
// seconds with the throttle shut after the lights have gone out, only for whoever stands over his line. d = toLine at the moment the lights begin; how = inBox() then
export const slow = (d, how) => how !== 2 || d >= -RULE.free ? 0 : Math.min(RULE.slowMax, RULE.slow0 - RULE.slowM * d);
// how long he has to stand before it counts: at once in the box, later over the line or beside it. Computer drivers do not need to read (ai)
export const settle = (how, ai = false) => how === 1 || ai && how === 2 ? RULE.stand : how === 3 ? RULE.skew : ai ? Infinity : RULE.think;

// ================================================================ the part a kart is in
// from the part it was in and what its own page knows about it. f = { pz, S, moved: metres from where he stood when he was waved, over: qualifying is closed or he has missed it, box: inBox() now, still: he has stood long enough (settle), done: he has had his flag or the race is over, ok: kart.stall.ok }
// 0 -> 1 is the marshal's wave, 6 -> 7 the change to the second object: those two are not decided here
export function part(p, f) {
  if (p === P.pits) return p; if (p < P.race) { if (f.pz === 1) return p === P.called && f.moved < .5 ? p : P.out; if (f.pz === 2) return P.out; if (f.over || f.S >= 2 * LAP) return p === P.box ? (f.box ? P.box : P.set) : f.still && f.box ? P.box : P.set; return f.S >= LAP ? P.quali : P.warm; }
  if (p === P.race) return f.done ? P.back : p; if (f.pz !== 1) return p === P.parked ? p : P.back; return p === P.parked || f.ok ? P.parked : P.in;
}
