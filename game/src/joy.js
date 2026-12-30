// After the flag: on the lap back and in the lane the first three are happy now and then (a fist in the air, a pat on the helmet, both arms once they stand); everybody else lifts a hand once, soon after the flag, when there is such a movement ('wave', driver.js).
// Nobody takes a hand off the wheel in a bend or between the tyres of the pits: only where the road stays straight as long as the movement lasts (about a quarter of the lap), or when he stands.
// Computer drivers and the karts of the persons at this screen; whoever drives somewhere else (online) sends his own. Cost: a counter for each kart and picture
import { CLIPS } from './driver.js'; import { planH, wrapA, L } from './track.js';
const WAVE = CLIPS.includes('wave'), LONG = 2.2, BEND = .3;
export const straight = (k) => { if (k.pz || Math.abs(k.z[6]) > .08) return false; const s = k.loc.s, h = planH(s), m = Math.max(k.v, 4) * LONG; for (let d = 3; d < m + 3; d += 3) if (Math.abs(wrapA(planH((s + d) % L) - h)) > BEND) return false; return true; };
export class Joy {
  constructor(rnd = Math.random) { this.rnd = rnd; this.r = null; this.T = []; }
  // r = the race object of the race itself, mine = karts of the persons here. Every kart has a clock of its own that begins with its flag
  frame(dt, r, mine) {
    if (!r || r.mode !== 'race') return; if (this.r !== r) { this.r = r; this.T.length = 0; } const T = this.T, R = this.rnd;
    for (let i = 0; i < r.n; i++) {
      const q = r.karts[i]; if (!q.done || q.kind !== 'ai' && !mine.includes(i)) continue; if (T[i] === undefined) { T[i] = 6 + 5 * R(); continue; } if (T[i] < 0 || (T[i] -= dt) > 0) continue; const stands = q.kart.v < .5; if (!stands && !straight(q.kart)) { T[i] = .2; continue; }
      const p = r.results().findIndex(x => x.i === i); if (p > 2 || p < 0) { T[i] = -1; if (WAVE && !stands) q.body.cheer('wave'); continue; } const u = R(); if (stands) { q.body.cheer(u < .4 ? 'both' : u < .7 ? 'tap' : 'fist'); T[i] = 11 + 8 * R(); } else { q.body.cheer(WAVE && u < .5 ? 'wave' : u < .8 ? 'fist' : 'tap'); T[i] = 9 + 7 * R(); }
    }
  }
}
