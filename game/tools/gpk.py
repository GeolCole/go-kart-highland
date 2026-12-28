"""Asset pack: gzip( 'HKP1' u32 headerlen, json header, payload ). Integer arrays are delta coded per component and split into byte planes, which gzip then shrinks well."""
import numpy as np, json, gzip, struct
class Pack:
    def __init__(s,**meta): s.meta=meta; s.a=[]; s.b=[]; s.off=0
    def add(s,name,x,delta=True,**kw):
        x=np.asarray(x); x=x.reshape(len(x),-1); t={'uint8':'u8','int8':'i8','uint16':'u16','int16':'i16','uint32':'u32','float32':'f32'}[x.dtype.name]; n,c=x.shape
        if t=='f32': d=x.astype('<f4').tobytes(); enc='raw'
        elif not delta: d=x.tobytes(); enc='raw'
        else:
            bits=x.dtype.itemsize*8; u=x.astype(np.int64); q=np.diff(u,axis=0,prepend=0); m=1<<bits; q=((q+m//2)%m)-m//2; z=np.where(q>=0,q*2,-q*2-1).astype(np.uint64); pl=[((z[:,j]>>np.uint64(8*b))&np.uint64(255)).astype(np.uint8) for j in range(c) for b in range(bits//8)]; d=np.concatenate(pl).tobytes() if n else b''; enc='dz'
        s.a.append(dict(name=name,type=t,comps=c,count=n,off=s.off,len=len(d),enc=enc,**kw)); s.b.append(d); s.off+=len(d); return s
    def quant(s,name,x,bits=16,lo=None,hi=None):
        """float array -> unsigned integers over its own range; the range goes into the header"""
        x=np.asarray(x,np.float64).reshape(len(x),-1); lo=x.min(0) if lo is None else np.asarray(lo,float); hi=x.max(0) if hi is None else np.asarray(hi,float); r=np.maximum(hi-lo,1e-9); q=np.clip(np.round((x-lo)/r*(2**bits-1)),0,2**bits-1).astype(np.uint16 if bits>8 else np.uint8); return s.add(name,q,min=np.round(lo,6).tolist(),max=np.round(lo+r,6).tolist())
    def save(s,path):
        h=json.dumps(dict(meta=s.meta,arrays=s.a),separators=(',',':')).encode(); h+=b' '*((4-len(h)%4)%4); raw=b'HKP1'+struct.pack('<I',len(h))+h+b''.join(s.b); z=gzip.compress(raw,9,mtime=0); open(path,'wb').write(z); print(f'{path.split("/")[-1]}: {len(raw)/1e6:.2f} MB raw, {len(z)/1e6:.2f} MB packed'); return len(z)
def oct8(n):
    """unit normals -> two signed bytes, octahedral"""
    n=np.asarray(n,float); n=n/np.maximum(np.linalg.norm(n,axis=1)[:,None],1e-9); p=n[:,:2]/np.abs(n).sum(1)[:,None]; sg=np.where(p>=0,1,-1); p=np.where(n[:,2:3]<0,(1-np.abs(p[:,::-1]))*sg,p); return np.round(p*127).astype(np.int8)
def order(V,T):
    """triangles and vertices in spatial order: small deltas and good vertex cache use"""
    c=V[T].mean(1); lo,hi=V.min(0),V.max(0); q=((c-lo)/np.maximum(hi-lo,1e-9)*1023).astype(np.int64)
    def sp(x): x=(x|(x<<16))&0x030000FF; x=(x|(x<<8))&0x0300F00F; x=(x|(x<<4))&0x030C30C3; return (x|(x<<2))&0x09249249
    k=sp(q[:,0])|(sp(q[:,1])<<1)|(sp(q[:,2])<<2); T=T[np.argsort(k,kind='stable')]; f=T.ravel(); u,first=np.unique(f,return_index=True); o=u[np.argsort(first)]; mp=np.full(len(V),-1,np.int64); mp[o]=np.arange(len(o)); return o,mp[T]
