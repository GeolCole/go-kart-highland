// Weather and time of day: one truth for picture, sound, physics and network. Pure JS, no DOM, runs in node.
//
//   const w = new Weather({ seed: 7, weather: 'dynamic', time: 'dynamic' }), o = w.at(t);        t = seconds since this weather began. The same object o comes back every time: read it, do not keep it
//
//   stage     what the game can show already: 11 = dry, 12 = with rain, storm, hail, 13 = with snow and frost, 14 = with the night. Default is STAGE below, new Weather({ stage: 13 }) is for trying things out.
//             Rain or snow that is not allowed yet passes as a dark front whose rain dries up before it reaches the ground
//   sun       real sun path of Cromwell on 29 December. One day takes ten minutes, the clock runs slower in the beautiful hours, the night is skipped: the sun slides along just below the horizon. t = 0 is today's evening (az 254, el 17)
//   days      every day has its own character, drawn from the seed: nor'wester, still and hot, cool and washed clean, ... with its haze, colour of the sunset, warmth, wind, direction, mist at sunrise and rare clouds. It glides into the next one while it is dark
//   spells    a chain of skies drawn from the seed. Rain and snow are planned as whole events: in every seven days two with rain (one in five of them a thunderstorm), in every ten one with snow, two out of three end while the sun is low in the evening
//   ground    water, puddles, soaked concrete, snow and slush are summed up in steps of 0.25 s and kept every 60 s, so any t is reached at once
//   live      new Weather({ weather: 'live', seed, start }): the real sun of this minute over the track (live.js), the weather is invented so that it fits season and hour (season.js). Nobody is asked, nothing leaves the page. start = seconds since 1970 at t = 0
//
// Everything that is summed up uses only + - * / and whole-number hashes: the same seed and t give the same numbers on every device, however they were reached.
import { LIVE, readLive, sunOf, sn, cs, asn } from './live.js';
import { guess } from './season.js';
export const STAGE = 11;                                                              // raised with every release: 0.11, 0.12, 0.13, 0.14

