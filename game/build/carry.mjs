// how much later you reach a point when you leave a section 1 m/s slower than the plan
import { Kart, DT } from '../src/physics.js'; import { PlanDriver } from '../src/auto.js'; import { plan, planAt, L } from '../src/track.js';
const run = (s, dv, D) => { const k = new Kart({ walls: false }); k.reset(s); k.z[3] += dv; const d = new PlanDriver(), S0 = k.loc.S; while (k.loc.S - S0 < D && k.t < 30) { d.drive(k); k.step(); } return k.t; };
for (const s of [98, 156, 204, 258, 336, 389, 440, 545, 600]) console.log(s, 'v plan', (planAt(plan.v, s) * 3.6).toFixed(1), 'cost per -1 m/s until +50, +100, +200 m:', [50, 100, 200].map(D => (run(s, -1, D) - run(s, 0, D)).toFixed(3)).join(' '), ' -2 m/s:', (run(s, -2, 100) - run(s, 0, 100)).toFixed(3));
