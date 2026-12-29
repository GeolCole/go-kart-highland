"""Where water stands after rain. Prints the lines PUDDLES for src/ground.js (a check picture comes from work/weather/lowpic.mjs).
The places are chosen by hand: dark marks on the concrete of the aerial photo, low corners at the slab joints as they are drawn in the game, along the tyre walls, before the arch, at the pit mouth.
None lies on the driving line. usage: venv/bin/python game/tools/puddles.py   (needs work/near_dump.npz and work/track_line.json: node game/tools/track_line.mjs)"""
import numpy as np, cv2, json
B='/work/game/'; X0,Y0,R=-70.,-80.,.1; w,h=1400,1560
D=np.load(B+'work/near_dump.npz'); g=lambda k:D['CONCRETE_TRACK|'+k]; V=g('V')[:,:2]; T=g('T'); G=json.load(open(B+'work/track_line.json')); PX,PY,PV=[np.array(a) for a in G['plan']]; N=len(PX)
# x, y, half length along the track, half width, depth 0..1 of the deepest place, joint: +1 / -1 = the deep slab lies behind / before the joint in driving direction, 0 = no joint, name
P=[(-43.6,22.4,2.3,.75,.80,0,'pit mouth, between concrete and asphalt'),(-39.75,1.6,3.3,.85,.70,0,'left wall at the end of the straight'),(-6.6,28.0,1.5,.95,.80,1,'corner of a slab, top of the first loop'),
   (-9.35,-34.7,2.1,1.1,1.0,1,'wide place on the right'),(7.1,-61.15,1.8,1.0,.90,1,'outside of the bend at the bottom, along the joint'),(14.6,-49.2,2.4,.95,.78,1,'inside, after the bend'),
   (29.7,-3.9,1.5,.9,.72,-1,'top of the second loop'),(32.2,-36.2,2.4,.75,.62,1,'right wall on the way down'),(47.0,-75.0,1.9,1.15,.92,1,'lowest place in the south'),
   (49.1,-43.4,2.0,1.4,1.0,0,'pocket on the left'),(66.0,-38.6,1.6,.85,.58,0,'right wall'),(56.95,-6.9,1.7,.8,.68,1,'before the arch'),(-16.5,56.7,1.6,.95,.82,-1,'dark mark on the photo'),(-40.2,56.2,2.1,.95,.88,0,'asphalt before the start')]
ti=np.full((h,w),-1,np.int32); Q=np.round((V-[X0,Y0])/R*16-8).astype(np.int32)
for i,t in enumerate(T): cv2.fillConvexPoly(ti,Q[t],int(i),shift=4)
gx,gy=np.meshgrid(X0+(np.arange(w)+.5)*R,Y0+(np.arange(h)+.5)*R)
def ras(a):
    o=np.full(ti.shape,np.nan,np.float32); k=ti>=0; t=T[ti[k]]; p=np.stack([gx[k],gy[k]],1); A,B_,C=V[t[:,0]],V[t[:,1]],V[t[:,2]]; d=(B_-A)[:,0]*(C-A)[:,1]-(B_-A)[:,1]*(C-A)[:,0]; d=np.where(np.abs(d)<1e-9,1e-9,d)
    u=np.clip(((p-A)[:,0]*(C-A)[:,1]-(p-A)[:,1]*(C-A)[:,0])/d,0,1); v=np.clip(((B_-A)[:,0]*(p-A)[:,1]-(B_-A)[:,1]*(p-A)[:,0])/d,0,1); o[k]=a[t[:,0]]*(1-u-v)+a[t[:,1]]*u+a[t[:,2]]*v; return o
ju,jw,js,jn,ed=[ras(g(k)) for k in ('ju','jw','js','jn','edge')]; u=ju+jn*.20/jw; fr=np.abs(u-np.floor(u)-.5); d1=(.5-fr)*jw; d2=np.abs(jn-.15)+(np.mod(js/41.,1)>.55)*9.; dj=np.fmin(d1,d2)
rows=[]
for k,(x,y,a,b,dp,side,name) in enumerate(P):
    i=int(np.argmin((PX-x)**2+(PY-y)**2)); j=(i+1)%N; hd=np.arctan2(PY[j]-PY[i],PX[j]-PX[i]); n=-(x-PX[i])*np.sin(hd)+(y-PY[i])*np.cos(hd); ja=jo=0.
    if side:   # nearest cross joint within 3 m: its direction and how far it is from the middle of the puddle
        m=(gx-x)**2+(gy-y)**2<9.; m&=np.isfinite(u); m&=d1<.06; c=(gx[m]-x)*np.cos(hd)+(gy[m]-y)*np.sin(hd); q=(c<0) if side>0 else (c>0); p=np.stack([gx[m][q],gy[m][q]],1); cc=p.mean(0); e=np.linalg.svd(p-cc,full_matrices=False)[2][0]; nn=np.array([-e[1],e[0]]); nn*=np.sign(nn@(np.array([x,y])-cc)); ja=np.degrees(np.arctan2(nn[1],nn[0])); jo=nn@(cc-[x,y]); q=-.55*a-jo; x,y=x+nn[0]*q,y+nn[1]*q; jo=-.55*a; i=int(np.argmin((PX-x)**2+(PY-y)**2)); j=(i+1)%N; hd=np.arctan2(PY[j]-PY[i],PX[j]-PX[i]); n=-(x-PX[i])*np.sin(hd)+(y-PY[i])*np.cos(hd)     # the middle lies half a length behind the joint: one straight shore
    rows.append((round(float(x),2),round(float(y),2),round(float(np.degrees(hd)))%360,a,b,dp,round(float(ja))%360,round(float(jo),2) if side else -9)); clear=abs(n)-b; print(f'{name:52s} station {G["L"]*i/N:5.0f}  {"left" if n>0 else "right"} of the line {abs(n):.1f} m, edge {clear:.1f} m away, joint {jo:.2f}')
print('export const PUDDLES = ['+', '.join('['+', '.join(f'{v:g}' for v in r)+']' for r in rows)+'];')
