import sys,json; sys.argv=['x','v2_dab20_1.42_6.4_219','0']; sys.path.insert(0,'/tmp/claude-0/s/193920598711/scratchpad/py')
import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('/tmp/claude-0/s/193920598711/scratchpad/py/vsim.py').read().split("n=int(sys.argv[2])")[0])
B=EV.copy(); B[:,0]+=[-2,2,0,2,2,-2]; B[:,1]+=[-4,-2,-4,-2,0,-4]; import time; t0=time.time()
for lab,base in (('on the marks',B),('aiming 2 m early / throttle 1 m later',B+np.array([-2,1,0,-1,0,0,-1.])*np.where(np.arange(7)[None]>=3,(B[:,4:5]>0),True))):
    for sig,nz in ((.6,.004),(1.0,.008),(1.5,.010)):
        rng=np.random.default_rng(7); M=[]
        for k in range(70):
            e=base.copy(); d=rng.normal(0,sig,(6,4)); fz=np.clip(rng.normal(1,.35,6),.3,2); e[:,0]+=d[:,0]; e[:,1]+=d[:,1]; bk=B[:,4]>0; e[bk,3]+=d[bk,2]; e[bk,6]+=d[bk,2]; e[bk,4]*=fz[bk]; M.append(go(e,None,nz,k)[:2])
        M=np.array(M); bad=~np.isfinite(M[:,0])|(M[:,1]>2.); g=M[~bad,0]; print(lab,'| error',sig,'m | off/spin %.1f%% | median %.2f | best of 5 clean %.2f | p90 %.2f | wide>1m %.0f%%'%(100*bad.mean(),np.median(g),np.percentile(g,20),np.percentile(g,90),100*(M[:,1]>1).mean()),round(time.time()-t0),flush=True)
