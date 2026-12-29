// Changes between outside and first person that are not a flight: C key, race (grid, start, finish), the way back into the pits. In every picture: head hidden only while the camera sits in it.
import { Cams } from '../src/cams.js'; import { Game } from '../src/game.js'; import { Input } from '../src/input.js'; import { SHOTS } from '../src/pit.js';
class V3 { set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } } let bad = 0; const ok = (c, t) => { console.log(`${c ? '  ok ' : ' FAIL'}  ${t}`); if (!c) bad++; };
const cam = () => ({ position: new V3(), up: new V3(), aspect: 1.78, fov: 50, lookAt() {}, rotateZ() {}, updateProjectionMatrix() {} }), S = { fovEye: 78.6, fovChase: 44, eyePitch: 20, lookIn: 1, head: 1, chaseD: 3.55 };
const near = (c, st) => { const p = c.p, C = Math.cos(st.h), Q = Math.sin(st.h), dx = p.x - st.x, dy = p.y - st.y; return Math.hypot(C * dx + Q * dy + .15, -Q * dx + C * dy - .02, p.z - .85); };
const wrong = (c, st) => c.model === 'eye' ? near(c, st) > .4 : near(c, st) < .9;
{ // C key at speed, in both directions, also in the middle of the drive out
  const g = new Game({ input: new Input({ getGamepads: () => [] }) }), c = new Cams({ Vector3: V3 }, S), k = cam(); let n = 0, w = 0; g.rolling(); c.view = 'eye'; c.cut(); for (let i = 0; i < 600; i++) { const st = g.frame(1 / 60); if (i % 37 === 20) { c.view = c.view === 'eye' ? 'chase' : 'eye'; c.gl = null; c.cut(); } c.update(1 / 60, st, 0, 0, k); n++; w += wrong(c, st); } ok(!w, `C key every 0.6 s: ${n} pictures, ${w} wrong`);
  n = w = 0; for (let j = 0; j < 40; j++) { const g = new Game({ input: new Input({ getGamepads: () => [] }) }), c = new Cams({ Vector3: V3 }, S); c.view = 'pit'; g.park && g.park(); c.next(j % SHOTS.length); let st = g.frame(1 / 60); c.update(1 / 60, st, 0, 0, k); g.leave('free', 600); c.view = j & 1 ? 'eye' : 'chase'; c.cut(); c.glide(st); for (let i = 0; i < 260; i++) { st = g.frame(1 / 60); if (i === 6 * j) { c.view = c.view === 'eye' ? 'chase' : 'eye'; c.gl = null; c.cut(); } c.update(1 / 60, st, 0, 0, k); n++; w += wrong(c, st); } } ok(!w, `C key at some moment of the drive out: ${n} pictures, ${w} wrong`);
}
{ // from the first person into a camera of the film and back
  const g = new Game({ input: new Input({ getGamepads: () => [] }) }), c = new Cams({ Vector3: V3 }, S), k = cam(); let n = 0, w = 0; g.rolling(); c.view = 'eye'; c.cut(); for (let i = 0; i < 600; i++) { const st = g.frame(1 / 60); c.over = i % 100 < 50 ? { x: st.x + 5, y: st.y + 2, z: 1, yaw: 0, pitch: 0, model: 'pit' } : null; c.update(1 / 60, st, 0, 0, k); n++; w += wrong(c, st); } ok(!w, `film camera and back every 0.8 s: ${n} pictures, ${w} wrong`);
}
console.log(bad ? `${bad} FAILED` : 'all passed'); process.exitCode = +!!bad;
