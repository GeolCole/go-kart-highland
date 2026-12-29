// Track surface, ground, tyre walls, belts, bolts, posts
import {VHEAD,HEAD,LIGHT} from './glsl.js';
import {NS,NZ,DS} from '../guide.js';
const BUMP=`
vec3 bump(vec3 P,vec3 N,float h,float k){ vec3 sx=dFdx(P),sy=dFdy(P); vec3 r1=cross(sy,N),r2=cross(N,sx); float det=dot(sx,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2)*k; return normalize(abs(det)*N-g); }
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
  const CV=(has)=>VHEAD+`in vec3 position; ${has?'in vec4 a0; in vec3 a1;':'in vec2 a0;'} out vec3 vP; out vec4 vA; out vec3 vB; void main(){ vP=position; ${has?'vA=a0; vB=a1;':'vA=vec4(50.,-1000.,a0.x,6.3); vB=vec3(a0.y,3.,2.);'} gl_Position=proj(vP); }`;
  const CONC=`
uniform sampler2D tTone,tFilm,tSkid,tC1,tC1a,tC2,tC3,tC4; uniform vec4 uAct[${NZ}],uSeg[${NS}],uLine,uGd; uniform float uSkidOn;
float hash2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 mul(vec3 a,float b){ return a*b; }
in vec3 vP; in vec4 vA; in vec3 vB;
void main(){
  float ln=vA.x,ls=vA.y,ju=vA.z,jw=vA.w,js=vB.x,jn=vB.y,ed=vB.z; vec3 p=D(vP); vec2 uv=vec2((p.x+60.)/140.,1.-(p.y+92.)/176.);
  float tone=pow(texture(tTone,uv).r*2.,1.25),film=texture(tFilm,uv).r,skid=uSkidOn>.5?texture(tSkid,uv).r:0.;
  float u=ju+jn*.20/jw,cell=floor(u); vec2 cc=vec2(cell,step(.15,jn)); float sl=hash2(cc+7.3); vec2 off=vec2(hash2(cc+1.7),hash2(cc*1.37+9.1));
  vec2 t1=p.xy/13.+off, g1x=dFdx(p.xy)/13.,g1y=dFdy(p.xy)/13.; vec3 c1=textureGrad(tC1,t1,g1x,g1y).rgb; float dark=textureGrad(tC1a,t1,g1x,g1y).r; vec3 c2=texture(tC2,p.xy/2.6).rgb,c3=texture(tC3,p.xy/70.).rgb,c4=texture(tC4,vec2(ln/8.,ls/100.)).rgb;
  float cloud=c1.r,stain=c1.g,mid=c1.b,fine=c2.r,grit=c2.g,dn2=c2.b,big=c3.r,pale=c3.g,st1=c4.r,st2=c4.g,st0=c4.b;
  vec3 c=mix(vec3(.318,.278,.219),vec3(.448,.398,.322),rng(big,.30,.70,0.,1.)); c*=rng(cloud,.30,.70,.84,1.14)*rng(mid,.3,.7,.93,1.06)*tone;
  c=mix(c,vec3(.215,.187,.148),srng(stain,.55,.72,0.,1.)*.34); c=mix(c,vec3(.52,.475,.40),srng(pale,.57,.72,0.,1.)*.30); c*=rng(sl,0.,1.,.915,1.06);
  float fr=abs(fract(u)-.5),d1=(.5-fr)*jw,d2=abs(jn-.15)+step(.55,fract(js/41.))*9.,dj=min(d1,d2); float fw=max(length(fwidth(p.xy))*.5,1e-4); dj+=(dn2-.5)*.010*(1.-smoothstep(.003,.010,fw));
  float j=srng(dj,.0035-min(fw,.003),.0085+fw,1.,0.)*min(1.,.012/(.004+fw)),halo=srng(dj,0.,.11,1.,0.)*rng(mid,.35,.65,.15,.9); c=mix(c,vec3(.185,.165,.135),halo*.34); c=mix(c,vec3(.042,.037,.031),j*.9); c=mix(c,vec3(.072,.063,.052),dark*.66);
  float st=rng(st1,.34,.66,.12,1.10)*rng(st2,.30,.70,.55,1.2)*rng(st0,.35,.65,.75,1.2),rub=min(pow(film,.85)*st,1.); c=mix(c,vec3(.098,.090,.081),rub*.50); c=mix(c,vec3(.036,.035,.034),skid*rng(fine,.3,.7,.30,.76));
  float dust=srng(ed+(cloud-.5)*1.9,-.05,.78,1.,0.)*rng(dn2,.25,.7,.45,.86); c=mix(c,vec3(.395,.318,.222),dust); c=mix(c,vec3(.075,.063,.050),srng(ed+(dn2-.5)*.09,0.,.11,1.,0.)*.62);
  c*=rng(grit,.25,.75,.87,1.13)*rng(fine,.3,.7,.94,1.06);
  c*=vec3(.90,.92,.98); float r=rng(cloud,.30,.70,.47,.62)-rub*.15+dust*.30+j*.3+rng(mid,.3,.7,-.05,.05)+rng(fine,.3,.7,-.05,.05);
  float h=fine*.6+grit*.45+stain*2.2+mid*1.1-j*6.*(1.-smoothstep(.0008,.0026,fw))-dark*2.; vec3 N0=vec3(0.,1.,0.),N=bump(vP,N0,h,.00098);
  Surf s=surf0(vP,N); s.Ng=N0; s.alb=c; s.rough=clamp(r,.2,1.); s.f0=.0336; s.vis=sunGround(vP,N0); vec3 col=shade(s,ambGround(vP,N)); float kK=sunKart(vP,N0,.002,0.),kA=kartAO(vP);
#ifdef LINE
  // ds = metres ahead of the kart. uSeg: offset of the painted line from the driving line, one cubic piece per metre (guide.js), 0 on the driving line. uAct: lift, full throttle, brake on, brake off, as distances ahead (-50 = not there). Against the sun the paint darkens the road (yr = brightness of the road, yp = what is left of it under the paint), otherwise it would drown in the glare
  { float ds=mod(ls-uLine.y,${LAP.toFixed(4)}),gq=clamp(ds*${(1/DS).toFixed(7)}+uGd.x,0.,${(NS-.001).toFixed(3)}); int gi=int(gq); float gt=gq-float(gi); vec4 G=uSeg[gi]; float gs=(G.y+gt*(2.*G.z+3.*gt*G.w))*${(1/DS).toFixed(7)},gn=1./(1.+gs*gs),lo=ln-(G.x+gt*(G.y+gt*(G.z+gt*G.w))),an=abs(lo)*sqrt(gn),aw=max(fwidth(ls)*.75,.012),al_=fwidth(an)*.75,ph=(ls+lo*gs*gn+an*1.15)/1.5,fp=max(fwidth(ph),1e-4);
    if(ds<uLine.w){ const vec3 AMB=vec3(.9301,.3712,0.),RED=vec3(.7157,.0273,.0296),BLU=vec3(.0110,.1274,.5149); float bar=0.,isa=0.,isr=0.; vec3 lc=BLU; vec3 qs=vec3(0.);
    for(int i=0;i<${NZ};i++){ vec4 A=uAct[i]; if(ds>A.x&&ds<A.y) isa=1.; if(ds>A.z&&ds<A.w) isr=1.; vec2 zl=clamp((A.yw-A.xz)*.8,0.,1.); vec3 e=abs(vec3(ds)-A.xyz); qs=max(qs,(1.-smoothstep(vec3(.075-min(aw,.05)),vec3(.105)+aw,e))*zl.xxy); }
    if(isa>0.) lc=AMB; if(isr>0.) lc=RED; lc=mix(lc,AMB,qs.x*(1.-isr)); lc=mix(lc,BLU,qs.y*(1.-isr)); lc=mix(lc,RED,qs.z); bar=max(qs.x,max(qs.y,qs.z));
    float core=1.-smoothstep(.150-al_,.175+al_,an),edge=core*smoothstep(.115-al_,.135+al_,an),ch=fract(ph),chev=clamp(ch/max(.05,fp),0.,1.)*clamp((.41-ch)/max(.05,fp)+.5,0.,1.); chev=mix(chev,.38,smoothstep(.35,.9,fp)); float body=max(edge,core*mix(.42,.88,chev)),a=max(body,bar*srng(abs(ln),3.6,4.2,.85,0.));
    a*=smoothstep(uLine.z,uLine.z+2.2,ds)*(1.-smoothstep(uLine.w*.62,uLine.w,ds))*uLine.x; float yr=lum(col),yp=min(yr,.60+.12*yr),lit=clamp(yp/.42,0.,2.2); col=mix(col*mix(1.,yp/max(yr,1e-4),smoothstep(0.,.30,a)),lc*(.55+.80*lit),a*.86); } }
#endif
  oC=outM(col,kK,kA); }`;
  const cu={tTone:tex('tone',{fmt:'r'}),tFilm:tex('film',{fmt:'r'}),tSkid:tex('skids',{fmt:'r',optional:1}),tC1:tex('cz1',{rep:1}),tC1a:tex('cz1a',{rep:1,fmt:'r'}),tC2:tex('cz2',{rep:1}),tC3:tex('cz3',{rep:1}),tC4:tex('cz4',{rep:1}),uAct:W.uAct,uSeg:W.uSeg,uGd:W.uGd,uLine:W.uLine,uSkidOn:{value:1}};
  const cg={...cu,tKSh:W.U.tKSG};
  { const at=pk.a.co_at,n=at.length/7,a0=new Float32Array(n*4),a1=new Float32Array(n*3); for(let i=0;i<n;i++){ for(let k=0;k<4;k++) a0[i*4+k]=at[i*7+k]; for(let k=0;k<3;k++) a1[i*3+k]=at[i*7+4+k]; } const g=flat2('co'); g.setAttribute('a0',new THREE.BufferAttribute(a0,4)); g.setAttribute('a1',new THREE.BufferAttribute(a1,3)); const m=new THREE.Mesh(g,mat({vs:CV(true),fs:HEAD+GDEF+LIGHT+GROUNDLIGHT+BUMP+CONC,u:cg,def:{LINE:1,KGND:1,GMEAN:'vec4(.36,.325,.265,.55)'}})); m.renderOrder=20; m.name='concrete'; G.add(m); }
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
      fs:HEAD+GDEF+LIGHT+GROUNDLIGHT+BUMP+RELIEF+`uniform sampler2D tG,tK,tGd,tC1,tC2; uniform float uGl; in vec3 vP,vN; void main(){ vec3 p=D(vP); vec2 uv=vec2((p.x+125.)/300.,1.-(p.y+118.)/243.); vec3 a=texture(tG,uv).rgb,k=texture(tK,uv).rgb; a=pow(a,vec3(2.2)); float fw=length(fwidth(p.xy)),stone=k.g,mulch=k.b; vec3 d1=texture(tGd,p.xy*.5).rgb; float n1=texture(tC1,p.xy/13.).r,n2=texture(tC2,p.xy/4.).b,n3_=texture(tC2,p.xy/2.6).r,lawn=smoothstep(-.012-fw*.6,.012+fw*.6,(k.r*255.-128.)/254.+(n3_-.5)*.03);
      vec3 c=a*mix(.72,1.25,n2); vec3 chip=a*mix(vec3(.55,.52,.50),vec3(1.45,1.38,1.28),d1.r); c=mix(c,chip,mulch*.8); c=mix(c,mix(vec3(.13,.125,.118),vec3(.42,.405,.38),d1.g),stone*.75); float gn=n3_; vec3 gc=mix(vec3(.0185,.042,.0105),vec3(.057,.108,.0295),rng(gn,.25,.75,0.,1.)); gc=mix(gc,vec3(.095,.108,.047),rng(n1,.35,.7,0.,.10)); if(uGl>.5){ float g1=texture(tC2,p.xy*.83,-1.).r,g2=texture(tC2,vec2(p.x*7.3+p.y*2.1,p.y*2.9),-1.6).b,g3=texture(tC2,p.xy*vec2(15.,6.5),-1.8).r,g4=texture(tC2,p.xy*.17).g,g5=texture(tC2,p.xy*.043+.3).r; float bl=rng(g2*.42+g3*.58,.34,.66,0.,1.); vec3 lc=mix(vec3(.0400,.0660,.0345),vec3(.0640,.0800,.0430),rng(g4*.6+g5*.4,.44,.60,0.,1.)); c=mix(c,lc*(.60+2.1*bl*bl)*(.74+.46*rng(g1*.5+g4*.5,.38,.62,0.,1.)),lawn); } else c=mix(c,gc,lawn*.62)*mix(1.08,.86,lawn);
      vec3 N0=normalize(vN); float h=n2*.5+n3_*.3; vec3 N=bump(vP,N0,h,.0198*(1.-.6*stone)); if(stone>.05){ vec3 q=reliefN(tGd,p.xy*.5,.5,fw,.020*stone); N=normalize(N+vec3(q.x,0.,q.z)); } if(uGl>.5) N=normalize(mix(N,vec3(0.,1.,0.)+uSunDir*.28,lawn*.85)); Surf s=surf0(vP,N); s.Ng=N0; s.alb=c; s.rough=.92; s.f0=uGl>.5?.02*(1.-lawn):.02; s.vis=sunGround(vP,N0); s.spao=.6; shade(s,ambGround(vP,N)); oC=outK(sunKart(vP,N0,.004,0.),kartAO(vP)); }`,u:{uGl:{get value(){ return W.q.lawn===0?1:0; }},tG:tex('ground',{}),tK:tex('gclass',{}),tGd:au.tGd,tC1:cu.tC1,tC2:cu.tC2,tKSh:W.U.tKSG},def:{KGND:1,GMEAN:'vec4(.10,.10,.06,.92)'}})); m.renderOrder=23; m.name='ground'; G.add(m); }
  // ---------------------------------------------------------------- belts
  { const kk=pk.meta.belt_ring,p=pk.f('be_pos'),n=p.length/3,q=new Float32Array(n*3),uv=new Float32Array(n*2),s=pk.a.be_s; for(let i=0;i<n;i++){ q[i*3]=p[i*3]; q[i*3+1]=p[i*3+2]; q[i*3+2]=-p[i*3+1]; uv[i*2]=s[(i/kk)|0]; uv[i*2+1]=p[i*3+2]; }
    const ix=[]; let r=0; for(const m of pk.a.be_piece){ for(let i=0;i<m-1;i++) for(let k=0;k<kk-1;k++){ const a=(r+i)*kk+k,b=a+kk; ix.push(a,b,b+1,a,b+1,a+1); } for(const e of [0,m-1]) for(let k=0;k<(kk>>1)-1;k++){ const a=(r+e)*kk; ix.push(a+k,a+k+1,a+kk-2-k,a+k,a+kk-2-k,a+kk-1-k); } r+=m; }
    const g=new THREE.BufferGeometry(); g.setAttribute('position',t3(q)); g.setAttribute('uv',new THREE.BufferAttribute(uv,2)); g.setIndex(ix); g.computeVertexNormals();
    // the winding differs from wall to wall: point every normal towards the track side using the front face of each ring
    const m=new THREE.Mesh(g,mat({side:THREE.DoubleSide,vs:VHEAD+DENT+`in vec3 position,normal; in vec2 uv; out vec3 vP,vN; out vec2 vU; void main(){ vP=position; vec3 dn=dent(vP,.5); vP+=dn; vN=normal; if(dot(dn,dn)>1e-8){ vec3 t=normalize(cross(vec3(0.,1.,0.),normal)); vec3 a=dent(position+t*.05,.5),b=dent(position-t*.05,.5); vN=normalize(normal-t*dot(a-b,normal)/.1); } vU=uv; gl_Position=proj(vP); }`,
      fs:HEAD+LIGHT+BUMP+`uniform sampler2D tC1,tC2; in vec3 vP,vN; in vec2 vU; float sn(vec2 u){ return texture(tC2,u).r; } void main(){ float s=vU.x,z=vU.y; vec3 Ng=normalize(vN); if(dot(Ng,cameraPosition-vP)<0.) Ng=-Ng; float streak=.5+(texture(tC1,vec2(s*.0111,z*.32)).r-.5)*.9+(texture(tC1,vec2(s*.031,z*.9)).g-.5)*.6,fine=texture(tC2,vec2(s*.05,z*1.44)).b,n=n3o(vP,3.),n2=n3o(vP,30.),lw=n3o(vec3(s*.22,3.,1.),1.);
      vec3 c=mix(vec3(.0118,.0134,.0165),vec3(.0196,.0221,.0268),n); { vec2 a=vec2(-8.,-54.1),d=vec2(-1.8,-.7),w=vP.xz-a; float t=dot(w,d)/dot(d,d); if(t>-.02&&t<1.02&&length(w-d*t)<.16){ float wear=rng(n3o(vec3(s*1.5,z*3.,2.),1.)+(n3o(vec3(s*6.,z*14.,5.),1.)-.5)*.35,.47,.62,0.,1.)*.85; c=mix(mix(vec3(.24,.020,.014),vec3(.17,.014,.011),n),vec3(.020,.017,.016),wear); } } float band=srng(z,.05,.13,0.,1.)*srng(z,.22,.30,1.,0.),sc=rng(streak,.52,.70,0.,1.)*band*rng(lw,.38,.62,.15,1.); c=mix(c,vec3(.080,.080,.080),sc*.34); c=mix(c,vec3(.19,.188,.182),rng(fine,.62,.74,0.,1.)*band*.50);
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
// ------------------------------------------------------------------ tyre stacks: parametric rings, seven variants in one buffer per level of detail
function rngf(seed){ let s=seed*7919+13; return ()=>{ s=(s*1103515245+12345)&0x7fffffff; return s/0x7fffffff; }; }
export function tyreGeometry(THREE,seg,lod){
  const P=[],N=[],A=[],T=[],I=[],NV=1; const V=lod<2?7:3;      // one mesh; variants come from the instance (ellipse, tilt) in the vertex shader
  let base=0,z=0; for(let lay=0;lay<2;lay++){
    const R=.2865,w=.190,rb=.183,hw=w/2; let pr;
    if(lod===0) pr=[[rb,-.76],[rb+.012,-.90],[rb+.034,-.99],[R-.034,-.98],[R-.015,-.85],[R-.004,-.68],[R,-.45],[R,.45],[R-.004,.68],[R-.015,.85],[R-.034,.98],[R-.055,1.0],[rb+.034,.985],[rb+.012,.90],[rb,.76],[rb+.028,.66],[R-.026,.40],[R-.026,-.40],[rb+.028,-.66]];
    else if(lod===1) pr=[[rb+.004,-.85],[R-.03,-.98],[R-.004,-.68],[R,0.],[R-.004,.68],[R-.018,.90],[R-.040,1.],[rb+.025,.97],[rb,.76],[R-.03,.2],[R-.03,-.4]];
    else if(lod===2) pr=[[R-.012,-.95],[R,0.],[R-.008,.78],[R-.036,1.],[rb+.02,.96],[rb+.002,.7],[rb+.006,-.95]];
    else pr=[[R-.004,-.95],[R-.004,.72],[R-.04,1.],[rb+.01,.92],[rb+.02,-.5]];
    if(lod===3){ if(lay===0){ z+=w*.985; continue; } pr=[[R-.004,-3.],[R-.004,.72],[R-.04,1.],[rb+.01,.92],[rb+.02,-.5]]; }
    const k=pr.length,closed=lod<2; const nn=pr.map((p,i)=>{ const a=pr[closed?(i-1+k)%k:Math.max(i-1,0)],b=pr[closed?(i+1)%k:Math.min(i+1,k-1)]; let tx=b[0]-a[0],tz=(b[1]-a[1])*hw; const l=Math.hypot(tx,tz)||1; return [tz/l,-tx/l]; });
    for(let j=0;j<seg;j++){ const t=j/seg*Math.PI*2,c=Math.cos(t),s=Math.sin(t); for(let i=0;i<k;i++){ const p=pr[i],h=p[1]*hw+hw+z; P.push(p[0]*c,h,-p[0]*s); N.push(nn[i][0]*c,nn[i][1],-nn[i][0]*s);
        // occlusion: open at the top, dark in the hole and low down between the neighbours
        const top=lay===1, out=p[0]>rb+.004||p[1]>.8; let ao; const dz=(2*w*.985)-h; if(i>(lod===0?13:lod===1?7:4)||(!top&&p[0]<rb+.05)) ao=Math.max(.02,.55*(rb*rb)/(rb*rb+Math.pow(dz+.02,2)*2.2))*(p[0]>rb+.02?.35:1.); else if(top&&p[1]>.8) ao=1.; else ao=Math.max(.10,.62-dz*1.25); A.push(ao,p[0],lay,i); } }
    for(let j=0;j<seg;j++) for(let i=0;i<(closed?k:k-1);i++){ const a=base+j*k+i,b=base+((j+1)%seg)*k+i,c=base+((j+1)%seg)*k+(i+1)%k,d=base+j*k+(i+1)%k; I.push(a,b,c,a,c,d); }
    base+=seg*k; z+=w*.985; }
  const g=new THREE.InstancedBufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(P),3)); g.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(N),3)); g.setAttribute('aAO',new THREE.BufferAttribute(new Float32Array(A),4)); g.setIndex(I); return g;
}
export const FADE=`{ float z_=ign(gl_FragCoord.xy); if(vFd>0.?z_<vFd:z_>=-vFd) discard; }
`;      // two levels of detail share the pixels during a change, by a fine pattern that the smoothing dissolves
export const TYREV=`
#ifdef FADE
#define RD_ (iB.w-2.*floor(iB.w*.5))
flat out float vFd;
#else
#define RD_ iB.w
#endif
in vec3 position,normal; in vec4 aAO; in vec4 iA,iB; out vec3 vP,vN,vL; out vec4 vA; out vec2 vR;
${DENT}mat3 rotY(float a){ float c=cos(a),s=sin(a); return mat3(c,0.,-s,0.,1.,0.,s,0.,c); }
void tyre(out vec3 P,out vec3 N){ vec3 q=position; float rd=RD_,t=atan(-q.z,q.x),rr=length(q.xz)/.2865; float e=(.006*cos(2.*(t-rd*37.)-aAO.z*2.1)+.003*cos(3.*(t-rd*71.)+aAO.z))*rr; q.xz*=1.+e/.2865*(.6+.8*fract(rd*17.)); float dw=(fract(rd*53.)-.5)*.02; q.xz*=1.+(fract(rd*29.+aAO.z*.37)-.5)*.05; q.y*=1.+dw; vec2 o=vec2(fract(rd*13.+aAO.z*.61)-.5,fract(rd*91.+aAO.z*.23)-.5)*.045; q.xz+=o; q.y+=q.x*(fract(rd*131.+aAO.z*.5)-.5)*.05+q.z*(fract(rd*17.3+aAO.z*.7)-.5)*.05;
  mat3 R=rotY(iA.w); q.y*=iB.z; P=R*q; N=R*normal; P.y+=P.x*iB.x+P.z*iB.y; vec3 dn=dent(iA.xyz+vec3(0.,.2,0.),.35); P.y+=dot(P.xz,dn.xz)*.5; P+=iA.xyz+dn; }
`;
export const TYREF=`uniform sampler2D tC2; in vec3 vP,vN,vL; in vec4 vA; in vec2 vR;
#ifdef FADE
flat in float vFd;
#endif
void main(){
#ifdef FADE
`+FADE+`#endif
 vec3 Ng=normalize(vN); if(!gl_FrontFacing) Ng=-Ng; float rd=vR.x,up=Ng.y,r=length(vL.xz),an=atan(vL.z,vL.x),lay=vA.z; vec3 q=vP+rd*3.; float n=n3o(q,7.)*.65+n3o(q,17.)*.35,n2=n3o(q,42.);
  vec3 b=mix(vec3(.0122,.0139,.0172),vec3(.0262,.0296,.0360),fract(rd*7.7)); float dirt=srng(up,.15,.85,0.,1.)*rng(n+(fract(rd*3.3)-.5)*.3,.42,.80,.01,.13); vec3 c=mix(b,vec3(.100,.102,.102),dirt); c=mix(c,vec3(.080,.084,.088),rng(n2,.52,.7,0.,1.)*.08); float low=srng(vL.y,0.,.13,1.,0.); c=mix(c,vec3(.110,.106,.098),low*rng(n,.3,.7,.03,.22));
  float tr=rng(r,.279,.284,0.,1.); vec3 N=Ng;
#ifdef DETAIL
  { float fw=length(fwidth(vP)),k=1.-smoothstep(.0013,.0046,fw); if(k>0.){ float zt=fract(vL.y/.187)*.19-.095; float gr=0.; for(int i=0;i<4;i++){ float g=-.036+float(i)*.024+(i>1?0.:0.); gr=max(gr,1.-smoothstep(.003-min(fw,.002),.0055+fw,abs(zt-(-.036+float(i)*.024)))); } float sip=fract(an*11.6+abs(sin(vL.y*55.))*.35),sg=(1.-smoothstep(0.,.12+fw*40.,sip))*saturate(1.6-fw*560.); float h=(-gr*2.-sg)*tr+sin(r*520.)*(1.-tr)*.12+n2*.25; N=bump(vP,Ng,h,.0032*k); c*=1.-.45*gr*tr*k; } }
#endif
  Surf s=surf0(vP,N); s.Ng=Ng; s.alb=c; s.rough=rng(n,.3,.7,.58,.78); s.f0=.0175; float ao=vA.x; s.vis=ao>.09?sunStill(vP,Ng,.010,ign(gl_FragCoord.xy)*6.283):0.; s.spao=ao; shade(s,ambient(vP,N,ao*1.3)); oC=outK(ao>.09?sunKart(vP,Ng,.004,0.):1.,1.); }`;
