import { Kart } from '../src/phys.js'; import { PlanDriver, run, EV, pedals } from './driver.js'; import { writeFileSync } from 'node:fs';
const k = new Kart({ walls: false }); k.reset(0); const r = run(k, new PlanDriver(pedals(EV)), 2, { every: 4 }); writeFileSync(new URL('../tmp/js.json', import.meta.url), JSON.stringify(r.log));
