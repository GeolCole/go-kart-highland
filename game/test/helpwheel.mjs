// Driving help with a steering wheel: the same clumsy person with a gamepad and with a wheel, on every step of the help
import { run } from './walls.mjs';
const P = { delay: .26, timing: 1.6, tremor: .03, early: .2 }, steps = (process.argv[2] || '0,1,2,3').split(',').map(Number), seeds = (process.argv[3] || '3,8').split(',').map(Number);
for (const h of steps) for (const kind of ['pad', 'wheel']) { let c = 0, L = []; for (const s of seeds) { const r = run(kind, s, 2, { ...P, lead: kind === 'wheel' ? 0 : .05 }, h); c += r.C.length; L.push(...r.t); } console.log(`help ${h} ${kind.padEnd(5)}: laps ${L.map(x => x.toFixed(1)).join(' ')}   contacts ${c}`); }
