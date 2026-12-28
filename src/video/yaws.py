"""Turn rate from the picture: track sky and hills between frames 1/30 s apart, convert to rays with the fitted camera, solve the rotation."""
import numpy as np, cv2, sys, glob
sys.path.insert(0,'/tmp/claude-0/s/193920598711/scratchpad/scene/backdrop'); from camfit import unproject
D='/tmp/claude-0/s/193920598711/scratchpad/vid/'; a,b=float(sys.argv[1]),float(sys.argv[2]); W,H=1054,592
fit={float(f[-9:-4]):np.load(f) for f in glob.glob('/tmp/claude-0/s/193920598711/scratchpad/scene/backdrop/work/lap_t0*.npy')}; tk=np.array(sorted(fit)); PR=np.array([fit[k][1:3] for k in tk]); cv2.setNumThreads(1)
def rays(p,pit,rol):
    az,el=unproject((0.,pit,rol,387.,.07,.918),p[:,0],p[:,1],W,H); az,el=np.radians(az),np.radians(el); return np.c_[np.sin(az)*np.cos(el),np.sin(el),np.cos(az)*np.cos(el)]
out=[]; i0,i1=int(a*30)+1,int(b*30)+1; prev=cv2.imread(D+f'f30/{i0:05d}.jpg',0)
def sky(a):
    b=cv2.GaussianBlur(a,(5,5),0).astype(float); ref=np.percentile(b[8:60,14:1040],30); dark=b<.62*ref; dark[:8]=False; gy=np.abs(np.gradient(b,axis=0))>14; bad=dark|gy; bad[:20]=False; first=np.where(bad.any(0),bad.argmax(0),300); first=cv2.erode(first.astype(np.float32)[None],np.ones((1,25)))[0]; m=np.zeros_like(a); yy=np.arange(a.shape[0])[:,None]; m[(yy<first[None]-12)&(yy>8)&(yy<275)]=255; m[:,:14]=0; m[:,1040:]=0; return m
for i in range(i0+1,i1+1):
    cur=cv2.imread(D+f'f30/{i:05d}.jpg',0); t=(i-1.5)/30.; g=cv2.createCLAHE(3,(8,4)); A,B=(g.apply(prev),g.apply(cur)); p=cv2.goodFeaturesToTrack(A,260,.003,10,mask=sky(prev),blockSize=9)
    if p is None: out.append((t,np.nan,np.nan,0)); prev=cur; continue
    q,st,er=cv2.calcOpticalFlowPyrLK(A,B,p,None,winSize=(31,31),maxLevel=3); r,s2,_=cv2.calcOpticalFlowPyrLK(B,A,q,None,winSize=(31,31),maxLevel=3); ok=(st[:,0]==1)&(s2[:,0]==1)&(np.abs(r-p).max((1,2))<.6); p,q=p[ok,0],q[ok,0]
    pit,rol=np.interp(t,tk,PR[:,0]),np.interp(t,tk,PR[:,1])
    if len(p)<12: out.append((t,np.nan,np.nan,len(p))); prev=cur; continue
    X,Y=rays(p,pit,rol),rays(q,pit,rol); w=np.ones(len(X))
    for _ in range(8):
        C=(X*w[:,None]).T@Y; U,S,Vt=np.linalg.svd(C); R=Vt.T@np.diag([1,1,np.sign(np.linalg.det(Vt.T@U.T))])@U.T; e=np.degrees(np.linalg.norm(Y-X@R.T,axis=1)); sc=max(1.48*np.median(e),.02); w=1/(1+(e/(2*sc))**2)
    rv=cv2.Rodrigues(R)[0][:,0]; out.append((t,-np.degrees(rv[1])*30,float(np.median(e)),len(p))); prev=cur       # scene turning left (-y rotation in x-right,y-up,z-fwd) = kart turning right
np.save(D+f'yaws_{a:.0f}.npy',np.array(out)); o=np.array(out); print(a,b,'median residual deg',np.nanmedian(o[:,2]).round(3),'features',np.median(o[:,3]),'nan',np.isnan(o[:,1]).sum())
