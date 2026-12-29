// An invented person (200 ms reaction, tremor, imperfect timing) drives laps in the real game core with an invented steering wheel. Same person as in human.test.mjs, only the hands and feet are others, and he does not turn in 0.05 s early: with a stick that makes up for the delay of thumb and steering law, with a wheel he would hit the inner tyre walls.
// node test/wheeldrive.mjs [laps] [seeds]
import { Game } from '../src/game.js'; import { Input, shape } from '../src/input.js'; import { Human } from '../src/auto.js'; import { gripAngle, DT } from '../src/phys.js'; import { Feel, Setup } from '../src/wheel.js'; import { FakeWheel, Person } from './fakewheel.js';
const S0 = { sens: 1, dead: 0, lin: 0 };
export function drive(name, laps, o = {}, fps = 60, wo = {}) {
  const W = new FakeWheel(name, { asleep: true, ...wo }), S = new Setup(() => W.pads), P = new Person(W, { seed: 3 + (o.seed || 1), err: 2.5 }); let t = 0; while (S.k !== 'check' && t < 60) { t += 1 / 60; P.tick(1 / 60, S); S.tick(1 / 60); } if (S.k !== 'check') throw new Error('set-up hangs at ' + S.k);
  const inp = new Input({ getGamepads: () => W.pads, navigator: { platform: 'Win32' }, custom: { wheels: { [S.key]: S.set } } }), g = new Game({ input: inp }), h = new Human({ lead: 0, ...o }), f = new Feel(), dt = 1 / fps, tr = { hits: 0, emax: 0, gap: 0, force: 0, hand: 0, rate: 0, deg: S.set.deg }; let now = 0, tick = 0, last = 0; W.hand(0); W.pedal(.2, .2); inp.poll(0, dt); W.pedal(0, 0); inp.poll(.01, dt); g.rolling();
  while (g.laps.length < laps && now < 62 * (laps + .4)) {
    now += dt; tick += dt; if (tick >= 1 / h.hz - 1e-9) { h.tick(g.k, tick, (q) => { const full = gripAngle(g.k.z[3]) * h.full, d = shape(q.lx, 0, S0) * full * 4 * 57.2958; tr.rate = Math.max(tr.rate, Math.abs(d - last) / tick); last = d; W.hand(d); W.pedal(Math.min(1, q.rt / .985), Math.max(0, q.lt)); }, S0); tick = 0; }
    inp.poll(now, dt); const st = g.frame(dt); g.ev.length = 0; if (st.impact > .7) tr.hits++; tr.emax = Math.max(tr.emax, Math.abs(g.k.loc.e)); tr.gap = Math.max(tr.gap, Math.abs(st.wheel * 57.2958 + W.deg)); tr.hand = Math.max(tr.hand, Math.abs(W.deg)); f.step(g.k); tr.force = Math.max(tr.force, Math.abs(f.y));
  } g.frame(1e-6); return { t: g.laps.map(l => l.t), tr, g, inp };
}
if (process.argv[1].endsWith('wheeldrive.mjs')) {
  const only = process.argv[3];
  const laps = +(process.argv[2] || 4); for (const [name, fps, wo] of [['T300RS', 60], ['T150', 60], ['G29', 144], ['moza', 60], ['T300small', 30], ['left', 60], ['oneaxis', 60]]) { if (only && only !== name) continue; const r = drive(name, laps, { seed: 5 }, fps, wo), m = Math.min(...r.t); console.log(`${name.padEnd(10)} ${String(r.tr.deg).padStart(4)} degrees, ${fps}/s: laps ${r.t.map(x => x.toFixed(2)).join(' ')}   best ${m.toFixed(2)}, hits ${r.tr.hits}, up to ${r.tr.emax.toFixed(2)} m beside the line, hands up to ${r.tr.hand.toFixed(0)} degrees and ${r.tr.rate.toFixed(0)} degrees/s, wheel in the picture at most ${r.tr.gap.toFixed(1)} degrees behind the hands`); }
}
