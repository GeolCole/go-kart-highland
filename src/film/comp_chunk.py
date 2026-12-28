"""Finishing on a render machine: one encoded part -> graded 1080p film pieces, one with overlays (<id>_h.mp4) and one without (<id>_c.mp4), or first pass: measurements only.
half=<name of the part with the in-between pictures>: 60 pictures a second.
jobs: script=comp_chunk.py args: src=<part name without _b.mkv> film=lap|eye|tv shift= first= last= motion=<npz> w= h= meas=<npz> [mode=measure] ow= oh= crf= [srcw=<machine that made it>]"""
import sys,os,subprocess,json,time; R=os.environ.get('FILM_ROOT','/work/'); a=dict(q.split('=',1) for q in sys.argv[1:]); t0=time.time()
import importlib.util as iu
try:
    if not all(iu.find_spec(m) for m in ('PyOpenColorIO','cv2','skia','scipy','fontTools')): raise ImportError
except ImportError: subprocess.check_call([sys.executable,'-m','pip','install','-q','opencolorio==2.6.0','opencv-python-headless==5.1.0.95','skia-python==144.1','scipy==1.18.1','fonttools'],stdout=subprocess.DEVNULL)
out=a['out']; os.makedirs(out,exist_ok=True); src=R+'outgit/'+a['src']
if not os.path.exists(src+'_b.mkv'):      # part was made on another machine: take it from that machine's branch
    repo=[l for l in open('/proc/'+str(os.getppid())+'/cmdline').read().split('\0')]; repo=repo[repo.index('--repo')+1]; src=out+'/'+a['src']; subprocess.check_call(['git','fetch','-q','--depth','1','origin','claude/film-out-'+a['srcw']],cwd=repo)
    for s in '_b.mkv','_l.mkv':
        d=subprocess.run(['git','show','FETCH_HEAD:'+a['src']+s],cwd=repo,capture_output=True).stdout
        if d: open(src+s,'wb').write(d)
HALF=a.get('half'); hsrc=R+'outgit/'+HALF if HALF else None; assert not HALF or os.path.exists(hsrc+'_b.mkv'),'in-between part missing here'
film=a.get('film','lap'); sys.argv=['comp.py','chunks=x','out=x','film='+film,'w='+a['w'],'h='+a['h'],'ow='+a.get('ow','1920'),'oh='+a.get('oh','1080'),'ev='+a.get('ev','-.22')]
sys.path.insert(0,R+'film'); import numpy as np,cv2; import comp as C, grade as G
sh,fi,la=int(a.get('shift','0')),int(a.get('first','-1')),int(a.get('last',str(10**9))); q=a['src'].split('_'); x,y=int(q[-2]),int(q[-1]); mo=a['motion']; c=(x,y,src,sh,fi,la,mo)
if a.get('mode')=='measure':
    m=[[int(q[0]),*[float(v) for v in q[1:]]] for q in C.measure(c)]; json.dump(m,open(f'{out}/m.json','w')); print('frame measured',len(m),'%.0f s'%(time.time()-t0)); sys.exit()
from concurrent.futures import ProcessPoolExecutor
z=np.load(a['meas']); ev=dict(zip(z['F'].tolist(),z['ev'].tolist())); vis=dict(zip(z['F'].tolist(),z['vis'].tolist())); M=C.cam(mo); OW,OH=C.OW,C.OH; want=a.get('want','hc'); els=a.get('elements','')
def one(k):
    # with overlays: racing line on the track (line=1) + panel; without: the bare picture, no line either
    m,b,l,al,hf=k; f=m+sh; k_=C.fadek(f+(.5 if hf else 0)); vs=(vis.get(f,0.)+vis.get(f+1,vis.get(f,0.)))/2 if hf else vis.get(f,0.); e_=(ev.get(f,0.)+ev.get(f+1,ev.get(f,0.)))/2 if hf else ev.get(f,0.); fin=lambda x: (lambda im: cv2.resize(im,(OW,OH),interpolation=cv2.INTER_LANCZOS4 if OW>C.W else cv2.INTER_AREA) if (OW,OH)!=(C.W,C.H) else im)(G.grade(C.veil(x,m,vs,M,hf),None,None,f+(20000 if hf else 0),ev=C.G_EV+e_)); dim=lambda x: (x*k_+.5).astype(np.uint8) if k_<1 else x
    li=l is not None and a.get('line','1')=='1'; cl=fin(b) if ('c' in want or not li) else None; hi=None
    if 'h' in want:
        import hud; view={'lap':'chase'}.get(film,film); o=hud.draw(f,view=view,**({'elements':els} if els else {}))
        if o.shape[1]!=OW: o=cv2.resize(o,(OW,OH),interpolation=cv2.INTER_AREA)
        A=o[...,3:4].astype(np.float32)/255; hi=((fin(G.ribbon(b,l,al)) if li else cl)*(1-A)+o[...,:3]*A+.5).astype(np.uint8)
    return (dim(hi) if hi is not None else None),(dim(cl) if 'c' in want else None)
def enc(n): return subprocess.Popen(['ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{OW}x{OH}','-r','60' if HALF else '30','-i','-','-c:v','libx264','-preset',a.get('preset','slow'),'-crf',a.get('crf','15'),'-pix_fmt','yuv420p','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-x264-params','keyint=30',n],stdin=subprocess.PIPE)
def frames():
    H_=G.read(hsrc,C.W,C.H) if HALF else None
    for i,(b,l,al) in enumerate(G.read(src,C.W,C.H)):
        m=x+i; h_=next(H_,None) if H_ else None
        if m+sh<fi: continue
        if m+sh>la: break
        yield m,b,l,al,False
        if H_: yield (m,*h_,True) if h_ is not None else (m,b,l,al,False)
E={k:enc(f'{out}/{k}.mp4') for k in want}; n=0; N=max(2,os.cpu_count()-1)
with ProcessPoolExecutor(N) as ex:
    it=frames(); Q=[]
    while True:
        while len(Q)<N+2:
            k=next(it,None)
            if k is None: break
            Q.append(ex.submit(one,k))
        if not Q: break
        h,im=Q.pop(0).result(); n+=1
        if 'h' in E: E['h'].stdin.write(h.tobytes())
        if 'c' in E: E['c'].stdin.write(im.tobytes())
for p in E.values(): p.stdin.close(); assert p.wait()==0
if src.startswith(out): [os.remove(src+s) for s in ('_b.mkv','_l.mkv') if os.path.exists(src+s)]
print('frame pieces',n,'%.0f s'%(time.time()-t0))
