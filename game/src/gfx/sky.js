// The living sky: air, clouds, their shadows, and the light they leave for everything else (WEATHER.md, section 4). Owner: SKY
//
//   const sky = makeSky({ THREE, renderer, FT, profile, weather })   weather = the Weather object itself, so that a front can be seen coming (sky.weather can be changed later)
//                                                                      profile: 'phoneLow' | 'phoneMed' | 'phoneHigh' | 'pc'
//   sky.finish(w, camera)       everything at once (start, after a jump in time, tests). w = weather.at(t), see src/weather.js
//   sky.update(dt, w, camera)   once per frame, before anything is drawn: does a small slice of the work, moves the clouds on, keeps the numbers below fresh
//
//   Shaders: put SKYGL behind HEAD and spread sky.U into the uniforms. It gives (three.js axes everywhere, like the rest of the game)
//     vec3  skyColor(vec3 v, float disc)      what one sees in direction v (length 1); disc = 1 with the sun itself, 0 for mirrors and light
//     float cloudShadow(vec3 P)               share of the sun that the clouds let through to P, 0..1 (multiply it into sun visibility)
//     vec3  skyHaze(vec3 c, vec3 P)           replaces haze(c, P): colour c at P seen through the air between
//
//   Numbers (the same objects all the time, new values every frame, all smooth):
//     sky.sunDir  Vector3  towards the light, three.js axes           sky.sunE  Vector3  sun on a white surface facing it, without clouds, like uSunE
//     sky.sh      9 x Vector3, like uSH (the art director's tint is in it already)
//     sky.env, sky.envMip   reflection cube with rough levels, like tEnv / uEnvMip (null until setLand() or finish())
//     sky.tint    vec3     colour of the light (sun + sky on flat ground, largest part = 1): the last pass measures against it how pure a paint is
//     sky.sunHere 0..1     share of the sun at the camera, through the clouds and over the mountains (glare, exposure)         sky.ev   how much brighter the scene is than today's evening, in stops; sky.expo = what to add to the exposure (dusk stays darker than day); sky.toe = how much the eye sees into dark places then (0 by day)
//     sky.airPass = true   the mist is drawn by precip.js (makeAir) and left out here
import {HEAD} from './glsl.js';

// ================================================================ how much of everything. pano = width, height; high = the same for the high clouds; vol = shape volume (across, up); lv = light volume; st = most steps along a ray; per = seconds for one new panorama
export const SKYPROFILES={
  phoneLow: {pano:[1536,384],high:[1024,256],nz:64,vol:[128,20],lv:[64,10],st:72,sh:192,env:64, per:2.6},
  phoneMed: {pano:[2048,512],high:[1536,384],nz:64,vol:[160,24],lv:[80,12],st:96,sh:256,env:128,per:2.2},
  phoneHigh:{pano:[2560,640],high:[1536,384],nz:64,vol:[192,28],lv:[96,14],st:128,sh:256,env:128,per:1.8},
  pc:       {pano:[4096,1024],high:[3072,768],nz:128,vol:[256,32],lv:[128,16],st:160,sh:384,env:256,per:1.2}};
const ALT=.21,RG=6360,RT=6460,DMAX=48,KW=10;                                              // height of the track above the sea, planet, top of the air, how far clouds reach (km), width of the fine middle of the volumes (km)
// air: fitted to the clear evening sky of the film (atm_fit2.py): molecules, aerosol (scattered, swallowed), ozone, per km
const BR=[.00643,.01538,.03714],BM=[.00893,.01013,.01157],BMA=.00113,BO=[.00066,.00190,.00009],HR=8,HM=1.108,E0=[8.647,8.913,8.796];
// a long way through the air in 13 wavelengths (400 to 700 nm: colour weights; thickness straight up of molecules, aerosol, ozone; spectral.py): with one wavelength per colour the low sun would be red instead of golden and the dusk red instead of blue
const WC=[[.0048,-.0035,.023],[.0348,-.0302,.2087],[.031,-.0383,.377],[-.0598,.0311,.2441],[-.1554,.1518,.0566],[-.1925,.2961,-.0145],[-.0168,.3113,-.0325],[.3092,.1931,-.027],[.5224,.0443,-.014],[.4131,-.022,-.0046],[.1666,-.0138,-.0013],[.0354,-.0017,-.0004],[.0037,.0004,-.0001]],
  WA=[[.35074,.01186,.0001],[.27287,.01186,.00049],[.21556,.01174,.00196],[.1726,.01144,.00508],[.13987,.01114,.01001],[.11457,.01084,.01681],[.09475,.01054,.0272],[.07906,.01033,.03541],[.06649,.01012,.041],[.05633,.0099,.03006],[.04804,.00969,.02017],[.04123,.00948,.01301],[.03559,.00944,.00767]],
  COL=[HR*Math.exp(-ALT/HR),HM*Math.exp(-ALT/HM),15];
// the skyline seen from the track, every 3 degrees from north over east: height (degrees), distance (km) (sky/ridge.mjs, from the landscape itself)
const RIH=[4.9,4.5,4,3.3,2.6,2.2,1.7,1.2,1.2,1.2,1.1,.8,.9,1.2,1.6,2,2,2.3,2.7,3.2,3.7,4,4.3,4.5,4.9,5.1,5.3,5.6,5.9,5.9,5.6,5.1,4.6,4.1,3.5,3.3,3.2,3.5,3.7,3.9,4.5,4.9,5,5.1,5.1,5,4.6,4.2,4.1,4,3.6,3.2,2.9,2.6,2.1,1.9,2.4,2.7,2.8,2.7,2.8,3,3.2,3.3,3.5,3.6,3.8,4,4.3,4.6,5.1,5.4,5.5,5.6,5.5,5.7,6.2,6.1,5.6,5.5,5,4.4,4.3,5.1,5.7,6.1,6.1,6,6.6,7.2,7.3,7.4,7.5,8.1,8.6,8.7,7.8,6.5,5.4,5.5,6,6.4,6.5,6.5,6.1,6.2,6.6,6.9,6.9,7.1,7.5,7.5,6.9,6.3,5.9,5.6,5.5,5.3,5.2,5.1],
  RID=[19,21,22,24,26,26,25,8,18,40,43,56,65,27,17,16,15,13,13,13,13,15,14,13,13,13,12,10,11,11,10,15,12,8,11,14,8,4,4,4,4,4,4,7,9,9,9,11,11,11,11,11,11,11,12,21,24,29,27,22,21,18,20,21,22,22,18,16,10,9,9,10,10,10,9,8,8,7,6,11,11,10,12,8,8,8,8,8,8,8,8,7,7,7,7,6,6,7,7,3,3,3,3,4,4,4,4,5,5,8,8,7,8,9,10,14,14,16,17,18];
const v3=a=>`vec3(${a.map(x=>x.toFixed(6)).join(',')})`,f1=x=>{ const s=String(x); return /[.e]/.test(s)?s:s+'.'; };

// ================================================================ shared shader code
const AIR=`
uniform sampler2D tTr,tMs; uniform vec3 uS,uRd; uniform float uMie,uDm;
const float RG=${f1(RG)},RT=${f1(RT)},ALT=${ALT}; const vec3 E0=${v3(E0)};
const vec3 BR=${v3(BR)},BM=${v3(BM)},BO=${v3(BO)}; const float BMA=${BMA},HR=${f1(HR)},HM=${HM};
void med(float h,out vec3 r,out vec3 m,out vec3 e){ float a=exp(-h/HM)*uMie; r=BR*exp(-h/HR); m=BM*a*uRd; e=r+m+BMA*a+BO*max(0.,1.-abs(h-25.)/15.); }
float topOf(float r,float mu){ return -r*mu+sqrt(max(r*r*(mu*mu-1.)+RT*RT,0.)); }
float groundOf(float r,float mu){ float d=r*r*(mu*mu-1.)+RG*RG; return d>=0.&&mu<0.?-r*mu-sqrt(d):-1.; }
vec2 trUV(float r,float mu){ float x=asin(clamp(mu,-1.,1.))/(PI*.5); x=sign(x)*pow(abs(x),1./3.); return vec2((x*.5+.5)*(255./256.)+.5/256.,sqrt(clamp((r-RG)/(RT-RG),0.,1.))*(63./64.)+.5/64.); }
// what is left of the sun at height r when it stands at mu: air, and the edge of the planet
vec3 sunAt(float r,float mu){ float h=-sqrt(max(1.-(RG/r)*(RG/r),0.)); return textureLod(tTr,trUV(r,max(mu-uDm,min(mu,h+.012))),0.).rgb*smoothstep(-.0065,.0065,mu-h); }
vec3 msAt(float r,float mu){ return textureLod(tMs,vec2((mu-uDm*.6)*.5+.5,clamp((r-RG)/(RT-RG),0.,1.))*(31./32.)+.5/32.,0.).rgb; }
float phR(float c){ return 3./(16.*PI)*(1.+c*c); }
float hgd(float c,float g){ return 3./(8.*PI)*(1.-g*g)*(1.+c*c)/((2.+g*g)*pow(1.+g*g-2.*g*c,1.5)); }
float phM(float c){ return mix(hgd(c,.8055),hgd(c,.519),.2467); }
`;
// the clear sky as a small map: across = angle from the sun round the horizon, up = elevation, both finer where it matters
const SKYMAP=`
const float SE0=-3.;
float skEl(float v){ return radians(SE0+(90.-SE0)*v*v); }
vec2 skUV(vec3 d,vec2 s){ float c=dot(d.xy,s)/max(length(d.xy),1e-5),ph=acos(clamp(c,-1.,1.)),e=degrees(asin(clamp(d.z,-1.,1.))); vec2 u=vec2(sqrt(ph/PI),sqrt(max(e-SE0,0.)/(90.-SE0))); return u*(1.-1./vec2(${f1(192)},${f1(144)}))+.5/vec2(${f1(192)},${f1(144)}); }
`;
// panorama of the clouds: across = azimuth, up = elevation with more lines near the horizon
const PANO=`
const float PE0=-1.5,PA=.52;
vec3 panoDir(vec2 u){ float e=radians(PE0+(90.-PE0)*(PA*u.y+(1.-PA)*u.y*u.y)),a=(u.x-.5)*2.*PI; return vec3(sin(a)*cos(e),cos(a)*cos(e),sin(e)); }
vec2 panoUV(vec3 d){ float e=(degrees(asin(clamp(d.z,-1.,1.)))-PE0)/(90.-PE0); return vec2(atan(d.x,d.y)/(2.*PI)+.5,(-PA+sqrt(PA*PA+4.*(1.-PA)*max(e,0.)))/(2.*(1.-PA))); }
`;
const HASH=`
uvec3 pcg3(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 h3(ivec3 c){ return vec3(pcg3(uvec3(c+ivec3(32768))))*(1./4294967296.); }
`;
// where a point lies in the volumes: fine in the middle, coarse far out, so that a cell looks about equally large from the track
const VOLM=`
uniform vec4 uZ;   // lowest, highest height of the volume, base of the clouds, thickness of the layer (km)
const float DM=${f1(DMAX)},KW=${f1(KW)};
vec2 warp(vec2 p){ vec2 a=abs(p); return sign(p)*a*(1.+KW/DM)/(a+KW); }
vec2 unwarp(vec2 s){ vec2 a=abs(s); return sign(s)*a*KW/(1.+KW/DM-a); }
float altOf(vec3 P){ return P.z+dot(P.xy,P.xy)*${(1/(2*RG)).toExponential(6)}; }
vec3 volUV(vec3 P,float al){ return vec3(warp(P.xy)*.5+.5,(al-uZ.x)/(uZ.y-uZ.x)); }
`;
// the weather is not the same everywhere: nine points along the way it comes from, 3.5 km apart. a = heaps, sheets, closed layer (0..1), thickness of the sheet; b = base above that over the track (km), height of the heaps, rain (thickness per km), how far down it reaches
const PROF=`
uniform vec4 uPr[9],uPq[9]; uniform vec2 uUp;
void prof(vec2 p,out vec4 a,out vec4 b){ float x=clamp(dot(p,uUp)/3.5+4.,0.,7.999); int i=int(x),h=max(i-1,0),j=i+1,k=min(i+2,8); float f=x-float(i),g=1.-f; vec4 w=vec4(g*g*g,4.+f*f*(3.*f-6.),4.+g*g*(3.*g-6.),f*f*f)/6.; a=uPr[h]*w.x+uPr[i]*w.y+uPr[j]*w.z+uPr[k]*w.w; b=uPq[h]*w.x+uPq[i]*w.y+uPq[j]*w.z+uPq[k]*w.w; }
`;
// the shape of the clouds with its buds. e.x = distance to the smooth shape (km, negative inside), e.y = how frayed (0 firm heaps .. 1 dissolving), e.z = base of the clouds here above the usual one (km), e.w = 0 heaps .. 1 sheets
const SHAPE=VOLM+`
uniform sampler3D tE,tN; uniform vec3 uW; uniform vec4 uC; // uW = way of the wind (km) and slow rising of the buds; uC = strength of the buds, extinction per km, texel of the noise in km, spare
const mat3 M3=mat3(.36,.48,-.8,-.8,.6,0.,.48,.64,.6);
// a dissolving cloud has no inside any more: the noise decides everywhere what is left of it
float smx(float a,float b,float k){ float h=max(k-abs(a-b),0.); return max(a,b)+h*h/(4.*k); }
vec4 env(vec3 P,float al){ vec4 e=textureLod(tE,volUV(P,al),0.); e.x=smx(e.x,al-uZ.y+.24,.42); e.x=max(e.x,-mix(.6,.02,smoothstep(.40,.92,e.y))); e.y=max(e.y,.42*(1.-e.w)*(1.-smoothstep(0.,.22,al-uZ.z-e.z))); return e; }
// heaps: torn outline, but a flat base with a round rim
float bud0(vec3 P,float al,vec4 e,float px){ vec3 q=vec3(P.xy-uW.xy,al-uW.z); vec4 n=textureLod(tN,q/1.7,log2(max(px/uC.z,1.))); float h=al-uZ.z-e.z,up=smoothstep(-.02,.42,h),a=mix(mix(.66,.22,e.w),1.,up)*uC.x; float s=e.x-a*((n.r-.5)*mix(.34,.5,e.y)+(n.g-.62)*mix(.30,.12,e.y)),f=a*((n.b-.62)*mix(.17,-.20,e.y)+(n.a-.62)*mix(.085,-.20,e.y)); if(f>0.) f*=mix(1.-smoothstep(0.,.075,s),1.,e.y); return smx(s-f,-h-.05-.7*e.w+.07*(n.b-.6)+.05*(n.r-.5),.20); }
float bud1(vec3 P,float al,vec4 e,float px,float s){ vec3 q=M3*vec3(P.xy-uW.xy,al-uW.z); float l=log2(max(px*4.1/uC.z,1.)); vec4 n=textureLod(tN,q/.415,l); float up=smoothstep(-.02,.42,al-uZ.z-e.z),a=mix(mix(.8,.35,e.w),1.,up)*uC.x; float f=a*((n.g-.62)*mix(.075,-.09,e.y)+(n.b-.62)*mix(.042,-.05,e.y)+(n.a-.62)*.022+(n.r-.5)*.24*e.y); if(f>0.) f*=mix(1.-smoothstep(0.,.030,s),1.,e.y); return s-f; }
float rho(float s,float fr){ return uC.y*saturate(-s/mix(.018,.055,fr))*mix(1.,.30,fr); }
// thin tongues beside and below the body are vapour, not cut paper: they thin out over 120 m. Tops stay firm. e = env(), al = height
float rhoS(float s,vec4 e,float al){ return mix(rho(s,e.y),uC.y*saturate(-s*8.)*.45,smoothstep(-.11,.03,e.x)*(1.-.75*smoothstep(.10,.38,al-uZ.z-e.z))*(1.-e.w)); }
`;

