"""kart_raw.npz -> assets/kart.bin : one rigid mesh with bone indices, one deforming mesh (sleeves, hands, belts) with its poses in an integer texture."""
import sys,json,subprocess,os,numpy as np; B='/work/'; sys.path.insert(0,B+'game/tools'); from gpk import Pack,oct8,order
O=B+'game/work/'; D=dict(np.load(O+'kart_raw.npz')); M=json.load(open(O+'kart_raw.json'))
for x_ in ('av','hem'):      # parts for other outfits: bare arms, hood, collar, ponytail, hem of the T-shirt
    if os.path.exists(O+'kart_raw_%s.npz'%x_): D.update(np.load(O+'kart_raw_%s.npz'%x_)); M+=[m for m in json.load(open(O+'kart_raw_%s.json'%x_)) if not m.get('empty') and m['name'] not in {q['name'] for q in M}]
E={m['name']:m for m in M if m.get('empty')}; P=[m for m in M if not m.get('empty')]
mat=lambda m: np.array(m['mb'],float)
BONES=['KART_root','KART_chassis','KART_steer','kart_knuckle_L','kart_wheel_FL','kart_knuckle_R','kart_wheel_FR','kart_rear','kart_tierod_L','kart_tierod_R','kart_pedal_L','kart_pedal_R','drv_shoe_L','drv_shoe_R','DRV_head','kart_whip','kart_engine']
SKIN=('drv_top','drv_collar','drv_hands','drv_gloves','drv_neck','drv_harness','drv_arms','drv_teehem','drv_hood','drv_suitcollar','drv_ponytail'); CODE={'drv_hands':1,'drv_neck':2,'drv_collar':2,'drv_gloves':5,'drv_arms':6,'drv_teehem':6,'drv_hood':8,'drv_ponytail':9,'drv_suitcollar':10}; HEAD=('drv_helmet','drv_visor','drv_face','drv_glasses','drv_neck','drv_collar')
CLS={'tube_gloss':1,'plastic_black':2,'body_satin':2,'livery_black':18,'livery_orange':17,'livery_white':3,'livery_red':3,'livery_green':3,'livery_silver':3,'cotton_top':4,'trousers':12,'balaclava':13,'harness_web':5,'grip_suede':6,'skin':7,'tyre_front':8,'tyre_rear':8,'seat_shell':2,'pad_vinyl':6,'rubber_soft':6,'visor':9,'helmet_white':10,'helmet_orange':10,'flag_orange':11,'shoe':14,'shoe_sole':2,'shoe_outsole':2,'shoe_lace':2,'helmet_black':2,'helmet_vent':2,'helmet_lining':13,'kart_glove':19,'glove_strap':20,'glove_tab':20,'hair_tail':21}
enc=lambda c: np.round(np.sqrt(np.clip(c,0,1))*255).astype(np.uint8)      # albedo stored as square root
def part(m):
    n=m['name']; V,N,UV,C,Q,A,MI,T=[D[n+'|'+k] for k in ('V','N','UV','C','P','A','M','T')]; cls=np.array([CLS.get(x,0) for x in m['mats']],np.uint8)[MI]
    return V.astype(float),N.astype(float),UV.astype(float),C,Q,A,cls,T
G=[]; S=[]; info={}
STEER=[-90,-75,-60,-45,-30,-20,-10,0,10,20,30,45,60,75,90]
def weld(V,tol=4e-5):
    """points at the same place get the same number (by distance, not by rounding: rounding tore neighbours apart that lay on two sides of a step)"""
    from scipy.spatial import cKDTree; from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    u,iv=np.unique(np.asarray(V,float),axis=0,return_inverse=True); p=cKDTree(u).query_pairs(tol,output_type='ndarray'); return connected_components(coo_matrix((np.ones(len(p)),(p[:,0],p[:,1])),shape=(len(u),)*2),False)[1][iv.ravel()]
def comps(V,T,tol=2e4):
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    iv=weld(V,.8/tol); t=iv[T]; n=iv.max()+1; k,l=connected_components(coo_matrix((np.ones(len(t)*2),(np.r_[t[:,0],t[:,1]],np.r_[t[:,1],t[:,2]])),shape=(n,n)),False); return k,l[iv]
SMP=None; PM_={m['name']:m for m in P}
def surface(V):
    """dense points with normals on the panels under the stickers"""
    global SMP
    if SMP is not None: return SMP
    from scipy.spatial import cKDTree
    q=('kart_shroud','kart_body','kart_pad','kart_tubes','kart_seat','kart_swheel','kart_engine','kart_misc'); rg=np.random.default_rng(4); sv=[];sn=[]; near=cKDTree(V)
    for k_ in q:
        if k_+'|V' not in D: continue
        v=D[k_+'|V'].astype(float); t=D[k_+'|T']
        if k_=='kart_shroud': m_=D[k_+'|M']; t=t[np.array([x.startswith('livery') for x in PM_[k_]['mats']])[m_[t[:,0]] if len(m_)==len(v) else m_]]      # only the painted panel: the black edge trims and the cap lie on top of the stickers
        a_,b_,c_=v[t[:,0]],v[t[:,1]],v[t[:,2]]; f=np.cross(b_-a_,c_-a_); ar=np.linalg.norm(f,axis=1)*.5; ok=(ar>1e-12)&(near.query((a_+b_+c_)/3,distance_upper_bound=.09)[0]<.09); a_,b_,c_,f,ar=[x[ok] for x in(a_,b_,c_,f,ar)]
        nn=D[k_+'|N'][t[ok]].astype(float).mean(1); f=f/(2*ar[:,None]); f*=np.where((f*nn).sum(1)<0,-1,1)[:,None]; m=np.minimum(np.ceil(ar/2.5e-6).astype(int),4000); i=np.repeat(np.arange(len(ar)),m); u=rg.random((len(i),2)); w=u.sum(1)>1; u[w]=1-u[w]; sv.append(a_[i]+(b_[i]-a_[i])*u[:,:1]+(c_[i]-a_[i])*u[:,1:]); sn.append(f[i])
    SMP=(np.concatenate(sv),np.concatenate(sn)); return SMP
def conform(V,N,UV,C,Q,A,cls,T):
    """big flat sticker triangles cut through the curves of the panel: they are divided where the panel comes through, and the new points are laid onto it. Same division on both sides of every edge, so no gaps"""
    from scipy.spatial import cKDTree
    global NOR
    sv,sn=surface(V); kt=cKDTree(sv); n0=len(T); NOR=len(V)
    SAG=float(os.environ.get('SAG','.00012'))      # thin letters lie .2 to .5 mm above the sheet below them: nothing may sag deeper than half of that
    for rnd in range(6):
        w=weld(V); f1=np.unique(w,return_index=True)[1]; V=V[f1][w]; fn=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]); fn/=np.maximum(np.linalg.norm(fn,axis=1),1e-15)[:,None]
        d,j=kt.query(V,workers=2); hv=np.einsum('ij,ij->i',V-sv[j],sn[j]); okv=(d<.016); mark=set(); M_=[]
        for e in range(3):
            x,y=T[:,e],T[:,(e+1)%3]; mid=(V[x]+V[y])/2; L=np.linalg.norm(V[x]-V[y],axis=1); dm,jm=kt.query(mid,workers=2); hm=np.einsum('ij,ij->i',mid-sv[jm],sn[jm]); fx=np.abs(sn[j[x],1])>.55; fy=np.abs(sn[j[y],1])>.55; rdg=(fx!=fy)&(L>.0035)&(mid[:,0]>.45)&(np.abs(mid[:,1]-.035)<.16)&(dm<.016); al=np.abs(np.einsum('ij,ij->i',fn,sn[jm])); hc=(np.clip(hv[x],0,.002)+np.clip(hv[y],0,.002))/2; m_=(L>.004)&(dm<.016)&(al>.6)&okv[x]&okv[y]&(hm<hc-SAG); k=np.sort(np.c_[w[x],w[y]],1); M_.append(k[m_|rdg])
        # also triangles whose middle is under the panel although the edges are not
        cen=V[T].mean(1); dc,jc=kt.query(cen,workers=2); hc_=np.einsum('ij,ij->i',cen-sv[jc],sn[jc]); al=np.abs(np.einsum('ij,ij->i',fn,sn[jc])); inn=(dc<.016)&(al>.6)&(hc_<np.clip(hv[T],0,.002).mean(1)-SAG)&(np.sqrt(np.linalg.norm(np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]),axis=1))>.006)
        for e in range(3): M_.append(np.sort(np.c_[w[T[inn,e]],w[T[inn,(e+1)%3]]],1))
        K=np.unique(np.concatenate(M_),axis=0)
        if os.environ.get('DBG'): kc_,lc_=comps(V,T); used=np.unique(lc_[T.ravel()]); print('round',rnd,'pieces with triangles',len(used),'all',kc_,'edges to divide',len(K),'points',len(V),'tris',len(T))
        if not len(K): break
        kk=K[:,0]*(w.max()+1)+K[:,1]; kk.sort(); new={}; pairs=[]; Tn=[]; hit=np.stack([np.isin(np.sort(np.c_[w[T[:,e]],w[T[:,(e+1)%3]]],1)@np.array([w.max()+1,1]),kk) for e in range(3)],1); nV=len(V)
        def mp(x,y):
            q=(x,y) if x<y else (y,x)
            if q not in new: new[q]=nV+len(pairs); pairs.append(q)
            return new[q]
        keep=~hit.any(1)
        for t,h in zip(T[~keep].tolist(),hit[~keep].tolist()):
            m=[mp(t[e],t[(e+1)%3]) if h[e] else -1 for e in range(3)]; c=sum(h)
            if c==3: Tn+=[(t[0],m[0],m[2]),(m[0],t[1],m[1]),(m[2],m[1],t[2]),(m[0],m[1],m[2])]
            elif c==1: e=h.index(True); A_,B_,C_=t[e],t[(e+1)%3],t[(e+2)%3]; Tn+=[(A_,m[e],C_),(m[e],B_,C_)]
            else: e=h.index(False); A_,B_,C_=t[e],t[(e+1)%3],t[(e+2)%3]; mb,mc=m[(e+1)%3],m[(e+2)%3]; Tn+=[(A_,B_,mb),(A_,mb,mc),(mc,mb,C_)]
        pr=np.array(pairs); ad=lambda x,disc=False: np.concatenate([x,x[pr[:,0]] if disc else ((x[pr[:,0]].astype(float)+x[pr[:,1]].astype(float))/2).astype(x.dtype)]); T=np.concatenate([T[keep],np.array(Tn,T.dtype)]); V,N,UV,C,A=[ad(x) for x in (V,N,UV,C,A)]; Q,cls=ad(Q,True),ad(cls,True); N=N/np.maximum(np.linalg.norm(N,axis=1),1e-9)[:,None]
        i=np.arange(nV,len(V)); d,j=kt.query(V[i],workers=2); h=np.einsum('ij,ij->i',V[i]-sv[j],sn[j]); ht=(np.clip(hv[pr[:,0]],0,.002)+np.clip(hv[pr[:,1]],0,.002))/2; g=(d<.016)&(h<ht); V[i]+=sn[j]*np.where(g,ht-h,0)[:,None]
    kc,lc=comps(V,T); cen=V[T].mean(1); j=kt.query(cen,workers=2)[1]; side=np.abs(sn[j,1])>.55; ar=np.linalg.norm(np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]),axis=1)/2; lt=lc[T[:,0]]; drop=np.zeros(len(T),bool); fr=lambda c,q:ar[(lt==c)&q].sum()
    for c in range(kc):
        if .45<cen[lt==c][:,0].mean() and np.abs(cen[lt==c][:,1]-.035).max()<.17 and fr(c,~side)>60e-4 and fr(c,side)>0: drop|=(lt==c)&side; print('nose sheet',c,'front cm2',round(fr(c,~side)*1e4,1),'cut off on the flanks',round(fr(c,side)*1e4,1))
    T=T[~drop]; print('stickers: triangles',n0,'->',len(T)); return V,N,UV,C,Q,A,cls,T
