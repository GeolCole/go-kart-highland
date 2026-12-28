"""Refine where on the track each video frame was taken: match the measured heading with the track direction, distance from the speedo."""
import numpy as np, sys; from scipy.optimize import least_squares; sys.path.insert(0,'../py'); from plandata import *
z=np.load('yaws.npz'); T=z['t']; psi=z['psi']*1.03; psi=186.7+(psi-np.interp(8.2,T,psi)); q=np.load('lap_s.npz'); S0=np.interp(T,q['t'],q['s'])
C=np.vstack([centre,centre,centre]); seg=np.r_[0,np.cumsum(np.hypot(*np.diff(np.vstack([centre,centre[:1]]),axis=0).T))]; LC=seg[-1]
# racing-line stations + tangents over two laps (compass heading, unwrapped)
P2=np.vstack([P,P,P]); s2=np.r_[s,s+L,s+2*L]; d=np.gradient(P2,axis=0); H=np.degrees(np.unwrap(np.arctan2(d[:,0],d[:,1]))); 
import scipy.ndimage as nd; H=nd.gaussian_filter1d(H,6)
kn=np.linspace(S0[0],S0[-1],12)
def s_of(x): return S0+np.interp(S0,kn,x)
def res(x): h=np.interp(s_of(x),s2,H); e=h-psi; e-=360*np.round(np.median(e)/360); return np.r_[np.clip(e,-60,60)[::3]/8,np.diff(x)/2.0,x/12]
r=least_squares(res,np.zeros(12),loss='soft_l1'); S=s_of(r.x); h=np.interp(S,s2,H); e=h-psi; e-=360*np.round(np.median(e)/360); print('offsets m',r.x.round(1),'heading error deg median abs',np.median(np.abs(e)).round(1)); np.savez('lap_s2.npz',t=T,s=S)
f=lambda x: float(np.interp(x if x>S[0] else x+L,S,T))
for a in ACT: print(a['c'],{k:round(f(a[k]+(L if a[k]+L<S[-1] and a[k]<S[0]%L-0 or True and a[k]+L<=S[-1] else 0)),2) for k in ('lift','on','full') if k in a})
print('S range',S[0],S[-1],'L',L)
