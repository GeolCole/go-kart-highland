"""Film grade as a 3D table: scene-linear (after exposure and white balance) in log space -> display sRGB. Spatial steps (bloom, vignette, sharpening, grain) live in the post shader."""
import sys,numpy as np; B='/work/'; sys.path.insert(0,B+'film'); import grade as G
N=48; LO,HI=-10.,6.5; OFF=2.**LO      # y=(log2(x+OFF)-LO)/(HI-LO)
g=np.linspace(0,1,N,dtype=np.float64); x=2.**(g*(HI-LO)+LO)-OFF; b,gg,r=np.meshgrid(x,x,x,indexing='ij'); X=np.stack([r,gg,b],-1).reshape(1,-1,3).astype(np.float32)
import inspect,cv2; Q={k:v.default for k,v in inspect.signature(G.grade).parameters.items() if v.default is not inspect._empty}; print({k:Q[k] for k in('ev','wb','sat','con','bp','sat2','yg','gr','vg','sharp','bl')})
def fin(y,sat=Q['sat'],con=Q['con'],bp=Q['bp'],sat2=Q['sat2'],yg=Q['yg']):
    L=(y@G.LUM)[...,None]; y=L+(y-L)*sat; sh=np.clip(1-L*2.2,0,1); hi=np.clip((L-.45)*1.8,0,1); y=y+sh*np.array([-.006,.000,.010],np.float32)+hi*np.array([.012,.004,-.012],np.float32)
    y=np.clip((y-bp)/(1-bp),0,1); y=y+(y*y*(3-2*y)-y)*con; L=(y@G.LUM)[...,None]; y=np.clip(L+(y-L)*sat2,0,1)
    if yg: h=cv2.cvtColor(y.astype(np.float32),cv2.COLOR_RGB2HSV); h[...,1]*=1-yg*np.clip(1-np.abs(h[...,0]-75)/55,0,1); y=cv2.cvtColor(h,cv2.COLOR_HSV2RGB)
    return np.clip(y,0,1)
y=fin(G.view(X))[0].reshape(N,N,N,3); (y*65535+.5).astype('<u2').tofile(B+'game/work/lut48.u16'); np.save(B+'game/work/lut48.npy',y.astype(np.float32))
# check: random colours through the table against the direct path
from scipy.ndimage import map_coordinates as mc
rng=np.random.default_rng(1); t=(2.**rng.uniform(-7,3.5,(20000,1))*np.clip(rng.normal(1,.35,(20000,3)),.05,3)).astype(np.float32); u=(np.log2(t+OFF)-LO)/(HI-LO)*(N-1); q=np.stack([mc(y[...,c],[u[:,2],u[:,1],u[:,0]],order=1) for c in range(3)],-1); d=fin(G.view(t[None]))[0]; e=np.abs(q-d); print('table error mean %.4f p99 %.4f max %.4f'%(e.mean(),np.percentile(e,99),e.max()))
for v in (.05,.18,.4,1,3,10): print(v,(fin(G.view(np.full((1,1,3),v,np.float32)))[0,0]*255).round(1))
