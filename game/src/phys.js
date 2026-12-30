// THE ONE PLACE that decides which kart physics the whole game uses. Everything imports from here; to try another model change the file name below (physics.js = the older one with one tyre per axle).
export * from './physics4.js';
// Is he stuck? Not moving at all, or hardly moving (below v m/s) with tyres or a kart at his side. Somebody who only pulls away gently, out of the lane or after a stop, is not
export const stands = (k, dt, v) => { k.held = k.contact ? .5 : Math.max(0, (k.held || 0) - dt); return k.v < (k.held > 0 ? v : .25); };
