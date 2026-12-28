// Reader for the HKP1 asset packs written by tools/gpk.py
const TA={u8:Uint8Array,i8:Int8Array,u16:Uint16Array,i16:Int16Array,u32:Uint32Array,f32:Float32Array}, BY={u8:1,i8:1,u16:2,i16:2,u32:4,f32:4};
export async function gunzip(buf){
  const u=new Uint8Array(buf,0,2); if(u[0]!==0x1f||u[1]!==0x8b) return buf;
  return await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export async function readPack(buf){
  buf=await gunzip(buf); const dv=new DataView(buf), hl=dv.getUint32(4,true), h=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,8,hl))), base=8+hl, out={meta:h.meta,a:{},i:{}};
  for(const q of h.arrays){
    const n=q.count,c=q.comps,by=BY[q.type]; let x;
    if(q.enc==='raw'){ x=new TA[q.type](buf.slice(base+q.off,base+q.off+q.len)); }
    else{
      x=new TA[q.type](n*c); const s=new Uint8Array(buf,base+q.off,q.len);
      for(let j=0;j<c;j++){
        let v=0; const p0=j*by*n;
        if(by===1) for(let i=0,o=j;i<n;i++,o+=c){ const z=s[p0+i]; v+=(z&1)?-((z+1)>>1):(z>>1); x[o]=v; }
        else if(by===2){ const p1=p0+n; for(let i=0,o=j;i<n;i++,o+=c){ const z=s[p0+i]|(s[p1+i]<<8); v+=(z&1)?-((z+1)>>1):(z>>1); x[o]=v; } }
        else { const p1=p0+n,p2=p1+n,p3=p2+n; for(let i=0,o=j;i<n;i++,o+=c){ const z=(s[p0+i]|(s[p1+i]<<8)|(s[p2+i]<<16)|(s[p3+i]<<24))>>>0; v+=(z&1)?-((z+1)/2):(z/2); x[o]=v; } }
      }
    }
    out.a[q.name]=x; out.i[q.name]=q;
  }
  // float copy of a quantised array
  out.f=(name)=>{ const q=out.i[name],x=out.a[name]; if(!q.min) return Float32Array.from(x); const m=q.type==='u8'?255:65535,c=q.comps,r=new Float32Array(x.length); for(let i=0;i<x.length;i++){ const j=i%c; r[i]=q.min[j]+(q.max[j]-q.min[j])*x[i]/m; } return r; };
  return out;
}
export const half=(()=>{ const f=new Float32Array(1),u=new Uint32Array(f.buffer); return v=>{ f[0]=v; const x=u[0],s=(x>>16)&0x8000; let e=((x>>23)&255)-112,m=x&0x7fffff; if(e<=0){ if(e<-10) return s; m=(m|0x800000)>>(1-e); return s|((m+0x1000)>>13); } if(e>=31) return s|0x7bff; const r=s|(e<<10)|(m>>13); return (m&0x1000)?r+1:r; }; })();
