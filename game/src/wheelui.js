// The pages of a steering wheel: the question at the beginning, the set-up with its picture (the wheel on the screen turns with the one in the hands), the table under Controls.
import { Setup, isWheel, keyOf } from './wheel.js';

const RIM = 'M-94-120H94A152 152 0 1 1-94-120Z', ARC = 'M0-206A206 206 0 0 1 206 0';
const wheel = `<g class="ww"><path d="${RIM}" fill="none" stroke="#77828a" stroke-width="42" stroke-linejoin="round"/><path d="${RIM}" fill="none" stroke="#1b1f23" stroke-width="35" stroke-linejoin="round"/><path d="M-125-86A152 152 0 0 0-146 42M125-86A152 152 0 0 1 146 42" fill="none" stroke="#3b434a" stroke-width="35"/><path d="M-134 4H-34M34 4H134M0 40V136" stroke="#aab3ba" stroke-width="25" fill="none"/><path d="M-112 4H-62M62 4H112M0 64V112" stroke="#59636b" stroke-width="9" stroke-linecap="round" fill="none"/><circle r="47" fill="#262c31" stroke="#aab3ba" stroke-width="7"/><circle r="17" fill="#59636b"/><g fill="#cfd6db"><circle cx="0" cy="-31" r="4.5"/><circle cx="27" cy="16" r="4.5"/><circle cx="-27" cy="16" r="4.5"/></g><path d="M-16-139H16V-101H-16Z" fill="#ffd23e"/></g>`;
const foot = (k, x, c, t) => `<g class="wp ${k}" transform="translate(${x} 34)"><rect width="118" height="300" rx="20" fill="rgba(255,255,255,.07)"/><svg width="118" height="300"><rect class="f" y="300" width="118" height="300" fill="${c}"/><path d="M26 60H92M26 105H92M26 150H92M26 195H92M26 240H92" stroke="rgba(255,255,255,.34)" stroke-width="9" stroke-linecap="round"/></svg><rect class="o" width="118" height="300" rx="20" fill="none"/><text x="59" y="350" text-anchor="middle">${t}</text></g>`;
export const wheelSVG = (cls = '') => `<svg viewBox="0 0 900 440" class="wzs ${cls}"><g transform="translate(270 222)"><g class="wa"><path d="${ARC}"/><path class="on" d="${ARC}" pathLength="100"/><path class="hd" d="M184-20 206 6 228-20"/></g>${wheel}<g class="wa"><rect x="94" y="-23" width="52" height="46" rx="6"/></g></g>${foot('LT', 580, 'var(--red)', 'Brake')}${foot('RT', 744, 'var(--blue)', 'Throttle')}</svg>`;

// draws hand angle and pedals into the picture
export function show(el, deg, thr, brk) { const w = el.querySelector('.ww'); if (!w) return; w.setAttribute('transform', `rotate(${deg.toFixed(1)})`); for (const [k, v] of [['RT', thr], ['LT', brk]]) el.querySelector(`.${k} .f`).setAttribute('y', (300 * (1 - v)).toFixed(0)); }