// ================================================================ for the game's shaders
export const SKYGL=SKYMAP+PANO+`
uniform sampler2D uSkT,uSkP0,uSkP1,uSkQ0,uSkQ1,uSkS,uSkH; uniform vec4 uSkO,uSkR,uSkM; uniform vec3 uSkD,uSkE,uSkA; uniform vec4 uSkF,uSkB,uSkW; uniform vec2 uSkX; uniform vec3 uSkG;   // clear sky, two panoramas of the clouds, two of the high clouds, shadow, haze; way of the clouds since the panoramas were taken (km), the same for the high ones; share of the second one, height of the clouds (km), haze, height of the high clouds
vec3 skyEye(vec3 c){ return max(mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,uSkX.y),vec3(0.))*uSkX.x; }
vec2 skyPan(vec3 d,vec2 o,float h){ float z=max(d.z,0.),t=min(2.*h/(z+sqrt(z*z+h*dot(d.xy,d.xy)*${(2/RG).toExponential(6)})),${f1(DMAX)}); return panoUV(normalize(vec3(d.xy*t-o,d.z*t))); }
vec4 skyAll(vec3 d){ vec4 k=mix(textureLod(uSkP0,skyPan(d,uSkO.xy,uSkM.y),0.),textureLod(uSkP1,skyPan(d,uSkO.zw,uSkM.y),0.),uSkM.x),h=mix(textureLod(uSkQ0,skyPan(d,uSkR.xy,uSkM.w),0.),textureLod(uSkQ1,skyPan(d,uSkR.zw,uSkM.w),0.),uSkM.x); return vec4(max((textureLod(uSkT,skUV(d,normalize(uSkD.xy)),0.).rgb*h.a+h.rgb)*k.a+k.rgb,vec3(0.)),k.a*h.a); }
// rainbow: 42 degrees round the point opposite the sun, a weaker second one at 51 with its colours the other way round, a little more light inside
vec3 skyBow(vec3 d){ if(uSkB.w<.002) return vec3(0.); float a=degrees(acos(clamp(-dot(d,uSkD),-1.,1.))); if(a>57.||a<22.) return vec3(0.); vec3 p=(a-vec3(42.0,41.3,40.5))/vec3(.62,.55,.60),q=(a-vec3(50.6,51.6,53.0))/vec3(.95,.90,1.1); return (exp(-p*p)+.21*exp(-q*q)+.13*smoothstep(42.,40.,a)*exp((a-41.)/6.))*uSkB.rgb*uSkB.w*mix(1.,.6,clamp(d.z*1.6,0.,1.)); }
vec3 skyColor(vec3 v,float disc){ vec3 d=D(v); vec4 k=skyAll(d); k.rgb+=skyBow(d); if(disc>.5) k.rgb+=uSkE*9.*(1.-smoothstep(.0040,.0054,acos(clamp(dot(d,uSkD),-1.,1.))))*k.a; return disc>.5?skyEye(k.rgb):k.rgb; }
vec3 skyHaze(vec3 c,vec3 P){ vec3 v=D(P-cameraPosition)*.001; float l=length(v),k=v.z*uSkF.y,f=exp(-uSkF.x*(1.-uSkF.w)*l*(abs(k)<.002?1.:(1.-exp(-k))/k)); vec3 T=exp(-vec3(.0100,.0138,.0238)*l*uSkM.z); vec3 H=textureLod(uSkH,vec2(atan(v.x,v.y)/(2.*PI)+.5,.5),0.).rgb; c=c*T+(H*.6*uSkX.x+skyEye(H)*.4)*(1.-T); if(f<.999){ float s=dot(v,uSkD)/max(l,1e-6); c=c*f+(uSkA+uSkE*uSkF.z*(.10+.5*pow(max(s,0.),14.)))*(1.-f)*mix(1.,uSkX.x,smoothstep(.05,.8,l)); } if(uSkB.w>.002) c+=skyBow(v/l)*smoothstep(.15,3.,l)*uSkX.x; return c; }
// the mountains in front of a low sun. uSkW = distance (km), height (km), tangent of the sun's height, 1 = in use
float sunOver(vec3 p){ if(uSkW.w<.5) return 1.; float b=uSkW.x-dot(p.xy,normalize(uSkD.xy)); return mix(1.,smoothstep(-1.,1.,(p.z+b*uSkW.z-uSkW.y)/(max(b,.3)*.0048)),smoothstep(.15,.45,b/uSkW.x)); }
float cloudShadow(vec3 P){ vec3 p=D(P)*.001; float o=sunOver(p)*exp(-.4*uSkG.x*exp(-max(P.y,0.)*uSkG.y)); vec2 g=p.xy-uSkD.xy/max(uSkD.z,.035)*p.z,a=abs(g); float m=max(a.x,a.y); return o*(m<4.8?textureLod(uSkS,vec2((g.x*.1+.5)*.6667,g.y*.1+.5),0.).r:m<39.?textureLod(uSkS,vec2(.6667+(g.x*.0125+.5)*.3333,g.y*.0125+.5),0.).r:1.); }
`;

export function makeSky(o){
  const {THREE,renderer:R}=o; let pn=SKYPROFILES[o.profile]?o.profile:'pc',Q={...SKYPROFILES[pn],...(o.budget||{})};
  const HF=THREE.HalfFloatType,UB=THREE.UnsignedByteType,LIN=THREE.LinearFilter,NEA=THREE.NearestFilter;
  // ---------------------------------------------------------------- small helpers, as in post.js
  const fsq=new THREE.BufferGeometry(); fsq.setAttribute('position',new THREE.BufferAttribute(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3)); const cam=new THREE.Camera(),sc=new THREE.Scene(),quad=new THREE.Mesh(fsq,null); quad.frustumCulled=false; sc.add(quad);
  const VS=HEAD+`in vec3 position; out vec2 vU; void main(){ vU=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;
  const ALL=[],mat=q=>{ const m=new THREE.RawShaderMaterial(q); ALL.push(m); return m; },mk=(fs,u,def)=>mat({glslVersion:THREE.GLSL3,vertexShader:VS,fragmentShader:HEAD+`layout(location=0) out vec4 oC; in vec2 vU;\n`+fs,uniforms:u,defines:def||{},depthTest:false,depthWrite:false});
  const pass=(m,t,l=0,mip=0)=>{ quad.material=m; R.setRenderTarget(t,l,mip); R.render(sc,cam); };
  const rt=(w,h,p={})=>new THREE.WebGLRenderTarget(w,h,{type:HF,format:THREE.RGBAFormat,minFilter:LIN,magFilter:LIN,depthBuffer:false,generateMipmaps:false,...p});
  const rt3=(w,h,d,p={})=>{ const t=new THREE.WebGL3DRenderTarget(w,h,d,{depthBuffer:false,generateMipmaps:false}),x=t.texture; Object.assign(x,{type:HF,format:THREE.RGBAFormat,minFilter:LIN,magFilter:LIN,wrapS:THREE.ClampToEdgeWrapping,wrapT:THREE.ClampToEdgeWrapping,wrapR:THREE.ClampToEdgeWrapping,generateMipmaps:false,...p}); return t; };
  const clamp=(x,a,b)=>x<a?a:x>b?b:x,mix=(a,b,t)=>a+(b-a)*t,sst=(a,b,x)=>{ x=clamp((x-a)/(b-a),0,1); return x*x*(3-2*x); };

  // ---------------------------------------------------------------- uniforms shared by the passes
  const P={tTr:{value:null},tMs:{value:null},uS:{value:new THREE.Vector3(0,.9,.3)},uMie:{value:1},uRd:{value:new THREE.Vector3(1,1,1)},uRe:{value:0},uDm:{value:0},tE:{value:null},tN:{value:null},tL:{value:null},tSk:{value:null},tAp:{value:null},tShc:{value:null},tHz:{value:null},tGs:{value:null},
    uZ:{value:new THREE.Vector4(1.2,3,1.5,1)},uW:{value:new THREE.Vector3()},uC:{value:new THREE.Vector4(1,50,1.7/Q.nz,0)},uLay:{value:0},uT:{value:0},uK:{value:new THREE.Vector4()},uK2:{value:new THREE.Vector4()},uLean:{value:new THREE.Vector2()},uFl:{value:0},uPr:{value:Array.from({length:9},()=>new THREE.Vector4())},uPq:{value:Array.from({length:9},()=>new THREE.Vector4())},uUp:{value:new THREE.Vector2(-.9,-.4)},uGap:{value:new THREE.Vector4(1,0,0,1)},uGd:{value:new THREE.Vector2(1,2)},uFg:{value:new THREE.Vector4()},uGr:{value:new THREE.Vector3()},uPx:{value:.0015},uFr:{value:0},uLy:{value:0},uTr:{value:.55},uDk:{value:0},uHi:{value:new THREE.Vector4()},uKi:{value:new THREE.Vector4()},uAv:{value:new THREE.Vector4()},uHl:{value:0},uAmb:{value:new THREE.Vector3(.3,.35,.4)}};

  // ================================================================ 1. air: what is left of light on its way out; light scattered many times
  const mTr=mk(AIR+`uniform float uRe; void main(){ vec2 u=(vU-.5/vec2(256.,64.))/(1.-1./vec2(256.,64.)); float x=u.x*2.-1.,mu=sin(x*x*x*PI*.5),r=RG+u.y*u.y*(RT-RG)+1e-3; float L=topOf(r,mu); vec3 o=vec3(0.),c=vec3(0.),w=vec3(0.); for(int i=0;i<48;i++){ float a=float(i)/48.,b=float(i+1)/48.,t=L*pow((float(i)+.5)/48.,2.),dt=L*(b*b-a*a),h=max(sqrt(r*r+t*t+2.*r*t*mu)-RG,0.); vec3 q,m,e; med(h,q,m,e); o+=e*dt; c+=vec3(exp(-h/HR),exp(-h/HM)*uMie,max(0.,1.-abs(h-25.)/15.))*dt/${v3(COL)}; } const vec3 WC[13]=vec3[13](${WC.map(v3).join(',')}),WA[13]=vec3[13](${WA.map(v3).join(',')}); for(int k=0;k<13;k++){ vec3 A=WA[k]; A.y*=pow((400.+25.*float(k))/550.,-uRe); w+=WC[k]*exp(-dot(A,c)); } w=max(w,vec3(0.,0.,.07*max(w.y,0.))); oC=vec4(mix(exp(-o),w,smoothstep(3.4,6.,max(c.x,c.z))*mix(.55,1.,smoothstep(11.6,16.,c.z))),1.); }`,{...P});
  const mMs=mk(AIR+`void main(){ vec2 u=(vU-.5/32.)/(1.-1./32.); float mu=u.x*2.-1.,r=RG+u.y*(RT-RG-.02)+.005; vec3 S=vec3(sqrt(max(1.-mu*mu,0.)),0.,mu),L2=vec3(0.),F=vec3(0.);
    for(int k=0;k<64;k++){ float c=1.-2.*(float(k)+.5)/64.,a=2.39996323*float(k),s=sqrt(1.-c*c); vec3 d=vec3(s*cos(a),s*sin(a),c); float g=groundOf(r,c),L=g>0.?g:topOf(r,c); vec3 T=vec3(1.),l=vec3(0.),f=vec3(0.); for(int i=0;i<20;i++){ float t=L*(float(i)+.5)/20.,dt=L/20.; vec3 p=d*t+vec3(0.,0.,r); float q=length(p); vec3 ra,m,e; med(q-RG,ra,m,e); vec3 sc=ra+m,st=exp(-e*dt),sr=sc*sunAt(q,dot(p,S)/q)/(4.*PI); l+=T*(sr-sr*st)/e; f+=T*(sc-sc*st)/e; T*=st; }
      if(g>0.){ vec3 p=d*g+vec3(0.,0.,r); float q=length(p),m=dot(p,S)/q; l+=T*sunAt(q+.01,m)*max(m,0.)*vec3(.22,.20,.17)/PI; } L2+=l/64.; F+=f/64.; } oC=vec4(L2/(1.-F),1.); }`,{...P,uDm:{value:0}});
  // clear sky: 32 steps from the ground to the edge of the air
  const SKF=AIR+SKYMAP+`void main(){ vec2 u=(vU-.5/vec2(192.,144.))/(1.-1./vec2(192.,144.)); float ph=u.x*u.x*PI,el=skEl(u.y),se=uS.z; vec3 S=vec3(0.,sqrt(max(1.-se*se,0.)),se),d=vec3(sin(ph)*cos(el),cos(ph)*cos(el),sin(max(el,-.02))); float r=RG+ALT,L=topOf(r,d.z),g=groundOf(r,d.z); if(g>0.) L=min(L,g); float c=dot(d,S),pr=phR(c),pm=phM(c); vec3 T=vec3(1.),l=vec3(0.);
    for(int i=0;i<32;i++){ float a=float(i)/32.,b=float(i+1)/32.,t=L*pow((float(i)+.5)/32.,2.),dt=L*(b*b-a*a); vec3 p=d*t+vec3(0.,0.,r); float q=length(p),m=dot(p,S)/q; vec3 ra,mi,e; med(max(q-RG,0.),ra,mi,e); vec3 st=exp(-e*dt),sr=sunAt(q,m)*(ra*pr+mi*pm)+msAt(q,m)*(ra+mi); l+=T*(sr-sr*st)/e; T*=st; }
    // the fit leaves the lowest degrees 15 % too dark
    float e=degrees(el); oC=vec4(l*E0*PI*(1.+vec3(.20,.14,.20)*exp(-max(e,0.)/6.))*vec3(.985,1.,1.),1.);
    // last 3 percent towards the film evening (skyfit.py)
    float y=max(sin(el),0.),X=cos(ph)*cos(el); oC.rgb*=exp((vec3(.073,.022,.045)+X*vec3(.013,.009,-.002)+y*vec3(-.233,-.141,-.227)+X*X*vec3(-.012,.025,.044)+X*y*vec3(-.014,-.004,.010)+y*y*vec3(.140,.082,.131)+X*X*X*vec3(-.038,-.004,.022))*smoothstep(-.03,.10,se)); }`,mSk=mk(SKF,{...P});
  // light in the air between the eye and a cloud: 16 distances side by side, 24 angles from the sun, 32 elevations
  const APGL=`const float APN=16.; float apT(float s){ return ${f1(DMAX)}*pow((s+.5)/APN,1.7); }\n`;
  const mAp=mk(AIR+SKYMAP+APGL+`void main(){ vec2 f=floor(gl_FragCoord.xy); float s=floor(f.x/24.),x=(f.x-s*24.)/23.,y=f.y/31.; float ph=x*x*PI,el=skEl(y),se=uS.z; vec3 S=vec3(0.,sqrt(max(1.-se*se,0.)),se),d=vec3(sin(ph)*cos(el),cos(ph)*cos(el),sin(max(el,-.01))); float r=RG+ALT,L=apT(s),c=dot(d,S),pr=phR(c),pm=phM(c); vec3 T=vec3(1.),l=vec3(0.);
    for(int i=0;i<20;i++){ float dt=L/20.,t=(float(i)+.5)*dt; vec3 p=d*t+vec3(0.,0.,r); float q=length(p),m=dot(p,S)/q; vec3 ra,mi,e; med(max(q-RG,0.),ra,mi,e); vec3 st=exp(-e*dt),sr=sunAt(q,m)*(ra*pr+mi*pm)+msAt(q,m)*(ra+mi); l+=T*(sr-sr*st)/e; T*=st; } oC=vec4(l*E0*PI*(1.+.15*exp(-max(degrees(el),0.)/6.)),dot(T,vec3(.3,.5,.2))); }`,{...P});
  // light of the clear sky as 9 numbers, for the clouds themselves
  const SHY=`float shY(int k,vec3 d){ return k==0?.282095:k==1?.488603*d.y:k==2?.488603*d.z:k==3?.488603*d.x:k==4?1.092548*d.x*d.y:k==5?1.092548*d.y*d.z:k==6?.315392*(3.*d.z*d.z-1.):k==7?1.092548*d.x*d.z:.546274*(d.x*d.x-d.y*d.y); } float shA(int k){ return k==0?1.:k<4?.666667:.25; }\n`;
  const mShc=mk(SKYMAP+SHY+`uniform sampler2D tSk; uniform vec3 uS; void main(){ int k=int(gl_FragCoord.x); vec2 s=normalize(uS.xy); vec3 o=vec3(0.); for(int j=0;j<12;j++) for(int i=0;i<24;i++){ float z=(float(j)+.5)/12.,a=(float(i)+.5)/24.*2.*PI,c=sqrt(1.-z*z); vec3 d=vec3(sin(a)*c,cos(a)*c,z); o+=textureLod(tSk,skUV(d,s),0.).rgb*shY(k,d); } oC=vec4(o*2.*PI/288.*shA(k),1.); }`,{...P});

  // ================================================================ 2. noise volume, once: smooth lumps (r) and three sizes of buds (g b a: domes that meet in sharp creases)
  const mNo=mk(HASH+`uniform float uLay;
float gr(ivec3 c,vec3 u,int f){ vec3 g=h3(((c%f)+f)%f+ivec3(f*7))*2.-1.; return dot(normalize(g+1e-4),u); }
float per(vec3 p,int f){ p*=float(f); ivec3 i=ivec3(floor(p)); vec3 u=fract(p),w=u*u*u*(u*(u*6.-15.)+10.); return mix(mix(mix(gr(i,u,f),gr(i+ivec3(1,0,0),u-vec3(1.,0.,0.),f),w.x),mix(gr(i+ivec3(0,1,0),u-vec3(0.,1.,0.),f),gr(i+ivec3(1,1,0),u-vec3(1.,1.,0.),f),w.x),w.y),mix(mix(gr(i+ivec3(0,0,1),u-vec3(0.,0.,1.),f),gr(i+ivec3(1,0,1),u-vec3(1.,0.,1.),f),w.x),mix(gr(i+ivec3(0,1,1),u-vec3(0.,1.,1.),f),gr(i+ivec3(1,1,1),u-vec3(1.,1.,1.),f),w.x),w.y),w.z); }
float dome(vec3 p,int f){ p*=float(f); ivec3 i=ivec3(floor(p)); vec3 u=fract(p); float m=4.; for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ ivec3 q=ivec3(x,y,z); vec3 r=vec3(q)+h3((((i+q)%f)+f)%f+ivec3(f*13))-u; m=min(m,dot(r,r)); } return clamp(1.-m,0.,1.); }
void main(){ vec3 p=vec3(vU,uLay); float a=per(p,4)*.6+per(p,8)*.3+per(p,16)*.16; oC=vec4(clamp(.5+a*.95,0.,1.),dome(p,4),dome(p,8),dome(p,16)); }`,{...P});

  // ================================================================ 3. shape of the clouds: distance to a smooth body, for every cell of a volume round the track
  // uK = heaps, sheets, layer (0..1 each: how much of the sky), towers;  uK2 = thickness of the sheet (km), height of the heaps (km), slow clock, seed
  const mSh=mk(HASH+VOLM+PROF+`uniform sampler3D tN; uniform vec4 uGap; uniform vec2 uGd; uniform float uLay,uFl; uniform vec3 uW; uniform vec4 uK,uK2; uniform vec2 uLean;
