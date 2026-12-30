// Track surface, ground, tyre walls, belts, bolts, posts
import {VHEAD,HEAD,LIGHT} from './glsl.js';
import {GND,GMAIN} from './gnd.js';
import {NZ,NEAR,FAR,side} from '../guide.js';
// Seen exactly from its edge a surface has det = 0, then g is 0 too and there is nothing to normalize (0/0): it keeps its own normal
const BUMP=`
vec3 bump(vec3 P,vec3 N,float h,float k){ vec3 sx=dFdx(P),sy=dFdy(P); vec3 r1=cross(sy,N),r2=cross(N,sx); float det=dot(sx,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2)*k,v=abs(det)*N-g; float l=dot(v,v); return l>0.?v*inversesqrt(l):N; }
`;
const RELIEF=`
// normal of a height picture (blue channel) laid on flat ground: k = height in metres, s = picture repeats per metre
vec3 reliefN(sampler2D t,vec2 u,float s,float fw,float k){ float e=max(fw,.35/(1024.*s)); float h=texture(t,u).b; vec2 g=vec2(texture(t,u+vec2(e*s,0.)).b-h,texture(t,u+vec2(0.,e*s)).b-h)*(k/e); return normalize(vec3(-g.x,1.,g.y)); }
`;
const DENT=`uniform vec4 uDent[4]; uniform float uDentD[4]; vec3 dent(vec3 P,float k){ vec3 o=vec3(0.); for(int i=0;i<4;i++){ if(uDentD[i]==0.) continue; vec2 d=vec2(P.x,-P.z)-uDent[i].xy; float t=dot(d,vec2(-uDent[i].w,uDent[i].z)),n=-dot(d,uDent[i].zw); if(n<-.35||n>1.6) continue; float f=exp(-t*t/.42)*mix(1.,k,smoothstep(.05,.9,n)); o+=vec3(-uDent[i].z,0.,uDent[i].w)*uDentD[i]*f*(1.-.25*smoothstep(.25,.0,P.y)); } return o; }
`;
// in front of LIGHT: smeared over the exposure, the ground's shade comes from the same baked picture as the shade itself. From the depth map (other leaves) it darkened the kart's shadow twice in the shade of trees: blue blotches
const GDEF='#define STILLTAP sunTapG\nfloat sunTapG(vec3 P,vec3 Ng);\n';
const GROUNDLIGHT=`
uniform sampler2D tSun; uniform vec4 uSunBox; uniform float uSunOn,uAmbOn; uniform sampler2D tFoot; uniform mat4 mFoot;
float sunGround(vec3 P,vec3 Ng){ vec2 u=vec2((P.x-uSunBox.x)/(uSunBox.y-uSunBox.x),(uSunBox.w+P.z)/(uSunBox.w-uSunBox.z)); vec2 e=abs(u-.5); float v; vec2 g=abs(P.xz-vec2(-41.9,-27.6)),b=abs(P.xz-vec2(-52.,-40.2)); if(uSunOn>.5&&max(e.x,e.y)<.4995&&max(g.x-2.4,g.y-4.4)>0.&&max(b.x-6.6,b.y-3.8)>0.) v=texture(tSun,u).r; else v=sunStill(P,Ng,.05,0.); return v; }
float sunTapG(vec3 P,vec3 Ng){ vec2 u=vec2((P.x-uSunBox.x)/(uSunBox.y-uSunBox.x),(uSunBox.w+P.z)/(uSunBox.w-uSunBox.z)),e=abs(u-.5),g=abs(P.xz-vec2(-41.9,-27.6)),b=abs(P.xz-vec2(-52.,-40.2)); return uSunOn>.5&&max(e.x,e.y)<.4995&&max(g.x-2.4,g.y-4.4)>0.&&max(b.x-6.6,b.y-3.8)>0.?textureLod(tSun,u,0.).r:sunStill2(P,Ng); }
float kartAO(vec3 P){ vec4 q=mFoot*vec4(P,1.); vec2 e=abs(q.xy-.5); return max(e.x,e.y)<.5?texture(tFoot,q.xy).r:1.; }
vec3 ambGround(vec3 P,vec3 N){ if(uAmbOn<.5) return shE(vec3(0.,1.,0.))*uFiG; vec2 u=ambUV(P),e=abs(u-.5); vec3 a=texture(tAmb,u).rgb; a*=a*vec3(1.62,1.56,1.47); return mix(a,shE(vec3(0.,1.,0.)),smoothstep(.485,.5,max(e.x,e.y)))*uFiG; }
`;
export function makeNear(W){
  const {THREE,mat,tex,pack:pk,ACT,L:LAP}=W, G=new THREE.Group(); const t3=(a)=>new THREE.BufferAttribute(a,3);
  const flat2=(name,z=0)=>{ const p=pk.f(name+'_pos'), n=p.length/2, o=new Float32Array(n*3), zz=pk.a[name+'_z']?pk.f(name+'_z'):null; for(let i=0;i<n;i++){ o[i*3]=p[i*2]; o[i*3+1]=zz?zz[i]:z; o[i*3+2]=-p[i*2+1]; } const g=new THREE.BufferGeometry(); g.setAttribute('position',t3(o)); g.setIndex(new THREE.BufferAttribute(pk.a[name+'_idx'],1)); return g; };
  // ---------------------------------------------------------------- concrete
  const CV=(has)=>VHEAD+`in vec3 position; ${has?'in vec4 a0,a1;':'in vec2 a0;'} out vec3 vP; out vec4 vA,vB; void main(){ vP=position; ${has?'vA=a0; vB=a1;':'vA=vec4(50.,-1000.,a0.x,6.3); vB=vec4(a0.y,3.,2.,0.);'} gl_Position=proj(vP); }`;
  const CONC=`
uniform sampler2D tTone,tFilm,tSkid,tC1,tC1a,tC2,tC3,tC4; uniform vec4 uAct[${NZ}],uBar[${NZ}],uLine; uniform float uSkidOn;
float hash2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 mul(vec3 a,float b){ return a*b; }
in vec3 vP; in vec4 vA,vB;
void main(){
  float ln=vA.x,ls=vA.y,ju=vA.z,jw=vA.w,js=vB.x,jn=vB.y,ed=vB.z; vec3 p=D(vP);
#ifndef LINE
  // the closed piece of road between two tyre walls beside metre 505 (the dinosaur lies at its end): joints of its own every three metres and its own edges, so that dust and gravel lie along them. It lies exactly under the sun, seen flat: the reflection was 40 times brighter than the concrete, a white sheet. Dusty concrete that nobody drives on has none (zz)
  float zz=0.; { vec2 z=p.xy-vec2(6.6,30.8); z=vec2(z.x*.69+z.y*.724,z.y*.69-z.x*.724); float e=min(min(2.4+.057*z.x-.0215*z.x*z.x-z.y,z.y+1.68-.152*z.x+.016*z.x*z.x),min(z.x+5.1,(5.7-z.x-z.y)*.707)); if(e>-.3){ zz=1.; ed=max(e,0.); ju=z.x/3.05+.37; jw=3.05; } }
#endif
 vec2 uv=vec2((p.x+60.)/140.,1.-(p.y+92.)/176.);
  float tone=pow(texture(tTone,uv).r*2.,1.25),film=texture(tFilm,uv).r,skid=uSkidOn>.5?texture(tSkid,uv).r:0.;
  float u=ju+jn*.20/jw,cell=floor(u); vec2 cc=vec2(cell,step(.15,jn)); float sl=hash2(cc+7.3); vec2 off=vec2(hash2(cc+1.7),hash2(cc*1.37+9.1));
  vec2 t1=p.xy/13.+off, g1x=dFdx(p.xy)/13.,g1y=dFdy(p.xy)/13.; vec3 c1=textureGrad(tC1,t1,g1x,g1y).rgb; float dark=textureGrad(tC1a,t1,g1x,g1y).r; vec3 c2=texture(tC2,p.xy/2.6).rgb,c3=texture(tC3,p.xy/70.).rgb,c4=texture(tC4,vec2(ln/8.,ls/100.)).rgb;
  float cloud=c1.r,stain=c1.g,mid=c1.b,fine=c2.r,grit=c2.g,dn2=c2.b,big=c3.r,pale=c3.g,st1=c4.r,st2=c4.g,st0=c4.b;
  vec3 c=mix(vec3(.318,.278,.219),vec3(.448,.398,.322),rng(big,.30,.70,0.,1.)); c*=rng(cloud,.30,.70,.90,1.09)*rng(mid,.3,.7,.92,1.07)*tone;
  c=mix(c,vec3(.215,.187,.148),srng(stain,.55,.72,0.,1.)*.34); c=mix(c,vec3(.52,.475,.40),srng(pale,.57,.72,0.,1.)*.30); c*=rng(sl,0.,1.,.915,1.06);
#ifndef LINE
  c=mix(c,vec3(.225,.215,.200),zz*srng(cloud+(mid-.5)*.5,.46,.68,0.,1.)*.45); c*=1.+zz*(sl-.5)*.16;
#endif

  float fr=abs(fract(u)-.5),d1=(.5-fr)*jw,d2=abs(jn-.15)+step(.55,fract(js/41.))*9.,dj=min(d1,d2); float fw=max(length(fwidth(p.xy))*.5,1e-4); dj+=(dn2-.5)*.010*(1.-smoothstep(.003,.010,fw));
  float j=srng(dj,.0035-min(fw,.003),.0085+fw,1.,0.)*min(1.,.012/(.004+fw)),halo=srng(dj,0.,.11,1.,0.)*rng(mid,.35,.65,.15,.9); c=mix(c,vec3(.185,.165,.135),halo*.34); c=mix(c,vec3(.042,.037,.031),j*.9); c=mix(c,vec3(.072,.063,.052),dark*.66);
  float st=rng(st1,.34,.66,.12,1.10)*rng(st2,.30,.70,.55,1.2)*rng(st0,.35,.65,.75,1.2),rub=min(pow(film,.85)*st,1.); c=mix(c,vec3(.092,.085,.077),rub*.62); c=mix(c,vec3(.036,.035,.034),skid*rng(fine,.3,.7,.30,.76));
  float dust=srng(ed+(cloud-.5)*1.9,-.05,.78,1.,0.)*rng(dn2,.25,.7,.45,.86); c=mix(c,vec3(.395,.318,.222),dust); c=mix(c,vec3(.075,.063,.050),srng(ed+(dn2-.5)*.09,0.,.11,1.,0.)*.62);
  float sand=srng(ed+(dn2-.5)*.24+(mid-.5)*.45,.02,.30,1.,0.)*srng(big+(cloud-.5)*.7,.40,.62,0.,1.); c=mix(c,vec3(.350,.278,.190)*rng(fine,.3,.7,.70,1.30),sand*.78);
  c*=rng(grit,.28,.72,.84,1.16)*rng(fine,.30,.70,.87,1.12)*rng(dn2,.25,.75,.94,1.06);
  c*=vec3(.90,.92,.98); float r=rng(cloud,.30,.70,.47,.62)-rub*.15+max(dust,sand)*.30+j*.3+rng(mid,.3,.7,-.05,.05)+rng(fine,.3,.7,-.05,.05);
  float h=fine*(.6+1.6*sand)+grit*.45+stain*2.2+mid*1.1-j*6.*(1.-smoothstep(.0008,.0026,fw))-dark*2.; vec3 N0=vec3(0.,1.,0.),N=bump(vP,N0,h,.00098);
  Surf s=surf0(vP,N); s.Ng=N0; s.alb=c; s.rough=clamp(r,.2,1.); s.f0=.0336;
#ifndef LINE
  s.f0*=1.-zz*.992;
#endif
  s.vis=sunGround(vP,N0); vec3 col=shade(s,ambGround(vP,N)); float kK=sunKart(vP,N0,.002,0.),kA=kartAO(vP);
#ifdef LINE
  // ds = metres along the road ahead of the kart, an = metres beside the painted line. The line lies still: ln is written into the road, and vB.w = how far beside it the line of the driving help runs. uLine: strength, place of the kart, 1 = only amber and red are painted, 1 = line of the driving help
  // uAct: foot off, full throttle, brake on, brake off, as distances ahead (-50 = not there). uBar: how still foot off and brake lie (one that moves has a soft edge and no bar across the road), how much of the amber and of the red is there. Against the sun the paint darkens the road (yr = brightness of the road, yp = what is left of it under the paint), otherwise it would drown in the glare
  { float ds=mod(ls-uLine.y,${LAP.toFixed(4)}),an=abs(ln-vB.w*uLine.w),aw=max(fwidth(ls)*.75,.012),al_=fwidth(an)*.75,ph=(ls+an*1.15)/1.5,fp=max(fwidth(ph),1e-4);
    if(ds<${FAR.toFixed(1)}){ const vec3 AMB=vec3(.9301,.3712,0.),RED=vec3(.7157,.0273,.0296),BLU=vec3(.0110,.1274,.5149); float isa=0.,isr=0.; vec3 qs=vec3(0.);
    for(int i=0;i<${NZ};i++){ vec4 A=uAct[i],Q=uBar[i]; vec2 w=(1.-Q.xy)*.55+aw; isa=max(isa,Q.z*smoothstep(A.x-w.x,A.x+w.x,ds)*(1.-smoothstep(A.y-aw,A.y+aw,ds))); isr=max(isr,Q.w*smoothstep(A.z-w.y,A.z+w.y,ds)*(1.-smoothstep(A.w-w.y,A.w+w.y,ds)));
      qs=max(qs,(1.-smoothstep(vec3(.075-min(aw,.05)),vec3(.105)+aw,abs(vec3(ds)-A.xyz)))*vec3(Q.x,1.,Q.y)*Q.zzw); }
    qs.y*=1.-uLine.z; vec3 lc=mix(mix(BLU,AMB,uLine.z),AMB,isa); lc=mix(lc,RED,isr); lc=mix(lc,AMB,qs.x*(1.-isr)); lc=mix(lc,BLU,qs.y*(1.-isr)); lc=mix(lc,RED,qs.z); float bar=max(qs.x,max(qs.y,qs.z)),
      core=1.-smoothstep(.150-al_,.175+al_,an),edge=core*smoothstep(.115-al_,.135+al_,an),ch=fract(ph),chev=clamp(ch/max(.05,fp),0.,1.)*clamp((.41-ch)/max(.05,fp)+.5,0.,1.); chev=mix(chev,.38,smoothstep(.35,.9,fp)); float a=max(max(edge,core*mix(.42,.88,chev))*mix(1.,max(isa,isr),uLine.z),bar*srng(abs(ln),3.6,4.2,.85,0.));
    a*=smoothstep(${NEAR.toFixed(1)},${(NEAR+2.2).toFixed(1)},ds)*(1.-smoothstep(${(FAR*.62).toFixed(2)},${FAR.toFixed(1)},ds))*uLine.x; float yr=lum(col),yp=min(yr,.60+.12*yr),lit=clamp(yp/.42,0.,2.2); col=mix(col*mix(1.,yp/max(yr,1e-4),smoothstep(0.,.30,a)),lc*(.55+.80*lit),a*.86); } }
#endif
  oC=outM(col,kK,kA); }`;
  const cu={tTone:tex('tone',{fmt:'r'}),tFilm:tex('film',{fmt:'r'}),tSkid:tex('skids',{fmt:'r',optional:1}),tC1:tex('cz1',{rep:1}),tC1a:tex('cz1a',{rep:1,fmt:'r'}),tC2:tex('cz2',{rep:1}),tC3:tex('cz3',{rep:1}),tC4:tex('cz4',{rep:1}),uAct:W.uAct,uBar:W.uBar,uLine:W.uLine,uSkidOn:{value:1}};
  const cg={...cu,tKSh:W.U.tKSG};
  { const at=pk.a.co_at,n=at.length/7,a0=new Float32Array(n*4),a1=new Float32Array(n*4); for(let i=0;i<n;i++){ for(let k=0;k<4;k++) a0[i*4+k]=at[i*7+k]; for(let k=0;k<3;k++) a1[i*4+k]=at[i*7+4+k]; a1[i*4+3]=side(at[i*7+1]); } const g=flat2('co'); g.setAttribute('a0',new THREE.BufferAttribute(a0,4)); g.setAttribute('a1',new THREE.BufferAttribute(a1,4)); const m=new THREE.Mesh(g,mat({vs:CV(true),fs:HEAD+GDEF+LIGHT+GROUNDLIGHT+BUMP+CONC,u:cg,def:{LINE:1,KGND:1,GMEAN:'vec4(.36,.325,.265,.55)'}})); m.renderOrder=20; m.name='concrete'; G.add(m); }
  { const g=flat2('pc',-.004); g.setAttribute('a0',new THREE.BufferAttribute(pk.a.pc_at,2)); const m=new THREE.Mesh(g,mat({vs:CV(false),fs:HEAD+GDEF+LIGHT+GROUNDLIGHT+BUMP+CONC,u:cg,def:{KGND:1,GMEAN:'vec4(.36,.325,.265,.55)'}})); m.renderOrder=21; m.name='pads'; G.add(m); }
  // ---------------------------------------------------------------- asphalt
  const AV=(e)=>VHEAD+`in vec3 position; ${e?'in float a0;':''} out vec3 vP; out float vE; void main(){ vP=position; vE=${e?'a0':'2.'}; gl_Position=proj(vP); }`;
  const ASPH=`uniform sampler2D tC2,tC1,tGd,tK; in vec3 vP; in float vE; void main(){ vec3 p=D(vP); vec2 u=p.xy*4.4; float fw=length(fwidth(p.xy)); vec3 a=texture(tGd,u).rgb; float n=texture(tC1,p.xy/9.).r,w=texture(tC2,p.xy/3.1).b,f=texture(tC2,p.xy/2.6).r; vec3 c=mix(vec3(.036,.037,.040),vec3(.142,.142,.143),pow(a.g,1.6)); c=mix(c,vec3(.122,.118,.112),srng(n,.40,.70,0.,1.)*.24); c=mix(c,vec3(.030,.030,.032),srng(w,.56,.72,0.,1.)*.30); c=mix(c,vec3(.200,.180,.148),srng(vE+(f-.5)*.10,0.,.10,1.,0.)*.42);
  float kq=(texture(tK,vec2((p.x+125.)/300.,1.-(p.y+118.)/243.)).r*255.-128.)/254.,kb=smoothstep(-.128-fw*.5,-.112+fw*.5,kq)*step(vE,1.9); c=mix(c,vec3(.335,.295,.235)*mix(.80,1.12,f)*mix(.9,1.08,a.g),kb); c*=1.-.55*(1.-smoothstep(0.,.010+fw,abs(kq+.120)))*step(vE,1.9)*.012/(.012+fw);
  vec3 N0=vec3(0.,1.,0.),N=reliefN(tGd,u,4.4,fw,.0026); Surf s=surf0(vP,N); s.Ng=N0; s.alb=c; s.rough=.70; s.f0=.032; s.vis=sunGround(vP,N0); shade(s,ambGround(vP,N)); oC=outK(sunKart(vP,N0,.002,0.),kartAO(vP)); }`;
  const au={tC2:cu.tC2,tC1:cu.tC1,tGd:tex('gdet',{rep:1}),tK:tex('gclass',{})};
  for(const [n,z,e] of [['pa',-.010,0],['a0',0,1],['a1',0,1]]){ const g=flat2(n,z); if(e) g.setAttribute('a0',new THREE.BufferAttribute(pk.a[n+'_at'],1)); const m=new THREE.Mesh(g,mat({vs:AV(e),fs:HEAD+GDEF+LIGHT+GROUNDLIGHT+RELIEF+ASPH,u:{...au,tKSh:W.U.tKSG},def:{KGND:1,GMEAN:'vec4(.095,.093,.09,.70)'}})); m.renderOrder=22; m.name='asphalt'; G.add(m); }
  // ---------------------------------------------------------------- ground
  { const p=pk.f('gr_pos'),n=p.length/3,q=new Float32Array(n*3); for(let i=0;i<n;i++){ q[i*3]=p[i*3]; q[i*3+1]=p[i*3+2]; q[i*3+2]=-p[i*3+1]; } const g=new THREE.BufferGeometry(); g.setAttribute('position',t3(q)); g.setAttribute('nrm',new THREE.BufferAttribute(pk.a.gr_nrm,2,true)); g.setIndex(new THREE.BufferAttribute(pk.a.gr_idx,1));
    const m=new THREE.Mesh(g,mat({vs:VHEAD+`in vec3 position; in vec2 nrm; out vec3 vP,vN; void main(){ vP=position; vN=up3(unoct(nrm)); gl_Position=proj(vP); gl_Position.z+=1.1e-6*gl_Position.w; }`,
      fs:HEAD+GDEF+LIGHT+GROUNDLIGHT+BUMP+GND+GMAIN,u:{uGl:{get value(){ return W.q.lawn===0?1:0; }},tG:tex('ground',{}),tK:tex('gclass',{}),tGn:tex('gnd',{}),tC2:cu.tC2,tKSh:W.U.tKSG},def:{KGND:1,GMEAN:'vec4(.10,.10,.06,.92)',...(W.q.veg>.3?{G2:1}:{})}})); m.renderOrder=23; m.name='ground'; G.add(m); }
  // ---------------------------------------------------------------- belts
  { const kk=pk.meta.belt_ring,{p,s,piece}=fitBelt(pk),n=p.length/3,q=new Float32Array(n*3),uv=new Float32Array(n*2); for(let i=0;i<n;i++){ q[i*3]=p[i*3]; q[i*3+1]=p[i*3+2]; q[i*3+2]=-p[i*3+1]; uv[i*2]=s[(i/kk)|0]; uv[i*2+1]=p[i*3+2]; }
    const RK=W.q.tmax&&W.q.tmax<=1024?[0,4,5,6,7,8]:[...Array(kk).keys()],ix=[]; let r=0; for(const m of piece){ for(let i=0;i<m-1;i++) for(let k=0;k<RK.length-1;k++){ const a=(r+i)*kk+RK[k],b=a+kk,e=RK[k+1]-RK[k]; ix.push(a,b,b+e,a,b+e,a+e); } for(const e of [0,m-1]) for(let k=0;k<(kk>>1)-1;k++){ const a=(r+e)*kk; ix.push(a+k,a+k+1,a+kk-2-k,a+k,a+kk-2-k,a+kk-1-k); } r+=m; }
    const g=new THREE.BufferGeometry(); g.setAttribute('position',t3(q)); g.setAttribute('uv',new THREE.BufferAttribute(uv,2)); g.setIndex(ix); g.computeVertexNormals();
    // the winding differs from wall to wall: point every normal towards the track side using the front face of each ring
    const m=new THREE.Mesh(g,mat({side:THREE.DoubleSide,vs:VHEAD+DENT+`in vec3 position,normal; in vec2 uv; out vec3 vP,vN; out vec2 vU; void main(){ vP=position; vec3 dn=dent(vP,.5); vP+=dn; vN=normal; if(dot(dn,dn)>1e-8){ vec3 t=normalize(cross(vec3(0.,1.,0.),normal)); vec3 a=dent(position+t*.05,.5),b=dent(position-t*.05,.5); vN=normalize(normal-t*dot(a-b,normal)/.1); } vU=uv; gl_Position=proj(vP); }`,
      fs:HEAD+LIGHT+BUMP+`uniform sampler2D tC1,tC2; in vec3 vP,vN; in vec2 vU; float sn(vec2 u){ return texture(tC2,u).r; } void main(){ float s=vU.x,z=vU.y; vec3 Ng=normalize(vN); if(dot(Ng,cameraPosition-vP)<0.) Ng=-Ng; float streak=.5+(texture(tC1,vec2(s*.0111,z*.32)).r-.5)*.9+(texture(tC1,vec2(s*.031,z*.9)).g-.5)*.6,n=n3o(vP,3.),n2=n3o(vP,30.),lw=n3o(vec3(s*.22,3.,1.),1.);
      vec3 c=mix(vec3(.0118,.0134,.0165),vec3(.0196,.0221,.0268),n); { vec2 a=vec2(-8.,-54.1),d=vec2(-1.8,-.7),w=vP.xz-a; float t=dot(w,d)/dot(d,d); if(t>-.02&&t<1.02&&length(w-d*t)<.16){ float wear=rng(n3o(vec3(s*1.5,z*3.,2.),1.)+(n3o(vec3(s*6.,z*14.,5.),1.)-.5)*.35,.47,.62,0.,1.)*.85; c=mix(mix(vec3(.24,.020,.014),vec3(.17,.014,.011),n),vec3(.020,.017,.016),wear); } } float band=srng(z,.05,.13,0.,1.)*srng(z,.22,.30,1.,0.),sc=rng(streak,.52,.70,0.,1.)*band*rng(lw,.38,.62,.15,1.); c=mix(c,vec3(.040,.041,.043),sc*.42);
      float d=srng(z+(n2-.5)*.07,0.,.055,1.,0.)*.16; c=mix(c,vec3(.128,.123,.112),d); c=mix(c,vec3(.080,.084,.088),rng(n,.42,.75,.005,.03)); float r=rng(n2,.3,.7,.58,.72)+(d+sc)*.15; vec3 N=bump(vP,Ng,n3o(vP,9.)+n2*.12,.0025);
      Surf q=surf0(vP,N); q.Ng=Ng; q.alb=c; q.rough=r; q.f0=.0140; q.vis=sunStill(vP,Ng,.012,ign(gl_FragCoord.xy)*6.283); q.ao=1.; float ao=mix(.62,1.,smoothstep(0.,.16,z)); q.spao=ao; shade(q,ambient(vP,N,ao*1.3)); oC=outK(sunKart(vP,Ng,.004,0.),1.); }`,u:{tC1:cu.tC1,tC2:cu.tC2}})); m.renderOrder=5; m.name='belts'; m.userData.cast=1; G.add(m); }
  // ---------------------------------------------------------------- posts
  { const p=pk.f('po_pos'),n=p.length/3,q=new Float32Array(n*3); for(let i=0;i<n;i++){ q[i*3]=p[i*3]; q[i*3+1]=p[i*3+2]; q[i*3+2]=-p[i*3+1]; } let g=new THREE.BufferGeometry(); g.setAttribute('position',t3(q)); g.setIndex(new THREE.BufferAttribute(pk.a.po_idx,1)); g=g.toNonIndexed(); g.computeVertexNormals();
    const m=new THREE.Mesh(g,mat({side:THREE.DoubleSide,vs:VHEAD+`in vec3 position,normal; out vec3 vP,vN; void main(){ vP=position; vN=normal; gl_Position=proj(vP); }`,fs:HEAD+LIGHT+`in vec3 vP,vN; void main(){ vec3 N=normalize(vN); if(dot(N,cameraPosition-vP)<0.) N=-N; float n=n3o(vP,14.); Surf q=surf0(vP,N); q.alb=mix(vec3(.02,.02,.021),vec3(.039),rng(n,.35,.7,0.,1.)*.35); q.rough=rng(n,.3,.7,.47,.65); q.vis=sunStill(vP,N,.012,ign(gl_FragCoord.xy)*6.283); oC=outc(shade(q,ambient(vP,N,mix(.4,1.,smoothstep(.3,.5,vP.y)))),1.); }`,u:{}})); m.renderOrder=6; m.userData.cast=1; m.name='posts'; G.add(m); }
  // ---------------------------------------------------------------- chequered flag on the lawn (cloth moves in the vertex shader)
  { const nx=25,ny=11,px=-13.6,py=84,w=.92,hh=.62,yaw=2.45,P=[],UV=[],I=[]; const gg=pk.meta.gh,gz=pk.f('gh')[Math.round((py-gg.y0)/gg.st)*gg.w+Math.round((px-gg.x0)/gg.st)],top=gz+2.55; for(let j=0;j<ny;j++) for(let i=0;i<nx;i++){ P.push(px,top,-py); UV.push(i/(nx-1),j/(ny-1)); if(i<nx-1&&j<ny-1){ const a=j*nx+i; I.push(a,a+1,a+nx+1,a,a+nx+1,a+nx); } }
    const n0=P.length/3,sg=8,r=.016; for(let k=0;k<2;k++) for(let i=0;i<sg;i++){ const t=i/sg*Math.PI*2; P.push(px+r*Math.cos(t),k?top+.04:gz-.1,-(py+r*Math.sin(t))); UV.push(4+Math.cos(t),Math.sin(t)); } for(let i=0;i<sg;i++){ const a=n0+i,b=n0+(i+1)%sg; I.push(a,b,b+sg,a,b+sg,a+sg); }
    const g=new THREE.BufferGeometry(); g.setAttribute('position',t3(new Float32Array(P))); g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(UV),2)); g.setIndex(I);
    const m=new THREE.Mesh(g,mat({side:THREE.DoubleSide,vs:VHEAD+`in vec3 position; in vec2 uv; out vec3 vP,vN; out vec2 vU;
      vec3 fl(vec2 q){ float u=q.x,v=q.y,t=uTime*5.2,off=.055*u*sin(u*8.5-v*1.3+.6-t)+.03*u*sin(u*15.+v*2.2-t*1.7)+.05*u*sin(uTime*.9),drop=-.10*pow(u,1.6)-.05*u*(1.+sin(uTime*.7)); return vec3(${Math.cos(yaw).toFixed(4)}*u*${(w*.95).toFixed(3)}-(${Math.sin(yaw).toFixed(4)})*off,-${hh.toFixed(3)}*(1.-v)+drop,-(${Math.sin(yaw).toFixed(4)}*u*${(w*.95).toFixed(3)}+(${Math.cos(yaw).toFixed(4)})*off)); }
      void main(){ vP=position; vU=uv; if(uv.x<=1.0001){ vec3 a=fl(uv); vP+=a; vN=normalize(cross(fl(uv+vec2(.02,0.))-a,fl(uv+vec2(0.,.05))-a)); } else vN=vec3(uv.x-4.,0.,-uv.y); gl_Position=proj(vP); }`,
      fs:HEAD+LIGHT+`in vec3 vP,vN; in vec2 vU; void main(){ vec3 N=normalize(vN),V=cameraPosition-vP; if(dot(N,V)<0.) N=-N; Surf q=surf0(vP,N); bool cl=vU.x<=1.0001; vec2 g=vU*vec2(8.,5.),f=fwidth(g)*.6; vec2 e=(abs(fract(g*.5)-.5)-.25)*2.; e=clamp(e/max(f,vec2(1e-3))+.5,0.,1.); float a=e.x*(1.-e.y)+(1.-e.x)*e.y; q.alb=cl?mix(vec3(.60,.59,.56),vec3(.014,.014,.015),a):vec3(.55,.55,.53); q.rough=cl?.75:.45; q.vis=sunStill(vP,N,.03,ign(gl_FragCoord.xy)*6.283); vec3 c=shade(q,ambient(vP,N,1.)); if(cl) c+=q.alb*uSunE*q.vis*max(0.,-dot(N,uSunDir))*.45; oC=outc(c,1.); }`,u:{}})); m.frustumCulled=false; m.renderOrder=6; m.userData.cast=1; m.name='flag'; G.add(m); }
  return {group:G,cu,au,tK:tex('gclass',{}),GROUNDLIGHT,GDEF,BUMP};
}
// ------------------------------------------------------------------ tyre stacks: two used car tyres on top of each other, one instanced mesh per level of detail.
// Every single tyre picks its cross-section out of six in the vertex shader (width, outer size, rim, shoulder), by chance from its fixed number; tread and side wall come from the picture "tyre"
// outer radius, width, radius of the rim (m), share of the tread in the width, roundness of the shoulder (m)
const TY=[[.2735,.157,.165,.80,.030],[.288,.178,.165,.78,.036],[.290,.190,.178,.84,.024],[.288,.205,.1905,.90,.016],[.2945,.209,.203,.93,.012],[.285,.217,.165,.76,.046]];
export const TYDEF=[{TK:21,TCLOSED:1,DETAIL:1},{TK:11,TCLOSED:1,DETAIL:1},{TK:6},{TK:5},{TK:21,TCLOSED:1,DETAIL:1}];      // the fifth: like the first with twice as many sides, for the stacks at the start (computers). DETAIL: tread and letters from the picture; world.js adds FINE (one more noise read) on the nearest level of the computer; a phone reads no more pictures per pixel than with the old tyres
// cross-section from the lower side over the tread to the upper side and round the inside: r, height over the lower side, place in the picture (0 to 1 lower side wall, 1 to 2 tread, 2 to 3 upper side wall, above 3 inside)
function tyreCut([R,w,rb,tw,sh],lod){ const b=w/2,S=R-rb,t=tw*b,c=(.004+.10*sh)*(lod?.35:1),U=lod===0?[[rb,.74,3],[rb+.010,.85,2.93],[rb+.24*S,.955,2.75],[rb+.50*S,1,2.5],[rb+.76*S,.95,2.22],[R-c-.30*sh,(t+(.95*b-t)*.62)/b,2],[R-c,t/b,1.9]]:lod===1?[[rb+.004,.80,3],[rb+.46*S,1,2.5],[R-c-.28*sh,(t+(.95*b-t)*.62)/b,2],[R-c,t/b,1.9]]:[[rb+.004,.84,3],[rb+.46*S,1,2.5],[R-c-.28*sh,(t+(.95*b-t)*.62)/b,2],[R-c,t/b,1.9]],P=(q)=>[q[0],b+b*q[1],q[2]];
  if(lod===3) return [[R-c,-1,1],P(U[2]),P(U[1]),P(U[0]),[rb+.01,b*.6,3.5]]; if(lod===2) return [[R-c,b*.08,1],P(U[3]),P(U[2]),P(U[1]),P(U[0]),[rb+.01,b*.5,3.5]];
  const lo=U.map(q=>[q[0],b-b*q[1],3-q[2]]),hi=U.slice().reverse().map(P),mid=lod?[]:[[R,b,1.5]],inn=lod?[[R-.016,b*1.5,3.5],[R-.016,b*.5,3.75]]:[[rb+.012,b*1.66,3.2],[R-.014,b*1.5,3.6],[R-.014,b*.5,3.7],[rb+.5*S,b*.14,3.8],[rb+.012,b*.34,3.95]]; return [...lo,...mid,...hi,...inn,[lo[0][0],lo[0][1],4]]; }
