"""is the kart visible? for every trackside shot: share of the kart hidden by plants, frame by frame. usage: tvcheck.py [shot,shot]"""
import sys,json,numpy as np; B='/work/'; sys.path[:0]=[B+'film',B+'py']
SP=['TUSSOCK','SHRUB_LOW','SHRUB_DARK','SHRUB_YELLOW','WEED','FLAX','STONE','BOULDER','CONIFER_SMALL','BROADLEAF_SMALL','GUM','PINE','CABBAGE','JUNIPER_LOW','CEDAR','LAWN']
sz=json.load(open(B+'work/psize.json')); P=np.load(B+'scene/near/plants_v2.npy'); R=np.zeros(len(P)); H=np.zeros(len(P))
for i,n in enumerate(SP):
    v=[sz[k] for k in sorted(sz) if k.rsplit('_',1)[0]==n]
    if not v: continue
    m=P[:,2]==i; vi=P[m,5].astype(int); V=np.array(v); w=(V[:,3]-V[:,0]+V[:,4]-V[:,1])/4; h=V[:,5]; r=np.where(vi>=0,w[np.clip(vi,0,len(v)-1)],np.median(w)); hh=np.where(vi>=0,h[np.clip(vi,0,len(v)-1)],np.median(h)); R[m]=r*P[m,3]*(1.22 if n=='GUM' else 1.)*.85; H[m]=hh*P[m,3]
big=(H>.45)&(P[:,2]!=6); P,R,H=P[big],R[big],H[big]
def hidden(C,K):
    """C (3), K (3): list of plants between camera and kart that rise above the line of sight"""
    d=K[:2]-C[:2]; L=np.hypot(*d); u=d/L; q=P[:,:2]-C[:2]; a=q@u; o=np.abs(q[:,0]*-u[1]+q[:,1]*u[0]); z=C[2]+(K[2]-C[2])*a/L; return np.where((a>.15)&(a<L-.7)&(o<R)&(H>z))[0]
if __name__=='__main__':
    E=json.load(open(B+'film/tv/edit.json')); want=sys.argv[1].split(',') if len(sys.argv)>1 else None
    for e in E:
        if e['film']!='tv' or (want and e['name'] not in want): continue
        M=np.load(B+f"film/tv/{e['name']}.npz"); r=[]; w={}
        for f in range(e['first'],e['last']+1,4):
            c=M['C'][f]; h=0
            for z in (.35,.7,1.15):
                k=hidden(c,np.array([M['x'][f],M['y'][f],z])); h+=len(k)>0
                for j in k: w[int(j)]=w.get(int(j),0)+1
            r.append(h/3)
        near=np.hypot(*(P[:,:2]-M['C'][(e['first']+e['last'])//2,:2]).T); nb=np.argsort(near)[:3]
        print(f"{e['name']:7s} hidden {np.mean(r)*100:3.0f}% "+''.join('.:#@'[int(round(x*3))] for x in r)); top=sorted(w,key=lambda j:-w[j])[:4]; print('        by',[(SP[int(P[j,2])],P[j,:2].round(1).tolist(),round(float(H[j]),1),w[j]) for j in top],'| next to camera',[(SP[int(P[j,2])],round(float(near[j]),1),round(float(H[j]),1)) for j in nb])
