"""work/struct_raw.npz -> assets/struct.bin : everything built, thinned by the distance at which a driver can see it, in 40 m chunks. Colour (sqrt) + occlusion, roughness, metal, emission, class per vertex."""
import sys,json,subprocess,numpy as np; B='/work/'; sys.path.insert(0,B+'game/tools'); from gpk import Pack,oct8,order; from scipy.spatial import cKDTree
O=B+'game/work/'; D=np.load(O+'struct_raw.npz'); J=json.load(open(O+'struct_raw.json')); V,LT,LV,N,C,P,A,MI,OI=[D[k] for k in ('V','LT','LV','N','C','P','A','MI','OI')]; K=float(sys.argv[1]) if len(sys.argv)>1 else .0006
# the Castrol board got a new drawing (tools/castrol.py): takes the place of the old lettering, with the colours of the board materials and one even light value
cz=np.load(O+'castrol.npz'); oi_=[n[0] for n in J['names']].index('castrol_name'); keep=OI!=oi_; oldc=LT[~keep].ravel(); ao_=float(np.median(A[oldc])); nl,nv_=len(LV),len(V); v_,t_=cz['V'].astype(np.float32),cz['T']; k_=len(t_); mn_=[dict(ST_board_white='WHITE_').get(str(x),str(x)) for x in cz['names']]; wh_=next(m for m in J['mats'] if m in('ST_ink_white','ST_white_vinyl','ST_sign_white')); mi_=np.array([J['mats'].index(wh_ if x=='WHITE_' else x) for x in mn_])[cz['M']]
def matcol(m): c=LT[(MI==m)&keep].ravel() if ((MI==m)&keep).any() else LT[MI==m].ravel(); return C[c].mean(0),P[c].mean(0)
mc_={m:matcol(m) for m in np.unique(mi_)}; fn_=np.cross(v_[t_[:,1]]-v_[t_[:,0]],v_[t_[:,2]]-v_[t_[:,0]]); fn_/=np.maximum(np.linalg.norm(fn_,axis=1),1e-12)[:,None]; nb_=fn_.mean(0); nb_/=np.linalg.norm(nb_)
V=np.concatenate([V,v_]); LV=np.concatenate([LV,(t_.ravel()+nv_).astype(LV.dtype)]); LT=np.concatenate([LT[keep],(np.arange(k_*3).reshape(-1,3)+nl).astype(LT.dtype)]); N=np.concatenate([N,np.repeat(nb_[None],k_*3,0).astype(N.dtype)]); A=np.concatenate([A,np.full(k_*3,ao_,A.dtype)]); C=np.concatenate([C,np.repeat(np.array([mc_[m][0] for m in mi_]),3,0).astype(C.dtype)]); P=np.concatenate([P,np.repeat(np.array([mc_[m][1] for m in mi_]),3,0).astype(P.dtype)]); MI=np.concatenate([MI[keep],mi_.astype(MI.dtype)]); OI=np.concatenate([OI[keep],np.full(k_,oi_,OI.dtype)]); print('castrol: new triangles',k_,'light',round(ao_,2),'white from',wh_)
lz=np.load(O+'letters.npz')
for n_ in sorted({k[:-2] for k in lz.files}):      # finer curves for the big letters: same material and light as before
    o_=[n[0] for n in J['names']].index(n_); w_=OI==o_; c_=LT[w_].ravel(); v_,t_=lz[n_+'|V'].astype(np.float32),lz[n_+'|T']; k_=len(t_)*3; av=lambda a:np.median(a[c_],0); e_=[av(N),av(C),av(P),av(A)]; e_[0]=e_[0]/np.linalg.norm(e_[0]); m_=MI[w_][0]; nv_,nl=len(V),len(LV)
    V=np.concatenate([V,v_]); LV=np.concatenate([LV,(t_.ravel()+nv_).astype(LV.dtype)]); LT=np.concatenate([LT[~w_],(np.arange(k_).reshape(-1,3)+nl).astype(LT.dtype)]); MI=np.concatenate([MI[~w_],np.full(len(t_),m_,MI.dtype)]); OI=np.concatenate([OI[~w_],np.full(len(t_),o_,OI.dtype)]); N,C,P=[np.concatenate([a,np.repeat(np.asarray(x,a.dtype)[None],k_,0)]) for a,x in zip((N,C,P),e_[:3])]; A=np.concatenate([A,np.full(k_,e_[3],A.dtype)])
