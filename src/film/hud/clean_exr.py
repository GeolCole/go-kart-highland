"""grade the newest camera stills (EXR) as clean backgrounds: clean_exr.py lap|eye prefix  ->  hud/p2/bg3/<view>_<frame>.jpg"""
import sys,os,glob,re; B='/work/film/'; os.chdir(B); sys.path.insert(0,B); import numpy as np,cv2
v,pre=sys.argv[1],sys.argv[2]; from codec import read_exr; fs=sorted(glob.glob(f'in/{pre}_*.exr')); b0=read_exr(fs[0])[0]; H,W=b0.shape[:2]; sys.argv=['comp.py','chunks=x','out=x','film='+v,f'w={W}',f'h={H}']; import comp as C, grade as G; cv2.setNumThreads(1); os.makedirs('hud/p2/bg3',exist_ok=True); M=C.cam(C.MF)
for p in fs:
    f=int(re.search(r'_(\d+)\.exr$',p).group(1)); o=f'hud/p2/bg3/{v}_{f:05d}.jpg'
    if os.path.exists(o): continue
    q=read_exr(p); b=q[0]; b=G.ribbon(b,q[1],q[2]) if len(q)>2 and q[1] is not None else b; sp=C.sunpos(f,M); vis=0.
    if sp is not None and -W*.35<sp[0]<W*1.35: s=cv2.resize(b,(160,90),interpolation=cv2.INTER_AREA)@G.LUM; x=int(np.clip(sp[0]/W*160,3,156)); vis=float(np.clip((np.median(s[0:7,max(0,x-9):x+10])-.55)/.6,0,1))
    im=G.grade(C.veil(b,f,vis,M),None,None,f)[...,::-1]; cv2.imwrite(o,cv2.resize(im,(1920,1080),interpolation=cv2.INTER_LANCZOS4) if W!=1920 else im,[1,96]); print(o,(W,H))
