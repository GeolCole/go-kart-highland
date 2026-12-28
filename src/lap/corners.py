import pickle,numpy as np,json
r=pickle.load(open('/tmp/claude-0/s/193920598711/scratchpad/work/final.pkl','rb')); X,o,dt,P=r['X'],r['out'],r['dt'],r['path']; N=len(P)
s=np.r_[0,np.cumsum(np.hypot(*np.diff(np.vstack([P,P[:1]]),axis=0).T))][:-1]; t=np.r_[0,np.cumsum(dt)][:-1]; ay=o[:,5]; v=X[:,2]*3.6
nL,nR=r['nL']-X[:,0],r['nR']-X[:,0]
segs=[];i=0
while i<N:
    if abs(ay[i])>.30:
        j=i
        while j<N and np.sign(ay[j])==np.sign(ay[i]) and abs(ay[j])>.30: j+=1
        if s[j-1]-s[i]>2: segs.append((i,j-1))
        i=j
    i+=1
for k,(a,b) in enumerate(segs):
    side='L' if ay[a]>0 else 'R'; ins=(nL if side=='L' else -nR)[a:b+1]; ap=a+int(ins.argmin()); mv=a+int(v[a:b+1].argmin())
    kap=np.abs(ay[a:b+1])*9.81/(X[a:b+1,2]**2); 
    print(f'{k+1:2d} {side} s {s[a]:.1f}-{s[b]:.1f} t {t[a]:.2f}-{t[b]:.2f} peak {abs(ay[a:b+1]).max():.2f}g  vmin {v[mv]:.1f}@{s[mv]:.0f}  apex s {s[ap]:.1f} v {v[ap]:.1f} clear {ins.min()-.685:.2f} m  Rmin {1/kap.max():.1f} m  E,N {P[ap][0]-1298000:.1f},{P[ap][1]-5003000:.1f}')
