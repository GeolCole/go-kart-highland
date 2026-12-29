// On Windows the browser hands every program to Direct3D. Its compiler refuses a vertex shader that reads a shadow map with textureLod(): the graphics context is taken away at the first draw (a white page, 0.10.1).
// This test builds the real world of every quality level with a context that has no picture, takes the text of ALL programs and fails when one contains such a read.   node test/direct3d.test.mjs [level,level]
import { fakeGL, fakeBrowser, assets, clean, functions, samplers, ROOT } from './fakegl.mjs'; import path from 'path'; import { spawnSync } from 'child_process'; import { fileURLToPath } from 'url';
const [, , what, sys] = process.argv, ME = fileURLToPath(import.meta.url);
let bad = 0; const ok = (c, t) => { console.log(`${c ? '  ok ' : ' FAIL'}  ${t}`); if (!c) bad++; };

export function check(p, d3d) {      // -> list of faults of one program
  const out = []; for (const [st, src] of [['vertex', p.vs], ['pixel', p.fs]]) {
    const t = clean(src), S = samplers(t), F = functions(t), used = new Set(); if (!F.used.length) out.push(`${st}: no main() found`);
    for (const f of F.used) {
      for (const m of f.body.matchAll(/\b(texture(?:Lod|Grad|Offset|LodOffset|GradOffset|Proj|ProjLod|ProjGrad|ProjOffset|Size)?|texelFetch(?:Offset)?)\s*\(\s*([A-Za-z_]\w*)/g)) { const [, fn, s] = m, ty = f.par[s] || (S[s] || {}).type; if (!ty) out.push(`${st}: ${f.name}() reads from ${s}, which is no sampler this test knows`); if (S[s]) used.add(s);
        if (/Shadow/.test(ty) && fn !== 'textureGrad' && fn !== 'textureSize' && d3d) out.push(`${st}: ${f.name}() reads the shadow map ${s} with ${fn}(): on Direct3D ${st === 'vertex' ? 'the program is refused and the page turns white' : 'a read with derivatives inside loops'}; write SHC(s,c)`);
        }      // texture() on an ordinary picture in a vertex shader is fine: the level is 0 there on every system
      if (st === 'vertex') for (const m of f.body.matchAll(/\b(dFdx|dFdy|fwidth)\s*\(/g)) out.push(`vertex: ${f.name}() uses ${m[1]}()`);
      for (const w of f.body.matchAll(/\b[A-Za-z_]\w*\b/g)) if (S[w[0]]) used.add(w[0]);
    }
    const n = [...used].reduce((a, s) => a + S[s].n, 0); if (n > 16) out.push(`${st}: ${n} pictures are read, 16 are allowed`); p[st] = { tex: n };
  } return out;
}
export const nameOf = (p) => { const d = [...p.vs.matchAll(/^#define ([A-Z0-9_]+)(?: (\S+))?$/gm)].map(m => m[1] + (m[2] && m[2] !== '1' ? '=' + m[2].slice(0, 12) : '')).filter(x => !/^(varying|PI|SHADER_|HIGH)/.test(x)).slice(0, 6).join(' '); return `no. ${p.id} (${p.vs.length}+${p.fs.length}${d ? ', ' + d : ''})`; };

export async function world(level, system) {
  const canvas = fakeBrowser(system)(), { gl, log } = fakeGL(system); canvas.width = 1280; canvas.height = 720; log.canvas = canvas; const THREE = await import('three'), { buildWorld, QUALITY } = await import(path.resolve(ROOT, process.env.SRC || 'src', 'world.js')); const e0 = console.error, w0 = console.warn, err = []; console.error = (...a) => err.push(a.join(' ').slice(0, 300)); console.warn = (...a) => err.push(a.join(' ').slice(0, 300));
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false }); const f0 = renderer.renderBufferDirect; renderer.renderBufferDirect = function (c, s, g, m, o, gr) { log.obj = o.name || o.type; f0.call(this, c, s, g, m, o, gr); log.obj = ''; };
  const W = await buildWorld({ THREE, renderer, assets: assets(process.env.ASSETS), quality: level }); console.error = e0; console.warn = w0; return { W, THREE, renderer, log, err, QUALITY };
}

if (process.argv[1] === ME) {
  if (sys) {      // one level on one system
    const { log, err } = await world(what, sys); const P = log.programs.filter(p => p.linked); let n = 0; const T = new Map(); for (const p of P) for (const f of check(p, sys === 'windows')) { n++; T.set(f, [...(T.get(f) || []), nameOf(p)]); } for (const [f, l] of T) console.log(`        ${f}   [${l.length} programs: ${l.slice(0, 3).join(', ')}]`); for (const e of err.slice(0, 5)) console.log('        message: ' + e);
    ok(P.length > 60 && !n && !err.length, `${what} on ${sys}: ${P.length} programs, ${n} faults, most pictures read by one program: ${Math.max(...P.map(p => p.pixel ? p.pixel.tex : 0))}`); process.exit(bad ? 1 : 0);
  }
  const t0 = Date.now(), { QUALITY } = await (async () => { fakeBrowser(); return import(path.resolve(ROOT, process.env.SRC || 'src', 'world.js')); })(); const L = what ? what.split(',') : Object.keys(QUALITY);
  for (const l of L) for (const s of ['windows', 'phone']) { if (s === 'phone' && !QUALITY[l].ph) continue; const r = spawnSync(process.execPath, [ME, l, s], { encoding: 'utf8', env: process.env, maxBuffer: 1e8 }); process.stdout.write(r.stdout); if (r.status) { bad++; if (r.stderr) console.log(r.stderr.slice(0, 1500)); } }
  // the check itself must find the fault of 0.10.1
  { const v = `uniform sampler2DShadow tS; float f(vec3 c){ return textureLod(tS,c,0.); } void main(){ gl_Position=vec4(f(vec3(.5))); }`, q = 'uniform sampler2DShadow tS; out vec4 o; float g(sampler2DShadow s,vec3 c){ float r=0.; for(int i=0;i<4;i++) r+=texture(s,c); return r; } void main(){ o=vec4(g(tS,vec3(.5))); }'; ok(check({ vs: v, fs: q }, true).length === 2, 'the check finds the fault of 0.10.1 in a small example'); ok(check({ vs: '#define SHC(s,c) textureGrad(s,c,vec2(0.),vec2(0.))\n' + v.replace('textureLod(tS,c,0.)', 'SHC(tS,c)'), fs: 'void main(){}' }, true).length === 0, 'and accepts the cure'); }
  console.log(bad ? `${bad} FAILED` : 'all ok', ((Date.now() - t0) / 1000).toFixed(1) + ' s'); process.exit(bad ? 1 : 0);
}
