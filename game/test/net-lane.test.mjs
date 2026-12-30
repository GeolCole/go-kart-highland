// A kart is put into its lane (hold B on the lap back, not home in time, back after a dead line) while others wait in the entry or stand in the lanes: it must stand there, not behind the last one in the entry (until 30 Dec: 37 m away).
// node test/net-lane.test.mjs
import { Race, makeField } from '../src/race.js'; import { Yard, spot, LANES } from '../src/yard.js'; import { PART as P } from '../src/raceday.js';
const make = () => { const r = new Race({ karts: makeField({ people: [{ name: 'Me' }], count: 6, level: 'mixed', seed: 3 }), day: { yard: new Yard(), leads: true, seats: Array.from({ length: 6 }, (_, i) => ({ lane: 1 + i % 3, place: 1 + (i / 3 | 0) })) }, mode: 'race', laps: 1, seed: 3, me: 0 }); return r; };
let bad = 0; const T = (name, Z, lane, place, want) => { const r = make(), D = r.day; for (let i = 1; i < r.n; i++) { D.K[i].gone = true; } Z.forEach((z, i) => { const w = D.K[i + 1]; w.gone = false; w.p = z.p; w.pz = 1; w.v = 0; w.lane = z.lane || 0; w.place = z.place || 0; r.karts[i + 1].kart.place(z.x, z.y, z.h, 0); });
  const o = spot(lane, place), a = D.behind(0, lane, place), back = Math.hypot(a.x - o.x, a.y - o.y), ok = Math.abs(back - want) < .06; if (!ok) bad++; console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}: ${back.toFixed(2)} m behind the painted place (${want.toFixed(2)})`); };
const at = (l, p, back = 0) => { const o = spot(l, p); return { x: o.x - back * Math.cos(o.h), y: o.y - back * Math.sin(o.h), h: o.h }; };
T('lane empty', [], 3, 3, 0);
T('one waits in the entry, in line with the lane', [{ p: P.in, x: -53.7, y: 22.1, h: 2.7 }], 3, 3, 0);
T('two wait there', [{ p: P.in, x: -53.7, y: 22.1, h: 2.7 }, { p: P.in, x: -52.2, y: 22.9, h: 2.7 }], 3, 2, 0);
T('the one in front stands 40 cm too far back', [{ p: P.parked, lane: 3, place: 2, ...at(3, 2, .4) }], 3, 3, 2.15 - (2.04 - .4));
T('somebody stands on this place', [{ p: P.parked, lane: 2, place: 2, ...at(2, 2) }], 2, 2, 2.15);
T('two stand there, one on the next place', [{ p: P.parked, lane: 2, place: 2, ...at(2, 2) }, { p: P.parked, lane: 2, place: 3, ...at(2, 3) }], 2, 2, 2.04 + 2.15);
T('one rolls up 5 m behind', [{ p: P.in, lane: 2, place: 4, ...at(2, 2, 5) }], 2, 2, 0);
console.log(bad ? `${bad} FAILED` : 'all good'); process.exit(bad ? 1 : 0);
