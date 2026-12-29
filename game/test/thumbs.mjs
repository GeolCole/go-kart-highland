// People with two thumbs on the glass of a phone, for the tests of the touch controls (touch.test.mjs in node, fx/s_touch.cjs in a browser). People(modules of the game) gives { Person, Hands }.
export function People({ Human, PH, plan, planAt, planH, wrapA, LEN, curve, travel }) {
// ------------------------------------------------------------------ a person with two thumbs on the glass. When to lift and to brake comes from Human (auto.js). Steering happens in points of thumb travel, because that is what
// a thumb does: he sees late where the kart goes (delay = his reaction, lag = glass and screen), wants a wheel angle and moves the thumb as far as he thinks is right. It sticks a little to the glass (stick), trembles (jitter), misses
// by a share of the way (miss), and he does not know exactly where the middle is (drift). know: 1 = knows this stick, 0 = believes that it is a straight line; how far full lock is he finds out while driving (B, starts at 80 points: he turns further when the kart turns less than he wanted). nerve: how strongly he corrects
const turnOf = PH.planSteer || ((s) => planAt(plan.steer, s)), clamp = (x, a, b) => x < a ? a : x > b ? b : x, inv = (w, sens, f = curve) => { let a = 0, b = travel(sens); const y = Math.abs(w); for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (f(m, sens) < y) a = m; else b = m; } return Math.sign(w) * (y < 1e-3 ? 0 : (a + b) / 2); };
class Person extends Human {
  constructor(o = {}) { super({ delay: .175, lag: .05, tremor: 0, timing: .6, trig: 40, know: .7, nerve: 1.25, stick: 4, jitter: 5, miss: .07, drift: 4, speed: 700, sens: 1, ...o }); this.P = this.gn = this.jn = this.dn = 0; this.B = 80; this.go = false; }
  steer(k, dt) {
    const z = k.z, s = k.loc.s, u = Math.max(z[3], 2), D = this.delay + this.lag; this.q.push([k.loc.e, wrapA(z[2] - planH(s)), z[5] - planAt(plan.r, s)]); const n = Math.round(D / dt), o = this.q[Math.max(0, this.q.length - 1 - n)]; if (this.q.length > 60) this.q.splice(0, 20);
    const T = D * .9, ep = o[1] + o[2] * T * .5, e = o[0] + u * (o[1] * T + .25 * o[2] * T * T) - this.wo, sa = s + (.05 + .5 * dt) * u, vp = planAt(plan.v, sa), ge = (PH.a + PH.b) * planAt(plan.r, sa) / vp, qv = Math.min(1.1, u / vp), w = clamp((ge + (turnOf(sa) - ge) * qv * qv - this.nerve * (.055 * clamp(e, -1.5, 1.5) + .34 * ep + .02 * o[2])) / (PH.gripAngle(z[3]) * 1.18), -1, 1);
    const real = z[6] / (PH.gripAngle(z[3]) * 1.18), old = this.w0 ? this.w0.shift() : 0; (this.w0 ||= new Array(n).fill(0)).push(w); if (Math.abs(old) > .3) this.B = clamp(this.B + .6 * dt * this.B * Math.sign(old) * clamp(old - real, -.4, .4), 50, 170);
    const f = Math.sqrt(dt); this.gn += -this.gn * dt / .35 + this.miss * Math.sqrt(2 / .35) * f * this.gauss(); this.jn += -this.jn * dt / .08 + this.jitter / 2 * Math.sqrt(2 / .08) * f * this.gauss(); this.dn += -this.dn * dt / 2 + this.drift * f * this.gauss();
    const want = clamp((this.know * inv(w, this.sens, this.curve) + (1 - this.know) * this.B * w) * (1 + this.gn), -150, 150), d = want - this.P; if (Math.abs(d) > this.stick) this.go = true; if (this.go) { const m = this.speed * dt; this.P += clamp(d * (1 - Math.exp(-dt / .035)), -m, m); if (Math.abs(d) < 1) this.go = false; } return -(this.P + this.jn * (this.go ? 1 : .6) + this.dn);
  }
  // snap: his throttle knows only on and off, so the half lift of turn 1 becomes a shorter whole one (as KeyHuman does it, keyboard.test.mjs)
  aim(l) { const o = this.lap; super.aim(l); if (this.snap && o !== this.lap) for (const m of this.marks) if (m.q !== undefined) { const c = (m.a + m.f) / 2, w = (m.f - m.a) * .3; m.a = c - w; m.f = c + w; delete m.q; } }
  // lift and brake as Human does them, written as what the other thumb wants: 't', 'b' or nothing, and how much throttle
  foot(k) { const s = k.loc.s, v = k.z[3]; this.aim(Math.floor((k.loc.S + 5) / LEN)); let th = 1, br = 0; for (const m of this.marks) { if (s > m.a && s < m.f) th = m.q !== undefined ? m.q : 0; if (m.on !== undefined && s > m.on && s < m.off) br = 1; } if (s < 6 || v < 6) th = 1; if (v < 5) br = 0; return [th, br]; }
}
// the thumbs on the glass: limited speed, landing not quite right, coordinates in thirds of a point
class Hands {
  constructor(th, l, p) { Object.assign(this, { th, l, p, cx: l.cx + 12, cy: l.cy - 8, on: false, down: null, px: l.t.x + l.t.w / 2, py: l.t.y + l.t.h * .34, maxd: 0 }); }
  step(k, dt) {
    const { th, l, p } = this, px = (x) => Math.round(x * 3) / 3; if (!this.on) { this.on = true; th.down(1, this.cx, this.cy, 's'); } const x = p.steer(k, dt); this.maxd = Math.max(this.maxd, Math.abs(x)); th.move(1, px(this.cx + x), px(this.cy + .002 * x * x + p.gauss()));
    const [t, b] = p.foot(k), w = b ? 'b' : t > .05 ? 't' : null, to = b ? [l.b.x + l.b.w * .55, l.b.y + l.b.h * .45] : [l.t.x + l.t.w / 2, t > .9 || !w ? l.t.y + l.t.h * .34 : l.t.y + l.t.h * (.95 - .37 * (t - .2) / .8)], dx = to[0] - this.px, dy = to[1] - this.py, d = Math.hypot(dx, dy), m = Math.min(1, 800 * dt / Math.max(d, 1e-6)); this.px += dx * m; this.py += dy * m; const X = px(this.px + p.gauss()), Y = px(this.py + p.gauss());      // between the pedals the thumb slides
    if (!w) { if (this.down) { th.up(2); this.down = null; } } else if (!this.down) { if (d * (1 - m) < 30) { th.down(2, X, Y, 'p'); this.down = w; } } else th.move(2, X, Y);
  }
}
return { Person, Hands };
}
