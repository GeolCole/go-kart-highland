// The person in the kart. Sits between physics and picture: reads the kart's motion and the raw pedals, gives `state.body`.
// Every channel is a mass on a spring with a damper, each with its own frequency, so nothing copies the input and no two parts move in step.
// Runs at exactly 120 Hz inside the physics loop (every 8th step), therefore identical at any frame rate. Pure JS, no allocation while running.
// Axes of the kart: x forward, y left, z up. Angles by the right-hand rule: roll + = top to the right, pitch + = top forwards / looking down, yaw + = left.
import { plan, planAt, wrapS, wrapA } from './track.js';

export const BH = 1 / 120, CALM = 1 - Math.exp(-BH / .45), SHOULDER = .47, EYES = .63;                             // m above the hip: shoulders, eyes
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, sst = (x, a, b) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); }, soft = (x, m) => x / Math.sqrt(1 + (x / m) * (x / m));
// channels that are interpolated for the picture
const CH = ['footR', 'liftR', 'footL', 'liftL', 'legR', 'legL', 'kneeRY', 'kneeLY', 'torsoRoll', 'torsoPitch', 'torsoYaw', 'shoulderL', 'shoulderR', 'headYaw', 'headPitch', 'headRoll', 'headX', 'headY', 'headZ', 'gripL', 'gripR', 'breath', 'eyeYaw', 'wheel', 'sx', 'sy', 'sz', 'rearLift', 'twist', 'whipX', 'whipY', 'shiver', 'restL', 'restR', 'clipN', 'clipT', 'overL', 'overR'];
// recorded celebrations (seconds): right fist with two pulls, both arms up, a pat on the helmet. The body carries the number (clipN) and the time (clipT), so tapes keep them; pictures want the name (clip)
export const CLIPS = [null, 'fist', 'both', 'tap', 'wave'], CLIPLEN = [0, 2, 2.5, 2.2, 2.2]; export const clipOf = (b) => { b.clip = CLIPS[Math.round(b.clipN || 0)] || null; return b; };
// which of them the driver sees himself doing in first person: only what looks right from between his own shoulders
export const OWN = { fist: 1, both: 1, tap: 1, wave: 1 }, eyeClip = (b) => { if (b && b.clip && !OWN[b.clip]) b.clip = null; };
export const CHANNELS = CH; const I = {}; CH.forEach((k, i) => { I[k] = i; });