const TSEG=[32,20,12,8,64],TCUT=[0,1,2,3,0];
export function tyreU(THREE,lod){ const k=2/(1+Math.cos(Math.PI/TSEG[lod])),V=[]; for(const s of TY) tyreCut(s,TCUT[lod]).forEach((p,i)=>V.push(new THREE.Vector4(p[0]*k,p[1],p[2],s[i]||0))); return {value:V}; }      // k: the corners of a ring with few sides stand out a little, so that every level looks equally large
export function tyreGeometry(THREE,lod){ const seg=TSEG[lod],K=TYDEF[lod].TK,P=[],T=[],I=[]; for(let l=lod===3?1:0,b=0;l<2;l++,b+=seg*K){ for(let j=0;j<seg;j++){ const t=j/seg*Math.PI*2; for(let i=0;i<K;i++){ P.push(Math.cos(t),l,-Math.sin(t)); T.push(i); } } for(let j=0;j<seg;j++) for(let i=0;i<K-1;i++){ const a=b+j*K+i,c=b+((j+1)%seg)*K+i; I.push(a,c,c+1,a,c+1,a+1); } }
  const g=new THREE.InstancedBufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(P),3)); g.setAttribute('aT',new THREE.BufferAttribute(new Float32Array(T),1)); g.setIndex(I); return g; }
