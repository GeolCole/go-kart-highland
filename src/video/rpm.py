"""Engine speed from the sound: one gear, so engine note = road speed. Track a harmonic comb with dynamic programming."""
import numpy as np, scipy.io.wavfile as w, scipy.signal as s
D='/tmp/claude-0/s/193920598711/scratchpad/vid/'; fs,a=w.read(D+'a.wav'); a=a.astype(float)/32768
d=s.decimate(a,20,ftype='fir'); f0=fs/20; hop=64; nps=640; f,t,S=s.spectrogram(d,f0,nperseg=nps,noverlap=nps-hop,nfft=8192,window='hann'); P=10*np.log10(S+1e-12)
P=P-s.medfilt2d(P[::4],(41,1)).repeat(4,0)[:len(P)]; P=np.clip(P,0,14)
z=np.load(D+'dig.npz'); vg=np.interp(t,z['t'],z['v'])
c=np.arange(38,80,.1)                                                # crank order-1 candidates (Hz)
wt={1:1,2:.6,2.5:.5,3:1,3.5:.6,4:1.2,4.5:.6,5:1.4,5.5:.5,6:.8,7:.7}
E=np.zeros((len(c),len(t)))
for o,q in wt.items(): i=np.round(c*o/(f[1]-f[0])).astype(int); E+=q*P[np.minimum(i,len(f)-1)]
k=73./47.6; pr=-((c[:,None]-k*vg[None])/4.5)**2*2.0; E2=E/E.std()+pr
# DP
n=len(c); mx=6; B=np.zeros((n,len(t)),int); C=E2[:,0].copy()
for j in range(1,len(t)):
    best=np.full(n,-1e9); bi=np.zeros(n,int)
    for sft in range(-mx,mx+1):
        q=np.full(n,-1e9); 
        if sft>=0: q[sft:]=C[:n-sft]
        else: q[:sft]=C[-sft:]
        q=q-.12*abs(sft); m=q>best; best[m]=q[m]; bi[m]=np.arange(n)[m]-sft
    B[:,j]=bi; C=best+E2[:,j]
p=np.zeros(len(t),int); p[-1]=C.argmax()
for j in range(len(t)-1,0,-1): p[j-1]=B[p[j],j]
r=c[p]; np.savez(D+'rpm.npz',t=t,hz=r)
# lag between sound and GPS speed
R=lambda x: np.interp(x,t,s.savgol_filter(r,9,2)); T=np.arange(3,56,.1); V=np.interp(T,z['t'],z['v'])
best=[]
for lag in np.arange(-.5,2.01,.1):
    A=np.c_[R(T-lag)]; g=(A[:,0]@V)/(A[:,0]@A[:,0]); best.append((np.std(A[:,0]*g-V),lag,g))
b=min(best); print('GPS lags the sound by',round(b[1],2),'s; km/h per Hz',round(b[2],4),'residual',round(b[0],2)); 
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
fig,ax=plt.subplots(2,1,figsize=(18,11)); ax[0].pcolormesh(t,f[:2800:2],P[:2800:2],cmap='inferno',shading='auto'); 
for o in (1,3,4,5): ax[0].plot(t,r*o,'c',lw=.5)
ax[0].set_xlim(0,65); ax[1].plot(z['t'],z['v'],'.'); ax[1].plot(t,r*b[2],lw=1); ax[1].plot(t+b[1],r*b[2],lw=.6); ax[1].grid(); ax[1].set_xticks(range(0,66,2)); ax[1].set_xlim(0,65); ax[1].set_ylim(24,52); plt.tight_layout(); plt.savefig(D+'rpm.png',dpi=70)
