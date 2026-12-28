"""The lap as TV coverage: same kart motion and clock as lapfilm.npz, other cameras. Writes tv/<shot>.npz (camera evaluated beyond the cut, so motion blur is right at both ends) and tv/edit.json.
usage: tv.py            frames of a shot are lapfilm frames (t = f/30 - 6)"""
import sys,json,os,numpy as np; B='/work/'; sys.path[:0]=[B+'film',B+'py']
import motion as M; from motion import path,head,Te,Se,FPS,PRE,LAP,gf,smooth
t=M.film_times(); d=M.state(t); d.update(M.body(t,d)); n=len(t); K=np.c_[d['x'],d['y'],np.full(n,.55)]; os.makedirs(B+'film/tv',exist_ok=True)
nz=lambda sg,seed,amp: (lambda w:w/w.std()*amp)(gf(np.random.default_rng(seed).normal(size=n+400),sg)[200:-200])
def loc(p,wob=1.):          # a point fixed to the kart, with a little engine and road vibration
    p=np.asarray(p,float); p=np.broadcast_to(p,(n,3)); c,s=np.cos(d['yaw']),np.sin(d['yaw']); br=d['body_roll']; y=p[:,1]-p[:,2]*br; return np.stack([d['x']+c*p[:,0]-s*y,d['y']+s*p[:,0]+c*y,p[:,2]+d['z']],-1)
def pan(C,lens,lag=2.,aim=(0,0,0),seed=1,shake=.0012,roll=0.):     # tripod or hand-held: follows the kart, slightly behind, with a steady hand
    C=np.broadcast_to(np.asarray(C,float),(n,3)).copy(); T=K+np.asarray(aim,float); T=gf(T,lag,axis=0) if lag else T; v=T-C; r=np.linalg.norm(v,axis=1); T=C+v+np.stack([nz(5,seed,shake),nz(5,seed+1,shake),nz(5,seed+2,shake)],-1)*r[:,None]; return C,T,np.broadcast_to(np.asarray(lens,float),(n,)).copy(),np.full(n,roll)
def mount(p,q,lens,seed=1,amp=.0022):
    C=loc(p); T=loc(q); w=np.stack([nz(1.1,seed,amp),nz(1.1,seed+1,amp),nz(1.0,seed+2,amp)],-1)*(d['v']/13)[:,None]; return C+w*.6,T+w,np.full(n,float(lens)),np.zeros(n)
def fly(a,b,t0,t1,lens,lag=6.,seed=1,aim=(0,0,0)):     # camera flies from a to b (offsets from the kart when rel) while the shot runs
    u=smooth((t-t0)/(t1-t0))[:,None]; C=np.asarray(a,float)*(1-u)+np.asarray(b,float)*u; return pan(C,lens,lag,aim,seed,.0008)
def beside(p,q,lens,seed=1):      # drone next to the kart; heading smoothed, so it floats
    h=gf(np.unwrap(d['h']),12); c,s=np.cos(h),np.sin(h); k=gf(K,5,axis=0); f=lambda a:np.stack([k[:,0]+c*a[0]-s*a[1],k[:,1]+s*a[0]+c*a[1],np.full(n,a[2])],-1); j=np.stack([nz(9,seed,.02),nz(9,seed+1,.02),nz(9,seed+2,.015)],-1); return f(p)+j,f(q),np.full(n,float(lens)),np.zeros(n)
def crane(p,z0,z1,t0,t1):      # the camera rises on a small crane while the kart goes by, so the barrier never hides it
    u=np.clip((t-t0)/(t1-t0),0,1); return np.c_[np.full(n,p[0]),np.full(n,p[1]),z0+(z1-z0)*(u*u*u*(u*(6*u-15)+10))]
