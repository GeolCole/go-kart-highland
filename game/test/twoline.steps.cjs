// Two players, each with his own racing line: both full, then the right one braking only, then nothing. Button X on his controller.   env Q=q=low node test/steps.cjs FILE test/twoline.steps.cjs OUT/
module.exports = async (p, T) => {
  const E = (s) => p.evaluate(s), { ok, log } = T;
  await E(`window.addPad(1); window.S = window.__game.extras.split; (() => { const g = window.__game; g.board.setPlayer('Ann'); g.cfg.view = 'chase'; g.ui.open('pit'); sk(5); S.o.name2 = 'Ben'; Object.assign(S.o, { kind: 'side', screen: 'lr', view: ['chase', 'chase'] }); S.setup(1); sk(4); })(); null`);
  await E(`S.begin(); sk(30); null`); ok(await E('S.on && S.P.length === 2 && !S.day'), 'two players side by side: ' + await E('JSON.stringify([S.kind, S.phase, S.race && S.race.phase])'));
  // what is on the road in each half when it is drawn: strength, place of the kart, 1 = braking only
  await E(`window.seen = []; (() => { const W = window.__game.world, r = W.render; W.render = function (...a) { const u = W.W.uLine.value; seen.push([+u.x.toFixed(2), +u.y.toFixed(0), u.z]); return r.apply(this, a); }; })(); window.both = (s, v) => { for (const q of S.P) { const k = S.race.karts[q.i].kart; k.reset(s - q.i * 9, v); q.cams.cut(); q.cut = true; } sk(20); for (const q of S.P) { const k = S.race.karts[q.i].kart; k.reset(s - q.i * 9, v); q.cams.cut(); q.cut = true; } sk(4); }; null`);
  const look = async (n) => { await E('both(346, 13.2); seen.length = 0; fr(1); null'); const q = await E('seen'); await T.shot(n); log('        ', n, JSON.stringify(q)); return q; };
  let q = await look('1_both_full'); ok(q.length === 2 && q.every(u => u[0] > .9 && u[2] === 0) && q[0][1] !== q[1][1], 'both see the whole line, each from his own kart');
  await E("tap('X', 1); null"); ok(await E('S.P[0].line === true && S.P[1].line === "brake"'), 'X of the second player: ' + await E('S.P[1].hud.newsEl.textContent')); q = await look('2_right_braking_only'); ok(q[0][2] === 0 && q[1][2] === 1 && q[1][0] > .9, 'only the right half: braking only');
  await E("tap('X', 1); null"); q = await look('3_right_nothing'); ok(q[0][0] > .9 && q[0][2] === 0 && q[1][0] < .01, 'only the right half: nothing');
  await E("tap('X', 1); null"); ok(await E('S.P[1].line === true'), 'and full again');
};