float smn(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float vn(vec2 p,int s){ ivec2 i=ivec2(floor(p)); vec2 u=fract(p); u=u*u*(3.-2.*u); return mix(mix(h3(ivec3(i,s)).x,h3(ivec3(i+ivec2(1,0),s)).x,u.x),mix(h3(ivec3(i+ivec2(0,1),s)).x,h3(ivec3(i+ivec2(1,1),s)).x,u.x),u.y); }
float fb(vec2 p,int s){ return vn(p,s)*.55+vn(p*2.03+7.1,s+1)*.29+vn(p*4.1+3.7,s+2)*.16; }
// where heaps gather: groups drawn out along the usual wind (from west-south-west), like streets, the same for big and small ones
float herd(vec2 p){ vec2 q=vec2(dot(p,vec2(.93,.37)),dot(p,vec2(-.37,.93))); return fb(q/vec2(31.,10.5)+vec2(0.,.55*vn(q/14.,77)),51)*.72+vn(q/5.2,63)*.28; }
// gap where the sun looks through: a strip under the sun's rays at the height of the clouds
float gapAt(vec2 p){ float a=dot(p,uGap.xy),c=abs(dot(p,vec2(-uGap.y,uGap.x))),w=uGap.w; return uGap.z*(1.-smoothstep(.5*w,1.3*w,c))*smoothstep(uGd.x-1.4*w,uGd.x-.4*w,a)*(1.-smoothstep(uGd.y+.4*w,uGd.y+1.4*w,a)); }
// heaps: every cell of a grid can carry one. Balls on columns, high in the middle; each ball has its own clock: it swells, stands, frays and sinks
vec2 heaps(vec3 p,float S,int sd,float rmax,float amk,float dm){ vec2 o=vec2(S*.45,0.); vec2 g=p.xy/S; ivec2 i=ivec2(floor(g)); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ ivec2 c=i+ivec2(x,y); vec3 h=h3(ivec3(c,sd)),k=h3(ivec3(c,sd+1)); vec2 q=(vec2(c)+.5+(h.xy-.5)*.72)*S; vec4 pa,pb; prof(q+uW.xy,pa,pb); float di=length(q+uW.xy),am0=pa.x*(1.-gapAt(q+uW.xy)),amt=(am0+.17*smoothstep(7.,17.,di)*smoothstep(.02,.15,am0)*(1.-pa.x))*amk*smoothstep(dm*.8-.1,dm*1.5+.1,di)*(1.-smoothstep(dm>1.?23.:32.,dm>1.?31.:41.,di)),grp=dm>1.?fb((vec2(c)+.5)*S/11.,sd+40):herd((vec2(c)+.5)*S),w=saturate((amt*1.30-h.z*.50-(grp-.47)*2.9)*2.4)*smoothstep(0.,.05,amt); if(w<=0.) continue;
    float s0=w*(dm>1.?mix(.32,1.,k.x*k.x*.7+w*.3):.26+1.02*pow(k.x,3.2)+.16*w),sz=max(s0,dm>1.?.40:.30),of=(sz-s0)*rmax*.50,Rr=rmax*sz,H=pb.y*mix(.55,1.25,k.y)*pow(sz,1.25)*min(rmax/1.25,1.6),tw=uK.w*smoothstep(.55,.9,k.z)*step(1.,rmax),lo=max(uFl,smoothstep(.80,.30,s0))*(1.-tw); H*=(1.+tw*3.2)*mix(1.,.48,lo); Rr*=1.+tw*.25; if(length(p.xy-q)>Rr*2.1+S*.4) continue; vec2 sr=mix(vec2(1.18,.86),vec2(1.95,.72),lo),ax=uUp; { float an=(k.z-.5)*mix(1.5,5.5,lo); ax=vec2(ax.x*cos(an)-ax.y*sin(an),ax.x*sin(an)+ax.y*cos(an)); } float cl=uK2.z*.011+k.y*17.,sm=smoothstep(.66,.30,s0)*(1.-tw); // sm: a small cloud is no small ball but a handful of shreds with gaps between them
    for(int n=0;n<9;n++){ vec3 r=h3(ivec3(c.x*9+n,c.y,sd+2)); float ph=fract(cl*(.7+.6*r.z)+r.x*7.),gw=smoothstep(0.,.35,ph)*(1.-smoothstep(.70,1.,ph)),fr=smoothstep(.55,.95,ph); float f=(float(n)+.3)/9.,m=sqrt(f)*.80,a=float(n)*2.39996+h.x*6.283+(r.y-.5)*mix(.9,2.6,sm); vec2 b=q+(ax*cos(a)*sr.x+vec2(-ax.y,ax.x)*sin(a)*sr.y)*m*Rr*mix(1.,.75+.75*r.x,sm); float br=Rr*mix(.50,.24,m)*mix(.75,1.2,r.y)*(.12+.88*gw)*mix(1.,.80,lo)*mix(1.,mix(.42,1.02,r.z*r.z),sm),top=max(H*(1.-m*m*.9)*mix(.45,1.1,r.z)*(.25+.75*gw)-br,-br*.3);
      vec3 v=vec3(p.xy-b-uLean*max(p.z,0.),p.z-clamp(p.z,-.4,top)); float e=length(v)-br+.20*(1.-gw)*(1.-gw)+of-(.13-.17*smoothstep(-.04,.42,p.z))*(1.-tw)*smoothstep(0.,.3,gw); float mxk=max(br*.35,.02); float dd=smn(o.x,e,mxk); o.y=mix(o.y,max(fr,.85*smoothstep(.55,.20,s0))*(1.-tw),saturate(.5+.5*(o.x-e)/mxk)); o.x=dd; } } return o; }
// scraps: small flat clouds, a few shreds side by side; the buds tear them up
vec2 scraps(vec3 p,float S,int sd){ vec2 o=vec2(S*.45,.8); vec2 g=p.xy/S; ivec2 i=ivec2(floor(g)); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ ivec2 c=i+ivec2(x,y); vec3 h=h3(ivec3(c,sd)),k=h3(ivec3(c,sd+1)); vec2 q=(vec2(c)+.5+(h.xy-.5)*.7)*S; vec4 pa,pb; prof(q+uW.xy,pa,pb); float am0=pa.x*(1.-gapAt(q+uW.xy)),amt=am0+.14*smoothstep(6.,16.,length(q+uW.xy))*smoothstep(.02,.15,am0)*(1.-pa.x),grp=herd((vec2(c)+.5)*S),w=saturate((amt*1.25-h.z*.55-(grp-.50)*2.6)*2.2)*smoothstep(0.,.05,amt); if(w<=0.||length(p.xy-q)>S) continue; float an=k.x*6.283,cl=uK2.z*.014+k.y*17.; vec2 ax=vec2(cos(an),sin(an));
    for(int n=0;n<5;n++){ vec3 r=h3(ivec3(c.x*5+n,c.y,sd+2)); float ph=fract(cl*(.7+.6*r.z)+r.x*7.),gw=smoothstep(0.,.35,ph)*(1.-smoothstep(.65,1.,ph)),br=mix(.13,.36,r.y*r.y)*(.35+.65*gw)*smoothstep(r.x*.9-.25,r.x*.9+.12,w); vec2 b=q+ax*(float(n)-2.)*.30*(.5+.5*w)+(r.xz-.5)*vec2(.42,.42); vec3 v=vec3(p.xy-b,(p.z-br*.34)*1.9); float e=(length(v)-br)*.72+.18*(1.-gw)*(1.-gw),dd=smn(o.x,e,.10); o.y=mix(o.y,mix(.45,1.,r.z)*mix(1.,.8,gw),saturate(.5+.5*(o.x-e)/.10)); o.x=dd; } } return o; }
// sheets: domes that touch each other, holes where the slow noise wants them
float cell2(vec2 p,int s){ ivec2 i=ivec2(floor(p)); vec2 u=fract(p); float m=4.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ ivec2 q=ivec2(x,y); vec2 r=vec2(q)+h3(ivec3(i+q,s)).xy-u; m=min(m,dot(r,r)); } return 1.-m; }
void main(){ vec2 s=vU*2.-1.; vec2 xy=unwarp(s); vec4 pa,pb; prof(xy,pa,pb); float kd=0.; float z=mix(uZ.x,uZ.y,uLay)-uZ.z-pb.x; vec2 p=xy-uW.xy; vec2 o=vec2(.6,0.);
  // the turbulence pulls and bends what would otherwise be balls
  if(pa.x>.001){ vec3 c=vec3(p,z-uW.z),b3=vec3(p,z)+(vec3(textureLod(tN,c/2.9,1.).r,textureLod(tN,c.yzx/2.9+.37,1.).r,textureLod(tN,c.zxy/2.9+.71,1.).r)-.5)*vec3(.46,.46,.24);
    vec2 a=heaps(b3,3.4,11,1.25,1.,0.),b=scraps(b3,2.3,57); o=a.x<b.x?a:b; o.x=smn(a.x,b.x,.08); if(dot(xy,xy)>36.){ a=heaps(vec3(p,z),9.1,211,3.,.95,7.); if(a.x<o.x) o.y=a.y; o.x=smn(o.x,a.x,.15); } }
  if(pa.y>.001){ vec2 w=vec2(vn(p/2.1,71),vn(p/2.1+9.3,72))-.5; vec2 q=vec2(p.x*.86+p.y*.35,-p.x*.30+p.y*.95); float big=fb(p/7.5,80),d1=cell2((q+w*.9)/1.35,83),d2=cell2((q+w*.6)/.62,84); float th=(d1-.62)*.9+(d2-.62)*.35+(big-.5)*2.1+mix(-1.25,1.25,pa.y)-gapAt(xy)*2.2; float T=pa.w; float t=z-th*T*.9,ly=pa.z,bo=-z-mix(.05,.16,ly)*(d1-.6)-mix(.04,.09,ly)*(d2-.6)-ly*.22*(fb(p/3.1+w,90)-.5); float e=max(t*.72,bo); float fr=smoothstep(.25,-.05,th)*.75; kd=saturate(.5+(o.x-e)/.1); o.y=mix(o.y,fr,kd); o.x=smn(o.x,e,.10); }
  // flat bases
  o.x=max(o.x,-z-.012-.7*kd); oC=vec4(o,pb.x,kd); }`,{...P});

  // ================================================================ 4. light volume: how much cloud lies towards the sun (from .45 km on) and straight above
  const LSTEP=`const float LS0=.45;`;
  const mLv=mk(SHAPE+LSTEP+`uniform float uLay; uniform vec3 uS; float oc(vec3 P){ float al=altOf(P); return smoothstep(.15,-.15,env(P,clamp(al,uZ.x,uZ.y)).x); }
float r0(vec3 P){ float al=altOf(P); if(al<uZ.x||al>uZ.y) return 0.; vec4 e=env(P,al); if(e.x>.3) return 0.; return uC.y*.85*saturate(-bud0(P,al,e,.10)/.13+.1)*mix(1.,.4,e.y); }
void main(){ vec3 P=vec3(unwarp(vU*2.-1.),0.); P.z=mix(uZ.x,uZ.y,uLay)-dot(P.xy,P.xy)*${(1/(2*RG)).toExponential(6)}; float t=LS0,a=0.,b=0.; vec3 S=uS; for(int i=0;i<14;i++){ float dt=.16*pow(1.26,float(i)); a+=r0(P+S*(t+dt*.5))*dt; t+=dt; } float h=(uZ.y-P.z)/9.; h=max(h,.01); for(int i=0;i<9;i++) b+=r0(P+vec3(0.,0.,(float(i)+.5)*h))*h; vec3 H=normalize(vec3(uS.xy,max(uS.z,-.2))),Zu=vec3(0.,0.,1.); float u=oc(P-H*.15)*.6+oc(P-H*.34)*.4-oc(P+H*.15)*.6-oc(P+H*.34)*.4,v=oc(P-Zu*.12)*.6+oc(P-Zu*.32)*.4-oc(P+Zu*.12)*.6-oc(P+Zu*.32)*.4; oC=vec4(min(a,60.),min(b,160.),u,v); }`,{...P});

  // ================================================================ 5. the clouds, seen from the track
  // shadow of the clouds on the ground: fine square round the track (left), coarse one for the mountains (right)
  const SHC=`const float SHF=5.,SHG=40.;`,SUNG=`uniform sampler2D tGs;
