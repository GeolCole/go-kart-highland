// Keeps the game on the device, so that the installed app starts at once and also without internet. Lap times (/api/) always go over the network.
// A version is stored completely or not at all, and the old one stays until the new one is complete. File names carry a hash of their content, so files of two versions can never be mixed up.
const CORE = '__CORE__', PC = '__FILES__', PH = '__PHONE__', FILES = new URL(self.location.href).searchParams.has('phone') ? PH : PC, JS = '__JS__', NAME = 'kart-__HASH__', KEEP = 'kart-files', nap = (t) => new Promise(r => setTimeout(r, t));
// one file into the store. During an update some servers still have the old version: ask again for about 20 seconds
async function get(c, u, good) { for (let t = 0; ; t++) try { const r = await fetch(u, { cache: t || good ? 'no-cache' : 'default' }); if (!r.ok || good && !(await good(r.clone()))) throw 0; await c.put(u, r); return; } catch (q) { if (t >= 7 || q && q.name === 'QuotaExceededError') throw new Error('not complete: ' + u); await nap(Math.min(4000, 700 * (t + 1))); } }
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const f = await caches.open(KEEP), Q = [...FILES]; await Promise.all([1, 2, 3, 4].map(async () => { while (Q.length) { const u = Q.shift(); if (!(await f.match(u))) await get(f, u); } }));
  try { const c = await caches.open(NAME); for (const u of CORE) await get(c, u, u === './' ? async (r) => (await r.text()).includes(JS) : null); } catch (q) { await caches.delete(NAME); throw q; }
  await self.skipWaiting();
})()));
self.addEventListener('message', (e) => { if (e.data === 'go') self.skipWaiting(); });                                     // the page asks again (main.js keepIt)
self.addEventListener('activate', (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== NAME && k !== KEEP) await caches.delete(k); const f = await caches.open(KEEP), want = new Set([...PC, ...PH].map(u => new URL(u, self.registration.scope).href)); for (const r of await f.keys()) if (!want.has(r.url)) await f.delete(r); await self.clients.claim(); })()));
// the page itself: the newest from the network; after 3.5 s without an answer, or when the start has failed with it (?v=last), the complete version on this device
async function page(q, u) { const c = await caches.open(NAME), own = () => c.match('./'); if (u.searchParams.get('v') === 'last') { const m = await own(); if (m) return m; } try { const r = await Promise.race([fetch(q), nap(3500).then(() => { throw 0; })]); if (r && r.ok) return r; throw 0; } catch (x) { return (await own()) || fetch(q); } }
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return; if (e.request.mode === 'navigate') return e.respondWith(page(e.request, u));
  e.respondWith((async () => { const c = await caches.open(NAME), f = await caches.open(KEEP), m = await c.match(e.request) || await f.match(e.request); if (m) return m; const r = await fetch(e.request); if (r.status === 200 && u.pathname.includes('/assets/')) f.put(e.request, r.clone()).catch(() => {}); return r; })());
});