const fr1=x=>x-Math.floor(x);
function near2(P,n,cell){ const M=new Map(),key=(a,b)=>(Math.floor(a/cell)+4096)*8192+Math.floor(b/cell)+4096; for(let i=0;i<n;i++){ const k=key(P[i*2],P[i*2+1]); let c=M.get(k); if(!c) M.set(k,c=[]); c.push(i); } return (x,y,f)=>{ for(let a=-1;a<2;a++) for(let b=-1;b<2;b++){ const c=M.get(key(x+a*cell,y+b*cell)); if(c) for(const i of c) f(i,Math.hypot(P[i*2]-x,P[i*2+1]-y)); } }; }
// numbers of every stack: place, turn, tilt, and in one number how much room the neighbours leave (rings never cut into each other), where the belt lies and how far away it is
// the pits (the still scene had coarse ones here): 64 kart tyres on their sides between the boards of the lanes, two of them to a number (kind 1), and two wide ones on top of each other round the last posts of the roof (kind 2). Places as in the outlines of the pits (yarddata.js: rail_w, rail_e, big_tyre_roof_w and _e). iB.z: no belt (255), kind where the angle of the belt would be.
// Each entry: the eight numbers, how much farther away it counts for its level (squared), the first level it may take
const PITR=[[-60.891,52.004],[-61.005,54.793],[-61.114,57.303],[-61.221,59.811],[-56.646,52.188],[-56.768,54.971],[-56.873,57.481],[-56.984,59.989]],PITS=[[-61.330,62.200,.6,.006,-.004,.64244],[-57.085,62.390,2.9,-.005,.006,.29847]],PITM={small:[1.15,.9],stack:[.35,.12]};
function pitTyres(phone){ const X=[],z=k=>63+64*k+65536*255; PITR.forEach(([x,y],r)=>{ for(let p=0;p<4;p++){ const i=r*4+p,u=2*p; X.push([[x-.0124*u,.052,-(y+.2786*u),i*2.399%6.283,0,0,z(1),(i*.61803398875+.37)%1*.98+.01],PITM.small[phone?1:0],1]); } }); for(const [x,y,a,u,v,rd] of PITS) X.push([[x,0,-y,a,u,v,z(2),rd],PITM.stack[phone?1:0],0]); return X; }
export function tyreData(pk,phone){ const p=pk.f('ty_pos'),r=pk.f('ty_rot'),n=p.length/2,d=new Float32Array(n*8),rd=i=>((i*.61803398875)%1)*.98+.01,sz=new Float32Array(n); for(let i=0;i<n;i++) sz[i]=Math.max(TY[fr1(rd(i)*37.71+.13)*6|0][0],TY[fr1(rd(i)*37.71+.5442)*6|0][0]);
  const kk=pk.meta.belt_ring,F=fitBelt(pk),b=F.p,m=b.length/3/kk,Q=new Float32Array(m*2),last=new Uint8Array(m); { let r=0; for(const q of F.piece){ r+=q; last[r-1]=1; } } for(let i=0;i<m;i++){ Q[i*2]=b[(i*kk+kk-1)*3]; Q[i*2+1]=b[(i*kk+kk-1)*3+1]; } const oc=l=>{ const o=new Float32Array(n*2); for(let i=0;i<n;i++){ const h=rd(i),a=r[i*3+2],c=Math.cos(a),s=Math.sin(a),u=(fr1(h*13+l*.61)-.5)*.034,v=(fr1(h*91+l*.23)-.5)*.034; o[i*2]=p[i*2]+c*u+s*v; o[i*2+1]=p[i*2+1]+s*u-c*v; } return o; },c0=oc(0),c1=oc(1),nt=near2(p,n,.7),nb=near2(Q,m,.7);
  for(let i=0;i<n;i++){ const x=p[i*2],y=p[i*2+1]; let room=.31; nt(x,y,(j,e)=>{ if(j===i||e>.66) return; for(const c of [c0,c1]) room=Math.min(room,Math.max(.240,(Math.hypot(c[j*2]-c[i*2],c[j*2+1]-c[i*2+1])+.012)*sz[i]/(sz[i]+sz[j]))); }); let bd=9,bx=0,by=0; nb(x,y,(j)=>{ if(last[j]) return; for(let k=1;k<3;k++){ const u=(j*kk+kk-k)*3,v=u+kk*3,dx=b[v]-b[u],dy=b[v+1]-b[u+1],f=Math.max(0,Math.min(1,((x-b[u])*dx+(y-b[u+1])*dy)/(dx*dx+dy*dy+1e-9))),ex=b[u]+dx*f-x,ey=b[u+1]+dy*f-y,e=Math.hypot(ex,ey); if(e<bd){ bd=e; bx=ex; by=ey; } } }); let c=255,a=0; if(bd<.37){ a=Math.round(fr1(Math.atan2(by,bx)/6.283185307)*1024)%1024; c=Math.max(0,Math.min(250,Math.floor((bd-.2)/.0008))); }
    d.set([x,0,-y,r[i*3+2],r[i*3],r[i*3+1],Math.floor((room-.235)/.075*63)+64*a+65536*c,rd(i)],i*8); } const X=pitTyres(phone),m_=n+X.length,D=new Float32Array(m_*8),mul=new Float32Array(m_).fill(1),from=new Uint8Array(m_).fill(1); D.set(d); X.forEach(([q,u,f],i)=>{ D.set(q,(n+i)*8); mul[n+i]=u; from[n+i]=f; }); return {n:m_,data:D,mul,from}; }
