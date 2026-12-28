import numpy as np,json,sys
sys.path.insert(0,'/tmp/claude-0/s/193920598711/scratchpad/py')
from scipy.ndimage import median_filter,gaussian_filter1d
D=np.load('work/dig.npz'); p,d,ss,L=D['p'],D['d'],D['ss'],float(D['L']); N=len(p); idx=np.arange(N); nrm=np.c_[-d[:,1],d[:,0]]
def clean(e): return median_filter(e,11,mode='wrap')
Lb=0.7*clean(D['L26'])+0.3*clean(D['L23']); 
R26=clean(D['R26']); R23=clean(D['R23'])
Rb=R26.copy(); ok=abs(R26-R23)<0.25; Rb[ok]=0.7*R26[ok]+0.3*R23[ok]
# left: survey layout changed a little between captures -> trust newest where they differ
bad=abs(clean(D['L26'])-clean(D['L23']))>0.25; Lb[bad]=clean(D['L26'])[bad]
def lin(arr,pts):
    pts=np.array(pts,float); a,b=int(np.ceil(pts[0,0])),int(np.floor(pts[-1,0])); ii=np.arange(a,b+1); arr[ii%N]=np.interp(ii,pts[:,0],pts[:,1])
# arch occlusion
for a in (Lb,Rb): lin(a,[(1922,a[1922]),(1942,a[1942])])
lin(Lb,[(2466,Lb[2466]),(2480,Lb[2480])]); lin(Lb,[(192,Lb[192]),(203,Lb[203])]) 
# start gantry occlusion (left end)
lin(Lb,[(N-14,Lb[N-14]),(N+6,Lb[6])])
# right side: concrete / asphalt joint on the main straight, pit boom, T1 entry tyre wall, pit exit
con=Rb.copy()
lin(con,[(2418,-2.55),(2438,-2.70)]); 
lin(con,[(30,con[30]),(80,con[80])])                   # boom gate: follow the slab edge
lin(con,[(160,con[160]),(166,-2.85),(172,-3.60),(176,-3.95),(190,-3.42),(200.5,-2.80),(203,-2.95),(217,-2.95)])
asp=con.copy()  # outer edge of asphalt strip / pit-exit merge lane
lin(asp,[(2437,-2.70),(2440,-3.6),(2445,-4.95),(2460,-5.15),(2472,-5.45),(2490,-5.60),(2505,-5.45),(2514,-5.0),(2524,-4.15),(N,-4.12),(N+30,-4.15),(N+38,-4.15),(N+40,-3.6),(N+71,-3.6),(N+73,-4.15),(N+160,-4.05),(N+166,-3.95),(N+176,-3.95)])
sm=lambda a: gaussian_filter1d(a,1.6,mode='wrap')
Lb,con,asp=sm(Lb),sm(con),sm(asp)
ap={'A':('L',[(926,2.68),(929,2.4),(932.2,2.05),(936.7,1.72),(940,1.5),(945.6,1.3),(951.1,1.15),(956.7,1.07),(961.7,1.10),(965.6,1.4),(970,1.78),(974.4,2.1),(980,2.42),(985.6,2.5),(992.2,2.57),(998.9,2.75),(1004.4,2.95)]),
 'B':('R',[(1672,-2.62),(1676,-2.3),(1680,-1.95),(1684.4,-1.62),(1690,-0.98),(1695.6,-0.5),(1700,-0.33),(1705.6,-0.42),(1711.1,-0.72),(1716.7,-1.25),(1722.2,-1.85),(1726.7,-2.4),(1730,-2.85),(1732,-3.1)]),
 'C':('L',[(1735,3.45),(1740,2.99),(1743.3,2.5),(1745.8,1.93),(1748.3,1.3),(1750.8,0.99),(1754.2,0.87),(1758.3,0.97),(1761.7,1.25),(1765,1.55),(1768.3,1.99),(1772.5,2.36),(1776.7,2.69),(1780,2.75)]),
 'D':('R',[(877.5,-2.95),(882.5,-2.5),(887.5,-2.15),(892.5,-2.03),(897.5,-2.05),(902.5,-2.25),(907.5,-2.55),(911,-2.85)])}
def world(i,n):
    i=np.asarray(i,float); n=np.asarray(n,float); i0=np.floor(i).astype(int); f=i-i0
    P=p[i0%N]*(1-f)[:,None]+p[(i0+1)%N]*f[:,None]; NN=nrm[i0%N]*(1-f)[:,None]+nrm[(i0+1)%N]*f[:,None]; NN/=np.hypot(*NN.T)[:,None]
    return P+n[:,None]*NN
T={}
T['crs']='EPSG:2193'; T['centre']=p.tolist(); T['left']=world(idx,Lb).tolist(); T['right']=world(idx,con).tolist(); T['right_asphalt']=world(idx,asp).tolist(); T['s']=ss.tolist(); T['L']=L
T['aprons']={}
from shapely.geometry import Polygon,LineString,MultiPolygon
for k,(side,pts) in ap.items():
    q=np.array(pts); ii=np.linspace(q[0,0],q[-1,0],60)
    from scipy.interpolate import PchipInterpolator
    nn=gaussian_filter1d(PchipInterpolator(q[:,0],q[:,1])(ii),1.0); outer=world(ii,nn); b=Lb if side=='L' else con
    inner=world(ii,np.interp(ii,idx,b)+(0.02 if side=='L' else -0.02))
    T['aprons'][k]={'side':side,'edge':outer.tolist(),'poly':np.vstack([outer,inner[::-1]]).tolist(),'i':[float(q[0,0]),float(q[-1,0])]}
w=Lb-con; print('concrete width: mean %.2f median %.2f min %.2f max %.2f'%(w.mean(),np.median(w),w.min(),w.max()))
A=Polygon(T['left']).symmetric_difference(Polygon(T['right'])).area; print('race surface area m2',round(A,1),' -> 672 m3 concrete /area = slab thickness %.0f mm'%(672/A*1000))
print('centreline length',round(L,2),'left edge len',round(LineString(T['left']+T['left'][:1]).length,1),'right',round(LineString(T['right']+T['right'][:1]).length,1))
for k,v in T['aprons'].items(): print('apron',k,v['side'],'area',round(Polygon(v['poly']).buffer(0).area,1),'m2')
# features
T['feat']={}
json.dump(T,open('work/track.json','w'))
