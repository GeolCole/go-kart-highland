"""moving test clip with the live overlay over clean rendered frames.  clip6.py lap|eye first last out.mp4"""
import sys,os,glob,re,subprocess; B='/work/film/'; os.chdir(B); sys.path.insert(0,B); import numpy as np,cv2
v,a,z,out=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]; pre,tmp,mot={'lap':('in/p1','tmp_prev_lap.mp4','lapfilm_p1.npz'),'eye':('in/e1','tmp_prev_eye.mp4','eyefilm_v3.bak.npz')}[v]
ch=sorted((int(q.group(1)),int(q.group(2)),f[:-6]) for f in glob.glob(pre+'*_b.mkv') for q in [re.search(r'_(\d+)_(\d+)_b\.mkv$',f)])
W,H=[int(q) for q in subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','csv=p=0',ch[0][2]+'_b.mkv']).decode().strip().split(',')[:2]]
sys.argv=['comp.py','chunks=x','out=x','film='+v,'motion='+B+mot,f'w={W}',f'h={H}']; import comp as C, grade as G, hud; cv2.setNumThreads(1); Z=np.load(tmp+'/measure.npz'); ev=dict(zip(Z['F'].tolist(),Z['ev'])); vs=dict(zip(Z['F'].tolist(),Z['vis'])); M=C.cam(C.MF)
p=subprocess.Popen(['ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','bgr24','-s','1280x720','-r','30','-i','-','-threads','1','-c:v','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart',out],stdin=subprocess.PIPE); n=0
for x,y,q in ch:
    if y<a or x>z: continue
    for i,(b,l,al) in enumerate(G.read(q,W,H)):
        f=x+i
        if f<a: continue
        if f>z: break
        if l is not None: b=G.ribbon(b,l,al)
        im=G.grade(C.veil(b,f,vs.get(f,0.),M),None,None,f,ev=C.G_EV+ev.get(f,0.))[...,::-1]; im=cv2.resize(im,(1920,1080),interpolation=cv2.INTER_LINEAR); o=hud.draw(f,view='eye' if v=='eye' else 'chase'); k=o[...,3:].astype(np.float32)/255; im=(im*(1-k)+o[...,2::-1]*k+.5).astype(np.uint8); p.stdin.write(cv2.resize(im,(1280,720),interpolation=cv2.INTER_AREA).tobytes()); n+=1
p.stdin.close(); print(out,n,'frames',p.wait())