// the belt lies flat on every tyre and gives way between two of them: moves the points of p (stride st: x, y, ...) up to 34 mm towards the tyres
export function wave(pk,p,st){ const s=pk.f('ty_pos'),n=s.length/2,nt=near2(s,n,.7); for(let i=0;i<p.length;i+=st){ const x=p[i],y=p[i+1]; let a=-1,b=-1,da=9,db=9; nt(x,y,(j,e)=>{ if(e<da){ b=a; db=da; a=j; da=e; } else if(e<db){ b=j; db=e; } }); if(da>.46||db>.66) continue; let tx=s[b*2]-s[a*2],ty=s[b*2+1]-s[a*2+1]; const L=Math.hypot(tx,ty); if(L<.35||L>.8) continue; tx/=L; ty/=L; const u=(x-s[a*2])*tx+(y-s[a*2+1])*ty,k=.034*Math.max(0,Math.min(1,(u-FLAT)/(L/2-FLAT))); let nx=s[a*2]+tx*u-x,ny=s[a*2+1]+ty*u-y; const l=Math.hypot(nx,ny)||1; p[i]+=nx/l*k; p[i+1]+=ny/l*k; } }
const FLAT=.095;
// new stations for the belt: one on each side of the place where a tyre touches it and one in the middle between two tyres, as many as before (every 20 cm), only where they are needed
export function fitBelt(pk){ if(pk.fit) return pk.fit; const kk=pk.meta.belt_ring,b=pk.f('be_pos'),s=pk.a.be_s,t=pk.f('ty_pos'),nt=near2(t,t.length/2,.7),P=[],U=[],M=[]; let r=0; for(const m of pk.a.be_piece){ const C=new Map(),X=j=>b[(r+j)*kk*3+6],Y=j=>b[(r+j)*kk*3+7],cum=[0]; for(let j=1;j<m;j++) cum.push(cum[j-1]+Math.hypot(X(j)-X(j-1),Y(j)-Y(j-1)));
    for(let j=0;j<m-1;j++){ const dx=X(j+1)-X(j),dy=Y(j+1)-Y(j),l=Math.hypot(dx,dy)||1e-6; nt(X(j),Y(j),(i)=>{ const u=Math.max(0,Math.min(1,((t[i*2]-X(j))*dx+(t[i*2+1]-Y(j))*dy)/l/l)),e=Math.hypot(X(j)+dx*u-t[i*2],Y(j)+dy*u-t[i*2+1]),o=C.get(i); if(e<.37&&(!o||e<o[0])) C.set(i,[e,cum[j]+u*l]); }); }
    const E=cum[m-1],T=[...C.values()].map(q=>q[1]).sort((a,b_)=>a-b_).filter((q,i,A)=>!i||q-A[i-1]>.25),L=[0]; let at=0; const add=q=>{ if(q>L[L.length-1]+.03&&q<E-.03) L.push(q); },fill=(a,c)=>{ const g=c-a,k=Math.max(1,Math.round(g/.22)); for(let i=1;i<k;i++) add(a+g*i/k); };
    T.forEach((q,i)=>{ if(i){ const g=q-T[i-1]; if(g<.85) add(T[i-1]+g/2); else fill(at,q-FLAT); } else fill(0,q-FLAT); add(q-FLAT); add(q+FLAT); at=q+FLAT; }); fill(at,E); L.push(E); let j=0; for(const q of L){ while(j<m-2&&cum[j+1]<q) j++; const f=Math.max(0,Math.min(1,(q-cum[j])/((cum[j+1]-cum[j])||1))),a=(r+j)*kk*3,c=a+kk*3; for(let k=0;k<kk*3;k++) P.push(b[a+k]*(1-f)+b[c+k]*f); U.push(s[r+j]*(1-f)+s[r+j+1]*f); } M.push(L.length); r+=m; } const p=new Float32Array(P),w=kk*3,A=[]; { let a=0; for(const q of M){ A.push([a,a+q-1]); a+=q; } }
    wave(pk,p,3);
    // where two pieces overlap, the one behind lies one thickness further back and its upper edge is cut a little lower, so that no strip looks over the joint
    const at=(j,k)=>[p[(j*kk+k)*3],p[(j*kk+k)*3+1],p[(j*kk+k)*3+2]],on=([a,e],x,y)=>{ let b=null; for(let j=a;j<e;j++){ const A_=at(j,1),B=at(j+1,1),dx=B[0]-A_[0],dy=B[1]-A_[1],u=Math.max(0,Math.min(1,((x-A_[0])*dx+(y-A_[1])*dy)/(dx*dx+dy*dy+1e-9))),X=x-A_[0]-dx*u,Y=y-A_[1]-dy*u,q=Math.hypot(X,Y); if(!b||q<b.q) b={q,X,Y,h:at(j,6)[2]*(1-u)+at(j+1,6)[2]*u}; } return b; };
    for(const I of A) for(const J of A){ if(I===J||J[1]<=J[0]||I[1]<=I[0]) continue; const E=at(I[1],1),C=at(J[0],1); if(Math.hypot(E[0]-C[0],E[1]-C[1])>.24) continue; const B=at(J[0],7); let nx=B[0]-C[0],ny=B[1]-C[1]; const l=Math.hypot(nx,ny)||1; nx/=l; ny/=l; let m=0,hi=9,hj=9; for(const f of [.1,.5,.9]){ const x=C[0]+(E[0]-C[0])*f,y=C[1]+(E[1]-C[1])*f,a=on(I,x,y),b=on(J,x,y); m+=(b.X-a.X)*nx+(b.Y-a.Y)*ny; hi=Math.min(hi,a.h); hj=Math.min(hj,b.h); }
      const back=m>0,F=back?J:I,q=back?C:E,r1=at(back?J[0]+1:I[1]-1,1),T=(back?hj:hi)-.005,st=back?-1:1; let dx=r1[0]-q[0],dy=r1[1]-q[1]; const L=Math.hypot(dx,dy)||1; dx/=L; dy/=L;
      for(let j=back?I[1]:J[0];back?j>=I[0]:j<=J[1];j+=st){ const g=at(j,1),u=(g[0]-q[0])*dx+(g[1]-q[1])*dy; if(u<-.32) break; const o=at(j,6)[2],f=Math.max(0,Math.min(1,(u+.32)/.12)),w=on(F,g[0],g[1]),s=Math.max(0,.010-(w.X*nx+w.Y*ny))*Math.max(0,Math.min(1,(u+.32)/.3)); for(let k=0;k<kk;k++){ const z=(j*kk+k)*3; p[z]+=nx*s; p[z+1]+=ny*s; if(o>T) p[z+2]*=1+(T/o-1)*f; } } }
    return pk.fit={p,s:new Float32Array(U),piece:M}; }
