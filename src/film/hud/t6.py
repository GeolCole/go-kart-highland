"""stills with the new overlay on clean film frames.   t6.py out.jpg scale cols [mod=hud_v6] [crop=x0,y0,x1,y1] [bg=N] view:time ...      time in lap seconds, or f123 for a frame number; bg=N keeps one background frame"""
import sys,os,importlib.util,glob; F='/work/film/'; import numpy as np,cv2
kv=dict(q.split('=',1) for q in sys.argv[4:] if '=' in q); it=[q for q in sys.argv[4:] if '=' not in q]; out,sc,cols=sys.argv[1],float(sys.argv[2]),int(sys.argv[3])
sp=importlib.util.spec_from_file_location('hudx',F+('hud.py' if kv.get('mod')=='live' else 'hud/hud_v6.py')); H=importlib.util.module_from_spec(sp); sp.loader.exec_module(H); cv2.setNumThreads(1)
def bg(v,f):
    pre={'chase':'lap','eye':'eye','tv':'tv'}[v]; L=sorted((abs(int(os.path.basename(p)[len(pre)+1:-4])-f),p) for p in glob.glob(F+f'hud/p2/{kv.get("dir","bg")}/{pre}_*.jpg')); return cv2.imread(L[0][1]),L[0][0]
def comp(v,f,b,el=None): o=H.draw(f,el,view=v); a=o[...,3:]/255.; return (b*(1-a)+o[...,2::-1]*a+.5).astype(np.uint8)
R=[]; c=[int(q) for q in kv['crop'].split(',')] if 'crop' in kv else None
for q in it:
    v,t=q.split(':'); f=int(t[1:]) if t[0]=='f' else round((float(t)+(1.6 if v=='eye' else 6.))*30); b,off=bg(v,int(kv['bg']) if 'bg' in kv else f); im=comp(v,f,b,kv.get('el'))
    if c: im=im[c[1]:c[3],c[0]:c[2]]
    if sc!=1: im=cv2.resize(im,None,fx=sc,fy=sc,interpolation=cv2.INTER_AREA)
    if 'tag' in kv or cols>1: cv2.putText(im,f'{v} {t} f{f}'+(f' bg{off:+d}' if off and 'bg' not in kv else ''),(6,im.shape[0]-8),0,.5,(0,0,0),3,cv2.LINE_AA); cv2.putText(im,f'{v} {t} f{f}'+(f' bg{off:+d}' if off and 'bg' not in kv else ''),(6,im.shape[0]-8),0,.5,(0,255,255),1,cv2.LINE_AA)
    R.append(im)
while len(R)%cols: R.append(np.zeros_like(R[0]))
cv2.imwrite(out,np.vstack([np.hstack(R[i:i+cols]) for i in range(0,len(R),cols)]),[1,92])
