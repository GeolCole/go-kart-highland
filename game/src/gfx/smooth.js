// Edge smoothing over time. Every picture is drawn with a sub-pixel offset; this pass finds each output pixel again in the picture before (still world: depth, karts: their own movement),
// checks by distance and by the colours around it that it is still the same thing, and mixes the new samples in. The output may be larger than the drawn picture (then it rebuilds the full size over several pictures).
//   history.rgb   compressed colour   |history.a| = distance step*16 + number of pictures gathered   sign: a kart, its shadow or something see-through was here
export const PH=[]; { const h=(i,b)=>{ let f=1,r=0; while(i>0){ f/=b; r+=f*(i%b); i=Math.floor(i/b); } return r; }; for(let i=1;i<=64;i++) PH.push([h(i,2)-.5,h(i,3)-.5]); }
export const SMOOTH=(nine)=>`uniform sampler2D tC,tM,tD,tH; uniform mat4 iVP,pVP,kM; uniform vec2 uIn,uOut,uJ; uniform vec3 uCam; uniform vec4 uKa[12],uKb[12],uSet; uniform vec2 uKo; uniform int uKn; uniform float uFirst;
vec3 toY(vec3 c){ return vec3(.25*c.r+.5*c.g+.25*c.b,.5*(c.r-c.b),-.25*c.r+.5*c.g-.25*c.b); } vec3 toC(vec3 y){ float t=y.x-y.z; return vec3(t+y.y,y.x+y.z,t-y.y); }
float lin(float z){ return .04*1500./(1500.-z*1499.96); }
vec3 at(vec2 u,float z){ vec4 q=iVP*vec4(u*2.-1.,z*2.-1.,1.); return q.xyz/q.w; }
float far_(vec3 a,vec3 b){ vec3 d=abs(a-b); return d.x+d.y+d.z; }
// something see-through that moves by itself (smoke, dust) lowers the shadow multiplier evenly in all three colours (the shadow of a kart never does, it is bluer than the sun; the dark place under a kart has .94 in the alpha): see = the least share of the new picture there
float see=0.;
// the edge of a kart's shadow on the ground: the ground stays, the shadow travels on, so the old colour is wrong there by just the change of the shadow. pen = how steep the shadow is here
float pen=0.; float mg(ivec2 t,float g){ vec4 k=texelFetch(tM,t,0); return k.a>.86?k.g:g; }
// a point in the box of a kart: where was it in the picture before? A, B: middle (xz), cos and sin of the heading, now and before
bool mov(vec3 X,vec4 A,vec4 B,float k,inout vec3 Q){ vec2 r=X.xz-A.xy,l=vec2(r.x*A.z-r.y*A.w,r.x*A.w+r.y*A.z); if(abs(l.x)>1.25*k||abs(l.y)>.85*k) return false; Q=vec3(B.x+l.x*B.z+l.y*B.w,X.y,B.y+l.y*B.z-l.x*B.w); return true; }
// where the ray of this pixel passes a kart: for thin and half covered things whose depth the one sample of the depth picture has missed
vec3 ray(vec3 P,vec2 c){ vec3 d=P-uCam; return uCam+d*(distance(c,uCam.xz)/max(length(d.xz),1e-3)); }
// place of a surface in the picture before (xy), its distance there (z). mv: 1 something that moves by itself, 2 still ground in the shadow of a kart
vec3 was(vec2 u,float z,ivec2 t,out float mv){ vec4 mk=texelFetch(tM,t,0); vec3 P=at(u,min(z,1.)),Q=P; mv=0.; bool ok=false;
  if(mk.a<(z>=1.?.80:.86)){ mv=1.; if(mk.a>=.30) for(int i=0;i<uKn&&!ok;i++) ok=mov(P,uKa[i],uKb[i],1.,Q);
    if(!ok){ bool own=length(P.xz-uKo)<1.5; if(!own&&mk.a>.42) for(int i=0;i<uKn&&!ok;i++) ok=mov(ray(P,uKa[i].xy),uKa[i],uKb[i],1.,Q); if(!ok) Q=(kM*vec4(own?P:ray(P,uKo),1.)).xyz; } }
  else { bool sh=min(mk.g,mk.b)<.994; if(sh){ mv=2.; float a=mg(t+ivec2(2,0),mk.g),b=mg(t-ivec2(2,0),mk.g),c=mg(t+ivec2(0,2),mk.g),d=mg(t-ivec2(0,2),mk.g); pen=max(pen,smoothstep(.03,.12,max(max(a,b),max(c,d))-min(min(a,b),min(c,d)))); }
    if(sh&&(mk.a>.97||(abs(mk.a-.88)<.008&&mk.g<.96))&&abs(mk.r-mk.b)<.012){ float k=smoothstep(.01,.05,1.-mk.g); see=max(see,k); }      // smoke, dust: nobody knows how they move
    if(z>=1.&&!ok){ float g=mk.a<.95?mk.r*mk.r*.02:.0025; Q=uCam+(P-uCam)*(1./max(g,1e-5)/1500.); } }
  vec4 p=pVP*vec4(Q,1.); return vec3(p.xy/p.w*.5+.5,p.w); }
void main(){ vec2 x=vU*uIn-.5-uJ,b=floor(x+.5),f=b-x,S=uOut/uIn; float cf=S.x>1.01?clamp(exp(-1.5*dot(f*S,f*S))*1.2,.08,1.):1.;      // cf: how near the new sample lies to this pixel (only matters when the picture is drawn smaller)
  ivec2 ib=ivec2(b),mx=ivec2(uIn)-1; vec3 m1=vec3(0.),m2=vec3(0.),cur=vec3(0.),cu2=vec3(0.),lo=vec3(9.),hi=vec3(-9.); float ws=0.,w2=0.,zn=2.,zc=1.,z4[4]; ivec2 in_=ib; float bt=2.7*uSet.w;
  for(int k=-1;k<=1;k++) for(int i=-1;i<=1;i++){ ivec2 t=clamp(ib+ivec2(i,k),ivec2(0),mx); vec3 c=toY(whole(texelFetch(tC,t,0).rgb,.9999)); vec2 d=(f+vec2(i,k))*S; float w=exp(-bt*dot(d,d)); cur+=c*w; ws+=w; w=exp(-.6*bt*dot(d,d)/(S.x*S.x)); cu2+=c*w; w2+=w; m1+=c; m2+=c*c; lo=min(lo,c); hi=max(hi,c);
    ${nine?'':'if((i&k&1)==1) continue; '}float z=texelFetch(tD,t,0).r; if(i==0&&k==0) zc=z; else if(i==0) z4[k<0?2:3]=z; else if(k==0) z4[i<0?0:1]=z; if(z<zn){ zn=z; in_=t; } }
  cur/=ws; cu2/=w2; m1/=9.; m2=sqrt(max(m2/9.-m1*m1,vec3(0.)));
  // where was it? every pixel by its own distance, worked out exactly for its middle. Next to a nearer thing (pole, blade, kart) there are two candidates: the one whose old colour fits the new samples wins
  float lc=lin(zc),ln=lin(zn),mv=0.; bool far=zc>=1.; vec3 h3; { float a=zc-z4[0],c=z4[1]-zc,d=zc-z4[2],e=z4[3]-zc,z=far?1.:zc-(abs(a)<abs(c)?a:c)*f.x-(abs(d)<abs(e)?d:e)*f.y; h3=was(vU,z,clamp(ib,ivec2(0),mx),mv); } vec2 h=h3.xy,pu=h3.xy,u0=vU;
  if(ln<lc*.90-.01){ vec2 un=(vec2(in_)+.5+uJ)/uIn; float mn; vec3 q=was(un,zn,in_,mn); vec2 g=vU+q.xy-un; if(mn>.5&&texelFetch(tM,in_,0).a<.86||far_(cur,toY(textureLod(tH,g,0.).rgb))<far_(cur,toY(textureLod(tH,h,0.).rgb))*.7){ h=g; h3.z=q.z; mv=mn; pu=g; far=false; } }
  float gs=step(1.5,mv); mv=min(mv,1.); float n=0.,ex=h3.z,sp=length((h-vU)*uOut),wr=0.; vec3 H=cur; bool ok=uFirst<.5&&h.x>0.&&h.y>0.&&h.x<1.&&h.y<1.&&ex>.02; float sg=0.,oc=0.;
  if(ok){ vec2 s=h*uOut,c=floor(s-.5)+.5,g=s-c,w0=g*(-.5+g*(1.-.5*g)),w1=1.+g*g*(-2.5+1.5*g),w2=g*(.5+g*(2.-1.5*g)),w3=g*g*(-.5+.5*g),w12=w1+w2,e0=(c-1.)/uOut,e3=(c+2.)/uOut,e1=(c+w2/w12)/uOut;
    float a0=w12.x*w0.y,a1=w0.x*w12.y,a2=w12.x*w12.y,a3=w3.x*w12.y,a4=w12.x*w3.y; H=(textureLod(tH,vec2(e1.x,e0.y),0.).rgb*a0+textureLod(tH,vec2(e0.x,e1.y),0.).rgb*a1+textureLod(tH,e1,0.).rgb*a2+textureLod(tH,vec2(e3.x,e1.y),0.).rgb*a3+textureLod(tH,vec2(e1.x,e3.y),0.).rgb*a4)/(a0+a1+a2+a3+a4);
    // the sharp filter must not swing beyond the four nearest pixels: beside a thin bright pole that leaves fine dark lines behind which nothing takes away again
    ivec2 q0=ivec2(max(c,vec2(0.))),q1=min(q0+1,ivec2(uOut)-1); vec4 t0=texelFetch(tH,q0,0),t1=texelFetch(tH,ivec2(q1.x,q0.y),0),t2=texelFetch(tH,ivec2(q0.x,q1.y),0),t3=texelFetch(tH,q1,0); H=toY(clamp(H,min(min(t0.rgb,t1.rgb),min(t2.rgb,t3.rgb)),max(max(t0.rgb,t1.rgb),max(t2.rgb,t3.rgb))));
    float k=g.x<.5?(g.y<.5?t0.a:t2.a):(g.y<.5?t1.a:t3.a);
    // old pixels that showed something nearer or something moving (pole, flag, kart, ghost) must not leak into a place it has left: only the clean ones of the four count
    if(mv<.5){ vec4 A=vec4(t0.a,t1.a,t2.a,t3.a),zz=exp2((floor(abs(A)/16.)-1.)/8.6-4.),w1=vec4((1.-g.x)*(1.-g.y),g.x*(1.-g.y),(1.-g.x)*g.y,g.x*g.y)*step(vec4(0.),A),w=w1*step(vec4(ex*.80-.05),zz); float s1=w1.x+w1.y+w1.z+w1.w,s2=w.x+w.y+w.z+w.w;
      if(s2<.97&&s2>.2){ H=toY((t0.rgb*w.x+t1.rgb*w.y+t2.rgb*w.z+t3.rgb*w.w)/s2); float b=max(max(w.x,w.y),max(w.z,w.w)); k=b==w.x?A.x:b==w.y?A.y:b==w.z?A.z:A.w; } else if(s1<=.2) k=-abs(k); }
    float q=abs(k),dq=floor(q/16.); n=q-dq*16.; sg=k<0.?1.:0.; float zh=exp2((dq-1.)/8.6-4.); oc=zh<ex*.80-.05?1.:0.; if(!far) wr=sp*max(abs(zh/ex-1.)-.05,0.); }
  // wr = by how many pixels the place in the picture before can be wrong (things at different distances pass each other)
  float wi=wr*wr/(wr*wr+4.),fa=smoothstep(8.,36.,sp),still=(1.-max(max(mv,sg),oc))*(1.-max(wi,.75*fa))*smoothstep(1.5,6.,n);
  // colours the new picture shows around this place. In the still world, known from before, thin things may be missing in one picture: wide limits there, narrow ones where something moves
  vec3 e=m2*mix(uSet.x,uSet.y,still)+vec3(1.,.5,.5)*(.0003+.012*m1.x)*(1.+1.5*still)*(1.-.8*oc); vec3 mc=S.x>1.01?cu2:m1,r=H-mc; float ma=max(abs(r.x)/e.x,max(abs(r.y)/e.y,abs(r.z)/e.z)); if(ma>1.) H=mc+r/ma;      // drawn smaller: the middle of the limits is blended for this very pixel, otherwise a history that is cut off shows the drawn pixels as steps
 
  n=ok?min(n+1.,15.):0.; if(oc>.5) n=min(n,2.); float go=sg*(1.-mv); if(go>.5||(gs>.5&&sg<.5&&sp>1.)) n=0.; pen*=smoothstep(1.,4.,sp);      // came out of a shadow, or into one: the old colour is worth nothing
  float a=max(1./(n+1.),mix(.16,uSet.z,still)); a=mix(a,max(a,.5),wi); a=max(a,.24*fa); if(n>1.5) a*=cf; a=max(a,max(max(see,pen),smoothstep(36.,60.,sp))); if(!ok) a=1.;
  float dq=floor(clamp((log2(max(ln,.07))+4.)*8.6,0.,125.)+1.); oC=vec4(max(vec3(0.),toC(mix(H,mix(cur,cu2,S.x>1.01?max(smoothstep(.22,.6,a),fa):smoothstep(.3,.8,a)),a))),      // never below zero: the last step takes the root of it. Where only the new picture counts, its own pixels are blended softly instead of standing there as blocks
    (dq*16.+n)*(mv>.5||texelFetch(tM,in_,0).a<.86?-1.:1.)); if((floatBitsToUint(oC.x+oC.y+oC.z)&0x7f800000u)==0x7f800000u) oC=vec4(0.); }`;      // a broken number would stay in the memory for ever and spread: one dark pixel for one picture instead
