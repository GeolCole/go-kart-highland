// Does the picture run evenly? The same demo lap is shown at several frame rates (even, uneven, with hiccups). At equal times the camera must be in the same place as in a
// very fine reference run; what differs would be seen as judder. Also: no step in the camera path that the kart did not make.
import * as THREE from 'three'; import { Game } from '../src/game.js'; import { Input } from '../src/input.js'; import { Cams } from '../src/cams.js';
let bad = 0; const ok = (c, t) => { console.log(`${c ? '  ok ' : ' FAIL'}  ${t}`); if (!c) bad++; };
const CFG = { fovEye: 78.6, fovChase: 44, eyePitch: 20, lookIn: 1, head: 1, chaseD: 3.55 }; let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
export function run(view, steps, T) {      // steps(i) = length of picture i; returns [t, x, y, z, yaw, pitch, kart x, y, h]
  const inp = new Input({ getGamepads: () => [], navigator: { platform: 'Win32', getGamepads: () => [] } }), g = new Game({ input: inp }), c = new Cams(THREE, { ...CFG }), cam = new THREE.PerspectiveCamera(50, 16 / 9, .05, 5000), out = []; g.rolling(); g.auto = true; c.view = view; c.cut(); let t = 0, i = 0;
  let yw = null; while (t < T) { const dt = steps(i++); t += dt; const st = g.frame(dt); g.ev.length = 0; c.update(dt, st, 0, 0, cam); yw = yw === null ? c.p.yaw : yw + Math.atan2(Math.sin(c.p.yaw - yw), Math.cos(c.p.yaw - yw)); out.push([t, c.p.x, c.p.y, c.p.z, yw, c.p.pitch, st.x, st.y, st.h, st.v]); } return out;
}
const at = (R, t) => { let a = 0, b = R.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (R[m][0] < t) a = m; else b = m; } const u = (t - R[a][0]) / (R[b][0] - R[a][0]); return R[a].map((v, k) => v + (R[b][k] - v) * u); };
for (const view of ['eye', 'chase']) {
  const T = 30, ref = run(view, () => 1 / 960, T);
  for (const [name, f, lim] of [['60 Hz', () => 1 / 60, 12], ['144 Hz', () => 1 / 144, 8], ['60 Hz, uneven by 4 ms', () => 1 / 60 + (rnd() - .5) * .008, 14], ['120 Hz with a hiccup of 50 ms every 2 s', (i) => i % 240 === 239 ? .05 : 1 / 120, 30]]) {
    const R = run(view, f, T); let mk = 0, mc = 0, ma = 0, mj = 0; let px = null; for (const q of R) { if (q[0] < 1 || q[0] > T - .1) continue; const r = at(ref, q[0]), dk = Math.hypot(q[6] - r[6], q[7] - r[7]) * 1e3, d = Math.hypot(q[1] - r[1], q[2] - r[2], q[3] - r[3]) * 1e3, a = Math.max(Math.abs(q[4] - r[4]), Math.abs(q[5] - r[5])) * 57.3; mk = Math.max(mk, dk); mc = Math.max(mc, d); ma = Math.max(ma, a); if (px !== null) mj = Math.max(mj, Math.hypot(q[1] - r[1] - px[0], q[2] - r[2] - px[1]) * 1e3); px = [q[1] - r[1], q[2] - r[2]]; }
    ok(mk < 3 && mj < lim / 2 && ma < .35, `${view}, ${name}: kart ${mk.toFixed(2)} mm, camera ${mc.toFixed(1)} mm and ${ma.toFixed(3)} deg away from the fine run, from one picture to the next ${mj.toFixed(2)} mm`);
  }
  let w = 0, at0 = 0, wy = 0, aty = 0; for (let i = 2; i < ref.length; i++) { const [a, b, c] = [ref[i - 2], ref[i - 1], ref[i]]; if (c[0] < 1) continue; const A = Math.hypot(c[1] - 2 * b[1] + a[1], c[2] - 2 * b[2] + a[2]) * 960 * 960, Y = Math.abs(c[4] - 2 * b[4] + a[4]) * 960 * 960; if (A > w) { w = A; at0 = c[0]; } if (Y > wy) { wy = Y; aty = c[0]; } } console.log(`       ${view}: hardest camera acceleration ${w.toFixed(0)} m/s2 at ${at0.toFixed(2)} s, turning ${(wy).toFixed(0)} rad/s2 at ${aty.toFixed(2)} s`);
}
console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0);
