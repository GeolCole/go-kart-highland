"""the same drive for every flicker test: 45 km/h along the film's path, fixed steps of 1/60 s, first person and follow camera -> work/fl/seq.json"""
import json,numpy as np; B='/work/'; P=601.2873677460975; V=12.5; DT=1/60; WARM,N=10,24; AT=dict(start=8.,t2=104.,t13=505.); PL=[8.,58.,104.,160.,214.,252.,290.,332.,384.,440.,505.,560.]; AT.update({'p%02d'%i:v for i,v in enumerate(PL)})
from scipy.spatial.transform import Rotation as Rt, Slerp
K=['v','ay','ax','steer','sw','body_roll','body_pitch','lean','head_yaw','thr','brk','z','wl','wt','lens']; out={}
for cam,f in (('chase','lapfilm.npz'),('eye','eyefilm.npz')):
    M={k:np.load(B+'film/'+f)[k] for k in K+['s','x','y','yaw','C','R']}; s=M['s']; i=np.where(np.r_[True,np.diff(np.maximum.accumulate(s))>1e-6])[0]; ss=s[i]; R=Slerp(ss,Rt.from_matrix(M['R'][i])); y=np.unwrap(M['yaw'][i])
    for name,s0 in AT.items():
        for V,tail in ((12.5,''),(2.8,'_slow'),(0.,'_still')) if name[0]=='p' else ((12.5,''),):
          L=[]
          for k in range(WARM+N):
              q=s0+V*DT*k; g=lambda a:float(np.interp(q,ss,a[i])); d={n:g(M[n]) for n in K}; d.update(s=q%P,x=g(M['x']),y=g(M['y']),h=float(np.interp(q,ss,y)),t=k*DT,view=cam,v=V); d['roll']=d['body_roll']; d['pitch']=d['body_pitch']; d['headYaw']=d['head_yaw']; d['wheelSpin']=[(q/.127)%(2*np.pi)]*2+[(q/.1395)%(2*np.pi)]*2; d['C']=[g(M['C'][:,j]) for j in range(3)]; d['R']=R(q).as_matrix().round(9).tolist(); L.append(d)
          out[f'{name}_{cam}{tail}']=L
json.dump(out,open(B+'game/work/fl/seq.json','w')); print({k:(len(v),round(v[WARM]['s'],1),round(v[-1]['s'],1)) for k,v in out.items()})
