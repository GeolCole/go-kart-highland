// Scripted pads for the tests. The ids and layouts are the ones browsers are documented to report; no real pad was available here.
const btn = (n) => Array.from({ length: n }, () => ({ pressed: false, touched: false, value: 0 }));
export const IDS = {
  xboxChrome: { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', mapping: 'standard', na: 4, nb: 17 },
  xboxBT: { id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', mapping: 'standard', na: 4, nb: 17 },
  dsUSB: { id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', mapping: 'standard', na: 4, nb: 18 },
  dsBT: { id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', mapping: 'standard', na: 4, nb: 18 },
  dsEdge: { id: 'DualSense Edge Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0df2)', mapping: 'standard', na: 4, nb: 18 },
  dsFirefoxWin: { id: '054c-0ce6-DualSense Wireless Controller', mapping: '', na: 10, nb: 15, raw: 'win' },
  dsFirefoxLinux: { id: '054c-0ce6-Sony Interactive Entertainment DualSense Wireless Controller', mapping: '', na: 8, nb: 13, raw: 'linux' },
  dsFirefoxMac: { id: '54c-ce6-Wireless Controller', mapping: '', na: 10, nb: 15, raw: 'mac' },
  strange: { id: 'USB Gamepad (Vendor: 0079 Product: 0011)', mapping: '', na: 2, nb: 10 },
};
const RAW = { win: { rx: 2, ry: 5, lt: 3, rt: 4, A: 1, B: 2, X: 0, Y: 3, VIEW: 8, MENU: 9 }, mac: { rx: 2, ry: 3, lt: 4, rt: 5, A: 1, B: 2, X: 0, Y: 3, VIEW: 8, MENU: 9 }, linux: { rx: 3, ry: 4, lt: 2, rt: 5, A: 0, B: 1, X: 3, Y: 2, VIEW: 8, MENU: 9 } };
const STDB = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, VIEW: 8, MENU: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
export function makePad(which, index = 0) {
  const q = IDS[which], ef = []; const gp = { id: q.id, index, connected: true, mapping: q.mapping, axes: new Array(q.na).fill(0), buttons: btn(q.nb), timestamp: 0, effects: ef, vibrationActuator: { type: 'dual-rumble', effects: /xbox/i.test(q.id) ? ['dual-rumble', 'trigger-rumble'] : ['dual-rumble'], playEffect(t, o) { ef.push([t, o]); return Promise.resolve('complete'); }, reset() { ef.push(['reset']); return Promise.resolve('complete'); } } };
  const R = q.raw && RAW[q.raw]; if (R && gp.axes.length > 9) gp.axes[9] = 3.2857;
  gp.set = (o) => {
    if (o.lx !== undefined) gp.axes[0] = o.lx; if (o.ly !== undefined) gp.axes[1] = o.ly; const bset = (i, v) => { gp.buttons[i] = { pressed: v > .1, touched: v > 0, value: v }; };
    if (R) { if (o.rx !== undefined) gp.axes[R.rx] = o.rx; if (o.lt !== undefined) gp.axes[R.lt] = o.lt * 2 - 1; if (o.rt !== undefined) gp.axes[R.rt] = o.rt * 2 - 1; } else if (q.na >= 4) { if (o.rx !== undefined) gp.axes[2] = o.rx; if (o.lt !== undefined) bset(6, o.lt); if (o.rt !== undefined) bset(7, o.rt); }
    for (const k in o.b || {}) { const i = (R || STDB)[k]; if (i !== undefined) gp.buttons[i] = { pressed: !!o.b[k], touched: !!o.b[k], value: o.b[k] ? 1 : 0 }; } gp.timestamp++;
  }; return gp;
}
