"""Finish a film from its rendered chunks. Two passes: (1) measure every frame, smooth exposure and sun glare over time; (2) grade, glare, racing line, overlay, encode.
usage: comp.py film=lap|eye chunks=in/<prefix> w=1920 h=1080 out=name.mp4 [hud=1] [line=1] [step=1] [audio=x.wav] [title=..] [jobs=3]"""
import sys,os,glob,subprocess,re,numpy as np,cv2; from concurrent.futures import ProcessPoolExecutor
B='/work/film/'; sys.path.insert(0,B); a=dict(q.split('=',1) for q in sys.argv[1:]); W,H=int(a.get('w',1920)),int(a.get('h',1080)); FILM=a.get('film','lap'); MM={}
def cam(p):
    if p not in MM: MM[p]=dict(np.load(p))
    return MM[p]
MF=a.get('motion',B+{'tv':'lap'}.get(FILM,FILM)+'film.npz'); STEP=int(a.get('step','1')); OW,OH=int(a.get('ow',1920)),int(a.get('oh',1080))
SUN=(lambda b,e: np.array([np.sin(b)*np.cos(e),np.cos(b)*np.cos(e),np.sin(e)]))(np.radians(254.),np.radians(17.))
def chunks():
    o=[]
    for f in glob.glob(a['chunks']+'*_b.mkv'):
        q=re.search(r'_(\d+)_(\d+)_b\.mkv$',f); o.append((int(q.group(1)),int(q.group(2)),f[:-6],0,-1,10**9,MF))
    return sorted(o)
def chunks_tv():
    # edit list: each shot takes its frames from the lap film, the driver's-eye film (its clock starts 4.4 s later) or its own pictures
    import json; o=[]
    for e in json.load(open(B+'tv/edit.json')):
        src,sh,mf={'lap':(a['lap'],0,B+'lapfilm.npz'),'eye':(a['eye'],132,B+'eyefilm.npz'),'tv':(a['tv']+e['name']+'_',0,B+f"tv/{e['name']}.npz")}[e['film']]
        for f in glob.glob(src+'*_b.mkv'):
            q=re.search(r'_(\d+)_(\d+)_b\.mkv$',f); x,y=int(q.group(1))+sh,int(q.group(2))+sh
            if y>=e['first'] and x<=e['last']: o.append((x-sh,y-sh,f[:-6],sh,e['first'],e['last'],mf))
    return sorted(o,key=lambda c:max(c[0]+c[3],c[4]))
import json as _j
CUTS={e['first'] for e in _j.load(open(B+'tv/edit.json'))}
def sunpos(f,M):
    """sun position in the picture (fractions of width/height from the centre), None if behind"""
    R=M['R'][f]; v=R.T@SUN;      # R turns camera axes into world axes 
    if -v[2]<.05: return None
    k=float(M['lens'][f])/36.; return np.array([v[0]/-v[2]*k*W+W/2,-v[1]/-v[2]*k*W+H/2])
def measure(c):
    import grade as G; o=[]; M=cam(c[6])
    for i,(b,l,al) in enumerate(G.read(c[2],W,H)):
        m=c[0]+i*STEP; f=m+c[3]
        if f<c[4]: continue
        if f>c[5]: break
        s=cv2.resize(b,(160,90),interpolation=cv2.INTER_AREA); Y=s@G.LUM; ground=Y[int(90*.36):]; e=np.exp(np.mean(np.log(ground+.02))); p=sunpos(m,M); vis=0.
        if p is not None and -W*.35<p[0]<W*1.35:
            x=int(np.clip(p[0]/W*160,3,156)); sky=Y[0:7,max(0,x-9):x+10]; vis=float(np.clip((np.median(sky)-.55)/.6,0,1))
        o.append((f,e,vis,float(np.percentile(Y,99))))
    return o
def sm(x,s): from scipy.ndimage import gaussian_filter1d as gf; return gf(np.asarray(x,float),s/STEP,mode='nearest')
def veil(x,f,vis,M,half=False):
    p=sunpos(f,M)
    if half and p is not None and f+1<len(M['R']): q=sunpos(f+1,M); p=(p+q)/2 if q is not None else p      # picture half way to the next frame
    if p is None or vis<.01: return x
    h,w=x.shape[:2]; Y,X=np.mgrid[0:h:8,0:w:8].astype(np.float32); fpx=float(M['lens'][f])/36.*w; r=np.degrees(np.hypot(X-p[0],Y-p[1])/fpx); v=(.95/(1+(r/5.5)**2)**1.35+.10*np.exp(-r/22.)+.018)*vis; v=cv2.resize(v.astype(np.float32),(w,h),interpolation=cv2.INTER_LINEAR)[...,None]; return x+v*np.array([1.30,.98,.62],np.float32)
