"""Digitised track and racing line as GeoJSON (WGS84), DXF (NZTM2000, metres) and CSV (one row per metre)."""
import sys,json,csv; sys.path.insert(0,'/work/py')
from plandata import *
import ezdxf; from pyproj import Transformer
D='/work/plan/data/'; TR=Transformer.from_crs(2193,4326,always_xy=True)
E=lambda Q: np.asarray(Q,float)+O
def ll(Q): x,y=TR.transform(*E(np.atleast_2d(Q)).T); return [[round(a,8),round(b,8)] for a,b in zip(x,y)]
close=lambda Q: np.vstack([Q,Q[:1]])
st=np.where(brk>.02,2,np.where(thr<.95,1,0)); NAME={0:'full throttle',1:'foot off',2:'brake'}; pts=close(P)
CUE=['Green and white RD board in front of you (half lift)','Red and white Castrol board in front of you','Tyre nose by the flax on your right, brake 9 m later','Inside tyres start to curve right','Yellow Pirelli board in front of you, brake 9 m later','Straight after clipping turn 16']
F=[]
def feat(g,c,**p): F.append(dict(type='Feature',properties=p,geometry=dict(type=g,coordinates=c)))
ar=lambda Q: .5*np.sum(Q[:,0]*np.roll(Q[:,1],-1)-Q[:,1]*np.roll(Q[:,0],-1))
o_,i_=(left,right) if abs(ar(left))>abs(ar(right)) else (right,left)
o_=o_ if ar(o_)>0 else o_[::-1]; i_=i_ if ar(i_)<0 else i_[::-1]
feat('Polygon',[ll(close(o_)),ll(close(i_))],kind='track surface',area_m2=round(abs(ar(o_))-abs(ar(i_)),1))
for n,Q in (('left edge',left),('right edge',right),('centreline',centre)): feat('LineString',ll(close(Q)),kind=n,length_m=round(float(np.hypot(*np.diff(close(Q),axis=0).T).sum()),1),direction='anticlockwise, as driven')
i=0
while i<N:
    j=i
    while j<N and st[j]==st[i]: j+=1
    feat('LineString',ll(pts[i:j+1]),kind='racing line',pedal=NAME[int(st[i])],from_m=round(float(s[i]),1),to_m=round(float(s[j]) if j<N else L,1),speed_from_kmh=round(float(v[i]),1),speed_to_kmh=round(float(v[j%N]),1)); i=j
for a,c in zip(ACT,CUE):
    for k,n in (('lift','lift'),('on','brake on'),('off','brake off'),('full','full throttle')):
        if k in a: q=at(a[k]); feat('Point',ll(P[q])[0],kind='pedal mark',mark=a['n'],turn=a['c'],action=('half lift' if a['c']=='T1' and k=='lift' else n),distance_m=round(float(a[k]),1),speed_kmh=round(float(v[q]),1),**({'cue':c} if k=='lift' else {}))
for c in COR: feat('Point',ll(c['apex'])[0],kind='apex',turn=c['n'])
json.dump(dict(type='FeatureCollection',name='Highlands outdoor kart track, Cromwell',features=F),open(D+'highlands_kart_track.geojson','w'),separators=(',',':'))
# ---- DXF
d=ezdxf.new('R2010',setup=True); d.units=6; m=d.modelspace()
for n,c in (('TRACK_EDGE_LEFT',7),('TRACK_EDGE_RIGHT',7),('TRACK_CENTRELINE',8),('LINE_FULL_THROTTLE',5),('LINE_FOOT_OFF',30),('LINE_BRAKE',1),('PEDAL_MARKS',2),('APEXES',3),('START_FINISH',7)): d.layers.add(n,color=c)
for n,Q in (('TRACK_EDGE_LEFT',left),('TRACK_EDGE_RIGHT',right),('TRACK_CENTRELINE',centre)): m.add_lwpolyline(E(Q),close=True,dxfattribs=dict(layer=n))
i=0
while i<N:
    j=i
    while j<N and st[j]==st[i]: j+=1
    m.add_lwpolyline(E(pts[i:j+1]),dxfattribs=dict(layer=('LINE_FULL_THROTTLE','LINE_FOOT_OFF','LINE_BRAKE')[int(st[i])])); i=j
def across(q,layer,t_):
    i=at(q); h=hd[i]; n=np.array([-np.sin(h),np.cos(h)]); a_,b_=E(P[i]+n*(cL[i]+.685)),E(P[i]-n*(cR[i]+.685)); m.add_line(a_,b_,dxfattribs=dict(layer=layer)); m.add_text(t_,height=.9,dxfattribs=dict(layer=layer)).set_placement(tuple(b_+np.array([.4,.4])))
for a in ACT:
    for k,n in (('lift','LIFT'),('on','BRAKE'),('full','FULL')):
        if k in a: across(a[k],'PEDAL_MARKS',f"{a['n']} {'HALF LIFT' if a['c']=='T1' and k=='lift' else n}")
for c in COR: m.add_circle(tuple(E(c['apex'])),.35,dxfattribs=dict(layer='APEXES')); m.add_text(f"T{c['n']}",height=1.2,dxfattribs=dict(layer='APEXES')).set_placement(tuple(E(c['apex'])+np.array([.6,.6])))
across(0.,'START_FINISH','START / FINISH'); d.saveas(D+'highlands_kart_track.dxf'); err=d.audit().errors
# ---- CSV
q=np.arange(0,L,1.); f=lambda y: np.interp(q,np.r_[s,L],np.r_[y,y[:1]]); Q=np.c_[np.interp(q,np.r_[s,L],pts[:,0]),np.interp(q,np.r_[s,L],pts[:,1])]; G=ll(Q); tt=np.interp(q,np.r_[s,L],np.r_[t,lap])
with open(D+'racing_line.csv','w',newline='') as h:
    w=csv.writer(h); w.writerow('distance_m,time_s,easting_nztm,northing_nztm,longitude,latitude,speed_kmh,throttle_pct,brake_pct,sideways_g,forward_g,gap_left_m,gap_right_m,pedal'.split(','))
    V=dict(v=f(v),th=f(thr),br=f(brk),ay=f(ay),ax=f(ax),cl=f(cL),cr=f(cR)); gs=9.81 if np.abs(ay).max()>3 else 1.
    for k in range(len(q)):
        p=E(Q[k])[0] if E(Q[k]).ndim>1 else E(Q[k]); zz=2 if V['br'][k]>.02 else 1 if V['th'][k]<.95 else 0
        w.writerow([int(q[k]),f'{tt[k]:.2f}',f'{p[0]:.2f}',f'{p[1]:.2f}',G[k][0],G[k][1],f"{V['v'][k]:.1f}",round(100*V['th'][k]),round(100*V['br'][k]),f"{V['ay'][k]/gs:.2f}",f"{V['ax'][k]/gs:.2f}",f"{V['cl'][k]:.2f}",f"{V['cr'][k]:.2f}",NAME[zz]])
import os; print({n:os.path.getsize(D+n)//1000 for n in os.listdir(D)},'kB  dxf errors',len(err),'features',len(F),'gs',gs,'track area',F[0]['properties'])
