// For the tests of the tilt steering (tilt.test.mjs in node, fx/s_tilt.cjs in a browser): the position of a phone in somebody's hands, and what a browser says about it
const RAD = Math.PI / 180;
// ---------------------------------------------------------------- a phone in somebody's hands, as the axes of the device in the room (x east, y north = away from the person, z up). back: 0 upright, 90 flat on its back, -70 overhead. turn(angle, how): how = 0 like a wheel (about the glass), 1 = one hand lower (about the line away from the person), .5 = between
const mul = (A, v) => A.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]), rot = (u, a) => { const [x, y, z] = u, c = Math.cos(a), s = Math.sin(a), C = 1 - c; return [[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]]; };
export function phone(back, angle, phi = 0, how = 0) { // -> the axes of the device (columns): to the right, to the top, out of the glass, for the device held upright
  const p = back * RAD, X = [1, 0, 0], Y = [0, Math.sin(p), Math.cos(p)], Z = [0, -Math.cos(p), Math.sin(p)], ax0 = [0, Math.cos(p * (1 - how)) , -Math.sin(p * (1 - how))], R = rot(ax0, phi * RAD), x = mul(R, X), y = mul(R, Y), z = mul(R, Z);      // turned about an axis away from the person: + = clockwise as he sees it
  const a = angle * RAD, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a)); return [x.map((q, i) => q * c + y[i] * s), x.map((q, i) => -q * s + y[i] * c), z];      // picture turned by `angle`: axes of the device from those of the picture
}
// what a browser makes of it: beta -180..180, gamma -90..90 (W3C, Z-X'-Y'')
export function euler([x, y, z]) { const r31 = x[2], r32 = y[2], r33 = z[2]; if (r33 > 0) return [Math.asin(Math.max(-1, Math.min(1, r32))) / RAD, Math.atan2(-r31, r33) / RAD]; if (r33 < 0) { let b = Math.PI - Math.asin(Math.max(-1, Math.min(1, r32))); if (b > Math.PI) b -= 2 * Math.PI; return [b / RAD, Math.atan2(r31, -r33) / RAD]; } const b = Math.asin(Math.max(-1, Math.min(1, r32))) / RAD; return r31 > 0 ? [b, -90] : [b > 0 ? 180 - b : -180 - b, -90]; }

