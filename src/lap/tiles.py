import json,glob,sys
from pyproj import Transformer
T=Transformer.from_crs(4326,2193,always_xy=True)
x,y=T.transform(169.16389,-45.05669)
print('museum NZTM',x,y)
# LINZ Topo50 sheet grid: origin (988000,6234000), sheets 24 km x 36 km
rows=['AS','AT','AU','AV','AW','AX','AY','AZ','BA','BB','BC','BD','BE','BF','BG','BH','BJ','BK','BL','BM','BN','BP','BQ','BR','BS','BT','BU','BV','BW','BX','BY','BZ','CA','CB','CC','CD','CE','CF','CG','CH','CJ','CK']
def name(x,y,scale):
    c=int((x-988000)//24000); r=int((6234000-y)//36000)
    sheet=f"{rows[r]}{c:02d}"
    sx=988000+c*24000; sy=6234000-r*36000
    div={10000:5,5000:10,1000:50,500:100}[scale]
    w=24000/div;h=36000/div
    tc=int((x-sx)//w)+1; tr=int((sy-y)//h)+1
    return f"{sheet}_{scale}_{tr:02d}{tc:02d}" if scale!=500 else f"{sheet}_{scale}_{tr:03d}{tc:03d}"
for s in (10000,5000,1000,500): print(s,name(x,y,s))
for f in sorted(glob.glob('col_*.json')+glob.glob('ele_*.json')):
    c=json.load(open(f)); it=[l['href'] for l in c['links'] if l['rel']=='item']
    hits=[]
    for dx in range(-600,601,100):
        for dy in range(-600,601,100):
            for s in (10000,5000,1000,500):
                n='./'+name(x+dx,y+dy,s)+'.json'
                if n in it and n not in hits: hits.append(n)
    print(f,hits)
