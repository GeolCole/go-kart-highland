// Arms, hands, gloves and sleeves of all drivers: one block of its own (hands.bin), made in Blender from the modelled hands and the sleeves of the driver (the script is not in this repository).
// Points: finished places for 15 angles of the wheel and three bodies (man 1.80, woman 1.65, child 1.30; heights in between are a blend of two), 8 steps to the flat hand and 8 to the fist as differences in the frame of the hand.
// The pose code in kart.js moves this rest arm (shoulder, elbow, wrist, frame of the hand) to where it has to be now.
import {VHEAD,HEAD,LIGHT} from './glsl.js';
const TW=2048,NA=15;
// small files (hands/small.py): the places of a block of neighbours over all rows are a few shared movements, row = middle + U * C. Puts them together again: 435 million multiplications on a computer, 90 million on a phone.
function expand(pk,px,lo,hi,rd,BH,BD,H0){ const m=pk.meta,a=pk.a,S=nm=>{ const q=m.q[nm],c=[]; for(let j=0;a[nm+j];j++) c.push(a[nm+j]); return {k:q.k,st:q.st/32767,m:a[nm+'m'],u:a[nm+'u'],c,at:new Int32Array(c.length),uo:0}; };
  const run=(s,b,R,np,out)=>{ const k=s.k[b],U=s.u,at=s.at,mo=b*R; for(let r=0;r<R;r++){ const o=r*np,e=o+np,w=s.uo+r*k; out.fill(s.m[mo+r],o,e); let j=0; for(;j+3<k;j+=4){ const u0=U[w+j]*s.st,u1=U[w+j+1]*s.st,u2=U[w+j+2]*s.st,u3=U[w+j+3]*s.st,c0=s.c[j],c1=s.c[j+1],c2=s.c[j+2],c3=s.c[j+3]; let p0=at[j],p1=at[j+1],p2=at[j+2],p3=at[j+3]; for(let i=o;i<e;i++) out[i]+=u0*c0[p0++]+u1*c1[p1++]+u2*c2[p2++]+u3*c3[p3++]; } for(;j<k;j++){ const u0=U[w+j]*s.st,c0=s.c[j]; let p0=at[j]; for(let i=o;i<e;i++) out[i]+=u0*c0[p0++]; } } s.uo+=R*k; for(let j=0;j<k;j++) at[j]+=np; };
  const big=Math.max(...m.blk.flatMap(B=>B.slice(1).map((e,i)=>e-B[i]))),cl=v=>v<0?0:v>16383?16383:v+.5|0;
  const all=(sp,sn,B,rows,base,rh,l,s)=>{ const P=new Float32Array(rows*3*big),N=new Float32Array(rows*3*big); for(let b=0;b+1<B.length;b++){ const p0=B[b],np=B[b+1]-p0; run(sp,b,rows*3,np,P); run(sn,b,rows*3,np,N); for(let r=0;r<rows;r++){ let w=((base+r*rh)*TW+p0)*4,o=r*3*np; for(let i=0;i<np;i++,w+=4,o++){ let x=N[o],y=N[o+np],z=N[o+2*np]; const q=1023/((x<0?-x:x)+(y<0?-y:y)+(z<0?-z:z)||1); x*=q; y*=q; if(z<0){ const X=(1023-Math.abs(y))*(x<0?-1:1); y=(1023-Math.abs(x))*(y<0?-1:1); x=X; } const u=Math.round(x)&2047,v=Math.round(y)&2047;
    px[w]=cl((P[o]-l[0])*s[0])|((u&3)<<14); px[w+1]=cl((P[o+np]-l[1])*s[1])|(((u>>2)&3)<<14); px[w+2]=cl((P[o+2*np]-l[2])*s[2])|(((u>>4)&3)<<14); px[w+3]=(u>>6)|(v<<5); } } } };
  all(S('p'),S('n'),m.blk[0],45,0,BH,lo,hi.map((h,i)=>16383/(h-lo[i]))); all(S('d'),S('m'),m.blk[1],6*m.ns,H0,BD,[-rd,-rd,-rd],[0,0,0].map(()=>16383/(2*rd))); }
