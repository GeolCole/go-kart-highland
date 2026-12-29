// What is in the air between the eye and the land (WEATHER.md, section 7). Owner: SKY
//
//   const air = makeAir({ THREE, renderer, U, sky, profile })     U = the uniforms of the game (still shadows tSh0 tSh1 mSh0 mSh1, noise tN3), sky = makeSky(...)
//   air.mist(w)                    once per frame after sky.update(): decides whether there is mist to draw and tells the sky (mist is then left out of skyHaze and of the panorama)
//   const t = air.run(main, camera)   after the scene is drawn, before smoothing and motion blur: main = target with colour (c/(1+max)), marks and depth texture. Returns the texture that takes the place of main.textures[0], or null when the air is clear (nothing is drawn, no cost)
//   air.marks                      takes the place of main.textures[1] then (null when clear): the blur divides the colour by the karts' shadow and multiplies it in again; light that lies in front of the shadow would come out as black and white dots
import {HEAD} from './glsl.js'; import {SKYGL} from './sky.js';

// how it is cut: part = the mist is worked out in a picture this many times smaller each way, n = steps along a ray
export const AIRPROFILES={phoneLow:null,phoneMed:null,phoneHigh:{part:4,n:9},pc:{part:2,n:16}};

export function makeAir(o){
  const {THREE,renderer:R,U,sky}=o,prof=n=>AIRPROFILES[n]===undefined?AIRPROFILES.pc:AIRPROFILES[n]; let Q=prof(o.profile);
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3)); const cam=new THREE.Camera(),sc=new THREE.Scene(),quad=new THREE.Mesh(g,null); quad.frustumCulled=false; sc.add(quad);
  const mk=(fs,u)=>new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,depthTest:false,depthWrite:false,uniforms:u,vertexShader:HEAD+`in vec3 position; out vec2 vU; void main(){ vU=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`,fragmentShader:HEAD+`layout(location=0) out vec4 oC; in vec2 vU;\n`+fs});
  const rt=(w,h)=>new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,format:THREE.RGBAFormat,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:false,generateMipmaps:false});
  const A={tC:{value:null},tM:{value:null},tD:{value:null},tA:{value:null},iVP:{value:new THREE.Matrix4()},uEyeP:{value:new THREE.Vector3()},uMi:{value:new THREE.Vector4(.01,.15,0,0)},uMj:{value:new THREE.Vector2(0,1)},uFr:{value:0},uRs:{value:new THREE.Vector2(1,1)},uNF:{value:new THREE.Vector2(.04,1500)}};
  const S={tSh0:U.tSh0,tSh1:U.tSh1,mSh0:U.mSh0,mSh1:U.mSh1,tN3:U.tN3};
  // light and mist along the ray: every step stands for the same share of the mist in front of the eye, so few steps are enough near and far. rgb = light, a = what is left of the picture behind it
  const mA=mk(`uniform vec3 cameraPosition;\n`+SKYGL+`uniform sampler2D tD; uniform mat4 iVP,mSh0,mSh1; uniform vec4 uMi; uniform vec2 uMj; uniform float uFr; uniform sampler2DShadow tSh0,tSh1; uniform sampler3D tN3;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float hg(float c,float g){ return (1.-g*g)/(4.*PI*pow(1.+g*g-2.*g*c,1.5)); }
float sun(vec3 P){ vec4 c=mSh0*vec4(P,1.); vec2 e=abs(c.xy-.5); if(max(e.x,e.y)<.497) return SHC(tSh0,c.xyz); c=mSh1*vec4(P,1.); e=abs(c.xy-.5); return max(e.x,e.y)<.497?SHC(tSh1,c.xyz):1.; }
// ground mist lies in sheets: long flat layers at different heights, denser and thinner fields between them, an uneven top. 1 = the smooth mean
float den(vec3 P,float t){ vec2 p=P.xz+uMi.zw; float a=texture(tN3,vec3(p.x*.0012,.31,p.y*.0012)).r,b=texture(tN3,vec3(p.x*.0008,P.y*uMi.y*.095+a*.08,p.y*.0008)).r,c=texture(tN3,vec3(p.x+uMi.z*.6,P.y*3.,p.y+uMi.w*.6)*.013).r; float top=1.-smoothstep(1.5,3.1,P.y*uMi.y+(a-.5)*3.); return mix(1.,(.30+1.4*smoothstep(.36,.62,a))*(.12+1.75*smoothstep(.41,.61,b))*mix(.45+1.1*smoothstep(.34,.66,c),1.,smoothstep(40.,160.,t))*(.10+1.05*top)*smoothstep(1.5,11.,t),uMj.y); }
void main(){ float z=textureLod(tD,vU,0.).r; vec4 q=iVP*vec4(vU*2.-1.,z*2.-1.,1.); vec3 v=q.xyz/q.w-cameraPosition; float l=length(v); v/=l; l=z>.99999?6000.:min(l,6000.);
 float k=v.y*uMi.y,s0=uMi.x*exp(-max(cameraPosition.y,0.)*uMi.y),tau=min(abs(k*l)<1e-3?s0*l:s0*(1.-exp(-clamp(k*l,-30.,60.)))/k,9.),a=max(1.-exp(-tau),1e-3);
 float j=ign(gl_FragCoord.xy+uFr*5.588238),n=0.,s=0.; for(int i=0;i<NAIR;i++){ float x=-log(max(1.-(float(i)+j)/float(NAIR)*a,1e-5)),t=abs(k)<1e-5?x/s0:-log(max(1.-x*k/s0,1e-6))/k; t=min(t,l); vec3 P=cameraPosition+v*t; float w=den(P,t); n+=w; s+=w*sun(P+vec3(0.,.03,0.))*exp(-uMj.x*exp(-max(P.y,0.)*uMi.y)); }
 s/=max(n,1e-4); n/=float(NAIR); float cs=cloudShadow(cameraPosition+v*min(l,30.)+vec3(0.,40.,0.)),c=dot(D(v),uSkD),to=smoothstep(-.1,.95,c); to*=to;
 // many droplets, light from all sides: white to cool grey, slightly blue far away and away from the sun; only towards the sun it keeps the sun's own colour
 vec3 E=mix(lum(uSkE)*vec3(.95,1.,1.08),uSkE,mix(.03,1.,to)),Am=mix(vec3(lum(uSkA)),uSkA,.6)*mix(vec3(.91,1.,1.12),vec3(1.),to)*mix(vec3(1.),vec3(.93,1.,1.09),(1.-to)*smoothstep(60.,500.,l)),L=Am*.92+E*PI*(hg(c,.76)*.55+hg(c,.15)*.45)*s*cs; L*=mix(1.,uSkX.x,smoothstep(60.,700.,l)); oC=vec4(L,n); }`,{...sky.U,...A,...S}); mA.defines={NAIR:Q?Q.n:8};
  // laid over the picture at full size: from the four neighbours in the small one, those at the same distance count
  const mB=mk(`layout(location=1) out vec4 oM; uniform sampler2D tC,tD,tA,tM; uniform vec2 uRs,uNF; uniform mat4 iVP; uniform vec4 uMi; uniform vec3 uEyeP; float lin(float z){ return uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); }
void main(){ vec4 c=textureLod(tC,vU,0.); float zd=textureLod(tD,vU,0.).r,z=lin(zd); vec2 p=vU*uRs-.5,i=floor(p),f=p-i; vec4 s=vec4(0.); float w=0.; for(int k=0;k<4;k++){ vec2 o=vec2(float(k&1),float(k>>1)),u=(i+o+.5)/uRs; float d=lin(textureLod(tD,u,0.).r),b=mix(1.-f.x,f.x,o.x)*mix(1.-f.y,f.y,o.y)+.02,g=b/(.05+abs(d-z)/max(min(d,z),.1)); s+=textureLod(tA,u,0.)*g; w+=g; } s/=w;
 vec4 q=iVP*vec4(vU*2.-1.,zd*2.-1.,1.); vec3 v=q.xyz/q.w-uEyeP; float l=length(v); v/=l; l=zd>.99999?6000.:min(l,6000.); float k=v.y*uMi.y,s0=uMi.x*exp(-max(uEyeP.y,0.)*uMi.y),tau=min(abs(k*l)<1e-3?s0*l:s0*(1.-exp(-clamp(k*l,-30.,60.)))/k,9.),a=1.-exp(-tau*s.a);
 vec3 g=c.rgb/max(1.-max(c.r,max(c.g,c.b)),1e-3)*(1.-a),h=g+s.rgb*a; oC=vec4(h/(1.+max(h.r,max(h.g,h.b))),c.a);
 // the shadow of the karts as it is seen through the mist
 vec4 m=textureLod(tM,vU,0.); if(m.a>.9&&zd<1.){ vec3 k2=max(m.rgb*m.rgb,vec3(.004)); m.rgb=sqrt(clamp(h/max(g/k2+s.rgb*a,vec3(1e-6)),0.,1.)); } oM=m; }`,A);
  let small=null,full=null; const api={on:false,marks:null,get Q(){return Q;},A,mats:{mA,mB},compile(){ if(!Q) return; const s=new THREE.Scene(); for(const m of [mA,mB]){ const o=new THREE.Mesh(g,m); o.frustumCulled=false; s.add(o); } R.compile(s,cam); },
    mist(w,dt=0){ const F=sky.U.uSkF.value,d=F.x*.001; api.on=!!Q&&w.mist>.01&&d>.0002; F.w=api.on?1:0; if(!api.on) return false; const g=sky.U.uSkG.value,low=(w.fogH||90)<20; A.uMi.value.x=g.z; A.uMi.value.y=g.y; A.uMj.value.set(g.x,low?1:.35); A.uMi.value.z-=(w.ux||0)*.35*dt; A.uMi.value.w+=(w.uy||0)*.35*dt; return true; },
    run(main,camera){ api.marks=null; if(!api.on) return null; const w=main.width,h=main.height,sw=Math.max(2,Math.ceil(w/Q.part)),sh=Math.max(2,Math.ceil(h/Q.part)); if(!full||full.width!==w||full.height!==h){ if(full){ full.dispose(); small.dispose(); } full=new THREE.WebGLRenderTarget(w,h,{count:2,type:THREE.HalfFloatType,format:THREE.RGBAFormat,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:false,generateMipmaps:false}); full.textures[1].type=THREE.UnsignedByteType; small=rt(sw,sh); }
      A.tC.value=main.textures[0]; A.tM.value=main.textures[1]; A.tD.value=main.depthTexture; A.tA.value=small.texture; A.uRs.value.set(sw,sh); A.uNF.value.set(camera.near,camera.far); A.uEyeP.value.setFromMatrixPosition(camera.matrixWorld); A.iVP.value.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse); A.uFr.value=(A.uFr.value+1)%64; quad.material=mA; R.setRenderTarget(small); R.render(sc,cam2(camera)); quad.material=mB; R.setRenderTarget(full); R.render(sc,cam); api.marks=full.textures[1]; return full.textures[0]; },
    // another level while the game runs; tell the sky as well: sky.airPass = !!air.Q
    setProfile(n){ const q=prof(n); if(q===Q) return false; Q=q; if(full){ full.dispose(); small.dispose(); full=small=null; } api.on=false; api.marks=null; if(Q&&mA.defines.NAIR!==Q.n){ mA.defines.NAIR=Q.n; mA.needsUpdate=true; } return true; },
    targets(){ return full?[full,small]:[]; },
    dispose(){ if(full){ full.dispose(); small.dispose(); full=small=null; } g.dispose(); mA.dispose(); mB.dispose(); } };
  // the passes are drawn with a camera that stands where the eye is, because SKYGL wants cameraPosition
  const cE=new THREE.Camera(); cE.matrixAutoUpdate=false; const cam2=c=>{ cE.matrix.copy(c.matrixWorld); cE.matrixWorld.copy(c.matrixWorld); cE.matrixWorldInverse.copy(c.matrixWorldInverse); return cE; };
  return api;
}
