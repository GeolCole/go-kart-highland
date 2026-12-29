// Steering by turning the phone like a wheel (Settings, Controls, "Steer with: Tilt"; touch.js puts it in place of the stick). No page in here: touch.js says what the motion sensor sends, so test/tilt.test.mjs can use made-up values.
// Only gravity counts: which side of the screen is lower, and by how much. That works in both landscape directions, with the phone upright, at an angle, flat or overhead, and it does not drift. The lower side is where the kart goes.
const RAD = Math.PI / 180, clamp = (x, a, b) => x < a ? a : x > b ? b : x;
// full: degrees to full lock, dead: degrees around the middle, soft: share of the cubic part of the curve (more = calmer around the middle), in / out: full locks per second when turning in and going back, fc, beta: one-euro filter (trembling hands are calmed, a quick turn passes), most: so far from level may the straight position be, near: at the start this many degrees from level still count as level
export const TILT = { full: 32, dead: 1, soft: .5, in: 5, out: 9, fc: 6.5, beta: .12, most: 40, near: 6, low: .94 };
export const reach = (sens = 1) => TILT.full / (sens < 1 ? .4 + .6 * sens : sens);      // calmer than 70 % of the angle nobody gets round the hairpins: the lower half of the slider goes down to there
export function bend(d, sens = 1) { const a = clamp((Math.abs(d) - TILT.dead) / (reach(sens) - TILT.dead), 0, 1); return Math.sign(d) * ((1 - TILT.soft) * a + TILT.soft * a * a * a); }
// where down is, seen on the screen: [to the right, upwards, out of the glass]. beta, gamma: as the browser gives them (degrees, for the phone held upright), angle: how far the picture is turned (screen.orientation.angle, 90 or 270 when held sideways)
export function down(beta, gamma, angle) { const b = beta * RAD, g = gamma * RAD, a = angle * RAD, x = Math.cos(b) * Math.sin(g), y = -Math.sin(b), c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c, -Math.cos(b) * Math.cos(g)]; }
// degrees by which the right side is lower. The further the phone lies back (p: 1 upright, 0 flat), the less gravity feels of a turn like a wheel; half of that is made up for, so that a turn like a wheel and lowering one hand feel nearly the same. Flat on the table only lowering one hand is left: degree for degree again
export function lean([x, y, z]) { const q = Math.hypot(y, z), p = q ? Math.abs(y) / q : 1, r = Math.sqrt(p), l = TILT.low; return Math.asin(clamp(x / (r > l ? r : 1 - (1 - l) * p / (l * l)), -1, 1)) / RAD; }

export class Tilt {
  constructor() { this.sens = 1; this.clear(); }
  clear() { this.h = []; this.raw = null; this.at = 0; this.n = 0; this.a = null; this.d = this.v = this.x = 0; this.wait = true; }
  // one message of the sensor. A picture that turns round (the other landscape direction) starts with a new straight position
  feed(beta, gamma, angle = 90) { if (beta === null || gamma === null || beta === undefined || gamma === undefined || !Number.isFinite(beta + gamma)) return false; if (this.a !== null && this.a !== angle) { this.h = []; this.d = this.v = 0; this.wait = true; } this.a = angle; this.raw = lean(down(beta, gamma, angle)); this.h.push(this.raw); if (this.h.length > 20) this.h.shift(); if (this.wait && this.h.length > 5) this.zero(TILT.near); this.n++; return true; }
  // the way the phone is held now (the last third of a second) is straight ahead. near: only if it is clearly crooked, otherwise level is
  zero(near = 0) { if (!this.h.length) { this.wait = true; return false; } this.wait = false; const m = this.h.reduce((a, b) => a + b, 0) / this.h.length; this.at = Math.abs(m) < near ? 0 : clamp(m, -TILT.most, TILT.most); this.d = this.p = this.raw - this.at; this.v = 0; return true; }
  // -1..1: how far the phone is turned, + = to the right
  get u() { return this.raw === null ? 0 : clamp((this.raw - this.at) / reach(this.sens), -1, 1); }
  // once per picture: the steering, + = to the right
  step(dt) {
    if (!(dt > 0)) return this.x; const q = this.raw === null || this.wait ? 0 : this.raw - this.at; this.v += ((q - (this.p || 0)) / dt - this.v) * (1 - Math.exp(-dt * 25)); this.p = q; this.d += (q - this.d) * (1 - Math.exp(-dt * 6.283 * (TILT.fc + TILT.beta * Math.abs(this.v))));
    const y = bend(this.d, this.sens), m = (Math.abs(y) > Math.abs(this.x) && y * this.x >= 0 ? TILT.in : TILT.out) * dt; return this.x += clamp(y - this.x, -m, m);
  }
}