float sunG(vec3 P){ vec2 g=P.xy-uS.xy/max(uS.z,.035)*P.z,a=abs(g); return max(a.x,a.y)<4.8?textureLod(tGs,vec2((g.x/SHF*.5+.5)*.6667,g.y/SHF*.5+.5),0.).r:textureLod(tGs,vec2(.6667+clamp(g.x/SHG*.5+.5,.004,.996)*.3333,clamp(g.y/SHG*.5+.5,.004,.996)),0.).r; }
`;
  const CLOUD=SHAPE+LSTEP+`uniform sampler3D tL; uniform float uPx;
float hg(float c,float g){ return (1.-g*g)/(4.*PI*pow(1.+g*g-2.*g*c,1.5)); }
`;
  // light in the air on the way to a cloud at distance t (rgb), what is left of the cloud's own light (a); light of the clear sky from direction n
  const AIRTO=`uniform sampler2D tAp;
vec4 airTo(vec3 d,float t){ vec2 s=normalize(uS.xy); vec2 u=skUV(d,s); float x=pow(t/${f1(DMAX)},1./1.7)*APN-.5,a=clamp(floor(x),0.,APN-2.),f=clamp(x-a,0.,1.),ux=clamp(u.x,0.,1.)*23.+.5,uy=(u.y*31.+.5)/32.; vec4 p=textureLod(tAp,vec2((a*24.+ux)/(APN*24.),uy),0.),q=textureLod(tAp,vec2(((a+1.)*24.+ux)/(APN*24.),uy),0.); vec4 r=mix(p,q,f); if(x<0.) r=mix(vec4(0.,0.,0.,1.),p,clamp((x+.5)*2.,0.,1.)); return r; }
`,SHCF=`vec3 shc(vec3 n){ return max(vSH[0]*.282095+.488603*(vSH[1]*n.y+vSH[2]*n.z+vSH[3]*n.x)+1.092548*(vSH[4]*n.x*n.y+vSH[5]*n.y*n.z+vSH[7]*n.x*n.z)+.315392*vSH[6]*(3.*n.z*n.z-1.)+.546274*vSH[8]*(n.x*n.x-n.y*n.y),vec3(0.)); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;
  const VC=HEAD+`in vec3 position; out vec2 vU; uniform sampler2D tShc; flat out vec3 vSH[9]; void main(){ vU=position.xy*.5+.5; for(int i=0;i<9;i++) vSH[i]=texelFetch(tShc,ivec2(i,0),0).rgb; gl_Position=vec4(position.xy,0.,1.); }`;
  const RAIN=`uniform vec3 uAmb; uniform vec4 uFg; // thickness of the mist at the ground (per km), its height (km), sun share, spare
// curtains of rain under the clouds (in low sun the shade below them stays slate grey): drawn down from thick places, slanted by the wind, torn into streaks. rgb = light, a = what is left behind
vec4 rainAt(vec3 d,float te,float c1){ vec4 a,b; float T=1.,Tb=1.; vec3 am=mix(uAmb,dot(uAmb,vec3(.2126,.7152,.0722))*vec3(.84,1.,1.22),.8*smoothstep(.36,.06,uS.z)); vec3 L=vec3(0.); te=min(te,30.); vec3 sun=E0*sunAt(RG+ALT+.4,uS.z)*PI*(hg(c1,.72)*.75+hg(c1,.1)*.25);
  for(int i=0;i<14;i++){ float x=float(i)/14.,y=float(i+1)/14.,t=te*pow((float(i)+.5)/14.,1.6),dt=te*(pow(y,1.6)-pow(x,1.6)); vec3 P=d*t; prof(P.xy,a,b); if(b.z<.002) continue; float zb=uZ.z+b.x+.05-altOf(P); if(zb<0.) continue; vec2 q=P.xy-uW.xy+uUp*zb*.35; float n=textureLod(tN,vec3(q/13.,.21),0.).r*.62+textureLod(tN,vec3(q/3.1,.66),0.).r*.38,s=textureLod(tN,vec3(q/.93,zb*.05),clamp(log2(t*uPx*110.),0.,5.)).r; n=smoothstep(.36,.60,n); float hv=smoothstep(.12,.8,b.z),k=b.z*mix(n*mix(.35,1.65,s),1.,max(smoothstep(2.5,.6,t)*.7*step(2.,b.w),hv*.75))*smoothstep(b.w+.25,b.w-.25,zb)*1.25*mix(smoothstep(5.,24.,textureLod(tL,volUV(vec3(P.xy+uUp*zb*.35,0.),uZ.z+b.x+.10),0.).y),1.,hv); float st=exp(-k*dt*.5); vec3 J=am*mix(.62,.36,saturate(1.-zb/.8))+sun*sunG(P)*.5*exp(-.5*b.z*(.8+t*max(-dot(d.xy,normalize(uS.xy)),0.))); L+=Tb*(1.-st)*J; Tb*=st; T*=st*st; }
  { float g=mix(Tb,T,smoothstep(.34,.08,d.z)); vec3 n=normalize(vec3(d.xy,max(d.z,.12))); L+=(Tb-g)*max(vSH[0]*.282095+.36*(vSH[1]*n.y+vSH[2]*n.z+vSH[3]*n.x),vec3(0.)); T=g; } // high up the clouds behind are soft anyway: only near the horizon sharp and blurred light are told apart
  // mist lies on the ground
  if(uFg.x>.0005){ float m=uFg.x*uFg.y/max(d.z+.006*exp(-max(d.z,0.)*40.),.004)*(1.-exp(-te*max(d.z,.0005)/uFg.y)),st=exp(-m); vec3 J=uAmb*1.05+sun*uFg.z*.9; L=L*st+J*(1.-st); T*=st; } return vec4(L,T); }
`;
  const mCl=mat({glslVersion:THREE.GLSL3,depthTest:false,depthWrite:false,vertexShader:VC,uniforms:{...P},defines:{NST:Q.st},fragmentShader:HEAD+`layout(location=0) out vec4 oC; in vec2 vU; flat in vec3 vSH[9];\n`+AIR+SKYMAP+APGL+PANO+CLOUD+PROF+SHC+SUNG+AIRTO+SHCF+RAIN+`uniform sampler2D tHz; uniform vec3 uGr; uniform float uFr,uLy,uTr,uDk;
vec4 low(vec3 d){ d.z=max(d.z,.02); vec4 oC=vec4(0.,0.,0.,1.); float c2=dot(d.xy,d.xy)*${(1/RG).toExponential(6)};
  float h0=max(uZ.x,.02),h1=uZ.y,t0=2.*h0/(d.z+sqrt(max(d.z*d.z+2.*c2*h0,1e-9))),t1=2.*h1/(d.z+sqrt(max(d.z*d.z+2.*c2*h1,1e-9))); if(d.z<-.02||t0>DM*.98) return oC; t1=min(t1,DM*.98);
  float ct=dot(d,uS),wl=smoothstep(.36,.06,uS.z); vec3 E=E0*sunAt(RG+ALT+uZ.z+.3,uS.z),Eh=E0*sunAt(RG+ALT+uZ.y,uS.z);   // wl = 1 with a low sun
  float p1=mix(hg(ct,.86),hg(ct,-.12),.18),p2=mix(hg(ct,.62),hg(ct,-.1),.25),p3=hg(ct,.30);
  float j=ign(gl_FragCoord.xy+uFr*5.588238),t=t0,T=1.,tw=0.,ts=0.,sp=1.,tp=t0; vec3 L=vec3(0.);
  for(int i=0;i<NST;i++){ if(t>t1||T<.012) break; vec3 P=d*t; float al=altOf(P),px=t*uPx; vec4 e=env(P,al); float mn=max(.020,t*.0034),amp=.33*uC.x; if(e.x>amp*.7){ tp=t; sp=e.x; t+=max(e.x-amp*.6,mn*2.); continue; }
    float s=bud0(P,al,e,px),sb=s,sm=px*1.3*(1.-e.y)*smoothstep(9.,17.,t); if(s<.09) s=bud1(P,al,e,px,s)+sm; if(s>=0.){ tp=t; sp=s; t+=max(s*.85,mn*2.); continue; }
    // the way in: go back to where the surface was crossed, so that neighbouring rays start alike
    if(sp>0.&&t-tp>1e-4){ float a=tp,b=t,sa=sp,sc=s; for(int q=0;q<2;q++){ float m=mix(a,b,clamp(sa/(sa-sc),.08,.92)); P=d*m; al=altOf(P); e=env(P,al); sb=bud0(P,al,e,px); s=bud1(P,al,e,px,sb)+sm; if(s<0.){ b=m; sc=s; } else { a=m; sa=s; } } t=mix(a,b,clamp(sa/(sa-sc),0.,1.))+mn*(.40+.16*j); P=d*t; al=altOf(P); e=env(P,al); sb=bud0(P,al,e,px); s=bud1(P,al,e,px,sb)+sm; sp=-1.; }
    float r=rhoS(s,e,al)*(1.-smoothstep(DM*.72,DM*.97,t)); float ds=mn*mix(1.,1.7,saturate(-s*8.));
    if(r>.05){ // towards the sun: four short steps with buds, the rest from the light volume. od = what the straight ray meets (fine), os = the same smoothed, for light that has bounced often: it flows round small buds
      float od=0.,os=0.,o0=0.,mu=0.; for(int k=0;k<4;k++){ float dl=k==0?.024:k==1?.052:k==2?.114:.26; vec3 q=P+uS*(o0+dl*.5); float a2=altOf(q); vec4 f=env(q,a2); float s2=1.,s3=1.; if(f.x<.35){ s2=s3=bud0(q,a2,f,max(px,dl*.2)); if(k<2) s2=bud1(q,a2,f,max(px,dl*.2),s2); } od+=rhoS(s2,f,a2)*dl; os+=uC.y*saturate(-s3*9.+.12)*dl; if(k==2) mu=((s3-f.x)-(sb-e.x))/(o0+dl*.5); o0+=dl; }
      vec4 lv=textureLod(tL,volUV(P,al),0.); od+=lv.x; os+=lv.x; mu=clamp(lv.z*1.1+mu*.9,-1.,1.); float nz=mix(clamp(lv.w*1.15,-1.,1.),2./(1.+.16*lv.y)-1.,.45);
      float hh=saturate((al-uZ.z)/max(uZ.w,.2)); vec3 Es=mix(E,Eh,hh);
      float dep=max(.20-e.x,0.)*uC.y*mix(1.,.12,e.y),thick=1.-exp(-dep*.30-lv.y*.1),bu=saturate(.45-s*7.);                      // how much cloud there is around: thin veils do not scatter many times. bu = 0 in the creases between the buds
      float wr=pow(saturate((mu+.35)/1.35),1.5); vec3 J=Es*PI*(p1*exp(-od)+.45*p2*exp(-.32*od)+.22*p3*exp(-.11*od));
      J+=(Es*wr*(.40*exp(-.17*os)+.04*exp(-.03*os)*(1.-.95*uLy)*mix(1.,.4,wl))+mix(Es,lum(Es)*vec3(.84,1.,1.20),.9*wl)*.012*(1.-uLy))*thick*mix(.70,1.06,bu);
      // light of the sky and of the ground on this side of the cloud, and what trickles through from above
      vec3 n=normalize(vec3(uS.xy*mu*.6,nz)+vec3(0.,0.,.001)),up=shc(vec3(0.,0.,1.)),side=max(vSH[0]*.282095-.315392*vSH[6],vec3(0.)); float dn=.5-.5*nz,gd=exp(-(al-uZ.z)*2.2)*.6+.25,lo=mix(.55,1.,smoothstep(-.05,.55,al-uZ.z)),ls=saturate(1.-uS.z*3.5);
      vec3 am=mix(mix(shc(n),up*.10,wl*saturate(-nz*1.3))+(mix(side*.16,side*.12+up*.20,wl)+shc(normalize(vec3(uS.xy,.10)))*(.04+.22*wr)*ls)*saturate(.6-nz),uAmb*.10,uLy); am=mix(am,vec3(lum(am)),.30*thick)*lo*mix(.35,1.,thick)*mix(1./(1.+.10*lv.y),1.,.25+.35*(1.-dn)); am+=mix(uGr,lum(uGr)*vec3(.90,1.,1.12),.6*wl)*dn*gd*mix(1.,.45,wl);
      vec3 tr=Es*max(uS.z,.03)+up*1.1; am+=mix(tr,lum(tr)*vec3(.93,1.,1.10),mix(.5,.95,uLy))*uTr*(1.-exp(-.12*lv.y))*pow(1.+.11*lv.y,-1.25);
      J+=am*mix(vec3(1.),vec3(.40,.44,.51),uDk)*mix(.70,1.,bu)*mix(vec3(1.),vec3(.52,.55,.72),wl*(1.-uLy)*smoothstep(-.03,.03,uS.z));
      float st=exp(-r*ds),w=T*(1.-st); L+=J*w; ts+=t*w; tw+=w; T*=st; }
    sp=-1.; tp=t; t+=ds; }
  if(tw<=0.) return oC; ts/=tw; T=T<.02?0.:T; float A=1.-T; vec4 a=airTo(d,ts); vec3 ta=exp(-(BR*min(ts*1.,8./max(d.z,.05))*exp(-d.z*ts*.06)+(BM*uRd+BMA)*uMie*HM*(1.-exp(-max(d.z,.01)*ts/HM))/max(d.z,.01)));
  L=L*ta+mix(a.rgb,(1.-a.a)*uAmb,textureLod(tHz,vU,0.).a)*A; return vec4(L,T); }
void main(){ vec3 d=panoDir(vU); vec4 k=low(d); k.rgb-=textureLod(tHz,vU,0.).rgb*k.a; if(uFg.w>.002||uFg.x>.0005){ float hb=uZ.z+.4; vec4 w=rainAt(d,hb/max(d.z,.004),dot(d,uS)); k=vec4(k.rgb*w.a+w.rgb,k.a*w.a); } oC=k; }`});

  // ================================================================ 5b. everything high up: ice clouds, mackerel sky, lens clouds over the ranges, the arch of the nor'wester. Own panorama, because it moves at another pace
  const mHi=mat({glslVersion:THREE.GLSL3,depthTest:false,depthWrite:false,vertexShader:VC,uniforms:{...P},defines:{NZ:f1(Q.nz)},fragmentShader:HEAD+`layout(location=0) out vec4 oC; in vec2 vU; flat in vec3 vSH[9];\n`+AIR+SKYMAP+APGL+PANO+CLOUD+AIRTO+SHCF+`uniform vec4 uHi,uKi,uAv; uniform vec2 uUp; uniform vec3 uGr; uniform float uHl;
float shell(vec3 d,float h){ return 2.*h/(d.z+sqrt(d.z*d.z+2.*h*dot(d.xy,d.xy)*${(1/RG).toExponential(6)})); }
vec3 sunUp(vec3 d,float t,float h){ return E0*sunAt(RG+ALT+h,uS.z+t*dot(d.xy,normalize(uS.xy))*${(1/RG).toExponential(5)}); }
// colour seen through the air: far beyond the reach of the table it fades into the sky
vec3 thruAir(vec3 d,vec3 L,float t){ float D=min(t,${f1(DMAX)}-1.); vec4 s=airTo(d,D); float far=exp(-max(t-D,0.)*.011); return L*pow(vec3(s.a),vec3(.75,1.,1.5))*far+s.rgb*(2.-far)*.9; }
// ring of 22 degrees and the two bright spots beside the sun, red on the inner side
vec3 ring(vec3 d,float ct){ float a=degrees(acos(clamp(ct,-1.,1.))); if(a<18.||a>44.) return vec3(0.); vec3 q=a-vec3(21.6,22.0,22.4),g=smoothstep(-.42,.42,q)*exp(-max(q,vec3(0.))/2.4); float h=asin(clamp(uS.z,-1.,1.)),top=dot(normalize(d-uS*ct),normalize(vec3(0.,0.,1.)-uS*uS.z)); g*=.42+.75*smoothstep(.80,1.,top);
 float e=degrees(asin(d.z)-h),x=degrees(acos(clamp(dot(normalize(d.xy),normalize(uS.xy)),-1.,1.)))*cos(h); q=x-vec3(21.8,22.25,22.7); vec3 p=smoothstep(-.55,.55,q)*(exp(-max(q,vec3(0.))/1.5)+.22*exp(-max(q,vec3(0.))/6.))*exp(-e*e/.9); return g*3.2+p*14.; }
// ice clouds at 8.5 km: thin threads of falling ice, drawn out by the wind up there, in patches with soft edges
// The veil is a few hundred metres deep: looked through flatly and across the threads they lie on top of each other and melt into bands, along the threads they stay sharp (hiA, hiB = how much is seen at once along and across them)
float hiA,hiB; vec2 hiT(vec2 q,float a,float b,float z){ return textureLod(tN,vec3(q.x/a,q.y/b,z+q.y/(b*5.3)+q.x/(a*7.7)),max(max(hiA-log2(a),hiB-log2(b)),0.)).ra; }
vec4 high(vec3 d){ float c2=dot(d.xy,d.xy)*${(1/RG).toExponential(6)},t=17./(d.z+sqrt(d.z*d.z+17.*c2)); vec2 p=d.xy*t-uHi.yz; float px=t*uPx; const mat2 R=mat2(.83,.56,-.56,.83); vec2 q=R*p,rd=abs(R*normalize(d.xy+1e-5))*(.16/sqrt(d.z*d.z+.0027)); hiA=log2(max(max(px,rd.x)*NZ,1e-3)); hiB=log2(max(max(px,rd.y)*NZ,1e-3));
 float w0=textureLod(tN,vec3(p/88.,.13),0.).r-.5,w1=textureLod(tN,vec3(p/53.,.63),0.).r-.5,w2=textureLod(tN,vec3(p/19.,.33),0.).r-.5; q+=vec2(w1*3.,w0*1.5+w1*.30+w2*.05);
 float n1=hiT(q,60.,9.,.21).x,n2=hiT(q+vec2(3.,0.),27.,3.1,.47).x,n3=hiT(q,11.,1.15,.71).x,n4=hiT(q,4.6,.42,.87).x; float pa=textureLod(tN,vec3(q.x/120.,q.y/70.,.37),0.).r*.65+n1*.35;
 float c=smoothstep(.0,.42,(pa-.5)*1.5+uHi.x*.62-.17),f=(n1-.5)*.30+(n2-.5)*.42+(n3-.5)*.40+(n4-.5)*.26+.5; float od=c*(.08+(.3+.7*c)*2.1*pow(saturate((f-.33-.20*(1.-c))*2.0),1.9))*.42; if(uHl>.01) od=mix(od,od*.5+.06+.11*saturate(n1*.7+n2*.5-.25),uHl); if(od<.002) return vec4(0.,0.,0.,1.);
 float ct=dot(d,uS),ph=mix(hg(ct,.75),hg(ct,.1),.45); vec3 E=E0*sunAt(RG+ALT+8.5,uS.z+t*dot(d.xy,normalize(uS.xy))*${(1/RG).toExponential(5)}); float a=1.-exp(-od*mix(1.,1.7,saturate(1.-d.z*2.5))); vec3 L=E*(PI*ph*.9+.13)+shc(vec3(0.,0.,1.))*.5; float D=min(t,${f1(DMAX)}-1.); vec4 s=airTo(d,D); float far=exp(-max(t-D,0.)*.011); if(uHl>.01) L+=E*ring(d,ct)*uHl*1.0; L=L*pow(vec3(s.a),vec3(.75,1.,1.5))*far+s.rgb*(2.-far)*.9; return vec4(L*a,1.-a); }
// mackerel sky at 5.5 km: rows of small puffs across the wind
float mkT(vec2 p,float px){ const mat2 R=mat2(.94,-.34,.34,.94); vec2 q=R*p; float w0=textureLod(tN,vec3(q/37.,.27),0.).r-.5,w1=textureLod(tN,vec3(q/9.7,.77),0.).r-.5,l=log2(max(px*NZ,1e-3)),m=smoothstep(0.,.5,(textureLod(tN,vec3(p/71.,.59),0.).r-.5)*2.4+(textureLod(tN,vec3(p/22.,.91),0.).r-.5)*1.1+uKi.x*.80-.50); if(m<=0.) return 0.; q+=vec2(w0*2.6+w1*.55,w1*.7);
 vec4 a=textureLod(tN,vec3(q.x/1.9,q.y/2.9,.5+w0*1.7),max(l-.93,0.)),b=textureLod(tN,vec3(q.y/1.45,q.x/1.1,.2+w1*1.3),max(l-.14,0.)); float row=cos(6.28319*(q.x/.95+w1*1.7)),f=(a.g-.60)*1.15+(b.g-.60)*.55+(b.b-.60)*.30+row*.13+(a.r-.5)*.5+.30; return m*1.9*pow(saturate((f-.42*(1.-m))*1.55),1.5); }
vec4 mack(vec3 d){ float t=shell(d,5.5),px=t*uPx; if(t>150.) return vec4(0.,0.,0.,1.); vec2 p=d.xy*t-uHi.yz*.647; float od=mkT(p,px); if(od<.004) return vec4(0.,0.,0.,1.); float o2=mkT(p+uS.xy/(abs(uS.z)+.20)*.10,px*1.4),ct=dot(d,uS),ph=mix(hg(ct,.72),hg(ct,.05),.40),a=1.-exp(-od*mix(1.,1.6,saturate(1.-d.z*2.5))); vec3 E=sunUp(d,t,5.5),L=E*(PI*ph*.40*exp(-.6*od)+.27*exp(-1.9*o2)+.018)+shc(vec3(0.,0.,1.))*mix(.62,.42,saturate(od*.5)); return vec4(thruAir(d,L,t)*a,1.-a); }
// lens clouds: they stand in the waves of the wind over the ranges and do not move. Azimuth (rad), distance, height, size (km)
const vec4 LN[6]=vec4[6](vec4(5.62,24.,4.9,1.),vec4(5.06,29.,5.6,1.25),vec4(.31,31.,5.2,1.1),vec4(4.42,27.,4.6,.8),vec4(3.25,34.,5.4,1.2),vec4(1.45,30.,5.,.9));
vec4 lens(vec3 d){ vec3 C=vec3(0.); float T=1.; vec2 ax=vec2(-uUp.y,uUp.x),ay=uUp; for(int i=0;i<6;i++){ vec4 c=LN[i]; vec3 o=vec3(sin(c.x)*c.y,cos(c.x)*c.y,c.z-c.y*c.y*${(1/(2*RG)).toExponential(5)}); if(dot(normalize(o),d)<.86) continue; float od=0.,tn=c.y,wt=0.; vec3 n=vec3(0.); float S=c.w*mix(.75,1.,uKi.y);
   for(int k=0;k<3;k++){ float f=float(k),s1=S*(1.-.20*f); vec3 R=vec3(7.6*s1,3.3*s1,.42*S*(1.-.12*f)),cc=o+vec3(ay*(.55*f*S)+ax*(sin(f*2.1+c.x)*.9*S),f*.46*S),q=vec3(-dot(cc.xy,ax),-dot(cc.xy,ay),-cc.z)/R,v=vec3(dot(d.xy,ax),dot(d.xy,ay),d.z)/R; float vv=dot(v,v),tm=-dot(q,v)/vv; vec3 m=q+v*tm; float b=dot(m,m); if(b>1.35) continue; float ns=textureLod(tN,vec3(m.x*.55+c.x,m.y*.9+f*.31,m.z*.35+c.z),1.).r-.5; b+=ns*.34+.10; if(b>=1.) continue; float ch=pow(1.-b,1.35),w=ch*(1.1-od*.02); od+=ch*15.*S; vec3 e=q+v*(tm-sqrt((1.-b)/vv)); e/=R; n+=normalize(vec3(ax*e.x+ay*e.y,e.z))*w; wt+=w; tn=min(tn,tm); }
   if(od<=.002) continue; od*=uKi.y; n=normalize(n+vec3(0.,0.,1e-4)); float ct=dot(d,uS),ph=mix(hg(ct,.80),hg(ct,.0),.35),a=1.-exp(-od),li=saturate(dot(n,uS)*.72+.28),up=.5+.5*n.z; vec3 E=sunUp(d,tn,c.z); vec3 L=E*(PI*ph*exp(-od*.55)+.60*a*li*sqrt(li)+.05*a)+shc(n)*.75*a+uGr*(1.-up)*.5+(E*max(uS.z,.03)+shc(vec3(0.,0.,1.)))*.5*pow(1.+.11*od,-1.25)*a; L=thruAir(d,L,tn); C+=T*a*L; T*=1.-a; } return vec4(C,T); }
// the arch: a long smooth bank that begins with a clean edge high over the ranges on the side the wind comes from; under it the sky stays clear
float arT(vec2 p,float px,out float w){ float x=dot(p,uUp),y=dot(p,vec2(-uUp.y,uUp.x)); vec2 g=vec2(y,x)-vec2(dot(uHi.yz,vec2(-uUp.y,uUp.x)),dot(uHi.yz,uUp))*.73; float e0=textureLod(tN,vec3(y/83.,.13,.37),0.).r-.5,e1=textureLod(tN,vec3(y/26.,x/71.,.71),0.).r-.5,l=log2(max(px*NZ,1e-3)); w=26.+e0*11.+e1*3.2-y*y*.0021-x; float m=smoothstep(0.,1.3,w)*(1.-smoothstep(8.,20.,w+e1*9.+e0*6.)); if(m<=0.) return 0.; float f1=textureLod(tN,vec3(g.x/41.,g.y/6.3,.3),max(l-2.6,0.)).r-.5,f2=textureLod(tN,vec3(g.x/15.,g.y/2.1+e1,.62),max(l-1.1,0.)).r-.5,f3=textureLod(tN,vec3(g.x/5.3,g.y/.72,.15),max(l+.5,0.)).r-.5; float q=x/2.1+e1*2.6+f1*.9+y*.012,rp=(.5+.5*cos(6.28319*q))*.62+(.5+.5*cos(6.28319*(q*1.63+f2*.5)))*.38; rp=mix(.55,rp,smoothstep(.30,.60,textureLod(tN,vec3(g.x/33.,g.y/19.,.83),0.).r+.08)*(1.-smoothstep(.5,2.2,px*9.))); return m*(.35+(1.6+2.9*rp)*pow(saturate(.50+f1*1.4+f2*.75+f3*.30),1.7))*mix(1.7,1.,smoothstep(0.,3.5,w)); }
vec4 arch(vec3 d){ float t=shell(d,6.2),px=t*uPx,w,w2; if(t>110.) return vec4(0.,0.,0.,1.); vec2 p=d.xy*t; float od=arT(p,px,w)*uKi.z; if(od<.004) return vec4(0.,0.,0.,1.); float o2=arT(p+uS.xy/(abs(uS.z)+.25)*.45,px*1.5,w2)*uKi.z,ct=dot(d,uS),ph=mix(hg(ct,.74),hg(ct,.05),.40),a=1.-exp(-od*mix(1.,1.5,saturate(1.-d.z*2.5))),re=clamp(od-o2,-1.5,1.5); vec3 E=sunUp(d,t,6.2),up=shc(vec3(0.,0.,1.)); vec3 L=E*(PI*ph*.8*exp(-.45*od)+.26*exp(-.45*o2)*(1.+.35*re)+.05)+(E*max(uS.z,.04)*.9+up)*.62*pow(1.+.13*od,-1.25)*(1.+.12*re); return vec4(thruAir(d,L,t)*a,1.-a); }
// one thunder cloud far away: turrets on a common foot, above them the anvil, drawn out by the wind up there. uAv = place (km), strength 0..1, light inside
const vec4 TU[7]=vec4[7](vec4(0.,0.,1.,2.7),vec4(2.3,1.4,.84,2.2),vec4(-2.,1.6,.74,2.1),vec4(1.,-2.4,.66,2.2),vec4(-3.4,-1.2,.52,1.9),vec4(4.6,-1.1,.46,1.8),vec4(-5.9,.8,.36,1.6));
vec2 tw0(vec3 p,float g){ float H=mix(4.6,10.2,smoothstep(0.,.75,g)),lx=p.x; p.x-=max(p.z,0.)*max(p.z,0.)*.020; float d=1e3; for(int i=0;i<7;i++){ vec4 t=TU[i]; float r=t.w*mix(1.08,.82,saturate(p.z/H)); vec3 v=vec3(p.xy-t.xy,p.z-clamp(p.z,-2.,max(H*t.z-t.w,.2))); float e=length(v)-r,h=max(.45-abs(d-e),0.)/.45; d=min(d,e)-h*h*.11; }
 float s=smoothstep(.30,1.,g); if(s<=0.) return vec2(d,0.); vec2 q=vec2(lx-H*H*.020-6.5*s,p.y)/vec2(mix(4.,15.,s),mix(3.5,9.,s)); float e=length(q),za=H-.55+.35*e,th=mix(1.25,.22,smoothstep(.10,1.,e)),b=max(abs(p.z-za)-th,(e-1.)*5.),h=max(1.8-abs(d-b),0.)/1.8,f=smoothstep(.10,.60,e)*smoothstep(.8,-.8,b-d); return vec2(min(d,b)-h*h*.45,f); }
float twd(vec3 p,vec2 d0,float px,bool fine){ vec4 n=textureLod(tN,p/7.6,max(log2(px*NZ/7.6),0.)); float a=(n.g-.60)*1.55+(n.b-.60)*.95+(n.a-.60)*.50; if(d0.y>0.){ float f=textureLod(tN,vec3(p.x/37.,p.y/6.5,p.z/5.),0.).r-.5; a=mix(a,f*1.5+(n.r-.5)*.9+(n.b-.60)*.18,d0.y); } float s=d0.x-a; if(fine&&s<.5&&s>-.8){ n=textureLod(tN,p.yzx/1.75,max(log2(px*NZ/1.75),0.)); s-=((n.g-.60)*.42+(n.b-.60)*.24+(n.a-.60)*.12)*(1.-.8*d0.y); } return s; }
vec4 tower(vec3 d){ float D0=length(uAv.xy),g=uAv.z; vec2 o=uAv.xy,w=normalize(o); w=vec2(-w.y,w.x)*(dot(vec2(-w.y,w.x),uUp)>0.?-1.:1.)+w*.35; w=normalize(w); vec2 wp=vec2(-w.y,w.x); float c=dot(d.xy,o)/max(D0*length(d.xy),1e-4); if(c<.55||d.z>13./max(D0-14.,6.)) return vec4(0.,0.,0.,1.); vec3 Sl=vec3(dot(uS.xy,w),dot(uS.xy,wp),uS.z); float ct=dot(d,uS),p1=mix(hg(ct,.86),hg(ct,-.12),.18),p2=mix(hg(ct,.62),hg(ct,-.1),.25),p3=hg(ct,.30),t=max(D0-24.,3.),tm=D0+20.,T=1.,tw=0.,ts=0.,j=ign(gl_FragCoord.xy); vec3 L=vec3(0.),upL=shc(vec3(0.,0.,1.));
 for(int i=0;i<72;i++){ if(t>tm||T<.015) break; vec3 P=d*t; float al=altOf(P); vec3 p=vec3(dot(P.xy-o,w),dot(P.xy-o,wp),al-uZ.z); vec2 d0=tw0(p,g); if(d0.x>1.7){ t+=d0.x-1.2; continue; } float px=t*uPx,s=max(twd(p,d0,px,true),-p.z); if(s>0.){ t+=max(s*.7,.05+px*.7)*(.85+.3*j); continue; }
  float rh=mix(7.,1.7,d0.y)*saturate(-s/mix(.12,.55,d0.y)),ds=mix(.10+px,.30,d0.y)*mix(1.,2.2,saturate(-s*1.2)),od=0.,o0=0.,mu=0.; for(int k=0;k<4;k++){ float dl=k==0?.22:k==1?.55:k==2?1.3:3.2; vec3 q=p+Sl*(o0+dl*.5); vec2 e0=tw0(q,g); float e=k<2?twd(q,e0,.12,false):e0.x-.15; od+=mix(6.,1.5,e0.y)*saturate(-e/.3)*dl; if(k==1) mu=clamp((e-s)/(o0+dl*.5),-1.,1.); o0+=dl; }
  float nz=clamp((tw0(p+vec3(0.,0.,.7),g).x-d0.x)/.7,-1.,1.),hh=saturate(p.z/10.),wr=pow(saturate((mu+.30)/1.30),2.1),cr=saturate(.16-s*3.); vec3 E=E0*sunAt(RG+ALT+al,uS.z+t*dot(d.xy,normalize(uS.xy))*${(1/RG).toExponential(5)}); vec3 J=E*PI*(p1*exp(-od)+.45*p2*exp(-.32*od)+.22*p3*exp(-.11*od))+E*wr*(.34*exp(-.20*od)+.02*exp(-.03*od))*mix(.20,1.12,cr)+E*.008; J*=.55;
  J+=(shc(normalize(vec3(uS.xy*mu*.5,nz+.05)))*.55+upL*.20)*mix(.45,1.,hh)*mix(.30,1.,cr)+uGr*saturate(.5-nz*.5)*(1.-hh)*.5+vec3(.75,.82,1.)*uAv.w*exp(-max(-s,0.)*.4)*exp(-dot(p.xy,p.xy)*.05); float st=exp(-rh*ds),q=T*(1.-st); L+=J*q; ts+=t*q; tw+=q; T*=st; t+=ds; }
 if(tw<=0.) return vec4(0.,0.,0.,1.); T=T<.02?0.:T; return vec4(thruAir(d,L/tw,ts/tw)*(1.-T),T); }
void main(){ vec3 d=panoDir(vU); vec4 k=vec4(0.,0.,0.,1.),h; if(d.z>.012){ if(uKi.y>.01){ k=lens(d); } if(uKi.x>.01){ h=mack(d); k=vec4(k.rgb+k.a*h.rgb,k.a*h.a); } if(uKi.z>.01){ h=arch(d); k=vec4(k.rgb+k.a*h.rgb,k.a*h.a); } if(uAv.z>.01&&k.a>.01){ h=tower(d); k=vec4(k.rgb+k.a*h.rgb,k.a*h.a); } if(k.a>.01&&(uHi.x>0.||uHl>.01)){ h=high(d); k=vec4(k.rgb+k.a*h.rgb,k.a*h.a); } } oC=k; }`});

  // ================================================================ 6. shadow of the clouds on the ground: fine square round the track (left), coarse one for the mountains (right)
  const mGs=mk(SHAPE+SHC+`uniform vec3 uS; void main(){ bool f=vU.x<.6667; vec2 u=f?vec2(vU.x*1.5,vU.y):vec2(vU.x*3.-2.,vU.y); vec2 g=(u*2.-1.)*(f?SHF:SHG); vec3 S=normalize(vec3(uS.xy,max(uS.z,.035))); float t=uZ.x/S.z,t1=min(uZ.y/S.z,t+60.),od=0.; float mn=(t1-t)/48.; for(int i=0;i<64;i++){ if(t>t1||od>8.) break; vec3 P=vec3(g,0.)+S*t; if(max(abs(P.x),abs(P.y))>DM*.95) break; vec4 e=env(P,P.z); float dt=max(e.x-.3*uC.x,mn); if(e.x<.3*uC.x+.02){ float s=bud0(P,P.z,e,f?.02:.2); dt=mn; od+=rho(s,e.y)*dt; } t+=dt; } oC=vec4(vec3(exp(-od*.55)),1.); }`,{...P});
  // the sun is a disc half a degree wide: from a cloud 15 km away the edge of its shadow is soft over 150 m across and more than a kilometre along the sun's direction, otherwise the light would switch on and off when the sun is low. uPe = half length (km) along and across, direction of the sun
  const mGp=mk(SHC+`uniform sampler2D tG; uniform vec4 uPe; float at(vec2 g){ return max(abs(g.x),abs(g.y))<SHF*.985?textureLod(tG,vec2((g.x/SHF*.5+.5)*.6667,g.y/SHF*.5+.5),0.).r:textureLod(tG,vec2(.6667+clamp(g.x/SHG*.5+.5,.006,.994)*.3333,clamp(g.y/SHG*.5+.5,.003,.997)),0.).r; }
void main(){ bool f=vU.x<.6667; if(max(uPe.x,uPe.y)<(f?.012:.15)){ oC=vec4(textureLod(tG,vU,0.).r); return; } vec2 g=((f?vec2(vU.x*1.5,vU.y):vec2(vU.x*3.-2.,vU.y))*2.-1.)*(f?SHF:SHG),e=uPe.zw; float o=0.; for(int i=0;i<24;i++){ float r=sqrt((float(i)+.5)/24.),a=float(i)*2.39996323; vec2 q=g+e*(r*cos(a)*uPe.x)+vec2(-e.y,e.x)*(r*sin(a)*uPe.y); o+=f&&max(abs(q.x),abs(q.y))<SHF*.985?textureLod(tG,vec2((q.x/SHF*.5+.5)*.6667,q.y/SHF*.5+.5),0.).r:at(q); } oC=vec4(vec3(o/24.),1.); }`,{tG:{value:null},uPe:{value:new THREE.Vector4(0,0,1,0)}});

  // ================================================================ 6b. air in the shadow of the clouds: how much of the light in the air below them is missing (rgb), and which share (a). Gaps in the clouds leave shafts of light
  const mHz=mk(AIR+SKYMAP+APGL+PANO+VOLM+SHC+SUNG+AIRTO+`uniform vec3 uAmb;
void main(){ vec3 d=panoDir(vU); d.z=max(d.z,.0005); float hb=uZ.z+.1,tm=min(45.,hb/max(d.z,.001)),s=0.,w=0.; for(int i=0;i<40;i++){ float a=float(i)/40.,b=float(i+1)/40.,t=tm*pow((float(i)+.5)/40.,1.4),dt=tm*(pow(b,1.4)-pow(a,1.4)); vec3 P=d*t; float k=dt*exp(-P.z/1.6)*exp(-.022*t); s+=(1.-sunG(P))*k; w+=k; } s/=w; vec4 a=airTo(d,tm); oC=vec4((a.rgb-(1.-a.a)*uAmb)*s,s); }`,{...P});

  // ================================================================ 7. what is shown: the last two panoramas, each moved on with the wind, one fading into the other. Clear sky, shadows and haze follow the sun in every frame
  const NOW={uS:{value:new THREE.Vector3(0,.9,.3)}},U={uSkT:{value:null},uSkP0:{value:null},uSkP1:{value:null},uSkQ0:{value:null},uSkQ1:{value:null},uSkS:{value:null},uSkH:{value:null},uSkO:{value:new THREE.Vector4()},uSkR:{value:new THREE.Vector4()},uSkM:{value:new THREE.Vector4(1,1.5,1,8.5)},uSkD:{value:new THREE.Vector3(0,1,0)},uSkE:{value:new THREE.Vector3()},uSkA:P.uAmb,uSkF:{value:new THREE.Vector4(0,2,0,0)},uSkB:{value:new THREE.Vector4()},uSkW:{value:new THREE.Vector4(8,1,1,0)},uSkG:{value:new THREE.Vector3(0,.01,0)},uSkX:{value:new THREE.Vector2(1,1)}};
  const mSkN=mk(SKF,{...P,uS:NOW.uS});
  // shadows of the two states in one texture, moved with the clouds and with the sun: one read per pixel in the game
  const mSd=mk(SHC+`uniform sampler2D tG0,tG1; uniform vec4 uOf; uniform float uB; float rd(sampler2D t,vec2 g,bool f){ return f?textureLod(t,vec2((clamp(g.x/SHF*.5+.5,.003,.997))*.6667,clamp(g.y/SHF*.5+.5,.003,.997)),0.).r:textureLod(t,vec2(.6667+clamp(g.x/SHG*.5+.5,.004,.996)*.3333,clamp(g.y/SHG*.5+.5,.004,.996)),0.).r; }
void main(){ bool f=vU.x<.6667; vec2 g=((f?vec2(vU.x*1.5,vU.y):vec2(vU.x*3.-2.,vU.y))*2.-1.)*(f?SHF:SHG); oC=vec4(mix(rd(tG0,g+uOf.xy,f),rd(tG1,g+uOf.zw,f),uB)); }`,{tG0:{value:null},tG1:{value:null},uOf:{value:new THREE.Vector4()},uB:{value:1}});
  // haze round the horizon: colour of 45 km of air at this moment, per unit of what it hides (then c*T+h*(1-T) is right at every distance), grey where clouds keep the sun away
  const mHa=mk(AIR+PANO+`uniform sampler2D tH0,tH1; uniform vec3 uAmb; uniform float uB; void main(){ float A=(vU.x-.5)*2.*PI; vec3 d=normalize(vec3(sin(A),cos(A),.017)); float r=RG+ALT,L=45.,c=dot(d,uS),pr=phR(c),pm=phM(c); vec3 T=vec3(1.),l=vec3(0.); for(int i=0;i<20;i++){ float dt=L/20.,t=(float(i)+.5)*dt; vec3 p=d*t+vec3(0.,0.,r); float q=length(p),m=dot(p,uS)/q; vec3 ra,mi,e; med(max(q-RG,0.),ra,mi,e); vec3 st=exp(-e*dt),sr=sunAt(q,m)*(ra*pr+mi*pm)+msAt(q,m)*(ra+mi); l+=T*(sr-sr*st)/e; T*=st; }
 vec2 q=panoUV(d); float s=mix(textureLod(tH0,q,0.).a,textureLod(tH1,q,0.).a,uB); float th=degrees(acos(clamp(dot(normalize(d.xy),normalize(uS.xy)),-1.,1.)))/48.; l*=vec3(.94,.82,.86)*mix(vec3(1.),vec3(.69,.94,1.12),exp(-th*th)*smoothstep(.035,.15,uS.z)); /* agrees with the haze of the film evening */ oC=vec4(mix(l*E0*PI*1.15/(1.-exp(-vec3(.0100,.0138,.0238)*45.*max(uMie,.4))),uAmb,s),s); }`,{...P,uS:NOW.uS,tH0:{value:null},tH1:{value:null},uB:{value:1}});
  // the whole sky as a small picture, and from it the numbers for the processor (light as 9 values, sun at the camera; written as bytes, that can be read back everywhere)
  const mMi=mk(`uniform vec3 cameraPosition;\n`+SKYGL+`void main(){ vec3 o=vec3(0.); float a=0.; for(int j=0;j<4;j++) for(int i=0;i<8;i++){ vec2 u=(floor(gl_FragCoord.xy)+(vec2(i,j)+.5)/vec2(8.,4.))/vec2(64.,24.); float z=u.y*u.y,c=sqrt(1.-z*z),A=(u.x-.5)*2.*PI; vec4 k=skyAll(vec3(sin(A)*c,cos(A)*c,z)); o+=k.rgb; a+=k.a; } oC=vec4(o/32.,a/32.); }`,U);
  const NNUM=24,mNu=mk(SHY+`uniform sampler2D tMi,tGs; uniform vec2 uCam; void main(){ int x=int(gl_FragCoord.x),k=x/2; vec3 o=vec3(0.); if(k<9){ float w=0.; for(int j=0;j<24;j++){ float v=(float(j)+.5)/24.,z=v*v,dz=v*2.,c=sqrt(1.-z*z); for(int i=0;i<64;i++){ float A=((float(i)+.5)/64.-.5)*2.*PI; o+=texelFetch(tMi,ivec2(i,j),0).rgb*shY(k,vec3(sin(A)*c,cos(A)*c,z))*dz; w+=dz; } } o*=2.*PI/w*shA(k); } else if(k==9){ float f=0.; for(int j=0;j<5;j++) for(int i=0;i<5;i++) f+=textureLod(tGs,vec2((.5+uCam.x*.1+(float(i)-2.)*.0025)*.6667,.5+uCam.y*.1+(float(j)-2.)*.0025),0.).r; o=vec3(f/25.); float m=0.; for(int j=0;j<16;j++) for(int i=0;i<16;i++) m+=textureLod(tGs,vec2((float(i)+.5)/16.*.6667,(float(j)+.5)/16.),0.).r; o.g=m/256.; float a=0.; for(int i=0;i<64;i++) for(int j=0;j<24;j++) a+=texelFetch(tMi,ivec2(i,j),0).a*(float(j)+.5); o.b=a/(64.*288.); }
    vec3 e=sign(o)*log2(max(abs(o),1e-4)*1e4)/19.*.5+.5,q=floor(clamp(e,0.,1.)*65535.+.5),hi=floor(q/256.); oC=vec4((x&1)==0?hi/255.:(q-hi*256.)/255.,1.); }`,{tMi:{value:null},tGs:{value:null},uCam:{value:new THREE.Vector2()}});

  // ================================================================ 8. reflection cube. Level 0 as sharp as it gets, every further level for a rougher surface (GGX), same rule as before: level = sqrt(roughness) * envMip
  const CUBE=`uniform int uF; vec3 cdir(){ vec2 p=vU*2.-1.; return normalize(uF==0?vec3(1.,-p.y,-p.x):uF==1?vec3(-1.,-p.y,p.x):uF==2?vec3(p.x,1.,p.y):uF==3?vec3(p.x,-1.,-p.y):uF==4?vec3(p.x,-p.y,1.):vec3(-p.x,-p.y,-1.)); }\n`;
  const mCr=mk(`uniform vec3 cameraPosition,uGn,uLk; uniform samplerCube tLand; uniform float uLand;\n`+SKYGL+CUBE+`void main(){ vec3 d=cdir(); vec4 l=uLand>.5?textureLod(tLand,d,0.):vec4(0.,0.,0.,smoothstep(.004,-.004,d.y)); vec3 g=uLand>.5?l.rgb/max(1.-max(l.r,max(l.g,l.b)),1e-3)*uLk:uGn; vec3 c=l.a<1.?mix(skyColor(d,0.),g,l.a):g; oC=vec4(c/(1.+max(c.r,max(c.g,c.b))),1.); }`,{...U,tLand:{value:null},uLand:{value:0},uGn:{value:new THREE.Vector3(.2,.2,.2)},uLk:{value:new THREE.Vector3(1,1,1)},uF:{value:0}});
  const mCf=mk(CUBE+`uniform samplerCube tE; uniform float uR,uA,uN; vec3 un(vec3 c){ return c/max(1.-max(c.r,max(c.g,c.b)),1e-3); }
void main(){ vec3 N=cdir(); if(uR<.01){ oC=vec4(min(un(textureLod(tE,N,0.).rgb),vec3(20.)),uA); return; } vec3 T=normalize(cross(abs(N.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.),N)),B=cross(N,T); float a=uR*uR,w=0.; vec3 c=vec3(0.); for(int i=0;i<40;i++){ float x=(float(i)+.5)/40.,ph=float(i)*2.39996323,ct=sqrt((1.-x)/(1.+(a*a-1.)*x)),st=sqrt(1.-ct*ct); vec3 H=T*cos(ph)*st+B*sin(ph)*st+N*ct,L=2.*ct*H-N; float nl=dot(N,L); if(nl>0.){ float q=(ct*a*a-ct)*ct+1.,D=a*a/(PI*q*q),lod=max(0.,.5*log2(1./(40.*D*.25+1e-4)/(4.*PI/(6.*uN*uN)))+1.); c+=min(un(textureLod(tE,L,lod).rgb),vec3(16.))*nl; w+=nl; } } oC=vec4(c/w,uA); }`,{tE:{value:null},uF:{value:0},uR:{value:0},uA:{value:1},uN:{value:Q.env}});
  mCf.blending=THREE.CustomBlending; mCf.transparent=true; mCf.blendSrc=THREE.SrcAlphaFactor; mCf.blendDst=THREE.OneMinusSrcAlphaFactor; mCf.blendEquation=THREE.AddEquation;

  // ---------------------------------------------------------------- targets
  let T={}; const clampX={wrapS:THREE.RepeatWrapping,wrapT:THREE.ClampToEdgeWrapping},MIPS=6;
  function targets(){ for(const k in T) for(const t of [].concat(T[k])) t.dispose(); const n=Q.nz,[va,vz]=Q.vol,[la,lz]=Q.lv,[pw,ph]=Q.pano,near={minFilter:NEA,magFilter:NEA},rep={type:UB,wrapS:THREE.RepeatWrapping,wrapT:THREE.RepeatWrapping,wrapR:THREE.RepeatWrapping,minFilter:THREE.LinearMipmapLinearFilter},cu={type:HF,minFilter:THREE.LinearMipmapLinearFilter,magFilter:LIN,depthBuffer:false};
    T={tr:rt(256,64),ms:rt(32,32),sk:rt(192,144),skN:rt(192,144),ap:rt(16*24,32),shc:rt(9,1,near),no:rt3(n,n,n,rep),vol:rt3(va,va,vz),lv:rt3(la,la,lz),pa:[0,1,2].map(()=>rt(pw,ph,clampX)),hi:[0,1,2].map(()=>rt(Q.high[0],Q.high[1],clampX)),gs:[0,1,2].map(()=>rt(Q.sh*3/2,Q.sh,{type:UB,format:THREE.RedFormat})),hz:[0,1,2].map(()=>rt(512,128,clampX)),sd:rt(Q.sh*3/2,Q.sh,{type:UB,format:THREE.RedFormat}),gt:rt(Q.sh*3/2,Q.sh,{type:UB,format:THREE.RedFormat}),ha:rt(256,1,clampX),lo:rt(512,128,clampX),mi:rt(64,24),nu:rt(NNUM,1,{type:UB,...near}),raw:new THREE.WebGLCubeRenderTarget(Q.env,{...cu,generateMipmaps:true}),env:new THREE.WebGLCubeRenderTarget(Q.env,{...cu,generateMipmaps:false})};
    T.env.texture.mipmaps=Array.from({length:MIPS},()=>({})); mCf.uniforms.uN.value=Q.env;
    P.tTr.value=T.tr.texture; P.tMs.value=T.ms.texture; P.tN.value=T.no.texture; P.tE.value=T.vol.texture; P.tL.value=T.lv.texture; P.tSk.value=T.sk.texture; P.tAp.value=T.ap.texture; P.tShc.value=T.shc.texture; P.uC.value.z=1.7/n; P.uPx.value=2*Math.PI/pw;
    U.uSkT.value=T.skN.texture; U.uSkS.value=T.sd.texture; U.uSkH.value=T.ha.texture; mNu.uniforms.tMi.value=T.mi.texture; mNu.uniforms.tGs.value=T.sd.texture; mCf.uniforms.tE.value=T.raw.texture; }
  targets();

  // ---------------------------------------------------------------- what the weather means for the passes
  const tmp={},K1=[0,0,0,0,0,0,0,0,0]; const kinds=(w,o)=>{ const ty=clamp(w.type,0,1),cv=clamp(w.cover,0,1),R=(w.rain||0)+(w.snow||0)*4; o[0]=1-sst(.32,.62,ty); o[1]=sst(.10,.42,ty); o[2]=sst(.60,.95,ty); o[3]=(w.base||1500)/1000; o[4]=mix(.42,1.25,o[2])*mix(.7,1.2,w.dens); o[5]=mix(.55,1.25,sst(.05,.5,cv))*mix(.8,1.3,w.dens); o[6]=cv; o[7]=R>.02?.25*Math.pow(R,.67):0; return o; };
  const air0=w=>{ P.uMie.value=w.haze||1; const q=P.uRe.value=1.5*(w.red||0); P.uRd.value.set(Math.pow(630/550,-q),1,Math.pow(465/550,-q)); P.uDm.value=.038*(w.red||0)*sst(15,4.5,w.el)*sst(-3,1.5,w.el); };
  function setWeather(w,az,el,wx,wy){ az*=RAD; el*=RAD; const S=P.uS.value.set(Math.sin(az)*Math.cos(el),Math.cos(az)*Math.cos(el),Math.sin(el)); air0(w); P.uW.value.set(wx,wy,0); const fl=Math.hypot(w.wx||0,w.wy||0)||1; P.uUp.value.set(-(w.wx||1)/fl,-(w.wy||0)/fl);
    const k=kinds(w,K1),heapW=k[0],lay=k[2],base=k[3],cv=k[6],tower=w.tower!==undefined?w.tower:sst(.72,.95,w.dens)*heapW; let lo=0,hi=0,rm=0; const wo=api.weather,air=wo&&w.t!==undefined&&!w.even,k0=K1.slice();
    for(let i=0;i<9;i++){ const q=air?kinds(wo.air(w.t,(i-4)*3500,tmp),K1):k0,b=q[3]-base,vir=air&&tmp.virga?tmp.virga:(w.virga||0); if(w.arch) q[6]*=1-.9*w.arch*sst(4.3,6.5,i); q[7]=Math.max(q[7],vir*.40*sst(.45,.9,q[6])); P.uPr.value[i].set(q[6]*q[0]*1.15,q[6]*q[1],q[2],q[4]); P.uPq.value[i].set(b,q[5],q[7],mix(3,.55,vir)); lo=Math.min(lo,b); rm=Math.max(rm,q[7]); hi=Math.max(hi,b+Math.max(q[0]>.01?q[5]*2.15*(1+tower*2.6):0,q[4]*2.4)); }
    P.uK.value.set(cv*heapW*1.15,cv*k0[1],lay,tower); P.uK2.value.set(k0[4],k0[5],(w.clk===undefined?w.t:w.clk)||0,0); P.uZ.value.set(Math.max(base+lo-.30,.05),base+hi+.35,base,Math.max(k0[5]*heapW*(1+tower*2),k0[4])); P.uC.value.x=mix(1,.75,lay); P.uC.value.y=mix(50,95,w.dens);
    // the gap round the sun: as far away as its rays need to pass the clouds
    const ct=Math.cos(el)/Math.max(Math.sin(el),.05),h=Math.hypot(S.x,S.y)||1,d0=(base-.15)*ct,d1=(base+Math.min(k0[4]+k0[5]*heapW,1.6))*ct; P.uGap.value.set(S.x/h,S.y/h,clamp(w.open===undefined?0:w.open,0,1)*sst(-1,2,w.el),.75+.10*d0); P.uGd.value.set(d0,Math.min(d1,40));
    P.uFg.value.set(w.mist>.01&&!api.airPass?Math.max((w.fog||0)*1000-.017,0):0,(w.fogH||90)*.001,clamp(w.sun===undefined?1:w.sun,0,1),rm);
    P.uHi.value.set(clamp(w.high||0,0,1),wx*1.6,wy*1.6,0); P.uKi.value.set(w.mack||0,w.lens||0,w.arch||0,0); P.uHl.value=w.halo||0; P.uAv.value.set(Math.sin((w.anvA||0)*RAD)*(w.anvD||30),Math.cos((w.anvA||0)*RAD)*(w.anvD||30),w.anvil||0,0); P.uLy.value=lay*sst(.5,.9,cv); P.uDk.value=sst(.66,.9,w.dens)*sst(.4,.8,cv); P.uTr.value=mix(.55,.36,P.uDk.value); P.uLean.value.set((w.wx||0)*.012,(w.wy||0)*.012); P.uFl.value=(1-sst(7,30,w.el))*(1-sst(.62,.88,w.dens))*.9; }

  // ---------------------------------------------------------------- numbers for the rest of the game
  const RAD=Math.PI/180,KEY0=1.56,TINT=o.tint||[1.26,1.17,1.08],lum=(r,g,b)=>r*.2126+g*.7152+b*.0722,gl=R.getContext(),nbuf=new Uint8Array(NNUM*4),num=new Float64Array(30),goal=new Float64Array(30);
  const api={weather:o.weather||null,U,get T(){return T;},P,Q,get env(){return T.env.texture;},envMip:MIPS-1,sunDir:new THREE.Vector3(0,1,0),sunE:new THREE.Vector3(),sh:Array.from({length:9},()=>new THREE.Vector3()),num,sunHere:1,sunMean:1,tint:new THREE.Vector3(1,1,1),over:1,ridge:o.ridge!==false,airPass:false,pen:1,clear:1,mist:0,ev:0,expo:0,toe:0,only:null,mats:{mCl,mHi,mSh,mLv,mSk,mGs,mHz,mCr}};
  // what is left of the sun at the ground, the same sums as in the first pass
  const sum3=[0,0,0],WL=new Float64Array(13).fill(1); function sunGround(z0,out){ const z=Math.max(z0-P.uDm.value,Math.min(z0,.012-Math.sqrt(1-(RG/(RG+ALT))**2))); for(let i=0;i<13;i++) WL[i]=Math.pow((400+25*i)/550,-P.uRe.value); const r=RG+ALT,L=-r*z+Math.sqrt(r*r*(z*z-1)+RT*RT),mi=P.uMie.value,rd=P.uRd.value; let o0=0,o1=0,o2=0,c0=0,c1=0,c2=0; for(let i=0;i<48;i++){ const t=L*((i+.5)/48)**2,dt=L*(((i+1)/48)**2-(i/48)**2),q=Math.max(Math.sqrt(r*r+t*t+2*r*t*z)-RG,0),g=Math.exp(-q/HR)*dt,a=Math.exp(-q/HM)*mi*dt,x=Math.max(0,1-Math.abs(q-25)/15)*dt; o0+=BR[0]*g+(BM[0]*rd.x+BMA)*a+BO[0]*x; o1+=BR[1]*g+(BM[1]*rd.y+BMA)*a+BO[1]*x; o2+=BR[2]*g+(BM[2]*rd.z+BMA)*a+BO[2]*x; c0+=g/COL[0]; c1+=a/COL[1]; c2+=x/COL[2]; }
    const v=sst(-.0065,.0065,z0+Math.sqrt(1-(RG/r)**2)),m=sst(3.4,6,Math.max(c0,c2))*mix(.55,1,sst(11.6,16,c2)); sum3[0]=sum3[1]=sum3[2]=0; for(let i=0;i<13;i++){ const e=Math.exp(-WA[i][0]*c0-WA[i][1]*WL[i]*c1-WA[i][2]*c2); for(let k=0;k<3;k++) sum3[k]+=WC[i][k]*e; } sum3[2]=Math.max(sum3[2],.07*sum3[1]); out.set(E0[0]*mix(Math.exp(-o0),sum3[0],m)*v,E0[1]*mix(Math.exp(-o1),sum3[1],m)*v,E0[2]*mix(Math.exp(-o2),sum3[2],m)*v); }
  function sunNow(az,el){ az*=RAD; el*=RAD; const s=NOW.uS.value.set(Math.sin(az)*Math.cos(el),Math.cos(az)*Math.cos(el),Math.sin(el)); api.sunDir.set(s.x,s.z,-s.y); sunGround(s.z,api.sunE); { const e=api.sunE,q=.27*sst(.1,.8,api.mist),y=lum(e.x,e.y,e.z); e.set(mix(e.x,y,q),mix(e.y,y,q),mix(e.z,y,q)); } U.uSkD.value.copy(s); U.uSkE.value.copy(api.sunE);
    const q=((az/RAD/3)%120+120)%120,i=Math.floor(q),j=(i+1)%120,f=q-i,h=Math.tan((RIH[i]+(RIH[j]-RIH[i])*f)*RAD),d=RID[i]+(RID[j]-RID[i])*f,t=s.z/Math.hypot(s.x,s.y); U.uSkW.value.set(d,h*d,t,api.ridge&&t<.25?1:0); api.over=api.ridge?sst(-1,1,(t-h)/.0048):1; }
  function decode(){ for(let i=0;i<10;i++) for(let c=0;c<3;c++){ const e=((nbuf[i*8+c]*256+nbuf[i*8+4+c])/65535-.5)*2; goal[i*3+c]=Math.abs(e)<1e-3?0:Math.sign(e)*Math.pow(2,Math.abs(e)*19)*1e-4; } }
  function useNums(k){ for(let i=0;i<30;i++) num[i]+=(goal[i]-num[i])*k; const n=num,e=api.sunE,z=Math.max(NOW.uS.value.z,0)*num[28]*api.over; P.uAmb.value.set(n[0],n[1],n[2]).multiplyScalar(.564); const tw=mix(.25,1,sst(.02,.35,n[29]+n[28]*.5)); let t1=mix(1.17,TINT[1],tw),t0=mix(1.17,TINT[0],tw),t2=mix(1.17,TINT[2],tw); { const a=(n[0]*.282095+n[6]*.488603+n[18]*.630784)*t0,b=(n[2]*.282095+n[8]*.488603+n[20]*.630784)*t2,q=a>0&&b>0?Math.max(Math.max(Math.log(a/b/.72),0)*.75*sst(.128,.055,NOW.uS.value.z),Math.max(Math.log(a/b/.92),0)*.8):0; t0*=Math.exp(-q*.42); t2*=Math.exp(q*.58); api.cool=q; const g=(n[1]*.282095+n[7]*.488603+n[19]*.630784)*t1,c=Math.sqrt(Math.max(a*Math.exp(-q*.42)*b*Math.exp(q*.58),0)); if(g>0&&c>0) t1*=Math.exp(Math.max(Math.log(c/g)-.03,0)*.55); } for(let i=0;i<9;i++) api.sh[i].set(n[i*3]*t0,n[i*3+1]*t1,n[i*3+2]*t2); api.sunHere=n[27]*api.over; api.sunMean=n[28]*api.over; api.clear=n[29]; { const q=api.sh,f=['x','y','z'].map(c=>e[c]+q[0][c]*.282095+q[2][c]*.488603+q[6][c]*.630784),m=Math.max(...f,1e-6); api.tint.set(f[0]/m,f[1]/m,f[2]/m); }
    const u0=n[0]*.282095+n[6]*.488603+n[18]*.630784,u1=n[1]*.282095+n[7]*.488603+n[19]*.630784,u2=n[2]*.282095+n[8]*.488603+n[20]*.630784; P.uGr.value.set(.10*(e.x*z+u0),.092*(e.y*z+u1),.078*(e.z*z+u2)); mCr.uniforms.uGn.value.copy(P.uGr.value).multiplyScalar(1.9); P.uGr.value.multiplyScalar(.85); P.uGr.value.x*=.94; P.uGr.value.z*=1.12; if(land) mCr.uniforms.uLk.value.set((e.x*z+u0*TINT[0])/land[0],(e.y*z+u1*TINT[1])/land[1],(e.z*z+u2*TINT[2])/land[2]);
    const la=lum(n[0],n[1],n[2])*.564,lg=lum(e.x*z+u0*1.26,e.y*z+u1*1.17,e.z*z+u2*1.08); api.ev=Math.log2(Math.max(la+.4*lg,.335*la+.62*lg)/KEY0); const v=clamp(api.ev,-9,2); api.expo=(v<0?-v-.55*(1-Math.exp(v/.8))-.35*sst(-3,-6.5,v):-v*1.08-.14*sst(.1,.8,v))-.60*sst(.15,.85,api.mist)-.40*sst(.01,-.03,NOW.uS.value.z)*sst(.25,.65,api.clear); api.toe=1.8*sst(1.8,3.6,api.expo)*(1-.72*sst(3.7,5.4,api.expo)); { const z=NOW.uS.value.z; U.uSkX.value.set(Math.pow(2,-sst(.35,1.9,api.expo)-.6*Math.max(P.uRe.value/1.5,0)*sst(.20,.07,z)*sst(-.02,.02,z)),1+.28*sst(.19,.05,z)*mix(.5,1,sst(-.06,.02,z))); } }
  // mist and rain haze between the eye and the land; rainbow where the sun reaches rain on the other side of the sky
  function airNow(w){ api.mist=w.mist||0; const f=Math.max((w.fog||0)*1000-.017,0),sun=clamp(api.sunHere,0,1); U.uSkF.value.set(f,1000/(w.fogH||(w.mist>.01?90:650)),sun*.6,api.airPass&&w.mist>.01?1:0); { const d=U.uSkF.value.x*.001,low=(w.fogH||90)<20&&w.mist>.01,D_=d*(low?1+6.6*w.mist:1),H_=Math.max((w.fogH||90)*(low?.40:1),1.2),z=NOW.uS.value.z; U.uSkG.value.set(api.airPass&&w.mist>.01&&z>0?Math.min(D_*H_/Math.max(z,.07),1.6)*.9:0,1/H_,D_); } U.uSkM.value.z=(w.haze||1)*(1-.45*sst(.1,.7,api.mist)); let r=(w.rain||0)*.6; if(api.weather&&w.t!==undefined) for(let i=1;i<4;i++) r=Math.max(r,(api.weather.air(w.t,-i*1800,tmp).rain||0)*(1.05-i*.15)); const e=api.sunE; U.uSkB.value.set(e.x*.10,e.y*.10,e.z*.12,sun*(1-Math.exp(-Math.pow(r,.7)*.45))*sst(44,30,w.el)); }
  // read the numbers back without waiting: into a buffer now, from it when the graphics card is done
  let pbo=null,sync=null; function readStart(){ if(sync) return; if(!pbo){ pbo=gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER,pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER,NNUM*4,gl.STREAM_READ); } pass(mMi,T.mi); pass(mNu,T.nu); gl.bindBuffer(gl.PIXEL_PACK_BUFFER,pbo); gl.readPixels(0,0,NNUM,1,gl.RGBA,gl.UNSIGNED_BYTE,0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null); sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0); }
  function readEnd(){ if(!sync) return; const r=gl.clientWaitSync(sync,0,0); if(r===gl.TIMEOUT_EXPIRED) return; gl.deleteSync(sync); sync=null; if(r===gl.WAIT_FAILED) return; gl.bindBuffer(gl.PIXEL_PACK_BUFFER,pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER,0,nbuf); gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null); decode(); }
  function readNow(){ pass(mMi,T.mi); pass(mNu,T.nu); R.readRenderTargetPixels(T.nu,0,0,NNUM,1,nbuf); decode(); useNums(1); }

  // ---------------------------------------------------------------- the passes as jobs, one state of the clouds = one list
  const once=()=>{ pass(mTr,T.tr); pass(mMs,T.ms); for(let i=0;i<Q.nz;i++){ mNo.uniforms.uLay.value=(i+.5)/Q.nz; pass(mNo,T.no,i); } const x=R.properties.get(T.no.texture).__webglTexture; R.setRenderTarget(null); R.state.bindTexture(gl.TEXTURE_3D,x); gl.generateMipmap(gl.TEXTURE_3D); R.state.unbindTexture(); };
  const part=(m,t,x,y,w,h)=>{ t.scissor.set(x,y,w,h); t.scissorTest=true; pass(m,t); t.scissorTest=false; };
  const ST=[0,1,2].map(()=>({wx:0,wy:0,rx:0,ry:0,h:1.5})); let A=0,B=0,C=1,mieT=-1,redT=-9,started=false,land=null;
  const JOB={ air(){ if(P.uMie.value!==mieT||P.uRe.value!==redT){ mieT=P.uMie.value; redT=P.uRe.value; pass(mTr,T.tr); pass(mMs,T.ms); } pass(mSk,T.sk); pass(mShc,T.shc); pass(mAp,T.ap); },
    shape(i){ const n=Q.vol[1]; mSh.uniforms.uLay.value=(i+.5)/n; pass(mSh,T.vol,i); }, light(i){ const n=Q.lv[1]; mLv.uniforms.uLay.value=(i+.5)/n; pass(mLv,T.lv,i); },
    shadow(i,n){ const w=Q.sh*3/2/n; part(mGs,T.gt,i*w,0,w,Q.sh); }, soft(){ const S=P.uS.value,z=Math.max(S.z,.05),h=Math.hypot(S.x,S.y)||1,L=Math.min((P.uZ.value.z+Math.min(P.uZ.value.w*.4,.5))/z,45)*.0064*api.pen; mGp.uniforms.tG.value=T.gt.texture; mGp.uniforms.uPe.value.set(Math.min(L/z,2.6),L,S.x/h,S.y/h); pass(mGp,T.gs[C]); }, haze(){ P.tGs.value=T.gs[C].texture; pass(mHz,T.hz[C]); P.tHz.value=T.hz[C].texture; },
    clouds(i,j,w,h){ part(mCl,T.pa[C],i*w,j*h,w,h); }, high(i,j,w,h){ P.uPx.value=2*Math.PI/Q.high[0]; part(mHi,T.hi[C],i*w,j*h,w,h); P.uPx.value=2*Math.PI/Q.pano[0]; } };
  // the list with its rough cost (millions of texture reads), so that every frame gets an equal share
  let list=[],total=0; function plan(){ list=[]; const add=(f,c,a=0,b=0,w=0,h=0)=>list.push({f,c,a,b,w,h}),[va,vz]=Q.vol,[la,lz]=Q.lv,[pw,ph]=Q.pano; add(JOB.air,2.6); for(let i=0;i<vz;i++) add(JOB.shape,va*va*24e-6,i); for(let i=0;i<lz;i++) add(JOB.light,la*la*48e-6,i); for(let i=0;i<4;i++) add(JOB.shadow,Q.sh*Q.sh*3/8*30e-6,i,4); add(JOB.soft,Q.sh*Q.sh*1.5*24e-6); add(JOB.haze,3); const nx=pw/128,ny=8,h=ph/ny; for(let j=0;j<ny;j++) for(let i=0;i<nx;i++) add(JOB.clouds,128*h*(j<1?60:j<5?80:50)*1e-6,i,j,128,h); { const w=Q.high[0]/8,h=Q.high[1]/2; for(let j=0;j<2;j++) for(let i=0;i<8;i++) add(JOB.high,w*h*14e-6,i,j,w,h); } total=list.reduce((x,q)=>x+q.c,0); }
  plan();
  const run=q=>q.f(q.a,q.b,q.w,q.h);
  function begin(w,az,el,wx,wy){ setWeather(w,az,el,wx,wy); const s=ST[C],S=P.uS.value,k=1/Math.max(S.z,.035); s.wx=wx; s.wy=wy; s.rx=S.x*k; s.ry=S.y*k; s.h=P.uZ.value.z+Math.min(P.uZ.value.w*.4,.5); }
  function show(wx,wy,b){ const a=ST[A],c=ST[B],S=NOW.uS.value,k=1/Math.max(S.z,.035),h=mix(a.h,c.h,b),rx=S.x*k,ry=S.y*k; U.uSkP0.value=T.pa[A].texture; U.uSkP1.value=T.pa[B].texture; U.uSkO.value.set(wx-a.wx,wy-a.wy,wx-c.wx,wy-c.wy); U.uSkR.value.copy(U.uSkO.value).multiplyScalar(1.6); U.uSkQ0.value=T.hi[A].texture; U.uSkQ1.value=T.hi[B].texture; U.uSkM.value.x=b; U.uSkM.value.y=h; pass(mSkN,T.skN);
    let u=mSd.uniforms; u.tG0.value=T.gs[A].texture; u.tG1.value=T.gs[B].texture; u.uB.value=b; u.uOf.value.set(a.h*(rx-a.rx)-wx+a.wx,a.h*(ry-a.ry)-wy+a.wy,c.h*(rx-c.rx)-wx+c.wx,c.h*(ry-c.ry)-wy+c.wy); pass(mSd,T.sd); u=mHa.uniforms; u.tH0.value=T.hz[A].texture; u.tH1.value=T.hz[B].texture; u.uB.value=b; pass(mHa,T.ha); }
  // cube: six faces, then its rough levels, laid over the old ones, so that nothing jumps
  const raw=f=>{ mCr.uniforms.uF.value=f; pass(mCr,T.raw,f); },rough=(k,f,a)=>{ const n=Q.env>>k; mCf.uniforms.uR.value=k===0?0:(k/(MIPS-1))**2; mCf.uniforms.uF.value=f; mCf.uniforms.uA.value=a; T.env.viewport.set(0,0,n,n); pass(mCf,T.env,f,k); };
  let cq=0; function cubeStep(a){ if(cq<6) raw(cq); else { const q=cq-6; if(q<18) rough((q/6)|0,q%6,a); else for(let f=0;f<6;f++) rough(q-15,f,a); } if(++cq===27) cq=0; }
  function cubeAll(){ for(let f=0;f<6;f++) raw(f); for(let k=0;k<MIPS;k++) for(let f=0;f<6;f++) rough(k,f,1); cq=0; }
  // a picture of the land round the track for the cube: rgb as the game's shaders write it (c/(1+max)), a = 1 where there is land; E = light on flat ground when it was taken (rgb)
  api.setLand=(tex,E)=>{ land=E; mCr.uniforms.tLand.value=tex; mCr.uniforms.uLand.value=tex?1:0; };

  // ---------------------------------------------------------------- the two calls
  let ji=0,due=0,age=0,seen=null,frame=0; const last={az:0,el:0,dx:0,dy:0},rate={az:0,el:0,dx:0,dy:0};
  function save(f){ const t=R.getRenderTarget(),ac=R.autoClear,x=R.xr.enabled; R.autoClear=false; R.xr.enabled=false; try{ f(); } finally{ R.autoClear=ac; R.xr.enabled=x; R.setRenderTarget(t); } }
  const cam2=c=>{ if(c) mNu.uniforms.uCam.value.set(clamp(c.position.x*.001,-4,4),clamp(-c.position.z*.001,-4,4)); };
  const dx0=w=>w.dx||0,dy0=w=>w.dy||0,ahead=(w,dx,dy)=>{ const l=2*Q.per; seen=1; age=0; ji=0; due=0; begin(w,w.az+rate.az*l,w.el+rate.el*l,(dx+rate.dx*l)*.001,(dy+rate.dy*l)*.001); };
  api.finish=(w,c)=>save(()=>{ api.mist=w.mist||0; const wx=(w.dx||0)*.001,wy=(w.dy||0)*.001; if(!started){ air0(w); mieT=P.uMie.value; redT=P.uRe.value; once(); started=true; } cam2(c); C=A; begin(w,w.az,w.el,wx,wy); sunNow(w.az,w.el); for(const q of list) if(q.f!==JOB.clouds) run(q); A=B=C; C=(A+1)%3;
    const [pw,ph]=Q.pano,p=T.pa[A]; for(let k=0;k<2;k++){ P.uPx.value=2*Math.PI/512; pass(mCl,T.lo); P.uPx.value=2*Math.PI/pw; T.pa[A]=T.lo; show(wx,wy,1); readNow(); T.pa[A]=p; C=A; JOB.haze(); C=(A+1)%3; } R.setRenderTarget(p); R.setClearColor(0,1); R.clear(true,false,false);
    if(api.only){ const [a0,a1,e1]=api.only; for(const s of [-1,0,1]){ const x0=Math.max(0,Math.floor((a0/360+.5+s)*pw)),x1=Math.min(pw,Math.ceil((a1/360+.5+s)*pw)); if(x1>x0) part(mCl,p,x0,0,x1-x0,Math.ceil(ph*e1)); } } else pass(mCl,p); show(wx,wy,1); if(!api.only) readNow(); airNow(w); cubeAll(); last.az=w.az; last.el=w.el; last.dx=w.dx||0; last.dy=w.dy||0; rate.az=rate.el=rate.dx=rate.dy=0; seen=null; ji=0; age=0; due=0;
    // the state one period ahead as well, if the weather can say what comes: then the light moves on evenly from the first picture
    const W=api.weather,l=Q.per; if(!api.only&&W&&!W.live&&W.at&&w.t!==undefined){ const v=W.at(w.t+l,{}); let da=v.az-w.az; da-=360*Math.round(da/360); if(Math.abs(da)<4*l&&Math.abs(v.el-w.el)<2*l){ rate.az=da/l; rate.el=(v.el-w.el)/l; rate.dx=((v.dx||0)-last.dx)/l; rate.dy=((v.dy||0)-last.dy)/l; begin(v,w.az+da,v.el,(v.dx||0)*.001,(v.dy||0)*.001); for(const q of list) run(q); B=C; C=(C+1)%3; if(C===A) C=(C+1)%3; ahead(w,dx0(w),dy0(w)); show(wx,wy,0); } } });
  api.update=(dt,w,c)=>{ const dx=w.dx||0,dy=w.dy||0; let da=w.az-last.az; da-=360*Math.round(da/360); const de=w.el-last.el; if(!started||Math.abs(de-rate.el*dt)>1||Math.abs(da-rate.az*dt)>4||Math.hypot(dx-last.dx,dy-last.dy)>400){ api.finish(w,c); return; }
    dt=clamp(dt,1e-3,.25); const g=seen===null?1:1-Math.exp(-dt/.4); rate.az+=(da/dt-rate.az)*g; rate.el+=(de/dt-rate.el)*g; rate.dx+=((dx-last.dx)/dt-rate.dx)*g; rate.dy+=((dy-last.dy)/dt-rate.dy)*g; last.az=w.az; last.el=w.el; last.dx=dx; last.dy=dy;
    save(()=>{ cam2(c); frame++; readEnd(); sunNow(w.az,w.el); useNums(1-Math.exp(-dt/.3)); airNow(w); age+=dt;
      if(seen===null||(ji>=list.length&&age>=Q.per)){ if(seen!==null){ const o=A; A=B; B=C; C=o===B||o===A?[0,1,2].find(i=>i!==A&&i!==B):o; } ahead(w,dx,dy); }
      due+=total*dt/Q.per*1.04; while(ji<list.length&&due>0){ due-=list[ji].c; run(list[ji++]); }
      show(dx*.001,dy*.001,A===B?1:Math.min(age/Q.per,1)); if(frame%6===0) readStart(); cubeStep(.45); }); };
  // all shaders are translated without drawing anything (same way as post.compile())
  api.compile=()=>{ const s=new THREE.Scene(); for(const m of ALL){ const o=new THREE.Mesh(fsq,m); o.frustumCulled=false; s.add(o); } R.compile(s,cam); };
  // another level while the game runs (a phone that gets hot): pictures and volumes new, all objects in sky.U stay the same ones; the next update() or finish() fills them at once
  api.setProfile=(name,budget)=>{ if(!SKYPROFILES[name]||(name===pn&&!budget)) return false; pn=name; Object.assign(Q,SKYPROFILES[pn],budget||{}); targets(); mCl.defines.NST=Q.st; mHi.defines.NZ=f1(Q.nz); mCl.needsUpdate=mHi.needsUpdate=true; plan(); mieT=-1; redT=-9; started=false; seen=null; A=0; B=0; C=1; cq=0; return true; };
  // all render targets with their size in bytes, for the memory count
  api.targets=()=>Object.values(T).flat(); api.bytes=()=>api.targets().reduce((a,t)=>a+t.width*t.height*(t.depth||1)*(t.isWebGLCubeRenderTarget?6*1.333:t===T.no?1.143:1)*(t.texture.type===HF?8:t.texture.format===THREE.RedFormat?1:4),0);
  api.dispose=()=>{ for(const k in T) for(const t of [].concat(T[k])) t.dispose(); if(pbo) gl.deleteBuffer(pbo); };
  return api;
}

// ================================================================ for the game's shaders