def tess(X_,T,L=.055,H=.014):
    """large flat plates have points only along their outline: the baked light of the edges would spread over the whole plate. Edges longer than L beside a triangle that is wider than H are divided, the same on both sides"""
    V=X_[0]; n0=len(T)
    for rnd in range(5):
        V=X_[0]; w=weld(V); k_=int(w.max())+1; P_=V[T].astype(float); e=np.linalg.norm(P_-np.roll(P_,-1,1),axis=2); ar=np.linalg.norm(np.cross(P_[:,1]-P_[:,0],P_[:,2]-P_[:,0]),axis=1); wide=ar/np.maximum(e.max(1),1e-9)>H
        key=np.stack([np.sort(np.c_[w[T[:,i]],w[T[:,(i+1)%3]]],1)@np.array([k_,1]) for i in range(3)],1); kk=np.unique(key[(e>L)&wide[:,None]])
        if not len(kk): break
        hit=np.isin(key,kk); keep=~hit.any(1); new={}; pr=[]; Tn=[]; nV=len(V)
        def mp(x,y):
            q=(x,y) if x<y else (y,x)
            if q not in new: new[q]=nV+len(pr); pr.append(q)
            return new[q]
        for t,h in zip(T[~keep].tolist(),hit[~keep].tolist()):
            m=[mp(t[i],t[(i+1)%3]) if h[i] else -1 for i in range(3)]; c=sum(h)
            if c==3: Tn+=[(t[0],m[0],m[2]),(m[0],t[1],m[1]),(m[2],m[1],t[2]),(m[0],m[1],m[2])]
            elif c==1: i=h.index(True); A_,B_,C_=t[i],t[(i+1)%3],t[(i+2)%3]; Tn+=[(A_,m[i],C_),(m[i],B_,C_)]
            else: i=h.index(False); A_,B_,C_=t[i],t[(i+1)%3],t[(i+2)%3]; mb,mc=m[(i+1)%3],m[(i+2)%3]; Tn+=[(A_,B_,mb),(A_,mb,mc),(mc,mb,C_)]
        pr=np.array(pr); T=np.concatenate([T[keep],np.array(Tn,T.dtype)]); X_=[np.concatenate([x,x[pr[:,0]] if i in(4,6) else ((x[pr[:,0]].astype(float)+x[pr[:,1]].astype(float))/2).astype(x.dtype)]) for i,x in enumerate(X_)]
    X_[1]=X_[1]/np.maximum(np.linalg.norm(X_[1],axis=1),1e-9)[:,None]; return X_,T,len(T)-n0
def lift(V,N,T):
    """stickers: normals outwards, and the paper-thin layers spread apart so that they keep their order in the depth buffer"""
    from scipy.spatial import cKDTree
    sv,sn=surface(V); d,j=cKDTree(sv).query(V,workers=2); h=((V-sv[j])*sn[j]).sum(1); k,l=comps(V,T); V=V.copy(); N=N.copy(); T=T.copy(); fl=hid=0; w_=weld(V)*(k+1)+l; w_=np.unique(w_,return_inverse=True)[1].ravel()
    for c in range(k):
        i=l==c; a=np.median((N[i]*sn[j[i]]).sum(1)); o=np.median(h[i])
        if a<-.2: N[i]*=-1; fl+=1; w=l[T[:,0]]==c; T[w]=T[w][:,::-1]
        o=min(max(o,0),.0014); want=o*1.9+.0003; e=(d[i]<.016)&((N[i]*sn[j[i]]).sum(1)>.5); lift_=np.where(e,np.maximum(want-(h[i]-o),want),want); hid+=int((e&(h[i]<0)).sum()); cn_=V[i].mean(0)
        if cn_[0]>.45 and abs(cn_[1]-.035)<.17: V[i]+=np.where((d[i]<.016)[:,None],sn[j[i]]*(want-h[i])[:,None],N[i]*want); continue      # nose: exactly on the painted panel, below trims and cap
        nd_=np.stack([np.bincount(w_[i],N[i][:,q_]) for q_ in range(3)],1)[w_[i]]; nd_/=np.maximum(np.linalg.norm(nd_,axis=1),1e-9)[:,None]; V[i]+=nd_*np.minimum(lift_,.016)[:,None]
    print('stickers',k,'turned',fl,'points that lay under the panel',hid,'surface samples',len(sv)); return V,N,T,k,l
NUM=[]
def openao(V,N,A):
    """the thin layers must not darken each other: each point takes the openness of the top layer around it"""
    from scipy.spatial import cKDTree
    t=cKDTree(V); d,j=t.query(V,64,workers=2); g=((N[j]*N[:,None]).sum(2)>.5)&(d<.045); a=np.where(g,A[j],np.nan); a=np.nanpercentile(a,80,axis=1); return np.maximum(A,np.nanmean(np.where(g,a[j],np.nan),1)).astype(A.dtype)
def numbers(V,N,T,k,l,UV):
    """takes the two printed 48 off and leaves a frame (centre, right, up, half sizes) for a number that can change"""
    kill=np.zeros(k,bool); ow=np.arange(len(V))<NOR      # pieces are recognised by the middle of their original points
    for nm,ok in (('head',lambda c,s,n:c[0]<-.42 and .76<c[2]<.93 and s[2]>.10 and s[2]<.2 and s[1]<.11),('nose',lambda c,s,n:.48<c[0]<.62 and abs(c[1]-.03)<.13 and .42<c[2]<.52 and s[2]>.055 and .05<s[1]<.12)):
        kk_=np.unique(l[ow]); ids=[c for c in kk_ if (lambda q_:ok(V[q_].mean(0),np.ptp(V[q_],0),N[q_].mean(0)))((l==c)&ow)]; i=np.isin(l,ids); n=N[i].mean(0); n[1]=0; n/=np.linalg.norm(n); u=np.array([0,0,1.])-n*n[2]; u/=np.linalg.norm(u); r=np.cross(u,n); a=V[i]@r; b=V[i]@u; w=V[i]@n; print('number',nm,'pieces',ids,'size',np.ptp(a).round(3),np.ptp(b).round(3)); kill[ids]=True; NUM.append((nm,n,u,r,(a.min(),a.max()),(b.min(),b.max()),w.max()))
    # more places: outside of both side boxes, left end of the rear strip (where the maker's name was)
    big=lambda ok: max((c for c in np.unique(l[ow]) if ok(V[(l==c)&ow].mean(0))),key=lambda c:np.ptp(V[l==c],0).prod()); mid_=lambda x:(x.min()+x.max())/2
    for nm,cx,cz,H,ok in (('left',-.022,.158,.128,lambda c:c[1]>.5 and abs(c[0]-.057)<.02 and abs(c[2]-.187)<.02),('right',.338,.188,.100,lambda c:c[1]<-.5 and abs(c[0]-.179)<.02 and abs(c[2]-.184)<.02)):
        c=big(ok); i=l==c; q=i&(abs(V[:,0]-cx)<.06)&(abs(V[:,2]-cz)<.035); C_=V[q].mean(0); n=N[q].mean(0); n[0]*=.5; n/=np.linalg.norm(n); u=np.array([0,0,1.])-n*n[2]; u/=np.linalg.norm(u); r=np.cross(u,n); C_=np.array([cx,C_[1],cz]); a,b=C_@r,C_@u; NUM.append((nm,n,u,r,(a-H*.64,a+H*.64),(b-H/2,b+H/2),(V[q]@n).max())); print('number',nm,'on',c,'points',q.sum(),'normal',n.round(2))
    c=big(lambda c:abs(c[0]+.718)<.012 and abs(c[2]-.215)<.012); i=l==c; cy=.455; H=.066; kill[[c2 for c2 in range(k) if V[l==c2].mean(0)[0]<-.70 and .40<V[l==c2].mean(0)[1]<.52 and np.ptp(V[l==c2],0).max()<.05]]=True; q=i&(abs(V[:,1]-cy)<.05)&(V[:,0]<-.66); C_=V[q].mean(0); n=N[q].mean(0); n/=np.linalg.norm(n); u=np.array([0,0,1.])-n*n[2]; u/=np.linalg.norm(u); r=np.cross(u,n); C_=np.array([C_[0],cy,.2115]); a,b=C_@r,C_@u; NUM.append(('rear',n,u,r,(a-H*.64,a+H*.64),(b-H/2,b+H/2),(V[q]@n).max())); print('number rear on',c,'points',q.sum(),'normal',n.round(2))
    keep=~kill[l[T[:,0]]]; return T[keep]
def cast(o,d,V,T):
    a,b,c=V[T[:,0]],V[T[:,1]],V[T[:,2]]; e1,e2=b-a,c-a; h=np.cross(d,e2); det=(e1*h).sum(1); det=np.where(np.abs(det)<1e-14,1e-14,det); f=1/det; q=o-a; u=f*(q*h).sum(1); qq=np.cross(q,e1); v=f*(qq@d); t=f*(e2*qq).sum(1); ok=(u>=-1e-6)&(v>=-1e-6)&(u+v<=1+1e-6)&(t>0); return t[ok].min() if ok.any() else None