TR=json.load(open(B+'game/gdev/assets/track.json')) if False else None
import pathlib; pd=np.load(B+'film/lapfilm.npz',allow_pickle=True); print(list(pd.keys())[:20])
cam=None
for k in pd.files:
    a=pd[k]
    if a.ndim==3 and a.shape[1:]==(4,4): cam=a[:,:3,3]; break
    if a.ndim==2 and a.shape[1]>=16: cam=a[:,[3,7,11]]; break
if cam is None: cam=np.c_[pd['x'],pd['y'],np.full(len(pd['x']),1.4)]
print('camera path',cam.shape,cam.min(0),cam.max(0)); kd=cKDTree(cam[::6])
def cls(n):
    n=n[3:] if n.startswith('ST_') else n
    if n in('chainlink_haze','platform_mesh'): return 4
    if 'glass' in n or n=='headlamp': return 1
    if n.startswith('carpaint') or n=='tail_lamp' or n.startswith('tractor_y') or n.startswith('tractor_g'): return 2
    if n.startswith('sail') or n in('membrane_white','shelter_cloth','cloth_green','flag_orange'): return 3
    if n in('display_text','interior_light','glow_warm','glow_red'): return 5
    if n.startswith(('ink_','text_','sign_','white_vinyl','red_vinyl','white_paint','arch_yellow')): return 6
    if 'rubber' in n: return 7
    if n.startswith(('galv','alumin','chrome','platform_rail','platform_steel')): return 8
    if 'statue' in n: return 9
    if n.startswith(('pad_concrete','precast','golf_kerb','golf_path','schist')): return 10
    if n.startswith('timber'): return 11
    return 0
CL=np.array([cls(n) for n in J['mats']],np.uint8); print({c:sorted({n for n,k in zip(J['mats'],CL) if k==c})[:12] for c in range(12)})
# one vertex per (position, normal, material); colour and occlusion averaged
c=LT.ravel(); q=np.c_[LV[c],np.round(N[c]*24).astype(np.int64)+30,np.repeat(MI,3),np.repeat(OI,3)].astype(np.int64); key=((((q[:,5]*400+q[:,4])*1000003+q[:,0])*64+q[:,1])*64+q[:,2])*64+q[:,3]; u,f,inv=np.unique(key,return_index=True,return_inverse=True); inv=inv.ravel(); n=len(u); cnt=np.bincount(inv,minlength=n)
avg=lambda a:np.stack([np.bincount(inv,a[c][:,i],minlength=n)/cnt for i in range(a.shape[1])],1); vc,vp,va,vn=avg(np.sqrt(np.clip(C,0,1))),avg(P),avg(A[:,None])[:,0],avg(N); vn/=np.maximum(np.linalg.norm(vn,axis=1)[:,None],1e-9); vv=V[LV[c[f]]].astype(float); vm=np.repeat(MI,3)[f]; T=inv.reshape(-1,3); print('unique',n)
_b=np.repeat(OI,3)[f]; _o=np.argsort(_b,kind='stable'); _s=np.searchsorted(_b[_o],np.arange(len(J['names'])+1))
for i in range(len(J['names'])):      # thin wires, rods and thin sheets get no usable occlusion from the bake
    w=_o[_s[i]:_s[i+1]]
    if len(w) and np.median(va[w])<.02: va[w]=.35 if 'wheel' in J['names'][i][0] else .85
