"""csheet.py out.jpg cols width prefix f1,f2,.. w h [film=lap|eye] [motion=npz] [line=1] [crop=x0,y0,x1,y1 fractions] : graded frames taken from the encoded parts"""
import sys,glob,re; sys.path.insert(0,'.'); import numpy as np,cv2
out,cols,wd,pre=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]; fr=[]
for q in sys.argv[5].split(','):
    if '-' in q: a,b=q.split('-'); b,_,c=b.partition(':'); fr+=list(range(int(a),int(b)+1,int(c or 1)))
    else: fr.append(int(q))
w,h=int(sys.argv[6]),int(sys.argv[7]); kw=dict(q.split('=',1) for q in sys.argv[8:]); sys.argv=['comp.py',f'chunks={pre}','out=x',f"film={kw.get('film','lap')}",f'w={w}',f'h={h}']
import comp as C, grade as G; MC=C.cam(kw.get('motion',C.MF)); P=[(int(m.group(1)),int(m.group(2)),m.string[:-6]) for m in (re.search(r'_(\d+)_(\d+)_b\.mkv$',f) for f in glob.glob(pre+'*_b.mkv'))]; T={}
for a,b,p in P:
    want={f for f in fr if a<=f<=b}
    if not want: continue
    R_=G.read(p,w,h)
    for i,(x,l,al) in enumerate(R_):
        f=a+i
        if f>max(want): R_.close(); break
        if f not in want: continue
        if kw.get('line','1')=='1' and l is not None: x=G.ribbon(x,l,al)
        q=C.sunpos(f,MC); v=0.
        if q is not None and -C.W*.35<q[0]<C.W*1.35: s=cv2.resize(x,(160,90),interpolation=cv2.INTER_AREA)@G.LUM; k=int(np.clip(q[0]/C.W*160,3,156)); v=float(np.clip((np.median(s[0:7,max(0,k-9):k+10])-.55)/.6,0,1))
        im=G.grade(C.veil(x,f,v,MC),None,None,f)[...,::-1]
        if 'crop' in kw: c=[float(z) for z in kw['crop'].split(',')]; im=im[int(c[1]*h):int(c[3]*h),int(c[0]*w):int(c[2]*w)]
        hh=int(im.shape[0]*wd/im.shape[1]); im=cv2.resize(im,(wd,hh),interpolation=cv2.INTER_AREA if wd<im.shape[1] else cv2.INTER_CUBIC); cv2.putText(im,f"{f} t{float(MC['t'][f]):.2f}",(6,16),0,.45,(255,255,255),1,cv2.LINE_AA); T[f]=im
fr=[f for f in fr if f in T]; t=[T[f] for f in fr]
while len(t)%cols: t.append(np.zeros_like(t[0]))
cv2.imwrite(out,np.vstack([np.hstack(t[i:i+cols]) for i in range(0,len(t),cols)]),[1,92]); print(len(fr),'frames',fr[:3],'..')
