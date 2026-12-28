"""linear picture values film / game at given places: lin.py name x,y x,y ..."""
import sys,numpy as np,cv2,glob; S='/work/'; sys.path.insert(0,S+'film'); from codec import read_exr; G=S+'game/work/'; n=sys.argv[1]
a=read_exr(glob.glob(S+'film/in/'+n+'*.exr')[0]); a=a[0] if isinstance(a,tuple) else a; a=np.asarray(a)[...,:3].astype(np.float32); a=cv2.resize(a,(960,540),interpolation=cv2.INTER_AREA); b=np.fromfile(G+'out/lin_%s.bin'%n,np.float16).reshape(540,960,4)[::-1,:,:3].astype(np.float32); b=b/np.maximum(1-b.max(-1,keepdims=True),1e-3); m=np.fromfile(G+'out/linm_%s.bin'%n,np.uint8).reshape(540,960,4)[::-1,:,:3]/255.; b=b*m
for q in sys.argv[2:]:
    x,y=map(int,q.split(',')); r=8; f=lambda q:np.median(q[y-r:y+r,x-r:x+r].reshape(-1,3),0); A,B=f(a),f(b); print(n,(x,y),'film',A.round(3),'game',B.round(3),'ratio',(B/A).round(2))
