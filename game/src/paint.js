// The three people of the podium film in their own colours. The film shows them in light grey (albedo .42); below its picture lies a strip with maps: which part of a pixel is jacket, trousers, panel, piping, glove, shoe, helmet, and
// where the second colour of each helmet pattern lies. Every picture carries its own number as a row of black and white squares, so map and picture always belong together.
// Two small tables lead from the colours of the film back to light and from light to the colours of the film (tone of the film without what looks at neighbours): the cloth is dyed in light, so folds, shade and evening sun stay.
import { DYE, DEFAULT, gloves } from './avatar.js';
const N = .42, lin = (h) => [1, 3, 5].map(i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }), lum = (c) => .2126 * c[0] + .7152 * c[1] + .0722 * c[2], mul = (c, k) => c.map(v => v * k);
// dye -> cloth or paint as in gfx/kart.js: strong colours lose a little
const al = (q, s, d = .5, f = .004, b = .5) => { const mx = Math.max(...q), mn = Math.min(...q), sa = mx > 0 ? (mx - mn) / mx : 0, k = (s + .12 * mn) * (1 - d * sa * Math.min(1, mx / .22)); return q.map(v => (v - b * sa * mn) * k * (1 - f) + f); };
// what somebody wears on the podium: always a race suit. A race suit keeps its two colours, hoodie or T-shirt give the jacket, their trousers the trousers. -> nine colours: jacket, trousers, panels, piping, gloves, shoes, helmet, second colour, dark line
export function wear(a) {
  const o = { ...DEFAULT, ...(a || {}) }, c = (i, d) => lin(DYE[i] || DYE[d]), suit = o.outfit === 'suit', top = al(c(o.oc1, 1), .62, .6, .005), leg = suit ? top : al(c(o.oc2, 0), .62, .6, .006), other = al(c(o.oc2, 0), .62, .6, .005), near = (p, q) => Math.abs(Math.log2((lum(p) + .01) / (lum(q) + .01))) < .5 && Math.hypot(...p.map((v, i) => v - q[i])) < .12;
  const shade = (p) => lum(p) > .07 ? mul(p, .30) : p.map(v => v * 1.2 + .075), panel = suit && !near(top, other) ? other : shade(top), h1 = al(c(o.hc1, 3), .70), h2 = al(c(o.hc2, 12), .70); let pipe = h2; for (const q of [h2, h1, [.55, .55, .54], [.02, .02, .022]]) if (!near(q, top) && !near(q, panel)) { pipe = q; break; }
  return [top, leg, panel, pipe, al(c(gloves(o) ? o.gc : 0, 0), .68, .52, .006), al(c(o.shoe, 1), .68, .52, .006), h1, h2, [.012, .013, .017]];
}
const VS = `#version 300 es
precision highp float; precision highp sampler2D; precision highp isampler2D; uniform sampler2D T; uniform isampler2D Q; uniform ivec4 Z; flat out ivec4 w0,w1,w2; flat out int fr;
void main(){ int f=0; for(int i=0;i<Z.z;i++) if(texelFetch(T,ivec2(Z.x+8*i+4,Z.y+4),0).g>.5) f|=1<<i; f=clamp(f,0,Z.w-1); fr=f; w0=texelFetch(Q,ivec2(0,f),0); w1=texelFetch(Q,ivec2(1,f),0); w2=texelFetch(Q,ivec2(2,f),0); gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.); }`;
// window i: ivec4 (x, y of the person's window in the film, x, y of his helmet's window). Tiles: a = cloth, b = gloves, shoes and helmet, c = brightness: piping, blue against yellow: panels, red against cyan: below the belt (thin lines need the brightness, a film keeps colour only at half size), h = helmet: paint, seven patterns, dark line
const FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D; uniform sampler2D T; uniform sampler3D F,I; uniform float H; uniform ivec2 wh[3],ta[3],tb[3],tc[3],th[3]; uniform int hs,shoe[3],pat[3]; uniform vec3 K[27]; uniform vec2 R; flat in ivec4 w0,w1,w2; flat in int fr; out vec4 o;
const float SHEEN=.045; const vec3 LU=vec3(.2126,.7152,.0722),MATT=vec3(_MATT_);
vec3 px(ivec2 p){ return texelFetch(T,p,0).rgb; }
float g1(ivec2 p){ return clamp((texelFetch(T,p,0).g-.03)*1.0638,0.,1.); }
vec3 light(vec3 c){ const float n=float(_NI_); vec3 u=texture(I,(clamp(c,0.,1.)*(n-1.)+.5)/n).rgb; return exp2(u*(R.y-R.x)+R.x)-exp2(R.x); }
vec3 film(vec3 x){ const float n=float(_NF_); vec3 u=(log2(max(x,0.)+exp2(R.x))-R.x)/(R.y-R.x); return texture(F,(clamp(u,0.,1.)*(n-1.)+.5)/n).rgb; }
void main(){ ivec2 p=ivec2(int(gl_FragCoord.x),int(H)-1-int(gl_FragCoord.y)); vec3 c=px(p); o=vec4(c,1.);
  for(int i=0;i<3;i++){ ivec4 w=i==0?w0:i==1?w1:w2; ivec2 q=p-w.xy; if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,wh[i]))) continue;
    float a=g1(ta[i]+q),b=g1(tb[i]+q),t=a+b; vec3 x=light(c),s=x,B=x; bool edge=t<.97;
    // at an edge the picture itself tells how much of the pixel is cloth: between the colour further in (S) and the one further out (B). The map alone would leave a pale or a dark line
    if(edge){ vec3 S=vec3(0.),Q=vec3(0.); float V=0.,W=0.; for(int y=-2;y<=2;y++) for(int z=-2;z<=2;z++){ ivec2 d=ivec2(z,y),e=q+d; if(d==ivec2(0)||any(lessThan(e,ivec2(0)))||any(greaterThanEqual(e,wh[i]))) continue; float u=g1(ta[i]+e)+g1(tb[i]+e),g=exp(-.35*float(z*z+y*y)),k=smoothstep(.88,.99,u)*g,m=smoothstep(.12,.01,u)*g; if(k+m<.001) continue; vec3 v=light(px(p+d)); S+=k*v; V+=k; Q+=m*v; W+=m; }
      if(V<.01){ if(t<.02) continue; edge=false; B=W>.01?Q/W:x; s=clamp((x-(1.-t)*B)/max(t,.35),vec3(0.),MATT); }
      else { s=S/V; if(W>.01){ B=Q/W; vec3 D=s-B; float n=dot(D,D); t=mix(t,clamp(dot(x-B,D)/max(n,1e-6),0.,1.),smoothstep(.01,.06,n/(dot(s,s)+1e-4))); } if(a+b<.02) a=t; else { float f=t/(a+b); a*=f; b*=f; } } }
    // Y = what the cloth becomes, as a share of the light suit; add = what is not dyed
    vec3 Y=vec3(0.),add=vec3(0.); int k=i*9; if(a>0.){ vec3 m=px(tc[i]+q); float l=dot(m,LU); vec3 z=smoothstep(vec3(.12,.25,.25),vec3(.88,.75,.75),vec3((l-.3)/.4,(m.b-l)/.2598,(m.r-l)/.2677)); Y+=a*mix(mix(mix(mix(K[k],K[k+1],z.z),K[k+2],z.y),K[k+3],z.x),vec3(1.),SHEEN); }      // cloth throws a little of the light back without dyeing it
    if(b>0.){ ivec2 h=p-w.zw; float e=0.; vec3 hc=vec3(0.); if(all(greaterThanEqual(h,ivec2(0)))&&all(lessThan(h,ivec2(hs)))){ e=min(g1(th[i]+h),b); if(e>0.){ float d=pat[i]>0?g1(th[i]+ivec2(hs*pat[i],0)+h):0.,l=pat[i]==1?g1(th[i]+ivec2(hs*8,0)+h):0.; d=min(d/max(e,.05),1.); l=min(l/max(e,.05),1.)*(1.-d); hc=mix(mix(K[k+6],K[k+7],d),K[k+8],l); } }
      // varnish: what is brighter than sunlit matt paint is a reflection and keeps the colour of the light
      if(e>0.){ vec3 g=min(s,MATT); add+=e*(s-g)+e*max(1.-hc,0.)*s*.045; Y+=e*hc*g/max(s,vec3(1e-4)); } Y+=(b-e)*mix(q.y>shoe[i]?K[k+5]:K[k+4],vec3(1.),SHEEN); }
    if(edge){ vec3 u=(1.-t)*B; float l=dot(x-t*s-u,LU); o.rgb=film(s*Y+add+u*clamp(1.+l/max(dot(u,LU),1e-4),.5,1.6)); } else o.rgb=film(max(x-s*t,0.)+s*Y+add)+(c-film(x))*.6; } }`;
export class Paint {
  // D: the description of the film (assets/podium.json), L: the two tables (ArrayBuffer), s: the one of D.strips that belongs to the size of the film
  constructor(D, L, s) {
    const T = D.tone, c = this.c = document.createElement('canvas'), gl = c.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false }); if (!gl) throw new Error('no WebGL'); c.width = s.w; c.height = s.h; this.gl = gl;
    const sh = (t, x) => { const q = gl.createShader(t); gl.shaderSource(q, x); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(q)); return q; }, P = gl.createProgram(); gl.attachShader(P, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, FS.replace('_NI_', T.ni).replace('_NF_', T.nf).replace('_MATT_', T.matt.join(',')))); gl.linkProgram(P); if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(P)); gl.useProgram(P); gl.bindVertexArray(gl.createVertexArray()); gl.viewport(0, 0, s.w, s.h); this.u = (n) => gl.getUniformLocation(P, n);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); const tex = (u, t, f) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(t, gl.createTexture()); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(t, k, gl.CLAMP_TO_EDGE); gl.texParameteri(t, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(t, gl.TEXTURE_MAG_FILTER, f); };
    const half = (n, o) => { const a = new Uint16Array(L, o, n ** 3 * 3), b = new Float32Array(n ** 3 * 4); for (let i = 0, j = 0; i < a.length; i += 3, j += 4) { b[j] = a[i] / 65535; b[j + 1] = a[i + 1] / 65535; b[j + 2] = a[i + 2] / 65535; b[j + 3] = 1; } return b; }, cube = (u, n, o) => { tex(u, gl.TEXTURE_3D, gl.LINEAR); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, n, n, n, 0, gl.RGBA, gl.FLOAT, half(n, o)); };
    cube(1, T.nf, 0); cube(2, T.ni, T.nf ** 3 * 6); tex(3, gl.TEXTURE_2D, gl.NEAREST); const Q = new Int16Array(D.n * 12); for (let f = 0; f < D.n; f++) for (let i = 0; i < 3; i++) Q.set(s.at[i][f], (f * 3 + i) * 4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16I, 3, D.n, 0, gl.RGBA_INTEGER, gl.SHORT, Q); tex(0, gl.TEXTURE_2D, gl.NEAREST);
    const i1 = (n, v) => gl.uniform1i(this.u(n), v), i2 = (n, v) => gl.uniform2iv(this.u(n), v.flat()); i1('T', 0); i1('F', 1); i1('I', 2); i1('Q', 3); gl.uniform1f(this.u('H'), s.h); gl.uniform2f(this.u('R'), T.lo, T.hi); gl.uniform4i(this.u('Z'), s.code[0], s.code[1], s.code[2], D.n); i2('wh', s.wh); i2('ta', s.a); i2('tb', s.b); i2('tc', s.c); i2('th', s.heads); i1('hs', s.hs); gl.uniform1iv(this.u('shoe'), s.shoe);
  }
  // who: up to three looks, first place first
  dress(who) { const gl = this.gl, k = [], p = []; for (let i = 0; i < 3; i++) { const a = who[i]; k.push(...wear(a).flat().map(v => v / N)); p.push(a && a.helmet !== undefined ? a.helmet : DEFAULT.helmet); } gl.uniform3fv(this.u('K'), k); gl.uniform1iv(this.u('pat'), p); }
  // A browser can hand a black picture to the 3D surface and report no error. So the first pictures are compared with the film itself (16 x 9 dots, once it is bright enough): nothing arrived = the film goes by way of a 2D picture, still nothing = false, then the film runs as it is
  draw(v) {
    const gl = this.gl; if (gl.isContextLost()) return false; let s = v; if (this.by) { const c = this.c2 || (this.c2 = document.createElement('canvas')); if (c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; this.x2 = c.getContext('2d', { alpha: false }); } this.x2.drawImage(v, 0, 0); s = c; }
    gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s); gl.drawArrays(gl.TRIANGLES, 0, 3); if (this.sure) return true;
    const b = this.light(this.c), a = this.light(v); if (a < 12) return true; if (b > a / 4) { this.sure = true; return true; } if (this.by) return false; console.info('podium: the film comes by way of a 2D picture'); this.by = true; return this.draw(v);
  }
  // mean brightness (0 to 255) of the picture part, without the strip of maps below it
  light(q) { const x = this.x1 || (this.x1 = Object.assign(document.createElement('canvas'), { width: 16, height: 9 }).getContext('2d', { willReadFrequently: true })); x.drawImage(q, 0, 0, this.c.width, this.c.height, 0, 0, 16, 9); const d = x.getImageData(0, 0, 16, 9).data; let m = 0; for (let i = 0; i < d.length; i += 4) m += d[i] + d[i + 1] + d[i + 2]; return m / 432; }
  free() { const x = this.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); this.c.width = this.c.height = 1; if (this.c2) this.c2.width = this.c2.height = 1; }
}
