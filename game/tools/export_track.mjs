// Everything the physics and the drivers know about the track, as one JSON file for another program: node tools/export_track.mjs [track_export.json]
// Metres, seconds, radians; x east, y north. Lines are lists of equal length (x[i], y[i], …).
import * as T from '../src/track.js'; import * as P from '../src/physics4.js'; import { writeFileSync } from 'node:fs';
const list = (q) => ArrayBuffer.isView(q) ? Array.from(q) : Array.isArray(q) || typeof q !== 'object' ? q : Object.fromEntries(Object.entries(q).map(([k, v]) => [k, list(v)])), out = process.argv[2] || 'track_export.json';
const D = {
  line: { length: T.L, lapTime: T.LAP, ...list(T.plan) },             // racing line: s, t, x, y, h heading, v speed, r yaw rate, steer, thr, brk, k curvature, tx ty direction
  steer: Array.from({ length: Math.ceil(T.L) }, (_, s) => P.planSteer(s)),      // wheel angle every metre that this kart needs on the line
  actions: T.ACT, corners: T.COR,
  centre: list(T.centre), left: list(T.leftRaw), right: list(T.rightRaw), asphalt: list(T.asphRaw), tyresOnTheRight: list(T.wallFlag),      // edges of the concrete, outer edge of the asphalt on the open side, 1 = tyres
  walls: { left: list(T.WL), right: list(T.WR) },                      // where the kart is stopped: x, y, nx ny normal towards the track, open 1 = no tyres here
  cuts: { cm: list(P.CUTS), skew: P.SKEW },                            // joints of the slabs: centimetres along the CENTRE line; skew = that many metres earlier per metre to the left of it
  kart: { numbers: P.P4, more: T.PAR, outline: list(P.OUTLINE) },
};
writeFileSync(out, JSON.stringify(D)); console.log(out, 'written:', D.line.n, 'points on the line,', D.centre.n, 'on the centre line');
