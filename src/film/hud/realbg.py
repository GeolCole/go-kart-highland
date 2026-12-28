"""Grade the real film frames (EXR) once, full HD, without any overlay: hud/real/<frame>.png and hud/real/eye_<frame>.png.  realbg.py lap|eye"""
import sys,os,glob,re; B='/work/film/'; os.chdir(B); sys.path.insert(0,B); import numpy as np,cv2
film=sys.argv[1]; fs=[p for p in sorted(glob.glob('in/st1*_*.exr')) if ('st1e' in p)==(film=='eye')]; sys.argv=['comp.py','chunks=x','out=x',f'film={film}']; from codec import read_exr; b0=read_exr(fs[0])[0]; sys.argv+=[f'w={b0.shape[1]}',f'h={b0.shape[0]}']; import comp as C, grade as G; cv2.setNumThreads(1)
for p_ in fs:
    f=int(re.search(r'_(\d+)\.exr$',p_).group(1)); o='hud/real/'+('eye_' if film=='eye' else '')+f'{f:05d}.png'
    if os.path.exists(o): continue
    b,l,a=read_exr(p_); b=G.ribbon(b,l,a); p=C.sunpos(f); v=0.
    if p is not None and -C.W*.35<p[0]<C.W*1.35: s=cv2.resize(b,(160,90),interpolation=cv2.INTER_AREA)@G.LUM; x=int(np.clip(p[0]/C.W*160,3,156)); v=float(np.clip((np.median(s[0:7,max(0,x-9):x+10])-.55)/.6,0,1))
    im=G.grade(C.veil(b,f,v),None,None,f)[...,::-1]; cv2.imwrite(o,cv2.resize(im,(1920,1080),interpolation=cv2.INTER_LANCZOS4)); print(o,im.shape)
