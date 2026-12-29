"""half thickness of thin parts (posts, rails, wires, sheets), per vertex, so that the shader can keep them at least one pixel wide. reads and rewrites struct.bin: thin_struct.py in out"""
import sys,numpy as np; sys.path.insert(0,'/work/game/tools'); from gpk_read import read; from gpk import Pack; from scipy.spatial import cKDTree; from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
def unoct(q): e=q.astype(float)/127; v=np.c_[e,1-np.abs(e).sum(1)]; n=v[:,2]<0; t=v[n,:2].copy(); v[n,0]=(1-np.abs(t[:,1]))*np.where(t[:,0]>=0,1,-1); v[n,1]=(1-np.abs(t[:,0]))*np.where(t[:,1]>=0,1,-1); return v/np.linalg.norm(v,axis=1)[:,None]
m,a=read(sys.argv[1]); N=unoct(a['nrm']); T=a['idx'].reshape(-1,3).astype(np.int64); th=np.zeros(len(N),np.uint8); MX=.13; half=np.zeros(len(N)); tt=0; tw=0; hist=np.zeros(8,int); names=['<2mm','<4','<8','<15','<30','<65mm']
for c in m['chunks']:
    v0,nv,t0,nt=c['v0'],c['nv'],c['t0'],c['nt']; p=np.array(c['lo'])+a['pos'][v0:v0+nv].astype(float)/65535*(np.array(c['hi'])-np.array(c['lo'])); n=N[v0:v0+nv]; t=T[t0:t0+nt]
    if c['mesh']==1: continue
    u,iv=np.unique(np.round(p,4),axis=0,return_inverse=True); iv=iv.ravel(); e=iv[t]; g=coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,2]])),shape=(len(u),len(u))); k,lab=connected_components(g,directed=False); lab=lab[iv]; o=np.argsort(lab,kind='stable'); s=np.searchsorted(lab[o],np.arange(k+1)); h=np.zeros(nv)
    for i in range(k):
        w=o[s[i]:s[i+1]]
        if len(w)<6: continue
        q=p[w]; tr=cKDTree(q); 
        for x,L in zip(range(len(w)),tr.query_ball_point(q,MX)):
            L=np.array(L); r=q[x]-q[L]; d=r@n[w[x]]; lt=np.linalg.norm(r-d[:,None]*n[w[x]],axis=1); ok=(d>.0004)&((n[w[L]]@n[w[x]])<-.5)&(lt<.7*d+.004)
            if ok.any(): h[w[x]]=d[ok].min()/2
    half[v0:v0+nv]=h; b=(h[t]>0).all(1); q=h[t][b].max(1)*2000; hist[:6]+=np.histogram(q,[0,2,4,8,15,30,131])[0]; tt+=b.sum(); tw+=nt
print('thin triangles',tt,'of',tw,dict(zip(names,hist.tolist())))
np.save('/work/game/work/thin_half.npy',half)
if len(sys.argv)>2:
    th=np.where(half>0,np.clip(np.round(np.sqrt(half/.065)*255),1,255),0).astype(np.uint8); pk=Pack(**m)
    for k in ('pos','nrm','col','par','idx'): pk.add(k,a[k])
    pk.add('th',th.reshape(-1,1)); pk.save(sys.argv[2])
