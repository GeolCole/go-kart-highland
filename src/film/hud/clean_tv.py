"""clean graded frames of the trackside film: clean_tv.py f1,f2,...  (frame numbers of lapfilm)  ->  hud/p2/bg/tv_<frame>.jpg"""
import sys,os,glob,re,subprocess; B='/work/film/'; os.chdir(B); sys.path.insert(0,B); import numpy as np,cv2
fr=[int(q) for q in sys.argv[1].split(',')]; import grade as G; from codec import dec; cv2.setNumThreads(1); ch=[]
for f in glob.glob('in/v1_*_b.mkv'): q=re.search(r'_(\d+)_(\d+)_b\.mkv$',f); ch.append((int(q.group(1)),int(q.group(2)),f[:-6]))
def one(p,k,h,W):
    d=subprocess.run(['ffmpeg','-v','error','-threads','1','-i',p,'-vf',f'select=eq(n\\,{k})','-frames:v','1','-f','rawvideo','-pix_fmt','gbrp10le','-'],stdout=subprocess.PIPE).stdout; return np.frombuffer(d,'<u2').reshape(3,h,W)[[2,0,1]].transpose(1,2,0).astype(np.float32)/1023.
for f in fr:
    o=f'hud/p2/bg/tv_{f:05d}.jpg'; c=next((c for c in ch if c[0]<=f<=c[1]),None)
    if c is None: print('no chunk for',f); continue
    if os.path.exists(o): continue
    W,H=[int(q) for q in subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','csv=p=0',c[2]+'_b.mkv']).decode().strip().split(',')[:2]]
    b=dec(one(c[2]+'_b.mkv',f-c[0],H,W)).astype(np.float32)
    if os.path.exists(c[2]+'_l.mkv'): q=one(c[2]+'_l.mkv',f-c[0],2*H,W); b=G.ribbon(b,q[:H]**2,q[H:,:,1])
    im=G.grade(b,None,None,f,ev=-.22)[...,::-1]; im=cv2.resize(im,(1920,1080),interpolation=cv2.INTER_LANCZOS4) if W!=1920 else im; cv2.imwrite(o,im,[1,96]); print(o,(W,H))