export const FADE=`{ float z_=ign(gl_FragCoord.xy); if(vFd>0.?z_<vFd:z_>=-vFd) discard; }
`;      // two levels of detail share the pixels during a change, by a fine pattern that the smoothing dissolves
export const TYREV=`
#ifdef FADE
#define RD_ (iB.w-2.*floor(iB.w*.5))
flat out float vFd;
#else
#define RD_ iB.w
#endif
uniform vec4 uPr[TK*6];
in vec3 position; in float aT; in vec4 iA,iB; out vec3 vP,vN,vT; out vec4 vA; out vec2 vL; flat out vec3 vR;
${DENT}mat3 rotY(float a){ float c=cos(a),s=sin(a); return mat3(c,0.,-s,0.,1.,0.,s,0.,c); }
void tyre(out vec3 P,out vec3 N){ float rd=RD_,lay=position.y; vec2 h0=fract(rd*vec2(37.71,91.17)+.13),h1=fract(rd*vec2(37.71,91.17)+vec2(.5442,.8621)); int s0=int(h0.x*6.),s1=int(h1.x*6.),s=lay>.5?s1:s0; float f0=(.955+.08*h0.y),f1=(.965+.08*h1.y),fw=lay>.5?f1:f0,w0=uPr[s0*TK+1].w*f0,H=w0+uPr[s1*TK+1].w*f1;
  float room=.235+.075*mod(iB.z,64.)/63.,ba=mod(floor(iB.z/64.),1024.)*.006135923,bc=floor(iB.z/65536.),bd=bc>254.?9.:.2+bc*.0008,kd=bc>254.?mod(floor(iB.z/64.),1024.):0.; bool sm=kd==1.; int i=int(aT+.5),a=i-1,b=i+1;
#ifdef TCLOSED
  if(a<0) a=TK-2; if(b>TK-1) b=1;
#else
  a=max(a,0); b=min(b,TK-1);
#endif
  vec4 p=uPr[s*TK+i],pa=uPr[s*TK+a],pb=uPr[s*TK+b]; vec3 S=vec3(uPr[s*TK].w,uPr[s*TK+1].w,uPr[s*TK+2].w); float ri=S.z,Ro=min(S.x*(.985+.03*fract(rd*53.+lay*.37)),room);
  if(kd>.5){ ri=sm?.066:.2286; Ro=(sm?.1345:.345)*(.985+.03*fract(rd*53.+lay*.37)); H=sm?.135:.673; fw=(sm?.131+.008*fract(rd*29.+lay*.7):.347)/S.y; w0=sm?.003:.329; }      // the pits: a kart tyre with its small hole, a wide one of 18 inches
  float k=(Ro-ri)/(S.x-S.z),r=ri+(p.x-S.z)*k; vec2 tg=vec2((pb.x-pa.x)*k,(max(pb.y,0.)-max(pa.y,0.))*fw),nn=normalize(vec2(tg.y,-tg.x));
  float y=p.y<0.?0.:p.y*fw+(lay>.5?w0-.003:0.),t=atan(-position.z,position.x),sq=fract(rd*17.+lay*.43); r*=1.+(.021*cos(2.*(t-rd*37.)-lay*2.1)+.010*cos(3.*(t-rd*71.)+lay))*(.4+1.5*sq*sq*sq);
  vec3 q=vec3(position.x*r,y,position.z*r); vec2 o=vec2(fract(rd*13.+lay*.61)-.5,fract(rd*91.+lay*.23)-.5)*(sm?.007:.034); q.xz+=o; q.y+=(q.x*(fract(rd*131.+lay*.5)-.5)+q.z*(fract(rd*17.3+lay*.7)-.5))*(sm?.11:lay>.5&&fract(rd*211.)<.16?.18:.070);
  mat3 R=rotY(kd>.5?iA.w+lay*2.3:iA.w); P=R*q; N=R*vec3(position.x*nn.x,nn.y,position.z*nn.x); vT=R*vec3(-position.z,0.,position.x);
  if(bd<1.){ vec2 e=vec2(cos(ba),-sin(ba)); P.xz+=e*clamp(bd-Ro,0.,.030); P.xz-=e*max(0.,dot(P.xz,e)-bd+(p.z>3.05&&p.z<3.99?.019:.004)); }      // it touches the belt and is pressed flat by it
  float pc=p.z,dz=max(0.,H-y),ao; if(pc>2.88||pc<.12){ ao=max(.02,.55*ri*ri/(ri*ri+(dz+.02)*(dz+.02)*2.2)); if(pc>3.05) ao*=.35; } else if(pc>1.95) ao=sm?.85:lay>.5?1.:.20; else if(pc<1.05&&p.y>=0.) ao=lay>.5?.12:.10; else ao=sm?max(.10,.34-dz*1.8):kd>.5?.60-dz*.36:max(.10,.62-dz*1.25);
  vA=vec4(ao,pc,lay,sm?y+.07:y); vL=vec2(position.x,position.z); vR=vec3(rd,fract(rd*vec2(113.7,71.3)+lay*vec2(.3819,.7071)));
#if TK==5
  if(sm) P.xz+=step(P.z,0.)*vec2(-.0124,-.2786);      // far away one ring drawn long stands for the two
#else
  if(sm) P.xz+=lay*vec2(-.0124,-.2786);
#endif
  P.y+=P.x*iB.x+P.z*iB.y; vec3 dn=dent(iA.xyz+vec3(0.,.2,0.),.35); P.y+=dot(P.xz,dn.xz)*.5; P+=iA.xyz+dn; }
`;
export const TYREF=`uniform sampler2D tC2,tTy; in vec3 vP,vN,vT; in vec4 vA; in vec2 vL; flat in vec3 vR;
#ifdef FADE
flat in float vFd;
#endif
void main(){
#ifdef FADE
`+FADE+`#endif
 vec3 Ng=normalize(vN); if(!gl_FrontFacing) Ng=-Ng; float rd=vR.x,up=Ng.y,pc=vA.y,h1=vR.y,h2=vR.z,h3=fract(h1*7.31+h2*3.17),h4=fract(h1*17.9+h2*11.3); vec3 q=vP+rd*3.; float n=n3o(q,7.)*.65+n3o(q,17.)*.35; bool tr=pc>1.&&pc<2.;
#ifdef FINE
 float n2=n3o(q,42.);
#define TPN n3o(q,24.)
#else
 float n2=1.-n;
#define TPN n
#endif
  // rubber: from nearly black to washed out grey, every tyre its own; dust on top, soil at the foot
  vec3 b=mix(vec3(.0125,.0135,.0155),vec3(.0450,.0460,.0485),h3*sqrt(h3)),N=Ng; float dirt=srng(up,.15,.85,0.,1.)*rng(n+(h4-.5)*.4,.42,.80,.01,.17); vec3 c=mix(b,vec3(.100,.099,.094),dirt); c=mix(c,vec3(.080,.084,.088),rng(n2,.52,.7,0.,1.)*.08); float low=srng(vA.w,0.,.13,1.,0.); c=mix(c,vec3(.110,.106,.098),low*rng(n,.3,.7,.03,.22));
#ifdef DETAIL
  if(pc<3.02&&vA.x>.125){ float u=atan(vL.y,vL.x)*.3183099,f=tr?pc-1.:pc<1.?1.-pc:pc-2.,hh=tr?80.:96.,row=tr?80.*floor(h1*8.):640.+96.*floor(h2*4.); vec2 du=vec2(dFdx(u),dFdy(u)),dv=vec2(dFdx(pc),dFdy(pc))*hh/1024.; du-=2.*floor(du*.5+.5); vec2 at=vec2(u,(row+2.+clamp(f,0.,1.)*(hh-4.))/1024.);
#ifdef PLAIN
    float tw=float(textureSize(tTy,0).x); vec3 t=textureLod(tTy,at,.5*log2(max(abs(du.x*dv.y-du.y*dv.x)*tw*tw,1e-6))).rgb;      // phones: one plain read at the mean size of the pixel, no gradients handed over
#else
    vec3 t=textureGrad(tTy,at,vec2(du.x,dv.x),vec2(du.y,dv.y)).rgb;
#endif
   
    float kw=tr?.45+.55*h4:.55+.45*h4; vec2 sl=(t.xy*2.-1.)*kw; vec3 T=normalize(vT-Ng*dot(vT,Ng)),B=-cross(Ng,T); N=normalize(Ng*sqrt(max(.05,1.-dot(sl,sl)))+T*sl.x+B*(pc<1.?-sl.y:sl.y)); c*=mix(1.,t.z*1.25,.4+.6*kw); }
#else
  if(tr){ float r_=floor(h1*8.); c*=mix(1.,r_==5.?.94:r_==6.?.985:.79,.67+.33*h4); }      // the mean tone of that tread, so that nothing changes where the picture ends
#endif
  // a few carry a pale band where they were rubbed, very few rests of red or white paint
  if(h2<.22){ float bn=tr?srng(abs(pc-1.62),.05,.24,1.,0.):srng(abs(pc-2.10),.03,.13,1.,0.); c=mix(c,vec3(.115,.112,.106),bn*rng(n+n2*.3,.55,.85,.12,.70)); }
  if(h4>.972&&pc>1.2&&pc<2.3){ float pt=rng(n*.6+TPN*.4+(n2-.5)*.3,.50,.62,0.,1.); c=mix(c,h3<.5?vec3(.135,.024,.018):vec3(.215,.210,.198),pt*.66); }
  if(pc>3.55&&up>.25) c=mix(c,mix(vec3(.070,.056,.036),vec3(.235,.185,.100),rng(n2,.35,.7,0.,1.)),rng(n,.35,.62,.25,.95));      // dust and dead grass that has blown in
  Surf s=surf0(vP,N); s.Ng=Ng; s.alb=c; s.rough=rng(n,.3,.7,.58,.78)+(tr?.06:0.); s.f0=.0175; float ao=vA.x;
#ifndef DETAIL
  ao*=1.-.80*srng(pc,3.03,3.14,0.,1.);      // here the inside is one straight wall: below the bead it is as dark as the hollow tyre of the near levels, otherwise the hole gets darker while one drives up to it
#endif
  s.vis=ao>.09?sunStill(vP,Ng,.010,ign(gl_FragCoord.xy)*6.283)*smoothstep(.085,.14,ao):0.; s.spao=ao; shade(s,ambient(vP,N,ao*1.3)); oC=outK(ao>.09?sunKart(vP,Ng,.004,0.):1.,1.); }`;

