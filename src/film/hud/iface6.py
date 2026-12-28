import sys,os,importlib.util,time,subprocess,numpy as np,cv2; F='/work/film/'; src=F+('hud.py' if 'live' in sys.argv else 'hud/hud_v6.py')
def fresh(): sp=importlib.util.spec_from_file_location('hudx',src); H=importlib.util.module_from_spec(sp); sp.loader.exec_module(H); return H
H=fresh(); ok=lambda n,q: print('ok  ' if q else 'FAIL',n)
a=H.draw(450); ok('array',a.shape==(1080,1920,4) and a.dtype==np.uint8 and a.flags['C_CONTIGUOUS'])
for v in ('chase','eye','tv'): ok(f'empty overlay {v}',not H.draw(450,'',view=v).any() and not H.draw(1600,elements='',view=v).any())
b=H.draw(450,view='chase'); H.draw(300,view='eye'); H.draw(700,view='tv'); ok('switching views changes nothing',np.array_equal(b,H.draw(450,view='chase')) and np.array_equal(b,fresh().draw(450)))
ok('view stays until changed',np.array_equal(H.draw(300,view='eye'),H.draw(300)))
ok('before the start and past the end',np.array_equal(H.draw(-5,view='chase'),H.draw(0)) and np.array_equal(H.draw(99999),H.draw(1775)))
for v,f in (('chase',90),('chase',285),('chase',700),('eye',110),('eye',318),('chase',1700),('eye',1600)):
    full=H.draw(f,view=v).astype(int); s=np.zeros_like(full)
    for p in ('title','clock','map','telemetry,trace','callout','closing'): 
        q=H.draw(f,p,view=v).astype(int); s[...,3]=np.maximum(s[...,3],q[...,3])
    if f in (285,700,318,110): ok(f'parts add up to the whole {v} {f}',np.abs(s[...,3]-full[...,3]).max()<=2)
    ok(f'without title {v} {f}',H.draw(f,'clock,map,telemetry,trace,callout,closing',view=v).shape==(1080,1920,4))
ok('tv: title on request',H.draw(90,'title,clock,closing',view='tv')[:460,60:1000,3].any() and not H.draw(90,view='tv').any())
ok('tv: nothing but bottom left before the result',all(not H.draw(f,view='tv')[:940].any() and not H.draw(f,view='tv')[:,520:].any() for f in (200,450,700,1062,1600)))
try: H.draw(10,'clok'); ok('unknown part is reported',False)
except ValueError as e: ok('unknown part is reported',True)
# altered lap: pedals 5 frames later, lap 0.4 s longer
d=dict(np.load(F+'lapfilm.npz')); d['thr']=np.r_[np.repeat(d['thr'][:1],5),d['thr'][:-5]]; d['brk']=np.r_[np.repeat(d['brk'][:1],5),d['brk'][:-5]]; d['LAP']=np.array(float(d['LAP'])+.4); np.savez(F+'hud/p2/alt.npz',**d); m0=[(m['F'],m['B'],m['E'],m['P']) for m in (H.load(view='chase'),H.MARKS)[1]]; H.load(F+'hud/p2/alt.npz',view='chase'); m1=[(m['F'],m['B'],m['E'],m['P']) for m in H.MARKS]
ok('timing follows the data',all(all((x is None and y is None) or y-x==5 for x,y in zip(p,q)) for p,q in zip(m0,m1)) and H.FL-1639==12); H.draw(1700); H.load(view='chase')
os.makedirs(F+'hud/p2/batch',exist_ok=True); 
for v,f in (('chase',705),('eye',575),('tv',1640)):
    subprocess.check_call([sys.executable,src,'batch',str(f),str(f),F+'hud/p2/batch',f'film={v}']); q=cv2.imread(F+f'hud/p2/batch/{f:05d}.png',-1)[:,:,[2,1,0,3]]; ok(f'batch picture equals draw {v}',np.array_equal(q,H.draw(f,view=v)))
t=time.time(); [H.draw(f,view='chase') for f in range(640,700)]; print('speed %.0f frames per second'%(60/(time.time()-t)))
