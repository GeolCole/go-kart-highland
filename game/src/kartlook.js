// Kart colours and start number. Two fields in the avatar object, `kc1` (panels, orange on the real kart) and `kc2` (second colour of the stickers, black on the
// real kart), next to the `number` that is already there. Bumpers, side boxes and nose stay black plastic. Pure JS, no DOM, runs in node.
// A colour is one whole number: 0..11 = the twelve good ones, 36..1295 = own choice (36 hues x 5 strengths x 7 shades).
export const KART_COLOURS = [['Orange', '#e4572e'], ['Black', '#15171a'], ['White', '#f1f2f0'], ['Red', '#cf2a2a'], ['Yellow', '#f2c81e'], ['Lime', '#9ec72c'], ['Green', '#1f8a4c'], ['Teal', '#0f9aa0'], ['Light blue', '#6fb3e0'], ['Blue', '#1b64be'], ['Violet', '#8a3fa8'], ['Pink', '#e58aa6']];
export const STOCK = { kc1: 0, kc2: 1 };                                             // the real kart
const FREE = 36, HUES = 36, STR = 5, SHADES = 7, MAX = FREE + HUES * STR * SHADES;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, whole = (v) => Number.isInteger(v) && (v >= 0 && v < KART_COLOURS.length || v >= FREE && v < MAX);

// ------------------------------------------------------------------ own colour: even steps for the eye (OKLCH), as strong as the screen can show
const enc = (x) => x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055, dec = (x) => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
function oklch(L, C, h) { const a = C * Math.cos(h), b = C * Math.sin(h), l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.2914855480 * b) ** 3; return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.7076147010 * s]; }
const inside = (c) => c.every(x => x >= -1e-4 && x <= 1.0001);
function free(hue, str, shade) { const L = [.27, .38, .49, .60, .71, .82, .92][shade], h = (hue * 10 + 5) / 57.29578; let a = 0, b = .33; for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (inside(oklch(L, m, h))) a = m; else b = m; } return '#' + oklch(L, a * [.0, .28, .52, .76, .98][str], h).map(x => Math.round(clamp(enc(clamp(x, 0, 1)), 0, 1) * 255).toString(16).padStart(2, '0')).join(''); }
export const isOwn = (v) => v >= FREE, ownParts = (v) => { const q = v - FREE; return { hue: Math.floor(q / (STR * SHADES)), str: Math.floor(q / SHADES) % STR, shade: q % SHADES }; }, own = (hue, str, shade) => FREE + (((hue % HUES) + HUES) % HUES) * STR * SHADES + clamp(str, 0, STR - 1) * SHADES + clamp(shade, 0, SHADES - 1);
const memo = new Map();
export function kartHex(v) { if (!whole(v)) v = 0; if (v < FREE) return KART_COLOURS[v][1]; let h = memo.get(v); if (!h) { const q = ownParts(v); memo.set(v, h = free(q.hue, q.str, q.shade)); } return h; }
export const kartColourName = (v) => whole(v) ? (v < FREE ? KART_COLOURS[v][0] : 'Own colour') : KART_COLOURS[0][0];

// ------------------------------------------------------------------ the number: dark or white digits, whichever reads better on the panel, with a rim in the other one
export const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return .2126 * dec((n >> 16 & 255) / 255) + .7152 * dec((n >> 8 & 255) / 255) + .0722 * dec((n & 255) / 255); };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const DARK = '#15171a', LIGHT = '#f4f5f3';
export function digits(hex) { const d = contrast(hex, DARK), w = contrast(hex, LIGHT), dark = d >= w * .82; return { ink: dark ? DARK : LIGHT, rim: dark ? LIGHT : DARK }; }      // slightly in favour of dark, like the printed 48 of the real kart
export const cleanNumber = (n) => clamp(Math.round(+n) || 1, 1, 99);
// everything the picture needs, resolved: colours as '#rrggbb', `stock1/stock2` = leave the model's own colour, digits as text
export function kartLook(a = {}) { const k1 = whole(a.kc1) ? a.kc1 : STOCK.kc1, k2 = whole(a.kc2) ? a.kc2 : STOCK.kc2, c1 = kartHex(k1), c2 = kartHex(k2); return { c1, c2, stock1: k1 === STOCK.kc1, stock2: k2 === STOCK.kc2, number: String(cleanNumber(a.number ?? 48)), ...digits(c1) }; }

