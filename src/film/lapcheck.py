"""chase film: is the kart hidden by plants, and does the camera brush through a plant? uses tvcheck's plant sizes"""
import sys,numpy as np; sys.argv=['x']; import tvcheck as T; B=T.B; M=np.load(B+'film/lapfilm.npz'); n=len(M['t']); bad=[]; near=[]
for f in range(0,n,3):
    c=M['C'][f]; h=0; w=set()
    for z in (.3,.7,1.15):
        k=T.hidden(c,np.array([M['x'][f],M['y'][f],z])); h+=len(k)>0; w|=set(int(j) for j in k)
    if h: bad.append((f,h,[(T.SP[int(T.P[j,2])],T.P[j,:2].round(1).tolist(),round(float(T.H[j]),2)) for j in w][:3]))
    d=np.hypot(*(T.P[:,:2]-c[:2]).T)-T.R; k=np.where((d<.25)&(T.H>c[2]-.25))[0]
    if len(k): near.append((f,[(T.SP[int(T.P[j,2])],round(float(T.H[j]),2),round(float(c[2]),2),round(float(d[j]),2)) for j in k][:3]))
print('chase: frames with the kart hidden',len(bad),'of',n//3); [print(' ',b) for b in bad[:14]]
print('camera brushes plants',len(near)); [print(' ',b) for b in near[:14]]; print('camera height',M['C'][:,2].min().round(2),M['C'][:,2].max().round(2))
