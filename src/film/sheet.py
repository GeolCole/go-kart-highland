"""sheet.py out.jpg cols width prefix f1,f2,.. [film=lap] : grade single EXR frames (with glare and line) and put them on one sheet"""
import sys; sys.path.insert(0,'.'); import numpy as np,cv2; out,cols,wd,pre,fr=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4],[int(x) for x in sys.argv[5].split(',')]; kw=dict(q.split('=') for q in sys.argv[6:]); sys.argv=['comp.py','chunks=x','out=x',f"film={kw.get('film','lap')}"]
from codec import read_exr; b0=read_exr(f'{pre}{fr[0]:05d}.exr')[0]; sys.argv+=[f'w={b0.shape[1]}',f'h={b0.shape[0]}']; import comp as C, grade as G; t=[]; MC=C.cam(kw.get('motion',C.MF))
for f in fr:
    b,l,a=read_exr(f'{pre}{f:05d}.exr')
    if kw.get('line','1')=='1': b=G.ribbon(b,l,a)
    p=C.sunpos(f,MC); v=0.
    if p is not None and -C.W*.35<p[0]<C.W*1.35: s=cv2.resize(b,(160,90),interpolation=cv2.INTER_AREA)@G.LUM; x=int(np.clip(p[0]/C.W*160,3,156)); v=float(np.clip((np.median(s[0:7,max(0,x-9):x+10])-.55)/.6,0,1))
    b=C.veil(b,f,v,MC); im=G.grade(b,None,None,f)[...,::-1]; h=int(im.shape[0]*wd/im.shape[1]); im=cv2.resize(im,(wd,h),interpolation=cv2.INTER_AREA) if wd!=im.shape[1] else im.copy(); (kw.get('label','1')=='1') and cv2.putText(im,f"{f} t{float(MC['t'][f]):.1f} g{v:.1f}",(8,18),0,.5,(255,255,255),1,cv2.LINE_AA); t.append(im)
while len(t)%cols: t.append(np.zeros_like(t[0]))
cv2.imwrite(out,np.vstack([np.hstack(t[i:i+cols]) for i in range(0,len(t),cols)]),[1,93])
