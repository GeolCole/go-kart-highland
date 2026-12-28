"""Log encoding shared by the render machines and the finishing script. Scene-linear <-> 10-bit log; EXR reading."""
import numpy as np
LO,HI=-8.0,5.5
def enc(x): return np.clip((np.log2(np.maximum(x,0)+2.**LO)-LO)/(HI-LO),0,1)
def dec(y): return np.maximum(2.**(y*(HI-LO)+LO)-2.**LO,0)
def read_exr(p):
    """beauty, line colour, line opacity. Every layer is its own part of the file."""
    import OpenEXR
    with OpenEXR.File(p,separate_channels=True) as f:
        g={}
        for q in f.parts:
            for k,v in q.channels.items(): k=k.split('.',1)[1] if k.count('.')>1 else k; g[k]=np.asarray(v.pixels,np.float32)
    st=lambda n: np.stack([g[f'{n}.{q}'] for q in 'RGB'],-1); al=[v for k,v in g.items() if k.startswith('LINEA.')]
    return st('Combined'),(st('LINE') if 'LINE.R' in g else None),(al[0] if al else None)
