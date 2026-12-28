// The lobby for races over the network: one Durable Object per room. It keeps the connections (WebSocket hibernation: an idle room costs nothing), runs the rules from
// netfmt.js (class Room) and passes the karts' states on. Nothing is stored except the room itself, and that is wiped when the last driver leaves.
//   GET /api/lobby/ws[?room=ABCD]   WebSocket; without a code: the one open lobby
//   GET /api/lobby[?room=ABCD]      { n: drivers there, ph: phase, left: seconds to the next change }
import { Room, cleanCode } from './netfmt.js';
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*' } });

// called by worker.js for everything below /api/lobby
export function lobby(req, env, url) {
  if (!env.LOBBY) return json({ error: 'no lobby on this server' }, 503); const asked = url.searchParams.get('room'), code = cleanCode(asked); if (asked && !code) return json({ error: 'room code: four letters' }, 400);
  const ws = url.pathname === '/api/lobby/ws'; if (!ws && url.pathname !== '/api/lobby') return json({ error: 'unknown address' }, 404); if (ws && req.headers.get('Upgrade') !== 'websocket') return json({ error: 'WebSocket only' }, 426); if (!ws && req.method !== 'GET') return json({ error: 'GET only' }, 405);
  const u = new URL(req.url); u.search = code ? '?room=' + code : ''; return env.LOBBY.get(env.LOBBY.idFromName(code ? 'room-' + code : 'open'), { locationHint: 'oc' }).fetch(new Request(u, req));      // near New Zealand
}

export class Lobby {
  constructor(ctx) { this.ctx = ctx; this.room = null; this.code = ''; ctx.blockConcurrencyWhile(async () => this.make(await ctx.storage.get('room'))); }
  make(old) {
    const ctx = this.ctx, st = ctx.storage, quiet = (p) => p.catch(e => console.error('storage', e)), io = {
      now: () => Date.now(), rnd: Math.random, code: '',
      send: (w, d) => { try { w.send(d); } catch { /* closing */ } }, close: (w, c, why) => { try { w.close(c, why); } catch { /* closed */ } }, tag: (w, p) => { try { w.serializeAttachment({ p }); } catch { /* closed */ } },
      alarm: (at) => { quiet(at ? st.setAlarm(at) : st.deleteAlarm()); }, save: (s) => { quiet(s ? st.put('room', s) : st.deleteAll()); },
    }; ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); this.room = new Room(io, old); for (const w of ctx.getWebSockets()) { if (w.readyState !== 1) continue; const a = w.deserializeAttachment(); this.room.again(w, a ? a.p : 0, a && a.at); } this.room.wake();
  }
  fetch(req) {
    const url = new URL(req.url), R = this.room, code = cleanCode(url.searchParams.get('room')); if (code) R.s.code = code;
    if (url.pathname !== '/api/lobby/ws') { const s = R.s, now = Date.now(); return json({ n: s.ppl.filter(q => q.on).length, ph: s.ph, left: s.ph === 'lobby' ? null : Math.max(0, Math.round((s.t1 - now) / 1000)) }); }
    if (this.ctx.getWebSockets().length >= 40) return json({ error: 'full' }, 503); const [a, b] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(b); b.serializeAttachment({ p: 0, at: Date.now() }); R.open(b); return new Response(null, { status: 101, webSocket: a });
  }
  webSocketMessage(w, d) { if (w.readyState !== 1) return; if (!this.room.link.has(w)) { const a = w.deserializeAttachment(); this.room.again(w, a ? a.p : 0, a && a.at); } this.room.msg(w, d); }                    // what still comes from a connection that has been closed here does not count
  webSocketClose(w, c) { this.room.closed(w); try { w.close(c === 1005 || c === 1006 || c === 1015 ? 1000 : c, 'bye'); } catch { /* closed */ } }
  webSocketError(w) { this.room.closed(w); }
  alarm() { this.room.tick(); }
}
