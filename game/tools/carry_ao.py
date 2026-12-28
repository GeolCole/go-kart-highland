"""take the baked occlusion part by part from an older kart.bin (same parts, same points) instead of baking again: carry_ao.py old.bin new.bin out.bin"""
import sys,gzip,json,struct,numpy as np; B='/work/game/'; sys.path.insert(0,B+'tools')
from gpk import Pack; from gpk_read import read
o,n,out=sys.argv[1:4]; mo,ao=read(o); mn,an=read(n); r=gzip.decompress(open(n,'rb').read()); k=struct.unpack('<I',r[4:8])[0]; h=json.loads(r[8:8+k]); b=r[8+k:]; pk=Pack(); pk.meta=h['meta']; new={}
for pre,key in (('r_col','parts'),('s_col','skin')):
    c=an[pre].copy(); old={p['name']:p for p in mo[key]}
    for p in mn[key]:
        q=old.get(p['name']); 
        if q and q['nv']==p['nv']: c[p['v0']:p['v0']+p['nv'],3]=ao[pre][q['v0']:q['v0']+q['nv'],3]
        elif q:      # other number of points: the nearest old point
            from scipy.spatial import cKDTree
            u=pre[0]; P0,P1=ao[u+'_pos'][q['v0']:q['v0']+q['nv']].astype(float),an[u+'_pos'][p['v0']:p['v0']+p['nv']].astype(float); d,j=cKDTree(P0).query(P1); print('by position:',p['name'],p['nv'],'worst distance',d.max()); c[p['v0']:p['v0']+p['nv'],3]=ao[pre][q['v0']:q['v0']+q['nv'],3][j]
        else: print('kept as exported:',p['name'])
    if pre=='r_col':      # the face behind a clear visor: light comes in from the front, not baked through the closed visor
        for p in mn[key]:
            if p['name'] in('drv_face','drv_glasses'): i=slice(p['v0'],p['v0']+p['nv']); X=an['r_pos'][i].astype(float); x=X[:,0]; f=np.clip((x-.045)/.075,0,1); c[i,3]=np.round(255*(.20+.42*f*f*(3-2*f)))
    if pre=='s_col':      # the end of the bare hand is lit like the arm it runs into
        w=np.load(B+'work/wrist_ao.npz'); p=[p for p in mn[key] if p['name']=='drv_hands'][0]; i=slice(p['v0'],p['v0']+p['nv']); assert len(w['t'])==p['nv']; c[i,3]=np.round(c[i,3]*(1-w['t'])+w['ao']*255*w['t'])
    if pre=='s_col':      # the smooth skin over the waistband: from the light of the cloth above it down to the dark behind the waistband. Single dark points on the cloth are evened out
        import os
        w=np.load(B+'work/film_ao.npz'); p=[p for p in mn[key] if p['name']=='drv_top'][0]; i=slice(p['v0'],p['v0']+p['nv']); assert len(w['t'])==p['nv']; from scipy.sparse import coo_matrix
        T=an['s_idx'].reshape(-1,3).astype(int); T=T[(T[:,0]>=p['v0'])&(T[:,0]<p['v0']+p['nv'])]-p['v0']; k7=mn['steer'].index(0); X=an['s_pose%d'%k7][i,:3].astype(np.int64); W=np.unique(X,axis=0,return_inverse=True)[1].ravel(); n=W.max()+1; e=W[np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]])]; A=coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(n,n)).tocsr(); A.data[:]=1; cn=np.maximum(np.bincount(W,minlength=n),1); v=np.bincount(W,c[i,3]/255.,minlength=n)/cn; tf=np.bincount(W,w['t'].astype(float),minlength=n)/cn>.5; sf=np.bincount(W,w['s'],minlength=n)/cn; dg=np.asarray(A.sum(1)).ravel(); known=(~tf).astype(float)
        for _ in range(300):      # spread the light of the cloth above into the skin
            m=A@(v*known); q=A@known; g=tf&(q>0); 
            if not g.any(): break
            nv=v.copy(); nv[g]=m[g]/q[g]; done=(known>0)|g; v=np.where(tf,nv,v); 
            if done.all() and _>60: break
            known=done.astype(float)
        v=np.where(tf,np.clip(v,.16,.45)*(1-sf)**1.2+.05*sf,v)
        for _ in range(4): v=.45*v+.55*(A@v)/np.maximum(dg,1)
        print('waist skin points',int(tf.sum()),'light',np.percentile(v[tf],[0,50,100]).round(2)); c[i,3]=np.round(np.clip(v[W],0,1)*255)
    new[pre]=c.astype(np.uint8)
for q in h['arrays']:
    if q['name'] in new: pk.add(q['name'],new[q['name']]); continue
    d=b[q['off']:q['off']+q['len']]; e=dict(q); e['off']=pk.off; pk.a.append(e); pk.b.append(d); pk.off+=len(d)
pk.save(out)
