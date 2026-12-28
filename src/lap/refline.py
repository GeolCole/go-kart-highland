import numpy as np, json
from scipy.interpolate import CubicSpline, splprep, splev
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
T=json.load(open('/tmp/claude-0/s/193920598711/scratchpad/work/track.json'))
def resample_closed(P,ds,smooth=0.0):
    P=np.vstack([P,P[:1]]); tck,_=splprep(P.T,s=smooth,per=True); u=np.linspace(0,1,40001); q=np.array(splev(u,tck)).T
    S=np.r_[0,np.cumsum(np.hypot(*np.diff(q,axis=0).T))]; L=S[-1]; N=int(round(L/ds)); s=np.arange(N)*L/N; ut=np.interp(s,S,u)
    p=np.array(splev(ut,tck)).T; d1=np.array(splev(ut,tck,der=1)).T; d2=np.array(splev(ut,tck,der=2)).T
    k=(d1[:,0]*d2[:,1]-d1[:,1]*d2[:,0])/np.hypot(*d1.T)**3; th=np.unwrap(np.arctan2(d1[:,1],d1[:,0])); return p,th,k,s,L
def ray_limits(p,th,maxn=9.0,guide=None):
    """distance from ref to each limit along +left normal / -right normal"""
    nx=np.c_[-np.sin(th),np.cos(th)]
    ring=lambda a: LineString(a+a[:1])
    lines={'L':ring(T['left']),'R':ring(T['right']),'RA':ring(T['right_asphalt'])}
    out={}
    for k,l in lines.items():
        sg=1 if k=='L' else -1; r=np.empty(len(p))
        for i in range(len(p)):
            seg=LineString([p[i],p[i]+sg*maxn*nx[i]]); x=seg.intersection(l)
            if x.is_empty: r[i]=maxn; continue
            g=[x] if x.geom_type=='Point' else list(x.geoms); r[i]=min(Point(p[i]).distance(q) for q in g)
        out[k]=sg*r
    ap={}
    for name,a in T['aprons'].items():
        pol=Polygon(a['poly']).buffer(0); sg=1 if a['side']=='L' else -1; r=np.full(len(p),np.nan)
        for i in range(len(p)):
            seg=LineString([p[i],p[i]+sg*maxn*nx[i]]); x=seg.intersection(pol)
            if x.is_empty: continue
            r[i]=sg*Point(p[i]).distance(x)
        ap[name]=(a['side'],r)
    return out,ap
if __name__=='__main__':
    C=np.array(T['centre'])
    p,th,k,s,L=resample_closed(C[::4],1.0,smooth=60); print('ref len',L,len(p),'max|k|',abs(k).max(),'Rmin',1/abs(k).max())
    lim,ap=ray_limits(p,th); print({a:(round(b.min(),2),round(b.max(),2)) for a,b in lim.items()}); print({a:np.isfinite(b[1]).sum() for a,b in ap.items()})
    np.savez('/tmp/claude-0/s/193920598711/scratchpad/work/ref0.npz',p=p,th=th,k=k,s=s,L=L,nL=lim['L'],nR=lim['R'],nRA=lim['RA'],**{'ap_'+a:b[1] for a,b in ap.items()})