# ---- how every point of the driver follows the body: (kind, a, b, c). kinds: 1 torso and sleeves (a = share of the torso's motion, b = 0 shoulder .. 1 wrist, c = 0 right .. 1 left), 2 legs (b = 0 hip, .5 knee, 1 ankle, c = side), 3 neck (a = share of the head)
from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import dijkstra
HIP=np.array([-.12,.04,.20]); PM={m['name']:m for m in P}; ss=lambda x,a,b:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1)); RIGB={}
def rest(m): return (D[m['name']+'|K|'+m['keys'][0]] if m['keys'] else D[m['name']+'|V']).astype(float)
TABS=None
def HSH(V):
    """how much a point near the wrist follows the hand (1) and not the forearm (0), from its place along the forearm"""
    h=np.zeros(len(V))
    for k,sg in (('R',-1),('L',1)): J=RIGB['arm'][k]; e,w_=np.array(J['ep'][7]),np.array(J['wp'][7]); d=w_-e; i=(V[:,1]-.04)*sg>0; h[i]=ss((V[i]-e)@d/(d@d),.90,1.10)
    return h
def bodyw(m,V):
    n=m['name']; w=np.zeros((len(V),4)); 
    if n in('drv_top','drv_collar','drv_harness'):
        w[:,0]=1; w[:,1]=ss(V[:,2]-HIP[2],0.,.15); w[:,3]=ss(V[:,1]-HIP[1],-.17,.17)
        if n=='drv_harness': w[:,1]*=ss(V[:,0],-.42,-.34)
        if n=='drv_top':
            global RB; RB=np.zeros(len(V)); H=rest(PM['drv_hands']); J={}; TT=D['drv_top|T']; uq,wl=np.unique(np.round(V*1e5).astype(np.int64),axis=0,return_inverse=True); wl=wl.ravel(); fn=np.cross(V[TT[:,1]]-V[TT[:,0]],V[TT[:,2]]-V[TT[:,0]]); NV=np.zeros((len(uq),3)); [np.add.at(NV,wl[TT[:,k_]],fn) for k_ in range(3)]; NV/=np.maximum(np.linalg.norm(NV,axis=1),1e-12)[:,None]; sg_=np.sign((NV[wl]*D['drv_top|N']).sum(1).mean()); NV=NV[wl]*sg_; ew=np.concatenate([wl[TT[:,[0,1]]],wl[TT[:,[1,2]]],wl[TT[:,[2,0]]]]); from scipy.sparse import coo_matrix as _c; A_=_c((np.ones(len(ew)*2),(np.r_[ew[:,0],ew[:,1]],np.r_[ew[:,1],ew[:,0]])),(len(uq),)*2).tocsr(); A_.data[:]=1; A_=A_.multiply(1/np.maximum(A_.sum(1),1)).tocsr(); P_=_c((np.ones(len(V)),(np.arange(len(V)),wl)),(len(V),len(uq))).tocsr(); Q_=P_.multiply(1/np.maximum(P_.sum(0),1)).tocsr(); AV=type('M',(),{'__matmul__':lambda self,b:P_@(A_@(Q_.T@b))})()
            for sd,sg in ((0,-1),(1,1)):      # sleeve position from the line shoulder - elbow - wrist
                h=H[(H[:,1]-.04)*sg>0]; Wr=h[h[:,0]<np.percentile(h[:,0],6)].mean(0); lat=(V[:,1]-.04)*sg; S0=np.array([-.205,.04+sg*.175,.625]); ax=Wr-S0; tt=((V-S0)@ax)/(ax@ax); cs=[]
                for q in np.arange(.15,.95,.05):
                    o=(np.abs(tt-q)<.05)&(lat>(.12 if q<.35 else .03))&(V[:,2]>.40)
                    if o.sum()>8: cc=(V[o].min(0)+V[o].max(0))/2; cs.append((np.linalg.norm(cc-S0-q*ax),cc,q))
                E0=max(cs,key=lambda c:c[0])[1]; print('elbow',sd,[(round(float(c[2]),2),round(float(c[0]),3)) for c in cs])
                def pr(p,a,b): f=np.clip(((p-a)@(b-a))/((b-a)@(b-a)),0,1); return f,np.linalg.norm(p-a-f[:,None]*(b-a),axis=1)
                f1,d1=pr(V,S0,E0); f2,d2=pr(V,E0,Wr); near=d1<d2; b=np.where(near,f1*.5,.5+f2*.5); i_=(lat>.10)&(np.minimum(d1,d2)<.15); RB[i_]=np.maximum(RB[i_],b[i_]); mv=np.max([np.linalg.norm(D['drv_top|K|steer_%d'%a_]-rest(m),axis=1) for a_ in STEER if a_],0); b=np.where(near,b*(1-ss(d1,.075,.115)),b*(1-ss(d2,.085,.125)))*ss(lat,.10,.17); m_=b>0; w[m_,2]=b[m_]; w[m_,3]=np.where(b[m_]>.1,sd,w[m_,3]); w[m_,1]=np.maximum(w[m_,1],ss(b[m_],0,.1)); J['RL'[sd]]=dict(s=S0.tolist(),e=E0.tolist(),w=Wr.tolist()); print('sleeve',sd,np.histogram(b,bins=10)[0])
            mt=PM['drv_top']
            for sd,k in ((0,'R'),(1,'L')):
                b=w[:,2]; own=w[:,3]==sd; el=own&(np.abs(b-.5)<.05); wr=own&(b>.93); J[k]['ep']=[]; J[k]['wp']=[]
                for a in STEER:
                    q=(D['drv_top|K|steer_%d'%a] if a else rest(mt)).astype(float); mid=lambda i:(q[i].mean(0)*.5+(q[i].min(0)+q[i].max(0))*.25).tolist(); J[k]['ep'].append(mid(el)); J[k]['wp'].append(mid(wr))
                print('joints',k,'elbow',np.round(J[k]['ep'][7],3),'wrist',np.round(J[k]['wp'][7],3))
            # share of the arm in the movement of every point, solved from the film's own wheel poses: p(s) = p0 + share * (arm(p0) - p0)
            q0=rest(mt); u_=lambda v:v/max(np.linalg.norm(v),1e-9)
            def segm(p,a0,b0,k0,a1,b1,k1):
                X0,X1=b0-a0,b1-a1; l0,l1=np.linalg.norm(X0),np.linalg.norm(X1); X0/=l0; X1/=l1; Y0=u_(k0-X0*(k0@X0)); Y1=u_(k1-X1*(k1@X1)); Z0,Z1=np.cross(X0,Y0),np.cross(X1,Y1); d=p-a0; return a1+np.outer(d@X0*l1/l0,X1)+np.outer(d@Y0,Y1)+np.outer(d@Z0,Z1)
            for sd,k in ((0,'R'),(1,'L')):
                S0=np.array(J[k]['s']); e0,w0=np.array(J[k]['ep'][7]),np.array(J[k]['wp'][7])
                # the exported share fades with the distance from the bone, the outer side of the elbow would stay behind: there the place along the arm counts, if the film's poses confirm below that the point follows the arm
                def along(p,a0,b0): t=np.clip(((p-a0)@(b0-a0))/((b0-a0)@(b0-a0)),0,1); return t,np.linalg.norm(p-a0-t[:,None]*(b0-a0),axis=1)
                tu,du=along(q0,S0,e0); tf,df=along(q0,e0,w0); bg=np.where(du<df,.5*tu,.5+.5*tf); ow=((q0[:,1]-.04)*(1 if k=='L' else -1)>0)&(np.minimum(du,df)<.105)&(bg>.12); ax_=np.where((du<df)[:,None],S0+tu[:,None]*(e0-S0),e0+tf[:,None]*(w0-e0)); rd=q0-ax_; fc=(NV*rd).sum(1)/np.maximum(np.linalg.norm(rd,axis=1),1e-6); low=ow&(w[:,2]<bg-.10); b1=np.where(low,bg,w[:,2]); w[low,3]=sd
                i=np.where((b1>0)&(w[:,3]==sd))[0]; b=b1[i]; nu=np.zeros(len(i)); de=np.zeros(len(i)); e=ss(b,.36,.64)[:,None]
                for a_,es,ws in zip(STEER,J[k]['ep'],J[k]['wp']):
                    if not a_: continue
                    es,ws=np.array(es),np.array(ws); k0,k1=e0-S0,es-S0; k0=k0-u_(w0-S0)*(k0@u_(w0-S0)); k1=k1-u_(ws-S0)*(k1@u_(ws-S0)); P0=q0[i]; Ar=segm(P0,S0,e0,k0,S0,es,k1)*(1-e)+segm(P0,e0,w0,k0,es,ws,k1)*e-P0; M_=D['drv_top|K|steer_%d'%a_][i]-P0; nu+=(Ar*M_).sum(1); de+=(Ar*Ar).sum(1)
                r_=np.sqrt(de/(len(STEER)-1)); sh=np.clip(nu/np.maximum(de,1e-9),0,1); sh=sh+(1-sh)*(1-ss(r_,.004,.012)); print('arm share',k,'moved rms',np.percentile(r_,[5,50,95]).round(3),[(round(x,1),np.percentile(sh[(b>=x)&(b<x+.1)],[2,10,50]).round(2).tolist()) for x in np.arange(0,1,.1) if ((b>=x)&(b<x+.1)).sum()>5])
                full=np.zeros(len(q0)); full[i]=sh
                for _ in range(2): full=.5*full+.5*(AV@full)
                sh=np.where(b>.80,1.,full[i]); sh=ss(sh,.12,.82); inv=.5-np.sin(np.arcsin(np.clip(1-2*sh,-1,1))/3); up=low[i]&(sh>.985); print('share taken from the place along the arm',k,int(low.sum()),'candidates',int(up.sum()),'confirmed by the poses'); RB[i[up]]=b[up]; b=np.where(low[i]&~up,w[i,2],b); w[i,2]=np.where(sh>.985,b,np.minimum(b,.2*inv)); w[i,2]=np.where(w[i,2]<.004,0,w[i,2])
                # what the poses leave undecided between sleeve and flank: cloth of the sleeve belongs to the arm, the flank follows it only for a few centimetres below the armpit
                md=(sh<.985)&(sh>=.02); dz=S0[2]-q0[i,2]; sl_=md&(fc[i]>.2)&(np.minimum(du,df)[i]<.105)&(dz>.09)&(bg[i]>.2); fl_=(w[i,2]<.2)&~sl_&(sh<.985); w[i,2]=np.where(sl_,np.maximum(b1[i],bg[i]-.05),np.where(fl_,w[i,2]*(1-ss(dz,.075,.15)),w[i,2])); w[i,2]=np.where(w[i,2]<.004,0,w[i,2]); print('undecided',k,int(md.sum()),'to the sleeve',int(sl_.sum()),'flank released',int((fl_&(dz>.075)&(sh>=.02)).sum()))
                ARMF=globals().setdefault('ARMF_',np.zeros(len(q0),bool)); ARMF[i]=((sh>=.985)&(b>=.24))|(sl_&(w[i,2]>=.24))
                print('points left on the body',k,int((sh<.1).sum()),'between',int(((sh>=.1)&(sh<.985)).sum()),'arm',int((sh>=.985).sum()))
            # around the elbow the share must run evenly from upper arm to forearm: solved like a stretched skin between the rings 8 cm above and below the joint
            from scipy.sparse import coo_matrix; from scipy.sparse.linalg import spsolve
            nW=len(uq); e_=np.concatenate([wl[TT[:,[0,1]]],wl[TT[:,[1,2]]],wl[TT[:,[2,0]]]]); e_=np.r_[e_,e_[:,::-1]]; Pw=np.zeros((nW,3)); Pw[wl]=q0; vw=np.zeros(nW); vw[wl]=w[:,2]; GA=coo_matrix((1/np.maximum(np.linalg.norm(Pw[e_[:,0]]-Pw[e_[:,1]],axis=1),2e-3),(e_[:,0],e_[:,1])),shape=(nW,nW)).tocsr()
            # shoulder and armpit in the same way: fixed to the arm on the sleeve, fixed to the trunk 16 cm below the shoulder and beside the neck, evenly in between
            for sd,k in ((0,'R'),(1,'L')):
                S0=np.array(J[k]['s']); ou=(q0[:,1]-.04)*(1 if k=='L' else -1); dz=S0[2]-q0[:,2]; ar=ARMF&(w[:,3]==sd); z0=~ar&(ou>0)&(dz>=.16)&(w[:,2]<.24); w[z0,2]=0; fr_=~ar&(ou>.10)&(dz<.16)&(np.linalg.norm(q0-S0,axis=1)<.25); vw=np.zeros(nW); vw[wl]=w[:,2]; fr=np.setdiff1d(np.unique(wl[fr_]),np.unique(wl[ar])); fr=fr[np.asarray(GA.sum(1)).ravel()[fr]>0]; ot=np.setdiff1d(np.arange(nW),fr); Lp=GA[fr]; dg=np.asarray(Lp.sum(1)).ravel(); A_=coo_matrix((dg,(np.arange(len(fr)),np.arange(len(fr))))).tocsr()-Lp[:,fr]; old=vw[fr].copy(); vw[fr]=np.clip(spsolve(A_.tocsc(),Lp[:,ot]@vw[ot]),0,.5); q_=np.isin(wl,fr); w[q_,2]=np.where(vw[wl[q_]]<.004,0,vw[wl[q_]]); w[q_,3]=sd; print('shoulder',k,'points',len(fr),'freed below',int(z0.sum()),'share before',np.percentile(old,[10,50,90]).round(2),'after',np.percentile(vw[fr],[10,50,90]).round(2))
            vw[wl]=w[:,2]
            for k in 'RL':
                e0=np.array(J[k]['ep'][7]); fr=np.where((np.linalg.norm(Pw-e0,axis=1)<.080)&(np.asarray(GA.sum(1)).ravel()>0))[0]; ot=np.setdiff1d(np.arange(nW),fr); Lp=GA[fr]; dg=np.asarray(Lp.sum(1)).ravel(); A_=coo_matrix((dg,(np.arange(len(fr)),np.arange(len(fr))))).tocsr()-Lp[:,fr]; old=vw[fr].copy(); vw[fr]=np.clip(spsolve(A_.tocsc(),Lp[:,ot]@vw[ot]),0,1); print('elbow',k,'points',len(fr),'share before',np.percentile(old,[0,10,50,90,100]).round(2),'after',np.percentile(vw[fr],[0,10,50,90,100]).round(2))
                q_=np.isin(wl,fr); w[q_,2]=vw[wl[q_]]
            RIGB['arm']=J; print('arms',{k:{a:np.round(b,3).tolist() for a,b in v.items()} for k,v in J.items()})
    elif n=='drv_lapbelt': w[:,0]=1; w[:,1]=ss(V[:,2]-HIP[2],0.,.15); w[:,3]=ss(V[:,1]-HIP[1],-.17,.17)
    elif n in('drv_hood','drv_suitcollar'):
        w[:,0]=1; w[:,1]=ss(V[:,2]-HIP[2],0.,.15); w[:,3]=ss(V[:,1]-HIP[1],-.17,.17)
        if n=='drv_suitcollar' and TABS is not None and TABS.any():
            w[TABS]=TW_[TABS]; w[TABS,0]=1; w[TABS,3]=np.round(w[TABS,3])
    elif n=='drv_ponytail': w[:,0]=3; w[:,1]=1; w[:,3]=.5
    elif n in('drv_arms','drv_teehem'):      # moves like the sleeve around it
        from scipy.spatial import cKDTree
        ia_=np.where(TOP[1][:,2]>=.24)[0]; dd,j=cKDTree(TOP[0][ia_]).query(V,6,workers=2); j=ia_[j]; g=1/np.maximum(dd,1e-4)**2; g/=g.sum(1,keepdims=True); w[:]=TOP[1][j[:,0]]; w[:,2]=(TOP[1][j][:,:,2]*g).sum(1); w[:,1]=HSH(V) if n=='drv_arms' else 0; print(n,'distance to the sleeve',np.percentile(dd[:,0],[5,50,95]).round(4),'share',np.percentile(w[:,2],[0,50,100]).round(2))
    elif n in('drv_hands','drv_gloves'): w[:,0]=4; w[:,1]=1-HSH(rest(m)) if n=='drv_hands' and 'arm' in RIGB else 0; w[:,3]=(rest(m)[:,1]>.04)
    elif n=='drv_neck': w[:,0]=3; w[:,1]=ss(V[:,2],.665,.755); w[:,3]=.5
    elif n in('drv_trousers','drv_socks'):
        w[:,0]=2; J={}
        for sd,sg in ((0,-1),(1,1)):
            m_=(V[:,1]-.04)*sg>0; TV=rest(PM['drv_trousers']); t=TV[(TV[:,1]-.04)*sg>.02]; kx=t[t[:,2]>np.percentile(t[(t[:,0]>.1)&(t[:,0]<.42),2],97)-.01]; kx=kx[(kx[:,0]>.1)&(kx[:,0]<.42)]; k_=np.array([kx[:,0].mean()+.03,t[(t[:,0]>.18)&(t[:,0]<.34),1].mean(),kx[:,2].max()-.062]); h_=np.array([-.10,.04+sg*.09,.225]); so=rest(PM['drv_socks']); so=so[(so[:,1]-.04)*sg>0]; xa=t[:,0].max()+.008; so=so[np.abs(so[:,0]-xa)<.02]; a_=np.array([xa,(so[:,1].min()+so[:,1].max())/2,(so[:,2].min()+so[:,2].max())/2-.008]); J['RL'[sd]]=dict(h=h_.tolist(),k=k_.tolist(),a=a_.tolist())
            def pr(p,a,b): f=np.clip(((p-a)@(b-a))/((b-a)@(b-a)),0,1); return f,np.linalg.norm(p-a-f[:,None]*(b-a),axis=1)
            f1,d1=pr(V,h_,k_); f2,d2=pr(V,k_,a_); near=d1<d2; b=np.where(near,f1*.5,.5+f2*.5); w[m_,2]=b[m_]; w[m_,3]=sd
        # the seam between the legs moves with neither knee
        mid=1-ss(np.abs(V[:,1]-.04),0.,.05); w[:,2]*=1-mid*(w[:,2]<.35)
        if n=='drv_trousers': RIGB['leg']=J; print('legs',{k:{a:np.round(b,3).tolist() for a,b in v.items()} for k,v in J.items()})
    return w
