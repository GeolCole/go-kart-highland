// The beginner of test/clumsy.mjs (what he does is described there), without any import, so that the browser test (fx/s_arrows.cjs) can use the same person
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const Body = ({ PH, plan, planAt, planH, wrapA, L, B, M, DS }) => {
const at = (A, s) => { const x = (((s % L) + L) % L) / DS, i = Math.floor(x) % M; return A[i] + (A[(i + 1) % M] - A[i]) * (x - Math.floor(x)); };
// middle of the road at s, as a point on the ground
const mid = (s) => { const e = (at(B.lo, s) + at(B.hi, s)) / 2, h = planH(s); return [planAt(plan.x, s) - Math.sin(h) * e, planAt(plan.y, s) + Math.cos(h) * e]; };

return class Clumsy {
  constructor(seed = 1, o = {}) { this.R = seed * 7919 + 13; for (let i = 0; i < 5; i++) this.rnd(); Object.assign(this, { delay: .25 + .05 * this.rnd(), look: .6 + .4 * this.rnd(), over: 1.2 + .1 * this.rnd(), miss: .12, jitter: 3, speed: 600, belief: 80 }, o); this.q = []; this.t = 0; this.next = 0; this.P = 0; this.to = 0; this.key = 0; this.off = 0; }
  // somebody who throws the stick about without looking (a small child): full left, straight or full right for .25 to .75 s each
  wild() { if (this.t >= this.next) { this.next = this.t + .25 + .5 * this.rnd(); this.to = [-1, 0, 1][Math.floor(this.rnd() * 3)] * 140; } }
  rnd() { this.R = (this.R * 1103515245 + 12345) & 0x7fffffff; return this.R / 0x7fffffff; } gauss() { return Math.sqrt(-2 * Math.log(Math.max(1e-9, this.rnd()))) * Math.cos(6.2831853 * this.rnd()); }
  // the wheel he wants, share of full lock, + = left: the arc from where he was a moment ago to the middle of the road some way ahead
  want(k, dt) {
    const z = k.z; this.q.push([z[0], z[1], z[2] + Math.atan2(z[4], Math.max(z[3], 2)), Math.max(z[3], 2), k.loc.s]); if (this.q.length > 60) this.q.shift(); const o = this.q[Math.max(0, this.q.length - 1 - Math.round(this.delay / dt))], [x, y, h, u, s] = o, [tx, ty] = mid(s + u * (this.look + this.delay * .5) + 1.5), dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy), al = wrapA(Math.atan2(dy, dx) - h), kap = 2 * Math.sin(clamp(al, -1.4, 1.4)) / Math.max(d, 2);
    return clamp(kap * (1.07 + .0085 * u * u) / (PH.gripAngle(u) * 1.18), -1.2, 1.2);              // what such a radius needs at this speed, roughly as he knows it from the last corners
  }
  thumb(k, dt) { this.t += dt; const w = this.want(k, dt); if (this.crazy) this.wild(); else if (this.t >= this.next) { this.next = this.t + .15 + .2 * this.rnd(); this.to = clamp(w * this.over * (1 + this.miss * this.gauss()) * this.belief, -140, 140); } const m = this.speed * dt; this.P += clamp(this.to - this.P, -m, m); return -(this.P + this.jitter * this.gauss() * .4); }
  // keys: a press of 80 to 200 ms, longer when he wants more; long corners are a row of presses. x = where the steering stands now (+ = right)
  keys(k, dt, x) { this.t += dt; if (this.crazy) { this.wild(); return Math.sign(this.to); } const w = -this.want(k, dt) * this.over; if (this.t >= this.next) { const d = w * (1 + this.miss * this.gauss()) - x * .9; if (this.key && Math.sign(d) !== this.key) { this.key = 0; this.next = this.t + .08 * this.rnd(); } else if (Math.abs(d) > .16) { this.key = Math.sign(d); this.next = this.t + clamp(.08 + .14 * Math.abs(d), .08, .2); } else { this.key = 0; this.next = this.t + .08; } } return this.key; }
}
};
export const make = (X, seed, o) => new (Body(X))(seed, o);
