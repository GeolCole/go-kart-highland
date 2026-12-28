import numpy as np, sys; from scipy.signal import savgol_filter; sys.path.insert(0,'../py'); from plandata import *
z=np.load('yaws.npz'); T,r=z['t'],z['r']*1.03; q=np.load('lap_s.npz'); s_=np.interp(T,q['t'],q['s'])%L; sp=np.load('speed30.npz'); v=np.interp(T,sp['t'],sp['v'])/3.6
roll=lambda x,n: np.convolve(x,np.ones(n)/n,'same'); g=v*np.radians(roll(r,9))/9.81; ax=savgol_filter(np.gradient(v,T),31,2)/9.81; tot=np.hypot(g,ax)
print('corner       | best 0.5 s | 1.0 s | 1.5 s sideways g @ km/h | total g 0.5 s | plan')
for nm,a,b,c in (('T1',9.5,14,1),('T2 loop 1',14.5,19.6,2),('T4-T5',21.5,25,4),('T6',25.2,27.9,6),('T7 loop 2',29.5,34.5,7),('T8',38.0,41.6,8),('T9',41.4,43,9),('T10',42.6,45,10),('T16-17',54.5,58.2,17)):
    m=(T>=a)&(T<=b); o=[]
    for w in (15,30,45): x=np.abs(roll(g,w)); i=np.where(m)[0][x[m].argmax()]; o.append(f'{x[i]:.2f}@{v[i]*3.6:.0f} t{T[i]:.1f}')
    print(f'{nm:10s}',' | '.join(o),'|',round(float(roll(tot,15)[m].max()),2),'| plan',round(COR[c-1]['peak_g'],2),'at',round(COR[c-1]['v_min'],1))
np.savez('latg.npz',t=T,g=g,v=v,s=s_,ax=ax)
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
fig,ax_=plt.subplots(3,1,figsize=(18,12)); ax_[0].plot(T,g,lw=1.2); ax_[0].plot(T,roll(g,15),lw=1); ax_[0].grid(); ax_[0].set_ylim(-1.8,1.8); ax_[1].plot(T,v*3.6); ax_[1].grid(); ax_[2].plot(T,ax*9.81); ax_[2].set_ylim(-3.5,2); ax_[2].grid()
for x in ax_: x.set_xticks(range(8,62)); x.set_xlim(8,61)
plt.tight_layout(); plt.savefig('latg.png',dpi=60)