// ================================================================ exact helpers
const RAD = Math.PI / 180, clamp = (x, a, b) => x < a ? a : x > b ? b : x, sst = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x), mix = (a, b, u) => a + (b - a) * u;
const hash = (a, b, c) => { let h = Math.imul(a ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul(b + 0x7F4A7C15 | 0, 0xC2B2AE35) ^ Math.imul(c + 0x165667B1 | 0, 0x27D4EB2F); h = Math.imul(h ^ h >>> 15, 0x2C1B3C6D); h = Math.imul(h ^ h >>> 12, 0x297A2D39); return ((h ^ h >>> 15) >>> 0) / 4294967296; };
const noise = (seed, ch, x) => { const i = Math.floor(x), u = x - i, a = hash(seed, ch, i), b = hash(seed, ch, i + 1); return 2 * (a + (b - a) * u * u * (3 - 2 * u)) - 1; };   // smooth, -1 .. 1
const bump = (u, c, h, r) => sst((u - c + h + r) / r) * (1 - sst((u - c - h) / r));      // rises within r, stays from c - h to c + h, falls within r

// ================================================================ sun: hour angle H (degrees, 0 = highest, + = afternoon) -> height and direction. Declination so that the path runs exactly through az 254, el 17 (-23.15; the almanac says -23.2)
const sL = sn(-45.04), cL = cs(-45.04), sD = sL * sn(17) + cL * cs(17) * cs(254), cD = Math.sqrt(1 - sD * sD), DEEP = 2.5;
export const shallow = (e) => e >= -7 ? e : -7 - (-7 - e) / (1 + (-7 - e) / DEEP);          // below -7 the night is flattened: never deeper than about -9
const elReal = (H) => asn(sL * sD + cL * cD * cs(H)), elOf = (H) => shallow(elReal(H));
const azOf = (H) => { const a = Math.atan2(-cD * sn(H), sD * cL - cD * sL * cs(H)) / RAD; return a < 0 ? a + 360 : a; };
const hourOf = (el) => { let a = 0, b = 180; const q = (sn(el) - sL * sD) / (cL * cD); for (let i = 0; i < 50; i++) { const m = .5 * (a + b); if (cs(m) > q) a = m; else b = m; } return .5 * (a + b); };                        // afternoon side
// The day as knots: seconds into the day, hour angle, speed there (degrees per second). Between them cubic curves, so the speed never jumps. deep = with a real night of 100 s between el -7 and -6 (from stage 14 on), otherwise the clock jumps it in 20 s
const H15 = hourOf(15), H0 = hourOf(0), KN = [[0, -hourOf(-6), .30], [45, -H0, .22], [155, -H15, .30], [355, H15, .22], [530, H0, .16], [580, hourOf(-7), .36]];
const makeClock = (deep) => {
  const DAY = deep ? 680 : 600, kn = [...KN, [DAY, 360 - hourOf(-6), .30]], up = deep ? elReal : elOf, TD = [[0, 9.5], [45, 10], [155, 14], [290, 25], [355, 23.5], [530, 18.5], [580, 14], [DAY, 9.5]];
  const hourAt = (u) => { let i = 0; while (i < kn.length - 2 && u >= kn[i + 1][0]) i++; const [t0, h0, d0] = kn[i], [t1, h1, d1] = kn[i + 1], T = t1 - t0, x = (u - t0) / T, y = 1 - x; return h0 * y * y * (1 + 2 * x) + h1 * x * x * (3 - 2 * x) + T * x * y * (d0 * y - d1 * x); };
  const elAt = (u) => up(hourAt(u)), when = (el, a, b) => { const r = elAt(b) > elAt(a); for (let i = 0; i < 50; i++) { const m = .5 * (a + b); if (elAt(m) < el === r) a = m; else b = m; } return .5 * (a + b); };        // second of the day at which the sun stands at el, between a and b
  const T0 = when(17, 280, 400), EL = new Float64Array(DAY + 2); for (let i = 0; i <= DAY + 1; i++) EL[i] = elAt(i % DAY);                          // T0: t = 0 lies here in the day
  return { deep, DAY, mid: deep ? 630 : DAY, up, hourAt, when, T0, elNear: (u) => { const i = Math.floor(u); return EL[i] + (EL[i + 1] - EL[i]) * (u - i); }, tempAt: (u) => { let i = 0; while (i < TD.length - 2 && u >= TD[i + 1][0]) i++; return mix(TD[i][1], TD[i + 1][1], sst((u - TD[i][0]) / (TD[i + 1][0] - TD[i][0]))); } };
};
const SHORT = makeClock(false); let LONG = null; const clockOf = (stage) => stage >= 14 ? LONG || (LONG = makeClock(true)) : SHORT;
export const EVENING = (el, stage = STAGE) => { const c = clockOf(stage); return c.when(el, 280, 579) - c.T0; }, DAYLEN = SHORT.DAY;                 // t at which the sun of the first evening stands at el (add w.len for the next day)
// strength of the sun on the ground, 0 below the horizon .. 1 at noon. Low sun counts more than its height alone: the ground is still warm from the day
export const sunPower = (el) => { if (el <= 0) return 0; const x = sn(el); return 1.54 * x / (x + .5); };
// locked times: az, el, second of the day (for the temperature). The mountains stand 4 to 6 degrees high in the east and in the west: at 5.5 the sun is just clear of them
const U = SHORT.when, LOCKT = { sunrise: [azOf(-hourOf(5.5)), 5.5, U(5.5, 45, 155)], morning: [azOf(-hourOf(20)), 20, U(20, 100, 250)], noon: [azOf(14), elOf(14), 270], evening: [254, 17, SHORT.T0], sunset: [azOf(hourOf(5.5)), 5.5, U(5.5, 355, 530)], dusk: [azOf(hourOf(-3)), -3, 552], night: [azOf(172), elReal(172), 630] };

// ================================================================ skies. cover = share of the sky with clouds, dens = how dark they are, type = their kind (0 single heaps, .5 broken sheets, 1 one closed layer), high = thin streaks high up, base = height of their lower edge (m); open = how free the sky is where the sun stands (the picture keeps a gap there), gust = wind at the ground
const CH = 9;                                                                         // cover dens type high base open gust rain snow
export const SKIES = {
  clear: [.06, .35, 0, .35, 1700, 1, .12], few: [.24, .45, .05, .30, 1500, .92, .18], broken: [.55, .60, .35, .15, 1250, .62, .28], grey: [.93, .70, .78, 0, 1000, .06, .28],
  drizzle: [.98, .74, .92, 0, 700, 0, .24], rain: [1, .86, 1, 0, 620, 0, .45], heavy: [1, 1, 1, 0, 520, 0, .80], flurries: [.92, .66, .80, 0, 850, .15, .30], snow: [1, .84, 1, 0, 480, 0, .26],
  shower: [.80, .92, .55, .05, 850, .80, .38], clearing: [.58, .90, .42, .25, 1050, .95, .36],                                  // rain with the sun already under the edge of the cloud; dark clouds moving off
  heaps: [.46, .60, .06, .20, 1450, .74, .22],                                                                                 // fair-weather heaps instead of broken sheets, on some days
  heat: [.36, .74, .03, .25, 1500, .80, .10], front: [.95, .97, .55, .05, 760, .03, .92],                                      // towers grow in the hot air; the dark edge of a thunderstorm with its first gust
};
const DRY = ['clear', 'few', 'broken', 'grey'], UP = [1, .55, .20, 0];                  // chance that the next dry sky is the darker neighbour
export const WEATHERS = ['dynamic', 'live', 'sunny', 'cloudy', 'windy', 'mist', 'drizzle', 'rain', 'storm', 'snow'], TIMES = ['dynamic', 'sunrise', 'morning', 'noon', 'evening', 'sunset', 'dusk', 'night'];
const FROM = { drizzle: 12, rain: 12, storm: 12, snow: 13, night: 14 };                 // the version from which on a choice exists
export const choices = (stage = STAGE) => ({ weather: WEATHERS.filter(x => !(FROM[x] > stage)), time: TIMES.filter(x => x !== 'dusk' && !(FROM[x] > stage)) });                    // for the settings page, in this order

// ================================================================ characters of a day: from .. to for haze (1 = the evening of the film), red (0 = its gold, below 0 paler, 1 deep red), warm (degrees more or less), blow (factor for the wind at the ground), dir (where the weather comes from), U (m/s at the clouds, three to four times the real speed)
// p = share of the days; up = how readily clouds build up; thin, thick = chance of ground mist and of valley fog at sunrise; ev, mo = rare clouds in the evening and in the morning with their chances
const AIR = {
  nor:   { p: .15, haze: [.55, .85], red: [.1, .7], warm: [3, 7], blow: [1, 1.3], dir: [296, 318], U: [44, 56], up: .8, thin: 0, thick: 0, windy: 1, lens: [.75, 1], arch: [.7, 1], ev: { mack: .25 }, mo: { mack: .2 } },                                    // the nor'wester: warm, very clear, lens clouds and the arch over the ranges
  west:  { p: .05, haze: [.5, .7], red: [-.4, .1], warm: [-4, 0], blow: [1, 1.3], dir: [238, 268], U: [44, 54], up: .9, thin: 0, thick: 0, windy: .85, lens: [0, 0], arch: [0, 0], ev: { mack: .15, virga: .2, lens: .25 }, mo: { virga: .15 } },
  still: { p: .24, haze: [1.5, 2.8], red: [.3, 1], warm: [3, 8], blow: [.35, .6], dir: [236, 296], U: [20, 27], up: .55, thin: .26, thick: .27, windy: 0, lens: [0, 0], arch: [0, 0], ev: { mack: .15, halo: .2, anvil: .3 }, mo: { mack: .15, halo: .2 } },                    // hot and hazy, heavy air
  cool:  { p: .18, haze: [.5, .7], red: [-.6, 0], warm: [-7, -2], blow: [.8, 1.2], dir: [222, 250], U: [32, 40], up: .9, thin: .17, thick: .10, windy: 0, lens: [0, 0], arch: [0, 0], ev: { mack: .2, virga: .15, lens: .08 }, mo: { virga: .12, mack: .15 } },          // air from the south, washed clean
  fair:  { p: .38, haze: [.8, 1.5], red: [-.2, .55], warm: [-2, 3], blow: [.7, 1.1], dir: [236, 284], U: [29, 38], up: 1, thin: .12, thick: .08, windy: 0, lens: [0, 0], arch: [0, 0], ev: { mack: .26, halo: .18, virga: .12, anvil: .06, lens: .06 }, mo: { mack: .2, halo: .15 } },
};
const MOOD = ['haze', 'red', 'warm', 'blow', 'windy', 'lens', 'arch', 'dew', 'frost', 'mist', 'thick', 'aurora'];

// ================================================================ water and snow on flat concrete (nobody drives there). ground.js uses the same rules for every cell of the track. Time runs about as fast as the sun does: a shower dries in minutes, not in hours
//   film: what the rain brings runs off faster the deeper it is; steady rain of R mm/h stands .105 sqrt(R) mm deep (road engineers' formula for 10 m at 2 %): drizzle .08, rain .21, heavy .42
export const WATER = { fill: 3 / 3600, a: 1 / (.105 * .105), dry0: .00025, sun: .0022, wind: .0006 };
export const drying = (sun, gust, temp) => (WATER.dry0 + WATER.sun * sun + WATER.wind * gust) * clamp(.35 + temp / 26, .25, 1.35);                                    // mm/s that go into the air
export const filmStep = (f, rain, ev, dt) => { const n = f + dt * WATER.fill * (rain - f * f * WATER.a) - dt * ev * (f > .02 ? 1 : f / .02); return n < 1e-4 && rain <= 0 ? 0 : n < 0 ? 0 : n > .5 ? .5 : n; };       // the last thin film clings to the pores
export const SNOW = { fall: .014, track: .62, maxG: 8, maxT: 3, warm: .004, sun: .018, water: 9 };                  // cm/s per mm/h on grass; share that stays on cold concrete; limits; melting in cm/s per degree and at full sun; mm/h of rain that 0.024 cm/s of melting snow is like
export const melting = (sun, temp, rain) => (temp > 0 ? SNOW.warm * temp : 0) + SNOW.sun * sun * (temp > -2 ? 1 : .3) + (temp > 0 ? .002 * rain : 0);
const NS = 8, SOAK = 0, FILM = 1, POOL = 2, SNG = 3, SNT = 4, SLUSH = 5, STEAM = 6, CHILL = 7, STEP = .25, KEEP = 240;                                       // chill = how far the concrete has cooled down: snow stays only on cold ground
const isSnow = (k) => k === 'flurries' || k === 'thick', wash = (rain, row) => rain > 0 ? clamp(rain / 2, 0, 1) : 0;

export class Weather {
  constructor({ seed = 1, weather = 'dynamic', time = 'dynamic', stage = STAGE, start = 0, self = true } = {}) {
    this.seed = seed | 0; this.stage = stage; this.weather = !WEATHERS.includes(weather) ? 'dynamic' : FROM[weather] > stage ? 'cloudy' : weather; this.time = !TIMES.includes(time) ? 'dynamic' : FROM[time] > stage ? 'dusk' : time; this.fix = LOCKT[this.time] || null; this.ck = clockOf(stage); this.len = this.ck.DAY; this.live = this.weather === 'live'; this.self = self; this.epoch = start; this.nr = 0;
    this.keys = []; this.ev = []; this.bolts = []; this.ice = []; this.days = []; this.lv = []; this.T = 0; this.q = 1; this.k = 1; this.ki = 0; this.ei = 0; this.wi = 0; this.bi = 0; this.tb = -99; this.first = 0; this.now = 0; this.row = new Float64Array(CH); this.row2 = new Float64Array(CH); this.m1 = {}; this.m2 = {};                // chain: keys = [t, nine numbers], ev = { s, e, kind, gold, dry }
    this.wa = 248 + 36 * (this.rnd() - .5); const D = this.day(0); this.wt = [[0, D.vx, D.vy, 0, 0]]; this.vx = D.vx; this.vy = D.vy; this.px = this.py = 0;
    this.begin(); this.A = Float64Array.from(this.S0); this.B = Float64Array.from(this.S0); this.n = 0; this.kept = new Map([[0, Float64Array.from(this.S0)]]); this.adv(this.B, 0);
    this.o = {}; this.at(0);
  }
  rnd() { return hash(this.seed, 77, this.nr++); }
  between(a, b) { return a + (b - a) * this.rnd(); }

  // ---------------------------------------------------------------- the character of day k (0 = the day in which t = 0 lies)
  day(k) {
    let D = this.days[k]; if (D) return D; const s = this.seed, W = this.weather, H = (c) => hash(s, 50 + c, k), E = W === 'dynamic' && k > 0 ? this.event(k) : null, kind = E && E.kind; let r = H(0), g = 'fair'; for (const n in AIR) { if (r < AIR[n].p) { g = n; break; } r -= AIR[n].p; }
    if (k > 0 && hash(s, 50, k - 1) < AIR.nor.p && g !== 'nor' && H(1) < .7) g = 'cool';                                                      // behind a nor'wester comes the cool air from the south
    if (kind === 'storm') g = 'still'; else if (kind && isSnow(kind)) g = 'cool'; else if (kind && g === 'still') g = 'fair'; if (W === 'windy') g = H(1) < .8 ? 'nor' : 'west'; if (W === 'mist' || W === 'storm') g = 'still'; if (W === 'snow') g = 'cool'; if ((W === 'drizzle' || W === 'rain') && g !== 'cool') g = 'fair'; if (W === 'cloudy' && AIR[g].windy) g = 'fair'; if (W === 'sunny' && AIR[g].windy) g = 'cool';
    const A = AIR[g], R = (c, x) => mix(x[0], x[1], H(c)), calm = W === 'sunny' && k === 0, wet = kind && !E.dry && !isSnow(kind), m = H(2), dir = R(3, wet && g !== 'still' ? [230, 285] : A.dir), v = R(4, A.U);                       // calm: the locked sunny evening is exactly the picture of today
    D = this.days[k] = { air: g, up: A.up, puffy: g !== 'nor' && H(19) < .55, haze: calm ? 1 : R(5, A.haze), red: calm ? 0 : R(6, A.red), warm: calm ? 0 : R(7, A.warm) - (kind === 'thick' ? 3 : 0), blow: calm ? 1 : R(8, A.blow), windy: A.windy * (W === 'windy' ? 1 : mix(.75, 1, H(9))), lens: R(10, A.lens), arch: R(11, A.arch), dir, v, vx: v * sn(dir + 180), vy: v * cs(dir + 180),
      thick: m < A.thick ? mix(.75, 1, H(12)) : 0, mist: m < A.thick ? .5 : m < A.thick + A.thin ? mix(.55, 1, H(12)) : 0, dew: H(13) < (A.windy ? .1 : .65) ? mix(.5, 1, H(14)) : 0, frost: this.stage >= 13 && g === 'cool' && !kind && H(15) < .4 ? mix(.6, 1, H(16)) : 0, aurora: H(17) < 1 / 6 ? mix(.6, 1, H(18)) : 0, spots: [] };
    if (D.frost) { D.warm = Math.min(D.warm, -5); D.dew = 0; } if (W === 'mist') { D.haze = mix(1, 1.6, H(5)); D.thick = 1; D.mist = 1; }
    // one rare cloud in the morning, one in the evening, sometimes the ring round the high sun
    const spot = (c, list, u0, u1, h0, h1, ramp) => { let x = H(c); for (const f in list) { if (x < list[f]) { D.spots.push({ f, c: mix(u0, u1, H(c + 1)), h: mix(h0, h1, H(c + 2)), r: ramp, a: mix(.65, 1, H(c + 3)) }); return; } x -= list[f]; } };
    if (!calm && !(kind && !E.dry)) { spot(20, A.mo, 105, 140, 25, 50, 50); spot(30, A.ev, 445, 492, 38, 52, 54); spot(40, { halo: .1 }, 220, 330, 25, 50, 45); } D.anvA = mix(50, 140, H(48)); D.anvD = mix(24, 42, H(49)); return D;                          // the far tower stands in the east or south-east, golden in the evening sun
  }
  // the character of this moment
  mood(t, m) {
    if (this.live) return this.moodLive(t, m); const c = this.ck, q = t + c.T0 + c.DAY - c.mid, k = this.fix && this.weather === 'sunny' ? 0 : Math.floor(q / c.DAY), u = q - k * c.DAY, h = this.fix ? 120 : 25; let a = this.day(k), b = a, x = 0;
    if (u > c.DAY - h && u < c.DAY) { b = this.day(k + 1); x = sst((u - c.DAY + h) / (2 * h)); } else if (u < h && k > 0) { a = this.day(k - 1); x = sst((u + h) / (2 * h)); } for (const f of MOOD) m[f] = a[f] + (b[f] - a[f]) * x; return m;
  }

  // ---------------------------------------------------------------- the chain
  key(t, sky, rain = 0, snow = 0, vary = 1, over = null) {
    const S = SKIES[sky], r = new Float64Array(CH + 1); r[0] = t; for (let i = 0; i < 7; i++) r[i + 1] = S[i]; const c = S[0]; r[1] = clamp(c + vary * (this.rnd() - .5) * (c > .9 ? .04 : c > .7 ? .10 : .5 * c + .03), 0, 1); r[2] = clamp(S[1] + vary * (this.rnd() - .5) * .14, 0, 1); r[4] = clamp(S[3] * (1 + vary * 1.4 * (this.rnd() - .5)), 0, 1); r[5] = S[4] * (1 + vary * .16 * (this.rnd() - .5));
    r[8] = rain; r[9] = snow; if (over) for (const i in over) r[+i + 1] = over[i]; r.sky = sky; const K = this.keys; if (K.length && t <= K[K.length - 1][0]) r[0] = K[K.length - 1][0] + .5; K.push(r);
  }
  begin() {
    this.S0 = new Float64Array(NS); const S = this.S0, W = this.weather, on = (kind) => this.ev.push({ s: -200, e: 1e9, kind, gold: 0 });
    if (W === 'dynamic') { const x = hash(this.seed, 60, 0), s = x < .3 ? 0 : x < .75 ? 1 : 2, n = s === 2 && this.day(0).puffy ? 'heaps' : DRY[s]; this.q = s; this.key(0, n); this.key(this.T = this.between(45, 80), n); }
    else if (W === 'sunny') { this.key(0, 'clear', 0, 0, 0); this.key(1e9, 'clear', 0, 0, 0); this.T = 1e9; }
    else if (W === 'live') { this.key(0, 'few', 0, 0, 0); this.key(600, 'few', 0, 0, 0); on('live'); }
    else if (W === 'cloudy') { this.q = 2; const s = this.day(0).puffy ? 'heaps' : 'broken'; this.key(0, s); this.key(this.T = 40, s); }
    else if (W === 'windy') { this.key(0, 'few'); this.key(this.T = 40, 'few'); }
    else if (W === 'mist') { this.key(0, 'few', 0, 0, 1, { 6: .06 }); this.key(this.T = 40, 'few', 0, 0, 1, { 6: .06 }); }
    else if (W === 'drizzle') { this.key(0, 'drizzle', .6); this.key(this.T = 25, 'drizzle', .6); S[SOAK] = 1; S[FILM] = .08; S[POOL] = .12; on('drizzle'); }
    else if (W === 'rain') { this.key(0, 'rain', 4); this.key(this.T = 25, 'rain', 4.5); S[SOAK] = 1; S[FILM] = .2; S[POOL] = .75; on('rain'); }
    else if (W === 'storm') { this.key(0, 'front', 3); this.key(this.T = 18, 'front', 5); S[SOAK] = 1; S[FILM] = .18; S[POOL] = .7; on('storm'); }
    else { this.key(0, 'snow', 0, 2.2); this.key(this.T = 25, 'snow', 0, 2.4); S[SOAK] = 1; S[FILM] = .02; S[SNG] = 4.5; S[SNT] = 1.4; S[CHILL] = 1; on('thick'); }
  }
  // the wet event of day k, or null. In every seven days two with rain, never two days running, in every ten one with snow. dry = this version of the game cannot show it yet
  event(k) {
    const s = this.seed, H = (c) => hash(s, 1000 + c, k), snow = Math.floor(hash(s, 901, Math.floor(k / 10)) * 10) === k % 10, b = Math.floor((k + 6) / 7), i = (k + 6) % 7, p = Math.floor(hash(s, 902, b) * 7), d = 2 + Math.floor(hash(s, 903, b) * 4); if (!snow && i !== p && i !== (p + d) % 7) return null;
    const c = this.ck, r = H(1), kind = snow ? r < .42 ? 'flurries' : 'thick' : r < .25 ? 'drizzle' : r < .59 ? 'rain' : r < .79 ? 'heavy' : 'storm', dry = this.stage < (snow ? 13 : 12), D = dry ? [80, 130] : { flurries: [100, 190], thick: [190, 270], drizzle: [120, 190], rain: [130, 220], heavy: [160, 240], storm: [190, 250] }[kind], len = mix(D[0], D[1], H(2)), gold = H(3) < .68 ? 1 : 0;
    return { s: 0, e: c.DAY * k - c.T0 + (gold ? c.when(7 + 11 * H(4), 280, 529) : kind === 'storm' ? mix(270, 340, H(4)) : mix(75, 325, H(4))), len, kind, gold, dry };
  }
  // dry skies from this.T up to time b, neighbours only
  dry(b) {
    let q = this.q, t = this.T; const W = this.weather, c = this.ck; while (b - t > 95) {
      const x = this.rnd(); q = W === 'cloudy' ? (q === 2 ? (x < .45 ? 1 : 3) : 2) : W === 'mist' ? 1 - Math.min(q, 1) : W === 'windy' ? (q === 1 ? (x < .6 ? 2 : 0) : 1) : x < UP[q] * (q ? this.day(Math.floor((t + c.T0) / c.DAY)).up : 1) ? q + 1 : q - 1;
      const r = this.between(32, 58), d = Math.min(this.between(45, 115), Math.max(5, b - t - r - 20)), o = W === 'mist' ? { 6: .06 } : null; const name = q === 2 && this.day(Math.floor((t + c.T0) / c.DAY)).puffy ? 'heaps' : DRY[q]; this.key(t + r, name, 0, 0, 1, o); this.key(t + r + d, name, 0, 0, 1, o); t += r + d; } this.q = q; this.T = Math.max(t, b - 20);
  }
  // n strokes of lightning between a and b, never two within 9 s; f of them are real forks, the others light up a cloud from inside
  strokes(a, b, n, f) { let left = n, forks = f; const d = (b - a) / n; for (let i = 0; i < n; i++, left--) { const t = Math.max(this.tb + 9, a + d * (i + .8 * this.rnd())), k = this.rnd() * left < forks ? 1 : 0; forks -= k; if (t > b + 5) return; this.tb = t; this.bolts.push({ t, k, d: k ? this.between(1300, 5200) : this.between(2500, 9500), a: 360 * this.rnd(), s: Math.floor(1e9 * this.rnd()), p: this.between(.5, 1) }); } }
  hail(a) { const l = this.between(20, 40); this.ice.push({ a, b: a + l, h: this.between(.6, 1) }); }
  grow() {
    const W = this.weather, R = (a, b) => this.between(a, b); let t = this.T;
    if (W === 'live') { const K = this.keys, a = K[K.length - 1], r = Float64Array.from(a); r[0] = a[0] + 600; r.sky = a.sky; K.push(r); return; }
    if (W === 'cloudy' || W === 'windy' || W === 'mist') { this.dry(t + 600); return; }
    if (W === 'drizzle') { const d = R(18, 45), x = R(.35, .95); this.key(t + d, 'drizzle', x); this.T = t + d; return; }
    if (W === 'rain') {                                                                // locked on rain: rain, a downpour now and then, and between them the sun under the edge of the cloud while it still rains
      const a = t + R(20, 30); this.key(a, 'rain', R(3, 6)); this.key(a + R(25, 60), 'rain', R(3, 6)); const h = a + 80, l = R(25, 50), x = R(11, 19); this.key(h, 'heavy', x); this.key(h + l, 'heavy', x * R(.8, 1.1)); if (this.rnd() < .6) this.strokes(h, h + l, 1 + Math.floor(R(0, 2)), 0); t = h + l + R(18, 28); this.key(t, 'rain', R(3, 5)); this.key(t + R(10, 40), 'rain', R(2, 4)); t += 65;
      if (this.rnd() < .6) { this.key(t, 'shower', R(.8, 1.6)); this.key(t += R(20, 38), 'shower', R(.7, 1.4)); } this.T = t; return;
    }
    if (W === 'storm') {                                                               // locked on storm: downpours with strokes, between them it only rains and the next dark edge comes
      const a = t + R(14, 22), x = R(14, 25), l = R(45, 75); this.key(a, 'heavy', x, 0, 1, { 6: .9 }); this.key(a + l * .5, 'heavy', x * R(.8, 1.1), 0, 1, { 6: .8 }); this.key(a + l, 'heavy', x * R(.6, .9), 0, 1, { 6: .85 }); this.strokes(a - 8, a + l, 3 + Math.floor(R(0, 2)), 1 + Math.floor(R(0, 2))); if (this.rnd() < .25) this.hail(a + R(4, 14));
      const c = a + l + R(16, 26), d = c + R(15, 40); this.key(c, 'rain', R(2.5, 5)); this.key(d, 'rain', R(2, 4)); this.key(this.T = d + R(16, 24), 'front', R(1.5, 3)); return;
    }
    if (W === 'snow') { const a = t + R(25, 45), x = R(1.6, 3.6); this.key(a, 'snow', 0, x); this.key(t = a + R(30, 80), 'snow', 0, x * R(.8, 1.2)); if (this.rnd() < .4) { this.key(t + 30, 'flurries', 0, R(.4, .8)); this.key(t += R(50, 70), 'flurries', 0, .5); } this.T = t; return; }
    // dynamic: find the next event, fill up to it with dry skies, then play it
    let E = null; while (!E) E = this.event(this.k++); const c = this.ck, L = E.len, last = this.ev.length ? this.ev[this.ev.length - 1].e + 240 : 185; E.s = E.e - L; if (E.s < last) { E.s = last; E.e = last + L; E.gold = 0; const u = (E.e + c.T0) % c.DAY, el = c.elNear(u); if (u > 280 && el > 4 && el < 20) E.gold = 1; }
    const { s, e, kind, gold, dry } = E, snow = isSnow(kind), storm = kind === 'storm' && !dry, lead = snow ? 105 : storm ? 120 : 78; this.ev.push(E); this.dry(s - lead);
    if (storm) { this.key(s - lead + 45, 'heat'); this.key(s - 46, 'heat', 0, 0, 1, { 0: .62, 1: .88, 5: .5 }); this.key(s - 24, 'front', 0, 0, 1, { 0: .86, 6: .6 }); this.key(s - 12, 'front', 0, 0, 0); this.key(s, 'front', 0, 0, 0, { 0: .98, 2: .8, 5: 0 }); }                       // the towers grow, the sun goes, the first gust, then the first drop
    else { this.key(s - lead + 26, 'broken', 0, 0, 1, { 1: .7 }); this.key(s - 28, 'grey', 0, 0, 1, { 1: snow ? .70 : kind === 'heavy' ? .92 : .8, 5: .05 }); this.key(s, 'grey', 0, 0, 0, { 1: snow ? .72 : kind === 'heavy' ? .96 : .82, 5: 0 }); }       // clouds close, then the first drop
    if (dry) { this.key(s + 24, 'grey', 0, 0, 1, { 1: .86, 5: .02, 6: .4 }); this.key(e - 30, 'grey', 0, 0, 1, { 1: .84, 5: .05, 6: .38 }); }
    else if (kind === 'drizzle') { this.key(s + 18, 'drizzle', R(.35, .7)); this.key(s + L * .5, 'drizzle', R(.5, 1)); this.key(e - 26, 'drizzle', R(.4, .8)); }
    else if (kind === 'rain') { this.key(s + 12, 'drizzle', .8); this.key(s + 32, 'rain', R(2.2, 5)); this.key(s + L * .55, 'rain', R(2.6, 6)); this.key(e - 34, 'rain', R(2, 4)); }
    else if (kind === 'heavy') { this.key(s + 10, 'drizzle', 1); this.key(s + 30, 'rain', R(3, 5)); const x = R(11, 21), h = L * .3; this.key(s + 58, 'heavy', x); this.key(s + 58 + h, 'heavy', x * R(.75, 1.1)); if (this.rnd() < .6) this.strokes(s + 60, s + 60 + h, 2, 0); this.key(Math.min(s + 80 + h, e - 38), 'rain', R(3, 5)); this.key(e - 32, 'rain', R(2, 3.5)); }
    else if (storm) {
      const x = R(16, 25), h = s + 30 + L * .3; this.key(s + 12, 'heavy', x * .5, 0, 1, { 6: .92 }); this.key(s + 30, 'heavy', x, 0, 1, { 6: .88 }); this.key(h, 'heavy', x * R(.8, 1), 0, 1, { 6: .8 }); this.key(h + 18, 'rain', R(4, 7), 0, 1, { 6: .55 }); this.key(s + L * .66, 'heavy', R(9, 16)); this.key(e - 32, 'rain', R(2, 4));
      const f = 2 + Math.floor(R(0, 3)); this.strokes(s - 26, e - 24, f + 3 + Math.floor(R(0, 2)), f); if (this.rnd() < 1 / 3) this.hail(s + 26 + R(0, 14));
    }
    else if (kind === 'flurries') { this.key(s + 22, 'flurries', 0, R(.25, .5)); this.key(s + L * .5, 'flurries', 0, R(.3, .65)); this.key(e - 24, 'flurries', 0, R(.2, .4), 1, gold ? { 5: .5 } : null); }
    else { this.key(s + 28, 'flurries', 0, .5); this.key(s + 62, 'snow', 0, R(1.7, 3.6)); this.key(e - 44, 'snow', 0, R(1.7, 3.6)); this.key(e - 16, 'flurries', 0, .5, 1, gold ? { 5: .55 } : null); }
    if (!snow || dry) this.key(e - 11, 'shower', dry ? 0 : kind === 'drizzle' ? .35 : .9, 0, 1, gold ? { 5: .85 } : { 5: .35, 0: .88 });
    this.key(e, 'shower', 0, 0, 0, gold ? { 0: .74, 5: .95 } : { 0: .82, 5: .5 }); this.key(e + 26, 'clearing', 0, 0, 1, gold ? null : { 5: .8 }); this.key(e + 72, 'clearing', 0, 0, 1, { 0: .46, 1: .8 }); this.T = e + 72; this.q = this.rnd() < .6 ? 1 : 2; if (this.q === 1) { this.key(e + 130, 'few'); this.T = e + 130; }
  }
  // the nine numbers of the sky at time t (hint i: index of the key to begin searching from)
  sky(t, row, i) {
    const K = this.keys; while (K[K.length - 1][0] <= t) this.grow(); if (i >= K.length - 1 || K[i][0] > t) i = 0; if (K[i + 1][0] <= t && (i + 9 >= K.length - 1 || K[i + 9][0] <= t)) { let b = K.length - 1; while (b - i > 1) { const m = (i + b) >> 1; if (K[m][0] <= t) i = m; else b = m; } } while (K[i + 1][0] <= t) i++;
    const a = K[i], b = K[i + 1], u = t <= a[0] ? 0 : sst((t - a[0]) / (b[0] - a[0])); for (let c = 0; c < CH; c++) row[c] = a[c + 1] + (b[c + 1] - a[c + 1]) * u; return i;
  }
  wobble(t) { return 1 + .24 * noise(this.seed, 11, t / 9) + .12 * noise(this.seed, 12, t / 3.7); }                         // rain and snow come in waves
  // wind at the ground, 0..1: the share of the sky, the character of the day (u = second of the day: a windy stretch lasts from the morning to the evening), and gusts on top
  blowAt(t, g, u, m) { g = g * m.blow + (m.windy > 0 ? .52 * m.windy * (this.fix || this.weather === 'windy' ? 1 : bump(u, 285, 160, 70)) : 0); if (g > .92) g = .92; return clamp(g * (1 + .45 * noise(this.seed, 13, t / 7) + .25 * noise(this.seed, 14, t / 2.6)), 0, 1); }
  // everything that can matter at time t is planned already (an event is felt three minutes before its first drop)
  know(t) { const K = this.keys; while (K[K.length - 1][0] <= t + 215) this.grow(); }
  // the latest event that is felt at time t (index), or -1
  about(t) { const E = this.ev; let i = Math.min(this.ei, E.length - 1); if (i < 0) i = 0; while (i + 1 < E.length && t > E[i + 1].s - 205) i++; while (i >= 0 && (i >= E.length || t < E[i].s - 205)) i--; this.ei = i < 0 ? 0 : i; return i; }
  warmth(t, u, m) {
    if (this.live) return m.warm; let T = this.ck.tempAt(u) + m.warm; for (let i = this.about(t), n = 0; i >= 0 && n < 2; i--, n++) {
      const E = this.ev[i], thick = E.kind === 'thick'; if (E.dry) T -= 2 * sst((t - E.s + 50) / 90) * (1 - sst((t - E.e) / 170)); else if (thick || E.kind === 'flurries') T = mix(T, thick ? -1.2 : -.2, sst((t - E.s + 125) / 95) * (1 - sst((t - E.e - 25) / 230)));
      else T -= (E.kind === 'storm' ? 10 : E.kind === 'heavy' ? 7 : E.kind === 'rain' ? 5 : 3) * sst((t - E.s + (E.kind === 'storm' ? 24 : 50)) / (E.kind === 'storm' ? 45 : 90)) * (1 - sst((t - E.e) / 170));
    } return m.frost > 0 ? T - 8 * m.frost * bump(u < 300 ? u : u - this.len, 32, 52, 70) : T;
  }
  // mist: m.a = thin, lying on the ground, m.b = fog that fills the valley. Both form in the last light, are thickest when the sun comes over the ridge and are gone two or three minutes later. k, u = day and second of the day
  mists(t, k, u, m, cover, gust) {
    let a = 0, b = 0; const W = this.weather, f = this.fix;
    if (this.live) { a = m.mist; b = m.thick; } else if (W === 'mist') { a = 1; b = clamp(.45 + .55 * noise(this.seed, 33, t / 48) + .2 * noise(this.seed, 34, t / 19), 0, 1); }
    else {
      let D = m, x = 0, y = 0; if (f) { x = this.time === 'sunrise' ? 1 : this.time === 'morning' ? .3 : this.time === 'dusk' || this.time === 'night' ? .35 : 0; y = this.time === 'sunrise' ? .8 : this.time === 'night' ? .3 : 0; } else { const late = u > 480; D = this.day(late ? k + 1 : k); x = late ? .5 * sst((u - 556) / 44) : u < 170 ? (.5 + .5 * sst(u / 45)) * (1 - sst((u - 82) / 80)) : 0; y = late ? .6 * sst((u - 556) / 44) : u < 230 ? (.6 + .4 * sst(u / 50)) * (1 - sst((u - 84) / 125)) : 0; }
      if (x > 0) { let wet = 0; for (let i = this.about(t), n = 0; i >= 0 && n < 2; i--, n++) { const E = this.ev[i]; if (!E.dry && E.e < t && E.e < 1e8) wet = Math.max(wet, .75 * sst((t - E.e) / 60) * (1 - sst((t - E.e - 260) / 160))); } a = Math.max(D.mist, m.windy > .3 ? 0 : wet) * x; } b = D.thick * y;
      const still = (1 - .45 * cover) * (1 - clamp(gust * 1.2 - .2, 0, .7)); a *= still; b *= Math.min(1, still * 1.15);
    } m.a = a; m.b = b;
  }

  // ---------------------------------------------------------------- the ground: from step n to n + 1
  adv(S, n) {
    const t = (n + .5) * STEP, r = this.row2; this.know(t); this.ki = this.sky(t, r, this.ki); const wet = r[7] > 0 || r[8] > 0 ? this.wobble(t) : 0, rain = r[7] * wet, snow = r[8] * wet;
    if (!wet && S[SOAK] === 0 && S[FILM] === 0 && S[POOL] === 0 && S[SNG] === 0 && S[SNT] === 0 && S[STEAM] === 0 && S[CHILL] === 0) return;
    const f = this.fix, c0 = this.ck, k = Math.floor((t + c0.T0) / c0.DAY), u0 = t + c0.T0 - k * c0.DAY, u = f ? f[2] : u0, m0 = this.mood(t, this.m2), g = this.blowAt(t, r[6], u0, m0); this.mists(t, k, u0, m0, r[0], r[6]);
    const temp = this.warmth(t, u, m0), sun = r[5] * sunPower(f ? f[1] : this.live ? sunOf(this.epoch + t).el : c0.elNear(u)) * (1 - .75 * m0.b), ev = drying(sun, g, temp) / (1 + 6 * rain), m = melting(sun, temp, rain), dt = STEP;
    // snow: grass at once, concrete only when it has cooled down; until then it melts as it lands
    const cold = temp < 2.5 ? 1 : temp < 5 ? (5 - temp) / 2.5 : 0; let c = S[CHILL] + dt * (snow * cold / 150 - .0012 * (temp > 0 ? temp : 0) - .006 * sun); c = clamp(c, 0, 1); const stay = sst((c - .35) / .5), g0 = S[SNG], t0 = S[SNT];
    let a = g0 + dt * (snow * cold * SNOW.fall * (1 - (g0 / 8.6) * (g0 / 8.6)) - m), b = t0 + dt * (snow * cold * SNOW.fall * SNOW.track * stay * (1 - (t0 / 3.3) * (t0 / 3.3)) - m * .8); if (a < 0) a = 0; else if (a > SNOW.maxG) a = SNOW.maxG; if (b < 0) b = 0; else if (b > SNOW.maxT) b = SNOW.maxT;
    const gone = t0 > 0 || snow > 0 ? Math.min(m * .8, t0 / dt + 1e-9) : 0, water = rain + (gone / .024) * SNOW.water * (t0 > 0 ? 1 : 0) + snow * (1 - stay * cold) * .8;
    const F = filmStep(S[FILM], water, S[SNT] > .05 && water <= 0 ? 0 : ev, dt), mush = t0 > 0 ? clamp(m * 55, 0, 1) * (1 - .3 * cold * (snow > .5 ? 1 : 0)) : 0;
    let s = S[SOAK]; s += dt * (water > .03 ? Math.sqrt(water / .6) / 60 : F > .02 || t0 > 0 ? 0 : -ev / .0012 / 110); const aim = Math.min(1.15, water / 4) - S[POOL]; let p = S[POOL] + dt * ((aim > 0 ? water / 16 / 55 * aim : 0) + (F > .1 ? .0012 : 0) - ev / .0012 / 330 - (water > 0 ? 0 : 1 / 1500));                    // puddles: drizzle only darkens the concrete, rain fills the hollows by half, a downpour fills them to the brim
    s = clamp(s, 0, 1); p = clamp(p, 0, 1);
    const st = clamp(sun * 1.7, 0, 1) * clamp(s * .55 + F * 5, 0, 1) * clamp((temp - 2) / 12, 0, 1) * (rain > 1.5 ? .25 : 1); let v = S[STEAM]; v += (st - v) * dt / (st > v ? 9 : 22); if (v < 1e-4 && st === 0) v = 0;
    S[SOAK] = s; S[FILM] = F; S[POOL] = p; S[SNG] = a; S[SNT] = b; S[SLUSH] += ((b > 0 ? mush : 0) - S[SLUSH]) * dt / 8; if (b === 0 && S[SLUSH] < .004) S[SLUSH] = 0; S[STEAM] = v; S[CHILL] = c;
  }
  idle(S) { for (let i = 0; i < NS; i++) if (S[i] !== 0) return false; return true; }
  // brings A to step n and B to step n + 1
  reach(n) {
    if (n < this.first) n = this.first; if (n === this.n) return; const A = this.A, B = this.B, E = this.ev; let m = this.n;
    if (n < m || n - m > KEEP) { let k = Math.floor(n / KEEP) * KEEP; while (k > this.first && !this.kept.has(k)) k -= KEEP; if (n < m || k > m) { A.set(this.kept.get(k)); m = k; } }
    while (m < n) {
      if (this.idle(A)) { let s = 1e18; const t = m * STEP; while (this.weather === 'dynamic' && (!E.length || E[E.length - 1].s <= n * STEP)) this.grow(); for (let i = E.length - 1; i >= 0 && E[i].e > t; i--) if (!E[i].dry) s = E[i].s; const k = Math.min(n, Math.floor(s / STEP) - 1); if (k > m) { m = k; continue; } }                            // nothing on the ground and nothing falling: straight on to the next drop
      this.adv(A, m); m++; if (m % KEEP === 0 && !this.kept.has(m)) this.kept.set(m, Float64Array.from(A));
    } this.n = n; B.set(A); this.adv(B, n);
  }

  // ---------------------------------------------------------------- wind at the clouds: moments [t, east, north, way east, way north], the wind glides between them. vx, vy = now, px, py = the way since t = 0
  gale(t, vx, vy) { const W = this.wt, a = W[W.length - 1], T = t - a[0]; W.push([t, vx, vy, a[3] + T * .5 * (a[1] + vx), a[4] + T * .5 * (a[2] + vy)]); }
  drift(t) {
    const W = this.wt, c = this.ck; while (W[W.length - 1][0] <= t) { const w = W[W.length - 1]; if (this.live) { this.gale(w[0] + 600, w[1], w[2]); continue; } const j = (W.length - 1) / 2, h = this.fix ? 120 : 25, tb = c.DAY * j - c.T0 + c.mid, a = this.day(j), b = this.day(j + 1); this.gale(tb - h, a.vx, a.vy); this.gale(tb + h, b.vx, b.vy); }
    let i = this.wi; if (i >= W.length - 1 || W[i][0] > t) i = 0; while (W[i + 1][0] <= t) i++; this.wi = i; const a = W[i], b = W[i + 1], T = b[0] - a[0], x = (t - a[0]) / T, s = x * x * (3 - 2 * x), y = x * x * x * (1 - .5 * x);
    this.vx = a[1] + (b[1] - a[1]) * s; this.vy = a[2] + (b[2] - a[2]) * s; this.px = a[3] + T * (a[1] * x + (b[1] - a[1]) * y); this.py = a[4] + T * (a[2] * x + (b[2] - a[2]) * y);
  }

  // ---------------------------------------------------------------- everything at time t
  at(t, o = this.o) {
    if (this.live && this.self) this.feed(t); t = t > 0 ? +t : 0; const c0 = this.ck, f = this.fix, q = t + c0.T0, k = Math.floor(q / c0.DAY), u0 = q - k * c0.DAY, u = f ? f[2] : u0, r = this.row, sd = this.seed, W = this.weather, deep = this.stage >= 14, L = this.live && !f ? sunOf(this.epoch + t) : null, H = f || L ? 0 : c0.hourAt(u); o.t = t; if (this.live && t > this.now) this.now = t;
    o.az = f ? f[0] : L ? L.az : azOf(H); const el = f ? f[1] : L ? L.el : c0.up(H); o.el = deep ? el : shallow(el); o.day = L ? L.day : u / c0.DAY;
    this.know(t); this.ki = this.sky(t, r, this.ki); const wave = W === 'sunny' ? 0 : 1, K = this.keys[this.ki], K1 = this.keys[Math.min(this.ki + 1, this.keys.length - 1)], m = this.mood(t, this.m1); let sky = t - K[0] < .5 * (K1[0] - K[0]) ? K.sky : K1.sky;
    o.cover = clamp(r[0] + wave * .05 * noise(sd, 21, t / 23) * (1 - .7 * sst((r[0] - .6) / .3)), 0, 1); o.dens = r[1]; o.type = r[2]; o.high = clamp(r[3] + wave * .06 * noise(sd, 22, t / 41), 0, 1); o.base = r[4]; o.open = r[5];
    // wind at the clouds, and the way they have come since t = 0 (m): move the cloud pattern by dx, dy and it is at the same place on every screen
    this.drift(t); const A = 260, T = 80, x = t / T, i = Math.floor(x), v = x - i, h0 = hash(sd, 23, i), h1 = hash(sd, 23, i + 1), sp = A * (h1 - h0) * 6 * v * (1 - v) / T, way = A * (h0 + (h1 - h0) * v * v * (3 - 2 * v)), ax = sn(this.wa + 180), ay = cs(this.wa + 180); o.wx = this.vx + ax * sp; o.wy = this.vy + ay * sp; o.dx = this.px + ax * way; o.dy = this.py + ay * way;
    const V = Math.sqrt(this.vx * this.vx + this.vy * this.vy), ex = this.vx / V, ey = this.vy / V, from = Math.atan2(-this.vx, -this.vy) / RAD; o.from = from < 0 ? from + 360 : from;
    const g = this.blowAt(t, r[6], u0, m), ws = .8 + 7 * g + 5 * g * g * g, turn = 14 * noise(sd, 24, t / 17), c = cs(turn), s = sn(turn); o.gust = g; o.ux = ws * (ex * c - ey * s); o.uy = ws * (ey * c + ex * s);                 // wind over the track, real speed: up to 13 m/s in the gusts of a nor'wester
    const wb = r[7] > 0 || r[8] > 0 ? this.wobble(t) : 0; o.rain = r[7] * wb; o.snow = r[8] * wb; o.temp = this.warmth(t, u, m); this.mists(t, k, u0, m, r[0], r[6]); o.sun = o.open * sunPower(o.el) * (1 - .75 * m.b);
    if ((m.windy > .3 && bump(u0, 285, 160, 70) > .5 || W === 'windy') && (sky === 'heaps' || DRY.includes(sky) && sky !== 'grey')) sky = 'windy'; if (m.b > .35 || W === 'mist') sky = 'mist'; o.sky = sky;
    // air: haze and colour of the low sun; fog = 1/m at the ground (1/60000 of it is the clear air), fogH = height in m over which the rest of it falls to 1/e
    o.haze = m.haze * (1 - .35 * clamp(o.rain / 3, 0, 1)); o.red = m.red; o.mist = m.a > m.b ? m.a : m.b; const e1 = m.a * m.a / 240, e2 = m.b / 32, e3 = Math.sqrt(o.rain / 20) / 2500 + (o.rain > 0 ? clamp(o.rain, 0, .5) / 25000 : 0) + (r[0] > .8 ? (r[0] - .8) / 9000 : 0) + (this.live ? m.murk : 0), e4 = o.snow / 1800, e = e1 + e2 + e3 + e4; o.fog = 1 / 60000 + e; o.fogH = e > 0 ? (e1 * (3.5 + 3.5 * m.a) + e2 * (24 + 18 * m.b) + (e3 + e4) * 700) / e : 700;
    // rare clouds
    o.mack = o.halo = o.virga = o.anvil = 0; let D = this.live ? m : this.day(this.fix && W === 'sunny' ? 0 : k); o.anvA = D.anvA; o.anvD = D.anvD; const br = .82 + .18 * noise(sd, 26, t / 60); o.lens = m.lens * br; o.arch = m.arch * br; if (D.spots) for (const p of D.spots) { const y = p.a * bump(u0, p.c, p.h, p.r); if (y > o[p.f]) o[p.f] = y; } if (this.live) { o.mack = m.mack; o.halo = m.halo; }
    o.virga *= sst((o.cover - .2) / .25); o.high = Math.max(o.high, .62 * sst(o.halo / .7));
    for (let i = this.about(t), n = 0; i >= 0 && n < 2 && !this.live; i--, n++) { const E = this.ev[i]; if (E.e > 1e8) break; if (E.dry) o.virga = Math.max(o.virga, sst((t - E.s + 32) / 40) * (1 - sst((t - E.e - 8) / 50))); else if (E.kind === 'storm') { const y = sst((t - E.s + 195) / 85) * (1 - sst((t - E.s + 26) / 30)); if (y > o.anvil) { o.anvil = y; o.anvA = o.from; o.anvD = mix(30, 7, sst((t - E.s + 195) / 175)); } } }                 // the thunderstorm comes with the wind, first as a tower far away
    // on the grass: dew and frost at sunrise, hail; over the hot concrete the air shimmers
    const low = f ? this.time === 'sunrise' || this.time === 'night' ? 1 : this.time === 'morning' || this.time === 'dusk' ? .35 : 0 : u0 > 300 ? sst((u0 - 565) / 35) : 1 - sst((u0 - 95) / 75); o.dew = m.dew * low; o.frost = m.frost * (f ? low : u0 > 300 ? sst((u0 - 575) / 25) : 1 - sst((u0 - 84) / 90)); o.heat = clamp((o.temp - 25) / 8, 0, 1) * clamp(1.4 * o.sun - .3, 0, 1) * (1 - .6 * g);
    o.hail = o.hailG = 0; for (let i = this.ice.length - 1; i >= 0 && i >= this.ice.length - 6; i--) { const p = this.ice[i]; if (t > p.a && t < p.b + 70) { o.hail = p.h * sst((t - p.a) / 4) * (1 - sst((t - p.b + 5) / 5)); o.hailG = p.h * sst((t - p.a) / (p.b - p.a)) * (1 - sst((t - p.b) / 70)); break; } }
    this.flash(t, o); this.heaven(t, k, el, H, L, o, m);
    const n = Math.floor(t / STEP), z = t / STEP - n; this.reach(n); const P = this.A, Q = this.B; o.soak = mix(P[SOAK], Q[SOAK], z); o.film = mix(P[FILM], Q[FILM], z); o.pool = mix(P[POOL], Q[POOL], z); o.snowG = mix(P[SNG], Q[SNG], z); o.snowT = mix(P[SNT], Q[SNT], z); o.slush = mix(P[SLUSH], Q[SLUSH], z); o.steam = mix(P[STEAM], Q[STEAM], z); o.chill = mix(P[CHILL], Q[CHILL], z);
    return o;
  }
  // lightning: boltT, boltD, boltA = when, how far (m) and in which direction (degrees from north) the latest stroke was: the thunder comes boltD / 340 s later. boltK = 1 a real fork over the hills, 0 light inside the cloud, boltS = seed for its shape
  // flash = light on clouds and ground, one swell per stroke without flicker: a fork is gone after half a second, light inside the cloud after one. Never two within 9 s
  flash(t, o) {
    o.flash = 0; o.boltT = -1e9; o.boltD = o.boltA = o.boltS = o.boltK = 0; const B = this.bolts; if (!B.length || B[0].t > t) return; let i = this.bi; if (i >= B.length || B[i].t > t) i = 0; while (i + 1 < B.length && B[i + 1].t <= t) i++; this.bi = i; const b = B[i], x = t - b.t; o.boltT = b.t; o.boltD = b.d; o.boltA = b.a; o.boltS = b.s; o.boltK = b.k;
    if (b.k ? x < .55 : x < 1.3) { const r = b.k ? .05 : .16, y = 1 - (x - r) / (b.k ? .5 : 1.14); o.flash = (b.k ? 1.1 - b.d / 9000 : b.p) * (x < r ? sst(x / r) : y > 0 ? y * y : 0); }
  }
  // night: 0 as long as the sky has light of its own, 1 when the sun is 12 degrees down; moon and stars. Before stage 14 night stays 0. lst = sidereal time in degrees (turns the stars), moonP = 0 new, .25 first half, .5 full
  heaven(t, k, el, H, L, o, m) {
    const f = this.fix, on = this.stage >= 14; o.night = on ? 1 - sst((el + 12) / 7) : 0; o.aurora = on ? m.aurora * o.night * (.55 + .45 * noise(this.seed, 27, t / 40)) : 0; const ph = L ? L.moon : f && this.time === 'night' ? .44 : hash(this.seed, 70, 0) + (t + this.ck.T0) / this.len / 29.53, p = ph - Math.floor(ph), E = 360 * p, h = L ? L.H : f ? (this.time === 'night' ? 172 : f[0] > 180 ? hourOf(clamp(f[1], -20, 60)) : -hourOf(clamp(f[1], -20, 60))) : H;
    // the moon runs along the ecliptic, E degrees east of the sun (277.9 on 29 December), and up to 5 degrees beside it
    const S = L ? L.lon : 277.5, l = S + E, b = 5.1 * sn(l + 360 * hash(this.seed, 71, 0)), x = cs(b) * cs(l), y = cs(b) * sn(l) * .91748 - sn(b) * .39777, z = cs(b) * sn(l) * .39777 + sn(b) * .91748, ra = Math.atan2(y, x) / RAD, ras = Math.atan2(sn(S) * .91748, cs(S)) / RAD; o.lst = L ? L.lst : ((h + ras) % 360 + 360) % 360; const hm = o.lst - ra, d = Math.sqrt(1 - z * z);
    o.moonP = p; o.moonEl = asn(clamp(sL * z + cL * d * cs(hm), -1, 1)); const a = Math.atan2(-d * sn(hm), z * cL - d * sL * cs(hm)) / RAD; o.moonAz = a < 0 ? a + 360 : a;
  }
  // The air that is d metres upwind of the track at time t (d < 0: downwind, it has passed already). Weather travels with the clouds: what will be here in two minutes hangs there now.
  // So a rain front can be seen coming with the wind and leaving on the other side. Gives { t, cover, dens, type, high, base, open, rain, snow }
  air(t, d, out = {}) { const r = this.row2, a = this.wt[this.wi], V = Math.sqrt(this.vx * this.vx + this.vy * this.vy) || Math.sqrt(a[1] * a[1] + a[2] * a[2]); let q = t + d / V; q = q < 0 ? 0 : q; this.sky(q, r, this.ki); out.t = q; out.cover = r[0]; out.dens = r[1]; out.type = r[2]; out.high = r[3]; out.base = r[4]; out.open = r[5]; out.rain = r[7]; out.snow = r[8]; return out; }
  // wet events up to time t: [{ s, e, kind: drizzle | rain | heavy | storm | flurries | thick, gold }], s = first drop, e = last
  events(t) { if (this.live) return []; while (this.keys[this.keys.length - 1][0] <= t) this.grow(); return this.ev.filter(E => E.s <= t && !E.dry); }

  // ---------------------------------------------------------------- live: the invented weather of the season (season.js), one piece for every ten minutes since the beginning. Nobody is asked. Same seed and same start = same weather, also for somebody who comes later. new Weather({ ..., self: false }) leaves it out: only what put() brings, for tests
  feed(t) { const E = 600; this.fed ??= E * Math.floor(this.epoch / E); while (this.fed <= this.epoch + (t > 0 ? t : 0)) { this.put({ at: this.fed, data: guess(this.fed, this.seed), made: 1 }); this.fed += E; } }
  // ---------------------------------------------------------------- ten minutes of weather in the form of season.js, { at, data }. Returns false if it cannot be read. Everything glides over within 90 s, beginning half a minute after `at` (or now, if it comes later)
  put(answer, at = 0) {
    if (!this.live) return false; const a = readLive(answer, at); if (!a) return false; const N = this.lv, last = N[N.length - 1], G = 90; let t = last ? Math.max(a.at + LIVE.lag - this.epoch, last.t + 1, this.now) : Math.max(0, a.at - this.epoch - G); a.made = !!(answer && answer.made); if (last && (a.at < last.at || a.at === last.at && (a.made || !last.made))) return true; const st = this.stage; if (st < 12) a.rain = a.storm = 0; if (st < 13) a.snow = 0;
    const r = new Float64Array(CH + 1), K = this.keys, now = new Float64Array(CH + 1); this.sky(t, this.row2, 0); now.set(this.row2, 1); now[0] = t; now.sky = K[0].sky; for (const x of K) if (x[0] <= t) now.sky = x.sky; [t + G, a.cover, a.dens, a.type, a.high, a.base, a.open, a.gust, a.rain, a.snow].forEach((x, i) => { r[i] = x; }); r.sky = a.sky;
    if (!last) { r[0] = 0; const e = Float64Array.from(r); e[0] = 600; e.sky = r.sky; this.keys = [r, e]; this.wt = [[0, a.vx, a.vy, 0, 0]]; this.wi = 0; this.first = Math.max(0, Math.floor(t / 60) - 10) * KEEP; }                                          // the first answer counts from the beginning
    else { while (K.length && K[K.length - 1][0] >= t) K.pop(); K.push(now, r); this.drift(t); const vx = this.vx, vy = this.vy, W = this.wt; while (W.length > 1 && W[W.length - 1][0] >= t) W.pop(); if (W[W.length - 1][0] < t) this.gale(t, vx, vy); this.gale(t + G, a.vx, a.vy); this.wi = 0; }
    N.push(Object.assign(a, { t })); this.ki = 0; const from = last ? Math.floor(t / STEP) : 0; for (const k of this.kept.keys()) if (k > from) this.kept.delete(k);
    if (!last) { const S = this.S0; S.fill(0); if (a.rain > 0) { S[SOAK] = 1; S[FILM] = clamp(.105 * Math.sqrt(a.rain), 0, .5); S[POOL] = clamp(a.rain / 5, 0, 1); } if (st >= 13 && (a.ground > 0 || a.snow > 0)) { S[SOAK] = S[CHILL] = 1; S[SNG] = clamp(Math.max(a.ground, a.snow * 1.5), 0, 8); S[SNT] = clamp(a.snow * .6, 0, 1.5); } this.kept.clear(); this.kept.set(this.first, Float64Array.from(S)); this.n = -1; this.A.set(S); this.reach(this.first); } else if (this.n * STEP > t) { const n = this.n; this.n = 1e15; this.reach(n); }
    return true;
  }
  moodLive(t, m) {
    const N = this.lv; if (!N.length) { for (const f of MOOD) m[f] = 0; m.haze = m.blow = 1; m.warm = 18; m.mack = m.halo = m.murk = 0; m.anvA = 90; m.anvD = 30; return m; } let i = N.length - 1; while (i > 0 && N[i].t > t) i--; const b = N[i], a = N[Math.max(0, i - 1)], x = i ? sst((t - b.t) / 90) : 1;
    for (const f of MOOD) m[f] = 0; m.blow = 1; m.haze = mix(a.haze, b.haze, x); m.red = mix(a.red, b.red, x); m.warm = mix(a.temp, b.temp, x); for (const f of ['mist', 'thick', 'mack', 'halo', 'lens', 'arch', 'murk']) m[f] = mix(a[f], b[f], x); m.anvA = 90; m.anvD = 30; return m;
  }
}
