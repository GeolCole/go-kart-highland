// A simulated person (200 ms reaction, 60 Hz, tremor, imperfect timing) plays the real game core through a fake controller.
import { Game } from '../src/game.js'; import { Input, DEFAULTS } from '../src/input.js'; import { Human } from '../src/auto.js'; import { makePad } from './fakepad.js'; import { L } from '../src/track.js'; import { line } from '../src/coach.js';
let bad = 0; const ok = (c, t) => { console.log(`${c ? '  ok ' : ' FAIL'}  ${t}`); if (!c) bad++; };
export function play(which, laps, o = {}, s = {}, fps = 60, tmax = 60) {
  const pad = makePad(which), inp = new Input({ getGamepads: () => [pad], navigator: { platform: which.includes('Linux') ? 'Linux x86_64' : which.includes('Mac') ? 'MacIntel' : 'Win32', getGamepads: () => [pad] }, settings: s }), g = new Game({ input: inp }), h = new Human(o); let now = 0; const dt = 1 / fps, tr = { swing: 0, n: 0, dmax: 0, emax: 0, hits: 0, line: [] }; pad.set({ lt: 0, rt: 0 }); inp.poll(0, dt); g.rolling(); let tick = 0, pv = null, ps = 0;
  while (g.laps.length < laps && now < tmax * (laps + .4)) { now += dt; tick += dt; if (tick >= 1 / h.hz - 1e-9) { h.tick(g.k, tick, (q) => pad.set(q), inp.s); tick = 0; } inp.poll(now, dt); const st = g.frame(dt); g.ev.length = 0; if (st.impact > .7) tr.hits++; if (pv !== null) { const d = st.steer - pv; if (Math.abs(st.steer) < .03 && d * ps < 0 && Math.abs(d) > 2e-4) tr.swing++; ps = d; } pv = st.steer; tr.n++; tr.emax = Math.max(tr.emax, Math.abs(g.k.loc.e)); }
  g.frame(1e-6); return { g, tr, inp, pad, now };
}
if (process.argv[1].endsWith('human.test.mjs')) {
  for (const which of ['xboxChrome', 'dsUSB', 'dsFirefoxWin']) { const r = play(which, 6, { seed: 5 }), t = r.g.laps.map(l => l.t); const m = Math.min(...t), av = t.reduce((a, b) => a + b, 0) / t.length; ok(t.length === 6 && m < 50.5, `${which}: laps ${t.map(x => x.toFixed(2)).join(' ')}  best ${m.toFixed(2)}, mean ${av.toFixed(2)}, hits ${r.tr.hits}, up to ${r.tr.emax.toFixed(2)} m off the line`); for (const l of r.g.laps.slice(0, 2)) if (l.rev) console.log('        ', l.rev.top.map(line).join(' | ')); }
  for (const seed of [11, 23, 37]) { const r = play('xboxBT', 5, { seed, timing: 1.0, tremor: .025 }), t = r.g.laps.map(l => l.t); console.log(`       less steady person ${seed}: ${t.map(x => x.toFixed(2)).join(' ')}, hits ${r.tr.hits}`); }
}
if (process.argv[1].endsWith('human.test.mjs')) { console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0); }