def lapfilm():
    """in the cloth simulation the front of the top is a knot of crossing folds just above the waistband. It becomes a smooth skin between the clean cloth above and an edge tucked behind the waistband, in every pose"""
    from scipy.sparse import coo_matrix; from scipy.sparse.linalg import splu
    T=D['drv_top|T']; V=rest(PM['drv_top']); wl=np.unique(np.round(D['drv_top|V']*1e5).astype(np.int64),axis=0,return_inverse=True)[1].ravel(); nW=wl.max()+1; fi=np.zeros(nW,int); fi[wl]=np.arange(len(wl)); P_=V[fi]; t=wl[T]; e=np.concatenate([t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]]); ue,c=np.unique(np.sort(e,1),axis=0,return_counts=True); bd=ue[(c==1)&(ue[:,0]!=ue[:,1])]
    Fr=(P_[:,2]<.378)&(P_[:,0]>-.118)&(np.abs(P_[:,1]-.04)<.20); nb={}
    for a,b in bd.tolist(): nb.setdefault(a,[]).append(b); nb.setdefault(b,[]).append(a)
    seen=set(); loops=[]
    for s0 in nb:
        if s0 in seen: continue
        L=[s0]; seen.add(s0)
        while True:
            x=[q for q in nb[L[-1]] if q not in seen]
            if not x: break
            L.append(x[0]); seen.add(x[0])
        loops.append(L)
    loops=[l for l in loops if Fr[l].any()]; L=max(loops,key=len); print('waist: edge loops',sorted([len(l) for l in loops])[::-1][:6]); f=Fr[L]; k=int(np.argmin(f)); L=L[k:]+L[:k]; f=Fr[L]; i=np.where(f)[0]; i0,i1=i.min(),i.max(); H=np.array(L[i0:i1+1]); A0,A1=P_[L[i0-1]],P_[L[(i1+1)%len(L)]]; print('waist: edge in front',len(H),'points from',A0.round(3),'to',A1.round(3),'gaps',int((~f[i0:i1+1]).sum()))
    TV=rest(PM['drv_trousers']); u=(np.arange(len(H))+1.)/(len(H)+1); y=A0[1]+(A1[1]-A0[1])*u; xb=[]
    for q in y:
        s=(np.abs(TV[:,1]-q)<.014)&(TV[:,2]>.295)&(TV[:,2]<.335)&(TV[:,0]>-.16)&(TV[:,0]<.02); xb.append(np.percentile(TV[s,0],12) if s.sum()>3 else np.nan)
    xb=np.array(xb); ok=np.isfinite(xb); xb=np.interp(u,u[ok],xb[ok]); g=np.exp(-.5*(np.arange(-9,10)/4.)**2); g/=g.sum(); xb=np.convolve(np.pad(xb,9,mode='edge'),g,'valid'); w=ss(np.minimum(u,1-u),0.,.14)[:,None]; tg=np.c_[xb-.013,y,np.full(len(y),.285)]; tg=tg*w+(A0+(A1-A0)*u[:,None])*(1-w)
    fr=np.zeros(nW,bool); fr[Fr]=True; fr[L]=False; F_=np.where(fr)[0]; ot=np.where(~fr)[0]; ee=np.r_[ue,ue[:,::-1]]; ee=ee[ee[:,0]!=ee[:,1]]; W_=coo_matrix((np.ones(len(ee)),(ee[:,0],ee[:,1])),shape=(nW,nW)).tocsr(); dg=np.asarray(W_.sum(1)).ravel(); Lf=coo_matrix((dg[F_],(np.arange(len(F_)),)*2)).tocsr()-W_[F_][:,F_]; lu=splu(Lf.tocsc()); B_=W_[F_][:,ot]
    s_=np.zeros(nW); s_[H]=1; s_[F_]=lu.solve(B_@s_[ot]); mv=[]
    # the rest of the edge loop that lies in the region (small loops, gaps) goes along with its neighbours
    for k_ in [k_ for k_ in D if k_.startswith('drv_top|K|')]+['drv_top|V']:
        q=D[k_][fi].astype(float); q0=q.copy(); q[H]=tg; q[F_]=np.stack([lu.solve(B_@q[ot,j]) for j in range(3)],1); q[F_,0]+=.011*np.sin(np.pi*np.clip(s_[F_],0,1))**1.0*ss(P_[F_,0],-.118,-.07)
        for _ in range(6): m_=.5*(W_@q)/np.maximum(dg,1)[:,None]+.5*q; b_=np.zeros(nW); b_[F_]=1; b_=np.maximum(b_,.6*((W_@b_)>0)*(~np.isin(np.arange(nW),H))); q=q+(m_-q)*b_[:,None]*.7
        mv.append(np.linalg.norm(q[F_]-q0[F_],axis=1).max()); D[k_]=q[wl].astype(D[k_].dtype)
    print('waist: smooth skin over',len(F_),'points, moved at most mm',round(max(mv)*1e3,1)); return np.r_[F_,H],s_,wl
