// Shared shader code. World axes: three.js (x east, y up, z south). D(p) gives data axes (x east, y north, z up).
// Reading a shadow map. On Windows the browser hands the programs to Direct3D, and its translator turns textureLod() on a shadow map into a read with derivatives. A vertex shader may not have one: the program is refused at its first
// draw, and the browser then takes the whole graphics context away (a white page). textureGrad() with zero gradients becomes the plain read that is allowed everywhere; it also spares the loops in the pixel shaders their derivatives. All other systems keep what they have
const D3D=typeof navigator!=='undefined'&&/Windows/.test(navigator.userAgent||'')||typeof location!=='undefined'&&/[?&]d3d=1/.test(location.search||'');
export const SHCM=D3D?'#define SHC(s,c) textureGrad(s,c,vec2(0.),vec2(0.))\n#define SHT(s,c) textureGrad(s,c,vec2(0.),vec2(0.))\n':'#define SHC(s,c) textureLod(s,c,0.)\n#define SHT(s,c) texture(s,c)\n';
export const HEAD=`
${SHCM}precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow; precision highp sampler3D; precision highp samplerCube; precision highp usampler2D; precision highp sampler2DArray;
#define PI 3.14159265359
#define D(p) vec3((p).x,-(p).z,(p).y)
#define saturate(x) clamp(x,0.,1.)
float rng(float v,float a,float b,float c,float d){ return c+(d-c)*clamp((v-a)/(b-a),0.,1.); }
float srng(float v,float a,float b,float c,float d){ float t=clamp((v-a)/(b-a),0.,1.); t=t*t*(3.-2.*t); return c+(d-c)*t; }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
vec3 unoct(vec2 e){ vec3 v=vec3(e.xy,1.-abs(e.x)-abs(e.y)); if(v.z<0.) v.xy=(1.-abs(v.yx))*vec2(v.x>=0.?1.:-1.,v.y>=0.?1.:-1.); return normalize(v); }
vec3 up3(vec3 d){ return vec3(d.x,d.z,-d.y); }   // data axes -> three axes
// 0 to m. A broken number (0/0) becomes 0 and an endless one m: every comparison with a broken number is false, while min and max give the number on one chip and pass the fault on on another
vec3 whole(vec3 c,float m){ c=vec3(c.r>=0.?c.r:0.,c.g>=0.?c.g:0.,c.b>=0.?c.b:0.); return vec3(c.r<m?c.r:m,c.g<m?c.g:m,c.b<m?c.b:m); }
`;
export const VHEAD=HEAD+`
uniform mat4 viewMatrix,projectionMatrix,modelMatrix; uniform vec3 cameraPosition; uniform float uTime; uniform vec4 uFarZ;
vec4 proj(vec3 P){ return projectionMatrix*(viewMatrix*vec4(P,1.)); }
vec4 projFar(vec3 P){ vec4 v=viewMatrix*vec4(P,1.),c=projectionMatrix*v; float n=uFarZ.x,f=uFarZ.y; c.z=(-(f+n)/(f-n))*v.z-2.*f*n/(f-n); return c; }
`;
export const LIGHT=`uniform vec3 uSmp,uMot; uniform vec2 uKmv;      // uKmv: 1 = the own kart moves, one of the others moves
uniform mat4 viewMatrix; uniform vec3 cameraPosition; uniform float uTime;
uniform vec3 uSunDir,uSunE,uSH[9]; uniform sampler2DShadow tSh0,tSh1; uniform mat4 mSh0,mSh1; uniform vec4 uShPx; uniform sampler2D tKSh; uniform mat4 mKSh; uniform vec4 uKSh;
uniform sampler2D tAmb,tBnc; uniform vec4 uAmbBox; uniform samplerCube tEnv; uniform float uEnvMip; uniform sampler3D tN3; uniform vec4 uKart; uniform vec4 uGhostK; uniform float uSpecK; uniform vec3 uFiN,uFiB,uFiG;      // how strongly sky and pale ground light up the shade: standing things from the sky, from the ground, the ground itself
layout(location=0) out vec4 oC;
layout(location=1) out vec4 oM;
vec3 gSun,gAmb,gS0,gA0,gP,gN,gSm,gAm; float gV;
float n3(vec3 p){ return texture(tN3,p).r; }
float n3o(vec3 p,float s){ return texture(tN3,p*s*.0625).r; }       // about one feature per 1/s metres
uniform vec2 uNz; float ign(vec2 p){ return fract(52.9829189*fract(dot(p+uNz,vec2(.06711056,.00583715)))); }
vec2 vogel(int i,float n,float a){ float r=sqrt((float(i)+.5)/n),t=float(i)*2.39996323+a; return r*vec2(cos(t),sin(t)); }
// sun visibility through the still scene: two depth maps rendered once at start
float shTap(sampler2DShadow s,vec3 c,vec2 r,float n,float a){ float o=0.; for(int i=0;i<int(n);i++) o+=SHT(s,vec3(c.xy+vogel(i,n,a)*r,c.z)); return o/n; }
float sunStill(vec3 P,vec3 Ng,float rad,float a){
  vec3 Q=P+Ng*(.012+rad*.6)+uSunDir*.02; vec4 c=mSh0*vec4(Q,1.); vec2 e=abs(c.xy-.5); float o=1.;      // one way out, at the end: Microsoft's compiler warns about every return in the middle
  if(max(e.x,e.y)<.497) o=shTap(tSh0,c.xyz,rad*uShPx.xy,uSmp.x,a);
  else { Q=P+Ng*.25+uSunDir*.3; c=mSh1*vec4(Q,1.); e=abs(c.xy-.5); if(max(e.x,e.y)<.497) o=shTap(tSh1,c.xyz,max(rad,.12)*uShPx.zw,6.,a); } return o; }
// sun visibility past the player's kart: small sharp map, penumbra grows with the distance to the blocker. Flat ground (KGND) looks up the finished shadow that world.js works out once per picture; everything else compares here, always with the same pattern (no grain)
#ifdef KGND
float sunKart0(vec3 P,vec3 Ng,float bias,float self){ if(uKSh.x<.5) return 1.; vec2 q=(mKSh*vec4(P,1.)).xy,e=abs(q-.5); return max(e.x,e.y)>.495?1.:textureLod(tKSh,q,0.).r; }
#else
uniform sampler2DShadow tKSD; uniform sampler2D tKSG;
float sunKart0(vec3 P,vec3 Ng,float bias,float self){
  if(uKSh.x<.5) return 1.; vec4 c=mKSh*vec4(P+Ng*bias,1.); vec2 e=abs(c.xy-.5); if(max(e.x,e.y)>.495||c.z>1.) return 1.;
  if(self<.5){ vec2 g=textureLod(tKSG,c.xy,0.).rg; if(g.g*3.>P.y+.06) return g.r; }      // a wall in front of everything that throws the shadow: the same soft picture as on the ground
  float z=c.z-.0004-uKSh.w,b=0.,n=0.,o=0.,r=.0016,sr=.045*uKSh.y; int m=int(uSmp.y); for(int i=0;i<m;i++){ float d=textureLod(tKSh,c.xy+vogel(i,float(m),.7)*sr,0.).r; if(d<z){ b+=d; n+=1.; } }
  if(n>.5) r=clamp((c.z-b/n)*uKSh.z*.0105+.0012,.0016,.05); r=max(r,.0024*self); r*=uKSh.y; m=int(uSmp.z); for(int i=0;i<m;i++) o+=SHC(tKSD,vec3(c.xy+vogel(i,float(m),1.9)*r,z)); return o/float(m); }
#endif
// all other karts: one map around the camera
uniform sampler2DShadow tFSh; uniform mat4 mFSh; uniform vec4 uFSh,uMan,uMk;
// the shadow of somebody who stands belongs to the still ground too (uMan: the nearest marshal, how long his shadow is up to the shoulders, half its width)
float man_(vec2 P,vec2 o,float a0,float a1,float w){ vec2 d=P-o,s=normalize(uSunDir.xz+vec2(1e-5)); float a=-dot(d,s); return min(min(a-a0,a1-a),w-abs(d.x*s.y-d.y*s.x)); }      // P lies a0 to a1 metres behind o, seen from the sun, and not more than w beside it: how many metres inside that place, less than 0 outside
float manF(vec3 P){ if(uMan.w>=0.||man_(P.xz,uMan.xy,.3*uMan.z,2.6*uMan.z,2.6)<0.) return 0.; float k=saturate(2.*max(man_(P.xz,uMk.xy,-.7,1.25*uMan.z,1.5),man_(P.xz,uMk.zw,-.7,1.25*uMan.z,1.5))); if(k>0.){ vec4 c=mFSh*vec4(P,1.); k*=SHC(tFSh,vec3(c.xy,c.z-.0345)); } return 1.-k; }      // where the shadow of his flag can fall (uMan.w < 0: he waves it), without the shadows of the two nearest karts that drive there (uMk): from its side towards the sun (-.7) on, nothing of it falls on the ground before that. Behind a kart the map says whose shadow it is: what takes the light away more than 1.4 m above the ground (.0345 of 139 m along the ray at 17 degrees) is the flag
float manS(vec3 P){ return uMan.z>0.?saturate(1.+2.5*man_(P.xz,uMan.xy,-.4,uMan.z,abs(uMan.w))):0.; }      // with a soft border of 40 cm outside: in the shadow of the pole at the finish, where it lies across the strip of the marshal, a hard one made two neighbouring points differ in what travels, and the smoothing drew a bright jagged line there
float sunFleet(vec3 P,vec3 Ng){ if(uFSh.x<.5) return 1.; vec4 c=mFSh*vec4(P+Ng*.022,1.); vec2 e=abs(c.xy-.5); if(max(e.x,e.y)>.499) return 1.; c.z-=uFSh.w; float o=0.; for(int i=0;i<4;i++) o+=SHC(tFSh,vec3(c.xy+vogel(i,4.,.4)*uFSh.yz,c.z)); return o*.25; }
// gKm: the part of it that travels with a kart. The shadow of karts that stand belongs to the still ground: it must be smeared with it when only the camera moves, and the smoothing may trust what it saw before
float gKm=1.; float sunKart(vec3 P,vec3 Ng,float bias,float self){ float a=sunKart0(P,Ng,bias,self),b=sunFleet(P,Ng); gKm=mix(1.,a,uKmv.x)*(b<.999?mix(1.,b,uKmv.y*(1.-max(manS(P),manF(P)))):1.); return a*b; }
float sunStill2(vec3 P,vec3 Ng){ vec4 c=mSh0*vec4(P+Ng*.03+uSunDir*.02,1.); vec2 e=abs(c.xy-.5); float o; if(max(e.x,e.y)<.497) o=SHT(tSh0,c.xyz); else o=sunStill(P,Ng,.02,0.); return o; }
vec3 shE(vec3 n){ n=D(n); return max(uSH[0]*.282095+.488603*(uSH[1]*n.y+uSH[2]*n.z+uSH[3]*n.x)+1.092548*(uSH[4]*n.x*n.y+uSH[5]*n.y*n.z+uSH[7]*n.x*n.z)+.315392*uSH[6]*(3.*n.z*n.z-1.)+.546274*uSH[8]*(n.x*n.x-n.y*n.y),vec3(0.)); }
vec2 ambUV(vec3 P){ return vec2((P.x-uAmbBox.x)/(uAmbBox.y-uAmbBox.x),(uAmbBox.w+P.z)/(uAmbBox.w-uAmbBox.z)); }
vec3 bounce(vec3 P){ return texture(tBnc,ambUV(P)).rgb; }
float open_(vec3 P){ return texture(tBnc,ambUV(P)).a; }
// light from sky and ground on a surface with normal n
vec3 ambient(vec3 P,vec3 n,float ao){ float d=.5-.5*n.y; vec3 b=bounce(P); float o=open_(P); return (shE(n)*uFiN*mix(o,1.,saturate((P.y-.3)*.35))+b*d*uFiB)*ao; }
float D_GGX(float nh,float a2){ float d=(nh*a2-nh)*nh+1.; return a2/(PI*d*d); }
float V_Sm(float nv,float nl,float a2){ return .5/max(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2),1e-5); }
vec3 F_S(vec3 f0,float u){ float f=pow(1.-u,5.); return f0+(max(vec3(1.)*min(50.*f0.g,1.),f0)-f0)*f; }
vec2 envAB(float r,float nv){ vec4 c0=vec4(-1.,-.0275,-.572,.022),c1=vec4(1.,.0425,1.04,-.04),q=r*c0+c1; float a=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y; return vec2(-1.04,1.04)*a+q.zw; }
vec3 envL(vec3 R,float r){ return textureLod(tEnv,R,sqrt(saturate(r))*uEnvMip).rgb; }
struct Surf{ vec3 P,N,Ng,V,alb; float rough,metal,f0,coat,coatR,ao,trans,vis,spao; vec3 tcol; };
Surf surf0(vec3 P,vec3 N){ Surf s; s.P=P; s.N=N; s.Ng=N; s.V=normalize(cameraPosition-P); s.alb=vec3(.5); s.rough=.6; s.metal=0.; s.f0=.04; s.coat=0.; s.coatR=.08; s.ao=1.; s.trans=0.; s.vis=1.; s.spao=1.; s.tcol=vec3(1.); return s; }
float specAA(vec3 N,float r){ vec3 x=dFdx(N),y=dFdy(N); float v=.25*(dot(x,x)+dot(y,y)),a=r*r; return sqrt(sqrt(saturate(a*a+min(2.*v,.18)))); }
vec3 shade(Surf s,vec3 amb){
  vec3 L=uSunDir,H=normalize(L+s.V); float nl=dot(s.N,L),nv=clamp(dot(s.N,s.V),.02,1.),nh=saturate(dot(s.N,H)),lh=saturate(dot(L,H)); vec3 dif=s.alb*(1.-s.metal),f0=mix(vec3(s.f0),s.alb,s.metal);
  float r=specAA(s.N,s.rough),a=r*r,a2=a*a,sn=saturate(nl)*s.vis; vec3 c=dif*uSunE*sn,emi_=dif*amb;
  if(s.trans>0.) c+=s.tcol*s.trans*uSunE*saturate(-nl*.9+.1)*s.vis;
  vec3 F=F_S(f0,lh); vec3 sp=D_GGX(nh,a2)*V_Sm(nv,max(nl,1e-3),a2)*F*(PI*uSunE)*sn;
  vec2 ab=envAB(r,nv); vec3 R=reflect(-s.V,s.N); R=normalize(mix(R,s.N,a*.35)); vec3 er=envL(R,r)*(f0*ab.x+ab.y*min(50.*f0.g,1.))*s.spao; 
  if(s.coat>0.){ float cr=specAA(s.N,s.coatR),ca=cr*cr,ca2=ca*ca,cf=(.04+.96*pow(1.-lh,5.))*s.coat,ce=(.04+.96*pow(1.-nv,5.))*s.coat; c*=1.-ce; emi_*=1.-ce; sp*=1.-ce; er*=1.-ce; sp+=D_GGX(nh,ca2)*V_Sm(nv,max(nl,1e-3),ca2)*cf*(PI*uSunE)*sn; er+=envL(reflect(-s.V,s.N),cr)*ce*s.spao; }
  gAmb=emi_+er*uSpecK; gSun=c+sp*uSpecK;
  { float n0=saturate(dot(s.Ng,L)),h0=saturate(dot(s.Ng,H)),b=max(s.rough,.45); b*=b; b*=b; gS0=(dif*n0+D_GGX(h0,b)*V_Sm(max(dot(s.Ng,s.V),.02),max(n0,1e-3),b)*F*(PI*n0))*uSunE; gA0=dif*amb; gV=s.vis; gP=s.P; gN=s.Ng;
#ifdef GMEAN
    { const vec4 M=GMEAN; float q=M.a*M.a; q*=q; gSm=(M.rgb*n0+D_GGX(h0,q)*V_Sm(max(dot(s.Ng,s.V),.02),max(n0,1e-3),q)*F*(PI*n0))*uSunE; gAm=M.rgb*amb; }
#endif
  }
  return gSun+gAmb; }
// colours are written compressed so that the multisample resolve stays smooth on bright edges
// oC holds the finished colour, oM the square root of what the karts' shadows leave of the light here (its shadow travels with the kart, not with the ground, so it must not be motion-blurred like the ground) + still world 1 / kart 0
// EPS: where hardly any light arrives (under a stone, inside a tyre) the share of the kart's shadow must come out as "none", not as 0/0: that gave coloured specks
#define EPS vec3(6e-4)
vec4 outc(vec3 c,float mask){ oM=vec4(1.,1.,1.,mask); c=whole(c,60.); return vec4(c/(1.+max(c.r,max(c.g,c.b))),mask); }
vec4 outS(vec3 u,vec3 sh){ vec4 o=outc(sh,1.); oM.rgb=sqrt(clamp((sh+EPS)/(u+EPS),0.,1.)); return o; }
// under the kart's shadow the still shadows count as they are smeared over the exposure: otherwise a dark spot of the ground, lit up by the blur, shines through as a bright fleck
#ifndef STILLTAP
#define STILLTAP sunStill2
#endif
vec4 outM(vec3 c,float k,float ao){ float v=gV; vec3 S=gS0*v,q=c*clamp((S*k+gA0*ao+EPS)/(S+gA0+EPS),0.,1.); if(k<.995&&dot(uMot,uMot)>1e-5){ v*=.5; for(int i=0;i<4;i++) v+=STILLTAP(gP+uMot*((float(i)+.5)*.25-.5),gN); v/=4.5; } vec4 o=outc(q,1.);
// GMEAN: colour and roughness of this ground on average. The share must not hold the grain of the ground: the motion blur smears the ground and multiplies with the share, so the grain stood sharp in the kart's shadow
#ifdef GMEAN
  vec3 A=gAm; S=gSm*v;
#else
  vec3 A=gA0; S=gS0*v;
#endif
  oM.rgb=sqrt(clamp((S*gKm+A*mix(1.,ao,uKmv.x)+EPS)/(S+A+EPS),0.,1.)); return o; }
// small things on the ground or on a belt (dry leaves, stones, bolts): in the blur nearly everything comes from the ground around them, so its share of light counts (A = its light from the sky, ka = dark place under the kart)
vec4 outL(vec3 c,float k,float ka,vec3 A){ vec3 q=c*clamp((gS0*gV*k+gA0*ka+EPS)/(gS0*gV+gA0+EPS),0.,1.),up=vec3(0.,1.,0.); float v=STILLTAP(gP,up)*.5; for(int i=0;i<4;i++) v+=STILLTAP(gP+uMot*((float(i)+.5)*.25-.5),up); vec3 S=uSunE*.2924*(v/4.5); vec4 o=outc(q,1.); oM.rgb=sqrt(clamp((S*gKm+A*mix(1.,ka,uKmv.x)+EPS)/(S+A+EPS),0.,1.)); return o; }
vec4 outL(vec3 c,float k){ return outL(c,k,1.,shE(vec3(0.,1.,0.))*.5*uFiN); }      // the same on a belt
vec4 outK(float k,float ao){ return outM(gSun+gAmb,k,ao); }
`;
export const HAZE=`
uniform vec3 uHaze[32]; uniform vec4 uBeta;
vec3 haze(vec3 c,vec3 P){ vec3 v=P-cameraPosition; float d=length(v); vec3 T=exp(-uBeta.rgb*.001*d*uBeta.w); vec2 a=normalize(v.xz),b=normalize(uSunDir.xz); float f=acos(clamp(dot(a,b),-1.,1.))/PI*31.; int i=int(f); vec3 h=mix(uHaze[i],uHaze[min(i+1,31)],fract(f)); return c*T+h*(1.-T); }
`;
