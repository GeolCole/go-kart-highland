"""read an asset pack back into numpy arrays"""
import gzip,json,struct,numpy as np
def read(path):
    r=gzip.decompress(open(path,'rb').read()); assert r[:4]==b'HKP1'; n=struct.unpack('<I',r[4:8])[0]; h=json.loads(r[8:8+n]); b=r[8+n:]; o={}
    for a in h['arrays']:
        t=dict(u8='u1',i8='i1',u16='<u2',i16='<i2',u32='<u4',f32='<f4')[a['type']]; c,k=a['comps'],a['count']; d=b[a['off']:a['off']+a['len']]
        if a['enc']=='raw': x=np.frombuffer(d,t).reshape(k,c)
        else:
            by=np.dtype(t).itemsize; p=np.frombuffer(d,'u1').reshape(c,by,k).astype(np.uint64); z=sum(p[:,j]<<np.uint64(8*j) for j in range(by)); q=np.where(z&np.uint64(1),-(z>>np.uint64(1)).astype(np.int64)-1,(z>>np.uint64(1)).astype(np.int64)); x=np.cumsum(q,1).T.astype(t) if by<8 else None
        if 'min' in a: lo,hi=np.array(a['min']),np.array(a['max']); x=lo+x.astype(float)/(2**(np.dtype(t).itemsize*8)-1)*(hi-lo)
        o[a['name']]=x
    return h['meta'],o