def work(z):
    c,ev,vis,out=z; import grade as G; hud=None; n=0; M=cam(c[6])
    if a.get('hud','1')=='1': import hud
    p=subprocess.Popen(['ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{OW}x{OH}','-r',str(30/STEP),'-i','-','-c:v','libx264','-preset',a.get('preset','medium'),'-crf',a.get('crf','15'),'-pix_fmt','yuv420p','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-x264-params','threads=2:keyint=30',out],stdin=subprocess.PIPE)
    for i,(b,l,al) in enumerate(G.read(c[2],W,H)):
        m=c[0]+i*STEP; f=m+c[3]
        if f<c[4]: continue
        if f>c[5]: break
        if a.get('line','1')!='1': l=None
        if l is not None: b=G.ribbon(b,l,al)
        b=veil(b,m,vis.get(f,0.),M); im=G.grade(b,None,None,f,ev=G_EV+ev.get(f,0.))
        if (OW,OH)!=(W,H): im=cv2.resize(im,(OW,OH),interpolation=cv2.INTER_LANCZOS4 if OW>W else cv2.INTER_AREA)
        if hud is not None:
            q=hud.draw(f,**({'view':'tv','elements':'title,clock,closing'} if FILM=='tv' and a.get('tvhud','full')!='full' else {'view':{'lap':'chase'}.get(FILM,FILM)}))
            if q.shape[1]!=OW: q=cv2.resize(q,(OW,OH),interpolation=cv2.INTER_AREA)
            al_=q[...,3:4].astype(np.float32)/255; im=(im*(1-al_)+q[...,:3]*al_+.5).astype(np.uint8)
        k=fadek(f)
        if k<1.: im=(im*k+.5).astype(np.uint8)
        p.stdin.write(im.tobytes()); n+=1
    p.stdin.close(); assert p.wait()==0; return n
def fadek(f):      # closes to black
    k=min((f-FADE[0]+1)/FADE[1],(FADE[2]-f)/FADE[3],1.) if FADE else 1.; k=max(k,0.); return k*k*(3-2*k)
G_EV=float(a.get('ev','-.22'))
_n={'lap':1776,'tv':1776,'eye':1638}[FILM]; FADE=None if a.get('fade','1')!='1' else (0,1,_n-1,16)       # first frame, frames in (1 = starts on the picture, so a phone shows a real thumbnail), last frame, frames out
if __name__=='__main__':
    C=chunks_tv() if FILM=='tv' else chunks(); assert C,'no chunks'; lo=lambda c:max(c[0]+c[3],c[4]); hi=lambda c:min(c[1]+c[3],c[5]); miss=[(hi(x),lo(y)) for x,y in zip(C[:-1],C[1:]) if lo(y)!=hi(x)+STEP]; print('chunks',len(C),'frames',lo(C[0]),hi(C[-1]),'gaps',miss); J=int(a.get('jobs','3')); T=B+'tmp_'+a['out'].replace('/','_'); os.makedirs(T,exist_ok=True)
    with ProcessPoolExecutor(J) as ex:
        m=sorted(q for r in ex.map(measure,C) for q in r); F=[q[0] for q in m]; e=np.array([q[1] for q in m]); cut=[0]+[i for i in range(1,len(F)) if FILM=='tv' and F[i] in CUTS]+[len(F)]; per=lambda x,sg:np.concatenate([sm(np.asarray(x,float)[i:j],sg) for i,j in zip(cut[:-1],cut[1:])]); vis=per([q[2] for q in m],7.); le=np.log2(e); base=np.median(le); ev=np.clip(per(-.38*(le-base),24.),-.32,.32); np.savez(T+'/measure.npz',F=F,e=e,ev=ev,vis=vis); print('exposure shift',ev.min().round(2),ev.max().round(2),'glare max',vis.max().round(2)); evd=dict(zip(F,ev)); vd=dict(zip(F,vis)); segs=[f'{T}/{i:03d}.mp4' for i in range(len(C))]; print('frames',sum(ex.map(work,[(c,evd,vd,s) for c,s in zip(C,segs)])))
    open(T+'/list.txt','w').write(''.join(f"file '{s}'\n" for s in segs)); cmd=['ffmpeg','-y','-v','error','-f','concat','-safe','0','-i',T+'/list.txt']
    if a.get('audio'): cmd+=['-ss',str(lo(C[0])/30.),'-i',a['audio'],'-map','0:v','-map','1:a','-c:a','aac','-b:a','256k','-shortest']
    subprocess.check_call(cmd+['-c:v','copy','-movflags','+faststart',a['out']]); print('wrote',a['out'],os.path.getsize(a['out'])//1000,'kB')
