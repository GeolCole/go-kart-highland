// "Back on track": one tap or press is enough while the kart stands and as long as "Wrong way" is on the screen, also a tap so quick that it begins and ends between two pictures; at speed it has to be held.
// node test/back.cjs html [phone|keys]
const { chromium } = require('playwright'); (async () => {
  const [html, how = 'phone'] = process.argv.slice(2), ph = how === 'phone', b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const cx = await b.newContext(ph ? { viewport: { width: 932, height: 430 }, screen: { width: 932, height: 430 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' } : { viewport: { width: 960, height: 540 } }), p = await cx.newPage(), log = []; let bad = 0; const t0 = Date.now();
  p.on('console', m => { if (m.type() === 'error') log.push(m.text().slice(0, 300)); }); p.on('pageerror', e => log.push('pageerror ' + String(e.stack).slice(0, 300))); const ok = (c, t) => { console.log(`${c ? '  ok ' : ' FAIL'}  ${((Date.now() - t0) / 1000).toFixed(0).padStart(3)} s  ${t}`); if (!c) bad++; };
  await p.addInitScript(`window.G=()=>window.__game;window.sk=(n,dt=1/60)=>{const g=G(),r=g.world.render;g.world.render=g.world.skip || (() => {});for(let i=0;i<n;i++)g.frame(dt);g.world.render=r;};
    window.PI=Math.PI;window.turnRound=(v)=>{const k=G().game.k;k.z[2]+=PI;k.z[3]=v;k.z[4]=0;k.z[5]=0;k.after&&k.after();};
    window.word=()=>{const e=document.querySelector('.toast.on');return e?e.textContent.trim():''};window.quiet=()=>{const e=document.querySelector('.news.on');return e?e.textContent.trim():''};`);
  await p.goto('file://' + html + '?test=1&nonet=1&q=low' + (ph ? '&phone=1' : '')); await p.waitForFunction('window.__ready||window.__bootError', null, { timeout: 300000 }); const E = (s) => p.evaluate(s), C = await cx.newCDPSession(p);
  await E("G().board.setPlayer('Sam');null"); const { planH } = await import('../src/track.js'), d = async () => { const [h, s] = await E('[G().game.k.z[2],G().game.k.loc.s]'), a = h - planH(s); return +Math.abs(Math.atan2(Math.sin(a), Math.cos(a))).toFixed(2); };
  const free = async () => { await E("G().parked&&G().parked();sk(2);G().cfg.mode='free';G().ui.close();G().hooks.go();sk(20);G().hooks.skip();sk(2);G().game.k.reset(36,6);sk(30);null"); };      // on the straight: room to roll the wrong way for some seconds
  // press the round arrow (or Enter): so many pictures long, 0 = begins and ends between two pictures
  const hit = async (n) => { if (ph) { const q = await E("(()=>{const e=document.querySelector('.tkA');if(!e)return null;const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,r.width]})()"); if (!q) { ok(false, 'round arrow not found'); return; } await C.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: q[0], y: q[1], id: 3 }] }); await E(`sk(${n});null`); await C.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); } else { await p.keyboard.down('Enter'); await E(`sk(${n});null`); await p.keyboard.up('Enter'); } await E('sk(3);null'); };
  const v = () => E('+G().game.k.v.toFixed(2)');
  try {
    await free(); ok(await d() < .6, `drives the right way (${await d()} rad, ${await v()} m/s)`);
    await E('turnRound(9);sk(40);null'); ok(await d() > 2, `turned round, rolls the wrong way (${await d()} rad, ${await v()} m/s), no words yet: "${await E('word()')}"`);
    await hit(4); ok(await d() > 2, `a tap before the words come does nothing but say how: "${await E('quiet()')}"`);
    await E('G().game.k.z[3]=12;sk(110);G().hud.untoast();sk(2);null'); const w = await E('word()'); ok(/Wrong way/.test(w) && !/Hold/.test(w), `words after two seconds: "${w}", ${await v()} m/s`);
    const v1 = await v(); await hit(3); ok(await d() < .7, `a tap of three pictures at ${v1} m/s puts it back (${await d()} rad, ${await v()} m/s)`);
    await E('sk(20);turnRound(12);sk(110);G().hud.untoast();sk(2);null'); const v2 = await v(); await hit(0); ok(await d() < .7, `so does a tap between two pictures at ${v2} m/s (${await d()} rad)`);
    await E('sk(20);turnRound(0);G().game.k.z[3]=0;G().game.k.z[4]=0;null'); await hit(0); ok(await d() < .7, `standing: a tap between two pictures is enough (${await d()} rad)`);
    await E('sk(20);G().game.k.z[3]=14;null'); const S0 = await E('G().game.tot'); await hit(3); ok(/Hold/.test(await E('quiet()')) && await E('G().game.tot') > S0, `at speed a tap only says how: "${await E('quiet()')}"`);
    // race: the marshal
    await E("G().parked();sk(2);G().cfg.race={run:'quick',level:'mixed',laps:2,karts:4,grid:'last'};G().cfg.mode='race';G().hooks.go();sk(40);G().racing.skip();sk(700);null"); const RP = await E('G().racing.phase'); await E('turnRound(11);sk(110);G().hud.untoast();sk(2);null'); const w3 = await E('word()'), v3 = await v(); await hit(0); const w4 = await E('quiet()'), w5 = await E('word()'); await E('sk(360);null'); ok(RP === 'race' && /Wrong way/.test(w3) && /marshal/.test(w4) && !w5 && await d() < .7, `race (${RP}): "${w3}" at ${v3} m/s, one quick tap: "${w4}", six seconds later ${await d()} rad`);
  } catch (e) { console.log(' FAIL', String(e.stack).slice(0, 700)); bad++; }
  if (log.length) { console.log([...new Set(log)].slice(0, 6).join('\n')); bad++; } console.log(bad ? `${bad} FAILED` : 'all passed', ((Date.now() - t0) / 1000).toFixed(0), 's'); await b.close(); process.exit(bad ? 1 : 0);
})();
