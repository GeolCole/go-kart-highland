"""Half-size copies <name>_h.avif of every texture above 1024 points, for the phone and medium levels (made from the shipped files, so nothing else is needed)."""
import glob,os,sys
from PIL import Image
A='/work/game/gdev/assets/tex/'; t=0; S={}
for f in sorted(glob.glob(A+'*.avif')):
    n=os.path.basename(f)[:-5]
    if n.endswith('_h'): continue
    im=Image.open(f); im.load(); w,h=im.size; S[n]=max(w,h)
    if max(w,h)<=1024: continue
    a=im.resize((w//2,h//2),Image.BOX if w%2==0 and h%2==0 else Image.LANCZOS); a.save(A+n+'_h.avif',quality=66,subsampling='4:0:0' if im.mode=='L' else '4:4:4' if n in('cz1','cz2','ground','gclass') else '4:2:0',speed=6,max_threads=2); t+=os.path.getsize(A+n+'_h.avif')
print(S); print('half files %.2f MB'%(t/1e6))
