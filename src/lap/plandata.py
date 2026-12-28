"""Everything the plan, guide and film need, in local metres (origin NZTM 1298330, 5003410), from the final solution."""
import pickle,numpy as np,json
W='/tmp/claude-0/s/193920598711/scratchpad/work/'
r=pickle.load(open(W+'final.pkl','rb')); T=json.load(open(W+'track.json')); O=np.array([1298330.,5003410.])
X,o,dt,P=r['X'],r['out'],r['dt'],r['path']-O; N=len(P)
seg=np.hypot(*np.diff(np.vstack([P,P[:1]]),axis=0).T); s=np.r_[0,np.cumsum(seg)][:-1]; L=float(seg.sum()); t=np.r_[0,np.cumsum(dt)][:-1]; lap=r['lap']
hd=np.unwrap(r['head']); v=X[:,2]*3.6; thr=np.clip(X[:,6],0,1); brk=np.clip(X[:,7],0,1); steer=X[:,5]; ay=o[:,5]; ax=o[:,6]
cL=r['nL']-X[:,0]-.685; cR=-(r['nR']-X[:,0])-.685     # clearance kart side -> wall
left=np.array(T['left'])-O; right=np.array(T['right'])-O; centre=np.array(T['centre'])-O
def at(q): return int(np.argmin(np.abs(s-q)))
def runs(on):
    out=[];i=0
    while i<N:
        if on[i]:
            j=i
            while j<N and on[j]: j+=1
            out.append((i,j)); i=j
        i+=1
    return out
LR=[q for q in runs(thr<.95) if s[min(q[1],N-1)]-s[q[0]]>1.0]; BR=runs(brk>.02)
def clean_brakes():
    raw=brk.copy(); brk[:]=0.; ev=[]
    G=[]
    for a,b in BR:
        if G and s[a]-s[G[-1][1]]<6: G[-1]=(G[-1][0],b)
        else: G.append((a,b))
    for a,b in G:
        imp=float((raw[a:b+1]*dt[a:b+1]).sum())
        if imp<.02: continue
        pk=.20; T_=max(imp/pk+.175,.38); t0=float((t[a:b+1]*raw[a:b+1]*dt[a:b+1]).sum()/imp)-T_/2; tt=t-t0; ev.append((int(np.searchsorted(t,t0)),int(np.searchsorted(t,t0+T_))))
        brk[:]=np.maximum(brk,pk*np.clip(np.minimum(tt/.15,(T_-tt)/.20),0,1))
    return ev
BR=clean_brakes()
NAMES=[('T1','lift'),('T2','lift'),('T5-6','brake'),('T7','lift'),('T8','brake'),('T16-17','lift')]
assert len(LR)==len(NAMES),[(s[a],s[b]) for a,b in LR]
ACT=[]
for k,((i,j),(c,kind)) in enumerate(zip(LR,NAMES)):
    d=dict(n=k+1,c=c,kind=kind,lift=float(s[i]),full=float(s[j]))
    for (a,b) in BR:
        if i<=a<=j: d.setdefault('on',float(s[a])); d['off']=float(s[b])
    assert ('on' in d)==(kind=='brake'),d
    ACT.append(d)
for a in ACT:
    i,j=at(a['lift']),at(a['full']); a.update(t_lift=float(t[i]),dur=float(t[j]-t[i]),v_in=float(v[i]),v_min=float(v[i:j+1].min()),s_vmin=float(s[i+int(v[i:j+1].argmin())]),v_out=float(v[j]))
    if 'on' in a: b,c=at(a['on']),at(a['off']); a.update(t_on=float(t[b]),bdur=float(t[c]-t[b]),bpk=float(brk[b:c+1].max()),bmean=float(brk[b:c+1].mean()),v_on=float(v[b]),v_off=float(v[c]))
_A=[('L',84.9),('R',125.9),('R',165.4),('L',193.4),('R',211.4),('L',225.0),('R',293.8),('L',372.3),('R',400.3),('L',412.8),('L',454.8),('R',469.3),('L',495.8),('R',519.3),('L',532.4),('R',547.9),('L',565.4)]   # turn names fixed; apex = closest point to the inside tyres near each
COR=[]
for k,(side,q0) in enumerate(_A):
    cl=cL if side=='L' else cR; w_=np.where(np.abs(s-q0)<7)[0]; ap=int(w_[cl[w_].argmin()]); near_=w_[cl[w_]<cl[ap]+.03]; ap=int(near_[np.argmin(np.abs(s[near_]-q0))]); sg=1 if side=='L' else -1; on=ay*sg>.25; a=b=ap
    if not on[ap]: on[max(0,ap-4):ap+5]=True
    while a>0 and on[a-1]: a-=1
    while b<N-1 and on[b+1]: b+=1
    mv=a+int(v[a:b+1].argmin()); COR.append(dict(n=k+1,side=side,s0=float(s[a]),s1=float(s[b]),s_apex=float(s[ap]),apex=P[ap].tolist(),v_apex=float(v[ap]),v_min=float(v[mv]),clear=float(cl[ap]),peak_g=float(np.abs(ay[a:b+1]).max())))
if __name__=='__main__':
    json.dump(dict(lap=lap,L=L,act=ACT,cor=COR,mu=r['p']['mu'],mass=r['p']['m']),open(W+'plan.json','w'),indent=1)
    print('lap',lap,'L',L); [print({k:(round(x,2) if isinstance(x,float) else x) for k,x in a.items()}) for a in ACT]
