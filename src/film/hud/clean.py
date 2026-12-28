"""Clean graded film frames (no overlay) pulled from the rendered chunks, same exposure and glare as the previews. clean.py lap|eye f1,f2,..  ->  hud/p2/bg/<view>_<frame>.jpg"""
import sys,os,glob,re,subprocess; B='/work/film/'; os.chdir(B); sys.path.insert(0,B); import numpy as np,cv2
v,fr=sys.argv[1],[int(q) for q in sys.argv[2].split(',')]; pre={'lap':'in/p1','eye':'in/e1'}[v]; tmp={'lap':'tmp_prev_lap.mp4','eye':'tmp_prev_eye.mp4'}[v]; mot={'lap':'lapfilm_p1.npz','eye':'eyefilm_v3.bak.npz'}[v]
sys.argv=['comp.py','chunks=x','out=x','film='+v,'motion='+B+mot]; ch=[]
for f in glob.glob(pre+'*_b.mkv'): q=re.search(r'_(\d+)_(\d+)_b\.mkv$',f); ch.append((int(q.group(1)),int(q.group(2)),f[:-6]))
W,H=[int(q) for q in subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','csv=p=0',ch[0][2]+'_b.mkv']).decode().strip().split(',')[:2]]; sys.argv+=[f'w={W}',f'h={H}']; import comp as C, grade as G; from codec import dec; cv2.setNumThreads(1); os.makedirs('hud/p2/bg',exist_ok=True)
Z=np.load(tmp+'/measure.npz'); ev=dict(zip(Z['F'].tolist(),Z['ev'])); vs=dict(zip(Z['F'].tolist(),Z['vis'])); M=C.cam(C.MF)
def one(p,k,h):
    d=subprocess.run(['ffmpeg','-v','error','-threads','1','-i',p,'-vf',f'select=eq(n\\,{k})','-frames:v','1','-f','rawvideo','-pix_fmt','gbrp10le','-'],stdout=subprocess.PIPE).stdout; return np.frombuffer(d,'<u2').reshape(3,h,W)[[2,0,1]].transpose(1,2,0).astype(np.float32)/1023.
for f in fr:
    o=f'hud/p2/bg/{v}_{f:05d}.jpg'
    if os.path.exists(o): continue
    c=next(c for c in ch if c[0]<=f<=c[1]); b=dec(one(c[2]+'_b.mkv',f-c[0],H)).astype(np.float32); q=one(c[2]+'_l.mkv',f-c[0],2*H) if os.path.exists(c[2]+'_l.mkv') else None
    if q is not None: b=G.ribbon(b,q[:H]**2,q[H:,:,1])
    b=C.veil(b,f,vs.get(f,0.),M); im=G.grade(b,None,None,f,ev=C.G_EV+ev.get(f,0.))[...,::-1]; im=cv2.resize(im,(1920,1080),interpolation=cv2.INTER_LANCZOS4) if W!=1920 else im; cv2.imwrite(o,im,[1,96]); print(o,(W,H))