D=dict(D); FILM=lapfilm() if os.environ.get('FILM','1')!='0' else None; FILMP=rest(PM['drv_top'])[np.isin(FILM[2],FILM[0])] if FILM else np.zeros((0,3)); FILMS=FILM[1][FILM[2]][np.isin(FILM[2],FILM[0])] if FILM else np.zeros(0)
for m in P:
    n=m['name']; V,N,UV,C,Q,A,cls,T=part(m)
    if n=='drv_ponytail': h_=np.array(E['DRV_head']['mb'],float); V=V@h_[:3,:3].T+h_[:3,3]; N=N@h_[:3,:3].T
    if n=='drv_harness':      # the straps never dip into the cloth: where they come closer than 2 mm the whole width is lifted
        from scipy.spatial import cKDTree
        TP,TT_=rest(PM['drv_top']),D['drv_top|T']; ct=TP[TT_].mean(1); nt=np.cross(TP[TT_[:,1]]-TP[TT_[:,0]],TP[TT_[:,2]]-TP[TT_[:,0]]); nt/=np.maximum(np.linalg.norm(nt,axis=1),1e-12)[:,None]; sg_=np.sign((nt*D['drv_top|N'][TT_[:,0]]).sum(1).mean()); nt*=sg_; kt=cKDTree(ct); keys_=['drv_harness|K|'+k_ for k_ in m['keys']] or [None]; V0_=V.astype(float).copy(); dd,j=kt.query(V0_,8); h_=np.stack([((V0_-ct[j[:,k_]])*nt[j[:,k_]]).sum(1) for k_ in range(8)],1); near=(dd[:,0]<.022)&(V0_[:,2]>.40); need=np.where(near,np.clip(.0022-h_.min(1),0,.012),0.); nm_=nt[j].mean(1); nm_/=np.maximum(np.linalg.norm(nm_,axis=1),1e-9)[:,None]; tr=cKDTree(V0_); r_=tr.query_ball_point(V0_,.024); up__=np.array([need[q].max() for q in r_]); up__=np.array([up__[q].mean() for q in r_]); nm_=np.stack([nm_[q].mean(0) for q in r_]); nm_/=np.maximum(np.linalg.norm(nm_,axis=1),1e-9)[:,None]; off_=nm_*up__[:,None]; V=(V0_+off_).astype(V.dtype)
        for k_ in keys_:
            if k_: D[k_]=(D[k_].astype(float)+off_).astype(D[k_].dtype)
        print('straps: keys',m['keys'][:3],'points too deep',int((need>0).sum()),'lifted at most mm',round(up__.max()*1e3,1))
    if n=='drv_suitcollar':      # only the stand-up collar: the two shoulder tabs crumple as soon as an arm moves
        kq,lq=comps(V,T); big=np.bincount(lq).argmax(); T=T[lq[T[:,0]]==big]; u_,iv=np.unique(T,return_inverse=True); T=iv.reshape(-1,3).astype(T.dtype); V,N,UV,C,Q,A,cls=[x[u_] for x in (V,N,UV,C,Q,A,cls)]
    if n in SKIN and not m['keys']: m['keys']=['Basis']; D[n+'|K|Basis']=V.astype(np.float32)
    BW=bodyw(m,V)
    if n=='drv_hands': cls=np.where(cls==7,16,cls).astype(np.uint8); HC=(V.copy(),C.copy())
    if n=='drv_gloves':      # instead of colours: distance in mm to the seam between back and palm, distance to the wrist panel, where the piping runs. The shader draws sharp lines from them
        from scipy.spatial import cKDTree
        g_=np.load(O+'glove_fields.npz'); dd,j=cKDTree(g_['P']).query(D['drv_gloves|V']); assert dd.max()<1e-4,dd.max(); f_={k:g_[k][j] for k in('gsd','gp','fk','gq')}; m0=cls==CLS['kart_glove']; C=C.copy(); mr=lambda x,a,b:np.clip((x-a)/(b-a),0,1)
        C[m0]=np.clip(np.c_[.5+f_['gsd']/16,.5+np.maximum(f_['gp'],(f_['fk']-.45)*24)/16,1-mr(f_['gq'],.25,.60)][m0],0,1); print('glove fields: piping on',int(((np.abs(f_['gsd'])<.8)&(f_['gq']<.4)&m0).sum()),'points, panel',int(((C[:,1]<.5)&m0).sum()))
    if n=='kart_decals': V,N,UV,C,Q,A,cls,T=conform(V,N,UV,C,Q,A,cls,T); BW=np.zeros((len(V),4)); V,N,T,k_,l_=lift(V,N,T); A=openao(V,N,A); T=numbers(V,N,T,k_,l_,UV); BW[:,1]=.6; DEC=(V,T)
    if n=='drv_top':      # triangles where the film's cloth joins sleeve and flank: own vertices, so that they can disappear while the arm is up
        from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components      # single points that count as trunk in the middle of the sleeve take the share of their neighbours, otherwise the arm has a hole there as soon as it goes up
        wq=np.unique(np.round(V*1e5).astype(np.int64),axis=0,return_inverse=True)[1].ravel(); tq=wq[T]; nq=wq.max()+1; aq=np.zeros(nq); aq[wq]=BW[:,2]; ed=np.concatenate([tq[:,[0,1]],tq[:,[1,2]],tq[:,[2,0]]]); ed=np.r_[ed,ed[:,::-1]]
        lo_=aq<.2; e_=ed[lo_[ed].all(1)]; kn_,lb_=connected_components(coo_matrix((np.ones(len(e_)),(e_[:,0],e_[:,1])),shape=(nq,nq)),False); big=np.bincount(lb_[lo_]).argmax(); isl=np.where(lo_&(lb_!=big))[0]; fill=0
        for l_ in np.unique(lb_[isl]):
            m_=np.where(lb_==l_)[0]; r_=np.unique(ed[np.isin(ed[:,0],m_)&~np.isin(ed[:,1],m_),1])
            if len(m_)<=12 and len(r_) and aq[r_].min()>.12: aq[m_]=aq[r_].mean(); fill+=len(m_)
        ch=np.isin(wq,isl); BW=BW.copy(); BW[ch,2]=aq[wq[ch]]; print('sleeve: points taken from trunk to arm',fill,'of',len(isl))
        a_=BW[T][:,:,2]; sm=(np.ptp(a_,axis=1)>.12)&(a_.max(1)>.26)&(a_.min(1)<.2)
        Ts=T[sm]; dup,iv=np.unique(Ts,return_inverse=True); iv=iv.reshape(-1,3); n0=len(V); sd_=np.zeros(len(dup),int); sd_[iv]=np.round(BW[Ts[np.arange(len(Ts)),a_[sm].argmax(1)],3]).astype(int)[:,None]; T=T.copy(); T[sm]=n0+iv; V,N,UV,C,Q,A,cls,BW=[np.concatenate([x,x[dup]]) for x in (V,N,UV,C,Q,A,cls,BW)]; SEAM=(n0,3+sd_); D=dict(D)
        for k_ in list(D):
            if k_.startswith('drv_top|K|') or k_ in('drv_top|V','drv_top|N'): D[k_]=np.concatenate([D[k_],D[k_][dup]])
        print('seam between sleeve and body:',len(Ts),'triangles',len(dup),'points')
    if n=='drv_top':      # the long sleeves as triangles of their own: a T-shirt leaves them out
        TOP=(V.copy(),BW.copy()); code=np.zeros(len(V),np.uint8); code[SEAM[0]:]=SEAM[1]; rb=np.r_[RB,RB[dup]]; assert len(rb)==len(V)
        from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components      # only the sleeve: the flank beside the elbow lies in the same distance along the arm, but hangs on the trunk
        wl_=np.unique(np.round(V*1e5).astype(np.int64),axis=0,return_inverse=True)[1].ravel(); own=np.arange(len(T))[~np.isin(T,np.arange(SEAM[0],len(V))).any(1)]; t_=T[own]; t_=wl_[t_[rb[t_].min(1)>.402]]; k_n,lab=connected_components(coo_matrix((np.ones(len(t_)*2),(np.r_[t_[:,0],t_[:,1]],np.r_[t_[:,1],t_[:,2]])),shape=(wl_.max()+1,)*2),False); arm_=np.zeros(k_n,bool); arm_[np.unique(lab[wl_[(BW[:,2]>.5)&(rb>.45)]])]=True; isarm=arm_[lab[wl_]]&(rb>.402); 
        # triangles on the line of the hem are divided there, both halves get their own points: the edge of the short sleeve is one clean line
        CUT=float(os.environ.get('CUT','.40')); f_=np.where(isarm,np.maximum(rb-CUT,1e-4),np.minimum(rb-CUT,-1e-3)); seam_=(T>=SEAM[0]).any(1); cn=(f_[T]>0).sum(1); mix=(cn>0)&(cn<3)&~seam_; nV=len(V); ed_={}; ea=[]; Tb,Ta=[],[]
        def cut_(a,b):      # a on the short sleeve, b on the long one
            if (a,b) not in ed_: ed_[(a,b)]=len(ea); ea.append((a,b))
            return -1-ed_[(a,b)]
        for t_ in T[mix].tolist():
            g=[bool(f_[x]>0) for x in t_]; l=g.index(sum(g)==1); i0,i1,i2=t_[l],t_[(l+1)%3],t_[(l+2)%3]; L=g[l]; m1,m2=(cut_(i1,i0),cut_(i2,i0)) if L else (cut_(i0,i1),cut_(i0,i2)); (Ta if L else Tb).append((i0,m1,m2)); (Tb if L else Ta).extend([(m1,i1,i2),(m1,i2,m2)])
        ea=np.array(ea); nM=len(ea); tt_=np.clip(-f_[ea[:,0]]/(f_[ea[:,1]]-f_[ea[:,0]]),.001,.999); fx=lambda q,o:(lambda q:np.where(q<0,o-1-q,q))(np.array(q,np.int64)); Bt=np.r_[((cn==3)|(seam_&(cn>0)))[~mix],np.zeros(len(Tb),bool),np.ones(len(Ta),bool)]; T=np.concatenate([T[~mix],fx(Tb,nV).astype(T.dtype),fx(Ta,nV+nM).astype(T.dtype)])
        def mid_(x,disc=False):
            q=tt_.reshape((-1,)+(1,)*(x.ndim-1)); y=x[ea[:,0]] if disc else (x[ea[:,0]].astype(float)*(1-q)+x[ea[:,1]].astype(float)*q).astype(x.dtype); return np.concatenate([x,y,y])
        V,N,UV,C,A=[mid_(x) for x in (V,N,UV,C,A)]; N=N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9); Q,cls=mid_(Q,True),mid_(cls,True); sd3=BW[ea[:,1],3]; BW=mid_(BW); BW[nV:,3]=np.r_[sd3,sd3]; code=np.r_[code,np.zeros(2*nM,np.uint8)]; rb=np.r_[rb,np.full(2*nM,CUT)]
        for k_ in list(D):
            if k_.startswith('drv_top|K|') or k_ in('drv_top|V','drv_top|N'): D[k_]=mid_(D[k_])
        print('hem line: divided',int(mix.sum()),'triangles at',nM,'points'); ub=np.unique(T[Bt]); sh_=np.intersect1d(ub,np.unique(T[~Bt])); mp=np.arange(len(V)); mp[sh_]=len(V)+np.arange(len(sh_)); T=T.copy(); T[Bt]=mp[T[Bt]]; code[np.setdiff1d(ub,sh_)]=7; code=np.r_[code,np.full(len(sh_),7,np.uint8)]; V,N,UV,C,Q,A,cls,BW=[np.concatenate([x,x[sh_]]) for x in (V,N,UV,C,Q,A,cls,BW)]
        for k_ in list(D):
            if k_.startswith('drv_top|K|') or k_ in('drv_top|V','drv_top|N'): D[k_]=np.concatenate([D[k_],D[k_][sh_]])
        TOPCODE=code; RBF=np.r_[rb,rb[sh_]]; print('long sleeves:',int(Bt.sum()),'triangles,',len(sh_),'points on the cut')
    if n=='kart_whip': A=np.ones_like(A)      # rays start inside the thin rod
    if n in SKIN: S.append((m,V,N,UV,C,Q,A,cls,T,BW)); continue
    bone=n if n in BONES else 'kart_engine' if n=='kart_engine' else (m['parents'][0] if m['parents'] else 'KART_root'); b=BONES.index(bone)
    if n not in BONES:      # bake the object's own small transform (helmet tilt and scale) into the mesh
        X=mat(m); V=V@X[:3,:3].T+X[:3,3]; N=N@np.linalg.inv(X[:3,:3]); N/=np.linalg.norm(N,axis=1)[:,None]
    if n=='drv_lapbelt':      # the lap belt lies on jacket and trousers instead of running through them: every place is moved outwards from the middle of the waist until it is clear of the cloth
        from scipy.spatial import cKDTree
        ax=np.array([-.17,.04]); ob=[]
        for c_ in('drv_top','drv_trousers','drv_harness'):
            tp_=[g_ for g_ in S if g_[0]['name']==c_]; VC=tp_[0][1].astype(float) if tp_ else D[c_+'|V'].astype(float)
            if c_ not in SKIN: XC=mat(PM[c_]); VC=VC@XC[:3,:3].T+XC[:3,3]
            TC=tp_[0][8] if tp_ else D[c_+'|T']; ok_=(tp_[0][9][:,2][TC]<.12).all(1) if tp_ and c_=='drv_top' else np.ones(len(TC),bool)
            if c_!='drv_trousers': assert tp_,'jacket and straps have to come before the belt'
            q_=VC[TC[ok_]]; ce=q_.mean(1); q_=q_[(ce[:,2]>.12)&(ce[:,2]<.62)&(np.hypot(*(ce[:,:2]-ax).T)<.42)]; ob.append(q_)
        q_=np.concatenate(ob); ar=np.linalg.norm(np.cross(q_[:,1]-q_[:,0],q_[:,2]-q_[:,0]),axis=1)/2; rg=np.random.default_rng(3); it=np.repeat(np.arange(len(q_)),np.maximum(1,np.ceil(ar/4e-6)).astype(int)); u_=rg.random((len(it),2)); fl=u_.sum(1)>1; u_[fl]=1-u_[fl]; sp_=q_[it,0]+(q_[it,1]-q_[it,0])*u_[:,:1]+(q_[it,2]-q_[it,0])*u_[:,1:]; pol=lambda P_:np.c_[np.arctan2(P_[:,1]-ax[1],P_[:,0]-ax[0])*.20,P_[:,2]]; rs_=np.hypot(*(sp_[:,:2]-ax).T); tr=cKDTree(pol(sp_)); V=V.astype(float); rv=np.hypot(*(V[:,:2]-ax).T); nb_=tr.query_ball_point(pol(V),.006); need=np.array([rs_[j_].max()+.0035-r_ if len(j_) else 0. for j_,r_ in zip(nb_,rv)]); kc_,lc_=comps(V,T); buck=np.zeros(len(V),bool)
        for c_ in range(kc_): i_=lc_==c_; buck|=i_&(np.ptp(V[i_][:,1])<.075)&(np.ptp(V[i_][:,2])<.06)      # the buckle stays where the straps meet
        need=np.where(buck,0,np.clip(need,0,.06)); tb=cKDTree(V); up_1=np.array([need[j_].max() for j_ in tb.query_ball_point(V,.030)]); up_1=np.array([up_1[j_].mean() for j_ in tb.query_ball_point(V,.030)]); up_1[buck]=np.percentile(up_1[~buck][cKDTree(V[~buck]).query(V[buck])[1]],80)+.001; d_=np.c_[(V[:,:2]-ax)/rv[:,None],np.zeros(len(V))]; kn=np.unique(np.c_[np.round(V*2e4),np.round(N*6)].astype(np.int64),axis=0,return_inverse=True)[1].ravel(); V=V+d_*up_1[:,None]; fn=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]); fn*=np.sign((fn*N[T].sum(1)).sum(1))[:,None]; a_=np.zeros((kn.max()+1,3)); [np.add.at(a_,kn[T[:,k_]],fn) for k_ in range(3)]; q_=a_[kn]; l_=np.linalg.norm(q_,axis=1); N=np.where((l_>1e-12)[:,None],q_/np.maximum(l_,1e-12)[:,None],N); print('lap belt: pieces',kc_,'buckle points',int(buck.sum()),'points in the cloth',int((need>0).sum()),'moved out at most mm',round(up_1.max()*1e3,1))
    if n in('drv_visor','drv_helmet'):      # normals weighted by the size of the faces: with evenly weighted ones the narrow bevel at the rim bent the reflection of the whole face beside it into teeth
        kn=np.unique(np.c_[np.round(V*2e4),np.round(N*6)].astype(np.int64),axis=0,return_inverse=True)[1].ravel(); fn=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]); sg_=np.sign((fn*(N[T].sum(1))).sum(1)); fn=fn*sg_[:,None]; a_=np.zeros((kn.max()+1,3)); [np.add.at(a_,kn[T[:,k_]],fn) for k_ in range(3)]; q=a_[kn]; l_=np.linalg.norm(q,axis=1); q=np.where((l_>1e-12)[:,None],q/np.maximum(l_,1e-12)[:,None],N); ang=np.degrees(np.arccos(np.clip((q*N).sum(1),-1,1))); print('normals by area',n,'changed degrees',np.percentile(ang,[50,90,100]).round(1)); N=q
    if n=='kart_swheel':      # the light rim of the spoke plate belongs to its edge, not to the whole plate
        pl=(np.abs(N[:,2])>.92)&(np.abs(V[:,2]+.0045)<.0027)&(np.hypot(V[:,0],V[:,1])<.17)&(C.max(1)<.09)&(np.ptp(C,axis=1)<.012); C=C.copy(); print('spoke plate: points',int(pl.sum()),'grey before',np.percentile(C[pl],[5,50,95]).round(3)); C[pl]=np.array([.0132,.0132,.0138])
    if n.startswith('kart_') and n not in('kart_decals','kart_webbing','kart_whip','kart_wheel_FL','kart_wheel_FR','kart_pad'):
        (V,N,UV,C,Q,A,cls,BW),T,dn=tess([V,N,UV,C,Q,A,cls,BW],T)
        if dn: print('large plates divided',n,'+%d triangles'%dn)
    G.append((n,b,V,N,UV,C,Q,A,cls,T,BW))
