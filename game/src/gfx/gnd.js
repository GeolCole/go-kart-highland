// Ground beside the track: turf, bark litter, gravel and river stones from one picture (gnd.avif, four tiles that join themselves: R shade, G height, B kind of material), laid out by the outline map (gclass) and
// tinted by the large colour differences of the real place (ground). Colours are put together here, no light is baked into the picture.
// what the lawn is like at a place, the same for the ground and the blades on it. x dry, y clover, z moist hollow, w frayed edge
export const LMAC=`vec4 lawnM(vec3 a,float e,float n1,float n2,float n4,float w2){ float fr=1.-smoothstep(.02,.30,e+(n2-.5)*.10+(w2-.5)*.16); return vec4(max(.075+.66*(n1-.5)+.42*(n2-.5),0.)+.30*smoothstep(.70,.98,a.r/max(a.g,1e-3))+.36*smoothstep(.53,.70,n4*.70+n1*.30)+.34*fr,smoothstep(.60,.72,n4*.6+n2*.4)*(1.-fr),smoothstep(.42,.30,n4*.5+n1*.5),fr); }
vec3 lawnC(vec3 c,vec4 m,vec3 a,float n1,float n2,float n4,float n5){ c=mix(c,c*vec3(.80,.93,1.06),m.y*.8); c*=mix(1.,.80,m.z)*clamp(1.+1.05*(n2-.5)+1.*(n5-.5)+.95*(n1-.5)+1.*(n4-.5),.45,1.6); return c*mix(vec3(1.),clamp(a/vec3(.078,.114,.033),.62,1.5),.55); }
vec3 gGr(float s){ return mix(vec3(.0120,.0205,.0102),vec3(.092,.136,.063),s); } vec3 gSt(float s){ return mix(vec3(.038,.030,.018),vec3(.212,.172,.100),s); }
`;
export const GND=LMAC+`uniform sampler2D tGn;
const float GK=.46875;
vec3 gpic(vec2 p,float T,vec2 o,vec2 dx,vec2 dy){ return textureGrad(tGn,o+.015625+fract(p/T)*GK,dx*(GK/T),dy*(GK/T)).rgb; }
vec3 gtwo(vec2 p,float T,vec2 o,vec2 dx,vec2 dy,float w){ vec3 a=gpic(p,T,o,dx,dy);
#ifdef G2
  const mat2 R=mat2(.9025,.6801,-.6801,.9025); vec3 b=gpic(R*p+.37,T,o,R*dx,R*dy); a=mix(a,b,smoothstep(.34,.66,w+(b.g-a.g)*.35));
#endif
  return a; }
float ramp4(float k,float a,float b){ return clamp((k-a)/(b-a),0.,1.); }
vec3 cTurf(vec3 t,float dry){ float k=t.b-dry; return mix(gSt(t.r),gGr(t.r)*mix(vec3(1.),vec3(1.22,1.08,.86),ramp4(k,.62,.92)),ramp4(k,.20,.42)); }
vec3 cLit(vec3 t){ vec3 st=mix(vec3(.050,.037,.022),vec3(.380,.300,.180),t.r),ba=mix(vec3(.012,.0098,.0080),vec3(.172,.142,.117),t.r),so=mix(vec3(.019,.0150,.0118),vec3(.162,.131,.104),t.r),r=mix(vec3(.030),vec3(.44,.43,.41),t.r); return mix(mix(mix(st,ba,ramp4(t.b,.14,.26)),so,ramp4(t.b,.50,.62)),r,ramp4(t.b,.82,.92)); }
vec3 cSto(vec3 t){ vec3 b=mix(vec3(.018,.018,.019),vec3(.345,.350,.355),t.r),w=mix(vec3(.026,.023,.018),vec3(.435,.400,.345),t.r),g=mix(vec3(.018,.020,.016),vec3(.285,.295,.250),t.r); return mix(mix(b,w,ramp4(t.b,.20,.45)),g,ramp4(t.b,.60,.80)); }
float rsh(vec2 p,float h,float T,vec2 o,float zm,float d,vec2 dx,vec2 dy){ vec3 S=D(uSunDir); float q=max(length(S.xy),.05); return 1.-clamp(((gpic(p+S.xy/q*d,T,o,dx,dy).g-h)*zm-d*S.z/q)/(d*.45),0.,1.); }
`;
export const GMAIN=`uniform sampler2D tG,tK,tC2; uniform float uGl; in vec3 vP,vN; void main(){ vec3 p=D(vP); vec2 uv=vec2((p.x+125.)/300.,1.-(p.y+118.)/243.); vec3 a=texture(tG,uv).rgb,k=texture(tK,uv).rgb; a=pow(a,vec3(2.2));
  vec2 dx=dFdx(p.xy),dy=dFdy(p.xy); float mx=max(length(dx),length(dy)),lim=min(1.,.0145/max(mx,1e-5)); vec2 gx=dx*lim,gy=dy*lim; float fw=length(fwidth(p.xy)),near=1.-smoothstep(.006,.022,mx),n1=texture(tC2,p.xy/13.+.6).b,n2=texture(tC2,p.xy/4.).b,n3=texture(tC2,p.xy/2.6).r,n4=texture(tC2,p.xy/140.+.3).b; vec2 w3=texture(tC2,p.xy*.37).gb; float w2=w3.x;
  float e=(k.r*255.-128.)/254.+(n3-.5)*.05,stone=k.g,mulch=k.b,h=0.,zm=0.,sv=1.; vec3 c=vec3(0.),N0=normalize(vN),V=normalize(cameraPosition-vP),Sd=D(uSunDir); float lawn=0.,fr=0.,bed=1.;
  if(e>-.10){ vec3 t=gtwo(p.xy,1.28,vec2(0.),gx,gy,w2); t.r=clamp(.45+(t.r-.45)*(1.+1.5*smoothstep(.0015,.012,mx)),0.,1.); lawn=smoothstep(-.035-fw*.6,.035+fw*.6,e+(t.g-.45)*.07); if(lawn>0.){
    // dry and worn where it is so in the real place, softer spots in between, frayed strip of dead grass and soil along every edge
    vec4 lm=lawnM(a,e,n1,n2,n4,w2); fr=lm.w; c=lawnC(cTurf(t,lm.x*(.55+.9*t.r)),lm,a,n1,n2,n4,w3.y);
    float sf=1.-smoothstep(.05,.30,fw),st=smoothstep(-.4,.4,sin(dot(p.xy,vec2(.92,.39))*2.73+(n1-.5)*2.4)); c*=1.+sf*.13*(st*2.-1.)*dot(normalize(D(V).xy+1e-4),vec2(.39,-.92));
    vec3 so=mix(vec3(.034,.026,.019),vec3(.150,.120,.090),t.r*.6+n2*.4); c=mix(c,so,clamp(fr*1.25-t.g*1.5-.15,0.,1.)*.9); h=t.g; zm=.012; if(near>0.) sv=mix(1.,rsh(p.xy,t.g,1.28,vec2(0.),.036,.012,gx,gy),near*.55); bed=1.-lawn; } }
  if(bed>.004){ vec3 q,cb; float hb,zb,sb=1.; float mu=smoothstep(.30,.70,mulch+(n3-.5)*.3),tint=.62;
    vec3 l=gtwo(p.xy,1.28,vec2(.5,0.),gx,gy,w2),cl=cLit(l),gv=cl; float hl=l.g; zb=.018; if(mu<.99){ vec3 g=gtwo(p.xy,1.28,vec2(0.,.5),gx,gy,w2); gv=cSto(g)*vec3(.86,.80,.72); float m=smoothstep(.35,.65,mu+(l.g-g.g)*.4); cl=mix(gv,cl,m); hl=mix(g.g,l.g,m); }
    cb=cl*mix(vec3(1.),clamp(a/vec3(.156,.132,.109),.55,1.7),tint)*(1.+.30*(n2-.5)); hb=hl; if(near>0.) sb=mix(1.,rsh(p.xy,l.g,1.28,vec2(.5,0.),.030,.014,gx,gy),near*.6*mu);
    if(stone>.04){ vec3 r=gtwo(p.xy,2.56,vec2(.5),gx,gy,w2); float m=smoothstep(.36,.64,stone+(r.g-.32)*.7+(n3-.5)*.25); vec3 cs=cSto(r)*mix(vec3(1.),clamp(a/vec3(.271,.248,.227),.7,1.3),.6); cs=mix(cs,vec3(.24,.205,.165),(1.-smoothstep(.10,.42,r.g))*.55*n2); cb=mix(cb,cs,m); hb=mix(hb,r.g,m); zb=mix(zb,.085,m); if(near>0.) sb=mix(sb,rsh(p.xy,r.g,2.56,vec2(.5),.115,.045,gx,gy),m*.9); }
    c=mix(c,cb,bed); h=mix(h,hb,bed); zm=mix(zm,zb,bed); sv=mix(sv,sb,bed); }
  vec3 N=bump(vP,N0,h*zm+(n2*.5+n3*.3)*.010*bed,1.); N=normalize(mix(N,vec3(0.,1.,0.)+uSunDir*.28,lawn*.80)); float occ=mix(.62+.38*smoothstep(.0,.55,h),1.,smoothstep(.01,.06,fw));
  // grass lets the low sun through its blades: brighter and yellower when one looks towards it
  c*=mix(vec3(1.),mix(vec3(.95,.97,1.02),vec3(1.16,1.13,.90),smoothstep(-.2,.95,-dot(normalize(V.xz+1e-4),normalize(uSunDir.xz+1e-4)))),lawn*.75);
  Surf s=surf0(vP,N); s.Ng=N0; s.alb=c*occ; s.rough=.92; s.f0=.02*(1.-lawn); s.vis=sunGround(vP,N0)*sv; s.spao=.6; shade(s,ambGround(vP,N)); oC=outK(sunKart(vP,N0,.004,0.),kartAO(vP)); }`;
