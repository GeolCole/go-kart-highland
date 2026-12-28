"""Every frame of one film: speed, margins, clear middle, jumps, and the exact frame of every snap."""
import sys,time; sys.path.insert(0,'/work/film'); import hud as H,numpy as np
v=sys.argv[1]; H.load(view=v); N=H.N; T0=time.time(); prev=None; x0=y0=9999; x1=y1=0; mid=0; J={k:np.zeros(N) for k in ('clock','callout','stack','map')}
B={'clock':(40,40,500,400),'callout':(530,40,1390,240),'stack':(1500,500,1880,1040),'map':(30,690,360,1040)}; am=np.zeros(N); rd=np.zeros(N); bl=np.zeros(N); tile=np.zeros(N,int)
cols=[np.array(c,np.int16) for c in (H.BLUE,H.AMBER,H.RED)]
A0,A1=(int(sys.argv[2]),int(sys.argv[3])) if len(sys.argv)>3 else (0,N)
for f in range(A0,min(A1,N)):
    a=H.draw(f); al=a[:,:,3]; mid=max(mid,int((al[330:1080,450:1470]>0).sum())); ys=np.flatnonzero((al>40).any(1)); xs=np.flatnonzero((al>40).any(0))
    if len(ys): x0,x1,y0,y1=min(x0,xs[0]),max(x1,xs[-1]),min(y0,ys[0]),max(y1,ys[-1])
    pm=(a[::2,::2,:3].astype(np.float32)*(al[::2,::2,None]/255.))
    if prev is not None:
        for k,(p,q,r,s) in B.items(): J[k][f]=np.abs(pm[q//2:s//2,p//2:r//2]-prev[q//2:s//2,p//2:r//2]).mean()
    prev=pm; c=a[56:200,552:1368,:3].astype(np.int16)[::4,::4]; ok=al[56:200,552:1368][::4,::4]>250
    bl[f],am[f],rd[f]=[float(((np.abs(c-q).max(2)<6)&ok).mean()) for q in cols]
    t=a[int(1026-96-194-214)+10,1540,:3].astype(np.int16); tile[f]=int(np.argmin([np.abs(t-q).sum() for q in cols])) if al[532,1540]>250 else -1
dt=time.time()-T0; print(v,'frames',A0,A1,'%.1f per second'%((min(A1,N)-A0)/dt),'| drawn area x %d..%d y %d..%d'%(x0,x1,y0,y1),'| pixels in the clear middle:',mid)
for m in [q for q in H.MARKS if A0<q["F"]-2 and q["G"]+4<A1]:
    F,G=m['F'],m['G']; s=f"mark {m['n']}: thr {H.THR[F-1]:.3f} -> {H.THR[F]:.3f} at frame {F}; amber share {am[F-1]:.2f} -> {am[F]:.2f} -> {am[F+3]:.2f}"
    if m['brake']: s+=f" | brake {H.BRK[m['B']-1]:.3f} -> {H.BRK[m['B']]:.3f} at {m['B']}; red {rd[m['B']-1]:.2f} -> {rd[m['B']]:.2f} -> {rd[m['B']+3]:.2f}; off at {m['E']}: red {rd[m['E']-1]:.2f} -> {rd[m['E']]:.2f}"
    print(s+f" | full thr {H.THR[G-1]:.3f} -> {H.THR[G]:.3f} at {G}; blue {bl[G-1]:.2f} -> {bl[G]:.2f} -> {bl[G+3]:.2f}")
ev=sorted({q for m in H.MARKS for q in (m['F'],m['B'],m['E'],m['G']) if q}); near=lambda f,w=4:any(0<=f-e<=w for e in ev)
for k in J:
    o=[(round(float(J[k][f]),2),f) for f in np.argsort(-J[k]) if not (k in('callout','stack') and near(f))][:6]; print('biggest steps outside the snaps,',k,o)
np.savez('/work/film/hud/check_%s.npz'%v,**J)