def cat(L,i): return np.concatenate([g[i] for g in L])
G.sort(key=lambda g:(g[0] in HEAD, g[0]))      # head parts last: the driver's own view skips them
parts=[];vs=0;ts=0;Tg=[]; out={k:[] for k in 'VNUCPAKBW'}
for n,b,V,N,UV,C,Q,A,cls,T,BW in G:
    o,T2=order(V,T); parts.append(dict(name=n,bone=b,v0=vs,nv=len(o),t0=ts,nt=len(T2),head=int(n in HEAD))); Tg.append(T2+vs); vs+=len(o); ts+=len(T2)
    for k,x in zip('VNUCPAKBW',(V,N,UV,C,Q,A,cls,np.full(len(V),b,np.uint8),BW)): out[k].append(x[o])
X={k:np.concatenate(v) for k,v in out.items()}; T=np.concatenate(Tg)
pk=Pack(bones=BONES,parts=parts,parent={n:(m['parents'][0] if m['parents'] else None) for m in M for n in [m['name']] if n in BONES},basis={n['name']:n['mb'] for n in M if n['name'] in BONES or n.get('empty')})
# detail levels: other triangles on the same vertices
LODS=[(.0006,1.),(.0018,1.2),(.0060,1.3),(.017,1.4)]
def lods(p,X,T,parts):
    t=O+'_kl'; X['V'].astype('<f4').tofile(t+'.v'); np.c_[X['N'],X['C']].astype('<f4').tofile(t+'.at'); T=T.copy()
    for a in parts: T[a['t0']:a['t0']+a['nt']]-=a['v0']
    T.astype('<u4').tofile(t+'.i')
    for j,(e,q) in enumerate(LODS):
        J=[]
        for a in parts:
            f=1.; n=a['name']
            if n=='kart_decals': f=[.3,.6,.9,1.2][j]
            if n in('drv_hands','drv_gloves','drv_top','drv_helmet'): f=.8
            if n in('kart_engine','kart_frame','kart_misc','kart_rear'): f=1.4
            J.append(dict(v0=a['v0'],nv=a['nv'],i0=a['t0']*3,ni=a['nt']*3,err=e*f,wn=e*.9,wc=e*2.2))
        json.dump(J,open(t+'.json','w')); print(subprocess.run(['nice','-n','5','node',B+'game/tools/simp_many.mjs',t],capture_output=True,text=True).stdout.strip()); I=np.fromfile(t+'_o.i','<u4'); c=json.load(open(t+'_o.json')); o=0; R=[]
        for a,n in zip(parts,c): R.append(I[o:o+n]+a['v0']); o+=n
        R=np.concatenate(R).reshape(-1,3); keyv=R.min(1); R=R[np.argsort(keyv,kind='stable')]; r=np.argmin(R,1); R=np.stack([R[np.arange(len(R)),(r+k)%3] for k in range(3)],1); pk.add(p+'idx%d'%(j+1),R.astype(np.uint32).reshape(-1,1))
    [os.remove(t+x) for x in('.v','.at','.i','.json','_o.i','_o.json')]
