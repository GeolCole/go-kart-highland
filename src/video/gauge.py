import numpy as np, cv2, glob; from scipy.signal import savgol_filter, medfilt
D='/tmp/claude-0/s/193920598711/scratchpad/vid/'; z=np.load(D+'dig.npz'); fs=sorted(glob.glob(D+'g30/*.jpg')); cx,cy=281-180,497-410; th=np.arange(-70,100,.25); T=np.radians(th); r=np.arange(61,76,.5); B=[]
for f in fs:
    a=cv2.imread(f).astype(np.float32); X=cx+np.outer(np.sin(T),r); Y=cy-np.outer(np.cos(T),r); s=cv2.remap(a,X.astype(np.float32),Y.astype(np.float32),cv2.INTER_LINEAR); bl=s[...,0]-s[...,2]; B.append(np.sort(bl,1)[:,-8:].mean(1))
B=np.array(B); t=np.arange(len(B))/30.; m=(t>=1.25)&(t<=60.55); B=B[m]; t=t[m]; vd=np.interp(t,z['t'],z['v'])
out=[]
for b,v0 in zip(B,vd):
    b=cv2.GaussianBlur(b[None],(9,1),1.5)[0]; p0=-20.8+(v0-30)*5.17; w=np.where(np.abs(th-p0)<9)[0]; k=8; g=b[w]-b[np.minimum(w+k,len(b)-1)]; out.append(th[w[g.argmax()]]+1.0)
p=medfilt(np.array(out),7); A=np.c_[p,np.ones_like(p)]; c=None; ok=np.ones(len(p),bool)
for _ in range(4): c,*_=np.linalg.lstsq(A[ok],vd[ok]+0*vd[ok],rcond=None); e=A@c-vd; ok=np.abs(e)<1.2
v=A@c; print('km/h per degree',round(c[0],4),'offset',round(c[1],2),'residual sd',round(float(e[ok].std()),2),'outliers',int((~ok).sum())); v=np.where(ok,v,np.nan); i=np.arange(len(v)); v=np.interp(i,i[ok],v[ok]); vs=savgol_filter(v,15,2); np.savez(D+'speed30.npz',t=t,v=vs,raw=v)
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
fig,ax=plt.subplots(2,1,figsize=(16,8)); ax[0].plot(z['t'],z['v'],'.',ms=4); ax[0].plot(t,vs,lw=1); ax[0].grid(); ax[0].set_xticks(range(0,62,2)); ac=np.gradient(vs/3.6,t); ax[1].plot(t,savgol_filter(ac,21,2),lw=1); ax[1].grid(); ax[1].set_xticks(range(0,62,2)); ax[1].set_ylim(-5,3); plt.tight_layout(); plt.savefig(D+'speed.png',dpi=80)
