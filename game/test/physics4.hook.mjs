// node --import ./test/physics4.hook.mjs <file>: every import of src/physics.js (also through src/phys.js) gets the four-wheel model instead. For tests while the game itself is not switched yet
import { registerHooks } from 'node:module';
registerHooks({ resolve(spec, ctx, next) { const r = next(spec, ctx); return r.url.endsWith('/src/physics.js') && !(ctx.parentURL || '').endsWith('physics4.test.mjs') ? { ...r, url: r.url.replace('/src/physics.js', '/src/physics4.js') } : r; } });
