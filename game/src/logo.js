// The name of the game as a drawing: own letter shapes, leaning forward, one orange wedge. y goes up in the tables, one letter = one outline (holes included).
const G = {
  K: [92, [[0, 0], [0, 100], [28, 100], [28, 66], [55, 100], [94, 100], [59, 55], [96, 0], [60, 0], [36, 37], [28, 28], [28, 0]]],
  A: [106, [[0, 0], [34, 100], [72, 100], [106, 0], [75, 0], [53, 68], [31, 0]]],
  R: [92, [[0, 0], [0, 100], [68, 100], [91, 79], [91, 55], [75, 39], [95, 0], [62, 0], [45, 34], [28, 34], [28, 0]], [[28, 76], [57, 76], [62, 71], [62, 62], [57, 57], [28, 57]]],
  T: [84, [[0, 100], [86, 100], [86, 74], [57, 74], [57, 0], [29, 0], [29, 74], [0, 74]]],
  W: [144, [[0, 100], [31, 100], [42, 42], [57, 100], [87, 100], [102, 42], [113, 100], [144, 100], [118, 0], [86, 0], [72, 55], [58, 0], [26, 0]]],
  Y: [102, [[0, 100], [35, 100], [51, 66], [67, 100], [102, 100], [65, 39], [65, 0], [37, 0], [37, 39]]],
};
export const ORANGE = '#f26a1b', LEAN = .235;
const path = (p, x0) => 'M' + p.map(([x, y]) => `${(x + x0 + LEAN * y).toFixed(1)} ${(100 - y).toFixed(1)}`).join('L') + 'Z';
// the wedge that takes the place of the crossbar: points forward
const wedge = (x0) => path([[22, 9], [88, 26], [32, 43]], x0);
export function wordmark({ cls = 'wm', ink = '#fff', accent = ORANGE, label = 'Kart Away' } = {}) {
  const T = [['K', 0], ['A', 1], ['R', 5], ['T', 8], [' ', 0], ['A', 32], ['W', -17], ['A', -18], ['Y', -20]]; let x = 0, d = '', w = ''; T.forEach(([c, k], i) => { x += k; if (c === ' ') return; const g = G[c]; d += path(g[1], x) + (g[2] ? path(g[2], x) : ''); if (i === 5) w = wedge(x); x += g[0]; });
  return `<svg class="${cls}" viewBox="0 0 ${(x + LEAN * 100).toFixed(0)} 100" role="img" aria-label="${label}"><path fill="${ink}" fill-rule="evenodd" d="${d}"/><path fill="${accent}" d="${w}"/></svg>`;
}
// app icon: the K with the wedge flying out of it
export function mark(size = 512, pad = .2, bg = '#101316') { const s = size * (1 - 2 * pad) / 128, ox = (size - 130 * s) / 2, oy = (size - 100 * s) / 2, q = (p) => 'M' + p.map(([x, y]) => `${(ox + (x + LEAN * y) * s).toFixed(1)} ${(oy + (100 - y) * s).toFixed(1)}`).join('L') + 'Z'; return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${bg}"/><path fill="#fff" d="${q([[0, 0], [0, 100], [29, 100], [29, 62], [58, 100], [94, 100], [55, 50], [94, 0], [58, 0], [29, 38], [29, 0]])}"/><path fill="${ORANGE}" d="${q([[70, 79], [113, 50], [70, 21], [80, 50]])}"/></svg>`; }