# per object ranges
o=np.argsort(OI,kind='stable'); T=T[o]; oi=OI[o]; vo=np.repeat(OI,3)[f]; ov=np.argsort(vo,kind='stable'); mp=np.empty(n,np.int64); mp[ov]=np.arange(n); T=mp[T]; vv,vc,vp,va,vn,vm,vo=[a[ov] for a in (vv,vc,vp,va,vn,vm,vo)]
no=len(J['names']); tb=np.searchsorted(oi,np.arange(no+1)); vb=np.searchsorted(vo,np.arange(no+1)); L=[]; I=[]
for i in range(no):
    a,b=vb[i],vb[i+1]; p=vv[a:b]
    if tb[i+1]==tb[i]: L.append(dict(v0=int(a),nv=0,i0=int(tb[i]*3),ni=0,err=.01,wn=0,wc=0)); continue
    d=kd.query(p[::max(1,len(p)//400)])[0].min(); e=float(np.clip((d-1.)*K,.003,.08)); nm=J['names'][i][0]
    if any(w in nm for w in('tyre','wheel','chain','kerb','wires')): e=min(max(e*2,.007),.10)
    if nm.startswith('statue'): e=max(e,.006)
    if nm.startswith(('rd_big','pirelli_name','cow_','ss_','castrol_name')): e=.0004
    ex=float((p.max(0)-p.min(0)).max())+1e-6; L.append(dict(v0=int(a),nv=int(b-a),i0=int(tb[i]*3),ni=int((tb[i+1]-tb[i])*3),err=e,wn=1.5*e/ex,wc=3.*e/ex))
G=O+'sm'; vv.astype('<f4').tofile(G+'.v'); np.c_[vn,vc].astype('<f4').tofile(G+'.at'); lt=T-np.repeat(vb[:-1],np.diff(tb))[:,None]; lt.astype('<u4').tofile(G+'.i'); json.dump(L,open(G+'.json','w'))
print(subprocess.check_output(['node','--max-old-space-size=3000',B+'game/tools/simp_many.mjs',G],text=True).strip()); ni=np.array(json.load(open(G+'_o.json'))); I=np.fromfile(G+'_o.i','<u4').astype(np.int64).reshape(-1,3); ob=np.repeat(np.arange(no),ni//3); I+=vb[ob][:,None]
import os; [os.remove(G+x) for x in('.v','.at','.i','.json','_o.i','_o.json')]
r=[(int(ni[i]//3),J['names'][i][0]) for i in np.argsort(-ni)[:16]]; print(r)
# chunks
kl=CL[vm]; cen=vv[I].mean(1); GATE=np.array([n[0].startswith(('barrier_block','barrier_belting','barrier_washers')) for n in J['names']]); print('gate',[n[0] for n,g in zip(J['names'],GATE) if g]); mesh=np.where(GATE[ob],2,(kl[I[:,0]]==4).astype(int)); cell=np.floor(cen[:,:2]/40).astype(int); ck=(cell[:,0]+50)*1000+(cell[:,1]+50); ck[mesh==2]=0; pk=Pack(chunks=[]); out=[]; idx=[]; base=0; tbase=0
for m in (0,1,2):
    for k in np.unique(ck[mesh==m]):
        t=I[(mesh==m)&(ck==k)]; uq,iv=np.unique(t.ravel(),return_inverse=True); ord_,t2=order(vv[uq],iv.reshape(-1,3)); g=uq[ord_]; p=vv[g]; lo,hi=p.min(0),p.max(0); pk.meta['chunks'].append(dict(v0=base,nv=len(g),t0=tbase,nt=len(t2),lo=np.round(lo,4).tolist(),hi=np.round(hi,4).tolist(),mesh=int(m))); out.append((g,np.round((p-lo)/np.maximum(hi-lo,1e-6)*65535).astype(np.uint16))); idx.append(t2+0); base+=len(g); tbase+=len(t2)
g=np.concatenate([a for a,_ in out]); pk.add('pos',np.concatenate([b for _,b in out])); pk.add('nrm',oct8(vn[g])); pk.add('col',np.c_[np.round(np.clip(vc[g],0,1)*255),np.round(np.clip(va[g],0,1)*255)].astype(np.uint8)); pk.add('par',np.c_[np.round(np.clip(vp[g],0,1)*255),kl[g]].astype(np.uint8)); pk.add('idx',np.concatenate(idx).astype(np.uint32).reshape(-1,1)); print('verts',base,'tris',tbase,'chunks',len(pk.meta['chunks'])); pk.save(B+'game/gdev/assets/struct.bin')
