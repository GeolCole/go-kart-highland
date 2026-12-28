# co-register the surveys to the 2023-24 0.1 m urban ortho via patchwise phase correlation / ECC
import rasterio,numpy as np,cv2,glob,sys
sys.path.insert(0,'py'); from crop import crop
x0,y0,x1,y1=1298230,5003310,1298430,5003500; res=0.1
ref=crop(sorted(glob.glob('geo/a2023_*.tif')),x0,y0,x1,y1,res)
g0=cv2.cvtColor(ref,cv2.COLOR_RGB2GRAY).astype(np.float32)
for n in ['b2020','b2025','b2026']:
    b=crop([f'geo/{n}.tif'],x0,y0,x1,y1,res); g1=cv2.cvtColor(b,cv2.COLOR_RGB2GRAY).astype(np.float32)
    # high-pass
    hp=lambda g: cv2.GaussianBlur(g,(0,0),1.5)-cv2.GaussianBlur(g,(0,0),12)
    A,B=hp(g0),hp(g1); P=400; out=[]
    for i in range(0,A.shape[0]-P+1,200):
        for j in range(0,A.shape[1]-P+1,200):
            w=cv2.createHanningWindow((P,P),cv2.CV_32F)
            (dx,dy),r=cv2.phaseCorrelate(A[i:i+P,j:j+P],B[i:i+P,j:j+P],w)
            if r>0.08: out.append((dx*res,-dy*res,r,x0+(j+P/2)*res,y1-(i+P/2)*res))
    o=np.array(out); print(n,'patches',len(o),'median shift E,N (m)',np.round(np.median(o[:,:2],0),3),'MAD',np.round(np.median(abs(o[:,:2]-np.median(o[:,:2],0)),0),3))