def attrs(pk,p,X):
    pk.quant(p+'pos',X['V'],16); pk.add(p+'nrm',oct8(X['N'])); pk.quant(p+'uv',X['U'],16); pk.add(p+'col',np.c_[enc(X['C']),np.round(np.clip(X['A'],0,1)*255).astype(np.uint8)]); pk.add(p+'par',np.c_[np.round(np.clip(X['P'],0,1)*255).astype(np.uint8),X['K']]); pk.add(p+'bone',X['B'].astype(np.uint8)[:,None]); w=X['W'].copy(); w[:,1:]*=255; pk.add(p+'bw',np.round(w).astype(np.uint8))
attrs(pk,'r_',X); pk.add('r_idx',T.astype(np.uint32).reshape(-1,1)); lods('r_',X,T,parts)
# deforming parts
def normals(V,T,weld):
    f=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]); n=np.zeros((weld.max()+1,3)); [np.add.at(n,weld[T[:,k]],f) for k in range(3)]; n=n[weld]; return n/np.maximum(np.linalg.norm(n,axis=1)[:,None],1e-12)
st=sorted({int(k[6:]) for m,*_ in S for k in m['keys'] if k.startswith('steer_')}|{0}); ln=[0]; _keep=[-90,-75,-60,-45,-30,-20,-10,0,10,20,30,45,60,75,90]; st=[x for x in st if x in _keep] if len(st)>len(_keep) else st; print('steer poses',st,'lean poses',ln)
parts=[];vs=0;ts=0;Tg=[]; out={k:[] for k in 'VNUCPAKBW'}; EM={e['name']:e['mb'] for e in M}; _mt=lambda n:np.array(EM[n],float).reshape(4,4); _cs=_mt('KART_column')@_mt('KART_steer'); AX0,AX1=_cs[:3,3],_mt('KART_column')[:3,2]; print('wheel axis',AX0.round(3),AX1.round(3))
def turnw(p,g):
    c,s_=np.cos(g),np.sin(g); q=p-AX0; return q*c+np.cross(AX1,q)*s_+np.outer(q@AX1,AX1)*(1-c)+AX0
# the bare hand runs smoothly into the bare arm: over the 19 mm in which both lie on each other the hand takes the surface, the normals and the colour of the arm and dives under it
if 'drv_arms|V' in D:
    from scipy.spatial import cKDTree
    ma_=[m for m in M if m['name']=='drv_arms'][0]; AT=D['drv_arms|T']; aw_=np.unique(np.round(D['drv_arms|V']*1e5).astype(np.int64),axis=0,return_inverse=True)[1].ravel()
    mh_=[x for x in S if x[0]['name']=='drv_hands'][0]; hv=mh_[1]; ht=mh_[8]; w_=np.unique(np.round(hv*1e5).astype(np.int64),axis=0,return_inverse=True)[1].ravel(); t_=w_[ht]; e_=np.sort(np.concatenate([t_[:,[0,1]],t_[:,[1,2]],t_[:,[2,0]]]),1); ue,c_=np.unique(e_,axis=0,return_counts=True); bd=np.isin(w_,np.unique(ue[c_==1])); hb=D['drv_hands|K|Basis']; fl=np.zeros(len(hb),bool)
    for sd in(0,1):
        i_=np.where(bd&((hb[:,1]>.04)==bool(sd)))[0]; q_=np.linalg.norm(hb[i_]-AX0,axis=1); fl[i_[q_>np.percentile(q_,20)]]=True
    HU=.019-cKDTree(hb[fl]).query(hb)[0]; HT=ss(HU,-.012,.004); HD=.0008-.0018*ss(HU,.004,.017); print('wrist: points of the hand that follow the arm',int((HT>.01).sum()))
    aA=[x for x in S if x[0]['name']=='drv_arms'][0]; dd,j=cKDTree(D['drv_arms|K|'+ma_['keys'][0]]).query(hb,3); g_=1/(dd+1e-4)**2; g_/=g_.sum(1,keepdims=True); HAO=(aA[6][j]*g_).sum(1); mh_[4][:]=mh_[4]*(1-HT[:,None])+(aA[4][j]*g_[:,:,None]).sum(1)*HT[:,None]; mh_[6][:]=mh_[6]*(1-HT)+HAO*HT
# at large wheel angles the cloth folds through itself in the crook of the elbow: there it is relaxed without losing volume (Taubin), more the further the wheel is turned
def relax(q,T_,weld,w,it):
    from scipy.sparse import coo_matrix
    t=weld[T_]; k=weld.max()+1; e=np.concatenate([t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]]); A_=coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(k,k)).tocsr(); A_.data[:]=1; A_=A_.multiply(1/np.maximum(A_.sum(1),1)).tocsr(); c=np.maximum(np.bincount(weld,minlength=k),1); x=np.stack([np.bincount(weld,q[:,j],minlength=k)/c for j in range(3)],1); ww=(np.bincount(weld,w,minlength=k)/c)[:,None]
    for _ in range(it):
        for f in(.55,-.57): x=x+f*ww*(A_@x-x)
    return x[weld]
PZ=[[] for _ in st+ln]; NZ=[[] for _ in st+ln]; S.sort(key=lambda s:(s[0]['name'] in HEAD,s[0]['name']))
for m,V,N,UV,C,Q,A,cls,T_,BW in S:
    n=m['name']; o,T2=order(V,T_); u,weld=np.unique(np.round(V*1e5).astype(np.int64),axis=0,return_inverse=True); weld=weld.ravel(); parts.append(dict(name=n,v0=vs,nv=len(o),t0=ts,nt=len(T2),head=int(n in HEAD),arc=int(n in('drv_hands','drv_gloves')))); Tg.append(T2+vs); vs+=len(o); ts+=len(T2); arc=n in('drv_hands','drv_gloves')
    for k,x in zip('VNUCPAKBW',(V,N,UV,C,Q,A,cls,np.full(len(V),CODE.get(n,0),np.uint8) if n!='drv_top' else TOPCODE,BW)): out[k].append(x[o])
    b0=D[n+'|K|'+m['keys'][0]]; n0=normals(b0,T_,weld)
    for i,s in enumerate(st+ln):
        k=('steer_%d'%s if s else m['keys'][0]) if i<len(st) else ('lean_%d'%s if s else 'lean'); kk=n+'|K|'+k; q=D[kk] if kk in D else b0; q=turnw(q.astype(float),np.radians(s)) if arc and i<len(st) and 'KART_steer' in m['parents'] else q; nn=normals(q,T_,weld)
        if i>=len(st):
            if kk not in D and n+'|K|lean' in D: q=D[n+'|K|lean']; nn=normals(q,T_,weld)
            q=q-(D[n+'|K|steer_%d'%s] if s and (n+'|K|steer_%d'%s) in D and kk in D else b0)      # lean poses as offsets
        if n=='drv_top' and i<len(st) and abs(s)>35:
            w_=ss(RBF,.20,.34)*(1-ss(RBF,.70,.86))*(BW[:,2]>.08)*ss(abs(s),35.,75.); q1=relax(q.astype(float),T_,weld,w_,40); dm=np.linalg.norm(q1-q,axis=1)*1e3; print('elbow relaxed at',s,'points',int((w_>.05).sum()),'moved mm',np.percentile(dm[w_>.05],[50,90,100]).round(1) if (w_>.05).any() else 0); q=q1; nn=normals(q,T_,weld)
        if n=='drv_hands' and i<len(st) and 'drv_arms|V' in D:
            a_=D['drv_arms|K|'+('steer_%d'%s if s else ma_['keys'][0])].astype(float); na=normals(a_,AT,aw_); dd,j=cKDTree(a_).query(q,4); g_=1/(dd+1e-4)**2; g_/=g_.sum(1,keepdims=True); pa=(a_[j]*g_[:,:,None]).sum(1); n_=(na[j]*g_[:,:,None]).sum(1); n_/=np.maximum(np.linalg.norm(n_,axis=1,keepdims=True),1e-9); q=q-n_*((((q-pa)*n_).sum(1)-HD)*HT)[:,None]; nn=nn*(1-HT[:,None])+n_*HT[:,None]; nn/=np.maximum(np.linalg.norm(nn,axis=1,keepdims=True),1e-9)
            if i==0: np.savez(O+'wrist_ao.npz',t=HT[o],ao=HAO[o])
        if n=='drv_top' and i<len(st) and s==0 and FILM: dd,j=cKDTree(FILMP).query(q); np.savez(O+'film_ao.npz',t=(dd<1e-5)[o],s=FILMS[j][o])
        PZ[i].append(q[o]); NZ[i].append(nn[o])
