"""Pack everything a render machine needs into <95 MB pieces, content-addressed so that unchanged files are not sent again.
usage: pack.py outdir  -> outdir/parts/<sha>.zst.NN , outdir/manifest.json"""
import sys,os,json,hashlib,glob,zstandard
B='/work/'; out=sys.argv[1]; os.makedirs(out+'/parts',exist_ok=True); PIECE=48_000_000
S=lambda *p:[q for x in p for q in glob.glob(B+x)]
Z=B+'film/freeze/'      # frozen copies, so that half-finished files of the helpers are never shipped
F=S('scene/flora/parts/tussock_far.blend','scene/assets/podium.blend','scene/assets/podium_place.json','scene/structures/podium_anim.py','scene/structures/podium_karts.py','scene/structures/pod/flag_sim.npz','scene/structures/pod/flag_topo.npz','scene/kart/podium_people.py','scene/assets/podium_people.blend','film/tv/*.npz','py/plandata.py','work/final.pkl','work/track.json','scene/stage.py','scene/lookdev.py','scene/near/*.py','scene/near/near.blend','scene/near/plants_v2.npy','scene/near/lawn.npy','scene/near/height.npy','scene/near/gheight.npy','scene/near/gheight_xy.npy','scene/near/tex/*.png','scene/kart/kart_rig.py','scene/backdrop/sky.py','scene/backdrop/tex/sky_clouds.exr','film/*.py','film/*.npz','film/meas/*.npz','film/tv/edit.json','plan/fonts/Inter-*.ttf','film/hud/lib/*')
F=[(os.path.relpath(f,B),f) for f in sorted(set(F))]+[('scene/assets/'+n+'.blend',Z+n+'.blend') for n in ('kart','flora','backdrop','structures')]+[(t,Z+f) for t,f in (('scene/assets/kart_final.blend','kart_final.blend'),('scene/kart/kart_rig_final.py','kart_rig_final.py')) if os.path.exists(Z+f)]      # final hands: own names, so that a running film is not disturbed
old={}
if os.path.exists(out+'/manifest.json'): old={k['path']:k for k in json.load(open(out+'/manifest.json'))['files']}
man=[]; new=0
for r,f in F:
    o=old.get(r); d=open(f,'rb').read(); h=hashlib.sha256(d).hexdigest()[:20]
    if o and o['sha']==h: man.append(o); continue
    z=d if d[:4]==b'\x28\xb5\x2f\xfd' else zstandard.ZstdCompressor(level=6,threads=3).compress(d); raw=z is d; n=0; parts=[]
    while n<len(z): p=f'{h}.{len(parts):02d}'; open(f'{out}/parts/{p}','wb').write(z[n:n+PIECE]); parts.append(p); n+=PIECE
    man.append(dict(path=r,sha=h,size=len(d),raw=raw,parts=parts)); new+=len(z); print(r,round(len(d)/1e6,1),'->',round(len(z)/1e6,1),len(parts))
keep={p for m in man for p in m['parts']}
for p in os.listdir(out+'/parts'):
    if p not in keep: os.remove(out+'/parts/'+p)
json.dump(dict(files=man),open(out+'/manifest.json','w'),indent=0); print('new MB',round(new/1e6,1),'total MB',round(sum(os.path.getsize(f'{out}/parts/{p}') for p in keep)/1e6,1),'files',len(man))
