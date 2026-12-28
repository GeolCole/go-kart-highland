// A camera pose around the parked kart for `cams.over`. S = { a, e, d, t, f, pan }: a = angle from straight ahead of the kart (minus = from its right-hand side; the left
// is full of parked karts), e = height angle, d = distance, t = target in kart axes, f = lens (vertical angle), pan = how far the kart stands to the right of the middle.
export function around(st, S) {
  const h = st.h, C = Math.cos(h), Q = Math.sin(h), r = S.d * Math.cos(S.e), kx = S.t[0] + r * Math.cos(S.a), ky = S.t[1] + r * Math.sin(S.a), z = Math.max(.12, S.t[2] + S.d * Math.sin(S.e)), dx = S.t[0] - kx, dy = S.t[1] - ky;
  return { x: st.x + C * kx - Q * ky, y: st.y + Q * kx + C * ky, z, yaw: h + Math.atan2(dy, dx) + S.pan, pitch: Math.atan2(S.t[2] - z, Math.hypot(dx, dy)), roll: 0, fov: S.f, model: 'pit', focus: S.d - .1, bokeh: .55 };
}
// darker left edge for pages with a list over the bright yard: the text stays readable, the kart on the right stays free
export const EDGE = 'linear-gradient(90deg,rgba(9,11,13,.90) 0,rgba(9,11,13,.84) 18%,rgba(9,11,13,.70) 30%,rgba(9,11,13,.40) 39%,rgba(9,11,13,.12) 47%,rgba(9,11,13,0) 54%),linear-gradient(0deg,rgba(9,11,13,.62) 0,rgba(9,11,13,.34) 10%,rgba(9,11,13,0) 26%)';