X={k:np.concatenate(v) for k,v in out.items()}; T=np.concatenate(Tg); attrs(pk,'s_',X); pk.add('s_idx',T.astype(np.uint32).reshape(-1,1)); lods('s_',X,T,parts)
ps=np.stack([np.concatenate(p) for p in PZ[:len(st)]]); lo,hi=ps.reshape(-1,3).min(0),ps.reshape(-1,3).max(0); pl=np.stack([np.concatenate(p) for p in PZ[len(st):]]); LR=float(np.abs(pl).max())+1e-6
packn=lambda n: ((oct8(n).astype(np.int32)&255)@np.array([1,256])).astype(np.uint16)[:,None]
for i,s in enumerate(st): pk.add(f's_pose{i}',np.c_[np.round((ps[i]-lo)/(hi-lo)*65535).astype(np.uint16),packn(np.concatenate(NZ[i]))])
for i,s in enumerate(ln): pk.add(f's_lean{i}',np.c_[np.round((pl[i]/LR*.5+.5)*65535).astype(np.uint16),packn(np.concatenate(NZ[len(st)+i]))])
# fingers away from the wheel: closed fist and flat hand as differences to the grip, only for the hands
hand={}; fp_=O+'kart_raw_fist.npz'
if os.path.exists(fp_):
    F_=np.load(fp_); hp_=[p for p in parts if p['name'] in('drv_gloves','drv_hands')]; assert len(hp_)==2 and max(p['v0'] for p in hp_)==min(p['v0'] for p in hp_)+min(hp_,key=lambda p:p['v0'])['nv']; v0_=min(p['v0'] for p in hp_)
    for k_ in('fist','flat'):
        if not all('%s|K|%s'%(n_,k_) in F_.files for n_ in('drv_gloves','drv_hands')): continue
        dq=[]; nq=[]
        for p in sorted(hp_,key=lambda p:p['v0']):
            x=[x for x in S if x[0]['name']==p['name']][0]; o=order(x[1],x[8])[0]; q=F_[p['name']+'|K|'+k_].astype(float); b_=D[p['name']+'|K|Basis'].astype(float); weld=np.unique(np.round(x[1]*1e5).astype(np.int64),axis=0,return_inverse=True)[1].ravel(); dq.append((q-b_)[o]); nq.append(normals(q,x[8],weld)[o])
        dq=np.concatenate(dq); nq=np.concatenate(nq); r_=float(np.abs(dq).max())+1e-6; hand[k_]=dict(v0=int(v0_),n=len(dq),r=r_); pk.add('s_'+k_,np.c_[np.round(dq/r_*32767+32768).astype(np.uint16),packn(nq)]); print('hand',k_,'moves at most %.0f mm'%(r_*1e3),int((np.abs(dq).max(1)>2e-4).sum()),'points')
pk.meta.update(hand=hand,skin=parts,steer=st,lean=ln,pmin=lo.tolist(),pmax=hi.tolist(),leanrange=LR)
# aerial: four displacement keys
w=[m for m in P if m['name']=='kart_whip'][0]; o,_=order(D['kart_whip|V'].astype(float),D['kart_whip|T']); b0=D['kart_whip|K|'+w['keys'][0]]; wd=np.stack([D['kart_whip|K|'+k]-b0 for k in w['keys'][1:]]); WR=float(np.abs(wd).max())+1e-6
for i,k in enumerate(w['keys'][1:]): pk.add('w_'+k,np.round(wd[i][o]/WR*32767).astype(np.int16))
# numbers: small grids laid on the pad and on the nose, and a table of digits as distances to their edge
sv=np.concatenate([D[k+'|V'] for k in('kart_shroud','kart_pad')]+[DEC[0]]).astype(float); o1=len(D['kart_shroud|V']); o2=o1+len(D['kart_pad|V']); stt=np.concatenate([D['kart_shroud|T'],D['kart_pad|T']+o1,DEC[1]+o2]); nv_,nn_,nu_,ni_=[],[],[],[]
for nm,n,u,r,(a0,a1),(b0,b1),wm in NUM:
    NX,NY=(13,7); H=(b1-b0); W_=max(a1-a0,H*1.30); ac=(a0+a1)/2; base=sum(map(len,nv_)); gr=[]
    for j in range(NY):
        for i in range(NX): a=ac+(i/(NX-1)-.5)*W_*1.06; b=b0+(j/(NY-1)-.5)*H*1.20+H/2; o=r*a+u*b+n*(wm+.08); t=cast(o,-n,sv,stt); gr.append(None if t is None else o-n*t)
    ok=[g is not None for g in gr]; print('number grid',nm,sum(ok),'of',len(ok)); fz=np.median([g@n for g in gr if g is not None]); gr=[(g if g is not None else r*(ac+((k%NX)/(NX-1)-.5)*W_*1.06)+u*(b0+((k//NX)/(NY-1)-.5)*H*1.20+H/2)+n*fz) for k,g in enumerate(gr)]; P_=np.array(gr).reshape(NY,NX,3); nd=(P_@n)
    from scipy.ndimage import uniform_filter; nd=np.maximum(nd,uniform_filter(nd,3)); P_=P_+n*((nd-(P_@n))[...,None]+.0009); du=np.gradient(P_,axis=1); dv=np.gradient(P_,axis=0); nr=np.cross(du,dv); nr/=np.linalg.norm(nr,axis=-1,keepdims=True); nv_.append(P_.reshape(-1,3)); nn_.append(nr.reshape(-1,3)); uu,vv=np.meshgrid(np.linspace(-1.06,1.06,NX),np.linspace(-.10,1.10,NY)); nu_.append(np.c_[uu.ravel(),vv.ravel(),np.full(uu.size,W_/2/H),np.full(uu.size,float(['head','nose','left','right','rear'].index(nm)))]); ii=[]
    for j in range(NY-1):
        for i in range(NX-1): q=base+j*NX+i; ii+=[q,q+1,q+NX+1,q,q+NX+1,q+NX]
    ni_.append(np.array(ii)); pk.meta.setdefault('numasp',[]).append(W_/2/H)
pk.add('n_pos',np.concatenate(nv_).astype(np.float32)); pk.add('n_nrm',np.concatenate(nn_).astype(np.float32)); pk.add('n_uv',np.concatenate(nu_).astype(np.float32)); pk.add('n_idx',np.concatenate(ni_).astype(np.uint16).reshape(-1,1))
from PIL import Image,ImageDraw,ImageFont; import cv2
CW,CH,SS=64,80,8; at=np.zeros((CH,CW*10),np.uint8); ft=ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf',int(CH*SS*1.10)); adv=[]
for d in range(10):
    im=Image.new('L',(CW*SS,CH*SS),0); dr=ImageDraw.Draw(im); bb=dr.textbbox((0,0),str(d),font=ft); dr.text(((CW*SS-(bb[2]-bb[0]))/2-bb[0],(CH*SS-(bb[3]-bb[1]))/2-bb[1]),str(d),font=ft,fill=255); a=(np.asarray(im)>127).astype(np.uint8); dd=cv2.distanceTransform(a,cv2.DIST_L2,5)-cv2.distanceTransform(1-a,cv2.DIST_L2,5); dd=cv2.resize(dd,(CW,CH),interpolation=cv2.INTER_AREA)/SS; at[:,d*CW:(d+1)*CW]=np.clip(dd/6*127+128,0,255).astype(np.uint8); adv.append(((bb[2]-bb[0])/(CW*SS),(bb[3]-bb[1])/(CH*SS)))
print('digits',np.round(adv,2).tolist()); pk.add('digits',at.reshape(-1,1)); pk.meta.update(digit=[CW,CH,6.],digw=[a for a,b in adv],digh=adv[0][1])
FT={}
for sd in 'LR':
    m=PM['drv_shoe_'+sd]; X_=mat(m); v=D['drv_shoe_%s|V'%sd]@X_[:3,:3].T+X_[:3,3]; b=v[v[:,2]<v[:,2].min()+.012]; hl=[float(np.percentile(b[:,0],75)),float(b[:,1].mean()),float(v[:,2].min())]; top=v[v[:,2]>v[:,2].max()-.10]; m=PM['kart_pedal_'+sd]; X_=mat(m); q=D['kart_pedal_%s|V'%sd]@X_[:3,:3].T+X_[:3,3]; z=hl[2]+.155; f=v[np.abs(v[:,2]-z)<.012]; ball=[float(f[:,0].max()),float(f[:,1].mean()),z]; FT[sd]=dict(heel=hl,ball=ball,pivot=X_[:3,3].tolist(),lo=v.min(0).tolist(),hi=v.max(0).tolist(),pedhi=q.max(0).tolist(),pedlo=q.min(0).tolist())
print('feet',FT); pk.meta.update(whip=w['keys'][1:],whiprange=WR,body=dict(hip=HIP.tolist(),feet=FT,**RIGB)); pk.save(os.environ.get('OUTBIN',B+'game/gdev/assets/kart.bin')); print('rigid',len(X['V']),'tris',sum(p['nt'] for p in pk.meta['parts']),'skin tris',sum(p['nt'] for p in parts))
