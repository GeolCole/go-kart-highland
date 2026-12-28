"""Independent simulator (no optimiser code): what happens on the plan's line if you refuse to lift at T1/T2/T7/T10?"""
import sys; sys.path.insert(0,'/tmp/claude-0/s/193920598711/scratchpad/py')
from verify import *
names=['T1','T2','T5-6','T7','T8','T10','T16-17']
for mu in (1.295,1.35,1.40):
    q=par.copy(); q[0]=220.; q[5]=mu; b,l0=run(XY,S,L,th,hd,Dref,Rref,Vref,vyr,EV,q,1,0.,0,.03); print(f'mu {mu} plan driven: lap {b[-1]:.2f} max off-line {np.abs(l0[:,2]).max():.2f} m')
    for k in (0,1,3,5):
        e=np.delete(EV,k,0); o,l=run(XY,S,L,th,hd,Dref,Rref,Vref,vyr,e,q,1,0.,0,.03); w=np.where((l[:,1]>EV[k,0]-5)&(l[:,1]<EV[k,1]+40))[0]; i=w[np.abs(l[w,2]).argmax()]; done=o[-1]>30
        print(f'   flat at {names[k]:4s} drifts {abs(l[i,2]):.2f} m off the line at s {l[i,1]:.0f} (speed {l[i,3]*3.6:.0f}), front slip {np.degrees(abs(l[w,6])).max():.0f} deg steer; ', f'lap {o[-1]:.2f}, cost {o[-1]-b[-1]:+.2f} s' if done else 'hits the wall / spins')