class Spring {                                               // natural frequency in Hz, damping ratio; two implicit half steps
  constructor(f, z) { this.f = f; this.z = z; this.x = 0; this.v = 0; }
  to(t, f = this.f, z = this.z) { const w = 6.283185307 * f, h = BH / 2, d = 1 + 2 * z * w * h + h * h * w * w; for (let i = 0; i < 2; i++) { this.v = (this.v + h * w * w * (t - this.x)) / d; this.x += h * this.v; } return this.x; }
  set(x) { this.x = x; this.v = 0; }
}
export class Driver {
  constructor(seed = 7) {
    this.cur = new Float64Array(CH.length); this.old = new Float64Array(CH.length); this.seed0 = seed; this.body = { shake: [0, 0, 0], calm: 0 };      // calm = 1 (cams.js, with every picture): it is seen out of this head, so the head does not look round by itself
    for (const k of CH) if (k[0] !== 's' || k.length > 2) this.body[k] = 0;
    const S = (f, z) => new Spring(f, z); this.fR = S(4.3, .76); this.lR = S(4.6, .62); this.fL = S(4.0, .80); this.lL = S(4.2, .66); this.kR = S(5.1, .55); this.kL = S(4.7, .6); this.kRy = S(2.9, .42); this.kLy = S(2.6, .45);
    this.roll = S(2.25, .50); this.pit = S(2.05, .55); this.yaw = S(2.5, .85); this.sL = S(3.3, .78); this.sR = S(3.05, .82); this.hy = S(2.9, .92); this.hp = S(2.7, .62); this.hr = S(2.9, .60); this.nx = S(3.3, .42); this.ny = S(3.05, .45); this.nz = S(4.6, .35); this.gL = S(2.8, .9); this.gR = S(2.5, .95); this.cor = S(3.4, .92); this.lift = S(5.4, .5); this.tw = S(6.2, .5); this.wx = S(1.25, .10); this.wy = S(1.12, .10); this.sh = [S(13.5, .16), S(11.2, .16), S(15.5, .14)]; this.nod = S(3.1, .38); this.rL = S(.95, .92); this.rR = S(.9, .92); this.neck = S(1.1, .9); this.iw = S(1.6, .8); this.shr = S(1.5, .7); this.gp = S(1.15, .95); this.idle = false; this.ch = this.cl = this.ct = this.gap = 0; this.next = null;
    this.reset();
  }
  reset() {
    this.cm = this.body.calm; for (const k in this) if (this[k] instanceof Spring) this[k].set(0); for (const s of this.sh) s.set(0); this.seed = this.seed0; this.t = 0; this.ph = 1; this.eff = 0; this.cT = .8; this.cHold = 0; this.cX = 0; this.gT = 2; this.gx = 0; this.gz = 0; this.alarm = 0; this.lR.set(1); this.lL.set(1); this.first = true; this.gL.set(.4); this.gR.set(.4); this.ch = this.cl = this.ct = this.gap = 0; this.next = null; this.R = { gT: 1.5, y: 0, p: 0, hT: 7, h: 1, wT: 9, w: 0, wN: 0, sT: 12, s: 0, tT: 5, tap: 0, bT: 14, b: 0, fT: 6, foot: 0 };
  }
  rnd() { this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff; return this.seed / 0x7fffffff; }
  // celebrate: 'fist', 'both' (both hands off the wheel: only on a straight or parked) or 'tap', and what may follow after a short pause. A number is the old way: 4 and more = a win
  cheer(kind = 'fist', next = null) { if (typeof kind === 'number') { next = kind >= 4 ? 'fist' : null; kind = kind >= 4 ? 'both' : 'fist'; } if (this.ch > .25) { this.next = kind; return; } this.cl = Math.max(1, CLIPS.indexOf(kind)); this.ct = this.late = 0; this.ch = CLIPLEN[this.cl]; this.next = next; this.gap = .8; }
  // at rest in the pits: every part has its own clock with random pauses, so there is no loop. Returns the idle pedal and wheel
  rest(k) {
    const R = this.R, r = () => this.rnd(), h = BH; R.gT -= h; if (R.gT <= 0) { const q = r(); R.gT = 1.1 + 3.6 * r() * r() + (q < .2 ? 1.5 : 0); if (q < .24) { R.y = 0; R.p = 0; } else if (q < .44) { R.y = .75 + .75 * r(); R.p = .02 + .10 * r(); } else if (q < .60) { R.y = -.7 - .8 * r(); R.p = .02 + .10 * r(); } else if (q < .72) { R.y = .12 * (r() - .5); R.p = .42 + .16 * r(); } else if (q < .80) { R.y = (r() - .5) * .7; R.p = -.20 - .16 * r(); } else { R.y = (r() - .5) * .8; R.p = .05 * r(); } }
    R.hT -= h; if (R.hT <= 0 && !R.wN) { const q = r(); R.hT = 6 + 13 * r(); R.h = q < .32 ? 1 : q < .44 ? 2 : q < .66 ? 3 : q < .82 ? 4 : q < .90 ? 5 : 0; }                                            // 0 both on the wheel, 1 right hand rests, 2 left hand rests, 3 both, 4 left forearm over the wheel and right hand on the thigh, 5 the other way round
    R.wT -= h; if (R.wT <= 0) { if (R.wN > 0) { R.wN--; R.w = R.wN ? (R.w > 0 ? -1 : 1) * (.25 + .55 * r()) : 0; R.wT = R.wN ? .35 + .45 * r() : 9 + 16 * r(); if (!R.wN) R.hT = 1.3 + 2 * r(); } else { R.wN = 2 + Math.floor(3 * r()); R.wT = 1; R.h = 0; } }      // both hands go back to the wheel first, and stay until it is straight again
    R.sT -= h; if (R.sT <= 0) { R.s = R.s ? 0 : 1 + 3 * r(); R.sT = R.s ? 1.0 + .8 * r() : 11 + 17 * r(); } R.bT -= h; if (R.bT <= 0) { R.b = R.b ? 0 : .10 + .34 * r(); R.bT = R.b ? .16 + .3 * r() : (r() < .35 ? .35 : 7 + 15 * r()); } R.tT -= h; if (R.tT <= 0) { R.tap = R.tap ? 0 : 1; R.tT = R.tap ? 1.2 + 1.6 * r() : 6 + 12 * r(); }
    k.aim = R.y; return { thr: R.b, wheel: this.iw.to(R.w) };
  }
  // k = Kart, thr/brk = raw pedal wishes 0..1, kx/ky/kw = velocity change by impacts since the last call (m/s in kart axes, rad/s)
  step(k, thr, brk, kx, ky, kw) {
    const c = this.cur, z = k.z, v = Math.hypot(z[3], z[4]), g = clamp(k.ayf / 9.81, -2, 2), gx = clamp(k.axf / 9.81, -1.2, .8), wheel = 4 * z[6], sw = Math.sin(clamp(wheel, -1.5, 1.5)), mv = sst(v, .3, 2.5), sp = Math.min(1.1, v / 13.4); this.old.set(c); this.t += BH;
    // ---- feet: heel on the floor, the foot turns about it. Right foot off before the left one presses. Coasting: both hover
    const brake = brk > .02, wantR = brake ? 0 : thr, dn = wantR < this.fR.x - .002, r = this.fR.to(wantR, dn ? 5.9 : 4.3, dn ? .74 : .77), offR = sst(.30 - r, 0, .24); const hov = .05 * Math.sin(this.t * 2.3 + 1.1) + .035 * Math.sin(this.t * 5.9);
    const lr = this.lR.to(wantR < .02 ? offR * (1 + hov) : 0), wantL = brake && r < .22 ? brk : 0, up = wantL < this.fL.x - .002, l = this.fL.to(wantL, up ? 5.6 : 4.0, up ? .76 : .82), ll = this.lL.to(wantL > .015 || brake ? 0 : sst(.2 - l, 0, .18) * (1 + .05 * Math.sin(this.t * 1.9 + 2.6) + .03 * Math.sin(this.t * 4.7)));
    c[I.footR] = clamp(r, 0, 1); c[I.liftR] = clamp(lr + Math.max(0, -r) * 2, 0, 1.25); c[I.footL] = clamp(l, 0, 1); c[I.liftL] = clamp(ll + Math.max(0, -l) * 2, 0, 1.25);
    c[I.legR] = this.kR.to(8.5 * clamp(r, 0, 1) + 5 * lr); c[I.legL] = this.kL.to(11 * clamp(l, 0, 1) + 4 * ll); this.kRy.v -= 1000 * ky * .25; this.kLy.v -= 1000 * ky * .25; c[I.kneeRY] = soft(this.kRy.to(-9 * g), 40); c[I.kneeLY] = soft(this.kLy.to(-10.5 * g), 40);
    // ---- upper body: leans out with the sideways force, forwards under braking, into the seat on power; an impact throws it
    const hitv = Math.hypot(kx, ky); if (hitv > .02) { this.alarm = Math.min(1.3, this.alarm + hitv * .35); this.roll.v += .55 * ky / SHOULDER; this.pit.v -= .60 * kx / SHOULDER; this.ny.v -= .30 * ky; this.nx.v -= .32 * kx; this.nod.v += Math.min(3.2, .9 * hitv); this.yaw.v -= .25 * kw; this.hy.v -= .20 * kw; this.nz.v += .06 * hitv; } this.alarm *= Math.exp(-BH / .55);
    const al = Math.min(1, this.alarm * 1.4), roll = this.roll.to(.063 * g - .020 * sw, 2.25 - .45 * al, .50 - .20 * al), pit = this.pit.to(gx < 0 ? -.125 * gx : -.055 * gx, 2.05 - .4 * al, .55 - .22 * al), hold = this.alarm; c[I.torsoRoll] = soft(roll, .135); c[I.torsoPitch] = pit < 0 ? soft(pit, .05) : soft(pit, .135);
    // ---- eyes and head: to the place on the line where the kart will be in about 0.8 s, so the head turns before the hands do
    const D = clamp(v * .84, 3.6, 11.6), q = wrapS(k.loc.s + D), dx = planAt(plan.x, q) - z[0], dy = planAt(plan.y, q) - z[1]; let rel = wrapA(Math.atan2(dy, dx) - z[2]); rel = clamp(rel, -1.15, 1.15) * mv; if (k.aim !== null && k.aim !== undefined) rel = this.idle ? 0 : k.aim; this.gT -= BH; if (this.gT <= 0) { this.gT = 2.2 + 3.4 * this.rnd(); this.gx = this.rnd() < .45 ? 0 : (this.rnd() - .5) * .95; this.gz = (this.rnd() - .4) * .10; } this.cm += (this.body.calm - this.cm) * CALM; const rs = this.idle ? 1 : 0, own = 1 - this.cm, idle = (1 - mv) * (1 - rs) * own, look = rel * .62 + this.gx * idle + (rs ? this.R.y * .72 * own : 0), nk = this.neck.to((rs && this.R.s >= 2.6 ? .26 : rs && this.R.s >= 1.8 ? -.24 : 0) * own), shr = this.shr.to(rs && this.R.s > 0 && this.R.s < 1.8 ? 1 : 0), gp = this.gp.to(rs ? this.R.p * own : 0);
    if (this.first) { this.first = false; this.hy.set(look); this.roll.set(.063 * g - .020 * sw); this.pit.set(0); this.sL.set(-.019 * sw); this.sR.set(.021 * sw); this.fR.set(wantR); this.lR.set(wantR < .02 ? 1 : 0); this.fL.set(wantL); this.ny.set(-.0125 * g); this.hr.set(0); this.wx.set(-.0008 * v * v); this.yaw.set(.05 * sw); this.lift.set(0); this.tw.set(.0085 * g); }
    const hy = rs ? this.hy.to(look, 1.05, .96) : this.hy.to(look), all = c[I.torsoRoll] + k.roll; c[I.headYaw] = clamp(hy, -1.2, 1.2); c[I.eyeYaw] = clamp(rel - hy, -.6, .6); c[I.headRoll] = this.hr.to(-.60 * all - .018 * g) + nk; c[I.headPitch] = this.hp.to(-.72 * c[I.torsoPitch] + .02 * Math.min(1, Math.abs(rel)) + this.gz * idle) + soft(this.nod.to(0), .22) + gp;
    c[I.headX] = soft(this.nx.to(-.014 * gx), .045); c[I.headY] = soft(this.ny.to(-.0125 * g), .045); const n0 = this.rnd() + this.rnd() - 1, n1 = this.rnd() + this.rnd() - 1, n2 = this.rnd() + this.rnd() - 1; c[I.headZ] = this.nz.to(n2 * .012 * sp) + .0015 * (c[I.breath] - .5);
    // ---- hands: palms stay on the rim; small corrections about once a second, more often close to the grip limit
    this.cT -= BH; if (this.cHold > 0) { this.cHold -= BH; if (this.cHold <= 0) this.cX = 0; } if (this.cT <= 0) { this.cT = .55 + .85 * this.rnd(); this.cHold = .14 + .16 * this.rnd(); this.cX = (this.rnd() < .5 ? -1 : 1) * (.0087 + .0175 * this.rnd()); } const near = 1 - .5 * sst(Math.abs(wheel), .15, .8); c[I.wheel] = wheel + this.cor.to(this.cX * mv * near) + .0016 * sp * n0;
    c[I.shoulderL] = this.sL.to(-.019 * sw + .5 * pit * .1 - .030 * shr); c[I.shoulderR] = this.sR.to(.021 * sw + .5 * pit * .1 - .030 * shr); c[I.torsoYaw] = this.yaw.to(.052 * sw + (.10 + .16 * rs) * hy);
    // ---- arms away from the wheel: resting on the thighs in the pits, a fist in the air after a record
    const H = this.R.h, tap = rs && this.R.tap ? .02 * Math.max(0, Math.sin(this.t * 24)) : 0; c[I.restR] = rs && (H === 1 || H === 3 || H === 4) ? 1 : 0; c[I.restL] = rs && (H === 2 || H === 3 || H === 5) ? 1 : 0; c[I.overL] = rs && H === 4 ? 1 : 0; c[I.overR] = rs && H === 5 ? 1 : 0; const ovL = this.rL.to(c[I.overL]), ovR = this.rR.to(c[I.overR]); c[I.shoulderL] += .03 * ovL; c[I.shoulderR] += .03 * ovR; c[I.torsoPitch] += .03 * Math.max(ovL, ovR);      // switches only: gfx/kart.js moves the arm (elbow first, .7 to .85 s)
    if (this.ch > 0) { /* starts only with the wheel straighter than 35 degrees */ if (this.ct > 0 || Math.abs(wheel) < .61) { this.ch -= BH; this.ct += BH; } else if ((this.late += BH) > 2.5) { this.ch = 0; this.next = null; } if (this.ch <= 0) { this.ch = this.cl = this.ct = 0; } } else if (this.next && (this.gap -= BH) <= 0) { const q = this.next; this.next = null; this.cheer(q); } c[I.clipN] = this.cl; c[I.clipT] = this.ct; const gr = clamp(.34 + .22 * mv + .22 * Math.min(1.3, Math.abs(g)) + .5 * hold, 0, 1); c[I.gripL] = this.gL.to(clamp(gr + .10 * sw, 0, 1)); c[I.gripR] = this.gR.to(clamp(gr - .10 * sw, 0, 1)); if (tap) c[I.gripL] = clamp(c[I.gripL] + 6 * tap, 0, 1);
    // ---- breathing gets faster with effort
    this.eff += (clamp(.3 * mv + .7 * Math.min(1, Math.abs(g)), 0, 1) - this.eff) * BH / 14; this.ph += BH * (.23 + .27 * this.eff); const p = this.ph % 1; c[I.breath] = p < .42 ? .5 - .5 * Math.cos(Math.PI * p / .42) : .5 + .5 * Math.cos(Math.PI * (p - .42) / .58);
    // ---- shiver of the helmet: engine at idle, surface at speed (m)
    const A = .00035 * (1 - .5 * sp) + .00065 * sp + .0012 * k.lawn * sp + (k.contact ? .0016 * sp : 0), kick = 1.5 * A; c[I.sx] = this.sh[0].to(kick * n0); c[I.sy] = this.sh[1].to(kick * n1); c[I.sz] = this.sh[2].to(kick * n2 * 1.3); c[I.shiver] = (1 - .72 * sst(v, .5, 9)) * (.75 + .25 * z[7]);
    // ---- the kart itself: inside rear wheel lifts at the limit and with a lot of lock, the frame twists, the whip bends (+ = left / forwards at its tip)
    const s0 = Math.sign(g) || 1, li = .013 * sst(Math.abs(g), .72, 1.32) * sst(v, 3, 7) + .009 * sst(Math.abs(z[6]), .16, .42) * sst(v, .5, 3); c[I.rearLift] = soft(this.lift.to(s0 * li), .021); c[I.twist] = this.tw.to(.0085 * g); this.wx.v -= 1.0 * kx; this.wy.v -= 1.0 * ky; c[I.whipX] = soft(this.wx.to(-.07 * gx - .0008 * v * v), .5); c[I.whipY] = soft(this.wy.to(-.085 * g), .5);
  }
  // picture values at a fraction u between the last two 120 Hz steps
  out(u, s) {
    const b = this.body, a = this.old, c = this.cur; for (let i = 0; i < CH.length; i++) { const v = a[i] + (c[i] - a[i]) * u, k = CH[i]; if (k === 'sx') b.shake[0] = v; else if (k === 'sy') b.shake[1] = v; else if (k === 'sz') b.shake[2] = v; else b[k] = v; } if (c[I.clipN] !== a[I.clipN]) { b.clipN = c[I.clipN]; b.clipT = c[I.clipT]; } clipOf(b);
    if (s) { s.body = b; s.wheel = b.wheel; const l = b.rearLift; s.wheelZ[0] = 0; s.wheelZ[1] = 0; s.wheelZ[2] = l > 0 ? l : 0; s.wheelZ[3] = l < 0 ? -l : 0; s.twist = b.twist; s.shiver = b.shiver; s.whipX = b.whipX; s.whipY = b.whipY; const t = Math.tan(s.steer), e = .375 / 1.07; s.steerL = Math.atan(t / (1 - e * t)); s.steerR = Math.atan(t / (1 + e * t)); s.lean = -(b.torsoRoll * SHOULDER); s.headYaw = b.headYaw; } return b;
  }
}
