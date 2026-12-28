import numpy as np,glob,sys; from scipy.signal import savgol_filter,medfilt; sys.path.insert(0,'../py'); from plandata import *
D='/tmp/claude-0/s/193920598711/scratchpad/vid/'; o=np.vstack([np.load(D+f'yaws_{k}.npy') for k in (8,21,34,47)]); T=o[:,0]; y=o[:,1]; ok=np.isfinite(y)&(o[:,3]>15); y=np.interp(T,T[ok],y[ok]); y=medfilt(y,7); psi=np.r_[0,np.cumsum((y[1:]+y[:-1])/2*np.diff(T))]
fit={float(f[-9:-4]):float(np.load(f)[0]) for f in glob.glob('/tmp/claude-0/s/193920598711/scratchpad/scene/backdrop/work/lap_t0*.npy')}; k=sorted(fit); w=lambda a:(a+180)%360-180
print('turn between known headings: skyline / clouds'); [print(f'{a}->{b}: {w(fit[b]-fit[a]):.0f} / {np.interp(b,T,psi)-np.interp(a,T,psi):.0f}',end=' ; ') for a,b in zip(k,k[1:])]
print('\nwhole lap 8.2 -> 61.4:',round(np.interp(min(61.4,T[-1]),T,psi)-np.interp(8.2,T,psi),1),'median features',np.median(o[:,3]),'poor frames',int((~ok).sum())); np.savez(D+'yaws.npz',t=T,r=y,psi=psi)