z=lambda a,b,t0,t1: a+(b-a)*smooth((t-t0)/(t1-t0))
def zoom(C,p0,p1,t0,t1,lo=22,hi=170,sg=6):      # the operator keeps the kart p0 pixels wide at t0 and lets it grow to p1 at t1 (picture 1920 wide)
    r=np.linalg.norm(K-np.asarray(C,float),axis=1); return gf(np.clip((p0*(p1/p0)**np.clip((t-t0)/(t1-t0),0,1))*r/1.4/1920*36,lo,hi),sg)
SH=[ # name, from, to, film to take it from (tv = new pictures)
 ('intro',-6.,0.,'lap'),
 ('headon',0.,3.45,'tv',lambda:pan((-44.7,-15.45,1.05),zoom((-44.7,-15.45,1.05),300,860,0.,3.45,hi=230),1.5,seed=3)),
 ('t1',3.45,6.7,'lap'),
 ('nose',6.7,10.3,'tv',lambda:mount((1.42,.02,.66),(-.10,.03,.70),17.5,seed=5)),
 ('side1',10.3,13.4,'tv',lambda:beside((1.8,-4.6,1.9),(.4,0.,.55),30,seed=8)),
 ('eye1',13.4,16.45,'eye'),
 ('t6',16.45,19.05,'tv',lambda:pan((-6.4,-65.2,1.05),zoom((-6.4,-65.2,1.05),430,880,16.2,17.9),1.5,seed=11)),
 ('lap2',19.05,22.05,'lap'),
 ('wheel',22.05,25.1,'tv',lambda:mount((-.62,-.86,.38),(1.2,-.56,.27),17.,seed=14)),
 ('eye2',25.1,28.55,'eye'),
 ('t8',28.55,31.55,'tv',lambda:pan((41.2,-69.0,.98),z(34,24,28.4,30.),1.2,seed=17)),
 ('heli',31.55,35.3,'tv',lambda:fly((36.,-50.,7.4),(50.,-30.,6.2),31.3,35.6,z(30,34,31.5,35.3),seed=20)),
 ('arch',35.3,38.75,'tv',lambda:pan((38.4,18.6,.85),z(70,30,35.6,38.6),1.5,seed=23)),
 ('lap3',38.75,41.8,'lap'),
 ('side2',41.8,44.6,'tv',lambda:beside((2.6,2.9,1.35),(.1,0.,.5),27,seed=26)),
 ('t17',44.6,47.25,'tv',lambda:pan((-30.,60.5,1.55),z(38,25,44.6,46.0),1.5,seed=29)),
 ('finish',47.25,53.2,'tv',lambda:pan(crane((-43.6,31.0),.62,2.35,48.95,51.0),z(60,24,47.3,48.7)*(1-smooth((t-49.)/2.2))+70*smooth((t-49.)/2.2),1.2,seed=32)),
]
ED=[]
for q in SH:
    a,b=int(round((q[1]+PRE)*FPS)),min(int(round((q[2]+PRE)*FPS))-1,n-1); ED.append(dict(name=q[0],first=a,last=b,film=q[3]))
    if q[3]!='tv': continue
    C,T,le,ro=q[4](); R=M.look(C,T,ro); foc=np.linalg.norm(C-K,axis=1); np.savez(B+f'film/tv/{q[0]}.npz',**d,C=C,R=R,lens=le,focus=foc,LAP=LAP,PRE=PRE)
    m=slice(a,b+1); w=1.4/foc[m]*le[m]/36*1920; print(f"{q[0]:7s} frames {a}-{b} ({b-a+1})  kart distance {foc[m].min():.1f}..{foc[m].max():.1f} m  kart width in picture {w.min():.0f}..{w.max():.0f} px  pan max {np.degrees(np.abs(np.diff(np.unwrap(np.arctan2(-R[m][:,1,2],-R[m][:,0,2])))).max())*30:.0f} deg/s")
json.dump(ED,open(B+'film/tv/edit.json','w'),indent=0); print('new frames',sum(e['last']-e['first']+1 for e in ED if e['film']=='tv'),'of',n)
