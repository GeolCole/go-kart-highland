import sys; sys.path.insert(0,'/tmp/claude-0/s/193920598711/scratchpad/py'); from ocp import resample_closed,solve; from final1 import w; import pickle
F=pickle.load(open('/tmp/claude-0/s/193920598711/scratchpad/work/final.pkl','rb')); ref=resample_closed(F['path'],1.0,smooth=0.0015*len(F['path'])*0.02)
C={'base':{},'grip-5':dict(mu=1.349),'grip+5':dict(mu=1.491),'m+10':dict(m=229.),'m-15':dict(m=204.),'hp-1':dict(hpw=5.4),'hp+1':dict(hpw=7.4),'vt46':dict(vtop=46.3/3.6),'vt50':dict(vtop=50.3/3.6),'gap60':dict(mb=.60),'gap40':dict(mb=.40)}
for k in sys.argv[1].split(','):
    r=solve(ref,{**F['p'],'lwin':None,**C[k]},w=w,maxit=400); print(k,round(r['lap'],3),r['status'],flush=True)
