import sys,json; sys.path.insert(0,'/work/py'); import numpy as np, verify as V
B=np.array([[56.6,62.4,0,0,0,0,0],[115.0,122.8,0,0,0,0,0],[210.3,222.2,0,217.8,.2,2.2,220.4],[280.2,292.5,0,0,0,0,0],[356.3,375.1,0,362.2,.2,1.8,364.5],[551.3,562.2,0,0,0,0,0]],float)
o,l=V.run(V.XY,V.S,V.L,V.th,V.hd,V.Dref,V.Rref,V.Vref,V.vyr,B,V.par,2,0.,0,.03); j=np.array(json.load(open('/work/game/tmp/js.json')))
print('  s    | e py   js   | v py    js   | vy py   js  | r py    js  | de py    js   | at py  js  | ab py  js')
for q in list(range(200,252,3)):
    a=l[np.abs(l[:,1]-q).argmin()]; b=j[np.abs(j[:,1]-q).argmin()]; print(q,'|',' | '.join(f'{x:6.3f} {y:6.3f}' for x,y in ((a[2],b[2]),(a[3]*3.6,b[3]*3.6),(a[4],b[4]),(a[5],b[5]),(a[6],b[6]),(a[7],b[7]),(a[8],b[8]))))
