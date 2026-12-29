// The speed plan (Path.speeds in lines.js) has the look-ups in the grip tables written out, because it runs thousands of times a minute. Here is the same plan in its readable form, with Env.limit, acc and brakeMax:
// both must give the same numbers bit for bit. Whoever changes one of them changes the other.   node test/race-lines.test.mjs [plans]
import { Path, build, env, B, M, NH } from '../src/lines.js'; import { clamp } from '../src/phys.js'; build(); const E = env();
function plain(P, v0, use, brk = .5, vMax = 99, acc = 1, safe = .8, push = 0) {
  const grip = Math.max(use, .9), { k, v, vb, vl, dl, cap, th, br, t, m } = P;
  let g = P.i0; for (let i = 0; i < m; i++) { const q = Math.abs(k[i]) + 1e-6, uk = use * B.gain[g]; if (++g >= M) g = 0; let x = 12.5; for (let r = 0; r < 3; r++) x = Math.sqrt(uk * E.limit(x < 13.6 ? x : 13.6, 1) / q); vl[i] = x < vMax ? x : vMax; if (cap[i] < vl[i]) vl[i] = cap[i]; }
  // backwards: how fast may I be here so that foot off (and my kind of brake where the bend allows it) is still in time for what comes
  vb[m - 1] = vl[m - 1]; for (let i = m - 2; i >= 0; i--) { const w = vb[i + 1], u = w < 13.6 ? w : 13.6, ay = Math.min(w * w * Math.max(Math.abs(k[i]), i + 2 < m ? Math.abs(k[i + 2]) : 0), 20); let a = -E.acc(u, ay, 1); if (brk > 0) { const b = Math.min(.35 * brk, .75 * safe * E.brakeMax(u, ay)) * 5; if (b > 0) a += b * Math.max(0, -E.acc(u, ay, 2) - a) * clamp((1.02 * E.limit(u, 1) - ay) / (.12 * E.limit(u, 1)), .35, 1); } const x = Math.sqrt(w * w + 2 * (a > .3 ? a : .3) * dl[i]); vb[i] = x < vl[i] ? x : vl[i]; }
  // forwards from the present speed: foot down where possible, otherwise as much gas or brake as needed
  let x = v0 > .5 ? v0 : .5, tt = 0; v[0] = x; t[0] = 0; for (let i = 0; i < m - 1; i++) {
    const u = x < 13.6 ? x : 13.6, ay = Math.min(x * x * Math.abs(k[i]), 20), l1 = E.limit(u, 1), l0 = E.limit(u, 0), ac = E.acc(u, ay, 1), w = vb[i + 1], need = (w * w - x * x) / (2 * dl[i]); let a;
    let tm = acc * (ay <= grip * l0 ? 1 : l1 > l0 + .02 ? clamp((grip * l1 - ay) / (grip * (l1 - l0)), 0, 1) : 0); if (push > tm) tm = push; const af = ac + tm * (E.acc(u, ay < l0 ? ay : l0, 0) - ac);
    if (af <= need) { a = af; th[i] = tm; br[i] = 0; } else if (need >= ac) { a = need; th[i] = clamp((need - ac) / Math.max(.05, af - ac), 0, 1) * tm; br[i] = 0; }
    else { const y2 = Math.min(x * x * Math.max(Math.abs(k[i]), i + 3 < m ? Math.abs(k[i + 3]) : 0), 20), pb = Math.max(.15, ac - E.acc(u, ay, 2)), want = .2 * (ac - need) / pb, bm = safe * E.brakeMax(u, y2), b = want < bm ? want : Math.min(bm + .5 * (want - bm), bm * 1.3, .85); a = ac - pb * b * 5; th[i] = 0; br[i] = b; }
    let y = x * x + 2 * a * dl[i]; y = Math.sqrt(y > .3 ? y : .3); tt += dl[i] * 2 / (x + y); x = y; v[i + 1] = x; t[i + 1] = tt; } th[m - 1] = th[m - 2]; br[m - 1] = br[m - 2];
}
const N = Number(process.argv[2] || 3000); let s = 7; const R = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648, F = ['v', 'vb', 'vl', 'th', 'br', 't']; let bad = 0, n = 0; const seen = { slow: 0, brake: 0, half: 0, full: 0, cap: 0 };
for (let q = 0; q < N; q++) {
  const a = new Path(NH), b = new Path(NH); a.i0 = b.i0 = Math.floor(R() * M); let e = (R() - .5) * 2, d = 0; for (let i = 0; i < NH; i++) { d = (d + (R() - .5) * .02) * .95; const g = (a.i0 + i) % M; e = clamp(e + d, B.lo[g], B.hi[g]); a.e[i] = b.e[i] = e; if (R() < .02) { a.cap[i] = b.cap[i] = R() * 12; seen.cap++; } } a.shape(); b.shape();
  const o = [R() < .15 ? R() * 4 : 4 + 9.5 * R(), .7 + .35 * R(), R() < .1 ? 0 : 1.3 * R(), R() < .5 ? 99 : 1 + 12 * R(), R() < .4 ? 1 : .7 + .3 * R(), .5 + R(), R() < .8 ? 0 : R()]; a.speeds(...o); plain(b, ...o);
  for (const f of F) for (let i = 0; i < NH; i++) { n++; if (!Object.is(a[f][i], b[f][i])) { if (!bad++) console.log(`plan ${q}, ${f}[${i}]: ${a[f][i]} instead of ${b[f][i]}`); } } for (let i = 0; i < NH; i++) { if (a.v[i] < 4) seen.slow++; if (a.br[i] > 0) seen.brake++; if (a.th[i] >= 1) seen.full++; else if (a.th[i] > 0) seen.half++; }
}
console.log(`${bad ? 'FAIL' : 'ok  '} ${N} plans, ${n} numbers, ${bad} different (points below 4 m/s ${seen.slow}, on the brake ${seen.brake}, part throttle ${seen.half}, full ${seen.full}, speed limits ${seen.cap})`); process.exit(bad ? 1 : 0);
