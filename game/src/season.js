// The weather of the choice "Live": the clock and the sun are real (time of day and season in Cromwell at this moment, live.js sunOf), the weather is invented so that it fits them. Nobody is ever asked for it: no request, no service, no switch.
//   guess(at, seed)   at = seconds since 1970, begin of the ten minutes it is for; seed = the number of the room (net.sky.seed), the same for everybody in it  ->  what weather.js needs for these ten minutes (put)
// The place: Cromwell, a dry valley between high ranges. Hot days and cool nights in January, frost and valley fog in July. A front every two to eight days: first the nor'wester with high cloud and lens clouds, warm and gusty, then a
// band of rain while the wind turns to the south-west, then showers and broken cloud, then calm clear days. Heaps of cloud on summer afternoons, seldom a thunderstorm. Snow only when it is cold enough.
// Only + - * / and floor: the same to the last digit in every browser.
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, mix = (a, b, u) => a + (b - a) * u, sst = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
let Z = 0;                                                                                                                           // the seed, spread over all bits; set by guess
const hash = (a, b) => { let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x5bd1e995, 0x85ebca6b) ^ Z; h = Math.imul(h ^ h >>> 15, 0xc2b2ae35); h = Math.imul(h ^ h >>> 13, 0x27d4eb2f); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const noise = (k, t) => { const i = Math.floor(t); return mix(hash(i, k), hash(i + 1, k), sst(t - i)); };                             // smooth, 0..1, one new value per unit of t
const hill = (x, a, b, c, d) => sst((x - a) / (b - a)) * (1 - sst((x - c) / (d - c)));                                              // 0 before a, 1 from b to c, 0 after d
const wave = (p) => { const f = p - Math.floor(p); return f < .5 ? sst(2 * f) : 1 - sst(2 * f - 1); };                               // 0 at whole numbers, 1 halfway
const EACH = 4.6, LON = 169.2;                                                                                                       // days from front to front on average
const front = (k) => EACH * (k + .15 + .7 * hash(k, 2)), hourOf = (day, h) => day + h / 24 - LON / 360;                                    // when front k arrives (days); the moment of an hour by the sun
const quiet = (D) => { let n = 0; const k0 = Math.floor(D / EACH); for (let k = k0 - 1; k <= k0 + 1; k++) n = Math.max(n, hill(24 * (D - front(k)), -24, -14, 20, 34)); return 1 - n; };          // 1 = no front near
export const UNITS = { time: 'unixtime', interval: 'seconds', temperature_2m: '°C', precipitation: 'mm', rain: 'mm', snowfall: 'cm', weather_code: 'wmo code', cloud_cover: '%', cloud_cover_low: '%', cloud_cover_mid: '%', cloud_cover_high: '%', wind_speed_10m: 'm/s', wind_direction_10m: '°', wind_gusts_10m: 'm/s', visibility: 'm', snow_depth: 'm' };

