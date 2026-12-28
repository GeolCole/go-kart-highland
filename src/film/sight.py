# plants close to the line of sight of the trackside cameras
import numpy as np,sys; B='/work/'; pl=np.load(B+'scene/near/plants_v2.npy')
for nm,a,b in (('headon',180,283),('t6',666,751),('t8',1029,1125),('arch',1239,1341),('t17',1518,1597),('finish',1598,1700)):
    z=np.load(B+f'film/tv/{nm}.npz'); C=z['C'][a]; near=[]
    for f in range(a,b+1,6):
        k=np.array([z['x'][f],z['y'][f]]); c=z['C'][f][:2]; d=k-c; L=np.hypot(*d); d/=L; q=pl[:,:2]-c; u=q@d; v=np.abs(q@np.array([-d[1],d[0]])); m=(u>.1)&(u<L-1.2)&(v<.9); near+=[tuple(x) for x in np.c_[pl[m,:2].round(1),pl[m,2],pl[m,3].round(2)]]
    s=sorted(set(near)); print(nm,'cam',C.round(2),'dist',np.linalg.norm(z['C'][a][:2]-[z['x'][a],z['y'][a]]).round(1),'plants in the way',len(s),s[:7])