export function makeArms(W,o){ const {THREE,hands:pk}=W,m=pk.meta,{KF,L}=o,a=pk.a,NS=m.ns||8,n=m.n,nh=m.nh,BH=Math.ceil(n/TW),BD=Math.ceil(nh/TW),H0=NA*3*BH,H=H0+NS*2*3*BD,px=new Uint16Array(TW*H*4);
  // three numbers of 14 bits and a normal of 2x11 bits in one texel
  const pack=(p,q,row,signed)=>{ let w=row*TW*4; for(let i=0,k=q.length/2;i<k;i++,w+=4){ const x=signed?((p[i*3]+32767)>>2)&16383:p[i*3],y=signed?((p[i*3+1]+32767)>>2)&16383:p[i*3+1],z=signed?((p[i*3+2]+32767)>>2)&16383:p[i*3+2],u=q[i*2]&2047,v=q[i*2+1]&2047; px[w]=x|((u&3)<<14); px[w+1]=y|(((u>>2)&3)<<14); px[w+2]=z|(((u>>4)&3)<<14); px[w+3]=(u>>6)|(v<<5); } };
  if(m.q) expand(pk,px,m.lo,m.hi,m.rd,BH,BD,H0); else for(let b=0;b<3;b++){ for(let r=0;r<NA;r++) pack(a[`p${b}_${r}`],a[`n${b}_${r}`],(b*NA+r)*BH,0); for(let r=0;r<NS*2;r++) pack(a[`d${b}_${r}`],a[`m${b}_${r}`],H0+(b*NS*2+r)*BD,1); }
  const T=new THREE.DataTexture(px,TW,H,THREE.RGBAIntegerFormat,THREE.UnsignedShortType); T.internalFormat='RGBA16UI'; T.onUpdate=W.freeTex; T.minFilter=T.magFilter=THREE.NearestFilter; T.needsUpdate=true;
  const ba=(x,c,z)=>new THREE.BufferAttribute(x,c,z),B={at:ba(a.at,4),uv:ba(a.uv,2,true),occ:ba(a.occ,4,true),wt:ba(a.wt,4),ix:[0,1,2,3,4].map(l=>ba(n>65535?a['i'+l]:Uint16Array.from(a['i'+l]),1))}; if(m.phone) B.ix[0]=B.ix[1];      // the phone file has no finest level
  // what a driver wears is one piece of the list: 0 T-shirt and bare hands, 1 T-shirt and gloves, 2 long sleeves and bare hands, 3 long sleeves and gloves
  const range=(l,c)=>{ const r=m.rng[l],[i,j]=[[0,3],[4,7],[2,4],[3,5]][c]; return [r[i],r[j]-r[i]]; };
  const V=q=>({value:new THREE.Vector3(...q)}),u={tArm:{value:T},uLo:V(m.lo),uHi:V(m.hi),uRd:{value:m.rd},uMm:{value:new THREE.Vector2(...m.mm)},uRng:{value:m.slope}};
  // ---------------------------------------------------------------- vertex side
  const VS=`#ifdef SHD
#define FM_ 32766
#else
#define FM_ 65535
#endif
`+KF(0)+`uniform highp usampler2D tArm; uniform vec3 uLo,uHi,uAx0,uAx1; uniform float uRd; in vec4 at,occ,wt; in vec2 uv; in float iK; out vec3 vP,vN,vL; out vec4 vC,vQ; out vec2 vU,vW; flat out int vR; flat out float vMk; flat out vec3 vH;
vec3 rotA(vec3 p,vec3 k,float a){ float c=cos(a),s=sin(a); return p*c+cross(k,p)*s+k*dot(k,p)*(1.-c); }
vec3 rotQ(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void ap(int i,inout vec3 p,inout vec3 n){ vec4 a=K(i),b=K(i+1),c=K(i+2),q=vec4(p,1.); p=vec3(dot(a,q),dot(b,q),dot(c,q)); n=vec3(dot(a.xyz,n),dot(b.xyz,n),dot(c.xyz,n)); }
void g1(ivec2 t,out vec3 p,out vec3 n){ uvec4 a=texelFetch(tArm,t,0); p=vec3(a.xyz&16383u)/16383.; int i=int((a.x>>14)|((a.y>>14)<<2)|((a.z>>14)<<4)|((a.w&31u)<<6)),j=int(a.w>>5); if(i>1023) i-=2048; if(j>1023) j-=2048; n=unoct(vec2(float(i),float(j))/1023.); }
// two bodies blended: row r of the angles
void g2(ivec2 t,vec4 bd,int r,out vec3 p,out vec3 n){ g1(t+ivec2(0,(int(bd.x)*${NA}+r)*${BH}),p,n); if(bd.z>.002){ vec3 q,m; g1(t+ivec2(0,(int(bd.y)*${NA}+r)*${BH}),q,m); p=mix(p,q,bd.z); n=normalize(mix(n,m,bd.z)); } p=mix(uLo,uHi,p); }
// step r of the differences (0..7 to the flat hand, 8..15 to the fist)
void g3(ivec2 t,vec4 bd,int r,out vec3 p,out vec3 n){ g1(t+ivec2(0,${H0}+(int(bd.x)*${NS*2}+r)*${BD}),p,n); if(bd.z>.002){ vec3 q,m; g1(t+ivec2(0,${H0}+(int(bd.y)*${NS*2}+r)*${BD}),q,m); p=mix(p,q,bd.z); n=normalize(mix(n,m,bd.z)); } p=(p*2.-1.)*uRd; }
void rig(out vec3 q,out vec3 n){ float gt=0.; vec4 ps=K(${L.POSE}),bd=K(${L.BODY}),ha=K(${L.HAND}); float a2=K(${L.MISC}).x,y=wt.x/255.,h=wt.y/255.,k=clamp((y-.5)*2.,0.,1.); bool lf=wt.z>127.; vec2 f=lf?ha.zw:ha.xy; int A=${L.ARM}+(lf?9:0),Q=${L.QH}+(lf?1:0),X=${L.WRIST}+(lf?2:0),id=gl_VertexID; ivec2 t=ivec2(id%${TW},id/${TW}); vec3 pa,na,pb,nb;
  g2(t,bd,int(ps.x),pa,na); vL=pa; if(ps.z<.9995){ pa=rotA(pa-uAx0,uAx1,ps.w*k)+uAx0; na=rotA(na,uAx1,ps.w*k); } if(ps.z>.0005){ float r=(ps.w-a2)*k; g2(t,bd,int(ps.y),pb,nb); pb=rotA(pb-uAx0,uAx1,r)+uAx0; nb=rotA(nb,uAx1,r); pa=mix(pa,pb,ps.z); na=mix(na,nb,ps.z); } q=pa; n=normalize(na);
  if(id<${nh}&&f.x+f.y>.001){ vec4 qh=K(Q); for(int i=0;i<2;i++) if(f[i]>.001){ float s=min(f[i]*${NS}.,${NS}.-.001),e=fract(s); int r=int(s)+i*${NS}; vec3 d,m,d0,m0; g3(t,bd,r,d,m); if(int(s)>0){ g3(t,bd,r-1,d0,m0); d=mix(d0,d,e); m=normalize(mix(m0,m,e)); e=1.; } else d*=e; if(lf){ d.y=-d.y; m.y=-m.y; } q+=rotQ(qh,d); n=normalize(mix(n,rotQ(qh,m),e*h)); } }
  // upper arm, forearm (turns about its own axis towards the hand, as its two bones do), hand
  float E=smoothstep(.36,.64,y); vec3 u=q,nu=n,v=q,nv=n; if(h<.997){ if(E<1.) ap(A,u,nu); if(E>0.){ ap(A+3,v,nv); vec3 c=K(X).xyz; vec4 x=K(X+1); float w=x.w*(wt.w>2.5?smoothstep(.58,.92,y):smoothstep(.55,.90,y)); v=c+rotA(v-c,x.xyz,w); nv=rotA(nv,x.xyz,w); } u=mix(u,v,E); nu=mix(nu,nv,E);
    // sleeve of an arm that is straighter than it was laid: every point keeps its place along the arm (y) and its height over the middle of the tube, and that middle is laid anew through the three joints, with an arc of +-d at the elbow and the rings square to it, so nothing crosses on the inner side. The more the arm is stretched the more the folds open to a plain tube (ks). The laid arm (joint eb, bones V and W) comes from the bones' maps turned back (texture: 1 shoulder and share, 2 wrist and length of the forearm)
    if(wt.w>2.5&&y>.28&&y<.93){ vec4 ta=K(${L.REL}+(lf?2:1)); gt=ta.w*smoothstep(.28,.40,y)*(1.-smoothstep(.84,.93,y)); if(gt>.004){ vec4 c=K(X),m0=K(A),m1=K(A+1),m2=K(A+2); vec3 x=K(X+1).xyz,e=c.xyz-x*c.w,U=e-ta.xyz; float lu=length(U); U/=lu; vec3 r=normalize(u-mix(e+U*min(dot(u-e,U),0.),e+x*max(dot(u-e,x),0.),E)); float s=y*2.-1.,d=c.w*.232,l=s*(s<0.?lu:c.w),a=clamp(l/d*.5+.5,0.,1.),b=1.-a;
      vec3 B=s<0.?U:x,T=normalize(U*b+x*a); r=normalize(r-B*dot(r,B)); r-=(B+T)*(dot(r,T)/(1.+dot(B,T)));
      mat3 mb=mat3(m0.xyz,m1.xyz,m2.xyz); vec3 V=mb*U,W=mat3(K(A+3).xyz,K(A+4).xyz,K(A+5).xyz)*x,eb=mb*(e-vec3(m0.w,m1.w,m2.w)); float s2=dot(V,V),sf=length(W); V/=sqrt(s2); W/=sf; eb-=V*dot(eb,V)*(1.-1./s2);
      float db=d/sf,lb=s*(s<0.?lu/sqrt(s2):c.w/sf),i=clamp(lb/db*.5+.5,0.,1.),j=1.-i; vec3 g=normalize(V*j+W*i),z=q-eb+V*(j*j*db+max(-lb-db,0.))-W*(i*i*db+max(lb-db,0.)); float al=dot(z,g); z-=g*al; float ro=length(z); z/=ro; float nr=1.-smoothstep(.06,.17,abs(y-.5)),ks=1.-(.72+.28*nr)*smoothstep(.25-.17*nr,.90-.32*nr,acos(clamp(dot(V,W),-1.,1.))-acos(clamp(dot(U,x),-1.,1.)));
      u=mix(u,e-U*(b*b*d+max(-l-d,0.))+x*(a*a*d+max(l-d,0.))+T*al*ks+r*mix(c.w*(.226-.016*smoothstep(.36,.60,y)-.044*smoothstep(.58,.80,y)-.045*smoothstep(.78,.93,y)),ro,ks),gt); nu=mix(normalize(nu),normalize(mix(r,T*dot(n,g)+r*dot(n,z)+cross(T,r)*dot(n,cross(g,z)),ks)),gt); gt*=1.-ks; } } } if(h>.003){ v=q; nv=n; ap(A+6,v,nv); u=mix(u,v,h); nu=mix(nu,nv,h); } q=u; n=normalize(nu);
  vC=at/1000.; vec4 h1=K(${L.HAND}+1); float tw=lf?h1.z:h1.y,o=mix(mix(occ.x,occ.y,clamp(f.x*2.,0.,1.)),occ.z,clamp(f.y*2.,0.,1.)); int M=int(wt.w+.5),fl=int(K(${L.MISC}).z+.5); if(M<2){ if((fl&128)==0) o*=mix(.28,1.,smoothstep(-5.,12.,at.w/1000.)); o*=1.-.72*tw*smoothstep(.35,-.55,n.z)*step(.55,y); } vC.w=mix(o,max(o,.9),gt); vQ=vec4(at.w/1000.,float(M),y,M>2?gt*(1.-smoothstep(.12,.26,abs(y-.5))):h); if(M>=2){ float g=at.w*.0062831853; vL=vec3(.052*cos(g),.052*sin(g),at.y*.001+(lf?.7:0.)); }
  ap(${L.CH},q,n); }
`;
  const TOP=`void main(){ vR=R_=int(iK+.5);
#ifdef FADE
int n_=R_>>6; R_&=63; vR=R_; vFd=(iK-float(R_+n_*64))/.45; if(n_>0) vFd=max(vFd*2.-1.,0.); vGh=K(${L.HAND}+1).w;      // row + 64: right in front of the camera (kart.js: away)
#endif
 vMk=K(${L.MISC}).w; vH=K(${L.REL}).xyz; vW=vec2(0.); vec3 q,n; rig(q,n); vU=uv; `,RT=`ap(${L.ROOT},q,n); `;
  const VM=VS+TOP+RT+`vP=up3(q); vN=up3(n); gl_Position=proj(vP); 
#ifdef GHO
 vC=vec4(.2,.2,.2,1.); vQ=vec4(0.);
#endif
 }`,VD=mm=>VS+`uniform mat4 ${mm}; `+TOP+`q.z*=1.-(iK-float(R_))/.45; `+RT+`vP=up3(q); vN=n; vec4 c=${mm}*vec4(vP,1.); gl_Position=vec4(c.xyz*2.-1.,1.); }`;
  // ---------------------------------------------------------------- surfaces: skin and glove are worked out here, cloth as on the body
  const FS=lite=>(lite?'#define LITE 1\n':'')+HEAD+LIGHT+W.near.BUMP+KF(1)+`uniform vec4 uIn; uniform vec3 uInC; uniform vec2 uShn,uMm; uniform float uRng;
#ifndef LITE
uniform sampler2D tHd;
#endif
in vec3 vP,vN,vL; in vec4 vC,vQ; in vec2 vU,vW; flat in float vMk; flat in vec3 vH;
vec3 slope(vec3 P,vec3 N,vec2 q,vec2 g){ vec3 a=dFdx(P),b=dFdy(P); vec2 u=dFdx(q),v=dFdy(q); vec3 p2=cross(b,N),p1=cross(N,a); vec3 T=p2*u.x+p1*v.x,B=p2*u.y+p1*v.y; float s=dot(a,p2); s=abs(s)<1e-14?1.:1./s; return normalize(N-(T*g.x+B*g.y)*s*.001); }
vec2 thread(float x,float d,float px){ float f=1.-smoothstep(.5,1.3,px),s=fract(x/2.9); float m=smoothstep(.0,.08,s)*(1.-smoothstep(.62,.70,s)); m=mix(.62,m,f); float w=max(.34,px*.6); return vec2(exp(-d*d/(w*w))*m*min(1.,.34/w),f); }
float smn(float a,float b,float r){ float h=saturate(.5+.5*(b-a)/r); return mix(b,a,h)-r*h*(1.-h); }
void main(){ vec3 Ng=normalize(vN),dx=dFdx(vP),dy=dFdy(vP); if(dot(Ng,cross(dx,dy))<0.) Ng=-Ng; vec3 N=Ng,c; vec2 du=dFdx(vU),dv=dFdy(vU); float px=max(length(dx),length(dy))*1000.,r,f0,tr=0.,ao=vC.w,bias=.0035,self=1.,e0=-.10,e1=.13,so1=1.1,hr=0.,pad=0.,strap=0.,fr=0.,sk_=0.; vec3 tc=vec3(0.),am1=vec3(1.); int M=int(vQ.y+.5);
  if(M==0){ // bare skin
    vec3 T_=K(${L.LOOK}+4).rgb; float uR=vH.x,uH=vH.y;
#ifdef LITE
    float br=.945+(n3o(vec3(vU*uMm*.001,.3),90.)-.5)*.16+(n3o(vec3(vU*uMm*.001,.7),330.)-.5)*.10;
#else
    vec3 t=textureGrad(tHd,vU,du,dv).rgb; N=slope(vP,N,vU*uMm*vH.z,(t.rg-.5)*2.*uRng*uR); float br=1.+(t.b*2.-1.)*uR;
#endif
    float pm=saturate(vC.y-2.); hr=saturate(-vC.z-2.); float lt=saturate(lum(T_)*5.5),k=mix(max(br,.965),br,mix(1.,uH,hr)),d=1.-k;      // pm palm, hr region of the arm with hair, lt light skin 1 .. dark 0
    float q=min(vC.y,2.),p=max(vC.z,-2.),q1=min(q,1.),e=(1.-q)*6.4,o=(p+1.)*5.9-2.1*q1*q1,fe=(1.-p)*5.9-1.7*q1*q1,nd=smn(smn(e,o,2.4),fe,1.2),w=clamp(px*.6,mix(.42,.14,smoothstep(1.2,.2,fe)),2.),nl=smoothstep(-w,w,nd);
    c=mix(T_,T_+(vec3(.27,.172,.128)-T_)*mix(.46,.30,lt),pm); c*=mix(vec3(1.),vec3(1.12,.71,.64),vC.x*mix(.45,.95,lt)*(1.-.45*pm));      // palms lighter, blood
    { float vn=smoothstep(.06,.14,d)*(1.-smoothstep(.18,.28,d))*(1.-.85*hr)*lt*saturate(1.15-1.5*vC.x),bn=smoothstep(.22,.44,d),yl=saturate((k-1.)*9.)*lt; c*=k*mix(vec3(1.),vec3(.89,1.02,1.09),vn)*mix(vec3(1.),vec3(1.08,.95,.78),bn)*mix(vec3(1.),vec3(1.02,1.01,.92),yl); }      // one ramp: light = yellower, a little darker = vein, dark = hair, freckle, fold
    r=clamp(mix(.62,.555,lt)-(k-1.)*.5+.05*pm,.48,.72); f0=.017;
    if(nl>.001){ vec3 cn=T_*vec3(1.24,.90,.86)*(.6+.4*br)+vec3(.024,.011,.011)*mix(.30,1.,lt); cn=mix(cn+(vec3(.13,.074,.058)-cn)*.15*(1.-lt),cn,lt); cn*=1.-.16*smoothstep(1.7,.0,min(e,o)); cn=mix(cn,cn*1.04+vec3(.022,.020,.019)*mix(.35,1.,lt),(1.-smoothstep(.4,1.9,o+q1))*.32); cn=mix(cn,vec3(.31,.262,.222)*clamp(lum(T_)/.17,.30,1.),(1.-smoothstep(1.0,1.55,fe))*.72); c=mix(c,cn,nl); r=mix(r,.43,nl); f0=mix(f0,.026,nl); }
    hr*=uH; sk_=clamp((1.-k)*(1.-.8*hr)*(1.-nl),-.05,.24); pad=lt; tr=.03; tc=vec3(.62,.20,.11)*c*1.6; bias=.0050; self=2.2; e0=-.04; e1=.16; am1=vec3(1.05,.985,.96); }
  else if(M==1){ // thin karting glove
    vec3 uG=K(${L.LOOK}+5).rgb; uG/=1.+1.15*lum(uG);
#ifdef LITE
    float sa=max(.45,px*.7),k=1.+(n3o(vec3(vU*uMm*.001,.3),120.)-.5)*.14; k*=1.-(.42*exp(-vC.x*vC.x/(sa*sa))*step(vC.y,-1.)+.30*exp(-vC.z*vC.z/(sa*sa)))*(.45/sa);
#else
    vec3 t=textureGrad(tHd,vU,du,dv).rgb; N=slope(vP,N,vU*uMm*vH.z,(t.rg-.5)*2.*uRng); float k=t.b*2.;
#endif
    float w=clamp(px*.55,.14,2.),palm=smoothstep(-w,w,vC.x),band=smoothstep(-w,w,vC.y),in_=smoothstep(-w,w,vC.z),l=lum(uG),lt=smoothstep(.02,.10,l); strap=in_*band; pad=in_*(1.-band);
    vec3 su=mix(uG*1.5+vec3(.024,.0235,.0225),uG*.40+vec3(.016,.0155,.015),lt); c=mix(uG,su,palm); r=mix(.80,.93,palm); f0=mix(.034,.020,palm);      // stretch cloth on the back, suede in the palm: darker on light gloves, a little lighter on dark ones
    c=mix(c,mix(uG*1.35+vec3(.007),uG*.80,lt),pad); r=mix(r,.76,pad);      // knuckles: panels of the same cloth
    c=mix(c,vec3(.024,.0245,.026),band); r=mix(r,.88,band); f0=mix(f0,.03,band); c=mix(c,vec3(.036,.0365,.039),strap); r=mix(r,.60,strap); f0=mix(f0,.04,strap);
    float a=max(.55,px*.6),ln=exp(-(vC.y-1.)*(vC.y-1.)/(a*a))*(.55/a); c=mix(c,vec3(.62,.13,.02),saturate(ln)*(1.-strap)); c*=k;      // thin coloured line at the front edge of the band
    bias=.0046; self=1.6; e0=-.02; e1=.13; so1=1.05; }
  else { // sleeves: x along the seam, y mm from the hem (T-shirt) or from the top of the cuff (long sleeve, cuff negative)
    vec4 a=K(${L.LOOK}),b0=K(${L.LOOK}+1); int o=int(a.a+.5); bool lg=M==3; float V=vC.y,U=vU.x*1000.,in_=vC.z; c=a.rgb; if(o==0) c=mix(c,b0.rgb,(1.-smoothstep(16.5-px*.7,16.5+px*.7,abs(vC.x)))*(1.-in_)); else if(o==1&&lg) c*=mix(.80,1.,smoothstep(-.6,.6,V)); if(o==0&&lg) c=mix(vec3(.016)+c*.30,c,smoothstep(-.6,.6,V));      // the race suit has dark knitted cuffs
#ifndef LITE
    float near=1.-smoothstep(.0008,.004,length(fwidth(vP))),fw=1.-smoothstep(.10,.30,px),b=n3o(vL,26.)-.5,b2=n3o(vL+7.,64.)-.5,b3=(n3o(vL,1500.)-.5)*fw; c*=1.05; float bf=smoothstep(.262,.345,vQ.z); vec3 N0=bump(vP,Ng,(b*1.05+b2*.20)*bf+b3*.08,.0042*near); c*=1.+b3*.18+b2*.08*near*bf;
    vec2 g=vec2(0.),q=vec2(U,V)*vH.z;
    if(lg){ float sw=smoothstep(.27,.42,vQ.z),cu=smoothstep(.6,-.6,V);
      { float f=1.-smoothstep(1.1,2.2,px),h=U*6.2831853/3.6; g.x+=cu*f*.52*sin(h)*smoothstep(-47.5,-45.,V); c*=mix(1.,.80+.26*cos(h),cu*f); }      // ribs of the knitted cuff
      { float d=V-1.2; g.y+=1.15*d*exp(-d*d/2.6)*(1.-smoothstep(1.2,3.,px)); c*=1.-.35*exp(-d*d/1.6)*(1.-smoothstep(1.2,3.,px)); vec2 h=thread(U,V-4.2,px); c*=1.+.55*h.x; }
      { float e=exp(-U*U/42.),d=abs(U)-1.9,k=1.-vQ.w; g.x+=-.42*U*exp(-U*U/3.2)*(1.-smoothstep(1.2,3.,px))*k; g.y+=.34*e*cos(V*.86+2.2*sin(V*.11))*(1.-smoothstep(1.5,4.,px))*(1.-cu)*k; k*=sw; c*=1.-.30*exp(-U*U/.5)*(1.-smoothstep(.8,2.,px))*k; c*=1.+.5*thread(V,d,px).x*(1.-cu)*k; }      // seam along the inner side, slightly drawn together (not at the elbow of a stretched arm: there the points of the folded cloth lie to and fro)
      { float f=1.-smoothstep(.035,.105,px); vec2 w=vec2(U/1.15,V/.85); float z=abs(fract(w.x)-.5)*2.,k_=fract(w.y+z*.55); c*=1.+f*.16*(k_-.5); g+=f*vec2(.18*sign(fract(w.x)-.5),.22*(k_-.5))*(1.-cu); }      // knitted loops, close up only
      N=bump(vP,Ng,b*.30+b2*.16+b3*.05,.0042*near); N=slope(vP,N,q,g); N=normalize(mix(N0,N,sw)); }
    else { float f=1.-smoothstep(1.2,3.,px),d=V+19.; g.y+=-.55*d*exp(-d*d/3.2)*f; vec2 h1=thread(U,V+17.2,px),h2=thread(U+1.3,V+14.4,px); c*=1.+(.42*(h1.x+h2.x)-.24*exp(-d*d/1.4)*f)*(1.-in_); N=slope(vP,N0,q,g*(1.-in_)); }      // hem of the T-shirt: folded over and sewn down with two rows of stitches
#endif
    r=.8; f0=.02; fr=pow(1.-saturate(dot(N,normalize(cameraPosition-vP))),2.5); c+=c*fr*.9; tr=.055; tc=c*1.3+.01; e0=-.10; }
  Surf s=surf0(vP,N); s.Ng=Ng; s.alb=c; s.rough=clamp(r,.05,1.); s.f0=f0; float ao_=uIn.x+(1.-uIn.x)*pow(ao,uIn.y),so_=.13+.87*pow(ao,.72); s.ao=ao_; s.spao=saturate(so_*so1); s.trans=tr; s.tcol=tc; float nl_=dot(Ng,uSunDir);
#ifdef LITE
  s.vis=sunStill2(vP,Ng)*sunKart(vP,Ng,bias,self);
#else
  s.vis=sunStill(vP,Ng,.018,ign(gl_FragCoord.xy)*6.283)*sunKart(vP,Ng,bias,self);
#endif
  s.vis*=smoothstep(e0,e1,nl_); vec3 bn_=bounce(vP)*uFiB,am=ambient(vP,N,ao_)+bn_*(.5-.5*N.y)*ao_*.45+bn_*uInC*((1.-ao_)*uIn.z); am+=bn_*vec3(1.,.95,.86)*(.90*ao_*saturate(1.-abs(N.y+.15))); am*=am1; vec3 L=shade(s,am);
  if(M==0){ float n0=dot(normalize(Ng+N),uSunDir); const vec3 wr=vec3(.040,.022,.016); vec3 w0=clamp((n0+wr)/(1.+wr),0.,1.); L+=c*uSunE*(w0*vec3(pow(s.vis,.92),pow(s.vis,.98),s.vis)-saturate(n0)*s.vis)-c*uSunE*s.vis*saturate(n0)*smoothstep(.15,.85,n0)*(vec3(.15,.21,.26)+sk_*vec3(1.05,1.35,1.5));      // light creeps a little redder round the edge of the shade
    float f=pow(1.-saturate(dot(N,s.V)),3.)*hr; L+=mix(vec3(.10,.075,.055),vec3(.42,.31,.20),pad)*f*(uSunE*s.vis*(.10+.22*saturate(-dot(s.V,uSunDir)))+am*.42); }      // fine hair catches light at the edge
  else if(M==1){ float f=pow(1.-saturate(dot(N,s.V)),3.5); L+=mix(c,vec3(lum(c)),.35)*f*(uSunE*s.vis*saturate(dot(N,uSunDir)*.7+.3)*.20+am*.55)*(1.-.7*strap)*(1.-.2*pad); }      // short fibres catch light at the edge
  else L+=am*(uShn.x+uShn.y*fr);
  oC=outc(L,vMk); }`;
  // ---------------------------------------------------------------- the arm at rest at any angle of the wheel, for the pose code: shoulder, elbow, wrist, frame of the hand (x to the middle knuckle, z out of the back, y = z x x) as a quaternion
  const C=o.C,AXQ=o.AX,qx=new THREE.Quaternion(),qy=new THREE.Quaternion(),M4=new THREE.Matrix4(),v=new THREE.Vector3(),ax=new THREE.Vector3(...AXQ),RAD=Math.PI/180;
  const fq=(f,b)=>{ const l=Math.hypot(...f); f=f.map(q=>q/l); const k=f[0]*b[0]+f[1]*b[1]+f[2]*b[2]; b=b.map((q,i)=>q-k*f[i]); const g=Math.hypot(...b); b=b.map(q=>q/g); const y=[b[1]*f[2]-b[2]*f[1],b[2]*f[0]-b[0]*f[2],b[0]*f[1]-b[1]*f[0]]; M4.set(f[0],y[0],b[0],0, f[1],y[1],b[1],0, f[2],y[2],b[2],0, 0,0,0,1); return new THREE.Quaternion().setFromRotationMatrix(M4); };
  const RS=m.body.map(b=>{ const r={h:b.h,hand:b.hand,rel:b.rel,hair:b.hair,th:b.th}; for(const d of ['R','L']){ const q=b[d]; r[d]={s:q.s,e:q.e,off:q.off,w:q.w.map((w,i)=>{ qx.setFromAxisAngle(ax,-m.ang[i]*RAD); v.set(w[0]-C[0],w[1]-C[1],w[2]-C[2]).applyQuaternion(qx); return [v.x,v.y,v.z]; }),q:q.H.map((h,i)=>{ const g=fq([h[0],h[3],h[6]],[h[2],h[5],h[8]]); qx.setFromAxisAngle(ax,-m.ang[i]*RAD); return g.premultiply(qx); }),l1:Math.hypot(...[0,1,2].map(j=>q.e[7][j]-q.s[7][j])),l2:Math.hypot(...[0,1,2].map(j=>q.w[7][j]-q.e[7][j]))}; } return r; });
  const mx=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
  const rest=(bd,d,i,f,sw)=>{ const one=b=>{ const r=RS[b][d]; return {s:mx(r.s[i],r.s[i+1],f),e:mx(r.e[i],r.e[i+1],f),w:mx(r.w[i],r.w[i+1],f),q:r.q[i].clone().slerp(r.q[i+1],f),l1:r.l1,l2:r.l2}; },x=one(bd[0]); if(bd[2]>.002){ const y=one(bd[1]),t=bd[2]; x.s=mx(x.s,y.s,t); x.e=mx(x.e,y.e,t); x.w=mx(x.w,y.w,t); x.q.slerp(y.q,t); x.l1+=(y.l1-x.l1)*t; x.l2+=(y.l2-x.l2)*t; } qy.setFromAxisAngle(ax,sw); v.set(...x.w).applyQuaternion(qy); x.w=[C[0]+v.x,C[1]+v.y,C[2]+v.z]; x.q.premultiply(qy); return x; };
  // which two bodies a driver is made of
  const body=(h,fem)=>{ let r; if(!fem) r=h>=1.8?[0,0,0]:h>1.3?[0,2,(1.8-h)/.5]:[2,2,0]; else r=h<=1.3?[2,2,0]:h<1.65?[1,2,(1.65-h)/.35]:[1,0,Math.min(.65,(h-1.65)/.15*.5)]; const [a,b,t]=r,g=k=>RS[a][k]+(RS[b][k]-RS[a][k])*t; return {bd:r,rel:fem&&h>1.65?RS[1].rel:g('rel'),hair:fem&&h>1.65?RS[1].hair:g('hair'),hand:g('hand'),th:g('th')}; };
  const off=(bd,d,f)=>{ const s=Math.min(7.999,Math.max(0,f*8)),i=s|0,e=s-i,g=b=>{ const o=RS[b][d].off; return mx(i?o[i-1]:[0,0,0],o[i],e); }; return bd[2]>.002?mx(g(bd[0]),g(bd[1]),bd[2]):g(bd[0]); };
  return {B,u,range,VM,VD,FS,rest,body,off,fq,meta:m,RS}; }