const CHIPS = [['A', 'Start'], ['MENU', 'Pause'], ['Y', 'Camera'], ['UP', 'Menus']];
export function wheelPages(ui) {
  const I = ui.input; let S = null, key = '', hint = '', want = '', el = null;
  const noWheel = () => { const W = I.custom.wheels, a = I.active; if (W && a && a.hub && W[keyOf(a.id)]) { W[keyOf(a.id)] = { ask: 1 }; I.poll(I.t, 0); ui.hooks.save(); } };      // he says that it is a controller
  const label = (id) => id.replace(/\s*\((standard gamepad )?vendor.*$/i, '').replace(/^[0-9a-f]{2,4}-[0-9a-f]{2,4}-/i, '').trim(), any = () => { try { return [...I.get() || []].filter(g => g); } catch (e) { return []; } };
  // everything of a question that does not change while it is on the screen
  const draw = () => {
    if (!el || !S) return; const [q, p] = S.ask, D = S.done.length, N = S.done.length + S.need.length + (S.k === 'check' ? 0 : 1), end = S.k === 'check'; el.className = `wz k-${S.k}${S.up ? ' up' : ''}${S.good > 0 && D ? ' good' : ''}`;
    el.querySelector('.q').textContent = q; el.querySelector('.p').innerHTML = end ? `${p}<br>If it turns more or less than yours, change its range: <a data-w="-">◄</a> <b>${S.set.deg}°</b> <a data-w="+">►</a>` : p; el.querySelector('.c').innerHTML = end ? S.coarse ? 'Your wheel only reports in coarse steps. Put the switch on it to PC and set it up again, then it steers much finer.' : 'Force feedback does not work in the browser yet. Switch on the centring spring in the wheel\'s own software, so that it returns to the middle.' : D ? '' : hint;
    el.querySelector('.dots').innerHTML = end ? '' : Array.from({ length: N }, (x, i) => `<i class="${i < D ? 'd' : ''}"></i>`).join(''); el.querySelector('.wzc').innerHTML = CHIPS.map(([k, t]) => { const c = S.ctl[k] || k === 'UP' && S.ctl.hat || S.std; return `<span class="${c ? 'd' : ''}${S.k === k ? ' s' : ''}">${c ? '<i>✓</i>' : ''}${t}</span>`; }).join(''); ui.foot();
  };
  const done = () => { const W = I.custom.wheels || (I.custom.wheels = {}); W[S.key] = S.set; for (const k of S.twins) W[k] = W[k] || { ask: 1 }; I.pick = S.w.i; ui.hooks.save(); ui.hooks.beep('select'); ui.back(); }, act = (a) => { if (!S) return; if (a === 'ok') { if (S.k === 'check') done(); else if (S.skip()) { ui.hooks.beep('menu'); draw(); } } else if (a === 'no') { ui.hooks.beep('back'); ui.back(); } else if (a === 'again') { S.reset(); draw(); } else if (a === 'hand') { S.byHand(); draw(); } else if (a === '+' || a === '-') { S.range(a === '+' ? 1 : -1); ui.hooks.beep('menu'); draw(); } else if (a === 'pad') { const d = dev(), known = d && d.g.mapping === 'standard'; ui.back(); noWheel(); if (!known) ui.wizard(); } };      // the browser knows the layout of this one: it works at once
  const onkey = (e) => { if (!e.repeat) want = want || { Enter: 'ok', NumpadEnter: 'ok', Escape: 'no', Backspace: 'no' }[e.code] || ''; };      // also a key that is only tapped between two pictures counts
  const dev = () => S.w && S.dev.get(S.w.i) || [...S.dev.values()].find(d => isWheel(d.id)) || [...S.dev.values()][0];
  const click = (e) => { const t = e.target.closest && e.target.closest('[data-w]'); if (t) act(t.dataset.w); };
  ui.addPage('wheel', {
    get S() { return S; }, scrim: 'full', own: 1, html: () => `<div class="wz"><div class="c"></div><div class="q"></div><div class="p"></div>${wheelSVG()}<div class="wzc"></div><div class="dots"></div></div>`,
    open() {
      const W = I.custom.wheels || (I.custom.wheels = {}), f = I.fresh; S = new Setup(() => I.get() || []); key = want = ''; addEventListener('keydown', onkey); hint = f ? Object.values(W).some(q => q.parts) ? 'This wheel reports differently than the last one, so it is set up once. Half a minute.' : 'Steering wheel found. Set it up once, it takes half a minute.' : ''; if (f) { const k = keyOf(f.id); W[k] = Object.assign(W[k] && W[k].parts ? W[k] : {}, { ask: 1 }); ui.hooks.save(); } ui.pg.addEventListener('click', click);
    },
    close() { S = null; el = null; removeEventListener('keydown', onkey); ui.pg.removeEventListener('click', click); },
    foot() { if (!S) return ''; const b = (a, k, t) => `<span data-w="${a}" class="back">${k ? `<kbd>${k}</kbd> ` : ''}${t}</span>`, end = S.k === 'check', g = dev(); return (end ? b('ok', 'Enter', 'Done') + b('again', '', 'Do it again') + (S.std ? b('hand', '', 'Set up pedals and buttons too') : '') : (S.canSkip ? b('ok', 'Enter', 'Skip') : '') + b('no', 'Esc', 'Cancel') + (S.done.length ? '' : b('pad', '', 'It is a controller, not a wheel'))) + `<span class="r">${g ? label(g.id) : ''}</span>`; },
    tick(dt) {
      if (!S) return; const n = ui.pg.querySelector('.wz'); if (n !== el) { el = n; draw(); } if (!el) return; const D0 = S.done.length, G = S.good > 0; if (want) { const a = want; want = ''; act(a); if (!S) return; } for (const e of I.edge) if (S.k === 'check' && (e === 'LEFT' || e === 'RIGHT')) act(e === 'LEFT' ? '-' : '+');
      const ch = S.tick(dt), q = `${S.k}${!!S.up}${S.twice > 0}${!!S.left}${S.dev.size}${S.dead}`; if (S.done.length > D0) ui.hooks.beep('select'); if (ch || q !== key || G !== S.good > 0) { key = q; draw(); }
      const w = S.wheel, k = S.k; if (k === 'turn') { const A = S.p > 0; el.classList.toggle('hold', A); show(el, demo(S.t), 0, 0); } else show(el, S.deg, w ? w.thr : k === 'RT' ? S.v : 0, w ? w.brk : k === 'LT' ? S.v : 0); el.querySelector('.wa .on').style.strokeDashoffset = 100 - 100 * S.p; if (w && k === 'check' && w.v.A > .5) this.seen = 1; else if (this.seen) { this.seen = 0; done(); }
    },
  });
  // shows what is meant: a quarter turn to the right, a moment there, back again
  const demo = (t) => { const q = t % 4.2, e = (x) => x * x * (3 - 2 * x); return 90 * (q < .5 ? 0 : q < 1.5 ? e(q - .5) : q < 3.1 ? 1 : q < 3.9 ? 1 - e((q - 3.1) / .8) : 0); };
  // what is it? The browser does not know, the person does
  const W1 = { t: 'Steering wheel', d: 'With pedals. Half a minute: turn it, press the pedals, choose three buttons.', on: () => { ui.open('wheel'); drop(); } }, C1 = { t: 'Controller', d: 'Xbox, PlayStation or another one with two sticks. One minute: press each control when asked.', on: () => { noWheel(); ui.wizard(); drop(); } }, drop = () => { const i = ui.stack.lastIndexOf('what'); if (i >= 0) ui.stack.splice(i, 1); };
  ui.addPage('what', { title: 'What are you connecting?', scrim: 'full', open() { ui.i.what = 0; }, items: () => any().some(g => isWheel(g.id)) || I.kind === 'wheel' ? [W1, C1] : [C1, W1] });
}
// ------------------------------------------------------------------ under Controls
const TAB = [['Wheel', 'Turns the kart\'s wheel exactly as far as yours'], ['Pedals', 'Throttle and brake, as far as you press them. Full brake can lock the rear wheels'], ['Start', 'Starts the drive. On the track: hold it to go back to the line'], ['Pause', 'Pause and settings. In the menus: back'], ['Camera', 'Next view, one of them without the wheel in the game. In the settings: next page'], ['D-pad', 'Moves through the menus. On the track: displays on or off']];
export const wheelHelp = () => `<div class="wzh">${wheelSVG('st')}<div class="kt">${TAB.map(q => `<b>${q[0]}</b><span>${q[1]}</span>`).join('')}</div></div>`;
