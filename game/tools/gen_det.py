"""Tileable ground detail: chips and pebbles (cells with a random tone and a height), 2 m tile"""
import numpy as np,cv2; from PIL import Image; from scipy.spatial import cKDTree; B='/work/'; n=1024; L=2.; rng=np.random.default_rng(4)
def cells(f,jit=.9):
    m=int(round(f*L)); g=np.stack(np.meshgrid(np.arange(m),np.arange(m)),-1).reshape(-1,2)+.5+rng.uniform(-.5,.5,(m*m,2))*jit; v=rng.random(m*m); P=np.concatenate([g+np.array([i*m,j*m]) for i in(-1,0,1) for j in(-1,0,1)]); V=np.tile(v,9); X=(np.stack(np.meshgrid(np.arange(n),np.arange(n)),-1).reshape(-1,2)+.5)/n*m; d,i=cKDTree(P).query(X,k=2); return V[i[:,0]].reshape(n,n),(d[:,1]-d[:,0]).reshape(n,n)
a,ae=cells(34.); b,be=cells(17.); hb=np.clip(be*1.6,0,1); ha=np.clip(ae*1.8,0,1)
s=lambda x:cv2.GaussianBlur(x.astype(np.float32),(0,0),.7,borderType=cv2.BORDER_WRAP) if False else cv2.blur(x.astype(np.float32),(2,2))
Image.fromarray((np.clip(np.dstack([s(a),s(b),s(hb)]),0,1)*255+.5).astype(np.uint8)).save(B+'game/gdev/assets/tex/gdet.avif',quality=70,subsampling='4:4:4',speed=5); import os; print(os.path.getsize(B+'game/gdev/assets/tex/gdet.avif'))