export function guess(at, seed = 0) {
  Z = Math.imul(seed | 0, 0x2545f491); Z ^= Z >>> 13;
  const D = at / 86400, sun = D + LON / 360, day = Math.floor(sun), h = 24 * (sun - day), season = (d) => wave((d - 192) / 365.2425), warm = season(D), today = season(day), H = at / 3600;          // day and hour by the sun at the track; warm = 0 in the middle of July, 1 in the middle of January
  // ---- the fronts before and after this moment
  let pre = 0, band = 0, post = 0, wet = 0, turn = 0, cold = 0, lying = 0, deck = 0, puff = 0; const k0 = Math.floor(D / EACH);
  for (let k = k0 - 1; k <= k0 + 1; k++) {
    const s = hash(k, 1), t = 24 * (D - front(k)), x = clamp((s - .32) / .68, 0, 1), len = 3 + 11 * x, w = .35 + .65 * s;                   // s = strength, t = hours since it came, x = how much rain is in it, len = hours of rain
    pre = Math.max(pre, w * hill(t, -26, -5, -1, 2)); post = Math.max(post, w * hill(t, 0, 4, 10, 34)); turn = Math.max(turn, hill(t, -1.5, 1.5, 26, 46)); if (!(x > 0)) continue;
    const b = hill(t, -.8, .8, len - 1, len + 1); band = Math.max(band, b); deck = Math.max(deck, hill(t, -4.5, -.5, len - .5, len + 3)); wet = Math.max(wet, b * (.4 + 4.4 * x) * (.25 + .75 * noise(3, 2.2 * H))); cold = Math.max(cold, x * hill(t, -1, 3, 14, 40));
    if (s > .5 && t > len) { const y = noise(4, .5 * H), e = hill(t, len, len + 1, 16, 24); puff = Math.max(puff, e * sst((y - .28) / .36)); if (y > .62) wet = Math.max(wet, e * 8 * (y - .62) * (.4 + .6 * noise(5, 2 * H))); } if (t > 0 && t < 30) lying = Math.max(lying, x * sst(t / len) * (1 - sst((t - len) / 16)));
  }
  // ---- a thunderstorm on a hot day without a front
  let storm = 0, hail = 0, tower = 0, gloom = 0; if (today > .6 && hash(day, 6) < .085 * quiet(hourOf(day, 16))) { const a = 14.8 + 3.6 * hash(day, 7), b = a + .55 + .6 * hash(day, 8); storm = hill(h, a - .1, a + .1, b - .1, b + .2); gloom = hill(h, a - 1.1, a, b, b + 1.2); tower = hill(h, 11.5, a - .8, b, b + 3); hail = storm > .8 && hash(day, 9) < .33 ? 1 : 0; }
  // ---- clouds
  const noon = hill(h, 9.5, 13, 16, 19.5), heaps = warm * noon * (.15 + .75 * noise(10, D * 1.1)) * (1 - band); let low = .02 + .34 * sst(1.5 * noise(11, H / 7) - .5) * (1 - .6 * pre) + .42 * heaps + .62 * post * (.45 + .75 * noise(12, H / 2.4)) + .5 * tower * (1 - gloom), mid = .55 * pre * pre * (.5 + .9 * noise(13, H / 3)) + .25 * post * noise(14, H / 2) + .3 * sst(2 * noise(15, H / 11) - 1.1), high = .75 * sst(1.7 * noise(16, H / 9) - .6) + .8 * pre * (.6 + .5 * noise(17, H / 4));
  // ---- fog in the valley and mist on the ground: calm clear nights
  const fogDay = hash(day, 18), still = quiet(hourOf(day, 6)), chance = clamp(.52 - .75 * today, 0, .42) * still, fog = fogDay < chance ? hill(h, 2, 5, 8.2 + 2.6 * hash(day, 19), 9.4 + 3.4 * hash(day, 19)) : 0, veil = fogDay > .45 && fogDay < .45 + .30 * (1 - .55 * today) && still > .7 ? hill(h, 4, 5.6, 7.3, 9.2) : 0;
  low = mix(low, .22, fog); mid *= 1 - .7 * fog; high *= 1 - .6 * fog;
  // ---- rain or snow
  if (storm > 0) wet = Math.max(wet, storm * (9 + 9 * noise(20, 5 * H))); if (wet < .12) wet = 0; low = Math.max(low, .98 * deck, .84 * puff, .99 * gloom); mid = Math.max(mid, .92 * deck, .4 * puff, gloom); high = Math.max(high, gloom);
  low = clamp(low, 0, 1); mid = clamp(mid, 0, 1); high = clamp(high, 0, 1); const all = 1 - (1 - low) * (1 - mid) * (1 - .8 * high);
  const v = h >= 6 && h < 15.3 ? sst((h - 6) / 9.3) : 1 - sst(((h < 6 ? h + 24 : h) - 15.3) / 14.7), amp = mix(5.2, 7.4, warm) * (1 - .6 * Math.max(low, .8 * mid)); let T = mix(3, 18.2, warm) + amp * (2 * v - 1) + 4.6 * (noise(21, D / 3.1) - .5) + 4.5 * pre - 3.1 * Math.max(cold, .5 * post) - 5 * gloom - 2.5 * fog;
  const ice = clamp(1.1 - T, 0, 1), snow = storm > 0 ? 0 : wet * ice, rain = wet - snow, deep = lying * clamp((1.6 - T) / 1.6, 0, 1) * clamp(1.2 - 2 * warm, 0, 1) * .05;
  // ---- wind: the breeze of the valley, the nor'wester, the south-westerly behind the front
  const breeze = 1 + 2.4 * noise(22, H / 5) * (.35 + .65 * noon), nor = 11.5 * pre * pre * (.65 + .6 * noise(23, H / 2)), sou = 7.5 * post * (.6 + .6 * noise(24, H / 2.4)); let V = Math.max(breeze, nor, sou) * (1 - .8 * fog); V = Math.max(V, 9 * gloom); const gust = V * (1.55 + .35 * noise(25, 3 * H)) + 5 * gloom;
  const way = nor > breeze && turn < .5 ? mix(302, 318, noise(26, H / 6)) : sou > breeze || turn >= .5 ? mix(mix(305, 232, turn), 215, noise(27, H / 7) * turn) : 180 + 150 * noise(28, H / 13);
  let vis = mix(26000, 62000, noise(29, D * .8)) * (1 - .45 * warm * noise(30, D * .45)); if (wet > 0) vis = Math.min(vis, 24000 / (1 + .9 * rain + 4 * snow)); if (veil > 0) vis = mix(vis, 3400, veil); if (fog > 0) vis = fog > .5 ? mix(2600, 260 + 500 * hash(day, 31), 2 * fog - 1) : mix(Math.min(vis, 16000), 2600, 2 * fog);
  const r1 = (x) => Math.round(10 * x) / 10, pc = (x) => Math.round(100 * x), R = r1(rain), SN = Math.round(70 * snow) / 100;
  const code = storm > .5 ? (hail ? 96 : 95) : SN > 0 && snow > .3 * rain ? (snow > 2.6 ? 75 : snow > 1.2 ? 73 : snow > .45 ? 71 : 77) : R > 0 ? (band < .5 ? (rain > 4 ? 81 : rain > 1.2 ? 80 : 51) : rain > 8 ? 65 : rain > 2.6 ? 63 : rain > .9 ? 61 : rain > .4 ? 53 : 51) : vis < 1000 ? (T < 0 ? 48 : 45) : all > .85 ? 3 : all > .4 ? 2 : all > .1 ? 1 : 0;
  return { invented: true, current_units: UNITS, current: { time: at, interval: 3600, temperature_2m: r1(T), precipitation: r1(R + SN / .7), rain: R, snowfall: SN, weather_code: code, cloud_cover: pc(all), cloud_cover_low: pc(low), cloud_cover_mid: pc(mid), cloud_cover_high: pc(high), wind_speed_10m: r1(V), wind_direction_10m: Math.round(way) % 360, wind_gusts_10m: r1(gust), visibility: vis < 2000 ? 10 * Math.round(vis / 10) : 100 * Math.round(vis / 100), snow_depth: Math.round(1000 * deep) / 1000 } };
}
