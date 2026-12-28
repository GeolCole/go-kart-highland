"""Mistake costs for the re-tuned plan (independent simulator), one group of corners per process."""
import sys,json; g=[int(c) for c in sys.argv[1]]; sys.argv=['x','v2_dab20_1.42_6.4_219','0']; sys.path.insert(0,'/tmp/claude-0/s/193920598711/scratchpad/py')
import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('/tmp/claude-0/s/193920598711/scratchpad/py/vsim.py').read().split("n=int(sys.argv[2])")[0])
B=EV.copy(); B[:,0]+=[-2,2,0,2,2,-2]; B[:,1]+=[-4,-2,-4,-2,0,-4]; N_=['T1','T2','T5-6','T7','T8','T16-17']
f=lambda e:(lambda a:(round(float(a[0]),2) if np.isfinite(a[0]) else 'spin',round(float(a[1]),1)))(go(e)); b=f(B); out={'base':b,'ev':B.round(1).tolist()}; 
d_=lambda a:(a[0] if a[0]=='spin' else round(a[0]-b[0],2),a[1])
for i in g:
    d={}
    for k,dx in (('lift4early',-4),('lift2early',-2),('lift2late',2),('lift4late',4)): e=B.copy(); e[i,0]+=dx; d[k]=d_(f(e))
    vv=X[np.searchsorted(S,B[i,1])%len(S),2]; e=B.copy(); e[i,1]+=.3*vv; d['throttle.3late']=d_(f(e)); e=B.copy(); e[i,1]-=3; d['throttle3mEarly']=d_(f(e)); e=B.copy(); e[i,1]-=5; d['throttle5mEarly']=d_(f(e))
    if B[i,4]>0:
        for k,dx in (('brake4early',-4),('brake3late',3)): e=B.copy(); e[i,3]+=dx; e[i,6]+=dx; d[k]=d_(f(e))
        e=B.copy(); e[i,4]*=2; d['twice as hard']=d_(f(e)); e=B.copy(); e[i,4]=0; d['no brake']=d_(f(e)); e=B.copy(); e[i,4]*=2; e[i,5]*=2.5; e[i,6]=e[i,3]+e[i,5]+.5; d['hard and long']=d_(f(e))
    out[N_[i]]=d; print(N_[i],d,flush=True)
if 0 in g:
    e=B.copy(); e[:,1]+=.3*11; print('all throttle .3 late',d_(f(e))); e=B.copy(); e[:,0]-=4; print('all lifts 4 early',d_(f(e))); e=B.copy(); e[:,4]=0; print('no brakes at all',d_(f(e)))
print('base',b,B.round(1).tolist()); json.dump(out,open(W+f'mist3_{"".join(map(str,g))}.json','w'))