// ------------------------------------------------------------------ text code: four characters at the end of the avatar code (old codes without them = the real kart)
export const packKart = (a) => [a.kc1, a.kc2].map((v, i) => (whole(v) ? v : i ? STOCK.kc2 : STOCK.kc1).toString(36).padStart(2, '0')).join('');
export function unpackKart(t) { const o = { ...STOCK }; if (typeof t === 'string' && t.length >= 4) ['kc1', 'kc2'].forEach((k, i) => { const v = parseInt(t.slice(2 * i, 2 * i + 2), 36); if (whole(v)) o[k] = v; }); return o; }
// two colours that go together, for computer drivers and the random button. `c` = wanted main colour ('#rrggbb'), if it is one of the twelve
export function randomKart(rnd = Math.random, c = null) { const loud = [0, 3, 4, 5, 6, 7, 8, 9, 10, 11], i = c ? KART_COLOURS.findIndex(q => q[1] === c) : -1, kc1 = i >= 0 ? i : loud[Math.floor(rnd() * loud.length) % loud.length], x = rnd(); let kc2 = kc1 === 1 || x < .62 ? (kc1 === 1 ? loud[Math.floor(rnd() * loud.length) % loud.length] : 1) : x < .86 && kc1 !== 2 ? 2 : [9, 1, 9, 9, 1, 1, 4, 1, 9, 4, 4, 10][kc1]; if (kc2 === kc1) kc2 = 1; return { kc1, kc2 }; }

// ------------------------------------------------------------------ the choice: lines for the list of the page "Driver" (same form as all other lines of ui.js: t, v(), lr(n), bar(), d)
export const swatch = (hex) => `<i class="ksw" style="display:inline-block;width:1.15em;height:1.15em;border-radius:50%;background:${hex};box-shadow:0 0 0 .09em rgba(255,255,255,.75);vertical-align:-.2em;margin-right:.5em"></i>`;
export function kartItems(get, set) {                                                // get() = the avatar object, set({field: value}) = changes it
  const N = KART_COLOURS.length, col = (k, t, d) => {
    const v = () => { const q = get()[k]; return whole(q) ? q : STOCK[k]; }, out = [{ t, d, v: () => swatch(kartHex(v())) + kartColourName(v()), lr: (n) => { const p = isOwn(v()) ? N : v(), q = (p + n + N + 1) % (N + 1); set({ [k]: q === N ? near(kartHex(v())) : q }); } }];
    if (isOwn(v())) { const q = ownParts(v()), put = (o) => set({ [k]: own(o.hue ?? q.hue, o.str ?? q.str, o.shade ?? q.shade) }), P = () => ownParts(v()); out.push({ t: 'Hue', sub: 1, v: () => `${P().hue * 10}°`, bar: () => P().hue / (HUES - 1), lr: (n) => put({ ...P(), hue: P().hue + n }), d: 'All round the colour circle.' }, { t: 'Strength', sub: 1, v: () => ['Grey', 'Pale', 'Soft', 'Clear', 'Full'][P().str], bar: () => P().str / (STR - 1), lr: (n) => put({ ...P(), str: P().str + n }), d: '' }, { t: 'Brightness', sub: 1, v: () => `${P().shade + 1} of ${SHADES}`, bar: () => P().shade / (SHADES - 1), lr: (n) => put({ ...P(), shade: P().shade + n }), d: '' }); }
    return out; };
  return [...col('kc1', 'Kart colour', 'The panels. The real karts are orange.'), ...col('kc2', 'Second colour', 'The stickers. Bumpers and side boxes stay black.'), { t: 'Number', v: () => String(cleanNumber(get().number ?? 48)), d: '1 to 99. On the nose, the sides and the back.', lr: (n) => set({ number: (cleanNumber(get().number ?? 48) - 1 + n + 99) % 99 + 1 }) }];
}
// the own colour that looks most like a given one: start of the free choice
export function near(hex) { const p = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }, a = p(hex); let b = 1e9, r = own(3, 4, 3); for (let h = 0; h < HUES; h++) for (let s = 1; s < STR; s++) for (let l = 0; l < SHADES; l++) { const v = own(h, s, l), q = p(kartHex(v)), d = 2 * (a[0] - q[0]) ** 2 + 4 * (a[1] - q[1]) ** 2 + 3 * (a[2] - q[2]) ** 2; if (d < b) { b = d; r = v; } } return r; }
