"""Reference values from the ORIGINAL python model (verify.deriv) for the node tests."""
import sys,json; sys.path.insert(0,'/work/py'); import numpy as np, verify as V
q=V.par; out={}
def go(u0,tc,bc,stop,T=60.,dt=1e-3,at0=None,ab0=0.):
    z=np.zeros(9); z[3]=u0; z[7]=tc if at0 is None else at0; z[8]=ab0; t=0.; L=[]
    while t<T:
        k1=V.deriv(z,0.,tc,bc,q);k2=V.deriv(z+.5*dt*k1,0.,tc,bc,q);k3=V.deriv(z+.5*dt*k2,0.,tc,bc,q);k4=V.deriv(z+dt*k3,0.,tc,bc,q); z=z+dt/6*(k1+2*k2+2*k3+k4); t+=dt; L.append((t,z[3],k1[3]))
        if stop(z[3]): break
    return np.array(L)
a=go(5.8,1.,0.,lambda u:False,60.); out['vmax']=float(a[-1,1]*3.6)
a=go(22/3.6,1.,0.,lambda u:u>=40/3.6); out['t22_40']=float(a[-1,0]); a=go(32/3.6,1.,0.,lambda u:u>=45/3.6); out['t32_45']=float(a[-1,0])
z=np.zeros(9); 
for nm,v,ab in (('coast45',45,0.),('brake20_43',43,.2),('coast38',38,0.)): z=np.zeros(9); z[3]=v/3.6; z[8]=ab; out[nm]=float(V.deriv(z,0.,0.,ab,q)[3])
out['ay']={}
for kmh in (30,35,40,45,48):
    u=kmh/3.6; z=np.zeros(9); z[3]=u; dt=1e-3; best=0; de=0
    T_=q; 
    for i in range(24000):
        de=.34*i/24000; F=lambda z: V.deriv(z,de,.55,0.,q)
        k1=F(z);k2=F(z+.5*dt*k1);k3=F(z+.5*dt*k2);k4=F(z+dt*k3); z=z+dt/6*(k1+2*k2+2*k3+k4); z[3]=u; ay=(k1[4]+z[5]*u)/9.81; best=max(best,ay)
    out['ay'][kmh]=float(best)
print(json.dumps(out)); json.dump(out,open('/work/game/test/ref_values.json','w'))
