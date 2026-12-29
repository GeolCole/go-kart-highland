// The driving line as numbers for the Python tools: work/track_line.json
import { plan, N, L } from '../src/track.js'; import { writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
const A = (a) => Array.from(a, v => +v.toFixed(3)); writeFileSync(fileURLToPath(new URL('../work/track_line.json', import.meta.url)), JSON.stringify({ plan: [A(plan.x), A(plan.y), A(plan.v)], N, L }));
