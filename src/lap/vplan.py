"""Lap at the user's weight with the engine and top speed measured from the on-board video. Styles as in styles.py; simulator check with the same human-timing noise."""
import sys; sys.path.insert(0,'/tmp/claude-0/s/193920598711/scratchpad/py')
import numpy as np, pickle, json, os
W='/tmp/claude-0/s/193920598711/scratchpad/work/'
def solve_style(style,mu,hp=6.4,vt=48.3,m=219.,ds=.5):
    from ocp import resample_closed,solve; from final1 import w; from final4 import BWT; from mate6 import st,LB0
    F=pickle.load(open(W+'final.pkl','rb')); ref=resample_closed(F['path'],ds,smooth=0.0015*len(F['path'])*0.02); a,b=st(386),st(404.5)
    D=[(st(205),st(224)),(st(346),st(368))]; D3=D+[(st(544),st(562))]
    kw=dict(trail20=dict(bmax=.2,bwin=BWT,l1=0),dab20=dict(bmax=.2,bwin=D,l1=.02),dab3=dict(bmax=.2,bwin=D3,l1=.0),none=dict(bmax=.2,bwin=[],l1=0),free=dict(bmax=.3,bwin=None,l1=.0))[style]
    p={**F['p'],'mu':mu,'m':m,'hpw':hp,'vtop':vt/3.6,'lwin':None,**kw}; r=solve(ref,p,w=w,maxit=600)
    if style!='free':
        for tm in (.7,.9,.999):
            g=solve(ref,dict(p,lwin=[(-1,a),(b,LB0+5)],tmin_flat=tm,mu_init=2e-3),w=w,guess=(r['X'].copy(),r['U'].copy()),maxit=200)
            if g['ok']: r=g
    return r
def ev(r):
    from plandata import P as FP,s as fs,O
    Q=r['path']-np.array(O); X=r['X']; near=np.array([fs[np.argmin(((FP-q)**2).sum(1))] for q in Q]); off=(X[:,6]<.93)|(X[:,7]>.02); N=len(Q); i=0; o=[]
    while i<N:
        if off[i]:
            j=i
            while j<N and off[j]: j+=1
            I=np.arange(i,j); T=r['dt'][I].sum()
            if T>.1: B=I[X[I,7]>.03]; e=np.arange(i,min(j+30,N)); o.append(f"lift {near[i]:.1f}->{near[min(j,N-1)]:.1f} {T:.2f}s {X[i,2]*3.6:.1f}->{X[e,2].min()*3.6:.1f}"+(f" brake {near[B[0]]:.1f}-{near[B[-1]]:.1f} pk {X[I,7].max():.2f} {r['dt'][B].sum():.2f}s" if len(B) else ''))
            i=j
        i+=1
    return o
if __name__=='__main__':
    style,mu,hp=sys.argv[1],float(sys.argv[2]),float(sys.argv[3]); m=float(sys.argv[4]) if len(sys.argv)>4 else 219.; ds=float(sys.argv[5]) if len(sys.argv)>5 else .75
    r=solve_style(style,mu,hp,m=m,ds=ds); pickle.dump(r,open(W+f'v2_{style}_{mu}_{hp}_{m:.0f}.pkl','wb')); print(f"== {style} mu {mu} hp {hp} m {m}: lap {r['lap']:.3f} {r['status']} vmax {r['X'][:,2].max()*3.6:.1f} wall {r['wall']:.0f}s"); [print('   ',q) for q in ev(r)]
