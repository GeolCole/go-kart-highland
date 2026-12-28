"""put the occlusion of tools/bake_kartao.js into the colour alpha of kart.bin (the file keeps everything else)"""
import sys,gzip,json,struct,numpy as np; B='/work/game/'; sys.path.insert(0,B+'tools')
from gpk import Pack
P=B+'gdev/assets/kart.bin'; r=gzip.decompress(open(P,'rb').read()); n=struct.unpack('<I',r[4:8])[0]; h=json.loads(r[8:8+n]); b=r[8+n:]; from gpk_read import read; m,a=read(P)
pk=Pack(); pk.meta=h['meta']
for q in h['arrays']:
    if q['name'] in('r_col','s_col'):
        c=a[q['name']].copy(); o=np.fromfile(B+'work/kartao_'+q['name'][0]+'.raw',np.uint8)
        for p_ in m['skin'] if q['name'][0]=='s' else []:      # parts of other outfits are not visible in the bake: they keep what Blender gave them
            if p_['name'] in('drv_arms','drv_teehem','drv_hood','drv_suitcollar','drv_ponytail'): i_=slice(p_['v0'],p_['v0']+p_['nv']); o[i_]=c[i_,3]
        assert len(o)==len(c),(len(o),len(c)); print(q['name'],'mean before %.0f after %.0f'%(c[:,3].mean(),o.mean()),'percentiles',np.percentile(o,[2,10,25,50,75,90,98]).astype(int)); c[:,3]=o; pk.add(q['name'],c.astype(np.uint8)); continue
    d=b[q['off']:q['off']+q['len']]; e=dict(q); e['off']=pk.off; pk.a.append(e); pk.b.append(d); pk.off+=len(d)
pk.save(P)
for pre,key in (('r_','parts'),('s_','skin')):
    o=np.fromfile(B+'work/kartao_'+pre[0]+'.raw',np.uint8)
    for q in m[key]: A=o[q['v0']:q['v0']+q['nv']]; print(q['name'],'zero %.0f%%'%(100*(A<6).mean()),'median',int(np.median(A)),'p90',int(np.percentile(A,90)),end=' | ')
print()
